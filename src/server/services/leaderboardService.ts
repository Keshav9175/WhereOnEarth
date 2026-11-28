import { publicUsername } from "@/lib/username";
import { connectToDatabase } from "@/server/db";
import { GameModel } from "@/server/models/Game";

export type LeaderboardEntry = {
  rank: number;
  playerName: string;
  bestScore: number;
  gamesCompleted: number;
  achievedAt: string;
};

type LeaderboardRow = {
  bestScore: number;
  gamesCompleted: number;
  achievedAt: Date;
  user: { username?: string | null; displayUsername?: string | null } | null;
};

// Top players by their single best completed game. Guest games are not ranked.
// Only the public username is shown (publicUsername) — never `name` (a Google user's real name, or any
// text the player set) and never e-mail addresses.
export async function getLeaderboard(limit: number): Promise<LeaderboardEntry[]> {
  await connectToDatabase();

  const rows = await GameModel.aggregate<LeaderboardRow>([
    // 1. Only finished games that belong to a signed-in player.
    { $match: { status: "completed", userId: { $type: "string" } } },
    // 2. Best game first (earlier finish wins a tie), so $first below picks each player's best.
    { $sort: { totalScore: -1, completedAt: 1 } },
    // 3. One row per player.
    {
      $group: {
        _id: "$userId",
        bestScore: { $first: "$totalScore" },
        achievedAt: { $first: "$completedAt" },
        gamesCompleted: { $sum: 1 },
      },
    },
    { $sort: { bestScore: -1, achievedAt: 1 } },
    { $limit: limit },
    // 4. Look up each player's name in Better Auth's `user` collection.
    {
      $lookup: {
        from: "user",
        let: { userObjectId: { $convert: { input: "$_id", to: "objectId", onError: null } } },
        pipeline: [
          { $match: { $expr: { $eq: ["$_id", "$$userObjectId"] } } },
          { $project: { _id: 0, username: 1, displayUsername: 1 } },
        ],
        as: "user",
      },
    },
    {
      $project: {
        _id: 0,
        bestScore: 1,
        gamesCompleted: 1,
        achievedAt: 1,
        user: { $first: "$user" },
      },
    },
  ]);

  return rows.map((row, index) => ({
    rank: index + 1,
    playerName: (row.user && publicUsername(row.user)) ?? "Unknown player",
    bestScore: row.bestScore,
    gamesCompleted: row.gamesCompleted,
    achievedAt: new Date(row.achievedAt).toISOString(),
  }));
}
