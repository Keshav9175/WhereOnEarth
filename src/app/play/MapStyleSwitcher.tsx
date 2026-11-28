"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Check, Layers } from "lucide-react";
import { MAP_STYLES, setMapStyle, useMapStyle } from "@/lib/map/mapStyle";

// The layers button in the guess map's top-right corner: Map / Terrain / Satellite. It sits INSIDE the
// map box (so using it keeps the map open) but on top of Google's map, so its clicks never drop a pin.
// The choice is shared with the Google map through mapStyle.ts and remembered in this browser.
export function MapStyleSwitcher() {
  const style = useMapStyle();
  const [open, setOpen] = useState(false);
  const listId = useId();
  const wrapperRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  // Close on Esc (focus goes back to the button) or on a press anywhere outside.
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    const onPointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && !wrapperRef.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointerDown, true);
    };
  }, [open]);

  return (
    <div ref={wrapperRef} className="absolute top-2 right-2 z-20 sm:top-3 sm:right-3">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((isOpen) => !isOpen)}
        aria-expanded={open}
        aria-controls={listId}
        aria-label="Map style"
        title="Map style"
        className={`grid size-9 cursor-pointer place-items-center rounded-xl bg-slate-950/75 text-white shadow-lg backdrop-blur-md transition-colors hover:bg-slate-900 focus-visible:outline-2 focus-visible:outline-white ${
          open ? "ring-2 ring-sky-400" : ""
        }`}
      >
        <Layers aria-hidden="true" className="size-4" />
      </button>

      {open && (
        <div
          id={listId}
          role="radiogroup"
          aria-label="Map style"
          className="absolute top-11 right-0 flex w-36 flex-col gap-0.5 rounded-xl border border-white/15 bg-slate-950/85 p-1 text-sm text-white shadow-xl backdrop-blur-md"
        >
          {MAP_STYLES.map((option) => {
            const selected = option.id === style;
            return (
              <button
                key={option.id}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => {
                  setMapStyle(option.id);
                  setOpen(false);
                  buttonRef.current?.focus();
                }}
                className={`flex cursor-pointer items-center justify-between gap-2 rounded-lg px-3 py-2 text-left font-semibold transition-colors hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-sky-300 ${
                  selected ? "bg-white/10 text-sky-300" : ""
                }`}
              >
                {option.label}
                {selected && <Check aria-hidden="true" className="size-4" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
