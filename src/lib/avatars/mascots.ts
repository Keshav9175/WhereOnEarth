// WhereOnEarth's three mascots — original characters drawn for this game (D-037). Players pick one as their
// picture, or upload their own. They're plain SVG text so they can be used anywhere: as an <img> on pages and
// inside the map pins. Drawn on a 64×64 square with their own soft background; whoever shows them clips them to
// a circle. No ids inside (many copies can sit on one page without clashing).

export const MASCOT_IDS = ["globo", "pinny", "compy"] as const;
export type MascotId = (typeof MASCOT_IDS)[number];

export const isMascotId = (value: unknown): value is MascotId => MASCOT_IDS.some((id) => id === value);

// What a player's picture is: a mascot, or their own uploaded image (served by /api/avatars/<userId>).
export type AvatarRef = { kind: "mascot"; id: MascotId } | { kind: "image"; url: string };

const GLOBO = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <rect width="64" height="64" fill="#bae6fd"/>
  <ellipse cx="32" cy="58" rx="16" ry="3" fill="#0c4a6e" opacity=".18"/>
  <circle cx="32" cy="33" r="22" fill="#38bdf8"/>
  <path d="M14.5 25c3.5-6 10-7.5 13.5-4.5s0 7 4.5 8.5 6.5 5 2.5 8.5-9.5.5-11.5 4.5-8 2.5-9.5-2.5-3.5-9 .5-14.5z" fill="#4ade80"/>
  <path d="M38.5 14.5c5.5.5 10.5 4.5 12 9.5-3.5 1-7-1-9-3.5s-5-4.5-3-6z" fill="#4ade80"/>
  <path d="M44 41c2.5-1.5 6-1 7 1.5-1 3-3.5 5-6.5 6-1.5-2-2-5-.5-7.5z" fill="#4ade80"/>
  <circle cx="32" cy="33" r="22" fill="none" stroke="#0369a1" stroke-width="2"/>
  <circle cx="25" cy="32" r="3.6" fill="#0f172a"/><circle cx="39" cy="32" r="3.6" fill="#0f172a"/>
  <circle cx="26.2" cy="30.8" r="1.2" fill="#fff"/><circle cx="40.2" cy="30.8" r="1.2" fill="#fff"/>
  <circle cx="20.5" cy="38.5" r="2.8" fill="#f472b6" opacity=".55"/><circle cx="43.5" cy="38.5" r="2.8" fill="#f472b6" opacity=".55"/>
  <path d="M26 39.5c3.2 3.4 8.8 3.4 12 0" fill="none" stroke="#0f172a" stroke-width="2.4" stroke-linecap="round"/>
</svg>`;

const PINNY = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <rect width="64" height="64" fill="#fde68a"/>
  <ellipse cx="32" cy="58" rx="9" ry="2.6" fill="#78350f" opacity=".22"/>
  <path d="M32 57s-19-17-19-31a19 19 0 0 1 38 0c0 14-19 31-19 31z" fill="#ef4444" stroke="#b91c1c" stroke-width="2" stroke-linejoin="round"/>
  <circle cx="32" cy="26" r="12.5" fill="#fff"/>
  <circle cx="27.5" cy="25" r="2.8" fill="#0f172a"/><circle cx="36.5" cy="25" r="2.8" fill="#0f172a"/>
  <circle cx="28.4" cy="24.1" r=".9" fill="#fff"/><circle cx="37.4" cy="24.1" r=".9" fill="#fff"/>
  <path d="M28 30.5c2.4 2.5 5.6 2.5 8 0" fill="none" stroke="#0f172a" stroke-width="2.1" stroke-linecap="round"/>
  <circle cx="23.8" cy="29.5" r="1.9" fill="#f87171" opacity=".6"/><circle cx="40.2" cy="29.5" r="1.9" fill="#f87171" opacity=".6"/>
  <path d="M21 11.5c3-3.5 7-5 11-5" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" opacity=".55"/>
</svg>`;

const COMPY = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <rect width="64" height="64" fill="#ddd6fe"/>
  <ellipse cx="32" cy="58" rx="15" ry="3" fill="#4c1d95" opacity=".18"/>
  <path d="M32 3.5l5.5 10h-11z" fill="#ef4444"/>
  <circle cx="32" cy="34" r="22" fill="#f59e0b" stroke="#b45309" stroke-width="2"/>
  <circle cx="32" cy="34" r="16.5" fill="#fffbeb"/>
  <path d="M32 18.5v3M32 46.5v3M16.5 34h3M44.5 34h3" stroke="#b45309" stroke-width="2" stroke-linecap="round"/>
  <circle cx="26.5" cy="32" r="3" fill="#0f172a"/><circle cx="37.5" cy="32" r="3" fill="#0f172a"/>
  <circle cx="27.5" cy="31" r="1" fill="#fff"/><circle cx="38.5" cy="31" r="1" fill="#fff"/>
  <path d="M27.5 38.5c2.6 2.6 6.4 2.6 9 0" fill="none" stroke="#0f172a" stroke-width="2.2" stroke-linecap="round"/>
  <circle cx="22.5" cy="37.5" r="2.2" fill="#fb7185" opacity=".55"/><circle cx="41.5" cy="37.5" r="2.2" fill="#fb7185" opacity=".55"/>
</svg>`;

export const MASCOTS: { id: MascotId; name: string; svg: string }[] = [
  { id: "globo", name: "Globo", svg: GLOBO },
  { id: "pinny", name: "Pinny", svg: PINNY },
  { id: "compy", name: "Compy", svg: COMPY },
];

export function mascotSvg(id: MascotId): string {
  return (MASCOTS.find((mascot) => mascot.id === id) ?? MASCOTS[0]).svg;
}

// For <img src=…> on pages.
export function mascotDataUrl(id: MascotId): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(mascotSvg(id))}`;
}

// The picture's address for an <img>, whichever kind it is.
export function avatarSrc(avatar: AvatarRef): string {
  return avatar.kind === "mascot" ? mascotDataUrl(avatar.id) : avatar.url;
}
