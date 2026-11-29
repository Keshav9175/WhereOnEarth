"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { DuelClientMessage, DuelServerMessage, DuelView } from "@/lib/duel/protocol";
import type { DuelMode } from "@/lib/duel/rules";

// Duels run on the party server (src/party/server.ts) at the path /duel (D-034).
const PARTY_URL = (process.env.NEXT_PUBLIC_PARTY_URL ?? "ws://localhost:3001").replace(/\/$/, "");
const DUEL_URL = `${PARTY_URL}/duel`;
// This tab's seat in a duel, so a refresh can rejoin. sessionStorage = per tab, gone when it closes.
const SEAT_KEY = "woe-duel-seat";

type Seat = { duelId: string; token: string };
export type DuelStatus = "connecting" | "open" | "reconnecting";
// `partner`: your teammate when you search together ("Play again together"), else null.
export type QueueInfo = { mode: DuelMode; ranked: boolean; searching: number; rating: number | null; partner: string | null; since: number };

function readSeat(): Seat | null {
  try {
    const seat = JSON.parse(sessionStorage.getItem(SEAT_KEY) ?? "null") as Partial<Seat> | null;
    return typeof seat?.duelId === "string" && typeof seat.token === "string" ? { duelId: seat.duelId, token: seat.token } : null;
  } catch {
    return null;
  }
}

function writeSeat(seat: Seat | null) {
  try {
    if (seat) sessionStorage.setItem(SEAT_KEY, JSON.stringify(seat));
    else sessionStorage.removeItem(SEAT_KEY);
  } catch {
    // Storage blocked (some private modes): a refresh just won't rejoin.
  }
}

// One live connection to the duel server. It reconnects by itself (waiting longer after each failure),
// rejoins your duel after a refresh, keeps the latest view and queue status, and works out the difference
// between your clock and the server's so round timers agree.
//
// `onReady` runs whenever the connection opens and this tab has no duel to get back into: the page uses it
// to start searching straight away (the home page's Ranked / Unranked buttons are the menu).
export function useDuelSocket({ onReady }: { onReady: () => void }) {
  const onReadyRef = useRef(onReady);
  useEffect(() => {
    onReadyRef.current = onReady;
  });
  const [view, setView] = useState<DuelView | null>(null);
  // Why the search / duel stopped (stays until the next attempt), e.g. "Sign in to play ranked duels."
  const [failure, setFailure] = useState<string | null>(null);
  const waitingRef = useRef(false);
  const searchingRef = useRef(false); // in a queue right now (readable from the socket's event handlers)
  const [queue, setQueue] = useState<QueueInfo | null>(null);
  const [status, setStatus] = useState<DuelStatus>("connecting");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [clockOffset, setClockOffset] = useState(0);
  const [waiting, setWaiting] = useState(false); // a queue/create/join was sent, no answer yet
  // True while a refresh is getting this tab back into its duel (the page must not start a new search then).
  const [rejoining, setRejoining] = useState(false);
  const rejoiningRef = useRef(false); // the same, readable from the socket's event handlers
  // This page has shown a duel. Until then, a seat that can't be rejoined is just left over from an earlier visit.
  const shownDuelRef = useRef(false);

  const socketRef = useRef<WebSocket | null>(null);
  const queueRef = useRef<DuelClientMessage[]>([]);
  const errorTimer = useRef<number | undefined>(undefined);
  // False after leaving: late updates from the duel we just left must not pull us back into it.
  const wantDuelRef = useRef(false);

  const showError = useCallback((message: string) => {
    setError(message);
    window.clearTimeout(errorTimer.current);
    errorTimer.current = window.setTimeout(() => setError(null), 6000);
  }, []);

  useEffect(() => {
    let stopped = false;
    let retries = 0;
    let retryTimer: number | undefined;

    const connect = () => {
      const socket = new WebSocket(DUEL_URL);
      socketRef.current = socket;

      socket.onopen = () => {
        retries = 0;
        setStatus("open");
        const seat = readSeat();
        if (seat) {
          wantDuelRef.current = true;
          rejoiningRef.current = true;
          setRejoining(true);
          socket.send(JSON.stringify({ type: "rejoin", ...seat } satisfies DuelClientMessage));
        }
        for (const message of queueRef.current.splice(0)) socket.send(JSON.stringify(message));
        if (!seat) onReadyRef.current();
      };

      socket.onmessage = (event) => {
        let message: DuelServerMessage;
        try {
          message = JSON.parse(String(event.data)) as DuelServerMessage;
        } catch {
          return;
        }
        switch (message.type) {
          case "queued": {
            searchingRef.current = true;
            waitingRef.current = false;
            setWaiting(false);
            // Searching: the duel we came from is behind us (e.g. a finished 2 vs 2 whose team pressed "Play again
            // together" — the server put us in the queue as a pair). The next "seat" brings the new duel.
            wantDuelRef.current = true;
            setView(null);
            const { mode, ranked, searching, rating, partner } = message;
            setQueue((current) => ({ mode, ranked, searching, rating, partner, since: current?.since ?? Date.now() }));
            return;
          }
          case "seat":
            searchingRef.current = false;
            wantDuelRef.current = true;
            setQueue(null);
            writeSeat({ duelId: message.duelId, token: message.token });
            return;
          case "state":
            rejoiningRef.current = false;
            setRejoining(false);
            if (!wantDuelRef.current) return;
            shownDuelRef.current = true;
            // A finished duel can't be played on: forget its seat, so the next duel (or a refresh) starts a new
            // search instead of rejoining this one and showing its result again.
            if (message.view.phase === "final") writeSeat(null);
            searchingRef.current = false;
            waitingRef.current = false;
            setWaiting(false);
            setQueue(null);
            setView(message.view);
            setClockOffset(message.serverNow - Date.now());
            return;
          case "error":
            // An answer to our search / create / join means it failed: that stops the page (with the reason).
            if (waitingRef.current) setFailure(message.message);
            waitingRef.current = false;
            setWaiting(false);
            rejoiningRef.current = false;
            setRejoining(false);
            showError(message.message);
            return;
          case "closed":
            if (rejoiningRef.current && !shownDuelRef.current) {
              // The seat was left over from an earlier visit and that duel is gone (e.g. you went Back mid-duel
              // and it ended without you). This visit is for a NEW duel: start it, don't report the old one.
              rejoiningRef.current = false;
              setRejoining(false);
              wantDuelRef.current = false;
              writeSeat(null);
              onReadyRef.current();
              return;
            }
            rejoiningRef.current = false;
            searchingRef.current = false;
            waitingRef.current = false;
            setFailure(message.message);
            setWaiting(false);
            setRejoining(false);
            wantDuelRef.current = false;
            writeSeat(null);
            setQueue(null);
            setView(null);
            setNotice(message.message);
            return;
        }
      };

      socket.onclose = () => {
        if (stopped) return;
        // A search (or the request we were waiting on) is lost with the connection; a duel can be rejoined.
        if (searchingRef.current || waitingRef.current) setFailure("The connection to the duel server dropped.");
        searchingRef.current = false;
        setQueue(null);
        waitingRef.current = false;
        setWaiting(false);
        setStatus("reconnecting");
        retries += 1;
        retryTimer = window.setTimeout(connect, Math.min(1000 * 2 ** (retries - 1), 8000));
      };
    };

    connect();
    return () => {
      stopped = true;
      window.clearTimeout(retryTimer);
      window.clearTimeout(errorTimer.current);
      socketRef.current?.close();
    };
  }, [showError]);

  const send = useCallback((message: DuelClientMessage) => {
    const socket = socketRef.current;
    const open = socket?.readyState === WebSocket.OPEN;
    if (message.type === "queue" || message.type === "create" || message.type === "join") {
      if (!open) return; // only on a live connection (queuing these could start two searches after a reconnect)
      wantDuelRef.current = true;
      waitingRef.current = true;
      setWaiting(true);
      setNotice(null);
      setFailure(null);
    }
    if (open && socket) socket.send(JSON.stringify(message));
    else queueRef.current.push(message);
  }, []);

  const cancelSearch = useCallback(() => {
    send({ type: "cancelQueue" });
    searchingRef.current = false;
    setQueue(null);
    setWaiting(false);
  }, [send]);

  // Leave the duel (a forfeit mid-duel). The page then sends the player home or searches again.
  const leave = useCallback(() => {
    wantDuelRef.current = false;
    send({ type: "leave" });
    writeSeat(null);
    setView(null);
    setQueue(null);
    setError(null);
  }, [send]);

  return { view, queue, status, error, notice, failure, clockOffset, waiting, rejoining, send, cancelSearch, leave };
}
