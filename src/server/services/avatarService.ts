import type { AvatarMimeType } from "@/lib/avatars/avatarImage";
import { isMascotId, type AvatarRef, type MascotId } from "@/lib/avatars/mascots";
import { connectToDatabase } from "@/server/db";
import { PlayerAvatarModel } from "@/server/models/PlayerAvatar";

// Reading and saving players' pictures (D-037). Uploaded pictures are served by GET /api/avatars/<userId>;
// `?v=` changes whenever the picture does, so browsers may keep each version for a long time.

type AvatarRow = { userId: string; kind: string; mascot?: string | null; updatedAt?: Date };

function toRef(row: AvatarRow): AvatarRef | null {
  if (row.kind === "mascot" && isMascotId(row.mascot)) return { kind: "mascot", id: row.mascot };
  if (row.kind === "image") {
    return { kind: "image", url: `/api/avatars/${encodeURIComponent(row.userId)}?v=${row.updatedAt?.getTime() ?? 0}` };
  }
  return null;
}

// Without the picture bytes: just what to show.
const REF_FIELDS = { userId: 1, kind: 1, mascot: 1, updatedAt: 1 } as const;

export async function getAvatar(userId: string): Promise<AvatarRef | null> {
  await connectToDatabase();
  const row = await PlayerAvatarModel.findOne({ userId }, REF_FIELDS).lean<AvatarRow>();
  return row ? toRef(row) : null;
}

export async function getAvatars(userIds: string[]): Promise<Map<string, AvatarRef>> {
  const found = new Map<string, AvatarRef>();
  if (userIds.length === 0) return found;
  await connectToDatabase();
  const rows = await PlayerAvatarModel.find({ userId: { $in: userIds } }, REF_FIELDS).lean<AvatarRow[]>();
  for (const row of rows) {
    const ref = toRef(row);
    if (ref) found.set(row.userId, ref);
  }
  return found;
}

export async function saveMascot(userId: string, mascot: MascotId): Promise<AvatarRef | null> {
  await connectToDatabase();
  await PlayerAvatarModel.updateOne(
    { userId },
    { $set: { kind: "mascot", mascot, image: null, mimeType: null } },
    { upsert: true },
  );
  return getAvatar(userId);
}

// `bytes` must already be checked by parseAvatarDataUrl (type and size).
export async function saveImage(userId: string, mimeType: AvatarMimeType, bytes: Buffer): Promise<AvatarRef | null> {
  await connectToDatabase();
  await PlayerAvatarModel.updateOne(
    { userId },
    { $set: { kind: "image", mascot: null, image: bytes, mimeType } },
    { upsert: true },
  );
  return getAvatar(userId);
}

export async function getAvatarImage(userId: string): Promise<{ mimeType: string; bytes: Buffer } | null> {
  await connectToDatabase();
  const row = await PlayerAvatarModel.findOne({ userId, kind: "image" }, { image: 1, mimeType: 1 }).lean<{
    image?: { buffer?: ArrayBufferLike } | Buffer | null;
    mimeType?: string | null;
  }>();
  if (!row?.image || !row.mimeType) return null;
  // .lean() returns MongoDB's Binary wrapper; turn it back into plain bytes.
  const raw = row.image as unknown as { buffer?: ArrayBufferLike } | Buffer;
  const bytes = Buffer.isBuffer(raw) ? raw : Buffer.from(raw.buffer ?? new ArrayBuffer(0));
  return { mimeType: row.mimeType, bytes };
}
