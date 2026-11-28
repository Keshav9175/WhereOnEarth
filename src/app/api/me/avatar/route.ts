import { connection } from "next/server";
import { z } from "zod";
import { AVATAR_MAX_BYTES, parseAvatarDataUrl } from "@/lib/avatars/avatarImage";
import { MASCOT_IDS } from "@/lib/avatars/mascots";
import { getAvatar, saveImage, saveMascot } from "@/server/services/avatarService";
import { getCurrentUser } from "@/server/session";

// GET /api/me/avatar — the signed-in player's picture ({ avatar: null } when they haven't picked one).
// PUT /api/me/avatar — pick a mascot { "mascot": "globo" } or upload { "image": "data:image/webp;base64,…" }.
// The upload is checked here on the server (type, real bytes, ≤ 40 KB): never trust the browser (D-037).

const putSchema = z.union([
  z.object({ mascot: z.enum(MASCOT_IDS) }).strict(),
  // base64 makes the text ~4/3 the size of the bytes; anything longer can't be a valid picture anyway.
  z.object({ image: z.string().max(Math.ceil((AVATAR_MAX_BYTES * 4) / 3) + 100) }).strict(),
]);

export async function GET(request: Request) {
  await connection();
  try {
    const user = await getCurrentUser(request);
    if (!user) return Response.json({ error: "You must be signed in." }, { status: 401 });
    return Response.json({ avatar: await getAvatar(user.id) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Failed to load avatar:", error);
    return Response.json({ error: "Could not load your picture." }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  await connection();
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "The request body must be valid JSON." }, { status: 400 });
  }
  const parsed = putSchema.safeParse(body);
  if (!parsed.success) return Response.json({ error: "Pick a mascot or upload a small picture." }, { status: 400 });

  try {
    const user = await getCurrentUser(request);
    if (!user) return Response.json({ error: "You must be signed in." }, { status: 401 });

    if ("mascot" in parsed.data) {
      return Response.json({ avatar: await saveMascot(user.id, parsed.data.mascot) });
    }
    const image = parseAvatarDataUrl(parsed.data.image);
    if (!image.ok) return Response.json({ error: image.error }, { status: 400 });
    return Response.json({ avatar: await saveImage(user.id, image.mimeType, image.bytes) });
  } catch (error) {
    console.error("Failed to save avatar:", error);
    return Response.json({ error: "Could not save your picture. Please try again." }, { status: 500 });
  }
}
