"use client";

import { useEffect, useRef, type RefObject } from "react";

// Phones: the opened (big) guess map closes again when you tap somewhere else, e.g. on Street View.
// The Guess button does NOT count as "somewhere else": closing on that tap shrank the button (it's as wide as the
// map) out from under the finger, so the tap never became a click and Guess had to be pressed twice. The game
// closes the map itself once the guess is sent.
// Used by single player, duels and party mode.
export function useCollapseMapOnOutsideTap(
  open: boolean,
  close: () => void,
  mapBoxRef: RefObject<HTMLElement | null>,
  guessButtonRef: RefObject<HTMLElement | null>,
) {
  const closeRef = useRef(close);
  useEffect(() => {
    closeRef.current = close;
  });

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (mapBoxRef.current?.contains(target) || guessButtonRef.current?.contains(target)) return;
      closeRef.current();
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => document.removeEventListener("pointerdown", onPointerDown, true);
  }, [open, mapBoxRef, guessButtonRef]);
}
