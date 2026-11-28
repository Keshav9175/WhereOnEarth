"use client";

import { Crown, Home, LoaderCircle, RotateCcw, Swords, TrendingDown, TrendingUp } from "lucide-react";
import Link from "next/link";
import { GLASS_BUTTON, GLASS_CARD, GLASS_PRIMARY_BUTTON } from "@/components/ui/glass";
import type { DuelPlayer, DuelView } from "@/lib/duel/protocol";
import { START_HEALTH } from "@/lib/duel/rules";
import { GLASS } from "../play/gameStyles";
import { displayName, duelTitle, sides } from "./duelUi";
import { useSecondsUntil } from "./DuelHud";

function Names({ players, view, align }: { players: DuelPlayer[]; view: DuelView; align: "left" | "right" }) {
  return (
    <ul className={`flex flex-col gap-1 ${align === "right" ? "items-end text-right" : "items-start"}`}>
      {players.map((player) => (
        <li key={player.id} className="text-xl font-extrabold sm:text-2xl">
          {displayName(view, player)}
          {player.rating !== null && <span className="ml-2 text-sm font-semibold text-amber-200 tabular-nums">{player.rating}</span>}
        </li>
      ))}
    </ul>
  );
}

// "You vs them" for a few seconds before round 1.
export function DuelIntro({ view, clockOffset }: { view: DuelView; clockOffset: number }) {
  const { ourPlayers, theirPlayers } = sides(view);
  const seconds = useSecondsUntil(view.nextAt, clockOffset);
  return (
    <div className="absolute inset-0 z-[550] grid place-items-center bg-slate-950/70 p-4 backdrop-blur-sm">
      <div className={`${GLASS_CARD} flex w-full max-w-2xl flex-col items-center gap-5 p-6 sm:p-8`} aria-live="polite">
        <p className="text-sm font-semibold tracking-wider text-white/60 uppercase">{duelTitle(view)}</p>
        <div className="grid w-full grid-cols-[1fr_auto_1fr] items-center gap-4">
          <div className="rounded-2xl border-l-4 border-blue-500 bg-blue-500/10 p-4">
            <Names players={ourPlayers} view={view} align="left" />
          </div>
          <Swords aria-label="versus" className="size-10 text-amber-300" />
          <div className="rounded-2xl border-r-4 border-red-500 bg-red-500/10 p-4">
            <Names players={theirPlayers} view={view} align="right" />
          </div>
        </div>
        <p className="text-white/75">
          {START_HEALTH.toLocaleString()} health each · round 1 in <strong className="text-white tabular-nums">{seconds ?? 0}s</strong>
        </p>
      </div>
    </div>
  );
}

// After each round: both sides' best score, and who lost how much health.
export function DuelRoundCard({ view }: { view: DuelView }) {
  const result = view.result;
  if (!result) return null;
  const { ours, theirs } = sides(view);
  const damage = result.damage;
  const line = !damage
    ? "A tie — nobody loses health."
    : damage.team === ours
      ? `You lose ${damage.amount.toLocaleString()} health`
      : `They lose ${damage.amount.toLocaleString()} health`;

  return (
    <section
      aria-live="polite"
      className={`${GLASS} absolute bottom-6 left-1/2 z-[500] flex w-[calc(100%-1.5rem)] max-w-md -translate-x-1/2 flex-col items-center gap-3 p-5 text-center`}
    >
      <p className="text-sm tracking-[0.2em] text-white/70 uppercase">
        Round {result.roundNumber} · it was <strong className="text-white normal-case tracking-normal">{result.country}</strong>
      </p>
      <div className="grid w-full grid-cols-2 gap-3">
        <p className="rounded-xl bg-blue-500/15 px-3 py-2">
          <span className="block text-xs text-white/70">{view.mode === "2v2" ? "Your team" : "You"}</span>
          <span className="text-2xl font-extrabold tabular-nums">{result.teamScores[ours].toLocaleString()}</span>
        </p>
        <p className="rounded-xl bg-red-500/15 px-3 py-2">
          <span className="block text-xs text-white/70">{view.mode === "2v2" ? "Their team" : "Opponent"}</span>
          <span className="text-2xl font-extrabold tabular-nums">{result.teamScores[theirs].toLocaleString()}</span>
        </p>
      </div>
      <p className={`text-lg font-bold ${!damage ? "text-white" : damage.team === ours ? "text-rose-300" : "text-emerald-300"}`}>
        {line}
        {damage && result.multiplier > 1 && <span className="ml-1 text-sm text-amber-200">(×{result.multiplier})</span>}
      </p>
    </section>
  );
}

// The end: who won, final health, and (ranked) the rating change.
export function DuelFinal({ view, onPlayAgain }: { view: DuelView; onPlayAgain: (() => void) | null }) {
  const { ours, theirs } = sides(view);
  const won = view.winner === ours;
  const draw = view.winner === "draw";
  const change = view.ratingChanges?.[view.you];
  const opponentsLeft = view.players.filter((player) => player.team === theirs).every((player) => player.left);

  return (
    <section
      aria-live="polite"
      className="absolute inset-x-0 bottom-0 z-[500] flex max-h-[60%] flex-col items-center gap-4 overflow-y-auto border-t border-white/10 bg-gradient-to-b from-[#062a5f]/95 to-[#020f2b]/95 p-5 text-center shadow-2xl backdrop-blur-md sm:inset-x-auto sm:bottom-6 sm:left-1/2 sm:w-[28rem] sm:-translate-x-1/2 sm:rounded-3xl sm:border"
    >
      <p className="text-sm font-semibold tracking-wider text-white/60 uppercase">{duelTitle(view)}</p>
      <h1 className={`flex items-center gap-2 text-4xl font-extrabold ${draw ? "" : won ? "text-amber-300" : "text-rose-300"}`}>
        {won && <Crown aria-hidden="true" className="size-8" />}
        {draw ? "Draw" : won ? "Victory!" : "Defeat"}
      </h1>
      {opponentsLeft && won && <p className="-mt-2 text-white/75">Your opponent{view.mode === "2v2" ? "s" : ""} left the duel.</p>}
      <p className="text-white/80">
        Health left: <strong className="text-white tabular-nums">{view.health[ours].toLocaleString()}</strong> vs{" "}
        <strong className="text-white tabular-nums">{view.health[theirs].toLocaleString()}</strong> · {view.history.length}{" "}
        {view.history.length === 1 ? "round" : "rounds"}
      </p>

      {view.ranked &&
        (change ? (
          <p className={`flex items-center gap-2 rounded-xl px-4 py-2 text-lg font-bold ${change.after >= change.before ? "bg-emerald-500/15 text-emerald-200" : "bg-rose-500/15 text-rose-200"}`}>
            {change.after >= change.before ? <TrendingUp aria-hidden="true" className="size-5" /> : <TrendingDown aria-hidden="true" className="size-5" />}
            Rating {change.before} → {change.after} ({change.after - change.before >= 0 ? "+" : ""}
            {change.after - change.before})
          </p>
        ) : (
          <p className="flex items-center gap-2 text-white/70">
            <LoaderCircle aria-hidden="true" className="size-4 animate-spin" /> Updating your rating…
          </p>
        ))}

      <div className="grid w-full grid-cols-2 gap-2">
        {onPlayAgain && (
          <button type="button" onClick={onPlayAgain} className={`${GLASS_PRIMARY_BUTTON} whitespace-nowrap`}>
            <RotateCcw aria-hidden="true" className="size-4" /> Find another duel
          </button>
        )}
        <Link href="/" className={`${GLASS_BUTTON} whitespace-nowrap ${onPlayAgain ? "" : "col-span-2"}`}>
          <Home aria-hidden="true" className="size-4" /> Home
        </Link>
      </div>
    </section>
  );
}
