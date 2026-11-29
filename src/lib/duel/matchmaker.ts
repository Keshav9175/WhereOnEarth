import type { Team } from "./rules";

// Matchmaking: who plays whom, from the players currently searching in ONE queue (e.g. "2 vs 2, ranked").
// Plain code (tested in matchmaker.test.ts); the duel server calls it whenever someone joins a queue, and
// every few seconds (ranked searches get less picky the longer you wait).

// One entry in a queue: a player on their own, or (2 vs 2) a PAIR of teammates searching together after "Play
// again together" (`size: 2`, `rating` = their average). A pair always ends up on the same team.
export type Searcher = { key: string; rating: number; since: number; size?: number };
// `teams` is by searcher key: a pair's key puts both of its players on that team.
export type Match = { players: Searcher[]; teams: Record<string, Team> };

const sizeOf = (searcher: Searcher) => searcher.size ?? 1;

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

// Two teams as even as possible. Players on their own: sorted by rating, the best and the weakest play together
// (1+4 vs 2+3). With a pair: the pair is one team and everyone else the other (two pairs: one each).
function balancedTeams(groups: Searcher[]): Record<string, Team> {
  const pair = groups.find((group) => sizeOf(group) === 2);
  if (pair) return Object.fromEntries(groups.map((group) => [group.key, group === pair ? "a" : "b"]));
  if (groups.length === 2) return { [groups[0].key]: "a", [groups[1].key]: "b" };
  const [first, second, third, fourth] = [...groups].sort((x, y) => y.rating - x.rating);
  return { [first.key]: "a", [fourth.key]: "a", [second.key]: "b", [third.key]: "b" };
}

// The first searchers, in the given order, whose players add up to EXACTLY `needed` (a pair can't be split), or
// null. Earlier searchers always win: it tries every way to complete the list with the earliest ones first.
function pickGroups(candidates: Searcher[], needed: number): Searcher[] | null {
  if (needed === 0) return [];
  for (let index = 0; index < candidates.length; index++) {
    const size = sizeOf(candidates[index]);
    if (size > needed) continue;
    const rest = pickGroups(candidates.slice(index + 1), needed - size);
    if (rest) return [candidates[index], ...rest];
  }
  return null;
}

// The next match from this queue, or null if there isn't one yet. `queue` is in arrival order.
export function findMatch(queue: Searcher[], playersNeeded: 2 | 4, ranked: boolean, now: number): Match | null {
  if (queue.reduce((total, searcher) => total + sizeOf(searcher), 0) < playersNeeded) return null;

  // Unranked: first come, first served.
  if (!ranked) {
    const players = pickGroups(queue, playersNeeded);
    return players && { players, teams: balancedTeams(players) };
  }

  // Ranked: the longest-waiting searcher goes first, with the closest ratings their wait allows.
  for (const anchor of queue) {
    const gap = allowedGap(now - anchor.since);
    const others = queue
      .filter((other) => other !== anchor && Math.abs(other.rating - anchor.rating) <= gap)
      .sort((x, y) => Math.abs(x.rating - anchor.rating) - Math.abs(y.rating - anchor.rating));
    const rest = pickGroups(others, playersNeeded - sizeOf(anchor));
    if (rest) {
      const players = [anchor, ...rest];
      return { players, teams: balancedTeams(players) };
    }
  }
  return null;
}
