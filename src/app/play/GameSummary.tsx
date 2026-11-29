"use client";

import "flag-icons/css/flag-icons.min.css";
import Link from "next/link";
import { useEffect, useRef } from "react";
import { Flag, House, LoaderCircle, RotateCcw } from "lucide-react";
import { rateGame } from "@/lib/game/rating";
import { MAX_SCORE } from "@/lib/game/scoring";
import type { PublicGame } from "@/server/services/publicGame";
import { PRIMARY_BUTTON, QUIET_BUTTON } from "./gameStyles";

type GameSummaryProps = {
  game: PublicGame;
  onPlayAgain: () => void;
  busy: boolean;
  // The round shown on the map (null = all rounds). The map itself is PlayGame's shared Google map.
  focusedRound: number | null;
  onFocusRound: (round: number | null) => void;
};

// Where the summary map sits, next to the results panel below (PlayGame places its shared Google map here):
// - phones on their side and short wide windows (`short-wide:`): map on the left ~70 %, results on the right;
// - wide screens (`lg:`): map everywhere left of the 26rem results panel;
// - otherwise (tall and narrow): map on top, results underneath.
export const SUMMARY_MAP_BOX =
  "inset-x-0 top-0 h-[46%] lg:right-[26rem] lg:h-full short-wide:right-[max(30%,15rem)] short-wide:h-full";

const PANEL =
  "absolute inset-x-0 bottom-0 z-20 flex h-[54%] flex-col border-t border-white/10 bg-[#061a3d] text-white selection:bg-sky-400/30 " +
  "lg:inset-y-0 lg:left-auto lg:h-full lg:w-[26rem] lg:border-t-0 lg:border-l " +
  "short-wide:inset-y-0 short-wide:left-auto short-wide:h-full short-wide:w-[max(30%,15rem)] short-wide:border-t-0 short-wide:border-l";

// Same blues as the map pins (src/lib/map/pinSvg.ts): your numbered guess pins and the real place's red flag.
const GUESS_BLUE = "#2563eb";
const ANSWER_RED = "#dc2626";

function distance(km: number | null) {
  const value = km ?? 0;
  if (value < 1) return `${Math.round(value * 1000)} m`;
  if (value < 10) return `${value.toFixed(1)} km`;
  return `${Math.round(value).toLocaleString()} km`;
}

// One segment per round, filled by that round's score: how the total was made, at a glance. The best round is amber;
// while one round is shown on the map, the others dim. The fills grow in once, one after another, when it appears.
function RoundTrack({ game, best, focusedRound }: { game: PublicGame; best: number; focusedRound: number | null }) {
  const fillsRef = useRef<(HTMLSpanElement | null)[]>([]);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const animations = fillsRef.current.map((fill, index) =>
      fill?.animate([{ transform: "scaleX(0)" }, { transform: fill.style.transform }], {
        duration: 700,
        delay: 150 + index * 90,
        easing: "cubic-bezier(0.16, 1, 0.3, 1)",
        fill: "backwards",
      }),
    );
    return () => animations.forEach((animation) => animation?.cancel());
  }, []);

  return (
    <div aria-hidden="true" className="mt-4 grid grid-cols-5 gap-1 short-wide:mt-3">
      {game.rounds.map((round, index) => {
        const dimmed = focusedRound !== null && focusedRound !== round.roundNumber;
        return (
          <span key={round.roundNumber} className={`h-1.5 overflow-hidden rounded-full bg-white/10 transition-opacity ${dimmed ? "opacity-40" : ""}`}>
            <span
              ref={(element) => {
                fillsRef.current[index] = element;
              }}
              className={`block h-full origin-left rounded-full ${round.roundNumber === best ? "bg-amber-300" : "bg-sky-400"}`}
              style={{ transform: `scaleX(${(round.score ?? 0) / MAX_SCORE})` }}
            />
          </span>
        );
      })}
    </div>
  );
}

// End of the game: the results next to the map of every round (PlayGame places the map with SUMMARY_MAP_BOX).
// The score leads; the five-part track shows how it was made; each round is a row you can tap to see it on the map,
// numbered like its pins. Play again / Home stay at the bottom while the rounds scroll on small screens.
export function GameSummary({ game, onPlayAgain, busy, focusedRound, onFocusRound }: GameSummaryProps) {
  const maxTotal = MAX_SCORE * game.totalRounds;
  const rating = rateGame(game.totalScore, maxTotal);
  const best = game.rounds.reduce((top, round) => ((round.score ?? 0) > (top.score ?? 0) ? round : top)).roundNumber;

  return (
    <section aria-label="Game results" className={PANEL}>
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-6 pt-7 pb-5 [scrollbar-color:rgb(255_255_255/0.2)_transparent] [scrollbar-width:thin] short-wide:px-3 short-wide:pt-3 short-wide:pb-2">
        <header>
          <h1 className="text-5xl leading-none font-extrabold tracking-tight tabular-nums short-wide:text-3xl">
            {game.totalScore.toLocaleString()}
            <span className="sr-only"> points</span>
          </h1>
          <p className="mt-2 text-sm text-white/55 short-wide:mt-1 short-wide:text-xs">
            of {maxTotal.toLocaleString()} · <strong className="font-bold text-amber-200">{rating.title}</strong>
          </p>
          <RoundTrack game={game} best={best} focusedRound={focusedRound} />
          <p className="mt-4 text-sm leading-relaxed text-white/70 short-wide:hidden">{rating.line}</p>
        </header>

        <div className="mt-7 flex items-baseline justify-between gap-3 short-wide:mt-3">
          <h2 className="text-sm font-bold text-white/85 short-wide:sr-only">Rounds</h2>
          {focusedRound === null ? (
            <p className="text-xs text-white/45 short-wide:hidden">Tap a round to see it on the map</p>
          ) : (
            <button
              type="button"
              onClick={() => onFocusRound(null)}
              className="cursor-pointer rounded text-xs font-semibold text-sky-300 underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white short-wide:ml-auto"
            >
              Show all rounds
            </button>
          )}
        </div>

        {/* Round by round. Each row is a button that shows that round on the map. */}
        <ol className="mt-2 flex flex-col gap-1 short-wide:mt-1 short-wide:gap-0.5">
          {game.rounds.map((round) => {
            const focused = focusedRound === round.roundNumber;
            const isBest = round.roundNumber === best;
            return (
              <li key={round.roundNumber}>
                <button
                  type="button"
                  aria-pressed={focused}
                  onClick={() => onFocusRound(focused ? null : round.roundNumber)}
                  className={`grid w-full cursor-pointer grid-cols-[auto_1fr_auto] items-center gap-x-3 rounded-xl px-2.5 py-2 text-left transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-white short-wide:gap-x-2 short-wide:rounded-lg short-wide:px-1.5 short-wide:py-1 ${
                    focused ? "bg-white/[0.09] ring-1 ring-sky-400/50" : "hover:bg-white/[0.05]"
                  }`}
                >
                  {/* Numbered like its pin on the map. */}
                  <span
                    className="grid size-6 place-items-center rounded-full text-xs font-bold text-white tabular-nums ring-2 ring-white/90 short-wide:size-5 short-wide:text-[10px] short-wide:ring-[1.5px]"
                    style={{ background: GUESS_BLUE }}
                  >
                    {round.roundNumber}
                  </span>
                  <span className="min-w-0">
                    <span className="flex min-w-0 items-center gap-2 short-wide:gap-1.5">
                      {round.countryCode && (
                        <span aria-hidden="true" className={`fi fi-${round.countryCode.toLowerCase()} shrink-0 rounded-[2px] text-sm short-wide:text-xs`} />
                      )}
                      <span className="truncate font-semibold short-wide:text-sm">{round.country ?? "—"}</span>
                    </span>
                    <span className="block text-sm text-white/55 tabular-nums short-wide:text-[11px] short-wide:leading-tight">
                      {distance(round.distanceKm)} away
                    </span>
                  </span>
                  <span className={`text-right font-bold tabular-nums short-wide:text-sm ${isBest ? "text-amber-200" : ""}`}>
                    {(round.score ?? 0).toLocaleString()}
                    {isBest && <span className="sr-only"> (your best round)</span>}
                  </span>
                  <span className="sr-only">{focused ? "Shown on the map" : "Show this round on the map"}</span>
                </button>
              </li>
            );
          })}
        </ol>

        {/* What the pins mean (wide screens; on phones the numbered badges already match the pins). */}
        <p className="mt-auto flex items-center gap-5 pt-6 text-xs text-white/55 short-wide:hidden">
          <span className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-full ring-2 ring-white" style={{ background: GUESS_BLUE }} /> Your guess
          </span>
          <span className="flex items-center gap-1.5">
            <Flag aria-hidden="true" className="size-3.5" style={{ color: ANSWER_RED, fill: ANSWER_RED }} /> Real location
          </span>
        </p>
      </div>

      <footer className="flex gap-2 border-t border-white/10 px-6 py-4 short-wide:px-3 short-wide:py-2">
        <button
          type="button"
          onClick={onPlayAgain}
          disabled={busy}
          aria-busy={busy}
          className={`${PRIMARY_BUTTON} flex-1 short-wide:px-3 short-wide:py-2 short-wide:text-sm`}
        >
          {busy ? <LoaderCircle aria-hidden="true" className="size-4 animate-spin" /> : <RotateCcw aria-hidden="true" className="size-4" />}
          {busy ? "Starting…" : "Play again"}
        </button>
        <Link href="/" aria-label="Home" className={`${QUIET_BUTTON} short-wide:px-2.5 short-wide:py-2`}>
          <House aria-hidden="true" className="size-4" />
          <span className="short-wide:hidden">Home</span>
        </Link>
      </footer>
    </section>
  );
}
