// The rules of a duel (1 vs 1 or 2 vs 2), as plain numbers and functions — no network, no database —
// so every rule is covered by automated tests (rules.test.ts). They follow the usual duel format of
// geography games (D-034): each side has a health bar, and every round the side that guessed worse loses
// health equal to the points gap, multiplied more and more as the duel goes on, so it always ends.

export const DUEL_MODES = ["1v1", "2v2"] as const;
export type DuelMode = (typeof DUEL_MODES)[number];
export const TEAM_SIZE: Record<DuelMode, number> = { "1v1": 1, "2v2": 2 };

export type Team = "a" | "b";
export const TEAMS: readonly Team[] = ["a", "b"];
export const otherTeam = (team: Team): Team => (team === "a" ? "b" : "a");

export const START_HEALTH = 5000;
export const ROUND_SECONDS = 60;
// Once anybody has guessed, everybody else has at most this long left (no waiting on a slow player).
export const AFTER_FIRST_GUESS_SECONDS = 15;
// The "you vs them" screen before round 1, and the round results before the next round starts by itself.
export const INTRO_SECONDS = 4;
export const RESULTS_SECONDS = 6;
// A safety stop: if both sides keep tying, the duel ends after this many rounds and health decides.
export const MAX_ROUNDS = 15;

// Rounds 1–3 hit normally; from round 4 every round hits half as hard again (×1.5, ×2, ×2.5 …).
export const MULTIPLIER_FROM_ROUND = 4;
export function damageMultiplier(roundNumber: number): number {
  return roundNumber < MULTIPLIER_FROM_ROUND ? 1 : 1 + 0.5 * (roundNumber - MULTIPLIER_FROM_ROUND + 1);
}

// A team's score for one round = its BEST guess (in 2 vs 2 the closer teammate counts; no guess = 0).
export function teamRoundScore(scores: number[]): number {
  return scores.length === 0 ? 0 : Math.max(...scores);
}

export type Damage = { team: Team; amount: number } | null;

// Who loses health this round, and how much. A tie hurts nobody.
export function roundDamage(scores: Record<Team, number>, roundNumber: number): Damage {
  const gap = scores.a - scores.b;
  if (gap === 0) return null;
  return { team: gap > 0 ? "b" : "a", amount: Math.round(Math.abs(gap) * damageMultiplier(roundNumber)) };
}

// ---------- Ranked rating (Elo) ----------
// Everyone starts at START_RATING. After a ranked duel, each player moves by
// K × (result − expected result), where "expected" comes from the rating gap: beating a stronger side
// earns more than beating a weaker one. In 2 vs 2 a team's strength is its players' average rating.

export const START_RATING = 1000;
export const RATING_K = 32;

// Chance (0–1) that a side rated `rating` beats a side rated `opponent`.
export function expectedResult(rating: number, opponent: number): number {
  return 1 / (1 + 10 ** ((opponent - rating) / 400));
}

// result: 1 = won, 0.5 = draw, 0 = lost. Returns the (whole-number) rating change.
export function ratingChange(teamRating: number, opponentRating: number, result: 0 | 0.5 | 1): number {
  return Math.round(RATING_K * (result - expectedResult(teamRating, opponentRating)));
}

export const averageRating = (ratings: number[]) =>
  ratings.length === 0 ? START_RATING : ratings.reduce((sum, rating) => sum + rating, 0) / ratings.length;
