"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, type ReactNode } from "react";
import { Home, LoaderCircle, LogIn, RotateCcw, Swords, UserPlus, WifiOff } from "lucide-react";
import { GLASS_BUTTON, GLASS_CARD, GLASS_PRIMARY_BUTTON } from "@/components/ui/glass";
import { SIGN_IN_TO_DUEL } from "@/lib/duel/protocol";
import type { DuelMode } from "@/lib/duel/rules";
import { PartyBackdrop } from "../party/PartyBackdrop";
import { DuelLobby } from "./DuelLobby";
import { DuelMatch } from "./DuelMatch";
import { DuelSearching } from "./DuelSearching";
import { modeLabel } from "./duelUi";
import { fetchTicket } from "./fetchTicket";
import { useDuelSocket } from "./useDuelSocket";

type DuelAppProps = { mode: DuelMode; ranked: boolean; inviteCode: string | null };

// A small centred card for the moments between screens (connecting, a stopped search, signed out).
function DuelCard({ icon, title, children }: { icon: ReactNode; title: string; children?: ReactNode }) {
  return (
    <div className="grid flex-1 place-items-center px-3 py-4 sm:p-6">
      <div className={`${GLASS_CARD} flex w-full max-w-md flex-col items-center gap-4 p-7 text-center`} aria-live="polite">
        {icon}
        <h1 className="text-2xl font-bold">{title}</h1>
        {children}
      </div>
    </div>
  );
}

// /duel — online 1 vs 1 and 2 vs 2 (D-034). There is no menu here: the home page's Ranked / Unranked buttons
// ("1 vs 1", "2 vs 2") ARE the menu, so the search starts as soon as the page connects. An invite link
// (/duel?code=…) joins that private duel straight away.
// Screens: searching → (private: waiting room) → the duel → the final result.
export function DuelApp({ mode, ranked, inviteCode }: DuelAppProps) {
  const router = useRouter();
  const startedRef = useRef(false);
  // Every duel needs an account (D-034): "signed-out" shows Sign in / Create account instead of searching.
  const [accountProblem, setAccountProblem] = useState<"signed-out" | "unavailable" | null>(null);
  const kind = `${modeLabel(mode)} · ${ranked ? "Ranked" : "Unranked"}`;
  // Where Sign in brings the player back to: this very duel link.
  const thisDuel = inviteCode ? `/duel?code=${inviteCode}` : `/duel?mode=${mode}${ranked ? "&ranked=1" : ""}`;

  // Search (or join / create a private duel) with the player's signed pass; the server uses their account name.
  async function begin(action: "queue" | "create" | "join") {
    const pass = await fetchTicket();
    if (pass.ticket === null) return setAccountProblem(pass.problem);
    setAccountProblem(null);
    const { ticket } = pass;
    if (action === "join" && inviteCode) duel.send({ type: "join", code: inviteCode, ticket });
    else if (action === "create") duel.send({ type: "create", mode, ticket });
    else duel.send({ type: "queue", mode, ranked, ticket });
  }

  const duel = useDuelSocket({
    // First connection without a duel to get back into: start right away. (Reconnects don't search again.)
    onReady: () => {
      if (startedRef.current) return;
      startedRef.current = true;
      void begin(inviteCode ? "join" : "queue");
    },
  });
  const { view, queue, status, error, failure, clockOffset, rejoining, send, cancelSearch, leave } = duel;

  function goHome() {
    router.push("/");
  }

  if (view && view.phase !== "lobby") {
    return (
      <DuelMatch
        view={view}
        clockOffset={clockOffset}
        send={send}
        error={error}
        onLeave={() => {
          leave();
          goHome();
        }}
        onPlayAgain={
          view.code === null && view.phase === "final"
            ? async () => {
                const pass = await fetchTicket();
                leave();
                if (pass.ticket === null) return setAccountProblem(pass.problem);
                send({ type: "queue", mode: view.mode, ranked: view.ranked, ticket: pass.ticket });
              }
            : null
        }
        // Public 2 vs 2: search again with the same teammate (the server starts it once both press it).
        onPlayAgainTogether={view.code === null && view.mode === "2v2" && view.phase === "final" ? () => send({ type: "playAgain" }) : null}
      />
    );
  }

  let screen: ReactNode;
  if (view?.phase === "lobby") {
    screen = (
      <DuelLobby
        view={view}
        send={send}
        error={error}
        onLeave={() => {
          leave();
          goHome();
        }}
      />
    );
  } else if (queue) {
    screen = (
      <DuelSearching
        queue={queue}
        onCancel={() => {
          cancelSearch();
          goHome();
        }}
        onInvite={() => {
          cancelSearch();
          void begin("create");
        }}
      />
    );
  } else if (accountProblem === "signed-out" || failure === SIGN_IN_TO_DUEL) {
    screen = (
      <DuelCard icon={<Swords aria-hidden="true" className="size-12 text-sky-300" />} title="Sign in to duel">
        <p className="text-white/75">
          Duels are for players with an account. Sign in and you&apos;ll come straight back to this{" "}
          {inviteCode ? "duel" : <strong className="text-white">{kind}</strong>} search.
        </p>
        <div className="grid w-full gap-2">
          <Link href={`/sign-in?next=${encodeURIComponent(thisDuel)}`} className={GLASS_PRIMARY_BUTTON}>
            <LogIn aria-hidden="true" className="size-4" /> Sign in
          </Link>
          <div className="grid grid-cols-2 gap-2">
            <Link href="/sign-up" className={`${GLASS_BUTTON} whitespace-nowrap`}>
              <UserPlus aria-hidden="true" className="size-4" /> Create account
            </Link>
            <Link href="/" className={GLASS_BUTTON}>
              <Home aria-hidden="true" className="size-4" /> Home
            </Link>
          </div>
        </div>
      </DuelCard>
    );
  } else if (failure || accountProblem === "unavailable") {
    screen = (
      <DuelCard icon={<Swords aria-hidden="true" className="size-12 text-sky-300" />} title={inviteCode ? "Couldn't join that duel" : "No duel right now"}>
        <p className="text-white/75">{failure ?? "We couldn't check your account. Please try again."}</p>
        <div className="grid w-full grid-cols-2 gap-2">
          <button type="button" onClick={() => void begin(inviteCode ? "join" : "queue")} disabled={status !== "open"} className={`${GLASS_PRIMARY_BUTTON} whitespace-nowrap`}>
            <RotateCcw aria-hidden="true" className="size-4" /> {inviteCode ? "Try again" : "Search again"}
          </button>
          <Link href="/" className={GLASS_BUTTON}>
            <Home aria-hidden="true" className="size-4" /> Home
          </Link>
        </div>
      </DuelCard>
    );
  } else {
    const what = rejoining ? "Getting you back into your duel…" : inviteCode ? "Joining your friend's duel…" : `Finding a ${kind} duel…`;
    screen = (
      <DuelCard
        icon={
          status === "reconnecting" ? (
            <WifiOff aria-hidden="true" className="size-12 text-rose-300" />
          ) : (
            <LoaderCircle aria-hidden="true" className="size-12 animate-spin text-sky-300" />
          )
        }
        title={status === "reconnecting" ? "Can't reach the duel server" : what}
      >
        {status === "reconnecting" && <p className="text-white/75">Retrying… Check that the party server is running.</p>}
        <Link href="/" className={GLASS_BUTTON}>
          <Home aria-hidden="true" className="size-4" /> Home
        </Link>
      </DuelCard>
    );
  }

  return (
    <main className="relative isolate flex min-h-dvh flex-col text-white">
      <PartyBackdrop />
      {screen}
    </main>
  );
}
