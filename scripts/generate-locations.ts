import { parseArgs } from "node:util";
import mongoose from "mongoose";
import type { Coordinates } from "@/types/geo";
import { findCountry, planCountryTargets, randomPointInCountry, type Country } from "@/lib/geo/countries";
import { SpacingGrid } from "@/lib/geo/spacing";
import { connectToDatabase } from "@/server/db";
import { LocationModel } from "@/server/models/Location";
import {
  findPanorama,
  isTemporaryMetadataError,
  type MetadataResult,
} from "@/server/services/streetViewMetadata";
import { loadContinentByCode, loadCountries } from "./countryBorders";

// Builds the pool of random Street View locations the game picks from.
//
//   npm run generate:locations                        → about 5,000 locations worldwide
//   npm run generate:locations -- --total 500         → a smaller run
//   npm run generate:locations -- --countries IN,FR   → only these countries
//   npm run generate:locations -- --dry-run           → check everything but save nothing
//   npm run generate:locations -- --parallel 32       → ask Google about 32 spots at a time (default 8)
//
// Safe to run again: new locations are never closer than MIN_SPACING_KM to existing ones. Each run ADDS
// locations (up to --total more), and they're saved every SAVE_EVERY, so stopping half-way keeps what it found.

const SEARCH_RADIUS_METERS = 1000; // look for a panorama up to 1 km from the random point
const MIN_SPACING_KM = 1; // no two locations closer than this
const MIN_PER_COUNTRY = 3; // small countries still appear
const DEFAULT_PARALLEL_CHECKS = 8; // how many questions we ask Google at the same time
const SAVE_EVERY = 500; // save a big country's finds in batches (a big run spends an hour on Russia)
// A country with no Street View would otherwise be checked forever, so we give up after this many
// misses in a row. Big countries with coverage only along a few roads (Egypt: the Nile) miss most
// of the time, so they get longer: MISSES_PER_TARGET per location wanted, but never below the minimum —
// and never above the maximum: on a big run a country WITHOUT coverage (China) would otherwise be
// checked hundreds of thousands of times before giving up. 3,000 misses in a row means it has nothing left.
const MIN_MISSES_BEFORE_GIVING_UP = 150;
const MAX_MISSES_BEFORE_GIVING_UP = 3000;
const MISSES_PER_TARGET = 25;
// Google sometimes fails on one particular spot every time, even after retries: that spot is skipped.
// This many failures in a row means Google (or our internet connection) is down: every worker waits
// OUTAGE_PAUSE_MS and tries again. Only after MAX_OUTAGE_PAUSES pauses in a row with no answer in between
// (about a quarter of an hour) does the script stop. (A one-minute network drop used to end a 5-hour run.)
const MAX_FAILURES_IN_A_ROW = 20;
const OUTAGE_PAUSE_MS = 60_000;
const MAX_OUTAGE_PAUSES = 15;
let failuresInARow = 0;
let outagePausesInARow = 0;
let pausedUntil = 0;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// Why a check failed, for the log: Google's status, or the network error behind "fetch failed" (ECONNRESET…).
function describeFailure(error: unknown): string {
  if (!(error instanceof Error)) return String(error);
  const cause = error.cause as { code?: string; message?: string } | undefined;
  return cause ? `${error.message}: ${cause.code ?? cause.message ?? "unknown"}` : error.message;
}

type CountryResult = { saved: Coordinates[]; checks: number };

async function collectForCountry(
  country: Country,
  target: number,
  allCountries: Country[],
  spacing: SpacingGrid,
  apiKey: string,
  parallel: number,
  save: (batch: Coordinates[]) => Promise<void>,
): Promise<CountryResult> {
  const saved: Coordinates[] = [];
  let checks = 0;
  let missesInARow = 0;
  const giveUpAfterMisses = Math.min(
    MAX_MISSES_BEFORE_GIVING_UP,
    Math.max(MIN_MISSES_BEFORE_GIVING_UP, target * MISSES_PER_TARGET),
  );

  // Finds not saved yet. Saving is chained, so batches from different workers never overlap.
  const unsaved: Coordinates[] = [];
  let saving = Promise.resolve();
  const flush = () => {
    const batch = unsaved.splice(0);
    if (batch.length > 0) {
      saving = saving.then(async () => {
        await save(batch);
        if (target > SAVE_EVERY) console.log(`  ${country.code}: ${saved.length}/${target} so far (${checks} checks)`);
      });
    }
    return saving;
  };

  // Set when this country fails for good, so the OTHER workers stop too. (Before, they kept running unseen after
  // the script had reported the failure, still asking Google and holding the process open.)
  let failed = false;

  // One "worker" keeps asking Google until the country is full or we give up.
  // Several run at once (Promise.all below) so the script isn't waiting on one reply at a time.
  async function worker() {
    while (!failed && saved.length < target && missesInARow < giveUpAfterMisses) {
      if (Date.now() < pausedUntil) await sleep(pausedUntil - Date.now());
      checks++;
      const point = randomPointInCountry(country);
      let result: MetadataResult;
      try {
        result = await findPanorama(point, SEARCH_RADIUS_METERS, apiKey);
        failuresInARow = 0;
        outagePausesInARow = 0;
      } catch (error) {
        const reason = describeFailure(error);
        if (!isTemporaryMetadataError(error)) {
          failed = true;
          throw new Error(`${country.code}: ${reason}`);
        }
        console.warn(`  ${country.code}: Google could not answer for ${point.lat.toFixed(4)},${point.lng.toFixed(4)} (${reason}) — skipped`);
        missesInARow++;
        if (++failuresInARow >= MAX_FAILURES_IN_A_ROW && Date.now() >= pausedUntil) {
          if (++outagePausesInARow > MAX_OUTAGE_PAUSES) {
            failed = true;
            throw new Error(`${country.code}: Google hasn't answered for about ${MAX_OUTAGE_PAUSES} minutes (${reason})`);
          }
          console.warn(`  Google isn't answering — every check waits a minute, then tries again (${outagePausesInARow}/${MAX_OUTAGE_PAUSES})`);
          failuresInARow = 0;
          pausedUntil = Date.now() + OUTAGE_PAUSE_MS;
        }
        continue;
      }

      // Rejected if: no panorama nearby; the panorama it snapped to is across a border;
      // or it is too close to a location we already have.
      // (null = the panorama sits just outside our simplified coastline — still this country.)
      const landedIn = result.found ? findCountry(result.location, allCountries) : null;
      if (
        !result.found ||
        (landedIn && landedIn.code !== country.code) ||
        spacing.isTooClose(result.location) ||
        saved.length >= target
      ) {
        missesInARow++;
        continue;
      }

      missesInARow = 0;
      spacing.add(result.location);
      saved.push(result.location);
      unsaved.push(result.location);
      if (unsaved.length >= SAVE_EVERY) await flush();
    }
  }

  await Promise.all(Array.from({ length: parallel }, worker));
  await flush();
  return { saved, checks };
}

async function main() {
  const { values } = parseArgs({
    options: {
      total: { type: "string", default: "5000" },
      countries: { type: "string" },
      "dry-run": { type: "boolean", default: false },
      parallel: { type: "string", default: String(DEFAULT_PARALLEL_CHECKS) },
    },
  });
  const parallel = Number(values.parallel);
  if (!Number.isInteger(parallel) || parallel < 1 || parallel > 64) throw new Error("--parallel must be a whole number from 1 to 64");

  const apiKey = process.env.GOOGLE_MAPS_SERVER_API_KEY;
  if (!apiKey) {
    throw new Error("GOOGLE_MAPS_SERVER_API_KEY is missing from .env.local (see .env.example).");
  }

  const total = Number(values.total);
  if (!Number.isInteger(total) || total <= 0) throw new Error("--total must be a positive whole number");
  const dryRun = values["dry-run"];

  const allCountries = loadCountries();
  const continentByCode = loadContinentByCode();
  const onlyCodes = values.countries?.toUpperCase().split(",");
  const chosen = onlyCodes ? allCountries.filter((country) => onlyCodes.includes(country.code)) : allCountries;
  if (chosen.length === 0) throw new Error(`No countries match "${values.countries}"`);

  await connectToDatabase();

  // Start the spacing check with every location already in the database.
  const spacing = new SpacingGrid(MIN_SPACING_KM);
  const existing = await LocationModel.find({}, { lat: 1, lng: 1, _id: 0 }).lean();
  existing.forEach((location) => spacing.add(location));
  // Planned over ALL countries, so `--countries AU` gives Australia its normal world share
  // instead of the whole --total.
  const targets = planCountryTargets(allCountries, total, MIN_PER_COUNTRY);
  const planned = chosen.reduce((sum, country) => sum + (targets.get(country.code) ?? 0), 0);
  console.log(`${existing.length} locations already saved. Generating up to ${planned} more…${dryRun ? " (dry run)" : ""}\n`);
  let savedTotal = 0;
  let checksTotal = 0;
  const noCoverage: string[] = [];

  for (const country of chosen) {
    const target = targets.get(country.code) ?? MIN_PER_COUNTRY;
    const continent = continentByCode.get(country.code) ?? null;
    // Saved in batches while the country is checked, so stopping the script half-way keeps what it found.
    const save = async (batch: Coordinates[]) => {
      if (dryRun) return;
      await LocationModel.insertMany(batch.map((point) => ({ ...point, country: country.name, countryCode: country.code, continent })));
    };
    const { saved, checks } = await collectForCountry(country, target, allCountries, spacing, apiKey, parallel, save);
    checksTotal += checks;

    if (saved.length === 0) {
      noCoverage.push(country.code);
      continue;
    }
    savedTotal += saved.length;
    console.log(`${country.code} ${country.name}: ${saved.length}/${target} (${checks} checks)`);
  }

  console.log(`\nDone: ${dryRun ? "found" : "saved"} ${savedTotal} locations using ${checksTotal} free metadata checks.`);
  if (noCoverage.length > 0) {
    console.log(`No Street View found in ${noCoverage.length} countries: ${noCoverage.join(", ")}`);
  }
}

main()
  .catch((error) => {
    console.error("Generating locations failed:", error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
