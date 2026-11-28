import { describe, expect, it } from "vitest";
import { averageRating, damageMultiplier, expectedResult, ratingChange, roundDamage, teamRoundScore } from "./rules";

describe("damage", () => {
  it("hits normally for the first three rounds, then half as hard again each round", () => {
    expect([1, 2, 3, 4, 5, 6].map(damageMultiplier)).toEqual([1, 1, 1, 1.5, 2, 2.5]);
  });

  it("takes the points gap from the side that guessed worse", () => {
    expect(roundDamage({ a: 4000, b: 1500 }, 1)).toEqual({ team: "b", amount: 2500 });
    expect(roundDamage({ a: 1000, b: 1800 }, 5)).toEqual({ team: "a", amount: 1600 });
  });

  it("hurts nobody on a tie", () => {
    expect(roundDamage({ a: 3000, b: 3000 }, 7)).toBeNull();
  });

  it("counts a team's best guess, and 0 when nobody guessed", () => {
    expect(teamRoundScore([1200, 4100])).toBe(4100);
    expect(teamRoundScore([])).toBe(0);
  });
});

describe("rating", () => {
  it("expects an even result between equal ratings", () => {
    expect(expectedResult(1000, 1000)).toBe(0.5);
    expect(ratingChange(1000, 1000, 1)).toBe(16);
    expect(ratingChange(1000, 1000, 0)).toBe(-16);
    expect(ratingChange(1000, 1000, 0.5)).toBe(0);
  });

  it("gives more for beating a stronger side than a weaker one", () => {
    expect(ratingChange(1000, 1400, 1)).toBeGreaterThan(ratingChange(1400, 1000, 1));
    expect(ratingChange(1000, 1400, 1)).toBe(29);
  });

  it("uses a team's average rating in 2 vs 2", () => {
    expect(averageRating([900, 1100])).toBe(1000);
    expect(averageRating([])).toBe(1000);
  });
});
