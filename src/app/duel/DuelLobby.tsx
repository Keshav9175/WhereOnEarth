"use client";

import { useState } from "react";
import { ArrowLeftRight, Check, Copy, Crown, LoaderCircle, LogOut, Play } from "lucide-react";
import { ERROR_TEXT } from "@/components/formStyles";
import { GLASS_BUTTON, GLASS_CARD, GLASS_CHIP, GLASS_PRIMARY_BUTTON, GLASS_SECTION } from "@/components/ui/glass";
import type { DuelClientMessage, DuelPlayer, DuelView } from "@/lib/duel/protocol";
import { TEAM_SIZE } from "@/lib/duel/rules";
import { displayName, duelTitle, sides, THEIR_COLOR } from "./duelUi";

function TeamColumn({ title, players, size, view, accent }: { title: string; players: DuelPlayer[]; size: number; view: DuelView; accent: string }) {
  const empty = Array.from({ length: Math.max(0, size - players.length) });
  return (
    <section className={`${GLASS_SECTION} flex flex-col gap-2 p-3`} aria-label={title}>
      <h2 className="flex items-center gap-2 text-sm font-bold tracking-wide text-white/80 uppercase">
        <span aria-hidden="true" className="size-2.5 rounded-full" style={{ background: accent }} /> {title}
      </h2>
      {players.map((player) => (
        <p key={player.id} className={`flex items-center gap-2 rounded-xl bg-white/[0.06] px-3 py-2 font-semibold ${player.connected ? "" : "opacity-50"}`}>
          <span className="truncate">{displayName(view, player)}</span>
          {player.id === view.hostId && <Crown aria-label="Created the duel" className="size-4 shrink-0 text-amber-300" />}
        </p>
      ))}
      {empty.map((_, index) => (
        <p key={index} className="rounded-xl border border-dashed border-white/20 px-3 py-2 text-white/45">
          Waiting for a player…
        </p>
      ))}
    </section>
  );
}

// A private duel before it starts: share the code, sort the teams, and (creator only) start.
export function DuelLobby({ view, send, onLeave, error }: { view: DuelView; send: (message: DuelClientMessage) => void; onLeave: () => void; error: string | null }) {
  const [copied, setCopied] = useState(false);
  const [starting, setStarting] = useState(false);
  const size = TEAM_SIZE[view.mode];
  const { ourPlayers, theirPlayers } = sides(view);
  const full = view.players.length === size * 2;
  const isHost = view.you === view.hostId;
  const missing = size * 2 - view.players.length;

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/duel?code=${view.code}`);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard blocked: the code is on screen anyway.
    }
  }

  return (
    <div className="grid flex-1 place-items-center px-3 py-4 sm:p-6">
      <div className={`${GLASS_CARD} flex w-full max-w-xl flex-col gap-5 p-5 sm:p-7`}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-sm font-semibold tracking-wider text-white/60 uppercase">{duelTitle(view)}</p>
            <h1 className="text-2xl font-bold">Waiting room</h1>
          </div>
          <button type="button" onClick={onLeave} className={GLASS_BUTTON}>
            <LogOut aria-hidden="true" className="size-4" /> Leave
          </button>
        </div>

        <div className={`${GLASS_SECTION} flex flex-col items-center gap-2 p-4 text-center`}>
          <p className="text-sm text-white/70">Friends join with this code</p>
          <p className="font-mono text-4xl font-bold tracking-[0.3em] tabular-nums">{view.code}</p>
          <button type="button" onClick={copyLink} className={`${GLASS_CHIP} cursor-pointer text-sm hover:bg-white/20`}>
            {copied ? <Check aria-hidden="true" className="size-3.5" /> : <Copy aria-hidden="true" className="size-3.5" />}
            {copied ? "Link copied" : "Copy invite link"}
          </button>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <TeamColumn title="Your team" players={ourPlayers} size={size} view={view} accent="#2563eb" />
          <TeamColumn title="Opponents" players={theirPlayers} size={size} view={view} accent={THEIR_COLOR} />
        </div>

        {view.mode === "2v2" && (
          <button type="button" onClick={() => send({ type: "switchTeam" })} className={GLASS_BUTTON}>
            <ArrowLeftRight aria-hidden="true" className="size-4" /> Switch team
          </button>
        )}

        {isHost ? (
          <button
            type="button"
            disabled={!full || starting}
            onClick={() => {
              setStarting(true);
              send({ type: "start" });
              window.setTimeout(() => setStarting(false), 8000);
            }}
            className={`${GLASS_PRIMARY_BUTTON} py-3 text-lg`}
          >
            {starting ? <LoaderCircle aria-hidden="true" className="size-5 animate-spin" /> : <Play aria-hidden="true" className="size-5" />}
            {full ? "Start duel" : `Waiting for ${missing} more`}
          </button>
        ) : (
          <p className="text-center text-white/70" aria-live="polite">
            {full ? "Ready! Waiting for the creator to start…" : `Waiting for ${missing} more ${missing === 1 ? "player" : "players"}…`}
          </p>
        )}

        {error && (
          <p className={ERROR_TEXT} role="alert">
            {error}
          </p>
        )}
      </div>
    </div>
  );
}
