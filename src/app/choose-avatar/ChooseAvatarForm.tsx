"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { AvatarPicker, saveAvatarChoice, type AvatarChoice } from "@/components/avatar/AvatarPicker";
import { ERROR_TEXT, PRIMARY_BUTTON } from "@/components/formStyles";

// The picker plus Save; "Skip for now" keeps the letter picture (you'll be asked again next time you sign in,
// and can change it any time from your profile).
export function ChooseAvatarForm({ next }: { next: string }) {
  const router = useRouter();
  const [choice, setChoice] = useState<AvatarChoice | null>({ kind: "mascot", id: "globo" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    if (!choice) return;
    setBusy(true);
    setError(null);
    const problem = await saveAvatarChoice(choice);
    setBusy(false);
    if (problem) return setError(problem);
    router.push(next);
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-5 short-wide:gap-2.5">
      <AvatarPicker value={choice} onChange={setChoice} />
      {error && (
        <p className={ERROR_TEXT} role="alert">
          {error}
        </p>
      )}
      <button type="button" onClick={() => void save()} disabled={!choice || busy} className={PRIMARY_BUTTON}>
        {busy ? "Saving…" : "Save and continue"}
      </button>
      <Link href={next} className="text-center text-sm font-semibold text-white/65 hover:text-white">
        Skip for now
      </Link>
    </div>
  );
}
