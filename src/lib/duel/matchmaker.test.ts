import { describe, expect, it } from "vitest";
import { allowedGap, findMatch, RANKED_ANYONE_AFTER_MS, type Searcher } from "./matchmaker";

const NOW = 1_000_000;
const searcher = (key: string, rating: number, waitedMs = 0): Searcher => ({ key, rating, since: NOW - waitedMs });

describe("matchmaking", () => {
  it("waits until enough players are searching", () => {
    expect(findMatch([searcher("a", 1000)], 2, false, NOW)).toBeNull();
    expect(findMatch([searcher("a", 1000), searcher("b", 1000), searcher("c", 1000)], 4, false, NOW)).toBeNull();
  });

  it("pairs the first two unranked players on opposite teams", () => {
    const match = findMatch([searcher("a", 1000), searcher("b", 1500), searcher("c", 900)], 2, false, NOW);
    expect(match?.players.map((player) => player.key)).toEqual(["a", "b"]);
    expect(match?.teams).toEqual({ a: "a", b: "b" });
  });

  it("only pairs close ratings in ranked at first, and anyone after a minute", () => {
    const fresh = [searcher("a", 1000), searcher("b", 1600)];
    expect(findMatch(fresh, 2, true, NOW)).toBeNull();
    const waited = [searcher("a", 1000, RANKED_ANYONE_AFTER_MS), searcher("b", 1600)];
    expect(findMatch(waited, 2, true, NOW)?.players.map((player) => player.key)).toEqual(["a", "b"]);
  });

  it("picks the closest rating for the longest-waiting ranked player", () => {
    const match = findMatch([searcher("a", 1000, 5000), searcher("far", 1140), searcher("near", 1020)], 2, true, NOW);
    expect(match?.players.map((player) => player.key)).toEqual(["a", "near"]);
  });

  it("balances 2 vs 2 teams: strongest with weakest", () => {
    const match = findMatch([searcher("w", 900), searcher("x", 1300), searcher("y", 1100), searcher("z", 1000)], 4, false, NOW);
    expect(match?.teams).toEqual({ x: "a", w: "a", y: "b", z: "b" });
  });

  it("widens the allowed rating gap the longer you wait", () => {
    expect(allowedGap(0)).toBe(150);
    expect(allowedGap(10_000)).toBe(250);
    expect(allowedGap(RANKED_ANYONE_AFTER_MS)).toBe(Infinity);
  });
});
