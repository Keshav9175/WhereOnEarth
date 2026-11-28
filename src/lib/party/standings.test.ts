import { describe, expect, it } from "vitest";
import type { PartyPlayer, PartyView } from "./protocol";
import { finalHeadline, playerRecords, rankPlayers } from "./standings";

const player = (id: string, score: number): PartyPlayer => ({
  id,
  name: id[0].toUpperCase() + id.slice(1),
  color: "#2563eb",
  avatar: null,
  score,
  connected: true,
  guessed: false,
  signedIn: false,
});

const guess = (playerId: string, score: number, distanceKm: number) => ({ playerId, lat: 0, lng: 0, score, distanceKm });
const round = (roundNumber: number, guesses: ReturnType<typeof guess>[]): PartyView["history"][number] => ({
  roundNumber,
  answer: { lat: 0, lng: 0 },
  country: "France",
  guesses,
});

describe("rankPlayers", () => {
  it("puts the highest score first", () => {
    expect(rankPlayers([player("ana", 100), player("ben", 300)]).map((s) => [s.player.id, s.place])).toEqual([
      ["ben", 1],
      ["ana", 2],
    ]);
  });

  it("gives equal scores the same place and skips the next one (1, 1, 3)", () => {
    const ranked = rankPlayers([player("ana", 500), player("ben", 500), player("cai", 200)]);
    expect(ranked.map((s) => [s.player.id, s.place])).toEqual([
      ["ana", 1],
      ["ben", 1],
      ["cai", 3],
    ]);
  });
});

describe("playerRecords", () => {
  it("counts rounds won (shared on a tie, none when nobody scored) and the average distance", () => {
    const records = playerRecords([
      round(1, [guess("ana", 4000, 100), guess("ben", 1000, 900)]),
      round(2, [guess("ana", 2000, 300), guess("ben", 2000, 300)]),
      round(3, [guess("ana", 0, 20000), guess("ben", 0, 18000)]),
    ]);
    expect(records.get("ana")).toEqual({ roundsWon: 2, averageKm: 6800 });
    expect(records.get("ben")).toEqual({ roundsWon: 1, averageKm: 6400 });
  });

  it("has no record for a player who never guessed", () => {
    expect(playerRecords([round(1, [guess("ana", 10, 5000)])]).get("ben")).toBeUndefined();
  });
});

describe("finalHeadline", () => {
  it("names the winner and the winning margin", () => {
    const ranked = rankPlayers([player("ana", 3070), player("ben", 423)]);
    expect(finalHeadline(ranked, "ana", 3)).toEqual({ title: "You win", detail: "By 2,647 points over 3 rounds" });
    expect(finalHeadline(ranked, "ben", 3).title).toBe("Ana wins");
  });

  it("calls a shared first place a tie", () => {
    const ranked = rankPlayers([player("ana", 500), player("ben", 500), player("cai", 100)]);
    expect(finalHeadline(ranked, "cai", 5)).toEqual({ title: "It's a tie", detail: "Ana and Ben tied on 500 points" });
  });

  it("talks to a solo player about their own score", () => {
    expect(finalHeadline(rankPlayers([player("ana", 1200)]), "ana", 5)).toEqual({
      title: "Game complete",
      detail: "1,200 points over 5 rounds",
    });
  });
});
