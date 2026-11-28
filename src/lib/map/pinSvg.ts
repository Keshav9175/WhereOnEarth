import { mascotSvg, type AvatarRef } from "@/lib/avatars/mascots";

// Map pins as SVG text, so any map library can use them (Google advanced markers, Leaflet div icons).
// Two shapes (D-030, bigger since D-037):
// - A player's guess: a classic map pin — a flat, solid-colour teardrop. Its head shows the player's picture
//   (mascot or uploaded, D-037) in a white ring; without a picture, a white hole (single player), their initial
//   (party) or the round number (end-of-game map). The pin's COLOUR tells players apart, so two players with the
//   same mascot still have different pins.
// - The real location: a short RED flag planted on the spot (the pole's foot is exactly on the point).
// No gloss, no gradient — depth comes from a soft drop shadow and a blurred shadow on the GROUND under
// the tip, so the pin looks planted on the map instead of floating above it.

// Every pin and the flag are drawn on the same 40×54 grid and shown at 85 % (34×46 px): bigger than the first
// pins (27×40), a little smaller than full size (owner, 2026-11-29). Change PIN_SCALE to resize every pin.
const GRID_WIDTH = 40;
const GRID_HEIGHT = 54;
export const PIN_VIEWBOX = `0 0 ${GRID_WIDTH} ${GRID_HEIGHT}`;
const PIN_SCALE = 0.85;
export const PIN_WIDTH = Math.round(GRID_WIDTH * PIN_SCALE);
export const PIN_HEIGHT = Math.round(GRID_HEIGHT * PIN_SCALE);
// The tip of the pin (in displayed pixels, from the top). The ground shadow sits just below it, so map
// libraries must anchor the pin at the TIP, not at the bottom edge of the picture.
const TIP_IN_GRID = 50;
export const PIN_TIP_Y = Math.round(TIP_IN_GRID * PIN_SCALE);

const GUESS_COLOR = "#2563eb"; // blue
// The real location's flag is RED, and red is reserved for it: no player's pin is ever red (or close to it) — see
// PLAYER_COLORS in src/lib/party/room.ts and the duel colours in src/app/duel/duelUi.ts (tested).
export const ANSWER_COLOR = "#dc2626";

// A round head (centre 20,19, radius 17) narrowing to the tip at the bottom.
// Exported so other screens (the party standings) can draw the very same pin as a legend (with PIN_VIEWBOX).
export const PIN_BODY_PATH = `M20 ${TIP_IN_GRID}C20 ${TIP_IN_GRID} 3 33.5 3 19a17 17 0 0 1 34 0c0 14.5-17 31-17 31z`;
// The white badge in the head (round number, initial, or the ring around a picture).
export const PIN_BADGE = { x: 20, y: 19, r: 13.5 };
const PICTURE_R = 12; // the picture inside the white ring

// Safe inside an SVG attribute / text (pictures' addresses and initials come from players' data).
const escapeXml = (value: string) =>
  value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char] ?? char);
const safeId = (id: string) => id.replace(/[^\w-]/g, "");
const safeColor = (color: string) => (/^#[0-9a-f]{3,8}$/i.test(color) ? color : GUESS_COLOR);

// The player's picture, clipped to a circle in the pin's head.
function pictureInHead(avatar: AvatarRef, id: string) {
  const size = PICTURE_R * 2;
  const x = PIN_BADGE.x - PICTURE_R;
  const y = PIN_BADGE.y - PICTURE_R;
  const clip = `pin-pic-${id}`;
  const inner =
    avatar.kind === "mascot"
      ? // Our own mascot SVG (no ids inside), placed as a nested picture.
        mascotSvg(avatar.id).replace("<svg ", `<svg x="${x}" y="${y}" width="${size}" height="${size}" `)
      : `<image href="${escapeXml(avatar.url)}" x="${x}" y="${y}" width="${size}" height="${size}" preserveAspectRatio="xMidYMid slice"/>`;
  return `<clipPath id="${clip}"><circle cx="${PIN_BADGE.x}" cy="${PIN_BADGE.y}" r="${PICTURE_R}"/></clipPath>
      <g clip-path="url(#${clip})">${inner}</g>`;
}

// `head` draws on/in the white badge, given the pin's colour.
function pinSvg(id: string, color: string, head: (color: string) => string, badgeR = PIN_BADGE.r) {
  // The ids are per pin, so pins on the same page never mix up their definitions.
  return `<svg width="${PIN_WIDTH}" height="${PIN_HEIGHT}" viewBox="${PIN_VIEWBOX}" style="display:block;overflow:visible">
      <defs>
        <filter id="pin-ground-${id}" x="-50%" y="-200%" width="200%" height="500%">
          <feGaussianBlur stdDeviation="1.6"/>
        </filter>
        <filter id="pin-drop-${id}" x="-30%" y="-20%" width="160%" height="150%">
          <feDropShadow dx="0" dy="1.6" stdDeviation="1.5" flood-color="#0f172a" flood-opacity="0.38"/>
        </filter>
      </defs>
      <ellipse cx="20" cy="${TIP_IN_GRID}" rx="7.5" ry="2.5" fill="black" opacity="0.3" filter="url(#pin-ground-${id})"/>
      <path d="${PIN_BODY_PATH}" fill="${color}" filter="url(#pin-drop-${id})"/>
      <circle cx="${PIN_BADGE.x}" cy="${PIN_BADGE.y}" r="${badgeR}" fill="white"/>
      ${head(color)}
    </svg>`;
}

// Text inherits the page font (Figtree), so pins match the rest of the game.
const text = (value: string | number, size: number) => (color: string) =>
  `<text x="${PIN_BADGE.x}" y="${PIN_BADGE.y}" text-anchor="middle" dominant-baseline="central" style="font-family:inherit" font-size="${size}" font-weight="800" fill="${color}">${escapeXml(String(value))}</text>`;

// Your guess: your picture in the pin's head, or the classic white hole when you have none.
export function guessPinSvg(avatar: AvatarRef | null = null, color = GUESS_COLOR, id = "guess") {
  const key = safeId(id);
  return avatar
    ? pinSvg(key, safeColor(color), () => pictureInHead(avatar, key))
    : pinSvg(key, safeColor(color), () => "", 7);
}
export const GUESS_PIN_SVG = guessPinSvg();

// ---------- The real location: a short planted flag ----------
// Drawn on the SAME grid as the pins, with the foot of the pole at the pin tip (20, 50), so every map anchors it
// exactly like a pin. A short pole with a big cloth waving to its right (the pole is the picture's middle).
const POLE_COLOR = "#0f172a";
const POLE_TOP = 23;
const FLAG_CLOTH = "M21.5 24c5-2.6 10 2.4 17.5-.4v16.4c-7.5 2.8-12.5-2.2-17.5.4z";
// Centre of the cloth, for a round number.
const CLOTH_CENTER = { x: 30.2, y: 32.4 };

function flagSvg(id: string, label = "") {
  return `<svg width="${PIN_WIDTH}" height="${PIN_HEIGHT}" viewBox="${PIN_VIEWBOX}" style="display:block;overflow:visible">
      <defs>
        <filter id="flag-ground-${id}" x="-50%" y="-200%" width="200%" height="500%">
          <feGaussianBlur stdDeviation="1.6"/>
        </filter>
        <filter id="flag-drop-${id}" x="-30%" y="-20%" width="160%" height="150%">
          <feDropShadow dx="0" dy="1.6" stdDeviation="1.4" flood-color="#0f172a" flood-opacity="0.38"/>
        </filter>
      </defs>
      <ellipse cx="20" cy="${TIP_IN_GRID}" rx="7" ry="2.4" fill="black" opacity="0.3" filter="url(#flag-ground-${id})"/>
      <g filter="url(#flag-drop-${id})">
        <rect x="18.7" y="${POLE_TOP}" width="2.6" height="${TIP_IN_GRID - POLE_TOP}" rx="1.3" fill="${POLE_COLOR}" stroke="white" stroke-width="1" stroke-opacity="0.85" paint-order="stroke"/>
        <circle cx="20" cy="${POLE_TOP}" r="2.7" fill="${POLE_COLOR}" stroke="white" stroke-width="1" stroke-opacity="0.85" paint-order="stroke"/>
        <path d="${FLAG_CLOTH}" fill="${ANSWER_COLOR}" stroke="white" stroke-width="1" stroke-opacity="0.85" paint-order="stroke"/>
      </g>
      <ellipse cx="20" cy="${TIP_IN_GRID}" rx="3" ry="1.2" fill="${POLE_COLOR}"/>
      ${label}
    </svg>`;
}

export const ANSWER_PIN_SVG = flagSvg("answer");

// Party games and duels: one pin per player, in that player's colour, with their picture — or their initial
// when they have none (guests).
export function playerPinSvg(color: string, initial: string, id: string, avatar: AvatarRef | null = null) {
  const key = `player-${safeId(id)}`;
  if (avatar) return pinSvg(key, safeColor(color), () => pictureInHead(avatar, key));
  const safe =
    initial
      .replace(/[^\p{L}\p{N}]/gu, "")
      .slice(0, 1)
      .toUpperCase() || "?";
  return pinSvg(key, safeColor(color), text(safe, 14));
}

// Numbered markers for the end-of-game map: a blue pin with "3" = your guess in round 3, a flag with "3"
// on its cloth = the real location of round 3. `round` is always our own number, never typed by a player.
export const numberedGuessPinSvg = (round: number) => pinSvg(`guess-${round}`, GUESS_COLOR, text(Math.trunc(round), 14));
export const numberedAnswerPinSvg = (round: number) =>
  flagSvg(
    `answer-${round}`,
    `<text x="${CLOTH_CENTER.x}" y="${CLOTH_CENTER.y}" text-anchor="middle" dominant-baseline="central" style="font-family:inherit" font-size="11" font-weight="800" fill="white">${Math.trunc(round)}</text>`,
  );
