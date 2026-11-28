"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  Check,
  Clock,
  Copy,
  Crown,
  Link2,
  LoaderCircle,
  Lock,
  LogOut,
  Play,
  Share2,
  TriangleAlert,
  Unlock,
  UserX,
  WifiOff,
} from "lucide-react";
import { ERROR_TEXT } from "@/components/formStyles";
import {
  GLASS_BUTTON,
  GLASS_CARD,
  GLASS_CHIP,
  GLASS_DANGER_BUTTON,
  GLASS_FIELD,
  GLASS_PRIMARY_BUTTON,
  GLASS_SECTION,
} from "@/components/ui/glass";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { Select } from "@/components/ui/Select";
import { LISTED_MAPS } from "@/lib/maps/catalog";
import {
  MAX_PARTY_PLAYERS,
  ROUND_COUNT_CHOICES,
  type Movement,
  ROUND_TIME_CHOICES,
  type ClientMessage,
  type PartySettings,
  type PartyView,
} from "@/lib/party/protocol";
import { NOTICE_TEXT } from "./PartyEntry";

const MAP_OPTIONS = LISTED_MAPS.map((map) => ({ value: map.id, label: map.name, hint: map.description }));
const ROUND_SEGMENTS = ROUND_COUNT_CHOICES.map((rounds) => ({ value: rounds, label: String(rounds) }));
const TIME_SEGMENTS = ROUND_TIME_CHOICES.map((seconds) => ({
  value: seconds,
  label: seconds === 0 ? "∞" : seconds >= 60 && seconds % 60 === 0 ? `${seconds / 60}m` : `${seconds}s`,
  title: seconds === 0 ? "No time limit" : `${seconds} seconds per round`,
}));

// Street View rules (like WorldGuessr). NMPZ = no move, no pan, no zoom.
const MOVEMENT_SEGMENTS: { value: Movement; label: string; title: string }[] = [
  { value: "moving", label: "Moving", title: "Walk along the roads, look around and zoom" },
  { value: "no-move", label: "No move", title: "Look around and zoom, but you can't walk" },
  { value: "nmpz", label: "NMPZ", title: "No move, no pan, no zoom: only the starting view" },
];
const ROAD_NAME_SEGMENTS = [
  { value: "hidden", label: "Hidden", title: "Street names on the roads are hidden (harder)" },
  { value: "shown", label: "Shown", title: "Street names are painted on the roads (easier)" },
] as const;

// The settings the host can change.
type EditableSettings = Pick<PartySettings, "mapId" | "rounds" | "roundSeconds" | "movement" | "roadNames">;

// "5 rounds · 60 s each · about 6 min" — so everyone knows what they're signing up for.
function summary({ rounds, roundSeconds }: EditableSettings) {
  if (roundSeconds === 0) return `${rounds} rounds · no time limit`;
  // Each round = guessing time + a few seconds looking at the results.
  const minutes = Math.max(1, Math.round((rounds * (roundSeconds + 5)) / 60));
  return `${rounds} rounds · ${roundSeconds} s each · about ${minutes} min`;
}

// Phones get the system share sheet (WhatsApp, Messages…); computers copy the link instead.
const noSubscribe = () => () => {};
const canShareOnThisDevice = () =>
  typeof navigator.share === "function" && window.matchMedia("(pointer: coarse)").matches;
const cannotShareOnServer = () => false;

// Copies text. The modern clipboard only works on https (or localhost); on a plain-http address (a phone
// testing on the home network) we fall back to the old copy command. Returns whether it worked.
async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const area = document.createElement("textarea");
      area.value = text;
      area.setAttribute("readonly", "");
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.append(area);
      area.select();
      const copied = document.execCommand("copy");
      area.remove();
      return copied;
    } catch {
      return false;
    }
  }
}

type PartyLobbyProps = {
  view: PartyView;
  send: (message: ClientMessage) => void;
  onLeave: () => void;
  error: string | null;
  errorCount: number; // goes up with every error from the server
  online: boolean; // the live connection is up (while it's down, changes would be lost or late)
  starting: boolean; // the host pressed Start and the server is picking the places
};

// The waiting room: the code to share, who's in, and the game settings. The host changes the settings
// (map, number of rounds, time per round, lock); everyone else sees them update live.
export function PartyLobby({ view, send, onLeave, error, errorCount, online, starting }: PartyLobbyProps) {
  const isHost = view.you === view.hostId;
  const host = view.players.find((player) => player.id === view.hostId);
  const others = view.players.length - 1;
  const full = view.players.length >= MAX_PARTY_PLAYERS;
  const canEdit = isHost && online;
  const canShare = useSyncExternalStore(noSubscribe, canShareOnThisDevice, cannotShareOnServer);

  const [copied, setCopied] = useState<"code" | "link" | "failed" | null>(null);
  const [confirmKick, setConfirmKick] = useState<string | null>(null);
  const [confirmLeave, setConfirmLeave] = useState(false);
  // The host's latest choices, shown at once instead of waiting for the server's echo. Only the host changes
  // settings, so these ARE the truth (the server is just catching up) — unless the server reported an error
  // since, then its settings are the truth again. The ref holds the same value for click handlers, so
  // several changes in a row each build on the previous one, even before the screen has re-rendered.
  type Draft = { settings: EditableSettings; errorCount: number };
  const [draft, setDraft] = useState<Draft | null>(null);
  const draftRef = useRef<Draft | null>(null);
  const timers = useRef<{ copied?: number; kick?: number }>({});

  useEffect(() => {
    const pending = timers.current;
    return () => {
      window.clearTimeout(pending.copied);
      window.clearTimeout(pending.kick);
    };
  }, []);

  const settings: EditableSettings = draft && draft.errorCount === errorCount ? draft.settings : view.settings;

  // A map that isn't in the list (e.g. one hidden later) still shows its real name instead of "World".
  const mapOptions = MAP_OPTIONS.some((option) => option.value === settings.mapId)
    ? MAP_OPTIONS
    : [...MAP_OPTIONS, { value: settings.mapId, label: view.settings.mapName, hint: "" }];

  const inviteLink = () => `${window.location.origin}/party?code=${view.code}`;

  function flash(state: "code" | "link" | "failed") {
    setCopied(state);
    window.clearTimeout(timers.current.copied);
    timers.current.copied = window.setTimeout(() => setCopied(null), state === "failed" ? 4000 : 1500);
  }

  async function copy(what: "code" | "link") {
    flash((await copyText(what === "code" ? view.code : inviteLink())) ? what : "failed");
  }

  async function share() {
    try {
      await navigator.share({ title: "WhereOnEarth party", text: `Join my WhereOnEarth party! Code: ${view.code}`, url: inviteLink() });
    } catch {
      // The player closed the share sheet: nothing to do.
    }
  }

  // Every change sends the FULL settings, built from what's on screen, so quick changes in a row
  // (rounds, then time) never undo each other while the server's echo is on its way.
  function changeSettings(changes: Partial<EditableSettings>) {
    const latest = draftRef.current && draftRef.current.errorCount === errorCount ? draftRef.current.settings : view.settings;
    const next = { ...latest, ...changes };
    draftRef.current = { settings: next, errorCount };
    setDraft(draftRef.current);
    send({
      type: "settings",
      mapId: next.mapId,
      rounds: next.rounds as (typeof ROUND_COUNT_CHOICES)[number],
      roundSeconds: next.roundSeconds as (typeof ROUND_TIME_CHOICES)[number],
      movement: next.movement,
      roadNames: next.roadNames,
    });
  }

  // Removing someone takes two clicks, so a slip of the mouse doesn't kick a friend.
  function kick(playerId: string) {
    window.clearTimeout(timers.current.kick);
    if (confirmKick === playerId) {
      setConfirmKick(null);
      send({ type: "kick", playerId });
      return;
    }
    setConfirmKick(playerId);
    timers.current.kick = window.setTimeout(() => setConfirmKick(null), 4000);
  }

  // The host leaving ends the party for everyone: ask first when there's anyone to end it for.
  function leave() {
    if (isHost && others > 0) setConfirmLeave(true);
    else onLeave();
  }

  return (
    <div className="grid flex-1 place-items-center px-3 py-4 sm:p-6">
      <section className={`flex w-full max-w-5xl flex-col gap-5 p-5 sm:p-7 ${GLASS_CARD}`}>
        {/* Code to share */}
        <header className="flex flex-col items-center gap-3 text-center sm:flex-row sm:justify-between sm:text-left">
          <div>
            <p className="flex flex-wrap items-center justify-center gap-2 text-xs font-semibold tracking-[0.25em] text-amber-300/90 uppercase sm:justify-start">
              Party code
              {view.locked && <Badge icon={Lock}>Locked</Badge>}
              {full && <Badge>Full</Badge>}
            </p>
            <p className="mt-1 font-mono text-4xl font-extrabold tracking-[0.2em] tabular-nums drop-shadow-[0_2px_14px_rgba(56,189,248,0.45)] select-all sm:text-5xl">
              {view.code.slice(0, 3)} {view.code.slice(3)}
            </p>
          </div>
          <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap sm:justify-end" aria-live="polite">
            <button type="button" onClick={() => copy("code")} className={GLASS_BUTTON}>
              {copied === "code" ? <Check aria-hidden="true" className="size-4" /> : <Copy aria-hidden="true" className="size-4" />}
              {copied === "code" ? "Copied!" : "Copy code"}
            </button>
            {canShare ? (
              <button type="button" onClick={share} className={GLASS_BUTTON}>
                <Share2 aria-hidden="true" className="size-4" /> Share invite
              </button>
            ) : (
              <button type="button" onClick={() => copy("link")} className={GLASS_BUTTON}>
                {copied === "link" ? <Check aria-hidden="true" className="size-4" /> : <Link2 aria-hidden="true" className="size-4" />}
                {copied === "link" ? (
                  "Copied!"
                ) : (
                  // One span, so the button's flex gap doesn't push the words apart.
                  <span>
                    Copy <span className="hidden sm:inline">invite </span>link
                  </span>
                )}
              </button>
            )}
            {copied === "failed" && (
              <p className="col-span-2 w-full text-xs text-rose-200 sm:text-right">
                Couldn&apos;t copy here — read the code out instead.
              </p>
            )}
          </div>
        </header>

        <div className="grid gap-5 md:grid-cols-[minmax(0,0.85fr)_minmax(0,1.3fr)]">
          {/* Players. On wide screens the list takes the settings' height and scrolls inside it. */}
          <div className="flex min-w-0 flex-col gap-2">
            <h2 className="text-sm font-semibold tracking-wider text-white/70 uppercase">
              Players {view.players.length}/{MAX_PARTY_PLAYERS}
            </h2>
            <div className="md:relative md:min-h-44 md:flex-1">
              <ul className="flex max-h-64 flex-col gap-1.5 overflow-y-auto pr-1 md:absolute md:inset-0 md:max-h-none">
                {view.players.map((player) => {
                  const confirming = confirmKick === player.id;
                  return (
                    <li
                      key={player.id}
                      className={`flex min-h-11 items-center gap-3 rounded-xl border border-white/10 bg-white/[0.07] px-3 py-1.5 inset-shadow-[0_1px_0_rgba(255,255,255,0.08)] ${player.connected ? "" : "opacity-60"}`}
                    >
                      <span
                        aria-hidden="true"
                        className="size-3.5 shrink-0 rounded-full ring-2 ring-white/70"
                        style={{ background: player.color }}
                      />
                      <span className="min-w-0 flex-1 truncate font-semibold" title={player.name}>
                        {player.name}
                        {player.id === view.you && <span className="font-normal text-white/55"> (you)</span>}
                      </span>
                      {!player.connected && (
                        <span className="flex shrink-0 items-center gap-1 text-xs text-white/70">
                          <WifiOff aria-hidden="true" className="size-3.5" /> Reconnecting
                        </span>
                      )}
                      {player.id === view.hostId && <Crown aria-label="Host" className="size-4 shrink-0 text-amber-300" />}
                      {isHost && player.id !== view.you && (
                        <button
                          type="button"
                          onClick={() => kick(player.id)}
                          disabled={!online}
                          aria-label={confirming ? `Confirm: remove ${player.name}` : `Remove ${player.name}`}
                          title={confirming ? "Click again to remove" : "Remove from party"}
                          className={`flex h-8 shrink-0 cursor-pointer items-center justify-center gap-1 rounded-lg text-sm font-semibold transition focus-visible:outline-2 focus-visible:outline-amber-300 disabled:cursor-not-allowed disabled:opacity-40 ${
                            confirming ? "bg-rose-600 px-2.5 text-white hover:bg-rose-500" : "w-8 text-white/60 hover:bg-white/10 hover:text-rose-300"
                          }`}
                        >
                          <UserX aria-hidden="true" className="size-4" />
                          {confirming && "Remove"}
                        </button>
                      )}
                    </li>
                  );
                })}
                {others === 0 && (
                  <li className="rounded-xl border border-dashed border-white/15 px-3 py-3 text-center text-sm text-white/60">
                    Share the code — friends appear here as they join.
                    {isHost && <span className="mt-1 block text-white/45">You can also start on your own.</span>}
                  </li>
                )}
              </ul>
            </div>
          </div>

          {/* Settings: the host changes them, everyone sees them */}
          <div className={`grid content-start gap-4 p-4 lg:grid-cols-2 ${GLASS_SECTION}`}>
            <div className="flex items-center justify-between gap-2 lg:col-span-2">
              <h2 className="text-sm font-semibold tracking-wider text-white/70 uppercase">Game settings</h2>
              {!isHost && <span className="text-xs text-white/55">Set by the host</span>}
            </div>

            <div className="lg:col-span-2">
              <Select
                label="Map"
                value={settings.mapId}
                options={mapOptions}
                onChange={(mapId) => changeSettings({ mapId })}
                disabled={!canEdit}
              />
            </div>
            <SegmentedControl
              label="Rounds"
              value={settings.rounds}
              segments={ROUND_SEGMENTS}
              onChange={(rounds) => changeSettings({ rounds })}
              disabled={!canEdit}
            />
            <SegmentedControl
              label="Time to guess"
              value={settings.roundSeconds}
              segments={TIME_SEGMENTS}
              onChange={(roundSeconds) => changeSettings({ roundSeconds })}
              disabled={!canEdit}
            />
            <SegmentedControl
              label="Movement"
              value={settings.movement}
              segments={MOVEMENT_SEGMENTS}
              onChange={(movement) => changeSettings({ movement })}
              disabled={!canEdit}
            />
            <SegmentedControl
              label="Road names"
              value={settings.roadNames ? "shown" : "hidden"}
              segments={[...ROAD_NAME_SEGMENTS]}
              onChange={(choice) => changeSettings({ roadNames: choice === "shown" })}
              disabled={!canEdit}
            />

            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 lg:col-span-2">
              <p className="flex items-center gap-2 text-xs text-white/65">
                <Clock aria-hidden="true" className="size-3.5 shrink-0" />
                {summary(settings)}
              </p>

              {isHost && (
                <button
                  type="button"
                  role="switch"
                  aria-checked={view.locked}
                  disabled={!online}
                  onClick={() => send({ type: "lock", locked: !view.locked })}
                  className="flex cursor-pointer items-center gap-3 rounded-xl px-1 py-1 text-left focus-visible:outline-2 focus-visible:outline-amber-300 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <span
                    aria-hidden="true"
                    className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${view.locked ? "bg-sky-500 inset-shadow-[0_1px_2px_rgba(0,0,0,0.25)]" : GLASS_FIELD}`}
                  >
                    <span
                      className={`absolute top-0.5 left-0.5 size-5 rounded-full bg-white shadow transition-transform ${view.locked ? "translate-x-5" : ""}`}
                    />
                  </span>
                  <span className="flex items-center gap-1.5 text-sm">
                    {view.locked ? <Lock aria-hidden="true" className="size-4" /> : <Unlock aria-hidden="true" className="size-4" />}
                    {view.locked ? "Locked — nobody new can join" : "Lock party"}
                  </span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Actions. Sticky: on short screens the Start button stays in view while the rest scrolls. */}
        <footer className="sticky bottom-0 z-10 -mx-5 -mb-5 flex flex-col gap-3 rounded-b-3xl border-t border-white/15 bg-slate-950/45 px-5 pt-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] backdrop-blur-xl sm:-mx-7 sm:-mb-7 sm:px-7 sm:pb-[max(1.75rem,env(safe-area-inset-bottom))]">
          {error && (
            <p className={ERROR_TEXT} role="alert">
              {error}
            </p>
          )}

          {/* (If everyone else leaves meanwhile, there's nobody to warn about: back to the normal buttons.) */}
          {confirmLeave && isHost && others > 0 ? (
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center" role="alertdialog" aria-labelledby="leave-warning">
              <p id="leave-warning" className={`${NOTICE_TEXT} flex-1`}>
                <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                You&apos;re the host: leaving ends the party for {others === 1 ? "the other player" : `all ${others} other players`}.
              </p>
              <div className="flex gap-3">
                <button type="button" autoFocus onClick={() => setConfirmLeave(false)} className={`${GLASS_BUTTON} flex-1`}>
                  Stay
                </button>
                <button type="button" onClick={onLeave} className={`${GLASS_DANGER_BUTTON} flex-1 whitespace-nowrap`}>
                  <LogOut aria-hidden="true" className="size-4" /> End party
                </button>
              </div>
            </div>
          ) : (
            <div className="flex gap-3">
              <button type="button" onClick={leave} className={`${GLASS_BUTTON} shrink-0`}>
                <LogOut aria-hidden="true" className="size-4" /> Leave
              </button>
              {isHost ? (
                <button
                  type="button"
                  onClick={() => send({ type: "start" })}
                  disabled={!online || starting}
                  aria-busy={starting}
                  className={`${GLASS_PRIMARY_BUTTON} flex-1`}
                >
                  {starting || !online ? (
                    <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
                  ) : (
                    <Play aria-hidden="true" className="size-4" />
                  )}
                  {starting ? "Picking the places…" : !online ? "Reconnecting…" : others === 0 ? "Start solo" : "Start game"}
                </button>
              ) : (
                <p
                  className={`flex flex-1 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-center text-white/80 ${GLASS_SECTION}`}
                  aria-live="polite"
                >
                  {host && !host.connected ? (
                    <>
                      <WifiOff aria-hidden="true" className="size-4 shrink-0" />
                      {host.name} lost connection — waiting for them to come back…
                    </>
                  ) : (
                    <>Waiting for {host?.name ?? "the host"} to start…</>
                  )}
                </p>
              )}
            </div>
          )}
        </footer>
      </section>
    </div>
  );
}

function Badge({ icon: Icon, children }: { icon?: typeof Lock; children: string }) {
  return (
    <span className={`${GLASS_CHIP} text-[0.65rem] tracking-wider text-white/90 normal-case`}>
      {Icon && <Icon aria-hidden="true" className="size-3" />}
      {children}
    </span>
  );
}
