"use client";

import { Minus, Plus } from "lucide-react";

// The +/− buttons, drawn ourselves: Google's own were big (especially on phones) and looked like Google, not the game.
// Same dark, thin-bordered style as the game's other map buttons (layers, map size). Smaller on small screens
// (`compact:`), with the whole button still easy to hit.
const BUTTON =
  "grid size-9 cursor-pointer place-items-center text-white transition-colors hover:bg-white/10 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-white disabled:cursor-default disabled:text-white/30 disabled:hover:bg-transparent compact:size-7";

type MapZoomControlsProps = {
  onZoomIn: () => void;
  onZoomOut: () => void;
  canZoomIn: boolean;
  canZoomOut: boolean;
  // Which bottom corner: left when a panel covers the map's right side (party final standings).
  side: "left" | "right";
};

export function MapZoomControls({ onZoomIn, onZoomOut, canZoomIn, canZoomOut, side }: MapZoomControlsProps) {
  return (
    <div
      role="group"
      aria-label="Zoom"
      className={`absolute bottom-7 z-10 flex flex-col overflow-hidden rounded-xl border border-white/15 bg-slate-950/80 shadow-lg shadow-black/30 backdrop-blur-md compact:bottom-6 compact:rounded-lg ${
        side === "left" ? "left-2" : "right-2"
      }`}
    >
      <button type="button" onClick={onZoomIn} disabled={!canZoomIn} aria-label="Zoom in" title="Zoom in" className={BUTTON}>
        <Plus aria-hidden="true" className="size-4 compact:size-3.5" />
      </button>
      <span aria-hidden="true" className="mx-1.5 h-px bg-white/15" />
      <button type="button" onClick={onZoomOut} disabled={!canZoomOut} aria-label="Zoom out" title="Zoom out" className={BUTTON}>
        <Minus aria-hidden="true" className="size-4 compact:size-3.5" />
      </button>
    </div>
  );
}
