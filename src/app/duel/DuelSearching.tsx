"use client";

import { useEffect, useState } from "react";
import { Radar, Users, X } from "lucide-react";
import { GLASS_BUTTON, GLASS_CARD, GLASS_CHIP } from "@/components/ui/glass";
import { modeLabel, playersNeeded } from "./duelUi";
import type { QueueInfo } from "./useDuelSocket";

function useElapsed(since: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const seconds = Math.max(0, Math.floor((now - since) / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

// While the server looks for opponents (and, in 2 vs 2, a teammate).
export function DuelSearching({ queue, onCancel, onInvite }: { queue: QueueInfo; onCancel: () => void; onInvite: () => void }) {
  const elapsed = useElapsed(queue.since);
  // Searching with your teammate ("Play again together"): only the two opponents are missing.
  const others = playersNeeded(queue.mode) - (queue.partner ? 2 : 1);

  return (
    <div className="grid flex-1 place-items-center px-3 py-4 sm:p-6">
      <div className={`${GLASS_CARD} flex w-full max-w-md flex-col items-center gap-5 p-7 text-center`} aria-live="polite">
        <div className="relative grid size-28 place-items-center">
          <span aria-hidden="true" className="absolute inset-0 animate-ping rounded-full bg-sky-400/25 motion-reduce:animate-none" />
          <span aria-hidden="true" className="absolute inset-3 rounded-full border border-sky-300/40" />
          <Radar aria-hidden="true" className="relative size-12 text-sky-300" />
        </div>
        <div>
          <p className="text-sm font-semibold tracking-wider text-white/60 uppercase">
            {modeLabel(queue.mode)} · {queue.ranked ? "Ranked" : "Unranked"}
          </p>
          <h1 className="mt-1 text-2xl font-bold">
            {queue.partner ? "Looking for opponents…" : `Looking for ${others === 1 ? "an opponent" : `${others} players`}…`}
          </h1>
          {queue.partner && (
            <p className="mt-1 flex items-center justify-center gap-1.5 text-white/80">
              <Users aria-hidden="true" className="size-4 shrink-0 text-sky-300" />
              <span className="truncate">
                With your teammate <strong className="text-white">{queue.partner}</strong>
              </span>
            </p>
          )}
          <p className="mt-1 font-mono text-3xl font-bold tabular-nums">{elapsed}</p>
        </div>
        <div className="flex flex-wrap justify-center gap-2 text-sm">
          <span className={GLASS_CHIP}>
            {queue.searching} {queue.searching === 1 ? "player" : "players"} searching
          </span>
          {queue.rating !== null && <span className={GLASS_CHIP}>Your rating {queue.rating}</span>}
        </div>
        <button type="button" onClick={onCancel} className={GLASS_BUTTON}>
          <X aria-hidden="true" className="size-4" /> Cancel
        </button>
        <p className="text-sm text-white/60">
          Nobody around?{" "}
          <button type="button" onClick={onInvite} className="cursor-pointer font-semibold text-sky-300 hover:underline">
            Invite {queue.mode === "1v1" ? "a friend" : "friends"} with a code
          </button>
          {queue.ranked && " (friendly duels are unranked)"}
        </p>
      </div>
    </div>
  );
}
