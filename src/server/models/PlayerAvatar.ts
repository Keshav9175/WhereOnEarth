import { Schema, model, models, type InferSchemaType, type Model } from "mongoose";
import { AVATAR_TYPES } from "@/lib/avatars/avatarImage";
import { MASCOT_IDS } from "@/lib/avatars/mascots";

// A signed-in player's picture (D-037): one of the mascots, or a small uploaded picture (≤ 40 KB, checked in
// src/lib/avatars/avatarImage.ts). Kept apart from Better Auth's user record, whose `image` field any player
// could set to anything through its update-user endpoint — this one is only written by our checked API route.
const playerAvatarSchema = new Schema(
  {
    userId: { type: String, required: true, unique: true },
    kind: { type: String, enum: ["mascot", "image"], required: true },
    mascot: { type: String, enum: [...MASCOT_IDS, null], default: null },
    image: { type: Buffer, default: null },
    mimeType: { type: String, enum: [...AVATAR_TYPES, null], default: null },
  },
  { timestamps: true },
);

export type PlayerAvatar = InferSchemaType<typeof playerAvatarSchema>;

// Reuse the model if it already exists (Next.js reloads files during development).
export const PlayerAvatarModel: Model<PlayerAvatar> =
  (models.PlayerAvatar as Model<PlayerAvatar> | undefined) ?? model<PlayerAvatar>("PlayerAvatar", playerAvatarSchema);
