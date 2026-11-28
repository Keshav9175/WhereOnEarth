// Uploaded profile pictures (D-037): the browser shrinks the photo to a small square first (see
// src/components/avatar/resizeImage.ts); the SERVER checks it again here, because anyone can send anything.
// Only small PNG / JPEG / WebP pictures are accepted, and the bytes must really be that kind of picture
// (checked by their first bytes — the "magic number"), so nothing else can be stored or served as a picture.
// SVG uploads are refused: an SVG can carry scripts.

export const AVATAR_PIXELS = 128; // the square size the browser shrinks pictures to
export const AVATAR_MAX_BYTES = 40_000; // ~40 KB: plenty for a 128×128 WebP or JPEG

export const AVATAR_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;
export type AvatarMimeType = (typeof AVATAR_TYPES)[number];

const startsWith = (bytes: Uint8Array, signature: number[], offset = 0) =>
  signature.every((byte, index) => bytes[offset + index] === byte);

// What kind of picture these bytes really are (or null).
export function sniffImageType(bytes: Uint8Array): AvatarMimeType | null {
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return "image/jpeg";
  // "RIFF" .... "WEBP"
  if (startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) && startsWith(bytes, [0x57, 0x45, 0x42, 0x50], 8)) return "image/webp";
  return null;
}

export type ParsedAvatar = { ok: true; mimeType: AvatarMimeType; bytes: Buffer } | { ok: false; error: string };

// "data:image/webp;base64,…" from the browser → checked picture bytes.
export function parseAvatarDataUrl(dataUrl: string): ParsedAvatar {
  const match = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(dataUrl);
  if (!match) return { ok: false, error: "Upload a PNG, JPEG or WebP picture." };
  const bytes = Buffer.from(match[2], "base64");
  if (bytes.length === 0) return { ok: false, error: "That picture is empty." };
  if (bytes.length > AVATAR_MAX_BYTES) return { ok: false, error: "That picture is too big (40 KB at most)." };
  const actual = sniffImageType(bytes);
  if (!actual || actual !== match[1]) return { ok: false, error: "That file isn't a real PNG, JPEG or WebP picture." };
  return { ok: true, mimeType: actual, bytes };
}
