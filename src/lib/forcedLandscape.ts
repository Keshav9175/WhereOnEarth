// Phones held upright show the whole app turned sideways: globals.css rotates `.mobile-app-stage`
// 90° clockwise. The maps read touches through an adapter while this is on, so this string must stay
// IDENTICAL to the two forced-landscape `@media` blocks in globals.css.
//
// No aspect-ratio test on purpose: a phone's viewport height changes when the browser's toolbars show
// or hide, so a ratio limit made the same phone flip between rotated and not rotated mid-game.
export const FORCED_LANDSCAPE_QUERY = "(max-width: 600px) and (pointer: coarse) and (orientation: portrait)";
