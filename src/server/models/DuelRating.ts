import { Schema, model, models, type InferSchemaType, type Model } from "mongoose";
import { DUEL_MODES, START_RATING } from "@/lib/duel/rules";

// A signed-in player's ranked duel rating — one per mode (1 vs 1 and 2 vs 2 are rated separately).
// Guests have no rating: ranked duels need an account (D-034).
const duelRatingSchema = new Schema(
  {
    // Better Auth's user id (the same id stored on games).
    userId: { type: String, required: true },
    mode: { type: String, enum: DUEL_MODES, required: true },
    rating: { type: Number, required: true, default: START_RATING },
    wins: { type: Number, default: 0 },
    losses: { type: Number, default: 0 },
    draws: { type: Number, default: 0 },
  },
  { timestamps: true },
);

// One rating per player per mode; also how ratings are looked up.
duelRatingSchema.index({ userId: 1, mode: 1 }, { unique: true });

export type DuelRating = InferSchemaType<typeof duelRatingSchema>;

// Reuse the model if it already exists (Next.js reloads files during development).
export const DuelRatingModel: Model<DuelRating> =
  (models.DuelRating as Model<DuelRating> | undefined) ?? model<DuelRating>("DuelRating", duelRatingSchema);
