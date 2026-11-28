import type { Team } from "./rules";

// Matchmaking: who plays whom, from the players currently searching in ONE queue (e.g. "2 vs 2, ranked").
// Plain code (tested in matchmaker.test.ts); the duel server calls it whenever someone joins a queue, and
// every few seconds (ranked searches get less picky the longer you wait).

export type Searcher = { key: string; rating: number; since: number };
export type Match = { players: Searcher[]; teams: Record<string, Team> };

// Ranked: at first only players within RANKED_START_GAP rating points are matched; the allowed gap grows by
// RANKED_GAP_PER_SECOND every second, and after RANKED_ANYONE_AFTER_MS anyone will do (better a fair-ish
// game than no game on a quiet evening).
export const RANKED_START_GAP = 150;
export const RANKED_GAP_PER_SECOND = 10;
export const RANKED_ANYONE_AFTER_MS = 60_000;

export function allowedGap(waitedMs: number): number {
  if (waitedMs >= RANKED_ANYONE_AFTER_MS) return Infinity;
  return RANKED_START_GAP + RANKED_GAP_PER_SECOND * Math.floor(waitedMs / 1000);
}

// Two teams as even as possible: sorted by rating, the best and the weakest play together (1+4 vs 2+3).
function balancedTeams(players: Searcher[]): Record<string, Team> {
  if (players.length === 2) return { [players[0].key]: "a", [players[1].key]: "b" };
  const [first, second, third, fourth] = [...players].sort((x, y) => y.rating - x.rating);
  return { [first.key]: "a", [fourth.key]: "a", [second.key]: "b", [third.key]: "b" };
}

// The next match from this queue, or null if there isn't one yet. `queue` is in arrival order.
export function findMatch(queue: Searcher[], playersNeeded: 2 | 4, ranked: boolean, now: number): Match | null {
  if (queue.length < playersNeeded) return null;

  // Unranked: first come, first served.
  if (!ranked) {
    const players = queue.slice(0, playersNeeded);
    return { players, teams: balancedTeams(players) };
  }

  // Ranked: the longest-waiting player goes first, with the closest ratings their wait allows.
  for (const anchor of queue) {
    const gap = allowedGap(now - anchor.since);
    const others = queue
      .filter((other) => other !== anchor && Math.abs(other.rating - anchor.rating) <= gap)
      .sort((x, y) => Math.abs(x.rating - anchor.rating) - Math.abs(y.rating - anchor.rating));
    if (others.length >= playersNeeded - 1) {
      const players = [anchor, ...others.slice(0, playersNeeded - 1)];
      return { players, teams: balancedTeams(players) };
    }
  }
  return null;
}
