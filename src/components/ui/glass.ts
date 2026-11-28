// "Frosted glass" (glassmorphism) styles: see-through panels that blur whatever is behind them, with a thin
// light border and a soft highlight along the top edge, like light catching the edge of a glass pane.
// Glass only works with something colourful behind it to blur (see src/app/party/PartyBackdrop.tsx); on a flat
// colour it just looks grey.
//
// Three layers, from the back:
//   GLASS_CARD     the main panel of a screen
//   GLASS_SECTION  a group inside it (settings box, player row)
//   GLASS_FIELD    inputs and button tracks — a little darker, so white text stays easy to read

export const GLASS_CARD =
  "rounded-3xl border border-white/20 bg-white/[0.07] shadow-[0_30px_80px_-20px_rgba(0,0,0,0.65)] inset-shadow-[0_1px_0_rgba(255,255,255,0.22)] backdrop-blur-2xl backdrop-saturate-150";

export const GLASS_SECTION =
  "rounded-2xl border border-white/[0.12] bg-white/[0.06] inset-shadow-[0_1px_0_rgba(255,255,255,0.08)]";

export const GLASS_FIELD = "border border-white/15 bg-slate-950/35 inset-shadow-[0_1px_3px_rgba(0,0,0,0.3)]";

export const GLASS_INPUT = `rounded-xl px-3.5 py-2.5 text-base text-white placeholder:text-white/45 transition ${GLASS_FIELD} hover:border-white/30 focus-visible:border-amber-300 focus-visible:outline-2 focus-visible:outline-amber-300/60`;

// The selected choice / main action: the site's blue, with a glossy top edge.
export const GLASS_ACTIVE =
  "bg-gradient-to-b from-sky-500 to-blue-700 text-white shadow-md shadow-blue-950/50 inset-shadow-[0_1px_0_rgba(255,255,255,0.35)]";

export const GLASS_BUTTON =
  "inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-white/25 bg-white/10 px-4 py-2.5 font-semibold text-white inset-shadow-[0_1px_0_rgba(255,255,255,0.2)] backdrop-blur-md transition hover:border-white/40 hover:bg-white/[0.18] focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-amber-300 disabled:cursor-not-allowed disabled:opacity-50";

export const GLASS_PRIMARY_BUTTON = `inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl px-5 py-2.5 font-bold transition ${GLASS_ACTIVE} hover:from-sky-400 hover:to-blue-600 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-white disabled:cursor-not-allowed disabled:opacity-60`;

export const GLASS_DANGER_BUTTON =
  "inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl bg-gradient-to-b from-rose-500 to-rose-700 px-4 py-2.5 font-bold text-white shadow-md shadow-rose-950/50 inset-shadow-[0_1px_0_rgba(255,255,255,0.3)] transition hover:from-rose-400 hover:to-rose-600 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-white";

// Small rounded label ("Locked", "Full").
export const GLASS_CHIP =
  "inline-flex items-center gap-1 rounded-full border border-white/20 bg-white/10 px-2 py-0.5 backdrop-blur-md";
