"use client";

import { useEffect, useRef, useState } from "react";
import { Check, MapPin } from "lucide-react";
import { GoogleGameMap, type GameMapView, type PartyMapRound } from "@/components/GoogleGameMap";
import { StreetViewPanorama } from "@/components/StreetViewPanorama";
import type { DuelClientMessage, DuelRoundResult, DuelView } from "@/lib/duel/protocol";
import { isCompactScreen } from "@/lib/compactScreen";
import type { Coordinates } from "@/types/geo";
import { GLASS, GUESSED_STATUS, GUESSED_TEXT, guessButtonClass } from "../play/gameStyles";
import { GuessMapControls } from "../play/GuessMapControls";
import { useGuessMapExpansion } from "../play/useGuessMapExpansion";
import { useGuessMapSize } from "../play/useGuessMapSize";
import { DuelHud } from "./DuelHud";
import { DuelFinal, DuelIntro, DuelRoundCard } from "./DuelPanels";
import { displayName, playerColor } from "./duelUi";

// Same growing guess map as single player and party mode (D-030).
const GROW_MOTION = "transition-[width,height] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]";

function toMapRound(view: DuelView, result: DuelRoundResult): PartyMapRound {
  return {
    roundNumber: result.roundNumber,
    answer: result.answer,
    guesses: result.guesses.map((guess) => {
      const player = view.players.find((candidate) => candidate.id === guess.playerId);
      return {
        lat: guess.lat,
        lng: guess.lng,
        playerId: guess.playerId,
        name: player ? displayName(view, player) : "?",
        color: playerColor(view, guess.playerId),
        avatar: player?.avatar ?? null,
      };
    }),
  };
}

type DuelMatchProps = {
  view: DuelView;
  clockOffset: number;
  send: (message: DuelClientMessage) => void;
  onLeave: () => void;
  onPlayAgain: (() => void) | null;
  onPlayAgainTogether: (() => void) | null;
  error: string | null;
};

// The duel itself: intro → rounds (Street View + guess map) → round results → the final result.
export function DuelMatch({ view, clockOffset, send, onLeave, onPlayAgain, onPlayAgainTogether, error }: DuelMatchProps) {
  const guessing = view.phase === "round" && view.yourGuess === null;
  // This round's pin before pressing Guess. Cleared when a new round starts.
  const [draft, setDraft] = useState<{ round: number; point: Coordinates } | null>(null);
  const pin = draft?.round === view.roundNumber ? draft.point : null;
  // Street View stays mounted for the whole duel and only moves (Google counts every panorama created).
  const [panoramaSpot, setPanoramaSpot] = useState<Coordinates | null>(view.panorama);
  if (view.panorama && (view.panorama.lat !== panoramaSpot?.lat || view.panorama.lng !== panoramaSpot?.lng)) {
    setPanoramaSpot(view.panorama);
  }

  const mapBoxRef = useRef<HTMLElement>(null);
  const guessButtonRef = useRef<HTMLDivElement>(null);
  const [mobileMapExpanded, setMobileMapExpanded] = useState(false);
  const mapHovered = useGuessMapExpansion(guessing, mapBoxRef, guessButtonRef);
  const mapSize = useGuessMapSize(mapHovered);

  // Phones: tapping outside the opened map closes it again.
  useEffect(() => {
    if (!guessing || !mobileMapExpanded) return;
    const collapse = (event: PointerEvent) => {
      if (event.target instanceof Node && !mapBoxRef.current?.contains(event.target)) setMobileMapExpanded(false);
    };
    document.addEventListener("pointerdown", collapse, true);
    return () => document.removeEventListener("pointerdown", collapse, true);
  }, [guessing, mobileMapExpanded]);

  function placePin(point: Coordinates) {
    setDraft({ round: view.roundNumber, point });
    // The server remembers it: if time runs out before you press Guess, this pin still counts.
    send({ type: "pin", lat: point.lat, lng: point.lng });
  }

  // What the ONE Google map shows, and where its box sits.
  let mapView: GameMapView = { mode: "hidden" };
  let mapBox = "inset-0 invisible";
  if (view.phase === "round") {
    mapView = { mode: "guess", guess: view.yourGuess ?? pin, onGuessChange: guessing ? placePin : () => {} };
    mapBox = `mobile-game-map ${mobileMapExpanded ? "mobile-game-map-expanded" : ""} z-10 right-16 bottom-[5.75rem] left-3 h-48 rounded-2xl shadow-2xl ring-2 ring-white/40 sm:left-auto ${GROW_MOTION} ${mapSize.boxClass}`;
  } else if (view.phase === "results" && view.result) {
    // Room for the health bars above and the round card below — much less on small screens (slim card).
    const fitPadding = isCompactScreen() ? { top: 90, right: 28, bottom: 120, left: 28 } : { top: 150, right: 60, bottom: 280, left: 60 };
    mapView = { mode: "party", rounds: [toMapRound(view, view.result)], fitPadding };
    mapBox = "inset-0";
  } else if (view.phase === "final" && view.history.length > 0) {
    // Small screens: the final card is slim (DuelFinal), so the pins only need to stay clear of a little.
    // (A public 2 vs 2 card also shows your teammate's choice: a line taller.)
    const together = onPlayAgainTogether !== null;
    const fitPadding = isCompactScreen()
      ? { top: 90, right: 28, bottom: together ? 175 : 150, left: 28 }
      : { top: 150, right: 60, bottom: together ? 400 : 340, left: 60 };
    mapView = { mode: "party", rounds: view.history.map((result) => toMapRound(view, result)), fitPadding };
    mapBox = "inset-0";
  }

  return (
    <main className="mobile-game-stage relative isolate h-dvh overflow-hidden bg-[#01275e] text-white">
      {panoramaSpot && (
        <div className={`absolute inset-0 ${view.phase === "round" ? "" : "invisible"}`}>
          <StreetViewPanorama location={panoramaSpot} paused={view.phase !== "round"} className="h-full w-full" />
        </div>
      )}

      <section
        ref={mapBoxRef}
        aria-label={view.phase === "round" ? "Guess map: click to place your pin" : "Map"}
        className={`absolute flex flex-col overflow-hidden ${mapBox}`}
      >
        <div className="relative min-h-0 flex-1">
          <GoogleGameMap view={mapView} yourAvatar={view.players.find((player) => player.id === view.you)?.avatar ?? null} />
          {view.phase === "round" && (
            <GuessMapControls size={mapSize} mobileExpanded={mobileMapExpanded} onToggleMobile={() => setMobileMapExpanded((open) => !open)} />
          )}
        </div>
      </section>

      {view.phase === "round" && (
        <div
          ref={guessButtonRef}
          className={`mobile-guess-button ${mobileMapExpanded ? "mobile-guess-button-expanded" : ""} absolute right-16 bottom-10 left-3 z-10 sm:left-auto ${GROW_MOTION} ${mapSize.widthClass}`}
        >
          {view.yourGuess ? (
            <p className={GUESSED_STATUS} aria-live="polite">
              <Check aria-hidden="true" className="size-5 shrink-0 text-emerald-300" />
              <span className={GUESSED_TEXT}>Guessed! Waiting for the others…</span>
            </p>
          ) : (
            <button
              type="button"
              disabled={!pin}
              onClick={() => pin && send({ type: "guess", lat: pin.lat, lng: pin.lng })}
              className={guessButtonClass(pin !== null)}
            >
              <MapPin aria-hidden="true" className="size-5" /> Guess
            </button>
          )}
        </div>
      )}

      {view.phase === "intro" && <DuelIntro view={view} clockOffset={clockOffset} />}
      {view.phase === "results" && <DuelRoundCard view={view} clockOffset={clockOffset} />}
      {view.phase === "final" && <DuelFinal view={view} onPlayAgain={onPlayAgain} onPlayAgainTogether={onPlayAgainTogether} />}

      {error && (
        <p role="alert" className={`${GLASS} absolute top-36 left-1/2 z-[650] -translate-x-1/2 px-4 py-2 text-sm text-red-200`}>
          {error}
        </p>
      )}

      <DuelHud view={view} clockOffset={clockOffset} onLeave={onLeave} />
    </main>
  );
}
