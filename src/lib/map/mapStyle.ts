import { useSyncExternalStore } from "react";

// The look of the guessing map, picked with the layers button in the map's corner (like other geography
// games: plain map, terrain, satellite). The ids are Google's own map type ids, so the map can use them
// directly. "hybrid" = satellite photos WITH country and city names, which is what helps a guess.
export const MAP_STYLES = [
  { id: "roadmap", label: "Map" },
  { id: "terrain", label: "Terrain" },
  { id: "hybrid", label: "Satellite" },
] as const;

export type MapStyle = (typeof MAP_STYLES)[number]["id"];

export const DEFAULT_MAP_STYLE: MapStyle = "roadmap";

export function isMapStyle(value: unknown): value is MapStyle {
  return MAP_STYLES.some((style) => style.id === value);
}

// ---------- One shared setting for the whole page ----------
// The switcher (inside the map box) and the Google map are separate components, in single player AND in
// party games. Instead of passing the choice through every screen, both read this tiny shared store.
// It is remembered in this browser (a personal preference, like the map size), so localStorage is right.

const STORAGE_KEY = "woe-map-style";
const listeners = new Set<() => void>();
let current: MapStyle | null = null;

function readSaved(): MapStyle {
  if (current) return current;
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    current = isMapStyle(saved) ? saved : DEFAULT_MAP_STYLE;
  } catch {
    current = DEFAULT_MAP_STYLE; // storage blocked (private window, etc.): use the plain map
  }
  return current;
}

export function setMapStyle(style: MapStyle) {
  current = style;
  try {
    localStorage.setItem(STORAGE_KEY, style);
  } catch {
    // Not saved; the choice still works for this visit.
  }
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

// React re-renders every component using this hook when the style changes.
// On the server (no localStorage) it is always the plain map.
export function useMapStyle(): MapStyle {
  return useSyncExternalStore(subscribe, readSaved, () => DEFAULT_MAP_STYLE);
}
