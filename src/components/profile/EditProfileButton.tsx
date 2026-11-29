"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { Pencil } from "lucide-react";
import { AvatarPicker, saveAvatarChoice, type AvatarChoice } from "@/components/avatar/AvatarPicker";
import { ERROR_TEXT, INPUT, LABEL, PRIMARY_BUTTON } from "@/components/formStyles";
import type { AvatarRef } from "@/lib/avatars/mascots";
import { updateUser } from "@/lib/auth-client";
import { USERNAME_HINT, USERNAME_RULES, usernameErrorMessage } from "@/lib/username";

// "Edit profile" on /profile (D-037): change your picture (a mascot or your own upload) and your username,
// in a popup in the middle of the screen. Esc or Cancel closes it without saving.
export function EditProfileButton({ avatar, username }: { avatar: AvatarRef | null; username: string | null }) {
  const router = useRouter();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [choice, setChoice] = useState<AvatarChoice | null>(avatar);
  const [name, setName] = useState(username ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const firstFieldRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLFormElement>(null);
  const openerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    // With a mouse, start in the username field. On touch screens focus the popup itself: focusing the field would
    // pop the keyboard up straight away, before the player even chose to type (they tap the field for that).
    if (window.matchMedia("(pointer: fine)").matches) firstFieldRef.current?.focus();
    else dialogRef.current?.focus();
    const opener = openerRef.current;
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      opener?.focus();
    };
  }, [open]);

  function start() {
    // Each time it opens, start from what's saved now.
    setChoice(avatar);
    setName(username ?? "");
    setError(null);
    setOpen(true);
  }

  async function save() {
    setBusy(true);
    setError(null);
    try {
      const wanted = name.trim();
      if (wanted && wanted !== username) {
        // Same as choosing a username: unique (the server refuses a taken one); `name` mirrors it.
        const result = await updateUser({ username: wanted, displayUsername: wanted, name: wanted });
        if (result.error) {
          setError(usernameErrorMessage(result.error.code, result.error.message ?? "Could not save that username."));
          return;
        }
      }
      if (choice) {
        const problem = await saveAvatarChoice(choice);
        if (problem) {
          setError(problem);
          return;
        }
      }
      setOpen(false);
      router.refresh();
    } catch {
      setError("Could not reach the server. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button
        ref={openerRef}
        type="button"
        onClick={start}
        aria-haspopup="dialog"
        className="inline-flex cursor-pointer items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold text-white ring-1 ring-sky-300/50 hover:bg-sky-300/10 focus-visible:outline-2 focus-visible:outline-amber-300"
      >
        <Pencil aria-hidden="true" className="size-4" /> Edit profile
      </button>

      {open && (
        <div
          className="fixed inset-0 z-[900] grid place-items-center overflow-y-auto bg-slate-950/65 p-4 backdrop-blur-sm"
          onPointerDown={(event) => event.target === event.currentTarget && setOpen(false)}
        >
          <form
            ref={dialogRef}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-labelledby={`${id}-title`}
            onSubmit={(event) => {
              event.preventDefault();
              void save();
            }}
            className="flex w-full max-w-md flex-col gap-5 rounded-3xl border border-white/15 bg-slate-950/95 p-6 text-white shadow-2xl shadow-black/60 outline-none"
          >
            <h2 id={`${id}-title`} className="text-2xl font-bold">
              Edit profile
            </h2>
            <label className={LABEL}>
              Username
              <input
                ref={firstFieldRef}
                className={INPUT}
                value={name}
                onChange={(event) => setName(event.target.value)}
                minLength={USERNAME_RULES.min}
                maxLength={USERNAME_RULES.max}
                pattern={USERNAME_RULES.pattern.source.slice(1, -1)}
                title={USERNAME_HINT}
                autoComplete="username"
                placeholder="Pick a username"
              />
              <span className="text-xs text-white/55">{USERNAME_HINT} Other players see this name.</span>
            </label>
            <div className="flex flex-col gap-2">
              <p className="text-sm font-medium text-white/80">Your picture</p>
              <AvatarPicker value={choice} onChange={setChoice} />
            </div>
            {error && (
              <p className={ERROR_TEXT} role="alert">
                {error}
              </p>
            )}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="cursor-pointer rounded-xl px-4 py-2.5 font-semibold text-white ring-1 ring-white/30 hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
              >
                Cancel
              </button>
              <button type="submit" disabled={busy} className={PRIMARY_BUTTON}>
                {busy ? "Saving…" : "Save"}
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
