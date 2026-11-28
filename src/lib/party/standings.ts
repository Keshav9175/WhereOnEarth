import type { PartyPlayer, PartyView } from "./protocol";

export type Standing = { player: PartyPlayer; place: number };

// Highest score first. Equal scores share a place ("1, 1, 3", like a sports table); among equal scores the
// earlier joiner stays first (players arrive in join order and the sort keeps that order).
export function rankPlayers(players: PartyPlayer[]): Standing[] {
  const sorted = [...players].sort((a, b) => b.score - a.score);
  return sorted.map((player) => ({ player, place: 1 + sorted.filter((other) => other.score > player.score).length }));
}

export type PlayerRecord = { roundsWon: number; averageKm: number | null };

// Per player, from the finished rounds: how many rounds they won (the round's best score — shared on a tie,
// and a round where nobody scored has no winner) and their average distance over the rounds they guessed.
export function playerRecords(history: PartyView["history"]): Map<string, PlayerRecord> {
  const won = new Map<string, number>();
  const distances = new Map<string, number[]>();
  for (const round of history) {
    const best = Math.max(0, ...round.guesses.map((guess) => guess.score));
    for (const guess of round.guesses) {
      if (best > 0 && guess.score === best) won.set(guess.playerId, (won.get(guess.playerId) ?? 0) + 1);
      distances.set(guess.playerId, [...(distances.get(guess.playerId) ?? []), guess.distanceKm]);
    }
  }
  const records = new Map<string, PlayerRecord>();
  for (const id of new Set([...won.keys(), ...distances.keys()])) {
    const kms = distances.get(id) ?? [];
    records.set(id, {
      roundsWon: won.get(id) ?? 0,
      averageKm: kms.length ? kms.reduce((sum, km) => sum + km, 0) / kms.length : null,
    });
  }
  return records;
}

// "Ana and Ben", "Ana, Ben and Cai".
function joinNames(names: string[]) {
  return names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

const points = (value: number) => `${value.toLocaleString("en-US")} ${value === 1 ? "point" : "points"}`;

// The headline of the final standings, from the point of view of player `you`: who won, and by how much.
export function finalHeadline(standings: Standing[], you: string, rounds: number): { title: string; detail: string } {
  const top = standings[0]?.player;
  if (!top) return { title: "Game over", detail: "" };
  const over = `over ${rounds} ${rounds === 1 ? "round" : "rounds"}`;

  if (standings.length === 1) return { title: "Game complete", detail: `${points(top.score)} ${over}` };

  const winners = standings.filter((standing) => standing.place === 1).map((standing) => standing.player);
  if (winners.length > 1) {
    const who = winners.length > 3 ? `${winners.length} players` : joinNames(winners.map((player) => player.name));
    return { title: "It's a tie", detail: `${who} tied on ${points(top.score)}` };
  }
  const margin = top.score - (standings[1]?.player.score ?? 0);
  return { title: top.id === you ? "You win" : `${top.name} wins`, detail: `By ${points(margin)} ${over}` };
}
