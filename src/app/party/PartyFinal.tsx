"use client";

import { useEffect, useState } from "react";
import { LoaderCircle, LogOut, RotateCcw, WifiOff } from "lucide-react";
import { MAX_SCORE } from "@/lib/game/scoring";
import { PIN_BADGE, PIN_BODY_PATH, PIN_VIEWBOX } from "@/lib/map/pinSvg";
import type { ClientMessage, PartyView } from "@/lib/party/protocol";
import { finalHeadline, playerRecords, rankPlayers, type PlayerRecord } from "@/lib/party/standings";
import { PRIMARY_BUTTON, QUIET_BUTTON } from "../play/gameStyles";
import { settingsLine } from "./settingsText";

const km = (value: number) => `${Math.round(value).toLocaleString()} km`;

// "2 rounds won · avg 1,840 km" — the facts behind a player's total (short, so it fits a phone).
function recordLine(record: PlayerRecord | undefined) {
  if (!record || record.averageKm === null) return "No guesses";
  const won = record.roundsWon === 0 ? null : `${record.roundsWon} ${record.roundsWon === 1 ? "round" : "rounds"} won`;
  return [won, `avg ${km(record.averageKm)}`].filter(Boolean).join(" · ");
}

// The same pin the player has on the map (pinSvg.ts), so this list doubles as the map's legend.
function PlayerPin({ color, name, className = "h-8" }: { color: string; name: string; className?: string }) {
  return (
    <svg aria-hidden="true" viewBox={PIN_VIEWBOX} className={`w-auto shrink-0 overflow-visible ${className}`}>
      <path d={PIN_BODY_PATH} fill={color} />
      <circle cx={PIN_BADGE.x} cy={PIN_BADGE.y} r={PIN_BADGE.r} fill="white" />
      <text
        x={PIN_BADGE.x}
        y={PIN_BADGE.y}
        textAnchor="middle"
        dominantBaseline="central"
        fontSize={14}
        fontWeight={800}
        fill={color}
      >
        {name.charAt(0).toUpperCase()}
      </text>
    </svg>
  );
}

type PartyFinalProps = {
  view: PartyView;
  send: (message: ClientMessage) => void;
  onLeave: () => void;
  online: boolean;
  starting: boolean; // the host pressed Play again and the server is picking the places
};

// The end of a party game, in the same "printed scorecard" style as the single-player results (GameSummary):
// type, thin rules and one accent colour. Who won and by how much, what the next game will be, the host's
// Play again / Change, then everyone's result. It sits over the map of every round: a panel on the right on
// wide screens and landscape phones (the map keeps its pins clear of it), a sheet under the map otherwise.
export function PartyFinal({ view, send, onLeave, online, starting }: PartyFinalProps) {
  const isHost = view.you === view.hostId;
  const host = view.players.find((player) => player.id === view.hostId);
  const maxScore = MAX_SCORE * view.totalRounds;
  const standings = rankPlayers(view.players);
  const records = playerRecords(view.history);
  const { title, detail } = finalHeadline(standings, view.you, view.totalRounds);
  const soleWinner = standings.filter((standing) => standing.place === 1).length === 1 ? standings[0]?.player : undefined;

  // The host leaving ends the party for everyone: the first click asks, the second leaves.
  const endsParty = isHost && view.players.length > 1;
  const [confirmLeave, setConfirmLeave] = useState(false);
  useEffect(() => {
    if (!confirmLeave) return;
    const timer = window.setTimeout(() => setConfirmLeave(false), 4000);
    return () => window.clearTimeout(timer);
  }, [confirmLeave]);

  return (
    <section
      aria-labelledby="final-title"
      // mobile-party-final: phones in landscape get the side panel too (globals.css).
      className="mobile-party-final absolute inset-x-0 top-[42%] bottom-0 z-20 flex flex-col gap-6 overflow-y-auto rounded-t-2xl border-t border-white/10 bg-[#061a3d] px-6 pt-6 pb-7 text-white shadow-[0_-12px_32px_-8px_rgba(0,0,0,0.5)] [scrollbar-color:rgb(255_255_255/0.2)_transparent] [scrollbar-width:thin] selection:bg-sky-400/30 md:top-0 md:right-4 md:bottom-0 md:left-auto md:my-auto md:h-fit md:max-h-[calc(100%-2rem)] md:w-[24rem] md:rounded-2xl md:border md:shadow-[0_24px_48px_-12px_rgba(0,0,0,0.6)] lg:w-[26rem]"
    >
      {/* Who won, and by how much */}
      <header className="flex items-start gap-3" aria-live="polite">
        {soleWinner && <PlayerPin color={soleWinner.color} name={soleWinner.name} className="mt-0.5 h-11" />}
        <div className="min-w-0">
          <h2 id="final-title" className="text-3xl leading-tight font-extrabold tracking-tight text-balance break-words">
            {title}
          </h2>
          {detail && <p className="mt-1 text-white/70">{detail}</p>}
        </div>
      </header>

      {/* What "Play again" will play, and the actions */}
      <div className="flex flex-col gap-3">
        <p className="flex items-baseline justify-between gap-4 text-sm">
          <span className="text-white/70">
            <span className="font-semibold text-white">Next game:</span> {settingsLine(view.settings)}
          </span>
          {isHost && (
            <button
              type="button"
              onClick={() => send({ type: "backToLobby" })}
              disabled={!online || starting}
              className="shrink-0 cursor-pointer rounded font-semibold text-sky-300 underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:cursor-not-allowed disabled:opacity-50"
            >
              Change
            </button>
          )}
        </p>

        <div className="flex gap-3">
          {isHost ? (
            <button
              type="button"
              onClick={() => send({ type: "start" })}
              disabled={!online || starting}
              aria-busy={starting}
              className={`${PRIMARY_BUTTON} flex-1`}
            >
              {starting || !online ? (
                <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
              ) : (
                <RotateCcw aria-hidden="true" className="size-4" />
              )}
              {starting ? "Picking the places…" : !online ? "Reconnecting…" : "Play again"}
            </button>
          ) : (
            <p className="flex flex-1 items-center gap-2 text-sm text-white/70" aria-live="polite">
              {host && !host.connected ? (
                <>
                  <WifiOff aria-hidden="true" className="size-4 shrink-0" />
                  {host.name} lost connection. Waiting for them to come back.
                </>
              ) : (
                <>Waiting for {host?.name ?? "the host"} to start the next game.</>
              )}
            </p>
          )}
          <button
            type="button"
            onClick={() => (endsParty && !confirmLeave ? setConfirmLeave(true) : onLeave())}
            className={`${QUIET_BUTTON} shrink-0 ${confirmLeave ? "text-rose-200 ring-rose-400/70 hover:bg-rose-500/15" : ""}`}
          >
            <LogOut aria-hidden="true" className="size-4" />
            {confirmLeave ? "End party?" : "Leave"}
          </button>
        </div>
        {confirmLeave && (
          <p className="text-sm text-rose-200" role="status">
            Leaving ends the party for everyone. Click again to confirm.
          </p>
        )}
      </div>

      {/* Everyone's result: place, their map pin, name, what they did, total, and a rule towards the best score */}
      <div>
        <h3 className="pb-2 font-bold">Standings</h3>
        <ol className="border-t border-white/10">
          {standings.map(({ player, place }) => {
            const isYou = player.id === view.you;
            const percent = maxScore > 0 ? Math.min(100, (player.score / maxScore) * 100) : 0;
            return (
              <li
                key={player.id}
                className={`grid grid-cols-[1.25rem_auto_minmax(0,1fr)_auto] items-center gap-x-3 border-b border-white/10 px-2 py-3 ${
                  isYou ? "bg-sky-400/10" : ""
                } ${player.connected ? "" : "opacity-60"}`}
              >
                <span className={`text-sm tabular-nums ${place === 1 ? "font-bold text-sky-300" : "text-white/60"}`}>
                  {place}
                  <span className="sr-only">{place === 1 ? "st" : place === 2 ? "nd" : place === 3 ? "rd" : "th"} place</span>
                </span>
                <PlayerPin color={player.color} name={player.name} />
                <span className="min-w-0">
                  <span className="block truncate font-semibold" title={player.name}>
                    {player.name}
                    {isYou && <span className="font-normal text-white/55"> (you)</span>}
                  </span>
                  <span className="block truncate text-sm text-white/55">{recordLine(records.get(player.id))}</span>
                </span>
                <span className="text-right font-bold tabular-nums">{player.score.toLocaleString()}</span>
                <span aria-hidden="true" className="col-start-3 col-end-5 mt-2 block h-px bg-white/10">
                  <span className="block h-px bg-sky-400" style={{ width: `${percent}%` }} />
                </span>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
