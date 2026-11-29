import { readFileSync } from "node:fs";
import path from "node:path";
import mongoose from "mongoose";
import { findCountry } from "@/lib/geo/countries";
import { SpacingGrid } from "@/lib/geo/spacing";
import { connectToDatabase } from "@/server/db";
import { LocationModel } from "@/server/models/Location";
import { isTemporaryMetadataError } from "@/server/services/streetViewMetadata";
import { loadContinentByCode, loadCountries } from "./countryBorders";
import type { Landmark } from "./fetch-landmarks";
import { findOfficialPanoramaNear } from "./officialPanorama";

// Adds the world's famous tourist places to the Famous places map (next to the UNESCO World Heritage Sites):
// for each place in scripts/data/landmarks.json, Google's own Street View near it.
//
//   npm run fetch:landmarks   → (once) download the list from Wikidata
//   npm run seed:landmarks    → find Street View for every place not saved yet
//
// Best-known places first. Places without Google imagery close by (remote ruins, peaks) are skipped, and so are
// places right next to one already on the map (the Louvre Museum, Palace and Pyramid are one stop, not three).
// Safe to stop and re-run: places already saved are skipped. All metadata checks are free.

const LANDMARKS_FILE = path.join(process.cwd(), "scripts", "data", "landmarks.json");
const RINGS = [0, 40, 100, 200]; // search up to ~200 m around the place
const SAME_PLACE_KM = 0.2; // a famous spot closer than this to another one is the same stop
const PARALLEL_PLACES = 8;

async function main() {
  const apiKey = process.env.GOOGLE_MAPS_SERVER_API_KEY;
  if (!apiKey) throw new Error("GOOGLE_MAPS_SERVER_API_KEY is missing from .env.local (see .env.example).");

  const landmarks = JSON.parse(readFileSync(LANDMARKS_FILE, "utf8")) as Landmark[];
  const countries = loadCountries();
  const continentByCode = loadContinentByCode();
  const countryNames = new Intl.DisplayNames(["en"], { type: "region" });

  await connectToDatabase();
  // The UNESCO sites are on the Famous places map too (the map reads the "famous" tag).
  const { modifiedCount } = await LocationModel.updateMany({ tags: "unesco" }, { $addToSet: { tags: "famous" } });
  if (modifiedCount > 0) console.log(`Tagged ${modifiedCount} UNESCO sites "famous".`);

  const done = new Set(await LocationModel.distinct("wikidataId", { tags: "landmark" }));
  const famous = await LocationModel.find({ tags: "famous" }, { lat: 1, lng: 1, _id: 0 }).lean();
  const onMap = new SpacingGrid(SAME_PLACE_KM);
  famous.forEach((spot) => onMap.add(spot));
  const queue = landmarks.filter((place) => !done.has(place.wikidataId));
  console.log(`${landmarks.length} famous places, ${done.size} already saved, checking ${queue.length}…\n`);

  let saved = 0;
  let noStreetView = 0;
  let sameAsAnother = 0;
  let retryLater = 0;
  let next = 0;

  async function worker() {
    while (next < queue.length) {
      const place = queue[next++];
      if (next % 250 === 0) {
        console.log(`  …${next}/${queue.length} (${saved} saved, ${noStreetView} without Street View, ${sameAsAnother} duplicates)`);
      }
      if (onMap.isTooClose(place)) {
        sameAsAnother++;
        continue;
      }
      let result;
      try {
        result = await findOfficialPanoramaNear(place, apiKey as string, RINGS);
      } catch (error) {
        // A temporary Google / network hiccup: not saved, so the next run tries this place again.
        if (!isTemporaryMetadataError(error)) throw error;
        retryLater++;
        continue;
      }
      if (!result.found) {
        noStreetView++;
        continue;
      }
      const code = place.countryCode ?? findCountry(result.location, countries)?.code ?? null;
      if (!code) {
        noStreetView++;
        continue;
      }
      if (onMap.isTooClose(result.location)) {
        sameAsAnother++;
        continue;
      }
      onMap.add(result.location);
      await LocationModel.create({
        lat: result.location.lat,
        lng: result.location.lng,
        country: countryNames.of(code) ?? code,
        countryCode: code,
        continent: continentByCode.get(code) ?? null,
        tags: ["landmark", "famous"],
        landmark: place.name,
        wikidataId: place.wikidataId,
      });
      saved++;
    }
  }

  await Promise.all(Array.from({ length: PARALLEL_PLACES }, worker));
  const total = await LocationModel.countDocuments({ tags: "famous" });
  console.log(
    `\nDone: saved ${saved}, no Street View for ${noStreetView}, ${sameAsAnother} next to another famous spot. ` +
      `Famous places map: ${total} spots.`,
  );
  if (retryLater > 0) console.log(`${retryLater} places hit a temporary Google error. Run again to retry them.`);
}

main()
  .catch((error) => {
    console.error("Seeding famous places failed:", error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
