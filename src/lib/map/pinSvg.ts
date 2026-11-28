// Map pins as SVG text, so any map library can use them (Google advanced markers, Leaflet div icons).
// Two shapes (D-030):
// - Your guess: a classic map pin — a flat, solid-colour teardrop with a white hole in its head. On the
//   end-of-game map and in party games the hole is a bigger white badge holding a round number or a
//   player's initial, in the pin's colour, so it stays crisp on any colour.
// - The real location: a flag planted on the spot (the pole's foot is exactly on the point).
// No gloss, no gradient — depth comes from a soft drop shadow and a blurred shadow on the GROUND under
// the tip, so the pin looks planted on the map instead of floating above it.

// The pin is drawn on a 34×50 grid (viewBox) and shown at 80% of that, so it's noticeable without
// hiding the map around it. Change PIN_SCALE to resize every pin in the game.
const PIN_SCALE = 0.8;
export const PIN_WIDTH = Math.round(34 * PIN_SCALE);
export const PIN_HEIGHT = Math.round(50 * PIN_SCALE);
// The tip of the pin (in displayed pixels, from the top). The ground shadow sits just below it, so map
// libraries must anchor the pin at the TIP, not at the bottom edge of the picture.
const TIP_IN_GRID = 45;
export const PIN_TIP_Y = Math.round(TIP_IN_GRID * PIN_SCALE);

const GUESS_COLOR = "#2563eb"; // blue
const ANSWER_COLOR = "#16a34a"; // green

// A round head (centre 17,16, radius 14) narrowing to the tip at the bottom.
// Exported so other screens (the party standings) can draw the very same pin as a legend.
export const PIN_BODY_PATH = `M17 ${TIP_IN_GRID}C17 ${TIP_IN_GRID} 3 29.5 3 16a14 14 0 0 1 28 0c0 13.5-14 29-14 29z`;
const BODY = PIN_BODY_PATH;
export const PIN_BADGE = { x: 17, y: 16, r: 9.5 };
const BADGE = PIN_BADGE;

// `label` draws on the white badge, given the pin's colour.
function pinSvg(id: string, color: string, label: (color: string) => string) {
  // The filter ids are per pin kind, so pins on the same page never mix up their definitions.
  return `<svg width="${PIN_WIDTH}" height="${PIN_HEIGHT}" viewBox="0 0 34 50" style="display:block;overflow:visible">
      <defs>
        <filter id="pin-ground-${id}" x="-50%" y="-200%" width="200%" height="500%">
          <feGaussianBlur stdDeviation="1.4"/>
        </filter>
        <filter id="pin-drop-${id}" x="-30%" y="-20%" width="160%" height="150%">
          <feDropShadow dx="0" dy="1.5" stdDeviation="1.3" flood-color="#0f172a" flood-opacity="0.35"/>
        </filter>
      </defs>
      <ellipse cx="17" cy="${TIP_IN_GRID}" rx="6.5" ry="2.2" fill="black" opacity="0.3" filter="url(#pin-ground-${id})"/>
      <path d="${BODY}" fill="${color}" filter="url(#pin-drop-${id})"/>
      <circle cx="${BADGE.x}" cy="${BADGE.y}" r="${BADGE.r}" fill="white"/>
      ${label(color)}
    </svg>`;
}

// Text inherits the page font (Figtree), so pins match the rest of the game.
const text = (value: string | number, size: number) => (color: string) =>
  `<text x="${BADGE.x}" y="${BADGE.y}" text-anchor="middle" dominant-baseline="central" style="font-family:inherit" font-size="${size}" font-weight="800" fill="${color}">${value}</text>`;

// The plain guess pin: the classic teardrop with a white hole (no badge, no label).
export const GUESS_PIN_SVG = `<svg width="${PIN_WIDTH}" height="${PIN_HEIGHT}" viewBox="0 0 34 50" style="display:block;overflow:visible">
      <defs>
        <filter id="pin-ground-guess" x="-50%" y="-200%" width="200%" height="500%">
          <feGaussianBlur stdDeviation="1.4"/>
        </filter>
        <filter id="pin-drop-guess" x="-30%" y="-20%" width="160%" height="150%">
          <feDropShadow dx="0" dy="1.5" stdDeviation="1.3" flood-color="#0f172a" flood-opacity="0.35"/>
        </filter>
      </defs>
      <ellipse cx="17" cy="${TIP_IN_GRID}" rx="6.5" ry="2.2" fill="black" opacity="0.3" filter="url(#pin-ground-guess)"/>
      <path d="${BODY}" fill="${GUESS_COLOR}" filter="url(#pin-drop-guess)"/>
      <circle cx="${BADGE.x}" cy="${BADGE.y}" r="5.5" fill="white"/>
    </svg>`;

// ---------- The real location: a planted flag ----------
// Drawn on the SAME 34×50 grid as the pins, with the foot of the pole at the pin tip (17, 45), so every
// map anchors it exactly like a pin. The pole is in the middle of the picture (x = 17), and the cloth
// waves to the right of it.
const POLE_COLOR = "#0f172a";
const FLAG_CLOTH = "M18 8c4-2.2 8 2 15-0.4v14.6c-7 2.4-11-1.8-15 0.4z";
// Centre of the cloth, for a round number.
const CLOTH_CENTER = { x: 25.5, y: 15.2 };

function flagSvg(id: string, label = "") {
  return `<svg width="${PIN_WIDTH}" height="${PIN_HEIGHT}" viewBox="0 0 34 50" style="display:block;overflow:visible">
      <defs>
        <filter id="flag-ground-${id}" x="-50%" y="-200%" width="200%" height="500%">
          <feGaussianBlur stdDeviation="1.4"/>
        </filter>
        <filter id="flag-drop-${id}" x="-30%" y="-20%" width="160%" height="150%">
          <feDropShadow dx="0" dy="1.5" stdDeviation="1.2" flood-color="#0f172a" flood-opacity="0.35"/>
        </filter>
      </defs>
      <ellipse cx="17" cy="${TIP_IN_GRID}" rx="6" ry="2" fill="black" opacity="0.3" filter="url(#flag-ground-${id})"/>
      <g filter="url(#flag-drop-${id})">
        <rect x="15.9" y="6" width="2.2" height="${TIP_IN_GRID - 6}" rx="1.1" fill="${POLE_COLOR}" stroke="white" stroke-width="0.9" stroke-opacity="0.85" paint-order="stroke"/>
        <circle cx="17" cy="6" r="2.3" fill="${POLE_COLOR}" stroke="white" stroke-width="0.9" stroke-opacity="0.85" paint-order="stroke"/>
        <path d="${FLAG_CLOTH}" fill="${ANSWER_COLOR}"/>
      </g>
      <ellipse cx="17" cy="${TIP_IN_GRID}" rx="2.6" ry="1.1" fill="${POLE_COLOR}"/>
      ${label}
    </svg>`;
}

export const ANSWER_PIN_SVG = flagSvg("answer");

// Party games: one pin per player, in that player's colour, with their initial.
export function playerPinSvg(color: string, initial: string, id: string) {
  const safe =
    initial
      .replace(/[^\p{L}\p{N}]/gu, "")
      .slice(0, 1)
      .toUpperCase() || "?";
  const safeColor = /^#[0-9a-f]{3,8}$/i.test(color) ? color : GUESS_COLOR;
  return pinSvg(
    `player-${id.replace(/[^\w-]/g, "")}`,
    safeColor,
    text(safe, 11),
  );
}

// Numbered markers for the end-of-game map: a blue pin with "3" = your guess in round 3, a flag with "3"
// on its cloth = the real location of round 3. `round` is always our own number, never typed by a player.
export const numberedGuessPinSvg = (round: number) =>
  pinSvg(`guess-${round}`, GUESS_COLOR, text(round, 11));
export const numberedAnswerPinSvg = (round: number) =>
  flagSvg(
    `answer-${round}`,
    `<text x="${CLOTH_CENTER.x}" y="${CLOTH_CENTER.y}" text-anchor="middle" dominant-baseline="central" style="font-family:inherit" font-size="9.5" font-weight="800" fill="white">${Math.trunc(round)}</text>`,
  );
