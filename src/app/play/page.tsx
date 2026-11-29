import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { FreshEachVisit } from "@/components/FreshEachVisit";
import { DEFAULT_MAP_ID, findMap } from "@/lib/maps/catalog";
import { getAvatar } from "@/server/services/avatarService";
import { listCountryMaps, resolveMap } from "@/server/services/mapService";
import { getSignedInUser } from "@/server/session";
import { PlayGame } from "./PlayGame";

export const metadata: Metadata = {
  title: "Play — WhereOnEarth",
};

type PageProps = {
  searchParams: Promise<{ map?: string }>;
};

// Reads ?map=… (an unknown map, or a country without enough locations, falls back to World).
async function GameOnMap({ searchParams }: PageProps) {
  // Reads the database (country maps), so it must run per request, never while prerendering.
  await connection();
  const { map: requested } = await searchParams;
  const [resolved, countryMaps, user] = await Promise.all([
    requested ? resolveMap(requested) : null,
    listCountryMaps(),
    getSignedInUser(),
  ]);
  // Your picture goes in your guess pin (D-037); guests keep the plain pin.
  const avatar = user ? await getAvatar(user.id) : null;
  const map = resolved ?? findMap(DEFAULT_MAP_ID)!;

  // Only what the map picker needs crosses to the browser.
  const countries = countryMaps.map(({ id, name, countryCode }) => ({ id, name, countryCode }));
  // `key`: a different map = a brand-new PlayGame, which starts a new game on that map. FreshEachVisit: so does
  // every new visit from the home page (not the last game's summary, kept by Next.js while you were away).
  return (
    <FreshEachVisit>
      <PlayGame key={map.id} map={map} countryMaps={countries} avatar={avatar} />
    </FreshEachVisit>
  );
}

// /play?map=europe or /play?map=fr — the game screen. The interactive part lives in a client component.
export default function PlayPage({ searchParams }: PageProps) {
  return (
    // searchParams is per-request data, so (with Cache Components) it is read inside Suspense.
    <Suspense fallback={<main className="h-dvh bg-[#01275e]" />}>
      <GameOnMap searchParams={searchParams} />
    </Suspense>
  );
}
