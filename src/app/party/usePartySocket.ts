"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { ClientMessage, PartyView, ServerMessage } from "@/lib/party/protocol";

// Where the party server is (src/party/server.ts). Locally it runs next to the website on port 3001.
const PARTY_URL = process.env.NEXT_PUBLIC_PARTY_URL ?? "ws://localhost:3001";
// This tab's seat in a party, so a refresh can rejoin. sessionStorage = per tab, gone when it closes.
const SEAT_KEY = "woe-party-seat";
// How long we wait for the server's answer before telling the player something went wrong.
// Starting a game takes longer: the server picks the places first.
const ANSWER_TIMEOUT_MS = { create: 15_000, join: 15_000, rejoin: 15_000, start: 30_000 } as const;

type Seat = { code: string; token: string };
export type PartyStatus = "connecting" | "open" | "reconnecting";
// The requests the screens show a "working…" state for, until the server answers.
export type PartyRequest = keyof typeof ANSWER_TIMEOUT_MS;

// ---------- The saved seat: a tiny store, so the screens re-render when it changes ----------

const seatListeners = new Set<() => void>();

function readSeat(): Seat | null {
  try {
    const seat = JSON.parse(sessionStorage.getItem(SEAT_KEY) ?? "null") as Partial<Seat> | null;
    // A damaged value (edited by hand, old format…) counts as no seat instead of breaking the page.
    return typeof seat?.code === "string" && typeof seat.token === "string" ? { code: seat.code, token: seat.token } : null;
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
  seatListeners.forEach((listener) => listener());
}

function subscribeSeat(listener: () => void) {
  seatListeners.add(listener);
  return () => {
    seatListeners.delete(listener);
  };
}

const hasSavedSeat = () => readSeat() !== null;
const noSeatDuringServerRender = () => false; // the server can't see this tab's storage

// One live connection to the party server. It:
// - reconnects by itself when the connection drops (waiting a bit longer after each failure),
// - rejoins your seat after a refresh (the server gave this tab a secret token when you joined),
// - keeps the latest view of the party (the server sends a fresh one after every change),
// - tracks the request waiting for an answer (create / join / rejoin / start), so buttons can show
//   "working…" and can't be pressed twice, and gives up with a message if no answer comes,
// - works out the difference between your clock and the server's, so round timers agree.
export function usePartySocket() {
  const [view, setView] = useState<PartyView | null>(null);
  const [status, setStatus] = useState<PartyStatus>("connecting");
  const [error, setError] = useState<string | null>(null);
  // Goes up by one with every error, so a screen can tell "a NEW error arrived" (even the same text twice).
  const [errorCount, setErrorCount] = useState(0);
  const [closedMessage, setClosedMessage] = useState<string | null>(null);
  const [everConnected, setEverConnected] = useState(false);
  const [clockOffset, setClockOffset] = useState(0);
  const [awaiting, setAwaiting] = useState<PartyRequest | null>(null);
  const hasSeat = useSyncExternalStore(subscribeSeat, hasSavedSeat, noSeatDuringServerRender);

  const socketRef = useRef<WebSocket | null>(null);
  const queueRef = useRef<ClientMessage[]>([]);
  // Same as `awaiting`, but readable inside the socket's event handlers.
  const awaitingRef = useRef<PartyRequest | null>(null);
  const timersRef = useRef<{ answer?: number; error?: number }>({});
  // False after leaving: late updates from the party we just left must not pull us back into it.
  const wantPartyRef = useRef(false);

  const showError = useCallback((message: string) => {
    setError(message);
    setErrorCount((count) => count + 1);
    window.clearTimeout(timersRef.current.error);
    timersRef.current.error = window.setTimeout(() => setError(null), 6000);
  }, []);

  const settle = useCallback(() => {
    window.clearTimeout(timersRef.current.answer);
    awaitingRef.current = null;
    setAwaiting(null);
  }, []);

  // A rejoin that can't work (the server didn't answer, or refused the saved seat): forget the seat and
  // explain, instead of leaving the player on a "Rejoining…" screen forever.
  const giveUpRejoin = useCallback(() => {
    wantPartyRef.current = false;
    writeSeat(null);
    setClosedMessage("We couldn't get you back into your party. Ask for the code and join again.");
  }, []);

  const expect = useCallback(
    (request: PartyRequest) => {
      window.clearTimeout(timersRef.current.answer);
      awaitingRef.current = request;
      setAwaiting(request);
      timersRef.current.answer = window.setTimeout(() => {
        awaitingRef.current = null;
        setAwaiting(null);
        if (request === "rejoin") giveUpRejoin();
        else showError("The party server didn't answer. Please try again.");
      }, ANSWER_TIMEOUT_MS[request]);
    },
    [giveUpRejoin, showError],
  );

  useEffect(() => {
    let stopped = false;
    let retries = 0;
    let retryTimer: number | undefined;
    const timers = timersRef.current;

    const connect = () => {
      const socket = new WebSocket(PARTY_URL);
      socketRef.current = socket;

      socket.onopen = () => {
        retries = 0;
        setStatus("open");
        setEverConnected(true);
        const seat = readSeat();
        if (seat) {
          wantPartyRef.current = true;
          socket.send(JSON.stringify({ type: "rejoin", ...seat } satisfies ClientMessage));
          expect("rejoin");
        }
        for (const message of queueRef.current.splice(0)) socket.send(JSON.stringify(message));
      };

      socket.onmessage = (event) => {
        let message: ServerMessage;
        try {
          message = JSON.parse(String(event.data)) as ServerMessage;
        } catch {
          return; // not ours / damaged: ignore it rather than crash the page
        }
        switch (message.type) {
          case "state":
            if (!wantPartyRef.current) return; // a late update from a party we already left
            // "Start" (from the lobby, or "Play again" from the final standings) is answered by round 1 beginning;
            // other updates meanwhile (someone joining or leaving while the places are picked) don't count.
            if (awaitingRef.current !== "start" || message.view.phase === "round") settle();
            setView(message.view);
            setClockOffset(message.serverNow - Date.now());
            setClosedMessage(null);
            return;
          case "joined":
            if (!wantPartyRef.current) return;
            writeSeat({ code: message.code, token: message.token });
            // Make the address shareable without reloading the page.
            window.history.replaceState(null, "", `/party?code=${message.code}`);
            return;
          case "error":
            if (awaitingRef.current === "rejoin") {
              settle();
              return giveUpRejoin();
            }
            settle();
            showError(message.message);
            return;
          case "closed":
            settle();
            wantPartyRef.current = false;
            writeSeat(null);
            setView(null);
            setClosedMessage(message.message);
            window.history.replaceState(null, "", "/party?join=1");
            return;
        }
      };

      socket.onclose = () => {
        if (stopped) return;
        // The request we were waiting on is lost with the connection.
        const lost = awaitingRef.current;
        if (lost) settle();
        if (lost === "create" || lost === "join") showError("The connection dropped. Please try again.");
        setStatus("reconnecting");
        retries += 1;
        retryTimer = window.setTimeout(connect, Math.min(1000 * 2 ** (retries - 1), 8000));
      };
    };

    connect();
    return () => {
      stopped = true;
      window.clearTimeout(retryTimer);
      window.clearTimeout(timers.error);
      window.clearTimeout(timers.answer);
      socketRef.current?.close();
    };
  }, [expect, giveUpRejoin, settle, showError]);

  // Sends now, or as soon as the connection is (re)opened.
  const send = useCallback(
    (message: ClientMessage) => {
      const socket = socketRef.current;
      const open = socket?.readyState === WebSocket.OPEN;
      if (message.type === "create" || message.type === "join") {
        // Only on a live connection (the buttons wait for one). Queuing these could create two parties
        // after a reconnect.
        if (!open) return;
        wantPartyRef.current = true;
        expect(message.type);
      } else if (message.type === "start") {
        expect("start");
      }
      if (open && socket) socket.send(JSON.stringify(message));
      else queueRef.current.push(message);
    },
    [expect],
  );

  const leave = useCallback(() => {
    wantPartyRef.current = false;
    send({ type: "leave" });
    settle();
    writeSeat(null);
    setView(null);
    setError(null);
    // The old code in the address would only lead back to a party we've left.
    window.history.replaceState(null, "", "/party");
  }, [send, settle]);

  return { view, status, everConnected, hasSeat, awaiting, error, errorCount, closedMessage, clockOffset, send, leave };
}
