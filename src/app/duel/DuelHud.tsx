"use client";

import { useEffect, useState } from "react";
import { ArrowLeft, Check, WifiOff } from "lucide-react";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import type { DuelPlayer, DuelView } from "@/lib/duel/protocol";
import { START_HEALTH } from "@/lib/duel/rules";
import { GLASS } from "../play/gameStyles";
import { displayName, sides } from "./duelUi";

// Seconds until a server-clock moment (endsAt / nextAt), ticking every quarter second.
export function useSecondsUntil(at: number | null, clockOffset: number): number | null {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (at === null) return;
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, [at]);
  if (at === null) return null;
  return Math.max(0, Math.ceil((at - (now + clockOffset)) / 1000));
}

function HealthBar({ health, players, view, align, ours }: { health: number; players: DuelPlayer[]; view: DuelView; align: "left" | "right"; ours: boolean }) {
  const percent = Math.max(0, Math.min(100, (health / START_HEALTH) * 100));
  const low = percent <= 25;
  return (
    <div className={`flex w-full max-w-72 flex-col gap-1.5 ${align === "right" ? "items-end" : "items-start"}`}>
      <div className="w-full rounded-2xl border border-white/15 bg-slate-950/75 p-1.5 shadow-xl backdrop-blur-md">
        <div className="relative h-8 overflow-hidden rounded-xl bg-white/10" role="meter" aria-valuemin={0} aria-valuemax={START_HEALTH} aria-valuenow={health} aria-label={ours ? "Your health" : "Opponents' health"}>
          <div
            className={`absolute inset-y-0 rounded-xl transition-[width] duration-700 ease-out ${align === "right" ? "right-0" : "left-0"} ${
              ours ? (low ? "bg-gradient-to-r from-rose-400 to-rose-500" : "bg-gradient-to-r from-sky-400 to-blue-600") : "bg-gradient-to-r from-amber-400 to-orange-500"
            }`}
            style={{ width: `${percent}%` }}
          />
          <p className="relative grid h-full place-items-center text-sm font-extrabold tabular-nums drop-shadow">
            <span>
              {health.toLocaleString()}
              <span className="text-xs font-semibold text-white/75"> / {START_HEALTH.toLocaleString()}</span>
            </span>
          </p>
        </div>
      </div>
      <div className={`flex flex-wrap gap-1.5 ${align === "right" ? "justify-end" : ""}`}>
        {players.map((player) => (
          <p key={player.id} className={`${GLASS} flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-semibold ${player.connected ? "" : "opacity-55"}`}>
            <span className="max-w-28 truncate">{displayName(view, player)}</span>
            {player.rating !== null && <span className="text-xs text-amber-200/90 tabular-nums">{player.rating}</span>}
            {player.guessed && <Check aria-label="Guessed" className="size-4 text-emerald-300" />}
            {!player.connected && <WifiOff aria-label={player.left ? "Left" : "Reconnecting"} className="size-3.5" />}
          </p>
        ))}
      </div>
    </div>
  );
}

// "Leave the duel": the first click asks, the second leaves (mid-duel, leaving forfeits).
// The back button. While a round is being played (or about to start) it asks first, in a popup in the middle of
// the screen. Once the round is over — its results, or the end of the duel — it leaves straight away.
// Leaving before the end of the duel = losing it (the opponent wins at once).
function LeaveButton({ onLeave, confirm, ranked }: { onLeave: () => void; confirm: boolean; ranked: boolean }) {
  const [asking, setAsking] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => (confirm ? setAsking(true) : onLeave())}
        aria-label="Leave the duel"
        aria-haspopup={confirm ? "dialog" : undefined}
        className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-full border border-white/15 bg-slate-950/70 shadow-xl backdrop-blur-md hover:bg-slate-900 focus-visible:outline-2 focus-visible:outline-white"
      >
        <ArrowLeft aria-hidden="true" className="size-5" />
      </button>
      <ConfirmDialog
        open={asking}
        title="Leave this duel?"
        message={ranked ? "Leaving now counts as a loss, and your rating goes down." : "Leaving now means you lose this duel."}
        confirmLabel="Leave"
        onConfirm={onLeave}
        onCancel={() => setAsking(false)}
      />
    </>
  );
}

// The top of the duel screen: your side's health on the left, theirs on the right, and — only while a round is
// being played — the round clock in the middle (with the damage multiplier once it kicks in). Between rounds
// there is NO clock: a countdown there looked like the game clock. The round card shows a slim bar instead.
export function DuelHud({ view, clockOffset, onLeave }: { view: DuelView; clockOffset: number; onLeave: () => void }) {
  const { ours, theirs, ourPlayers, theirPlayers } = sides(view);
  const inRound = view.phase === "round";
  const secondsLeft = useSecondsUntil(inRound ? view.endsAt : null, clockOffset);
  const urgent = inRound && secondsLeft !== null && secondsLeft <= 10;

  return (
    <header className="mobile-party-hud pointer-events-none absolute inset-x-0 top-0 z-[600] grid grid-cols-[1fr_auto_1fr] items-start gap-2 p-3 sm:p-4">
      <div className="pointer-events-auto flex items-start gap-2">
        <LeaveButton onLeave={onLeave} confirm={view.phase === "round" || view.phase === "intro"} ranked={view.ranked} />
        <div className="hidden min-w-0 flex-1 sm:block">
          <HealthBar health={view.health[ours]} players={ourPlayers} view={view} align="left" ours />
        </div>
      </div>

      {inRound ? (
        <div
          className={`mobile-party-clock pointer-events-auto flex min-w-28 flex-col items-center rounded-2xl border px-5 py-2 shadow-xl backdrop-blur-md transition-colors ${
            urgent ? "border-rose-300/50 bg-rose-700/80" : "border-white/15 bg-emerald-800/80"
          }`}
        >
          <span className="text-xs font-semibold tracking-wide text-white/80">Round {view.roundNumber}</span>
          <span className="mobile-party-clock-value text-3xl font-extrabold tabular-nums">{secondsLeft === null ? "–" : `${secondsLeft}s`}</span>
          {view.multiplier > 1 && (
            <span className="mt-0.5 rounded-full bg-amber-400/90 px-2 text-xs font-extrabold text-slate-950">×{view.multiplier} damage</span>
          )}
        </div>
      ) : (
        <div />
      )}

      <div className="pointer-events-auto col-start-3 flex justify-end">
        <div className="hidden w-full justify-end sm:flex">
          <HealthBar health={view.health[theirs]} players={theirPlayers} view={view} align="right" ours={false} />
        </div>
      </div>

      {/* Phones: both health bars as one compact strip under the clock. */}
      <div className="pointer-events-auto col-span-3 grid grid-cols-2 gap-2 sm:hidden">
        <p className={`${GLASS} rounded-xl px-3 py-1.5 text-sm font-bold tabular-nums`}>You {view.health[ours].toLocaleString()}</p>
        <p className={`${GLASS} rounded-xl px-3 py-1.5 text-right text-sm font-bold tabular-nums text-amber-200`}>Them {view.health[theirs].toLocaleString()}</p>
      </div>
    </header>
  );
}
