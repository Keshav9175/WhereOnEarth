import {
  LISTED_MAPS,
  MIN_COUNTRY_MAP_LOCATIONS,
  countryMap,
  findMap,
  isCountryMapId,
  type Continent,
  type GameMap,
} from "@/lib/maps/catalog";
import { connectToDatabase } from "@/server/db";
import { LocationModel } from "@/server/models/Location";

export type MapCountry = {
  code: string; // "FR" — for the flag
  name: string;
  locations: number;
};

export type MapStats = {
  locations: number;
  // Biggest first, so the cards can show the most-played-in countries' flags first.
  countries: MapCountry[];
};

// A playable country map, with what the map library and the in-game picker need.
export type CountryMapEntry = GameMap & { countryCode: string; locations: number; region: Continent | null };

type CountryRow = {
  _id: { continent: string | null; code: string | null; name: string; tags: string[] | null };
  count: number;
};

// Counting the locations per country reads EVERY location, and the counts only change when the generator script
// adds some. So the answer is kept for COUNTS_TTL_MS (in this server process) instead of being worked out again on
// every /play and /maps page load — which got slower and slower as the pool grew.
const COUNTS_TTL_MS = 10 * 60_000;
let cachedRows: { rows: Promise<CountryRow[]>; at: number } | null = null;

function countryRows(): Promise<CountryRow[]> {
  if (cachedRows && Date.now() - cachedRows.at < COUNTS_TTL_MS) return cachedRows.rows;
  const rows = (async () => {
    await connectToDatabase();
    return LocationModel.aggregate<CountryRow>([
      {
        $group: {
          _id: { continent: "$continent", code: "$countryCode", name: "$country", tags: "$tags" },
          count: { $sum: 1 },
        },
      },
      { $sort: { count: -1 } },
    ]);
  })();
  const entry = { rows, at: Date.now() };
  cachedRows = entry;
  // A failed count (database unreachable) isn't kept: the next page load tries again.
  rows.catch(() => {
    if (cachedRows === entry) cachedRows = null;
  });
  return rows;
}

// Adds up rows per country (a country can appear in several rows: its tagged and ordinary locations).
function toStats(picked: CountryRow[]): MapStats {
  const byCode = new Map<string, MapCountry>();
  for (const row of picked) {
    if (!row._id.code) continue;
    const entry = byCode.get(row._id.code) ?? { code: row._id.code, name: row._id.name, locations: 0 };
    entry.locations += row.count;
    byCode.set(row._id.code, entry);
  }
  return {
    locations: picked.reduce((sum, row) => sum + row.count, 0),
    countries: [...byCode.values()].sort((a, b) => b.locations - a.locations),
  };
}

// For every fixed map (World, Famous places, continents): how many locations it holds and where.
export async function getMapStats(): Promise<Record<string, MapStats>> {
  const rows = await countryRows();
  const rowsFor = (map: GameMap) =>
    map.tag
      ? rows.filter((row) => row._id.tags?.includes(map.tag as string))
      : map.continent
        ? rows.filter((row) => row._id.continent === map.continent)
        : rows;

  return Object.fromEntries(LISTED_MAPS.map((map) => [map.id, toStats(rowsFor(map))]));
}

// Every country with enough locations for its own map, A→Z.
export async function listCountryMaps(): Promise<CountryMapEntry[]> {
  const rows = await countryRows();
  const continentByCode = new Map(rows.map((row) => [row._id.code, row._id.continent as Continent | null]));
  return toStats(rows)
    .countries.filter((country) => country.locations >= MIN_COUNTRY_MAP_LOCATIONS)
    .map((country) => ({
      ...countryMap(country.code, country.name),
      countryCode: country.code.toUpperCase(),
      locations: country.locations,
      region: continentByCode.get(country.code) ?? null,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

// Turns a map id from a request into a real map, or null if there is no such map.
// Fixed maps come from the catalogue; a country map ("fr") must have enough locations in the database.
export async function resolveMap(id: string): Promise<GameMap | null> {
  const fixed = findMap(id);
  if (fixed) return fixed;
  if (!isCountryMapId(id)) return null;

  await connectToDatabase();
  const code = id.toUpperCase();
  const count = await LocationModel.countDocuments({ countryCode: code });
  if (count < MIN_COUNTRY_MAP_LOCATIONS) return null;

  const sample = await LocationModel.findOne({ countryCode: code }, { country: 1 }).lean();
  return sample ? countryMap(code, sample.country) : null;
}
