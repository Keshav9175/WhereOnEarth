// Small screens: phones held either way (and the sideways game layout on upright phones) and short windows.
// The round result cards are one slim row there (the `compact:` variant in src/app/globals.css — keep the two
// queries the same), so the map keeps less room free around the pins.
export const COMPACT_SCREEN_QUERY = "(max-width: 640px), (max-height: 560px)";

export function isCompactScreen(): boolean {
  return typeof window !== "undefined" && window.matchMedia(COMPACT_SCREEN_QUERY).matches;
}

// Room (px) kept free around the pins on a result map: the top bar above, the result card below.
export function resultMapPadding(): { top: number; right: number; bottom: number; left: number } {
  return isCompactScreen() ? { top: 64, right: 28, bottom: 110, left: 28 } : { top: 110, right: 60, bottom: 340, left: 60 };
}
