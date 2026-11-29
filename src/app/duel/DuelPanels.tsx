"use client";

import { Check, Crown, Home, LoaderCircle, RotateCcw, Swords, TrendingDown, TrendingUp, Users, UserX } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef } from "react";
import { GLASS_BUTTON, GLASS_CARD, GLASS_PRIMARY_BUTTON } from "@/components/ui/glass";
import type { DuelPlayer, DuelView } from "@/lib/duel/protocol";
import { START_HEALTH } from "@/lib/duel/rules";
import { RESULT_CARD } from "../play/gameStyles";
import { displayName, duelTitle, sides } from "./duelUi";

// "Next round starting…": a slim bar that empties until the next round begins — words and a bar, no seconds,
// so it can't be mistaken for the round clock (which only shows while a round is played).
// `slim`: on small screens (the round card's one-row layout) only the bar shows, without the words.
function NextRoundBar({ nextAt, clockOffset, label, slim = false }: { nextAt: number | null; clockOffset: number; label: string; slim?: boolean }) {
  const barRef = useRef<HTMLDivElement>(null);
  // The clock difference is read once when the bar starts (later updates mustn't restart the animation).
  const offsetRef = useRef(clockOffset);
  useEffect(() => {
    offsetRef.current = clockOffset;
  });
  useEffect(() => {
    const bar = barRef.current;
    if (!bar || nextAt === null || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const remaining = Math.max(0, nextAt - (Date.now() + offsetRef.current));
    const animation = bar.animate([{ transform: "scaleX(1)" }, { transform: "scaleX(0)" }], {
      duration: remaining,
      easing: "linear",
      fill: "forwards",
    });
    return () => animation.cancel();
  }, [nextAt]);

  return (
    <div className={`flex w-full flex-col items-center gap-1.5 ${slim ? "compact:basis-full compact:gap-0" : ""}`}>
      <p className={`text-xs font-semibold tracking-wide text-white/70 ${slim ? "compact:hidden" : ""}`}>{label}</p>
      <div aria-hidden="true" className="h-1.5 w-full overflow-hidden rounded-full bg-white/15">
        <div ref={barRef} className="h-full origin-left rounded-full bg-gradient-to-r from-sky-400 to-blue-500" />
      </div>
    </div>
  );
}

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
  return (
    <div className="absolute inset-0 z-[550] grid place-items-center bg-slate-950/70 p-4 backdrop-blur-sm">
      <div className={`${GLASS_CARD} flex w-full max-w-2xl flex-col items-center gap-5 p-6 sm:p-8`} aria-live="polite">
        <p className="text-sm font-semibold tracking-wider text-white/60 uppercase">{duelTitle(view)}</p>
        <div className="grid w-full grid-cols-[1fr_auto_1fr] items-center gap-4">
          <div className="rounded-2xl border-l-4 border-blue-500 bg-blue-500/10 p-4">
            <Names players={ourPlayers} view={view} align="left" />
          </div>
          <Swords aria-label="versus" className="size-10 text-amber-300" />
          <div className="rounded-2xl border-r-4 border-amber-500 bg-amber-500/10 p-4">
            <Names players={theirPlayers} view={view} align="right" />
          </div>
        </div>
        <p className="text-white/75">{START_HEALTH.toLocaleString()} health each</p>
        <div className="w-full max-w-xs">
          <NextRoundBar nextAt={view.nextAt} clockOffset={clockOffset} label="Get ready — round 1 is about to start" />
        </div>
      </div>
    </div>
  );
}

// After each round: both sides' best score, and who lost how much health.
export function DuelRoundCard({ view, clockOffset }: { view: DuelView; clockOffset: number }) {
  const result = view.result;
  if (!result) return null;
  const { ours, theirs } = sides(view);
  const damage = result.damage;
  const line = !damage
    ? "A tie — nobody loses health."
    : damage.team === ours
      ? `You lose ${damage.amount.toLocaleString()} health`
      : `They lose ${damage.amount.toLocaleString()} health`;

  // A nearly solid dark card (RESULT_CARD): it sits on the bright map, where see-through glass washed out.
  // On small screens (`compact:`) it is a slim card: the place on top, then scores + damage in one row, the bar.
  const scoreBox = "rounded-xl px-3 py-2.5 ring-1 compact:rounded-lg compact:px-2 compact:py-1";
  const scoreLabel = "block text-xs font-semibold compact:text-[10px]";
  const scoreValue = "text-3xl font-extrabold text-white tabular-nums compact:text-lg";
  return (
    <section
      aria-live="polite"
      className={`${RESULT_CARD} absolute bottom-6 left-1/2 z-[500] flex w-[calc(100%-1.5rem)] max-w-md -translate-x-1/2 flex-col items-center gap-3 p-5 text-center compact:bottom-2 compact:max-w-xl compact:flex-row compact:flex-wrap compact:gap-x-3 compact:gap-y-1.5 compact:rounded-xl compact:px-3 compact:py-2`}
    >
      <p className="text-sm font-semibold tracking-[0.18em] text-white/85 uppercase compact:basis-full compact:text-[11px] compact:tracking-[0.12em]">
        Round {result.roundNumber} · it was <strong className="text-white normal-case tracking-normal">{result.country}</strong>
      </p>
      <div className="grid w-full grid-cols-2 gap-3 compact:w-auto compact:min-w-0 compact:flex-1 compact:gap-2">
        <p className={`${scoreBox} bg-blue-600/35 ring-blue-400/50`}>
          <span className={`${scoreLabel} text-blue-100`}>{view.mode === "2v2" ? "Your team" : "You"}</span>
          <span className={scoreValue}>{result.teamScores[ours].toLocaleString()}</span>
        </p>
        <p className={`${scoreBox} bg-amber-600/35 ring-amber-400/50`}>
          <span className={`${scoreLabel} text-amber-100`}>{view.mode === "2v2" ? "Their team" : "Opponent"}</span>
          <span className={scoreValue}>{result.teamScores[theirs].toLocaleString()}</span>
        </p>
      </div>
      <p
        className={`rounded-full px-4 py-1.5 text-lg font-bold ring-1 compact:shrink-0 compact:px-3 compact:py-1 compact:text-sm ${
          !damage
            ? "bg-white/10 text-white ring-white/25"
            : damage.team === ours
              ? "bg-rose-500/20 text-rose-200 ring-rose-400/50"
              : "bg-emerald-500/20 text-emerald-200 ring-emerald-400/50"
        }`}
      >
        {line}
        {damage && result.multiplier > 1 && <span className="ml-1.5 text-sm text-amber-200">(×{result.multiplier})</span>}
      </p>
      <NextRoundBar nextAt={view.nextAt} clockOffset={clockOffset} label="Next round starting…" slim />
    </section>
  );
}

// Public 2 vs 2, after the end: what your teammate chose — gone, wants to play again, or still deciding.
function TeammateStatus({ teammate, here, youVoted }: { teammate: DuelPlayer; here: boolean; youVoted: boolean }) {
  const line = "flex min-w-0 items-center gap-1.5 text-sm compact:text-xs";
  const name = <strong className="truncate">{teammate.name}</strong>;
  if (!here) {
    return (
      <p className={`${line} text-rose-200`}>
        <UserX aria-hidden="true" className="size-4 shrink-0" /> {name} left
      </p>
    );
  }
  if (teammate.playAgain) {
    return (
      <p className={`${line} text-emerald-200`}>
        <Check aria-hidden="true" className="size-4 shrink-0" /> {name} wants to play again
      </p>
    );
  }
  return (
    <p className={`${line} text-white/75`}>
      <LoaderCircle aria-hidden="true" className="size-4 shrink-0 animate-spin" /> {youVoted ? <>Waiting for {name}…</> : <>{name} is deciding…</>}
    </p>
  );
}

// The end: who won, final health, and (ranked) the rating change. Public 2 vs 2: play again with the same teammate.
export function DuelFinal({
  view,
  onPlayAgain,
  onPlayAgainTogether,
}: {
  view: DuelView;
  onPlayAgain: (() => void) | null;
  onPlayAgainTogether: (() => void) | null;
}) {
  const { ours, theirs, ourPlayers } = sides(view);
  const teammate = onPlayAgainTogether ? (ourPlayers.find((player) => player.id !== view.you) ?? null) : null;
  const teammateHere = teammate !== null && teammate.connected && !teammate.left;
  const youVoted = view.players.find((player) => player.id === view.you)?.playAgain ?? false;
  const together = teammate !== null && teammateHere && onPlayAgainTogether !== null;
  const won = view.winner === ours;
  const draw = view.winner === "draw";
  const change = view.ratingChanges?.[view.you];
  const opponentsLeft = view.players.filter((player) => player.team === theirs).every((player) => player.left);
  // Small screens: compact buttons for the slim card.
  const slimButton = "whitespace-nowrap compact:py-1.5 compact:text-sm";

  // A card floating at the bottom of the map of every round. On small screens (`compact:`) it is a SLIM card,
  // like the round results: the result, health and rating on one or two lines, then the buttons — so the map
  // stays visible instead of the card taking the bottom half of the screen.
  return (
    <section
      aria-live="polite"
      className="absolute bottom-6 left-1/2 z-[500] flex max-h-[60%] w-[28rem] max-w-[calc(100%-1.5rem)] -translate-x-1/2 flex-col items-center gap-4 overflow-y-auto rounded-3xl border border-white/10 bg-gradient-to-b from-[#062a5f]/95 to-[#020f2b]/95 p-5 text-center shadow-2xl backdrop-blur-md compact:bottom-2 compact:w-[calc(100%-1.5rem)] compact:max-w-xl compact:flex-row compact:flex-wrap compact:justify-center compact:gap-x-3 compact:gap-y-1.5 compact:rounded-xl compact:px-3 compact:py-2"
    >
      <p className="text-sm font-semibold tracking-wider text-white/60 uppercase compact:hidden">{duelTitle(view)}</p>
      <h1 className={`flex items-center gap-2 text-4xl font-extrabold compact:gap-1.5 compact:text-2xl ${draw ? "" : won ? "text-amber-300" : "text-rose-300"}`}>
        {won && <Crown aria-hidden="true" className="size-8 compact:size-6" />}
        {draw ? "Draw" : won ? "Victory!" : "Defeat"}
      </h1>
      {opponentsLeft && won && (
        <p className="-mt-2 text-white/75 compact:mt-0 compact:text-xs">Your opponent{view.mode === "2v2" ? "s" : ""} left the duel.</p>
      )}
      <p className="text-white/80 compact:text-xs">
        Health left: <strong className="text-white tabular-nums">{view.health[ours].toLocaleString()}</strong> vs{" "}
        <strong className="text-white tabular-nums">{view.health[theirs].toLocaleString()}</strong> · {view.history.length}{" "}
        {view.history.length === 1 ? "round" : "rounds"}
      </p>

      {view.ranked &&
        (change ? (
          <p
            className={`flex items-center gap-2 rounded-xl px-4 py-2 text-lg font-bold compact:gap-1.5 compact:rounded-lg compact:px-2.5 compact:py-1 compact:text-sm ${change.after >= change.before ? "bg-emerald-500/15 text-emerald-200" : "bg-rose-500/15 text-rose-200"}`}
          >
            {change.after >= change.before ? (
              <TrendingUp aria-hidden="true" className="size-5 compact:size-4" />
            ) : (
              <TrendingDown aria-hidden="true" className="size-5 compact:size-4" />
            )}
            Rating {change.before} → {change.after} ({change.after - change.before >= 0 ? "+" : ""}
            {change.after - change.before})
          </p>
        ) : (
          <p className="flex items-center gap-2 text-white/70 compact:text-xs">
            <LoaderCircle aria-hidden="true" className="size-4 animate-spin" /> Updating your rating…
          </p>
        ))}

      {teammate && <TeammateStatus teammate={teammate} here={teammateHere} youVoted={youVoted} />}

      {/* Small screens: the three buttons share one row, so the card stays slim. */}
      <div className={`grid w-full grid-cols-2 gap-2 compact:basis-full ${together ? "compact:grid-cols-3" : ""}`}>
        {together && (
          <button
            type="button"
            onClick={onPlayAgainTogether}
            disabled={youVoted}
            aria-busy={youVoted}
            className={`${GLASS_PRIMARY_BUTTON} ${slimButton} col-span-2 min-w-0 compact:col-span-1`}
          >
            {youVoted ? <LoaderCircle aria-hidden="true" className="size-4 shrink-0 animate-spin" /> : <Users aria-hidden="true" className="size-4 shrink-0" />}
            {/* Small screens: short words (the line above already names your teammate). */}
            <span className="truncate compact:hidden">{youVoted ? `Waiting for ${teammate.name}…` : `Play again with ${teammate.name}`}</span>
            <span className="hidden truncate compact:inline">{youVoted ? "Waiting…" : "Play again"}</span>
          </button>
        )}
        {onPlayAgain && (
          // With a teammate to play again with, this is the other choice: a new duel (and a new teammate).
          <button type="button" onClick={onPlayAgain} className={`${together ? GLASS_BUTTON : GLASS_PRIMARY_BUTTON} ${slimButton}`}>
            <RotateCcw aria-hidden="true" className="size-4" /> Find another duel
          </button>
        )}
        <Link href="/" className={`${GLASS_BUTTON} ${slimButton} ${onPlayAgain ? "" : "col-span-2"}`}>
          <Home aria-hidden="true" className="size-4" /> Home
        </Link>
      </div>
    </section>
  );
}
