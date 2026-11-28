// The first-visit intro video (D-025). Shared by the root layout (inline script) and IntroVideo.
// A plain module, not "use client": a server component (the layout) can only import real values
// from files like this one.

// Two renders of the same intro. The video fills the screen (object-fit: cover), so the logo is kept in a
// "safe area": the landscape file still shows it fully on a 4:3 screen, the portrait file on a tall phone.
export const INTRO_VIDEO_LANDSCAPE = "/intro.mp4"; // 1920x1080
export const INTRO_VIDEO_PORTRAIT = "/intro-portrait.mp4"; // 1080x1920

// Saved for the current TAB once the intro has played (sessionStorage), so it shows once per visit: opening the game
// in a new tab plays it again, but reloading or moving around in the same tab doesn't (owner, 2026-11-29).
export const INTRO_SEEN_KEY = "whereonearth:intro-seen";

// Set on <html> as data-intro="play" when the intro should show. CSS (the `intro:` variant in
// globals.css) reveals the black intro screen from the very first paint, so the home page never flashes.
export const INTRO_ATTRIBUTE = "data-intro";

// Runs in <head> before anything is painted (see Next.js docs: "Preventing flash before hydration").
// Only on the home page, once per tab (see INTRO_SEEN_KEY), and never for players who asked their system for
// reduced motion. try/catch: storage can be blocked (private mode, strict privacy settings).
export const INTRO_INLINE_SCRIPT = `(function(){try{
if(location.pathname!=="/")return;
if(sessionStorage.getItem(${JSON.stringify(INTRO_SEEN_KEY)}))return;
if(matchMedia("(prefers-reduced-motion: reduce)").matches)return;
document.documentElement.setAttribute(${JSON.stringify(INTRO_ATTRIBUTE)},"play");
}catch(e){}})()`;
