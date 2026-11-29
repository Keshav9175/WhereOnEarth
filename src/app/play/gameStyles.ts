import { PRIMARY_FILL } from "@/components/formStyles";

// Shared look of the game screens: same as the home screen — dark glass panels, blue main button.
export const GLASS = "rounded-2xl border border-white/15 bg-slate-950/60 shadow-xl backdrop-blur-md";

// Cards on top of the bright result map (round results): nearly solid dark, so white text stays readable over
// any map colour. A see-through glass card washes out over the light blue sea and pale land.
export const RESULT_CARD =
  "rounded-2xl border border-white/20 bg-slate-950/[0.92] shadow-2xl shadow-black/60 backdrop-blur-md";

export const PRIMARY_BUTTON = `inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl px-5 py-2.5 font-bold ${PRIMARY_FILL} disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-white`;

// The Guess button "lights up" once a pin is on the map: dim grey glass before (nothing to guess yet),
// the bright blue main button after. Busy ("Checking…") keeps the blue so it doesn't flicker grey.
// "Guessed! Waiting for…" (duels, party): it replaces the Guess button, so it keeps the button's size and shape —
// one line, cut off with "…" when the box is narrow (phones), instead of wrapping into a tall box.
// Put the words in a <span className={GUESSED_TEXT}> so only they shrink, not the tick.
export const GUESSED_STATUS =
  "flex w-full min-w-0 items-center justify-center gap-2 rounded-xl bg-slate-950/60 px-5 py-2.5 font-semibold shadow-xl ring-1 ring-white/15 backdrop-blur-md";
export const GUESSED_TEXT = "min-w-0 truncate";

export function guessButtonClass(hasPin: boolean) {
  const base =
    "inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl px-5 py-2.5 font-bold transition-[background-color,color,box-shadow] duration-200 disabled:cursor-not-allowed focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-white";
  return hasPin
    ? `${base} ${PRIMARY_FILL} ring-2 ring-sky-300/60 disabled:opacity-80`
    : `${base} bg-slate-900/85 text-white/55 ring-1 ring-white/15 backdrop-blur-md`;
}

// A plain outline button for end-of-game panels: white focus ring, so nothing there uses the yellow accent.
export const QUIET_BUTTON =
  "inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl px-4 py-2.5 font-semibold text-white ring-1 ring-white/25 hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white";

export const SECONDARY_BUTTON =
  "inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl px-4 py-2.5 font-semibold text-white ring-1 ring-white/30 hover:bg-white/10 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-amber-300";
