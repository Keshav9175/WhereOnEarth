"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowLeft } from "lucide-react";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";

const ROUND_BUTTON =
  "pointer-events-auto grid size-11 cursor-pointer place-items-center rounded-2xl border border-white/15 bg-slate-950/60 text-white shadow-xl backdrop-blur-md hover:bg-slate-900/80 focus-visible:outline-2 focus-visible:outline-amber-300";

type ExitGameButtonProps = {
  // While a round is being played, leaving asks for confirmation (an accidental click mustn't lose it).
  inProgress: boolean;
};

// The "back" button in the game's top-left corner. While a round is played it asks first, in a popup in the
// middle of the screen (the same one duels and parties use); once the round is over it goes straight home.
export function ExitGameButton({ inProgress }: ExitGameButtonProps) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);

  if (!inProgress) {
    return (
      <Link href="/" aria-label="Back to home" className={ROUND_BUTTON}>
        <ArrowLeft aria-hidden="true" className="size-5" />
      </Link>
    );
  }

  return (
    <>
      <button type="button" aria-label="Leave the game" aria-haspopup="dialog" onClick={() => setConfirming(true)} className={ROUND_BUTTON}>
        <ArrowLeft aria-hidden="true" className="size-5" />
      </button>
      <ConfirmDialog
        open={confirming}
        title="Leave this game?"
        message="This game won't be finished or count for the leaderboard."
        confirmLabel="Leave"
        onConfirm={() => router.push("/")}
        onCancel={() => setConfirming(false)}
      />
    </>
  );
}
