import { writeFileSync } from "node:fs";
import path from "node:path";

// Downloads the world's famous tourist places from Wikidata into scripts/data/landmarks.json, for the
// Famous places map (with the UNESCO World Heritage Sites from fetch-unesco-sites.ts).
//
//   npm run fetch:landmarks
//
// Wikidata is CC0 (public domain): we may store and use it freely. "Famous" = the place has an article in at
// least MIN_SITELINKS language editions of Wikipedia (Eiffel Tower ≈ 190, a local church ≈ 3): a simple,
// world-wide measure of how well-known it is. One query per kind of place (towers, bridges, statues…): a single
// query for all of them takes longer than Wikidata's 60-second limit. UNESCO sites are left out — they're
// already on the map (and their many component parts would crowd it).

const OUTPUT = path.join(process.cwd(), "scripts", "data", "landmarks.json");
const ENDPOINT = "https://query.wikidata.org/sparql";
// Wikimedia asks every automated client to identify itself.
const USER_AGENT = "WhereOnEarth/0.1 (geography guessing game; learning project)";
const MIN_SITELINKS = 20;
// Kinds with many merely-known places need more fame to count as a tourist place: every big club's ground and
// city's main station has 20+ articles, but Wembley, Maracanã or Grand Central have 40+.
const MIN_SITELINKS_FOR_KIND: Record<string, number> = { Q483110: 40, Q55488: 40 };
const PAUSE_BETWEEN_QUERIES_MS = 1500; // be gentle with a free public service

// The kinds of places tourists visit (Wikidata classes, matched on "instance of", P31).
const KINDS: Record<string, string> = {
  Q570116: "tourist attraction",
  Q2319498: "landmark",
  Q4989906: "monument",
  Q179700: "statue",
  Q12518: "tower",
  Q1440300: "observation tower",
  Q11303: "skyscraper",
  Q12280: "bridge",
  Q16560: "palace",
  Q23413: "castle",
  Q57821: "fortification",
  Q2977: "cathedral",
  Q16970: "church building",
  Q32815: "mosque",
  Q44539: "temple",
  Q842402: "Hindu temple",
  Q5393308: "Buddhist temple",
  Q33506: "museum",
  Q153562: "opera house",
  Q174782: "square",
  Q79007: "street",
  Q22698: "park",
  Q194195: "amusement park",
  Q43501: "zoo",
  Q167346: "botanical garden",
  Q483110: "stadium",
  Q39715: "lighthouse",
  Q839954: "archaeological site",
  Q1081138: "historic site",
  Q1497375: "architectural ensemble",
  Q34038: "waterfall",
  Q40080: "beach",
  Q5003624: "memorial",
  Q143912: "triumphal arch",
  Q53060: "gate",
  Q16748868: "city walls",
  Q483453: "fountain",
  Q170980: "obelisk",
  Q12516: "pyramid",
  Q162875: "mausoleum",
  Q44613: "monastery",
  Q34627: "synagogue",
  Q199451: "pagoda",
  Q845945: "Shinto shrine",
  Q27686: "hotel",
  Q132510: "market",
  Q55488: "railway station",
  Q2281788: "public aquarium",
  Q24354: "theatre",
  Q1060829: "concert hall",
  Q202570: "Ferris wheel",
};

export type Landmark = {
  wikidataId: string; // "Q243" (Eiffel Tower)
  name: string;
  lat: number;
  lng: number;
  countryCode: string | null;
  sitelinks: number; // how famous: number of Wikipedia language editions
};

type Binding = Record<string, { value: string } | undefined>;

// `subtypes`: also places of a DIRECT sub-kind ("instance of / subclass of?"): the Golden Gate Bridge is a
// "suspension bridge", Big Ben a "clock tower", the Louvre an "art museum". Slower, so a kind whose query runs
// out of time is asked again for its exact kind only.
const queryFor = (kind: string, subtypes: boolean) => `
SELECT ?item ?itemLabel ?coord ?links ?countryCode WHERE {
  ?item wdt:P31${subtypes ? "/wdt:P279?" : ""} wd:${kind} ;
        wdt:P625 ?coord ;
        wikibase:sitelinks ?links .
  FILTER(?links >= ${MIN_SITELINKS_FOR_KIND[kind] ?? MIN_SITELINKS})
  FILTER NOT EXISTS { ?item wdt:P757 [] }
  OPTIONAL { ?item wdt:P17 ?country . ?country wdt:P297 ?countryCode . }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en". }
}`;

// "Point(2.2945 48.8583)" → { lat, lng }
function parsePoint(wkt: string) {
  const match = /^Point\(([-\d.eE]+) ([-\d.eE]+)\)$/.exec(wkt);
  if (!match) return null; // e.g. coordinates on the Moon or Mars use another form
  return { lng: Number(match[1]), lat: Number(match[2]) };
}

async function ask(query: string): Promise<Binding[]> {
  for (let attempt = 1; ; attempt++) {
    const response = await fetch(`${ENDPOINT}?format=json&query=${encodeURIComponent(query)}`, {
      headers: { "User-Agent": USER_AGENT, Accept: "application/sparql-results+json" },
    });
    if (response.ok) return ((await response.json()) as { results: { bindings: Binding[] } }).results.bindings;
    // 429 = too many requests, 5xx = busy: wait and try again a couple of times.
    if ((response.status === 429 || response.status >= 500) && attempt < 3) {
      await new Promise((resolve) => setTimeout(resolve, attempt * 10_000));
      continue;
    }
    throw new Error(`Wikidata answered HTTP ${response.status}`);
  }
}

async function main() {
  const byId = new Map<string, Landmark>();
  for (const [kind, label] of Object.entries(KINDS)) {
    let rows: Binding[];
    let note = "";
    try {
      rows = await ask(queryFor(kind, true));
    } catch {
      rows = await ask(queryFor(kind, false));
      note = ", exact kind only";
    }
    let added = 0;
    for (const row of rows) {
      const wikidataId = row.item?.value.split("/").pop();
      const name = row.itemLabel?.value;
      const point = row.coord ? parsePoint(row.coord.value) : null;
      // No English name (the label is just the id) or no Earth coordinates: skip.
      if (!wikidataId || !name || /^Q\d+$/.test(name) || !point) continue;
      if (byId.has(wikidataId)) continue; // already found as another kind of place
      byId.set(wikidataId, {
        wikidataId,
        name,
        ...point,
        countryCode: row.countryCode?.value ?? null,
        sitelinks: Number(row.links?.value ?? 0),
      });
      added++;
    }
    console.log(`${label}: ${added} new (${rows.length} rows${note})`);
    await new Promise((resolve) => setTimeout(resolve, PAUSE_BETWEEN_QUERIES_MS));
  }

  // Best-known first, so the seed script finds Street View for the most famous places first.
  const landmarks = [...byId.values()].sort((a, b) => b.sitelinks - a.sitelinks);
  writeFileSync(OUTPUT, JSON.stringify(landmarks, null, 1) + "\n");
  console.log(`\nSaved ${landmarks.length} famous places to scripts/data/landmarks.json`);
}

main().catch((error) => {
  console.error("Fetching landmarks failed:", error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
