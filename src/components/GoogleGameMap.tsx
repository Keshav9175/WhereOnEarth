"use client";

import { useEffect, useRef, useState } from "react";
import { loadGoogleLibrary } from "@/lib/google/mapsLoader";
import { MapZoomControls } from "./MapZoomControls";
import { resultMapPadding } from "@/lib/compactScreen";
import { useMapStyle } from "@/lib/map/mapStyle";
import type { AvatarRef } from "@/lib/avatars/mascots";
import {
  ANSWER_PIN_SVG,
  guessPinSvg,
  numberedAnswerPinSvg,
  numberedGuessPinSvg,
  PIN_HEIGHT,
  PIN_TIP_Y,
  playerPinSvg,
} from "@/lib/map/pinSvg";
import { FORCED_LANDSCAPE_QUERY } from "@/lib/forcedLandscape";
import {
  centerKeepingPointAtPixel,
  panCenterForRotatedDrag,
  rotatedMapPixelToCoordinates,
  screenToRotatedMapPixel,
} from "@/lib/map/rotatedMapInteraction";
import type { Coordinates } from "@/types/geo";

export type SummaryRound = { roundNumber: number; guess: Coordinates; answer: Coordinates };

// Party games and duels: one or more rounds, each with the answer and every player's guess in their colour,
// with their picture (mascot / upload) in the pin when they have one (D-037).
export type PartyMapRound = {
  roundNumber: number;
  answer: Coordinates;
  guesses: (Coordinates & { playerId: string; name: string; color: string; avatar?: AvatarRef | null })[];
};

// What the map should show right now. The SAME map is reused for all of these (see "billing" below).
export type GameMapView =
  | { mode: "hidden" }
  | { mode: "guess"; guess: Coordinates | null; onGuessChange: (guess: Coordinates) => void }
  | { mode: "result"; guess: Coordinates; answer: Coordinates }
  | { mode: "summary"; rounds: SummaryRound[]; focusedRound: number | null }
  // `fitPadding`: extra room (px) on a side covered by a panel, so no pin hides behind it.
  | { mode: "party"; rounds: PartyMapRound[]; fitPadding?: { top: number; right: number; bottom: number; left: number } };

// Advanced markers need a "Map ID". DEMO_MAP_ID is Google's ready-made one for development; create a
// free Map ID in Google Cloud and set NEXT_PUBLIC_GOOGLE_MAP_ID before launch (Phase 10).
const MAP_ID = process.env.NEXT_PUBLIC_GOOGLE_MAP_ID ?? "DEMO_MAP_ID";
const WORLD_VIEW = { center: { lat: 20, lng: 0 }, zoom: 1 };
// The guess → answer line (owner's reference, 2026-11-29): bold purple dashes.
const LINE_COLOR = "#5b21b6";
// Rotated phones (our own touch handling): how far a finger may move and still count as a tap.
const TAP_SLOP_PX = 10;
// The +/− buttons' range: the whole world (the map's minZoom) to street level.
const MIN_ZOOM = 1;
const MAX_ZOOM = 20;

type Libraries = {
  Polyline: typeof google.maps.Polyline;
  AdvancedMarkerElement: typeof google.maps.marker.AdvancedMarkerElement;
  LatLngBounds: typeof google.maps.LatLngBounds;
  event: typeof google.maps.event;
};
type Overlay = { remove(): void };

// A short "drop onto the map" when a pin appears. The picture inside moves, not the element, so the anchor
// offset (pinElement) isn't disturbed. Skipped for players who asked their system for less motion.
function dropIn(element: Element) {
  const picture = element.firstElementChild;
  if (!picture || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  picture.animate(
    [
      { transform: "translateY(-14px)", opacity: 0 },
      { transform: "translateY(0)", opacity: 1, offset: 0.7 },
      { transform: "translateY(-2px)" },
      { transform: "translateY(0)" },
    ],
    { duration: 320, easing: "ease-out" },
  );
}

function pinElement(svg: string, opacity = 1, drop = false) {
  const element = document.createElement("div");
  element.innerHTML = svg;
  element.style.opacity = String(opacity);
  // Google anchors a marker at the bottom of its picture; ours has the ground shadow below the tip,
  // so shift it down by that much and the TIP lands exactly on the point.
  element.style.transform = `translateY(${PIN_HEIGHT - PIN_TIP_Y}px)`;
  if (drop) dropIn(element);
  return element;
}

// Zooms so all points are visible inside the padding, but never closer than `maxZoom`.
function fitPoints(map: google.maps.Map, libs: Libraries, points: Coordinates[], padding: google.maps.Padding, maxZoom: number) {
  if (points.length === 0) return;
  const bounds = new libs.LatLngBounds();
  points.forEach((point) => bounds.extend(point));
  map.fitBounds(bounds, padding);
  libs.event.addListenerOnce(map, "idle", () => {
    if ((map.getZoom() ?? 0) > maxZoom) map.setZoom(maxZoom);
  });
}

// The official Google map (Maps JavaScript API) used for guessing, round results and the final summary.
//
// Google calls the global function `gm_authFailure` ONCE per page when it refuses our key (wrong website address,
// API not enabled…). Every map on the page is then broken, including maps created later (a second duel, "Play
// again"), so the refusal is remembered here for the rest of the visit.
const KEY_REFUSED_MESSAGE = "The map could not load: Google refused the map key for this website address.";
let keyRefused = false;
const keyRefusedListeners = new Set<() => void>();
function watchKeyRefusal(listener: () => void) {
  (window as Window & { gm_authFailure?: () => void }).gm_authFailure = () => {
    keyRefused = true;
    keyRefusedListeners.forEach((notify) => notify());
  };
  keyRefusedListeners.add(listener);
  return () => {
    keyRefusedListeners.delete(listener);
  };
}

// Billing: Google counts a map load each time a map is CREATED ("Dynamic Maps": 10,000 free per month;
// it also counts toward our "Map loads per day" cap, shared with Street View). So this component creates
// ONE map when it mounts and only changes its pins, lines and camera afterwards. PlayGame keeps it
// mounted for the whole visit and just moves/resizes the box around it.
// `yourAvatar`: your picture, shown in YOUR guess pins (guess and result views).
export function GoogleGameMap({ view, className = "", yourAvatar = null }: { view: GameMapView; className?: string; yourAvatar?: AvatarRef | null }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<google.maps.Map | null>(null);
  const libsRef = useRef<Libraries | null>(null);
  const overlaysRef = useRef<Overlay[]>([]);
  // While guessing: ONE pin that MOVES to each tap. (Building a brand-new marker for every tap, fading in, made
  // placing the pin feel laggy on phones.) `avatar`: the picture it was drawn with (a new picture = a new pin).
  const guessPinRef = useRef<{ marker: google.maps.marker.AdvancedMarkerElement; avatar: string } | null>(null);
  // The map options last applied, so they're only set again when they change (not on every tap).
  const appliedOptionsRef = useRef("");
  // The current "zoom so all pins show" (results, summary, party), or null while guessing.
  const fitRef = useRef<(() => void) | null>(null);
  const pointerAdapterCleanupRef = useRef<(() => void) | null>(null);
  const previousModeRef = useRef<GameMapView["mode"]>("hidden");
  // Google's click listener is added once, so it reads the LATEST view through this ref.
  const viewRef = useRef(view);
  // Map / Terrain / Satellite, chosen with the layers button (shared setting, see mapStyle.ts).
  const mapStyle = useMapStyle();
  const mapStyleRef = useRef(mapStyle);
  const [ready, setReady] = useState(false);
  const [zoom, setZoom] = useState<number | null>(null);
  // A broken map (see watchKeyRefusal) shows our message and is never drawn on, instead of crashing the page.
  const [error, setError] = useState<string | null>(() => (keyRefused ? KEY_REFUSED_MESSAGE : null));

  useEffect(() => {
    viewRef.current = view;
    mapStyleRef.current = mapStyle;
  });

  // Switching the style only changes the picture of the SAME map (no new map load, see "billing" above).
  useEffect(() => {
    if (ready && !error) mapRef.current?.setMapTypeId(mapStyle);
  }, [ready, mapStyle, error]);

  // Create the map once.
  useEffect(() => {
    let cancelled = false;
    let resizeObserver: ResizeObserver | null = null;
    const stopWatchingKey = watchKeyRefusal(() => {
      if (!cancelled) setError(KEY_REFUSED_MESSAGE);
    });

    async function create() {
      try {
        // Renamed so it doesn't hide JavaScript's own Map (used for the fingers below).
        const [{ Map: GoogleMap, Polyline }, { AdvancedMarkerElement }, { LatLngBounds, event }] = await Promise.all([
          loadGoogleLibrary("maps"),
          loadGoogleLibrary("marker"),
          loadGoogleLibrary("core"),
        ]);
        // React runs effects twice in development; only the surviving run creates the map.
        if (cancelled || !containerRef.current || mapRef.current) return;
        const container = containerRef.current;

        const forcedLandscape = window.matchMedia(FORCED_LANDSCAPE_QUERY);
        const map = new GoogleMap(container, {
          ...WORLD_VIEW,
          minZoom: MIN_ZOOM,
          mapId: MAP_ID,
          // Start in the player's saved style, so the map doesn't flash the plain style first.
          mapTypeId: mapStyleRef.current,
          // Our own +/− (MapZoomControls below) instead of Google's.
          disableDefaultUI: true,
          zoomControl: false,
          clickableIcons: false, // clicking a shop or landmark mustn't open Google's info box
          // Google Maps calculates pointer positions incorrectly beneath a rotated CSS ancestor.
          // In forced-landscape portrait mode, use our inverse-rotation pointer adapter below.
          gestureHandling: forcedLandscape.matches ? "none" : "greedy",
          // Show ONE world only: in a wide or tall map box Google would otherwise repeat the world sideways
          // and add grey bands above and below. Google won't zoom out further than this fills the box.
          restriction: { latLngBounds: { north: 85, south: -85, west: -180, east: 180 }, strictBounds: true },
        });
        map.addListener("click", (clicked: google.maps.MapMouseEvent) => {
          if (forcedLandscape.matches) return;
          const current = viewRef.current;
          if (current.mode === "guess" && clicked.latLng) {
            current.onGuessChange({ lat: clicked.latLng.lat(), lng: clicked.latLng.lng() });
          }
        });

        mapRef.current = map;
        libsRef.current = { Polyline, AdvancedMarkerElement, LatLngBounds, event };
        // The +/− buttons grey out at the closest / furthest zoom.
        map.addListener("zoom_changed", () => setZoom(map.getZoom() ?? null));
        setZoom(map.getZoom() ?? null);

        // Fingers currently on the map (screen position by pointer id). One finger drags or taps,
        // two fingers pinch-zoom. A gesture that ever moved (or pinched) never places a pin.
        const fingers = new Map<number, { x: number; y: number }>();
        let downX = 0;
        let downY = 0;
        let moved = false;
        let pinch: { anchor: Coordinates; startZoom: number; startDistance: number } | null = null;
        const onOrientationChange = () => {
          map.setOptions({ gestureHandling: forcedLandscape.matches ? "none" : "greedy" });
          container.style.touchAction = forcedLandscape.matches ? "none" : "";
          fingers.clear();
          pinch = null;
        };
        const isMapControl = (target: EventTarget | null) =>
          target instanceof Element && Boolean(target.closest("button, [role='button'], .gm-control-active"));
        const localPixel = (clientX: number, clientY: number) => {
          const rect = container.getBoundingClientRect();
          return screenToRotatedMapPixel(clientX, clientY, rect);
        };
        const mapSize = () => ({ width: container.clientWidth, height: container.clientHeight });
        // The two fingers' distance (the same in any rotation) and their midpoint in map-local pixels.
        const twoFingers = () => {
          const [a, b] = [...fingers.values()];
          return {
            distance: Math.hypot(a.x - b.x, a.y - b.y),
            middle: localPixel((a.x + b.x) / 2, (a.y + b.y) / 2),
          };
        };
        const startPinch = () => {
          const center = map.getCenter();
          const zoom = map.getZoom();
          if (!center || zoom === undefined) return;
          const { distance, middle } = twoFingers();
          if (distance <= 0) return;
          pinch = {
            anchor: rotatedMapPixelToCoordinates(middle, mapSize(), center.toJSON(), zoom),
            startZoom: zoom,
            startDistance: distance,
          };
        };
        const stopMapEvent = (pointerEvent: PointerEvent) => {
          pointerEvent.preventDefault();
          pointerEvent.stopImmediatePropagation();
        };
        const onPointerDown = (pointerEvent: PointerEvent) => {
          if (!forcedLandscape.matches || isMapControl(pointerEvent.target)) return;
          if (pointerEvent.pointerType === "mouse" && pointerEvent.button !== 0) return;
          stopMapEvent(pointerEvent);
          fingers.set(pointerEvent.pointerId, { x: pointerEvent.clientX, y: pointerEvent.clientY });
          if (fingers.size === 1) {
            downX = pointerEvent.clientX;
            downY = pointerEvent.clientY;
            moved = false;
          } else {
            moved = true;
            startPinch();
          }
          try {
            container.setPointerCapture(pointerEvent.pointerId);
          } catch {
            // Some embedded browsers do not allow capture on this target; window events still work.
          }
        };
        const onPointerMove = (pointerEvent: PointerEvent) => {
          const last = fingers.get(pointerEvent.pointerId);
          if (!forcedLandscape.matches || !last) return;
          stopMapEvent(pointerEvent);
          const now = { x: pointerEvent.clientX, y: pointerEvent.clientY };
          fingers.set(pointerEvent.pointerId, now);
          const center = map.getCenter();
          const zoom = map.getZoom();
          if (!center || zoom === undefined) return;

          if (pinch && fingers.size >= 2) {
            const { distance, middle } = twoFingers();
            // Fingers twice as far apart = one zoom level closer (never further out than minZoom: 1).
            const nextZoom = Math.max(1, Math.min(22, pinch.startZoom + Math.log2(distance / pinch.startDistance)));
            map.moveCamera({
              zoom: nextZoom,
              center: centerKeepingPointAtPixel(pinch.anchor, nextZoom, middle, mapSize()),
            });
            return;
          }

          // A finger slides a little even in a tap: only a move past ~10 px is a drag (phones use 8–10 px). A tighter
          // limit turned slightly sliding taps into tiny drags that placed no pin, so a second tap was needed.
          if (Math.hypot(now.x - downX, now.y - downY) > TAP_SLOP_PX) moved = true;
          if (!moved) return;
          map.setCenter(panCenterForRotatedDrag(center.toJSON(), zoom, { x: now.x - last.x, y: now.y - last.y }));
        };
        const finishPointer = (pointerEvent: PointerEvent) => {
          if (!forcedLandscape.matches || !fingers.has(pointerEvent.pointerId)) return;
          stopMapEvent(pointerEvent);
          fingers.delete(pointerEvent.pointerId);
          if (container.hasPointerCapture(pointerEvent.pointerId)) {
            container.releasePointerCapture(pointerEvent.pointerId);
          }
          // Lifting one finger of a pinch: the other keeps dragging from where it is.
          if (fingers.size < 2) pinch = null;
          if (fingers.size > 0 || moved || viewRef.current.mode !== "guess") return;

          const center = map.getCenter();
          const zoom = map.getZoom();
          if (!center || zoom === undefined) return;
          const currentPixel = localPixel(pointerEvent.clientX, pointerEvent.clientY);
          const point = rotatedMapPixelToCoordinates(currentPixel, mapSize(), center.toJSON(), zoom);
          viewRef.current.onGuessChange(point);
        };

        forcedLandscape.addEventListener("change", onOrientationChange);
        container.style.touchAction = forcedLandscape.matches ? "none" : "";
        container.addEventListener("pointerdown", onPointerDown, true);
        container.addEventListener("pointermove", onPointerMove, true);
        container.addEventListener("pointerup", finishPointer, true);
        container.addEventListener("pointercancel", finishPointer, true);
        container.addEventListener("lostpointercapture", finishPointer, true);
        const removePointerAdapter = () => {
          forcedLandscape.removeEventListener("change", onOrientationChange);
          container.removeEventListener("pointerdown", onPointerDown, true);
          container.removeEventListener("pointermove", onPointerMove, true);
          container.removeEventListener("pointerup", finishPointer, true);
          container.removeEventListener("pointercancel", finishPointer, true);
          container.removeEventListener("lostpointercapture", finishPointer, true);
          container.style.touchAction = "";
        };

        resizeObserver = new ResizeObserver(() => {
          requestAnimationFrame(() => {
            if (cancelled) return;
            event.trigger(map, "resize");
            // Showing pins (results, summary, party)? Keep them all in view at the new size.
            fitRef.current?.();
          });
        });
        resizeObserver.observe(container);
        setReady(true);
        pointerAdapterCleanupRef.current = removePointerAdapter;
      } catch {
        if (!cancelled) setError("The map could not load. Check your connection and refresh.");
      }
    }

    void create();
    return () => {
      cancelled = true;
      stopWatchingKey();
      resizeObserver?.disconnect();
      pointerAdapterCleanupRef.current?.();
      pointerAdapterCleanupRef.current = null;
    };
  }, []);

  // Everything the overlays depend on, as text (the callback in guess mode isn't data, so it's left out).
  // Your picture is part of it: a new picture redraws your pins.
  const overlayKey = JSON.stringify({ shown: view.mode === "guess" ? { mode: view.mode, guess: view.guess } : view, avatar: yourAvatar });

  // Redraw pins and lines, and move the camera, whenever what we show changes.
  useEffect(() => {
    const map = mapRef.current;
    const libs = libsRef.current;
    if (!ready || !map || !libs || error) return;

    const { shown, avatar } = JSON.parse(overlayKey) as {
      shown: Exclude<GameMapView, { mode: "guess" }> | { mode: "guess"; guess: Coordinates | null };
      avatar: AvatarRef | null;
    };
    const yourPin = guessPinSvg(avatar);
    const previousMode = previousModeRef.current;
    previousModeRef.current = shown.mode;

    overlaysRef.current.forEach((overlay) => overlay.remove());
    overlaysRef.current = [];

    // Guessing: a crosshair cursor. Only applied when it changes (setOptions makes Google lay its controls out again).
    const options = String(shown.mode === "guess");
    if (options !== appliedOptionsRef.current) {
      appliedOptionsRef.current = options;
      map.setOptions({ draggableCursor: shown.mode === "guess" ? "crosshair" : null });
    }

    const addPin = (position: Coordinates, svg: string, title: string, zIndex: number, opacity = 1, drop = false) => {
      const marker = new libs.AdvancedMarkerElement({ map, position, content: pinElement(svg, opacity, drop), title, zIndex });
      overlaysRef.current.push({ remove: () => (marker.map = null) });
    };
    // A dashed line from the guess to the answer: an invisible line decorated with short, bold repeated dashes.
    const addLine = (from: Coordinates, to: Coordinates, opacity = 1) => {
      const line = new libs.Polyline({
        map,
        path: [from, to],
        strokeOpacity: 0,
        clickable: false,
        icons: [
          {
            icon: { path: "M 0,-1 0,1", strokeOpacity: 0.95 * opacity, strokeColor: LINE_COLOR, strokeWeight: 3.5, scale: 4.5 },
            offset: "0",
            repeat: "16px",
          },
        ],
      });
      overlaysRef.current.push({ remove: () => line.setMap(null) });
    };

    // How to zoom so every pin shows (results, summary, party); none while guessing.
    let fit: (() => void) | null = null;

    // Your guess pin while guessing: moved, not rebuilt. It drops in when it first appears in a round,
    // then jumps straight to each new tap.
    const guessPin = guessPinRef.current;
    if (shown.mode === "guess" && shown.guess) {
      const avatarKey = JSON.stringify(avatar);
      if (guessPin && guessPin.avatar === avatarKey) {
        guessPin.marker.position = shown.guess;
        if (!guessPin.marker.map) {
          guessPin.marker.map = map;
          if (guessPin.marker.content instanceof Element) dropIn(guessPin.marker.content);
        }
      } else {
        if (guessPin) guessPin.marker.map = null;
        const marker = new libs.AdvancedMarkerElement({ map, position: shown.guess, content: pinElement(yourPin, 1, true), title: "Your guess", zIndex: 1 });
        guessPinRef.current = { marker, avatar: avatarKey };
      }
    } else if (guessPin) {
      guessPin.marker.map = null;
    }

    if (shown.mode === "guess") {
      // A new round starts from the whole world again.
      if (previousMode !== "guess") map.moveCamera(WORLD_VIEW);
    }

    if (shown.mode === "result") {
      addLine(shown.guess, shown.answer);
      addPin(shown.guess, yourPin, "Your guess", 1);
      // The flag drops onto the real location as the result appears.
      addPin(shown.answer, ANSWER_PIN_SVG, "The real location", 2, 1, true);
      // Extra room at the top (top bar) and bottom (result card) so no pin hides behind them — less on small
      // screens, where the card is one slim row.
      fit = () => fitPoints(map, libs, [shown.guess, shown.answer], resultMapPadding(), 8);
    }

    if (shown.mode === "summary") {
      const { rounds, focusedRound } = shown;
      for (const round of rounds) {
        // While one round is focused, the others fade back so it stands out.
        const opacity = focusedRound === null || focusedRound === round.roundNumber ? 1 : 0.35;
        addLine(round.guess, round.answer, opacity);
        addPin(round.guess, numberedGuessPinSvg(round.roundNumber), `Round ${round.roundNumber}: your guess`, 1, opacity);
        addPin(round.answer, numberedAnswerPinSvg(round.roundNumber), `Round ${round.roundNumber}: the real location`, 2, opacity);
      }
      const visible = focusedRound === null ? rounds : rounds.filter((round) => round.roundNumber === focusedRound);
      fit = () =>
        fitPoints(
          map,
          libs,
          visible.flatMap((round) => [round.guess, round.answer]),
          { top: 90, bottom: 40, left: 40, right: 40 },
          focusedRound === null ? 5 : 8,
        );
    }

    if (shown.mode === "party") {
      for (const round of shown.rounds) {
        // Each player's pin, joined to the answer by a dashed line. (The name goes into `title`, a plain
        // property — never into HTML, since players type their own names.)
        for (const guess of round.guesses) {
          addLine(guess, round.answer, 0.8);
          addPin(guess, playerPinSvg(guess.color, guess.name, guess.playerId, guess.avatar ?? null), `${guess.name}`, 1);
        }
        const answerPin = shown.rounds.length > 1 ? numberedAnswerPinSvg(round.roundNumber) : ANSWER_PIN_SVG;
        addPin(round.answer, answerPin, `Round ${round.roundNumber}: the real location`, 2);
      }
      fit = () =>
        fitPoints(
          map,
          libs,
          shown.rounds.flatMap((round) => [round.answer, ...round.guesses]),
          shown.fitPadding ?? { top: 90, bottom: 50, left: 50, right: 50 },
          shown.rounds.length > 1 ? 5 : 8,
        );
    }

    // Zoom to the pins only once the map's box has its FINAL size. When a guess is sent, the small corner map
    // becomes the full-screen result map in the same moment, but Google measures its box a little later — fitting
    // right away fitted the pins into the OLD small box and left them off screen. So: fit two frames from now, and
    // again whenever the box changes size while pins are shown (the resize watcher above calls fitRef).
    fitRef.current = fit;
    if (fit) requestAnimationFrame(() => requestAnimationFrame(() => fitRef.current?.()));
  }, [ready, overlayKey, error]);

  // A panel covers the map's right side (party final standings): the +/− go bottom-left so they stay usable.
  const panelOnRight = view.mode === "party" && (view.fitPadding?.right ?? 0) > 100;
  const changeZoom = (step: number) => {
    const map = mapRef.current;
    if (map) map.setZoom(Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, (map.getZoom() ?? MIN_ZOOM) + step)));
  };

  return (
    <div className={`relative h-full w-full ${className}`}>
      <div ref={containerRef} className="h-full w-full" aria-label="World map" />
      {ready && !error && view.mode !== "hidden" && (
        <MapZoomControls
          onZoomIn={() => changeZoom(1)}
          onZoomOut={() => changeZoom(-1)}
          canZoomIn={(zoom ?? MIN_ZOOM) < MAX_ZOOM}
          canZoomOut={(zoom ?? MIN_ZOOM) > MIN_ZOOM}
          side={panelOnRight ? "left" : "right"}
        />
      )}
      {error && (
        <p role="alert" className="absolute inset-0 grid place-items-center bg-slate-900/80 p-4 text-center text-sm text-white">
          {error}
        </p>
      )}
    </div>
  );
}
