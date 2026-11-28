import type { DuelPlayer, DuelView } from "@/lib/duel/protocol";
import { TEAM_SIZE, type DuelMode, type Team } from "@/lib/duel/rules";

// Small helpers shared by the duel screens.

// Your side is always blue, the other side amber — whichever letter ("a"/"b") the server gave it.
// Never red: red is the real location's flag (ANSWER_COLOR in pinSvg.ts).
export const OUR_COLOR = "#2563eb";
export const OUR_TEAMMATE_COLOR = "#0ea5e9";
export const THEIR_COLOR = "#d97706";
export const THEIR_SECOND_COLOR = "#db2777";

export const modeLabel = (mode: DuelMode) => (mode === "1v1" ? "1 vs 1" : "2 vs 2");
export const duelTitle = (view: Pick<DuelView, "mode" | "ranked" | "code">) =>
  `${modeLabel(view.mode)} · ${view.code ? "Private" : view.ranked ? "Ranked" : "Unranked"}`;

export function sides(view: DuelView): { ours: Team; theirs: Team; ourPlayers: DuelPlayer[]; theirPlayers: DuelPlayer[] } {
  const ours = view.yourTeam;
  const theirs: Team = ours === "a" ? "b" : "a";
  // You first on your own side.
  const ourPlayers = view.players
    .filter((player) => player.team === ours)
    .sort((x, y) => (x.id === view.you ? -1 : y.id === view.you ? 1 : 0));
  return { ours, theirs, ourPlayers, theirPlayers: view.players.filter((player) => player.team === theirs) };
}

// Pin colour per player on the result maps.
export function playerColor(view: DuelView, playerId: string): string {
  const { ourPlayers, theirPlayers } = sides(view);
  const ourIndex = ourPlayers.findIndex((player) => player.id === playerId);
  if (ourIndex >= 0) return ourIndex === 0 ? OUR_COLOR : OUR_TEAMMATE_COLOR;
  return theirPlayers.findIndex((player) => player.id === playerId) <= 0 ? THEIR_COLOR : THEIR_SECOND_COLOR;
}

export const playersNeeded = (mode: DuelMode) => TEAM_SIZE[mode] * 2;

export function displayName(view: DuelView, player: DuelPlayer) {
  return player.id === view.you ? "You" : player.name;
}
