"use client";

import { useEffect, useRef, useState } from "react";
import { loadGoogleLibrary, MAPS_API_KEY } from "@/lib/google/mapsLoader";
import { FORCED_LANDSCAPE_QUERY } from "@/lib/forcedLandscape";
import { panoramaPovForRotatedDrag, screenToRotatedMapPixel } from "@/lib/map/rotatedMapInteraction";
import type { Movement } from "@/lib/party/protocol";
import type { Coordinates } from "@/types/geo";

// How far (metres) to look for the nearest Street View photo around a location.
const SEARCH_RADIUS_M = 1000;

type StreetViewPanoramaProps = {
  // Where to show. When it changes, the SAME panorama moves there (see "billing" below).
  location: Coordinates;
  // Size/shape of the panorama box. Default: a rounded card that fills its parent.
  className?: string;
  // True while the panorama is hidden behind other screens (results, summary): Google stops drawing
  // it, so the map on top can pan smoothly. It stays created (no new billable use).
  paused?: boolean;
  // What the player may do (party setting, like WorldGuessr): walk ("moving", default), only look
  // around ("no-move"), or nothing but the starting view ("nmpz" = no move, no pan, no zoom).
  movement?: Movement;
  // Show street names painted on the roads (a big hint). Off by default.
  roadNames?: boolean;
};

// Google's Street View options for each movement mode. Keyboard keys have no option, so they are
// blocked separately (see blockKeys below).
function movementOptions(movement: Movement): google.maps.StreetViewPanoramaOptions {
  const canMove = movement === "moving";
  const canLook = movement !== "nmpz";
  return {
    clickToGo: canMove, // click on the road to walk there
    linksControl: canMove, // the arrows on the road
    zoomControl: canLook,
    scrollwheel: canLook,
    disableDoubleClickZoom: !canLook,
    panControl: canLook, // the compass (turning by dragging is blocked by the overlay in NMPZ)
  };
}

// Street View walks with ↑ ↓ (and W S); in NMPZ the arrows/keys also turn and zoom. Swallow those keys
// before Google sees them ("capture" phase).
const WALK_KEYS = new Set(["ArrowUp", "ArrowDown", "w", "W", "s", "S"]);

const DEFAULT_PANORAMA_CLASSES = "h-full min-h-80 w-full rounded-xl";

// Interactive Google Street View using the Maps JavaScript API (not the Embed iframe), because only
// this API can HIDE the address card ("31 Champs-Élysées, Paris") that would give the answer away —
// covering it ourselves would break Google's terms.
//
// Billing: Google charges per panorama CREATED (Dynamic Street View, 5,000 free per month). So we
// create ONE panorama when this component mounts and only move it for later rounds. Looking up the
// nearest photo (StreetViewService) is not billed.
export function StreetViewPanorama({
  location,
  className = DEFAULT_PANORAMA_CLASSES,
  paused = false,
  movement = "moving",
  roadNames = false,
}: StreetViewPanoramaProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const panoramaRef = useRef<google.maps.StreetViewPanorama | null>(null);
  const serviceRef = useRef<google.maps.StreetViewService | null>(null);
  const pointerAdapterCleanupRef = useRef<(() => void) | null>(null);
  const [error, setError] = useState<string | null>(null);
  // The latest `paused`, readable from the async code below (which may finish later).
  const pausedRef = useRef(paused);

  // Pause or resume drawing. (Also applied right after the panorama is created, below.)
  useEffect(() => {
    pausedRef.current = paused;
    panoramaRef.current?.setVisible(!paused);
  }, [paused]);

  // The latest rules, readable from the async creation code below.
  const rulesRef = useRef({ movement, roadNames });

  // Apply the rules (also right after the panorama is created, below).
  useEffect(() => {
    rulesRef.current = { movement, roadNames };
    panoramaRef.current?.setOptions({ ...movementOptions(movement), showRoadLabels: roadNames });
  }, [movement, roadNames]);

  // Block walking keys (no-move) or every key (NMPZ) inside the panorama.
  useEffect(() => {
    const container = containerRef.current;
    if (!container || movement === "moving") return;
    const blockKeys = (event: KeyboardEvent) => {
      if (movement === "nmpz" || WALK_KEYS.has(event.key)) {
        event.stopPropagation();
        event.preventDefault();
      }
    };
    container.addEventListener("keydown", blockKeys, true);
    return () => container.removeEventListener("keydown", blockKeys, true);
  }, [movement]);

  const { lat, lng } = location;

  useEffect(() => {
    if (!MAPS_API_KEY || !containerRef.current) return;
    const container = containerRef.current;
    let cancelled = false;

    async function show() {
      try {
        const { StreetViewPanorama, StreetViewService, StreetViewPreference } =
          await loadGoogleLibrary("streetView");
        if (cancelled) return;

        // Find the photo nearest to this round's location.
        serviceRef.current ??= new StreetViewService();
        const { data } = await serviceRef.current.getPanorama({
          location: { lat, lng },
          radius: SEARCH_RADIUS_M,
          preference: StreetViewPreference.NEAREST,
        });
        const panoId = data.location?.pano;
        if (cancelled || !panoId) {
          if (!panoId) setError("No Street View imagery here. Try the next round.");
          return;
        }

        if (!panoramaRef.current) {
          // Created once per mount (= once per game) → one billable use.
          panoramaRef.current = new StreetViewPanorama(container, {
            pano: panoId,
            pov: { heading: 0, pitch: 0 },
            zoom: 0,
            addressControl: false, // ← hides the location name card (the whole point)
            // Street names painted on the roads are a big giveaway: hidden unless the party allows them.
            showRoadLabels: rulesRef.current.roadNames,
            ...movementOptions(rulesRef.current.movement),
            enableCloseButton: false,
            motionTracking: false,
            // The game already fills the window; turning this optional button off frees the top-right
            // corner for our score. (Google's logo, credits and legal links are never hidden.)
            fullscreenControl: false,
            visible: !pausedRef.current,
          });
        } else {
          // Later rounds: move the existing panorama (no new billable use).
          panoramaRef.current.setPano(panoId);
          panoramaRef.current.setPov({ heading: 0, pitch: 0 });
          panoramaRef.current.setZoom(0);
        }

        // Rotated phones (globals.css turns the whole app 90°): Google's own Street View gestures read the
        // finger in raw screen axes, so a swipe to the player's right would tilt the view instead of turning
        // it. While rotated, Google gets no raw touch/pointer/mouse events from the scene at all; we turn,
        // tilt and zoom it ourselves, and hand taps over as a click in the panorama's own axes.
        const forcedLandscape = window.matchMedia(FORCED_LANDSCAPE_QUERY);
        // Fingers on the scene (screen position by pointer id): one finger turns/tilts, two pinch-zoom.
        const fingers = new Map<number, { x: number; y: number }>();
        let downX = 0;
        let downY = 0;
        let dragging = false;
        let pinch: { startZoom: number; startDistance: number } | null = null;
        const updateGestureMode = () => {
          container.style.touchAction = forcedLandscape.matches ? "none" : "";
          fingers.clear();
          pinch = null;
        };
        // Google's buttons and links work by what was touched, not where, so they stay Google's.
        const isGoogleControl = (target: EventTarget | null) =>
          target instanceof Element &&
          Boolean(target.closest("button, a, [role='button'], .gm-control-active, .gm-svpc, .gm-fullscreen-control"));
        const fingerDistance = () => {
          const [a, b] = [...fingers.values()];
          return Math.hypot(a.x - b.x, a.y - b.y);
        };
        // Runs for every raw event before it reaches Google's scene. Not preventDefault: a tap must still
        // produce its click (handled by retargetTap below).
        const shieldFromGoogle = (event: Event) => {
          if (forcedLandscape.matches && !isGoogleControl(event.target)) event.stopPropagation();
        };
        const onPointerDown = (event: PointerEvent) => {
          if (!forcedLandscape.matches || isGoogleControl(event.target)) return;
          if (event.pointerType === "mouse" && event.button !== 0) return;
          fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
          if (fingers.size === 1) {
            downX = event.clientX;
            downY = event.clientY;
            dragging = false;
          } else if (fingers.size === 2) {
            dragging = true; // a pinch is never a tap
            pinch = { startZoom: panoramaRef.current?.getZoom() ?? 0, startDistance: fingerDistance() };
          }
        };
        const onPointerMove = (event: PointerEvent) => {
          const last = fingers.get(event.pointerId);
          if (!forcedLandscape.matches || !last) return;
          const now = { x: event.clientX, y: event.clientY };
          fingers.set(event.pointerId, now);
          const panorama = panoramaRef.current;
          // NMPZ: no turning or zooming (its overlay normally catches the fingers first anyway).
          if (!panorama || rulesRef.current.movement === "nmpz") return;

          if (pinch && fingers.size >= 2) {
            if (pinch.startDistance > 0) {
              // Fingers twice as far apart = one zoom level closer.
              panorama.setZoom(Math.max(0, pinch.startZoom + Math.log2(fingerDistance() / pinch.startDistance)));
            }
            return;
          }

          if (!dragging && Math.hypot(now.x - downX, now.y - downY) > 5) {
            dragging = true;
            try {
              container.setPointerCapture(event.pointerId);
            } catch {
              // Continue handling drags that remain within the panorama if capture is unavailable.
            }
          }
          if (!dragging || container.clientWidth <= 0) return;
          panorama.setPov(
            panoramaPovForRotatedDrag(panorama.getPov(), panorama.getZoom() ?? 0, container.clientWidth, {
              x: now.x - last.x,
              y: now.y - last.y,
            }),
          );
        };
        const finishPointer = (event: PointerEvent) => {
          // Capturing the finger (above) takes it from Google's scene, which then reports "lost capture";
          // only a capture lost by the container itself ends the gesture.
          if (event.type === "lostpointercapture" && event.target !== container) return;
          if (!fingers.delete(event.pointerId)) return;
          if (fingers.size < 2) pinch = null;
          if (container.hasPointerCapture(event.pointerId)) container.releasePointerCapture(event.pointerId);
        };
        // Google places a tap (walk there, double-tap zoom) from its raw screen position, which the rotation
        // turns 90°. Give Google the same tap again with the position turned back into the panorama's axes.
        const retargetTap = (event: MouseEvent) => {
          if (!forcedLandscape.matches || !event.isTrusted || isGoogleControl(event.target)) return;
          event.stopPropagation();
          event.preventDefault();
          if (dragging || !event.target) return;
          const rect = container.getBoundingClientRect();
          const local = screenToRotatedMapPixel(event.clientX, event.clientY, rect);
          event.target.dispatchEvent(
            new MouseEvent(event.type, {
              bubbles: true,
              cancelable: true,
              composed: true,
              view: window,
              detail: event.detail,
              button: event.button,
              clientX: rect.left + local.x,
              clientY: rect.top + local.y,
            }),
          );
        };

        const shieldedEvents = [
          "pointerdown", "pointermove", "pointerup", "pointercancel",
          "touchstart", "touchmove", "touchend", "touchcancel",
          "mousedown", "mousemove", "mouseup",
        ] as const;
        const listeners: [string, EventListener][] = [
          ["pointerdown", onPointerDown as EventListener],
          ["pointermove", onPointerMove as EventListener],
          ["pointerup", finishPointer as EventListener],
          ["pointercancel", finishPointer as EventListener],
          ["lostpointercapture", finishPointer as EventListener],
          ["click", retargetTap as EventListener],
          ["dblclick", retargetTap as EventListener],
          ...shieldedEvents.map((type): [string, EventListener] => [type, shieldFromGoogle]),
        ];

        forcedLandscape.addEventListener("change", updateGestureMode);
        updateGestureMode();
        listeners.forEach(([type, listener]) => container.addEventListener(type, listener, true));
        pointerAdapterCleanupRef.current = () => {
          forcedLandscape.removeEventListener("change", updateGestureMode);
          listeners.forEach(([type, listener]) => container.removeEventListener(type, listener, true));
          container.style.touchAction = "";
        };
        setError(null);
      } catch (cause) {
        if (cancelled) return;
        console.error("Street View failed to load:", cause);
        setError(
          "Street View could not load. Check that the Maps JavaScript API is enabled for your key.",
        );
      }
    }

    void show();
    return () => {
      cancelled = true;
      pointerAdapterCleanupRef.current?.();
      pointerAdapterCleanupRef.current = null;
    };
  }, [lat, lng]);

  if (!MAPS_API_KEY) {
    return (
      <div
        className={`${className} grid place-items-center bg-slate-800 p-6 text-center leading-relaxed text-slate-100`}
        role="alert"
      >
        <p>
          Street View is not configured. Add <code>NEXT_PUBLIC_GOOGLE_MAPS_API_KEY</code> to{" "}
          <code>.env.local</code> and restart <code>npm run dev</code>.
        </p>
      </div>
    );
  }

  return (
    <div className={`${className} relative bg-slate-800`}>
      <div
        ref={containerRef}
        // "isolate" keeps Google's own stacking (its z-indexes) inside this box, so the NMPZ layer
        // below can sit on top of it.
        className="isolate h-full w-full"
        role="region"
        aria-label="Street View panorama — look around for clues"
      />
      {/* NMPZ: Google has no "don't turn" option, so a see-through layer catches the drags. It stops short
          of the bottom edge, where Google's logo, Terms and "Report a problem" links must stay usable. */}
      {movement === "nmpz" && (
        <div aria-hidden="true" className="absolute inset-x-0 top-0 bottom-7 z-10 cursor-default" />
      )}
      {error && (
        <p
          role="alert"
          className="absolute inset-x-0 top-1/2 mx-auto w-fit max-w-sm -translate-y-1/2 rounded-xl bg-slate-950/80 px-4 py-3 text-center text-white"
        >
          {error}
        </p>
      )}
    </div>
  );
}
