import { connection } from "next/server";
import { getAvatarImage } from "@/server/services/avatarService";

// GET /api/avatars/<userId>?v=… — a player's uploaded picture (D-037), shown on profiles and on map pins.
// Only pictures that passed the upload check are stored (PNG / JPEG / WebP, ≤ 40 KB). `nosniff` + a strict
// Content-Security-Policy make sure the browser only ever treats the bytes as a picture. The address changes
// (`?v=`) when the picture does, so a long browser cache is safe.
export async function GET(_request: Request, { params }: { params: Promise<{ userId: string }> }) {
  await connection();
  const { userId } = await params;
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(userId)) return new Response("Not found", { status: 404 });

  try {
    const image = await getAvatarImage(userId);
    if (!image) return new Response("Not found", { status: 404 });
    return new Response(new Uint8Array(image.bytes), {
      headers: {
        "Content-Type": image.mimeType,
        "Content-Length": String(image.bytes.length),
        "Cache-Control": "public, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'",
      },
    });
  } catch (error) {
    console.error("Failed to load avatar image:", error);
    return new Response("Error", { status: 500 });
  }
}
