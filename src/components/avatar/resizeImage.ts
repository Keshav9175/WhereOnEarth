import { AVATAR_MAX_BYTES, AVATAR_PIXELS } from "@/lib/avatars/avatarImage";

// Shrinks the photo a player picked to a small square (AVATAR_PIXELS, centre-cropped) in the browser, so even
// a 5 MB phone photo uploads as a few KB. Tries WebP, then JPEG, lowering the quality until it fits under
// AVATAR_MAX_BYTES. (The server checks the result again — this is for speed, not for safety.)

const MAX_SOURCE_BYTES = 10 * 1024 * 1024; // refuse giant files before even opening them

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("That file isn't a picture we can open."));
    };
    image.src = url;
  });
}

const dataUrlBytes = (dataUrl: string) => Math.floor(((dataUrl.length - dataUrl.indexOf(",") - 1) * 3) / 4);

export async function resizeImageFile(file: File): Promise<string> {
  if (!/^image\/(png|jpeg|webp|gif)$/.test(file.type)) throw new Error("Choose a PNG, JPEG or WebP picture.");
  if (file.size > MAX_SOURCE_BYTES) throw new Error("That picture is too big (10 MB at most).");

  const image = await loadImage(file);
  const side = Math.min(image.naturalWidth, image.naturalHeight);
  if (!side) throw new Error("That picture is empty.");

  const canvas = document.createElement("canvas");
  canvas.width = AVATAR_PIXELS;
  canvas.height = AVATAR_PIXELS;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Your browser can't resize pictures.");
  context.imageSmoothingQuality = "high";
  // The biggest centred square of the photo, shrunk to AVATAR_PIXELS × AVATAR_PIXELS.
  context.drawImage(image, (image.naturalWidth - side) / 2, (image.naturalHeight - side) / 2, side, side, 0, 0, AVATAR_PIXELS, AVATAR_PIXELS);

  for (const type of ["image/webp", "image/jpeg"]) {
    for (const quality of [0.9, 0.8, 0.65, 0.5]) {
      const dataUrl = canvas.toDataURL(type, quality);
      // A browser that can't make WebP silently returns PNG: skip to JPEG then.
      if (!dataUrl.startsWith(`data:${type};`)) break;
      if (dataUrlBytes(dataUrl) <= AVATAR_MAX_BYTES) return dataUrl;
    }
  }
  throw new Error("We couldn't make that picture small enough. Try another one.");
}
