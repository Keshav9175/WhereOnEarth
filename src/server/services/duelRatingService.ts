import { averageRating, ratingChange, START_RATING, type DuelMode, type Team } from "@/lib/duel/rules";
import type { RatingChange } from "@/lib/duel/protocol";
import { connectToDatabase } from "../db";
import { DuelRatingModel } from "../models/DuelRating";

// Reading and updating ranked duel ratings. The maths lives in src/lib/duel/rules.ts (tested); this file
// only loads and saves.

// A player's current rating in a mode (START_RATING if they never played it).
export async function getDuelRating(userId: string, mode: DuelMode): Promise<number> {
  await connectToDatabase();
  const saved = await DuelRatingModel.findOne({ userId, mode }, { rating: 1 }).lean();
  return saved?.rating ?? START_RATING;
}

type RatedPlayer = { id: string; userId: string | null; rating: number | null; team: Team };

// After a ranked duel: everyone's new rating, saved, returned by player id for the final screen.
// Each player moves by their TEAM's change (team strength = average rating), so teammates move together.
// A player who left early still counts — leaving a ranked duel is a loss.
export async function applyDuelResult(
  mode: DuelMode,
  players: RatedPlayer[],
  winner: Team | "draw",
): Promise<Record<string, RatingChange>> {
  await connectToDatabase();
  const teamRating = (team: Team) =>
    averageRating(players.filter((player) => player.team === team).map((player) => player.rating ?? START_RATING));
  const resultFor = (team: Team): 0 | 0.5 | 1 => (winner === "draw" ? 0.5 : winner === team ? 1 : 0);

  const changes: Record<string, RatingChange> = {};
  for (const player of players) {
    if (!player.userId) continue; // ranked duels only admit signed-in players, but stay safe
    const opponent: Team = player.team === "a" ? "b" : "a";
    const result = resultFor(player.team);
    const before = player.rating ?? START_RATING;
    const after = Math.max(0, before + ratingChange(teamRating(player.team), teamRating(opponent), result));
    await DuelRatingModel.updateOne(
      { userId: player.userId, mode },
      {
        $set: { rating: after },
        $inc: { wins: result === 1 ? 1 : 0, losses: result === 0 ? 1 : 0, draws: result === 0.5 ? 1 : 0 },
      },
      { upsert: true },
    );
    changes[player.id] = { before, after };
  }
  return changes;
}
