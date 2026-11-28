"use client";

import Link from "next/link";
import { useId, useRef, useState, useSyncExternalStore, type FormEvent, type KeyboardEvent } from "react";
import { ArrowLeft, Info, LoaderCircle, LogIn, ServerCrash, UserPlus, WifiOff, type LucideIcon } from "lucide-react";
import { ERROR_TEXT, LABEL } from "@/components/formStyles";
import { GLASS_ACTIVE, GLASS_CARD, GLASS_FIELD, GLASS_INPUT, GLASS_PRIMARY_BUTTON, GLASS_SECTION } from "@/components/ui/glass";
import { useSession } from "@/lib/auth-client";
import { toPartyCode } from "@/lib/party/inviteCode";
import { PARTY_CODE_LENGTH, type ClientMessage } from "@/lib/party/protocol";
import { publicUsername } from "@/lib/username";
import type { PartyStatus } from "./usePartySocket";

const NAME_KEY = "woe-party-name"; // remembered on this device for next time
const NAME_MAX = 20; // same limit as the server (src/lib/party/protocol.ts)

// Calm, non-error messages ("The host removed you from the party.").
export const NOTICE_TEXT =
  "flex items-start gap-2 rounded-lg bg-amber-400/10 px-3 py-2 text-sm text-amber-100 ring-1 ring-amber-300/25";

type Tab = "create" | "join";
const TABS: { value: Tab; label: string; icon: LucideIcon }[] = [
  { value: "create", label: "Create party", icon: UserPlus },
  { value: "join", label: "Join party", icon: LogIn },
];

// The name this device used last time. Read with useSyncExternalStore so the server's render (which can't
// see the browser's storage) and the browser's first render agree, then the saved name appears.
const noSubscribe = () => () => {};
const noSavedNameOnServer = () => "";
function readSavedName() {
  try {
    return localStorage.getItem(NAME_KEY) ?? "";
  } catch {
    return ""; // storage blocked: no remembered name
  }
}

type PartyEntryProps = {
  startWith: Tab;
  inviteCode: string | null;
  send: (message: ClientMessage) => void;
  status: PartyStatus;
  everConnected: boolean;
  pending: Tab | null; // our create/join was sent and the server hasn't answered yet
  error: string | null;
  notice: string | null; // e.g. "The host removed you from the party."
};

// Before you're in a party: choose Create or Join, pick a name (guests) and type the code (join).
export function PartyEntry({ startWith, inviteCode, send, status, everConnected, pending, error, notice }: PartyEntryProps) {
  const { data: session, isPending: sessionLoading } = useSession();
  const [tab, setTab] = useState<Tab>(startWith);
  const savedName = useSyncExternalStore(noSubscribe, readSavedName, noSavedNameOnServer);
  const [typedName, setTypedName] = useState<string | null>(null); // null = untouched, show the saved name
  const [code, setCode] = useState(inviteCode ?? "");
  const [fetchingTicket, setFetchingTicket] = useState(false);
  const submitting = useRef(false); // blocks a double click before the button has re-rendered as disabled
  const id = useId();

  // Signed-in players play under their public username (the server uses it); guests type one.
  // An account without a username types a name like a guest — never the account's `name`, which for a
  // Google sign-up is the person's real full name.
  const accountName = (session && publicUsername(session.user)) ?? "";
  const asGuest = !session || !accountName;
  const name = typedName ?? savedName;
  const playerName = asGuest ? name.trim() : accountName;

  const online = status === "open";
  const busy = fetchingTicket || pending !== null;
  const codeComplete = code.length === PARTY_CODE_LENGTH;
  const canSubmit = online && !busy && !sessionLoading && playerName.length > 0 && (tab === "create" || codeComplete);
  const nameMissing = asGuest && typedName !== null && playerName.length === 0;

  // Where to come back to after signing in: this same screen, with the code if one is typed.
  const back = tab === "join" && codeComplete ? `/party?code=${code}` : `/party?${tab}=1`;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!canSubmit || submitting.current) return;
    submitting.current = true;
    try {
      if (asGuest) {
        try {
          localStorage.setItem(NAME_KEY, playerName);
        } catch {
          // Private mode: fine, we just won't remember the name.
        }
      }
      // Signed-in players fetch a signed pass from our website, which proves their account to the party
      // server (it's on another site, so it can't read our login cookie). Guests skip this.
      let ticket: string | undefined;
      if (session) {
        setFetchingTicket(true);
        try {
          const response = await fetch("/api/party/ticket", { cache: "no-store" });
          if (response.ok) ticket = ((await response.json()) as { ticket: string }).ticket;
        } catch {
          // No pass: join as a guest under the account name instead of failing.
        } finally {
          setFetchingTicket(false);
        }
      }
      send(tab === "create" ? { type: "create", name: playerName, ticket } : { type: "join", code, name: playerName, ticket });
    } finally {
      submitting.current = false;
    }
  }

  // Tabs follow the standard keyboard pattern: ←/→ move between them.
  function onTabKey(event: KeyboardEvent, index: number) {
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const next = TABS[(index + step + TABS.length) % TABS.length].value;
    setTab(next);
    document.getElementById(`${id}-tab-${next}`)?.focus();
  }

  const submitLabel = busy
    ? tab === "create"
      ? "Creating your party…"
      : "Joining…"
    : !online
      ? "Connecting…"
      : tab === "create"
        ? "Create party"
        : "Join party";

  return (
    <div className="grid flex-1 place-items-center px-3 py-4 sm:p-6">
      <section className={`flex w-full max-w-md flex-col gap-5 p-5 sm:p-8 ${GLASS_CARD}`}>
        <Link href="/" className="inline-flex w-fit items-center gap-1.5 text-sm text-white/70 hover:text-white">
          <ArrowLeft aria-hidden="true" className="size-4" /> Home
        </Link>
        <div className="text-center">
          <h1 className="text-3xl font-bold">Play with friends</h1>
          <p className="mt-1 text-white/70">Same places, same time — who knows the world best?</p>
        </div>

        <ServerStatus status={status} everConnected={everConnected} />

        <div role="tablist" aria-label="Create or join" className={`flex gap-1 rounded-2xl p-1.5 ${GLASS_FIELD}`}>
          {TABS.map(({ value, label, icon: Icon }, index) => {
            const active = tab === value;
            return (
              <button
                key={value}
                id={`${id}-tab-${value}`}
                type="button"
                role="tab"
                aria-selected={active}
                aria-controls={`${id}-panel`}
                tabIndex={active ? 0 : -1}
                // Switching while a request is on its way could land you in the other one: wait for it.
                disabled={busy}
                onClick={() => setTab(value)}
                onKeyDown={(event) => onTabKey(event, index)}
                className={`flex flex-1 items-center justify-center gap-1.5 rounded-xl px-2 py-2.5 text-sm font-semibold whitespace-nowrap transition focus-visible:outline-2 focus-visible:outline-amber-300 disabled:cursor-not-allowed sm:gap-2 sm:px-3 sm:text-base ${
                  active ? GLASS_ACTIVE : "cursor-pointer text-white/75 enabled:hover:bg-white/10 enabled:hover:text-white"
                }`}
              >
                <Icon aria-hidden="true" className="size-4" /> {label}
              </button>
            );
          })}
        </div>

        {notice && (
          <p className={NOTICE_TEXT} role="status">
            <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            {notice}
          </p>
        )}

        <form
          id={`${id}-panel`}
          role="tabpanel"
          aria-labelledby={`${id}-tab-${tab}`}
          onSubmit={submit}
          className="flex flex-col gap-4"
        >
          {sessionLoading ? (
            // Checking whether you're signed in: a placeholder, so the guest form doesn't flash for members.
            <div aria-hidden="true" className="h-12 animate-pulse rounded-xl bg-white/5" />
          ) : !asGuest ? (
            <p className={`flex items-center gap-3 px-3.5 py-3 text-sm text-white/80 ${GLASS_SECTION}`}>
              <span
                aria-hidden="true"
                className={`grid size-8 shrink-0 place-items-center rounded-full font-bold uppercase ${GLASS_ACTIVE}`}
              >
                {accountName.charAt(0)}
              </span>
              <span className="min-w-0">
                Playing as <strong className="break-words text-white">{accountName}</strong>
              </span>
            </p>
          ) : (
            <>
              {!session && (
                <p className={`px-3.5 py-3 text-sm text-white/80 ${GLASS_SECTION}`}>
                  Playing as a guest.{" "}
                  <Link href={`/sign-in?next=${encodeURIComponent(back)}`} className="font-semibold text-sky-300 hover:underline">
                    Sign in
                  </Link>{" "}
                  or{" "}
                  <Link href="/sign-up" className="font-semibold text-sky-300 hover:underline">
                    create an account
                  </Link>{" "}
                  to play under your username and keep your scores.
                </p>
              )}
              <label className={LABEL}>
                Your name
                <input
                  className={GLASS_INPUT}
                  value={name}
                  onChange={(event) => setTypedName(event.target.value)}
                  maxLength={NAME_MAX}
                  required
                  autoComplete="nickname"
                  enterKeyHint="go"
                  placeholder="e.g. Explorer42"
                  aria-invalid={nameMissing}
                  aria-describedby={`${id}-name-help`}
                />
                <span id={`${id}-name-help`} className={`text-xs ${nameMissing ? "text-rose-300" : "text-white/55"}`}>
                  {nameMissing ? "Enter a name so your friends know who you are." : "Shown to the other players."}
                </span>
              </label>
            </>
          )}

          {tab === "join" ? (
            <label className={LABEL}>
              Party code
              <input
                className={`${GLASS_INPUT} text-center font-mono text-2xl font-bold tracking-[0.4em] tabular-nums`}
                value={code}
                // Also accepts "123 456" or a whole pasted invite link.
                onChange={(event) => setCode(toPartyCode(event.target.value))}
                inputMode="numeric"
                autoComplete="off"
                enterKeyHint="go"
                required
                placeholder="000000"
                aria-describedby={`${id}-code-help`}
              />
              <span id={`${id}-code-help`} className="text-xs text-white/55">
                Ask the host for the 6-digit code, or paste their invite link here.
              </span>
            </label>
          ) : (
            <p className="text-sm text-white/65">
              You&apos;ll get a code to share. Pick the map, rounds and timer in the lobby, then start when everyone&apos;s in.
            </p>
          )}

          {error && (
            <p className={ERROR_TEXT} role="alert">
              {error}
            </p>
          )}

          <button type="submit" disabled={!canSubmit} aria-busy={busy} className={`${GLASS_PRIMARY_BUTTON} w-full py-3 text-base`}>
            {(busy || !online) && <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />}
            {submitLabel}
          </button>
        </form>
      </section>
    </div>
  );
}

// Only shown when something is wrong with the connection; a normal (quick) connect just shows
// "Connecting…" on the button.
function ServerStatus({ status, everConnected }: { status: PartyStatus; everConnected: boolean }) {
  if (status !== "reconnecting") return null;
  return everConnected ? (
    <p className={NOTICE_TEXT} role="status">
      <WifiOff aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      Connection lost — reconnecting…
    </p>
  ) : (
    <p className={`${ERROR_TEXT} flex items-start gap-2`} role="status">
      <ServerCrash aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      <span>
        <strong className="font-semibold">Can&apos;t reach the party server.</strong> <ServerWakingUp />
      </span>
    </p>
  );
}

// The free hosting puts the party server to sleep when nobody plays; the first visitor wakes it up.
export function ServerWakingUp() {
  return (
    <>
      It may be waking up, which can take up to a minute. We keep trying.
      {process.env.NODE_ENV === "development" && (
        <>
          {" "}
          (Developers: run <code className="text-amber-300">npm run party</code>.)
        </>
      )}
    </>
  );
}
