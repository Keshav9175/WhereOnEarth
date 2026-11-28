"use client";

import { useId, useRef, useState } from "react";
import { Check, ImagePlus, LoaderCircle } from "lucide-react";
import { avatarSrc, MASCOTS, mascotDataUrl, type AvatarRef } from "@/lib/avatars/mascots";
import { resizeImageFile } from "./resizeImage";

// What the player has picked in the picker: a mascot, a NEW upload (not saved yet), or their current uploaded
// picture (unchanged).
// (A saved AvatarRef is already a valid choice: "mascot" or "image".)
export type AvatarChoice = AvatarRef | { kind: "upload"; dataUrl: string };

// Saves the choice (PUT /api/me/avatar). Returns an error message, or null when saved.
export async function saveAvatarChoice(choice: AvatarChoice): Promise<string | null> {
  if (choice.kind === "image") return null; // their current picture: nothing to change
  try {
    const response = await fetch("/api/me/avatar", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(choice.kind === "mascot" ? { mascot: choice.id } : { image: choice.dataUrl }),
    });
    if (response.ok) return null;
    const body = (await response.json().catch(() => ({}))) as { error?: string };
    return body.error ?? "Could not save your picture.";
  } catch {
    return "Could not reach the server. Please try again.";
  }
}

const TILE =
  "relative grid aspect-square cursor-pointer place-items-center overflow-hidden rounded-2xl border-2 bg-white/5 transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white";

// The three mascots + "Upload your own" (shrunk in the browser to 128×128, ≤ 40 KB). A radio group: one choice.
export function AvatarPicker({ value, onChange }: { value: AvatarChoice | null; onChange: (choice: AvatarChoice) => void }) {
  const id = useId();
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ownPicture = value?.kind === "upload" ? value.dataUrl : value?.kind === "image" ? avatarSrc(value) : null;

  async function onFile(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      onChange({ kind: "upload", dataUrl: await resizeImageFile(file) });
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Could not use that picture.");
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = ""; // choosing the same file again still works
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <div role="radiogroup" aria-label="Your picture" className="grid grid-cols-4 gap-2.5">
        {MASCOTS.map((mascot) => {
          const selected = value?.kind === "mascot" && value.id === mascot.id;
          return (
            <button
              key={mascot.id}
              type="button"
              role="radio"
              aria-checked={selected}
              aria-label={mascot.name}
              title={mascot.name}
              onClick={() => onChange({ kind: "mascot", id: mascot.id })}
              className={`${TILE} ${selected ? "border-sky-400 bg-sky-400/15" : "border-white/10 hover:border-white/35"}`}
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- inline SVG data URL */}
              <img src={mascotDataUrl(mascot.id)} alt="" className="size-[82%] rounded-full" />
              {selected && <Check aria-hidden="true" className="absolute top-1.5 right-1.5 size-4 rounded-full bg-sky-400 p-0.5 text-slate-950" />}
            </button>
          );
        })}
        <button
          type="button"
          role="radio"
          aria-checked={ownPicture !== null}
          aria-label="Upload your own picture"
          title="Upload your own picture"
          onClick={() => fileRef.current?.click()}
          className={`${TILE} ${ownPicture ? "border-sky-400 bg-sky-400/15" : "border-dashed border-white/25 hover:border-white/45"}`}
        >
          {busy ? (
            <LoaderCircle aria-hidden="true" className="size-6 animate-spin text-sky-300" />
          ) : ownPicture ? (
            // eslint-disable-next-line @next/next/no-img-element -- local preview / our own API image
            <img src={ownPicture} alt="" className="size-[82%] rounded-full object-cover" />
          ) : (
            <span className="flex flex-col items-center gap-1 text-xs font-semibold text-white/75">
              <ImagePlus aria-hidden="true" className="size-6" />
              Upload
            </span>
          )}
          {ownPicture && !busy && <Check aria-hidden="true" className="absolute top-1.5 right-1.5 size-4 rounded-full bg-sky-400 p-0.5 text-slate-950" />}
        </button>
      </div>
      <input
        ref={fileRef}
        id={`${id}-file`}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="sr-only"
        tabIndex={-1}
        onChange={(event) => void onFile(event.target.files?.[0])}
      />
      <p className="text-xs text-white/55">Your own picture: PNG, JPEG or WebP. We shrink it to a small 128 × 128 square.</p>
      {error && (
        <p className="rounded-lg bg-rose-500/15 px-3 py-2 text-sm text-rose-200" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
