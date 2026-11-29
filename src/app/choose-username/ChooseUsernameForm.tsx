"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { AvatarPicker, saveAvatarChoice, type AvatarChoice } from "@/components/avatar/AvatarPicker";
import { updateUser } from "@/lib/auth-client";
import type { AvatarRef } from "@/lib/avatars/mascots";
import { USERNAME_HINT, USERNAME_RULES, usernameErrorMessage } from "@/lib/username";
import { ERROR_TEXT, HINT_TEXT, INPUT, LABEL, PRIMARY_BUTTON } from "@/components/formStyles";

type ChooseUsernameFormProps = {
  // Suggested starting value (e.g. the name from Google, cleaned up).
  suggestion: string;
  // Their current picture, if they already have one (it starts selected); otherwise the first mascot is.
  currentAvatar: AvatarRef | null;
  // Where to go once both are saved (already checked by safeNextPath).
  next: string;
};

// One screen for the player's name AND picture: the username field, then the mascots (or "Upload your own").
export function ChooseUsernameForm({ suggestion, currentAvatar, next }: ChooseUsernameFormProps) {
  const router = useRouter();
  const [value, setValue] = useState(suggestion);
  const [avatar, setAvatar] = useState<AvatarChoice | null>(currentAvatar ?? { kind: "mascot", id: "globo" });
  // The username already saved by an earlier press (when only the picture failed), so a retry doesn't send it again.
  const [savedUsername, setSavedUsername] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const usernameRef = useRef<HTMLInputElement>(null);

  // With a mouse, start in the username field. Not on touch screens: it would pop the keyboard up at once.
  useEffect(() => {
    if (window.matchMedia("(pointer: fine)").matches) usernameRef.current?.focus();
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!avatar) return;
    const chosen = value.trim();
    setBusy(true);
    setError(null);

    try {
      if (chosen !== savedUsername) {
        // `username` is the unique one (the server lowercases it and refuses a taken name);
        // `name` is what the leaderboard, top bar and parties show, so it mirrors the username.
        const result = await updateUser({ username: chosen, displayUsername: chosen, name: chosen });
        if (result.error) {
          setError(usernameErrorMessage(result.error.code, result.error.message ?? "Could not save that username."));
          return;
        }
        setSavedUsername(chosen);
      }
      const problem = await saveAvatarChoice(avatar);
      if (problem) {
        setError(problem);
        return;
      }
      router.push(next);
      router.refresh();
    } catch {
      setError("Could not reach the server. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    // Wide but short screens: username and mascots side by side, the button under both.
    <form onSubmit={handleSubmit} className="flex w-full flex-col gap-5 short-wide:grid short-wide:grid-cols-2 short-wide:gap-x-5 short-wide:gap-y-2.5">
      <label className={LABEL}>
        Username
        <input
          ref={usernameRef}
          className={INPUT}
          value={value}
          onChange={(event) => setValue(event.target.value)}
          required
          minLength={USERNAME_RULES.min}
          maxLength={USERNAME_RULES.max}
          pattern={USERNAME_RULES.pattern.source.slice(1, -1)}
          title={USERNAME_HINT}
          autoComplete="username"
          aria-describedby="username-hint"
        />
        <span id="username-hint" className="text-xs text-white/55">
          {USERNAME_HINT} Shown on the leaderboard and in parties.
        </span>
      </label>

      <div className="flex flex-col gap-1.5">
        <p className="text-sm font-medium text-white/80">Your mascot</p>
        <AvatarPicker value={avatar} onChange={setAvatar} />
      </div>

      {error && (
        <p className={`${ERROR_TEXT} short-wide:col-span-2`} role="alert">
          {error}
        </p>
      )}

      <button className={`${PRIMARY_BUTTON} short-wide:col-span-2`} type="submit" disabled={busy || !avatar}>
        {busy ? "Saving…" : "Save and continue"}
      </button>
      <p className={`${HINT_TEXT} short-wide:col-span-2 short-wide:text-center short-wide:text-xs`}>
        Usernames are unique: nobody else can use yours. You can change your picture any time in your profile.
      </p>
    </form>
  );
}
