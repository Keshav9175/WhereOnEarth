import type { PartySettings } from "@/lib/party/protocol";

const MOVEMENT_NAMES: Record<PartySettings["movement"], string> = { moving: "Moving", "no-move": "No move", nmpz: "NMPZ" };

export type SettingsPart = { kind: "map" | "rounds" | "time" | "movement" | "roads"; label: string };

// The party's settings as short pieces ("World", "5 rounds", "60 s each", "NMPZ"), e.g. for chips on the final
// standings, so everyone knows what "Play again" will play.
// (Road names are only mentioned when shown: hidden is the normal, harder setting.)
export function settingsParts(settings: PartySettings): SettingsPart[] {
  const parts: SettingsPart[] = [
    { kind: "map", label: settings.mapName },
    { kind: "rounds", label: `${settings.rounds} rounds` },
    { kind: "time", label: settings.roundSeconds === 0 ? "no time limit" : `${settings.roundSeconds} s each` },
    { kind: "movement", label: MOVEMENT_NAMES[settings.movement] },
  ];
  if (settings.roadNames) parts.push({ kind: "roads", label: "road names shown" });
  return parts;
}

// The same in one line: "World · 5 rounds · 60 s each · NMPZ · road names shown".
export function settingsLine(settings: PartySettings) {
  return settingsParts(settings)
    .map((part) => part.label)
    .join(" · ");
}
