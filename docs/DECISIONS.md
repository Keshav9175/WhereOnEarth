# Architecture Decision Log

Each entry: **context → decision → reasons → alternatives → trade-offs → status**.
Status values: **Accepted**, **Proposed** (awaiting the owner's approval), **Superseded**.
Never edit an accepted decision silently. Add a new entry that supersedes it.

---

## D-001 — Learning-first, phase-based development
- **Context:** the owner is learning full-stack development while building the game.
- **Decision:** build in small ordered phases (`ROADMAP.md`). Every step follows the
  A–H teaching format in `CLAUDE.md`, and we advance only on `NEXT`.
- **Reasons:** small steps are easier to understand, verify and commit.
- **Alternatives:** generate the whole app at once (fast, but teaches nothing and is hard to debug).
- **Trade-offs:** slower progress, but in exchange you understand everything that gets built.
- **Status:** Accepted (2026-10-19).

## D-002 — Initial technology stack
- **Decision:** Next.js (App Router) + React + TypeScript; plain CSS (CSS Modules) — *superseded by D-016: Tailwind CSS*;
  Google Maps Embed API for panoramas; Leaflet + OSM-compatible tiles for the guessing map;
  Next.js route handlers for the backend; MongoDB + Mongoose on Atlas. Auth, WebSockets and
  Redis are deferred to later phases. Details: `TECH_STACK.md`.
- **Reasons:** one project for frontend and backend reduces setup while still teaching the
  client/server split. The Embed API is documented by Google as no-charge.
- **Alternatives:** see D-003. Maps JavaScript API Street View gives more control but is billed.
- **Trade-offs:** Next.js hides some HTTP details, which we explain explicitly. The Embed API gives limited
  control and no load-failure signal.
- **Status:** Accepted (2026-10-19).

## D-003 — Backend lives in Next.js API routes; app at the repo root
- **Context:** the owner considered a separate Express + TypeScript backend versus Next.js
  API routes. The original empty `Server/` folder was later deleted by the owner.
- **Decision:** use **Next.js API routes** (route handlers) for the backend. The Next.js
  app lives at the **repository root** (`WhereOnEarth/`), not in a subfolder.
- **Why root:** this is the standard layout for a single application. Commands run from the
  project folder with no extra `cd`, and it matches official docs and most tutorials. If Phase 9
  needs a separate WebSocket service, it gets its own folder then.
- **Reasons:** one project and one deployment. Frontend and backend share TypeScript types
  directly, and there is no CORS configuration (rules that allow one website to call another's API).
- **Alternatives:** a separate Express backend. This is very common in industry, makes HTTP fully
  explicit, and would double as the WebSocket server. It was rejected for now in favor of simplicity.
  For placement, a `web/` subfolder (a "monorepo" layout) was the alternative. It is only useful once
  there are several apps, and we can restructure then if needed.
- **Trade-offs:** Next.js abstracts some HTTP plumbing, which we compensate for by explaining it in
  Phase 2 and Phase 5. Multiplayer will still likely need a separate service.
- **Status:** Accepted (2026-10-19).

## D-004 — Location selection strategy
- **Context:** random coordinates rarely have Street View coverage, and the Embed iframe gives
  our code no success or failure signal.
- **Proposal:** use a curated pool of pre-validated locations stored in a `Location`
  collection. Phase 4 seeds a small hand-picked list. Phase 8 adds validation through the
  Street View Image Metadata endpoint (documented as not charged), run server-side.
- **Alternatives:** pure random (fails most of the time) or random + live check per round (slow, rate-limited).
- **Open item:** verify Google terms on storing data returned by Google before storing it.
- **Status:** **Proposed.** Finalized in Phase 8.

## D-005 — Server-authoritative scoring
- **Decision:** the server stores the true locations and computes distance and score. The client
  sends only guesses. Scoring logic lives in pure functions (`lib/game/`).
- **Reasons:** prevents score tampering, and the pure functions are easy to test.
- **Trade-offs:** none significant now that the backend is built first. The server owns scoring from the start.
- **Status:** Accepted.

## D-007 — Vitest for unit tests; tests live next to the code
- **Decision:** use Vitest (`npm test` runs once, `npm run test:watch` re-runs on save).
  Test files sit beside the file they test (`distance.ts` + `distance.test.ts`).
- **Reasons:** Vitest is recommended in the bundled Next.js docs, understands TypeScript with no
  build step, and is fast. Keeping tests next to the code makes missing tests obvious.
- **Alternatives:** Jest (older and very common, but needs extra TypeScript setup); a separate
  `tests/` folder (also common, but it hides which files lack tests).
- **Details:** installed only `vitest` for now. React testing packages wait until Phase 7.
  We use Vite's built-in `resolve.tsconfigPaths` instead of the `vite-tsconfig-paths` plugin
  the docs mention, because Vite now supports it natively, which means one dependency fewer.
  `@types/node` was raised from ^20 to ^24 to match the installed Node 24 (Vitest 5 requires ≥22).
- **Status:** Accepted (2026-10-19).

## D-008 — Scoring formula: exponential decay, max 5000
- **Decision:** `score = round(5000 × e^(−distanceKm / 2000))`, with full 5000 within 50 m.
  Constants `MAX_SCORE`, `SCORE_DECAY_KM`, `PERFECT_GUESS_KM` live in `src/lib/game/scoring.ts`.
  Invalid input (negative, NaN, Infinity) throws `RangeError`.
- **Reasons:** 5000 per round is the genre standard. Exponential decay rewards close guesses
  strongly, never goes negative, and is smooth (farther is never better). The named constants make
  balancing a one-line change.
- **Alternatives:** a linear drop (every km is worth the same, which feels wrong at both ends); a
  decay scaled to map size (useful later for country-only maps, so revisit then).
- **Status:** Accepted (2026-10-19).

## D-009 — Game data model: embedded rounds with an answer snapshot
- **Decision:** a `Game` document embeds exactly 5 `rounds`. Each round stores `locationId`
  (ref) **plus a copy** of the answer (`answer {lat,lng}`, `country`). `guess`/`distanceKm`/
  `score`/`guessedAt` stay `null` until the player guesses. `status` is an enum (`in_progress`/`completed`).
- **Reasons:** rounds never exist without their game and are always read together, so embedding
  means one read and one write. The snapshot keeps history correct even if a location is later edited.
  The answer lives only on the server (anti-cheat, D-005).
- **Alternatives:** a separate `rounds` collection (more queries, no benefit); storing only
  `locationId` (history breaks if the location changes).
- **Status:** Accepted (2026-10-20). A `userId` will be added in Phase 6.

## D-010 — Seeding via a local `tsx` script, idempotent
- **Decision:** `npm run seed` = `tsx --env-file=.env.local scripts/seed-locations.ts`. It inserts
  `scripts/locations-data.ts` only if `locations` is empty.
- **Reasons:** seeding is an admin task, and a script cannot be triggered from the internet (an API route could).
  `tsx` runs TypeScript and resolves `@/` paths. Node's built-in `--env-file` loads secrets. The empty-check
  makes re-runs safe.
- **Alternatives:** Node's native type stripping (cannot resolve `@/` aliases); an admin API route (security risk).
- **Status:** Accepted (2026-10-20).

## D-011 — Authentication: Better Auth with email + password
- **Decision:** Better Auth 1.7 (`src/server/auth.ts`), MongoDB adapter (reusing Mongoose's
  driver via `mongoose.mongo.MongoClient`), email + password (min 8 chars), `nextCookies` plugin.
  Mounted at `/api/auth/[...all]`. Env: `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`.
- **Reasons:** stable (1.x), officially supports Next.js 16 and MongoDB, no schema migrations for
  MongoDB, hashes passwords and manages sessions/cookies for us, and has built-in CSRF origin checks
  and rate limiting. Email + password needs no third-party accounts.
- **Alternatives:** Auth.js / next-auth v5 (still beta; discourages credentials login); writing auth ourselves
  (high security risk); Google/GitHub login (needs OAuth app setup, which can be added later as a Better Auth provider).
- **Trade-offs:** no password reset yet (it needs email sending, which now exists: D-021). Email verification was
  added on 2026-10-21 (D-021). Password reset added 2026-10-22 (D-021).
- **Status:** Accepted (2026-10-20).

## D-012 — Game ownership and guest play
- **Decision:** `Game.userId` = the signed-in player's id, or `null` for guests. A player's game is visible
  and playable only by that player. Others get **404**, not 403, so we don't reveal that it exists. Guest games
  stay accessible to anyone holding the id. Guest games never appear in history or the leaderboard.
- **Reasons:** keeps the game playable without an account, while protecting players' games.
- **Status:** Accepted (2026-10-20).

## D-013 — Leaderboard = best completed game per player
- **Decision:** rank players by their single best completed game (ties: earlier `completedAt` wins).
  Show display name, best score, games completed, and date. **Never e-mail.** `?limit=` 1–50.
  Added `Game.completedAt` and indexes `{userId, createdAt}` and `{status, userId, totalScore}`.
- **Alternatives:** sum of all scores (rewards playing more, not playing better); average (noisy with few games).
- **Status:** Accepted (2026-10-20).

## D-014 — Street View via the Embed iframe; the current round's location is sent to the browser
- **Decision:** `PublicGame.currentPanorama` = the coordinates of the **current** round only (null when
  finished). `src/components/StreetViewPanorama.tsx` renders
  `https://www.google.com/maps/embed/v1/streetview?key=…&location=lat,lng`. The key is the public
  `NEXT_PUBLIC_GOOGLE_MAPS_EMBED_API_KEY`, restricted by HTTP referrer and to the Maps Embed API.
- **Reasons:** the Embed API is documented as no-charge and unlimited. The iframe cannot work without a location.
- **Trade-off (accepted, documented):** a determined player can read the current round's coordinates
  in the browser's developer tools. Countries and future rounds stay hidden, and scoring stays server-side.
  Possible improvement: send a panorama ID (via the server-side Street View metadata endpoint) instead of coordinates.
- **Alternatives:** Maps JavaScript API Street View (billed; still exposes the location to the browser).
- **Status:** Accepted (2026-10-20). Done ahead of Phase 7 at the owner's request.

## D-015 — Guessing map: Leaflet + OpenStreetMap tiles (dev), configurable provider
- **Decision:** `src/components/GuessMap.tsx` (react-leaflet 5 / Leaflet 1.9.4), loaded client-only via
  `next/dynamic({ ssr: false })` in `GuessMapLoader.tsx`. Markers are `CircleMarker`s (no image assets).
  Clicks use `latlng.wrap()` so longitude stays in −180..180. Tiles are `tile.openstreetmap.org`, overridable with
  `NEXT_PUBLIC_MAP_TILE_URL` / `NEXT_PUBLIC_MAP_TILE_ATTRIBUTION` (`src/lib/map/tiles.ts`).
- **Reasons:** free, open source, independent of Google. The OSM tile policy allows light interactive use with
  visible attribution, HTTPS and no bulk downloads, but has no SLA and is not meant for production traffic.
- **Before launch (Phase 10):** switch to a production tile provider or self-hosting.
- **Status:** Accepted (2026-10-20).

## D-016 — Styling with Tailwind CSS v4 (supersedes the "plain CSS / CSS Modules" part of D-002)
- **Decision:** Tailwind CSS 4.3.3 via `@tailwindcss/postcss` (`postcss.config.mjs`) and `@import "tailwindcss"`
  in `src/app/globals.css`. Our palette lives in CSS variables (light + dark), exposed to Tailwind with
  `@theme inline` as `bg`, `fg`, `muted`, `primary`, `primary-fg`, `card`, `border`, `error`
  (e.g. `bg-primary`, `text-muted`). No CSS Module files remain. Leaflet keeps its own `leaflet.css`.
- **Reasons:** the owner's choice. Tailwind is the industry standard for React/Next.js, keeps styles next to the markup,
  and ships only the classes we use.
- **Trade-offs:** long `className` strings. Repeated lists are kept in constants (e.g. `BUTTON`, `CARD` in `PlayGame.tsx`).
- **Status:** Accepted (owner, 2026-10-20).

## D-017 — Icons: lucide-react
- **Decision:** `lucide-react` 1.61 for UI icons (home menu, shortcuts, profile card).
- **Reasons:** free (ISC licence), the de-facto standard React icon set, tree-shaken (only imported icons ship),
  and icons are React components with `className` sizing (works with Tailwind). It avoids hand-written SVGs.
- **Note:** import `Map` as `MapIcon` to avoid shadowing JavaScript's built-in `Map`.
- **Status:** Accepted (2026-10-21).

## D-018 — Street View via the Maps JavaScript API (supersedes the Embed iframe part of D-014)
- **Context:** the Embed API always shows Google's address card ("31 Champs-Élysées, Paris"), which gives the
  answer away. The Embed API has no option to hide it, and covering it breaks the Google Maps Platform terms
  ("may not remove, alter, or obscure Google provided attribution, links… or notices").
- **Decision (owner: "we can't show the location name"):** `StreetViewPanorama` (client component) uses the Maps
  JavaScript API via `@googlemaps/js-api-loader` 2.x with `addressControl: false` and `showRoadLabels: false`.
  The nearest photo comes from `StreetViewService.getPanorama` (radius 1 km; not billed).
- **Staying free:** "Dynamic Street View" (Pro SKU) has 5,000 free per month and is billed per panorama *created*.
  ONE panorama per game (mounted for the whole game, `setPano()` per round, hidden during results), plus a daily
  quota cap (~160/day) set by the owner, so it can never be billed. Our own UI never covers Google's controls or credits
  (the top bar is centred, and the guess map is bottom-right, inset 4rem from the right edge and above the credit line).
- **Trade-off:** needs the "Maps JavaScript API" enabled on the key (owner action). The location is still visible to a
  determined player in browser tools (unchanged from D-014); scoring stays server-side.
- **Status:** Accepted (2026-10-21).

## D-006 — Backend-first build order
- **Context:** the owner wants to build the backend (models, API) before the frontend.
- **Decision:** reorder the roadmap: logic → database/models → game API → auth → frontend →
  maps → multiplayer. Test the backend with an HTTP client until the UI exists.
- **Reasons:** you learn data modeling, APIs and validation first, and server-authoritative scoring
  exists from day one. No Google key is needed until Phase 8.
- **Alternatives:** the original frontend-first order (visual progress sooner).
- **Trade-offs:** no visual game for several phases, and API design happens before we see how the
  UI uses it, so small API adjustments may be needed in Phase 7.
- **Status:** Accepted (owner, 2026-10-19).

## D-019 — Random location engine: a pre-built pool from a generator script
- **Context:** the game picked 5 of only 20 seeded big-city locations, so games repeated and felt "always cities".
  WorldGuessr (studied as a *reference only*, cloned read-only to `c:/KIKI/worldguessr`, PolyForm Noncommercial —
  no code or data copied) serves random picks from huge pre-built pools (`world-main.json`: 147,453 checked spots).
- **Decision:** an offline script `npm run generate:locations` builds our own pool in MongoDB:
  random point inside a country (Natural Earth borders, public domain, `scripts/data/countries.geojson`) →
  Google's **official** Street View metadata check (free, no quota; `radius=1000`, `source=outdoor`, only
  "© Google" imagery) → reject if the panorama snapped across a border or is < 1 km from an existing location →
  save. Countries get √area-weighted targets (min 3) so small countries appear too; shapes sharing a code (Australia + its island territories) are merged; a country is abandoned after max(150, 25 × its target)
  misses in a row (no coverage), so sparse big countries (Australia) keep trying longer. Pure logic lives in `src/lib/geo/` (tested); the Google call in
  `src/server/services/streetViewMetadata.ts`.
- **Not copied from WorldGuessr:** its coverage check uses Google's internal `GeoPhotoService.SingleImageSearch`
  endpoint (not a public API) — we use the documented metadata API instead.
- **Trade-offs:** needs a second, server-only key (`GOOGLE_MAPS_SERVER_API_KEY`, restricted to the Street View
  Static API). Natural Earth's simplified coastlines can mark coastal roads as "sea" — such panoramas are accepted
  for the country being probed. The daily game limit (Map loads quota) is unchanged.
- **Next:** step 2 = pick 5 different countries per game and skip a player's recent locations; step 3 = a `map` tag.
- **Status:** Accepted (2026-10-21).

## D-021 — Email verification with Gmail + Nodemailer
- **Decision:** email + password accounts must verify their email before they can sign in
  (`requireEmailVerification: true` in `src/server/auth.ts`). Better Auth creates the signed link; we send it with
  **Nodemailer 10.0.16** through the game's Gmail account using an **App Password** (`src/server/email.ts`).
  Links last 1 hour, `autoSignInAfterVerification` signs the player in, and they land on `/email-verified`
  (which also explains expired/invalid links). `sendOnSignIn: true` acts as "resend": a correct password on an
  unverified account emails a fresh link. Google accounts are already verified by Google and are unaffected.
  Without `GMAIL_USER`/`GMAIL_APP_PASSWORD`, emails are printed to the terminal (local development still works).
- **Reasons:** free; no domain needed; Gmail's ~500 emails/day limit is far above our needs. Resending only after a
  correct password means nobody can flood a stranger's inbox. Sign-up returns the same response for new and existing
  emails, so it doesn't reveal who has an account.
- **Alternatives:** Resend / SendGrid / Postmark (better deliverability, but sending to real users needs a verified
  paid domain); our own SMTP server (too complex).
- **Trade-offs:** Gmail-sent mail can land in spam and isn't meant for large volumes; switch to a transactional email
  service with our own domain before a public launch. Users created before this change have `emailVerified: false`
  and get a link the next time they sign in.
- **Status:** Accepted (2026-10-21).

## D-020 — Round picking: different countries, no recent repeats, anonymous guest cookie
- **Context:** step 2 of the location engine (D-019). WorldGuessr's `repeatGuard` remembers each player's last
  5,000 spots (in localStorage for the web). We keep that memory on the server instead.
- **Decision:** `createGame` samples 40 random candidates excluding the locations of the player's last 100 games,
  then `pickRounds` (pure, tested) keeps the first one from each new country → 5 different countries when possible.
  If too few candidates remain (a player who has seen almost everything), it samples again without the exclusion.
  Signed-in players are matched by `userId`; guests get an anonymous random ID in an httpOnly cookie `woe_guest`
  (1 year, `sameSite: lax`), stored on their games as `guestId` (partial index). It is never sent in game data.
- **Why server-side:** answers never reach the browser before guessing (CLAUDE.md §7), so the browser can't know
  which spots it has seen; the database already has every round's `locationId`.
- **Trade-offs:** clearing cookies or switching browsers resets a guest's history (harmless — only repeats).
  Guest games are still open to anyone with the game link (unchanged access rule).
- **Status:** Accepted (2026-10-21).

## D-021 — Guess map background: OpenFreeMap vector map via MapLibre (Google-like style)
- **Context:** the owner wants the bright "Google Maps" look other geography games use (blue sea, green land,
  English names). WorldGuessr gets it from Google's internal tile server `mt{s}.google.com/vt` (not a public API —
  not copied). Google's official map would share the "Map loads per day" quota with Street View (~80 games/day).
  CARTO Voyager (free key) was tried first but is pastel and labels some places in local scripts.
- **Decision (owner approved the 2 packages):** `maplibre-gl` 6.15.0 (BSD-3) draws OpenFreeMap's free vector map
  (no key, no request limits, attribution added automatically) underneath Leaflet via
  `@maplibre/maplibre-gl-leaflet` 0.1.4 (ISC). Clicks, pins, lines and zoom code are unchanged. `toGameStyle`
  (pure, tested) recolours the "Liberty" style and shows labels in Latin letters only. If OpenFreeMap is
  unreachable, `GameBaseMap` falls back to raster tiles (`src/lib/map/tiles.ts`: CARTO with key, else OSM).
- **Worker file:** MapLibre draws in a background worker that Next.js doesn't serve after bundling ("Worker failed to load" →
  white map). `scripts/copy-maplibre-worker.mjs` (postinstall + prebuild) copies it to `public/maplibre/` (git-ignored,
  lint-ignored) and `setWorkerUrl()` points MapLibre there. Liberty's `natural_earth` picture layer is shown stronger
  (opacity 0.85→0.35) for green/beige land like the reference.
- **Trade-offs:** larger browser download (~200 KB gzipped, only on map screens); WebGL needed (all modern browsers).
  `npm audit` shows 5 high issues in `braces` via `eslint-config-next` (dev-only, pre-existing) — revisit in Phase 10.
- **Status:** Accepted (2026-10-22).

## D-022 — Maps: World + one per continent, chosen when a game starts
- **Decision:** a "map" is a named slice of the location pool. The catalogue lives in code
  (`src/lib/maps/catalog.ts`): World (default, every location) + Europe, Asia, Africa, North America,
  South America, Oceania. Each location stores `continent` (from Natural Earth's `CONTINENT`, same borders file
  as D-019; open-ocean island nations get `null` = World only). Games store `mapId`. `POST /api/games` takes an
  optional body `{ "map": "<id>" }` validated with Zod (unknown map, broken JSON or extra fields → 400).
  Existing locations were filled once with `npm run backfill:continents`; the generator now saves `continent`.
- **Reasons:** maps change rarely and both the server and the screens need the list, so a typed constant is simpler
  than a database collection. Continents need no new data source.
- **Alternatives:** a `maps` collection with hand-picked location lists (needed later for custom/community maps);
  country maps (many have too few locations today).
- **UI (2026-10-22):** `/maps` (navbar "Map") shows a wide World card + one card per continent with real flags
  (**flag-icons 7.5.0**, MIT, local SVGs — no outside requests; emoji flags don't render on Windows). Locations also
  store `countryCode` for the flags. In a game, a map button in the top bar switches map by changing `/play?map=…`;
  `PlayGame` is keyed by the map, so a new map = a fresh game. Create Party's picker stays for Phase 9.
- **Country maps (2026-10-22):** any country with ≥ 20 locations (`MIN_COUNTRY_MAP_LOCATIONS`) gets a map, built from the
  database (`listCountryMaps` / `resolveMap` in `src/server/services/mapService.ts`), so more unlock as the pool grows
  (41 today). Id = lowercase country code (`/play?map=fr`); Zod checks the shape, `resolveMap` checks the database
  ("zz" or a country below 20 → 400). `Game.mapId` is now a free string (max 20) instead of a fixed list.
- **Status:** Accepted (2026-10-22).

## D-022 — Guess/result/summary map: official Google map (Maps JavaScript API), one per visit (supersedes D-021 for display)
- **Context:** the owner wants exactly WorldGuessr's map. WorldGuessr loads Google's map and Street View from Google's
  internal servers (`mt{s}.google.com/vt`, `streetviewpixels-pa.googleapis.com`) — free and unlimited only because
  it bypasses Google's official, counted services; against the Google Maps Platform terms and CLAUDE.md §7.
  Declined. The official Map Tiles API would allow only ~7 games/day free (100,000 tiles/month).
- **Decision (owner: "official Google map, keep the 160 cap"):** `GoogleGameMap` (Maps JavaScript API, roadmap,
  advanced markers with our SVG pins from `src/lib/map/pinSvg.ts`, dashed polylines) is created ONCE per visit and
  only moved/resized by PlayGame between guess (bottom-right, grows on hover via JS with a 300 ms shrink delay),
  result (full screen) and summary (beside the panel). Street View is also kept mounted across "Play again".
  So one visit = 2 loads (1 map + 1 panorama) for any number of games → ~80 visits/day with the 160/day cap,
  inside both free allowances (Dynamic Maps 10,000/month, Dynamic Street View 5,000/month). Shared loader:
  `src/lib/google/mapsLoader.ts`.
- **Before launch:** create a free Map ID in Google Cloud and set `NEXT_PUBLIC_GOOGLE_MAP_ID` (dev uses
  `DEMO_MAP_ID`). The Leaflet/MapLibre map files (GuessMap, SummaryMap, GameBaseMap…) and the `leaflet`,
  `react-leaflet`, `maplibre-gl`, `@maplibre/maplibre-gl-leaflet` packages are now unused — remove them once
  no other work depends on them (another session was editing GameBaseMap at the time).
- **Status:** Accepted (2026-10-22).

## D-023 — Hosting: Vercel Hobby (free), deployed early at the owner's request
- **Context:** the owner wants the game online now (Phase 10 deployment pulled forward, 2026-10-22). Cloudflare
  Workers (via `@opennextjs/cloudflare`) was considered and briefly chosen, then compared.
- **Decision:** **Vercel Hobby.** Vercel builds Next.js itself, so Mongoose, Better Auth (scrypt hashing) and
  Nodemailer run unchanged on full Node.js. Cloudflare's free plan has a 10 ms CPU limit per request, a 3 MiB
  compressed Worker limit, and Mongoose/Nodemailer were unverified there (checked 2026-10-22) — too much platform
  debugging for a first deployment. Free address: `<project>.vercel.app`; a custom domain is optional and paid.
- **Trade-offs:** Hobby is for non-commercial use only (fine for a learning project). Vercel functions do not keep
  WebSocket connections open, so Phase 9 multiplayer needs a second host or a move (e.g. Cloudflare Durable Objects)
  — decided in Phase 9.
- **Status:** Accepted (2026-10-22).

## D-023 — One persistent top bar in the root layout, sliding highlight, page crossfade
- **Context:** each page drew its own top bar, so every navigation rebuilt it and the page "jumped".
- **Decision:** `NavBar` (client component) is rendered ONCE in `src/app/layout.tsx`, together with the ocean
  background on `<body>`; layouts survive navigation in the App Router, so the bar and background never re-render
  between pages. The signed-in area (`HomeUserArea`, server) is passed in as a prop. The bar hides itself on `/play`
  (the game has its own bar) and shows only the logo on account pages. One blue highlight slides to the active tab
  (`usePathname` + measured position; moves at once on click). Pages fade out/in with React 19.3's `<ViewTransition>` keyed
  by path (`PageTransition`: exit 150 ms, enter 260 ms + 6px rise, no size morph; `scrollbar-gutter: stable` so pages with
  and without a scrollbar line up (
  disabled for reduced motion); the bar has its own transition name and is shown live, not faded.
  `PageShell` no longer takes `current`/`minimal` and no longer renders the bar.
- **Status:** Accepted (2026-10-22).

## D-026 — First game for new players + Famous places = UNESCO World Heritage Sites
- **Decision:** signing in lands on the home screen (no auto-started game); sign out lives on `/profile`.
  Locations can carry **tags** (`Location.tags`), and maps can draw from one tag (`GameMap.tag`):
  - **first-game** (hidden map, `/play?map=first-game`, `FIRST_GAME_URL`): 18 hand-picked landmarks
    (`scripts/data/first-game-places.ts`, `npm run seed:first-game`). New email users get a "Play your first game"
    button on `/email-verified`; new Google users go there directly (Better Auth `newUserCallbackURL`).
  - **unesco** (**Famous places**, listed on /maps and in the in-game picker): one location per UNESCO World
    Heritage Site with Google Street View. Site list from **Wikidata** (CC0, property P757 = World Heritage id;
    `npm run fetch:unesco` → `scripts/data/unesco-sites.json`, 1,286 sites / 5,922 points incl. serial-site
    components), then `npm run seed:unesco` searches each site for Google's own panorama and stores `unescoId` +
    `landmark` (re-runnable; skips saved sites).
- **Street View search:** at famous spots the nearest panorama is usually a visitor photo sphere (rejected, D-019),
  so `scripts/officialPanorama.ts` probes rings of points (30 m radius each) until it hits Google imagery.
  `source=google` worked in a test but is **undocumented** (docs list only `default`/`outdoor`), so we don't use it.
- **No repeats:** tag maps use the same engine as every map — a player's last 100 games' locations are excluded,
  5 different countries when possible (D-020 round picking).
- **Why Wikidata, not UNESCO's own list:** CC0 public-domain data we may store; UNESCO's site content has its own terms.
- **Reference:** WorldGuessr gives new players an onboarding game on famous spots — behaviour studied only; no code or
  data copied (PolyForm Noncommercial).
- **Status:** Accepted (2026-10-22).

## D-024 — Party mode (Phase 9 multiplayer): our own WebSocket server with `ws`
- **Context:** Create Party / Join Party needs every player's screen to update instantly. Next.js route handlers
  answer single requests and (on Vercel) can't hold connections open. WorldGuessr (reference only, nothing copied)
  runs a separate real-time server with 6-digit party codes; CLAUDE.md §5 planned "a separate Node service only
  when genuinely required (real-time multiplayer, Phase 9)". The owner approved Phase 9 and asked for a free solution.
- **Decision:** a small Node WebSocket server, `src/party/server.ts` (`npm run party`, port 3001), using `ws` 8.22
  (MIT, the most widely used Node WebSocket library; Node has no built-in WebSocket *server*). The rules of a party
  live in a pure, tested class `src/lib/party/room.ts`; messages are defined and Zod-checked in
  `src/lib/party/protocol.ts` (shared by both sides). Locations come from the same engine as single player
  (`pickGameLocations`), scores from the same pure functions — computed on the server only.
- **Security:** only our website's Origin may connect; every message is schema-checked; max 4 KB messages and 40
  messages / 10 s per connection; answers and other players' guesses are hidden until a round ends (your own guess
  comes back without distance/score); signed-in players are recognised by asking `/api/me` with their cookie; one
  account = one seat; player names never go into HTML (pin initials are filtered to letters/digits).
- **Reliability:** each tab gets a secret rejoin token (sessionStorage) → refresh = same seat; dropped players keep
  their seat 60 s, a dropped host keeps the role 15 s, empty parties close after 5 min; heartbeat pings every 30 s.
- **Trade-offs:** parties live in memory (a server restart ends running parties — fine for now; Redis only if we
  ever run several servers). Each party player uses their own Google loads. Hosting the party server for free is
  decided in Phase 10 (free tiers may sleep when idle → slow first connection).
- **Lobby settings (2026-10-22):** the host picks the map (custom dropdown `src/components/ui/Select.tsx`, ARIA listbox),
  rounds 3/5/7/10 and time 30s/1m/90s/2m/no limit (`src/components/ui/SegmentedControl.tsx`, ARIA radio group); the
  server only accepts those values (Zod `z.literal([...])`); `pickGameLocations` takes the round count.
- **Pacing & HUD (2026-10-22, like WorldGuessr — ideas only):** results show 3 s on a full-screen map with one
  small card ("It was X", your distance + points, the round's best), then the next round starts by itself; when only
  one connected player is still guessing, their time drops to 20 s (also in "no limit" rounds), with a 4 s notice.
  One server timer per party (`schedule`) handles both. HUD (`PartyHud.tsx`): 2 players = two score bars (You left,
  opponent right) with the clock in the middle; 3+ players = only leave + player count (left) and round + clock
  (right) — scores stay hidden until the final standings, so it looks the same with 3 or 100 players. The Google
  map is restricted to one world (no repeats / grey bands).
- **Online (2026-10-22):** website on Vercel, party server on Render free (`render.yaml`; Vercel Hobby closes
  connections after 300 s, and in-memory parties need one instance). Signed-in players prove their account with a
  5-minute HMAC-signed ticket from `/api/party/ticket` (`src/lib/party/ticket.ts`, shared `PARTY_SECRET`), because
  cookies aren't sent across sites. The server answers `GET /health` and uses Render's `PORT`.
- **Note:** decision numbers D-021…D-023 were each used twice/three times by two sessions working in parallel —
  renumber when the docs are next tidied.
- **Status:** Accepted (2026-10-22).

## D-025 — First-visit intro video on the home page
- **Context:** the owner wanted a premium logo intro that plays only the first time a player opens the game.
- **Decision:** a pre-rendered MP4 shown full-screen with `object-fit: cover` (fills the window like part of the app, no
  black bars, no baked-in letterbox): `public/intro.mp4` (1920x1080) and `public/intro-portrait.mp4` (1080x1920, chosen
  with `(orientation: portrait)`), 4.6 s, 30 fps, H.264, no audio. The concept (2026-10-22, redesigned for 5 s at the owner's request): a map pin drops,
  its shockwave reveals a dot-matrix world map, the globe grows from the impact, glides into the logo while the letters
  pop out from it, and the pin flies into the "O". It starts and ends on the app's ocean background (OCEAN_BACKGROUND). The logo sits in a "safe area" that stays
  visible after cropping (landscape: down to 4:3 screens; portrait: down to 9:20 phones). While it plays, `<html>` drops
  its scrollbar and `scrollbar-gutter`, so nothing peeks out at the right edge. It is shown
  by `src/components/home/IntroVideo.tsx` on `/` only. "Seen" is remembered in `localStorage`
  (`whereonearth:intro-seen`), set once the video actually starts playing (or on Skip). An inline script in the root
  layout's `<head>` (`src/lib/intro.ts`) sets `<html data-intro="play">` before the first paint, following the
  Next.js guide "Preventing flash before hydration"; the Tailwind variant `intro:` (globals.css) reveals the black
  intro screen from that attribute. So returning players never see a flash, and the pages stay statically prerendered.
- **Why not a cookie read on the server:** reading cookies in the root layout would make every page dynamic.
  **Why not useEffect alone:** the home page would show for a moment before the intro covers it.
- **Behaviour:** Skip button (focused, bottom-right) and Esc skip; it fades out (400 ms) into the home page — 5 s in total; it is
  never shown to players with "reduced motion" turned on; if the video fails or hasn't started after 6 s it closes.
  Per browser/device, not per account (a guest has no account on their first visit).
- **Update (owner, 2026-11-29): once per tab session, not once ever.** "Seen" now lives in `sessionStorage` (same key):
  opening the game in a new tab (or reopening the browser) plays the intro again; reloading or moving around in the
  same tab doesn't. Still home page only (never before /play, a duel or an invite link) and never with reduced motion.
- **Source files:** the video was made with a scratch HTML/canvas animation rendered by headless Chrome + ffmpeg
  (not part of the app).

## D-027 — Unique usernames (Better Auth username plugin) + sign-in from the party page
- **Decision:** Better Auth's official `username` plugin (part of better-auth, no new package). Rules in
  `src/lib/username.ts`: 3–20 characters, letters/numbers/`_`/`.`. The plugin stores `username` lowercased (so
  "Kiki" = "kiki" for uniqueness) and `displayUsername` as typed; a taken name → `USERNAME_IS_ALREADY_TAKEN` →
  "That username is already taken". The chosen username is also saved as `name`, so the top bar, profile,
  leaderboard and party tickets show it with no other changes. A unique MongoDB index on `user.username`
  (partial: only where it's set) guards against two simultaneous sign-ups taking the same name.
- **Flows:** email sign-up asks for the username; a new Google player goes to `/choose-username?next=…` (Better
  Auth `newUserCallbackURL`) and then to their first game; older accounts without a username see a
  "Pick a username" link in the top bar. Guests on `/party` get "Sign in / create an account" links;
  `/sign-in?next=/party` returns them there. `next` is checked by `src/lib/safeNextPath.ts` (own-site paths only —
  prevents an "open redirect" to another website).
- **Status:** Accepted (2026-10-23).

## D-028 — Party rounds: the last unlocked pin counts when time runs out (like WorldGuessr)
- **Decision:** every map click in a party round also sends `{ type: "pin" }` to the party server, which keeps
  each player's latest unlocked pin (`Round.pins` in `src/lib/party/room.ts`). Pressing **Guess** locks the guess
  (it can't move). When the round ends, every player without a locked guess but with a pin gets that last pin
  scored as their guess — distance and score computed on the server from the true location, as always.
  Pins after a lock, or after the round ended, are ignored; nobody else sees a pin until the results.
- **Why server-side:** sending the guess from the browser "at the last second" would lose it on a slow connection
  and lets the client control timing; the server already owns the round timer.
- **Status:** Accepted (2026-10-23). 4 new tests in `src/lib/party/room.test.ts`.

## D-029 — Player-chosen guess-map size + flat badge pins

- **Map size (like WorldGuessr — ideas only):** on wide screens the guess map has a small toolbar: bigger, smaller,
  and pin (keep it open without hovering). Four open sizes, capped to the window; the choice is remembered in this
  browser (`localStorage`, a per-player preference — nothing to store on the server). `useGuessMapSize` +
  `GuessMapControls` are shared by single player and party.
- **Why bottom-right:** the map grows up and to the left, so its bottom-right corner never moves. Buttons there stay
  under the mouse; in a corner that moves, a quick second click landed on the map and dropped a pin.
- **Pins:** flat solid-colour teardrop with a white badge in the head; the label (dot, flag, number, initial) is in the
  pin's colour. Replaces the glossy gradient pin, whose white initials were hard to read on bright colours.
- **Status:** Accepted (2026-10-23). Tests: `src/lib/map/pinSvg.test.ts`.

## D-029 — Party Street View rules: Moving / No move / NMPZ, and road names
- **Decision:** two new party settings (host-only, in the lobby, checked by Zod on the server):
  `movement` = `moving` (default) | `no-move` | `nmpz`, and `roadNames` (default hidden).
  `StreetViewPanorama` turns Google's documented options on/off: `clickToGo`, `linksControl` (no move);
  plus `zoomControl`, `scrollwheel`, `disableDoubleClickZoom`, `panControl` (NMPZ); `showRoadLabels` for road names.
  Google has no option for keyboard movement or for drag-to-turn, so we block walking keys (no move) / all keys
  (NMPZ) in the capture phase, and in NMPZ a see-through layer catches drags. It stops 28 px above the bottom so
  Google's logo, Terms and "Report a problem" stay usable. The panorama box uses `isolate` so Google's own
  z-indexes can't rise above that layer.
- **Limits:** these rules are enforced in the browser only (a player could edit the page). Scoring stays
  server-side, so this only affects fairness between friends — same as WorldGuessr.
- **Verified (2026-10-23):** in Chrome, NMPZ round: drag, ←/↑ keys and scroll left the view unchanged; no road
  arrows or zoom controls. 122 tests pass (new: settings shape, host-only rules, Zod rejects unknown modes).
- **Status:** Accepted (2026-10-23).

## D-030 — Guess map like other geography games: big hover map, map styles, classic pin + planted flag
- **Context:** the owner asked for the guess map, its hover growth and the guess markers to feel like OpenGuessr's
  (openguessr.com, played once on 2026-11-28 as a reference). **Ideas only** — WhereOnEarth keeps its own colours and
  glass panels, not OpenGuessr's red look, same rule as D-029.
- **Bigger hover map:** the four open sizes now follow the window (`vw`/`vh` with a `max()` floor) instead of fixed
  rem sizes. The default opens to ~55 % × 58 % of the screen (measured 837 × 426 px at 1536 × 735), so the whole
  world is readable at once. Closed size, bigger/smaller/pin toolbar and the 300 ms shrink delay are unchanged.
- **Map styles:** a layers button in the map's top-right corner: Map / Terrain / Satellite = Google map type ids
  `roadmap` / `terrain` / `hybrid` (hybrid = photos + place names, which helps a guess). Shared through a tiny store
  (`src/lib/map/mapStyle.ts`, `useSyncExternalStore` + `localStorage` key `woe-map-style`), so the switcher and the
  ONE Google map talk without props — party games get it with no change to `PartyGame.tsx`. `setMapTypeId` changes
  the picture of the same map, so no extra map load is billed. Top-right because phones use the top-left for the
  expand button.
- **Markers:** guess = classic teardrop with a white hole (numbered/initial pins keep the bigger badge); real location =
  a green flag planted on the spot, drawn on the same 34×50 grid with the pole's foot at the pin tip, so every map
  anchors it like a pin. The pole has a thin white edge (visible on satellite). The guess → answer line is now thin and
  solid (dark 2 px over a white 4 px edge) instead of dashed. A placed pin and the result flag "drop" in (320 ms,
  skipped with reduced motion).
- **Info strip + Guess button (single player):** "Singleplayer · <map>" strip BELOW the map (never over it, so Google's
  logo and credits stay visible; hidden on phones), and the Guess button is grey glass until a pin is placed, then
  the blue main button. Party mode was left as it was because another session was editing the party files.
- **Not verified yet:** the live Google map (no `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` in this checkout's `.env.local`),
  including whether Terrain draws with the vector `DEMO_MAP_ID` (Google's docs don't say).
- **Update (owner, 2026-11-29):** the "Singleplayer · World" strip under the map is removed (not needed). Round result
  cards on the map use `RESULT_CARD` (nearly solid dark, `gameStyles.ts`): see-through glass washed out over the
  bright map.
- **Status:** Accepted (2026-11-28). Tests: `src/lib/map/pinSvg.test.ts`, `src/lib/map/mapStyle.test.ts`.

## D-031 — Party screens in frosted glass (glassmorphism)
- **Context:** the owner asked for the create/join party UI to use glassmorphism "like OpenGuessr". **Ideas only**, same
  rule as D-029/D-030: the general frosted-glass style, built from our own world-map art, blue buttons and amber accents.
- **Decision:** one small style kit, `src/components/ui/glass.ts` — `GLASS_CARD` (main panel), `GLASS_SECTION` (groups
  inside it), `GLASS_FIELD` (inputs/tracks, darker so white text stays readable), plus glass buttons and chips. The
  lobby's `SegmentedControl` and `Select` (used only there) use it. `src/app/party/PartyBackdrop.tsx` puts the cartoon
  world map (darkened) and two soft glows behind the party screens, because glass needs colour behind it to blur.
- **Exception:** the open map dropdown is almost solid (97 %): a menu over other buttons must be readable, and a blur
  inside another blurred panel doesn't work in browsers.
- **Phones:** the entry/lobby/rejoin screens now sit in a `<main>`, which is what scrolls inside the rotated landscape
  canvas on portrait phones (`.mobile-app-stage` in `globals.css`); before, a tall lobby would have been cut off there.
- **Not changed:** the in-game screens (`PartyGame`, `PartyHud`, single player) keep their current panels.

## D-032 — Play again from the final standings + redesigned final panel
- **Context:** the owner wanted to replay with the same team after a party game, and still be able to edit the options.
  Before, the only button was "Play again (back to lobby)", and the final panel looked unfinished.
- **Play again:** `PartyRoom.checkCanStart` allows `start` from the lobby OR the final standings (never mid-game); the
  server checks it before picking places. "Play again" keeps the players and settings and goes straight to round 1. The
  game screen stays mounted, so Street View and the map are reused (no extra Google loads). "Edit settings" =
  the existing `backToLobby`.
- **No repeated places:** each party remembers the location ids it played (`playedLocationIds`, newest 100) and passes
  them to `pickGameLocations` as `excludeIds`; small maps still fall back to repeats.
- **Final panel (`PartyFinal.tsx`):** winner spotlight ("You win!" / "X wins!" / "It's a tie!" / solo "Game complete!"),
  shared places for equal scores (1, 1, 3 — `src/lib/party/standings.ts`, tested), gold/silver/bronze badges, colour
  avatars, score bars, "Next game" settings chips with Edit settings, one primary action, and a quiet Leave that asks
  twice for a host (it ends the party). Wide screens and landscape phones: frosted card floating over a full-screen
  map, which keeps pins clear via `fitPadding` and moves its zoom buttons to the left; portrait: sheet under the map.

## D-033 — Final standings as a scorecard (replaces D-032's panel look)
- **Context:** the owner said D-032's final panel looked AI-generated (glowing trophy tile, uppercase labels above headings,
  frosted glass, glows, icon pills, gradient medals). Redesigned with the impeccable design skill.
- **Decision:** the same "printed scorecard" language as the single-player results (`GameSummary.tsx`): solid navy
  `#061a3d`, type, thin rules, one accent (sky). Plain headline with real facts ("Host wins — By 2,647 points over
  3 rounds", "It's a tie — Ana and Ben tied on 500 points"); "Next game: World · 3 rounds · …" with a Change link (host);
  Play again + Leave as the single-player buttons (`QUIET_BUTTON` moved to `gameStyles.ts` and shared); standings as
  ruled rows with each player's own map pin (`PIN_BODY_PATH` from `pinSvg.ts`) so the list is the map's legend, rounds
  won and average distance (`playerRecords` in `src/lib/party/standings.ts`, tested), and a 1 px rule towards the best score.
- **Kept:** Play again, Change (lobby), the host's two-click Leave, ties, the layouts and map padding from D-032.

## D-034 — Online duels: 1 vs 1 and 2 vs 2 (ranked, unranked, private by code)
- **Context:** the owner asked for WorldGuessr-style online 1 vs 1 and 2 vs 2 (2026-11-28). **Mechanics only**, in
  WhereOnEarth's own look. The owner chose "public queue + invite a friend with a code" (Claude's pick), because a new
  game's queue is often empty — 2 vs 2 needs four people searching at the same moment.
- **Rules** (`src/lib/duel/rules.ts`, tested): 5,000 health per side; 60 s rounds; once anyone guesses, everyone else
  has 15 s; the side with the lower round score loses the points gap × multiplier (×1 for rounds 1–3, then +0.5 per
  round: ×1.5, ×2 …); a tie hurts nobody; first side at 0 loses; safety stop after 15 rounds (more health wins, equal =
  draw). 2 vs 2: one health bar per team, each team's BEST guess counts. An unlocked pin counts when time runs out.
  Leaving (or 30 s disconnected) = your team plays on; a team with nobody left forfeits.
- **Accounts required (owner, 2026-11-29):** EVERY duel — ranked, unranked and private by code — needs a signed-in
  player (party mode stays open to guests). The server is the guard: `requireAccount()` in `duelServer.ts` checks the
  signed party ticket (`src/lib/party/ticket.ts`) for queue / create / join and answers guests or forged passes with
  "Sign in to play duels."; players always appear under their account name (the messages carry no name).
- **Ranked:** Elo, K = 32, start 1000, separate
  rating per mode (`DuelRating` model: userId + mode unique, rating, wins/losses/draws). 2 vs 2 uses each team's
  average rating and teammates move together. Leaving a ranked duel counts as a loss.
- **Matchmaking** (`src/lib/duel/matchmaker.ts`, tested): unranked = first come, first served; ranked = the
  longest-waiting player gets the closest rating within 150 points, widening 10 points per second, anyone after 60 s.
  2 vs 2 teams are balanced (strongest + weakest vs the middle two). One search per account.
- **Private duels:** 6-digit code (always unranked), creator presses Start, 2 vs 2 players switch team in the lobby.
- **Where it runs:** inside the party server program on the same port, WebSocket path `/duel`
  (`src/party/duelServer.ts`). `src/party/server.ts` now routes upgrades by path (`noServer` + an `upgrade` handler that
  also checks the website origin); "/" still goes to parties. No new service or hosting needed. The room logic is plain
  code (`src/lib/duel/duelRoom.ts`, tested), like party mode's `room.ts`. Duels are not saved as games (only ratings).
- **Website:** the home page's Ranked / Unranked cards ("1 vs 1", "2 vs 2") ARE the menu (owner: no second options
  box). They open `/duel?mode=1v1|2v2&ranked=1`, which starts searching as soon as it connects; `/duel?code=123456`
  (an invite link) joins straight away; `/duel` with neither goes home. Signed out → one "Sign in to duel" card
  (Sign in returns to the same link, or Create account / Home). Then: searching (Cancel → home; "Invite a friend with a
  code" creates a private duel of the same size), private waiting room, intro "you vs them", the round (same growing
  guess map, map styles and pins as single player), round card (both sides' best score + damage), final
  (Victory/Defeat/Draw + rating change; Find another duel / Home). Leaving or forfeiting goes home.
  `GoogleGameMap` remembers Google's `gm_authFailure` (key refused) for the whole visit and stops drawing on the broken
  map instead of crashing the page.
- **Same trade-off as single player and party:** the round's location is sent to the browser (Street View needs it);
  scores are always computed on the server.
- **Tests:** 30 unit tests (`rules`, `duelRoom`, `matchmaker`) + a scripted WebSocket run (queue → match → rounds →
  damage → end; ranked ratings; 2 vs 2 best guess and forfeit; private code, rejoin, forfeit; guests and forged passes
  refused for ranked, unranked, create and join; party still on "/"; foreign origins refused) — 28 checks.
- **Update (owner, 2026-11-29):** no countdown clock between rounds or before round 1 (it was mistaken for the
  round clock) — the round card / intro show "Next round starting…" with a slim bar that empties, no seconds; the
  clock and "×N damage" only show while a round is played. Back button: a centred popup (`ConfirmDialog`, shared with
  single player and party) only while a round is being played; on a round's results or the final screen it leaves
  at once. A player who presses Leave loses at once (1 vs 1: the opponent wins); a dropped connection keeps the seat
  only 10 s (was 30 s) for a refresh, then the same. Scripted run: 30 checks (drop → win after 10.0 s; Leave → 2 ms).
- **Status:** Accepted (2026-11-28).

## D-035 — Rotated phones: rotate on every upright phone, and own the map gestures while rotated

- **Problem:** on phones the app is turned 90° by CSS (`.mobile-app-stage`), but (1) it rotated only sometimes, and
  (2) dragging Street View moved it the wrong way.
- **Cause 1:** the rotation rule also required `max-aspect-ratio: 9/16`. A phone's viewport height changes when the
  browser's toolbars show or hide, so the same iPhone was rotated with Safari's bars hidden (390×763) and not rotated
  with them shown (390×664); iPhone SE and 16:9 Androids never rotated. A swipe on the unrotated page could hide the
  bars and flip the layout mid-gesture.
- **Fix 1:** rotate whenever `(max-width: 600px) and (pointer: coarse) and (orientation: portrait)`. The TypeScript
  copy lives in one place, `src/lib/forcedLandscape.ts` (`FORCED_LANDSCAPE_QUERY`); globals.css must match it.
  On the smallest phones (rotated canvas under 600px wide) the menu shows icons only (labels kept for screen readers).
- **Cause 2:** Google's Street View listens for touch events and window/document pointer events, not only pointer
  events on its own element. Our adapter only stopped `pointermove`, so Google kept dragging in raw (unrotated) axes:
  a swipe to the player's right tilted the view instead of turning it. The adapter also lost the finger after its
  first move (capturing it made Google's element report "lost capture", which ended the gesture).
- **Fix 2:** while rotated, Street View gets no raw touch/pointer/mouse events from the scene. We turn and tilt it at
  Google's own measured rate (≈188° per panorama width at zoom 0, same on both axes, halving per zoom level; scene
  follows the finger), pinch-zoom it, and pass taps on as a click with the position turned back into the panorama's
  axes. Google's buttons and road arrows still get their events directly. The guess map gained two-finger pinch zoom
  that keeps the pinched place under the fingers. Pure math in `src/lib/map/rotatedMapInteraction.ts` (tested).
- **Verified:** in Chrome with phone emulation (touch, 6 phone sizes): every size rotates; rotated Street View swipes
  give −22.41° / +22.41° vs Google's native −22.44° / +22.44°; guess map pans with the finger, pinch = exact zoom
  steps, tap pin within 4px; unrotated landscape unchanged. Not verifiable there: walking by tapping the road (it
  doesn't happen in headless Chrome even unrotated) — check on a real phone.
- **Status:** Accepted (2026-11-29).

## D-036 — Other players only ever see the unique username (security review fix; amends D-027)

- **Problem (security review, 2026-11-29):** everything other people see (public leaderboard, party and duel
  names via the signed party ticket, the party join screen) used the account's `name`. D-027 assumed `name` always
  equals the username, but only browser code kept it that way:
  1. **Real names leaked:** Better Auth fills `name` from Google's profile (the person's real full name). A Google
     player who leaves `/choose-username` keeps it, and it was shown on the leaderboard and to random duel opponents.
  2. **Impersonation:** any signed-in player can set `name` (and `displayUsername`) to anything through Better Auth's
     `POST /api/auth/update-user`, e.g. another player's username, and then appear as them.
- **Decision:** one rule, `publicUsername()` in `src/lib/username.ts` (tested): the public name is the unique,
  validated `username`; its typed capitals (`displayUsername`) are used only if they spell the same username; no
  username → no public name. Used by `src/server/session.ts`, the party ticket route (blank without a username:
  parties then use the typed name, duels show "Player"), the leaderboard (accounts without a username show
  "Unknown player"), and the party join screen. `name` is now only shown to the player themself (top bar, profile,
  `/api/me`, emails).
- **Checked clean in the same review:** no secrets in client code, bundles, `public/` or git history; API routes
  return only whitelisted fields (no emails/ids of other players, answers only after guessing); party/duel messages
  carry no user ids, tokens or IPs, and other players' guesses only after the round; ticket = HMAC-SHA256,
  constant-time compare, 5-minute expiry; all inputs validated with zod; the only `innerHTML` takes sanitised input.
- **Status:** Accepted (2026-11-29).

## D-037 — Player pictures: three mascots or an upload; pictures in the map pins; bigger pins, short flag, dashed line
- **Context:** owner requests (2026-11-29): an avatar picker like other geography games (reference only — our own art),
  pictures on the map pins with per-player colours, a profile that doesn't scroll, "Edit profile", bigger pins, a
  shorter flag and a dashed guess → answer line like the owner's reference image.
- **Mascots** (`src/lib/avatars/mascots.ts`): three ORIGINAL characters drawn as SVG text — Globo (globe), Pinny (map pin),
  Compy (compass). No ids inside, so many copies can share a page. `AvatarRef` = a mascot id or an uploaded image URL.
- **Uploads:** the browser centre-crops and shrinks the picture to 128 × 128 and encodes WebP (JPEG fallback) under
  40 KB (`src/components/avatar/resizeImage.ts`). The SERVER re-checks: data URL of PNG/JPEG/WebP only, ≤ 40 KB, and the
  first bytes must really be that type (`src/lib/avatars/avatarImage.ts`, tested). SVG uploads are refused (scripts).
  Stored in our own `PlayerAvatar` collection (userId unique; mascot or image bytes), NOT Better Auth's `image` field,
  which any player can set to anything through update-user. `PUT /api/me/avatar` (signed in, Zod), `GET /api/me/avatar`,
  `GET /api/avatars/<userId>?v=<updatedAt>` serves the bytes with `nosniff`, `Content-Security-Policy: default-src 'none'`
  and a long cache (the `?v=` changes with the picture).
- **When it's chosen:** every sign-in (email form, Google returning, Google new → after choosing a username) passes
  `/choose-avatar?next=…`, which only shows the picker when the player has no picture yet (Skip keeps the letter).
  `/profile` has "Edit profile" (centred popup: username + picture). The top bar and profile show the picture.
- **On the map:** pins are drawn on a 40×54 grid at full size (was 34×50 at 80 %). A player's pin shows their picture in a
  white ring in the head; the pin COLOUR tells players apart (two players with the same mascot still differ). Without a
  picture: a white hole (single player), the initial (party guests), the round number (summary). Party and duel servers
  look the picture up when a signed-in player joins and send it in the player list. The real location is a SHORT flag
  (pole 27 units, bigger cloth). The guess → answer line is bold purple dashes (`#5b21b6`).
- **Also:** result maps zoom to the pins two frames after the map box reaches its final size, and again on resize
  (before, the pins could end up off screen when the small guess map became the full-screen result map).
  `/profile` fits the screen from tablet size up; "Recent games" scrolls inside its own box with a sticky header.
- **Tests:** `src/lib/avatars/avatarImage.test.ts`, `src/lib/map/pinSvg.test.ts` (198 tests in total).
- **Update (owner, 2026-11-29):** the real-location flag is RED (`ANSWER_COLOR` in `pinSvg.ts`) and red is reserved for it:
  party colours drop red and orange-red (teal and indigo added); duel opponents are amber (+ pink for a second
  opponent) on the map AND in the duel screens. A test fails if any player colour's hue is within 20° of red.
  Pins shown at 85 % (34×46 px): between the first pins (27×40) and full size.
- **Update (owner, 2026-11-29): small screens.** The round result cards (single player, duels, party) hid the map on
  phones. A `compact:` Tailwind variant (`@media (max-width: 640px), (max-height: 560px)` in `globals.css`, mirrored by
  `COMPACT_SCREEN_QUERY` in `src/lib/compactScreen.ts`) turns them into one slim row (place + distance, points, Next /
  scores + damage + a thin bar), and the result maps keep less room free around the pins there (`resultMapPadding`).
  Checked in a 390 × 700 phone frame: the card is one row at the bottom and both pins and the line are visible.
- **Status:** Accepted (2026-11-29).

## D-038 — A new game always starts fresh; phone fixes for duels, the guess map, the menu; one sign-up screen
- **Context:** owner reports (2026-11-29): after a duel won because the opponent left, Home → a new duel showed the same
  Victory screen again. Plus phone fixes: tap the small map to open it, duel health in the colours of wide screens and
  above the clock, a smaller duel result card, a Menu instead of the wrapped tabs, and username + mascot on one screen.
- **Why the old result came back (two causes, both fixed):**
  1. Cache Components keeps a left page alive (React `<Activity>`) and shows the SAME page, state and all, when you come
     back. `FreshEachVisit` (`src/components/FreshEachVisit.tsx`) keys the page on `useRouter().bfcacheId`: a fresh
     visit (link / `router.push`) starts over, the browser's Back / Forward still restore. Used by `/duel` and `/play`
     (single player had the same flaw: Home → Singleplayer showed the last summary). Party mode keeps its state on
     purpose (a party lives on after a game) and every way out of it really leaves.
  2. The tab's duel seat (`sessionStorage`) outlived the duel, so the next duel page rejoined the finished one (kept
     2 minutes by the server). `useDuelSocket` now forgets the seat as soon as the duel is final, and a seat left over
     from an earlier visit that can't be rejoined starts the new search instead of showing "That duel has ended."
- **Also:** leaving after the end (Home, "Find another duel", closing the tab) no longer marks you as left
  (`DuelRoom.removePlayer`), so the winner's screen doesn't change to "Your opponent left the duel." (tested).
- **Phones:** the duel HUD shows the coloured health bars beside the clock (the `compact:` variant makes them slimmer;
  the plain glass "You / Them" strip under the clock is gone). The final card is slim on small screens, like the round
  cards, and the map keeps less room around the pins. A tap on the small guess map opens it (`.mobile-map-tap` in
  `GuessMapControls`, single player + duels + party); the first tap doesn't drop a pin. On small screens the tabs
  become a Menu button (`NavMenu` in `NavBar.tsx`) with the same pages in a dropdown; the tab-only phone CSS now targets
  `.nav-pills`. The rotated phone layout (D-035) is unchanged.
- **Sign-up:** `/choose-username` asks for the username AND the mascot (or an upload) on one screen, then goes straight
  to the first game. Email players chose their username in the sign-up form, so they keep the separate mascot screen.
- **Status:** Accepted (2026-11-29).

## D-039 — Phones: forms that fit, the "Guessed!" line, smoother pin placing, no upright flip while typing
- **Context:** owner reports (2026-11-29) on phones: sign-in / sign-up cards ran below the screen; "Guessed! Waiting for
  …" grew into a tall box; placing the pin felt laggy; opening "Edit profile" turned the app upright.
- **Forms:** new Tailwind variant `short-wide:` (globals.css) = phones in landscape, held sideways or upright with the
  app turned sideways, plus short wide windows. There the account card (`AuthCard`) puts heading + Google on the
  left and the email form on the right, and `formStyles` fields / buttons are slimmer; the username + mascot screen
  puts the two side by side. (Stacked, the card was about twice the 390 px height of a sideways phone.)
- **"Guessed! Waiting…":** `GUESSED_STATUS` / `GUESSED_TEXT` (gameStyles.ts): the size of the Guess button it
  replaces, one line, cut with "…" (duels and party; the phone CSS sizes both alike).
- **Pin placing:** each tap used to delete the guess marker, build a new one (SVG + picture decoded again), fade it in
  over 320 ms and call `setOptions` twice. Now ONE guess marker per round MOVES to each tap (instant); it drops in
  only when it first appears, and map options are set only when they change. Rotated phones also count a finger
  moving up to 10 px (was 6) as a tap, like the phones themselves (8–10 px), so slightly sliding taps aren't lost.
- **Upright flip while typing:** focusing a text field opens the keyboard; browsers that shrink the page for it made
  `(orientation: portrait)` false, so the forced-landscape rotation (D-035) switched off. `FORCED_LANDSCAPE_QUERY`
  now also matches `(max-width: 500px) and (pointer: coarse)` (a phone's short side is ≤ ~430 px, its long side
  ≥ 568 px, so only an upright phone), which the keyboard can't change; the viewport asks browsers to lay the
  keyboard over the page (`interactiveWidget: "resizes-visual"`); and on touch screens "Edit profile" and the
  username screen no longer jump into the text field (which popped the keyboard at once).
- **Status:** Accepted (2026-11-29).

## D-040 — 2 vs 2: play again with the same teammate
- **Context:** owner request (2026-11-29): after a 2 vs 2, start the next match with the same teammate (new opponents);
  show whether the teammate left or pressed play again; if they left, a new duel with another teammate.
- **Rules (`DuelRoom`, tested):** after a PUBLIC 2 vs 2 (searched, not a private code duel), `votePlayAgain` records
  "Play again together"; each player's view has `playAgain`. Once every member of a team is still here and has
  voted, the room returns the team. Leaving after the end (Home, "Find another duel", closing the tab) shows the
  player as disconnected (not "left": the result doesn't change) and drops their vote.
- **Matchmaking (`matchmaker.ts`, tested):** a queue entry can be a PAIR (`size: 2`, average rating). A pair is
  never split: pair vs pair, or pair vs two players on their own. Earliest searchers still go first.
- **Server (`duelServer.ts`, integration-tested over WebSockets with the database stubbed):** a search has members
  (one, or the pair). New message `playAgain`; when the team's vote completes, both leave the finished duel and
  queue together. `queued` now carries `partner`. If either of the pair cancels, searches alone, or closes the tab,
  the other is told ("… stopped searching, so your search together ended.").
- **Screens:** the end card shows the teammate's status (left / wants to play again / deciding, or "Waiting for …"
  after you pressed it) and "Play again with …" next to "Find another duel" (a new teammate) and Home; the search
  screen says "With your teammate …". The website and the party server must be deployed together (new message).
- **Status:** Accepted (2026-11-29).

## D-041 — A much bigger location pool (≈ 10×), and queries that stay fast at that size
- **Context:** owner request (2026-11-29): the pool had 48,711 locations in 147 countries; "load all the locations
  that we can load". Measured: the whole database used 11.5 MB of the Atlas free tier's 512 MB (a HARD cap, data +
  indexes; writes fail beyond it), ≈ 225 bytes per location with indexes. Google's Street View metadata checks are
  free and use no quota (only image loads are billed) — re-checked in Google's docs on 2026-11-29.
- **Decision:** grow the pool with `npm run generate:locations -- --total 600000 --parallel 32` (≈ 72 % of a total is
  aimed at countries that have coverage; the rest finds nothing). Expected ≈ 350–450k locations ≈ 80–100 MB, keeping
  most of the 512 MB free for games and players (a full database would stop new games). The 89 country shapes with no
  locations get a fresh search too.
- **Generator changes (for runs this big):** give up on a country after at most 3,000 misses in a row (before: up to
  25 × its target — hundreds of thousands of wasted checks for a country without coverage, like China);
  `--parallel N` (default 8; 24 measured at ≈ 200 checks/s with no rate limiting); saved every 500 finds instead of
  once per country; Google's OVER_QUERY_LIMIT is waited out and retried instead of stopping the run.
- **App changes:** the per-country counts (`/play`, `/maps`) read every location, so `mapService` keeps them for
  10 minutes per server process. World games and duels put `$sample` first (MongoDB then jumps to random documents
  instead of reading the whole collection); country / continent / tag maps keep the indexed `$match` first.
- **Status:** Accepted (2026-11-29).

## D-042 — Single-player results redesigned: map left, results right; our own zoom buttons
- **Context:** owner (2026-11-29): on phones the final score showed a thin map strip on top and the score below; the
  results looked AI-generated (web and phone). Score on the right, map on the left; phones designed for phones. Also:
  Google's +/− buttons were too big on phones and didn't match the game.
- **Layout (`SUMMARY_MAP_BOX` + `GameSummary`):** map left, results right everywhere wide — phones on their side and
  short wide windows (`short-wide:`) 70 / 30 (the panel at least 15rem), wide screens (`lg:`) a 26rem panel; tall
  narrow screens keep map on top, results underneath. (`short-wide:` rules come after `lg:` in the built CSS, so they
  win where both apply.) The top bar's score pill is hidden on the results (the panel shows it).
- **Results panel:** dropped the "hero metric" template (a "Final score" label over a huge number + a three-stat strip
  that repeated the score). Now: the score, "of 25,000 · {title}", and a five-part track — one segment per round,
  filled by its score, the best round amber, the others dimmed while one round is on the map (fills grow in once).
  Round rows: a blue numbered badge like the round's pin, the country's FLAG, the distance (m / km), the score (best in
  amber); tap = show it on the map. Play again / Home stay at the bottom; phones hide the rating line, hint and key.
  The map key now shows the real location as the RED flag (it still said green since D-037).
- **Flags:** new games store each round's `countryCode`; it's revealed only after the round is guessed, like the
  country (tested). Older games show no flag.
- **Zoom:** `MapZoomControls` replaces Google's zoom control on every game map (dark, thin-bordered like the game's
  other map buttons, smaller on `compact:` screens; − greys out at the whole-world view; bottom-left when a panel
  covers the map's right side).
- **Status:** Accepted (2026-11-29).

## D-043 — Famous places = UNESCO sites + the world's famous tourist places
- **Context:** owner (2026-11-29): a map of all the tourist places around the world. Famous places (D-026) had only
  UNESCO World Heritage Sites (692 with Street View) — no Eiffel Tower, Times Square, Golden Gate Bridge, Big Ben…
- **List (`npm run fetch:landmarks` → `scripts/data/landmarks.json`):** Wikidata (CC0), one SPARQL query per kind of
  place (towers, bridges, statues, palaces, castles, cathedrals, temples, mosques, museums, squares, streets, parks,
  stadiums, waterfalls, triumphal arches, hotels… ~50 kinds, each with its direct sub-kinds: a "suspension bridge"
  is a bridge); one query for all kinds runs past Wikidata's 60 s limit. "Famous" = an article in ≥ 20 Wikipedia
  languages (≥ 40 for stadiums and railway stations, which are otherwise every club ground and main station).
  UNESCO sites are left out (already on the map). Result: 5,510 places, best-known first.
- **Seeding (`npm run seed:landmarks`):** like the UNESCO seed — Google's own panorama within ~200 m
  (`officialPanorama.ts`), saved with tags `landmark` + `famous`, `landmark` = the name, new `wikidataId` (re-runs skip
  saved places). A place within 200 m of a spot already on the map is skipped (the Louvre Museum, Palace and Pyramid
  are one stop). Mountains are not included (their point is the summit, almost never near Street View).
- **Map:** Famous places now reads the tag `famous` (the UNESCO sites get it too; `seed-unesco` adds it from now on).
  Additive, so the site works before and after deploying. The map card says "famous places with Street View".
- **Status:** Accepted (2026-11-29).

## D-044 — No shift when the intro hands over to the home screen
- **Cause (measured):** while the intro played, `<html>` dropped the space kept for the scrollbar (so the video could
  cover the window edge to edge), so the home page underneath was 1536 px wide; when the intro ended the space came
  back and it became 1520.8 px — the whole home screen visibly moved.
- **Fix:** the intro still drops the space (nothing can be drawn over it while it's kept), but the page underneath gets
  the same width as padding — the scrollbar's width, measured to the fraction of a pixel by `IntroVideo` into
  `--intro-scrollbar-width` (0 with overlay scrollbars: phones, most Macs). When the intro ends the padding goes and
  the space returns together. Measured: 1520.8 px during the intro, through the fade and after.
- **Status:** Accepted (2026-11-29).

## D-045 — The website's server code runs in Mumbai, next to the database
- **Context:** owner (2026-11-29): "after Guess it takes a little time". Measured on the live site: every guess took
  ~1,030 ms and starting a game ~1,230 ms. Requests entered Vercel in Mumbai but its functions ran in Washington, D.C.
  (`x-vercel-id: bom1::iad1::…`, Vercel's default `iad1`), while MongoDB Atlas is in Mumbai (`AP_SOUTH_1`). A guess
  makes 3–4 database trips one after another (session → game → save), each crossing the world. The same requests
  against a server beside the database: 70–185 ms per guess.
- **Decision:** `vercel.json` → `"regions": ["bom1"]`: functions run in Mumbai, beside the database and near most
  players (Hobby plans may pick any single region). Players far from India wait a little longer for the website's
  server, but every database trip came from Mumbai for them anyway.
- **Not changed:** the party server (duels, parties) on Render keeps the region it was created in; Render can't move
  an existing service — a new one in Singapore would be closer to India if duels feel slow too.
- **Status:** Accepted (2026-11-29).
