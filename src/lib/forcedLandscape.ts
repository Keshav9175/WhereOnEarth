// Phones held upright show the whole app turned sideways: globals.css rotates `.mobile-app-stage`
// 90° clockwise. The maps read touches through an adapter while this is on, so this string must stay
// IDENTICAL to the two forced-landscape `@media` blocks in globals.css (and the `short-wide` variant there).
//
// No aspect-ratio test on purpose: a phone's viewport height changes when the browser's toolbars show
// or hide, so a ratio limit made the same phone flip between rotated and not rotated mid-game.
//
// Two parts:
// - "(max-width: 500px) and (pointer: coarse)": an upright phone, whatever its height. A phone's short side is
//   at most ~430 px and its long side at least 568 px, so this can't be a phone held sideways. It keeps the app
//   sideways while the on-screen KEYBOARD is open: some browsers shrink the page's height for the keyboard, which
//   made "orientation: portrait" false and flipped the app upright as soon as a text field was tapped.
// - "(max-width: 600px) and (pointer: coarse) and (orientation: portrait)": the few slightly wider upright screens.
export const FORCED_LANDSCAPE_QUERY =
  "(max-width: 500px) and (pointer: coarse), (max-width: 600px) and (pointer: coarse) and (orientation: portrait)";
