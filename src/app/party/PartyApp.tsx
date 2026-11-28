"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { LoaderCircle, LogOut, ServerCrash } from "lucide-react";
import { GLASS_BUTTON, GLASS_CARD } from "@/components/ui/glass";
import { PartyBackdrop } from "./PartyBackdrop";
import { PartyEntry, ServerWakingUp } from "./PartyEntry";
import { PartyGame } from "./PartyGame";
import { PartyLobby } from "./PartyLobby";
import { usePartySocket, type PartyStatus } from "./usePartySocket";

type PartyAppProps = {
  startWith: "create" | "join";
  inviteCode: string | null;
};

// The whole party experience on one page: choose/join → lobby → game. The live connection
// (usePartySocket) stays open the whole time; the screen follows the party's phase sent by the server.
export function PartyApp({ startWith, inviteCode }: PartyAppProps) {
  const { view, status, everConnected, hasSeat, awaiting, error, errorCount, closedMessage, clockOffset, send, leave } =
    usePartySocket();
  const connectionLost = view && status !== "open" && <ConnectionLost />;

  // The game is full-screen (Street View + map) with its own layout.
  if (view && view.phase !== "lobby") {
    return (
      <>
        {connectionLost}
        <PartyGame
          view={view}
          send={send}
          onLeave={leave}
          clockOffset={clockOffset}
          error={error}
          online={status === "open"}
          starting={awaiting === "start"}
        />
      </>
    );
  }

  let screen: ReactNode;
  if (view) {
    screen = (
      <PartyLobby
        view={view}
        send={send}
        onLeave={leave}
        error={error}
        errorCount={errorCount}
        online={status === "open"}
        starting={awaiting === "start"}
      />
    );
  } else if (hasSeat) {
    // This tab was in a party (e.g. the page was refreshed): we're getting the seat back.
    screen = <RejoinScreen status={status} everConnected={everConnected} onLeave={leave} />;
  } else {
    screen = (
      // After a party ends (e.g. the host left), its code is dead: start from an empty Join screen.
      <PartyEntry
        key={closedMessage ?? "entry"}
        startWith={closedMessage ? "join" : startWith}
        inviteCode={closedMessage ? null : inviteCode}
        send={send}
        status={status}
        everConnected={everConnected}
        pending={awaiting === "create" || awaiting === "join" ? awaiting : null}
        error={error}
        notice={closedMessage}
      />
    );
  }

  // A <main> fills the space under the layout and is what scrolls on rotated phones (globals.css
  // .mobile-app-stage), so a tall lobby never gets cut off.
  return (
    <main className="relative isolate flex flex-1 flex-col text-white">
      <PartyBackdrop />
      {connectionLost}
      {screen}
    </main>
  );
}

// Shown over the lobby or a game while the connection is down. The seat is kept for a minute,
// so most drops (Wi-Fi hiccup, phone switching networks) fix themselves.
function ConnectionLost() {
  return (
    <div role="status" className="pointer-events-none fixed inset-x-0 top-3 z-[2000] flex justify-center px-4">
      <p className="flex items-center gap-2 rounded-full border border-white/30 bg-amber-400/90 px-4 py-2 text-sm font-semibold text-slate-950 shadow-lg shadow-black/40 backdrop-blur-md">
        <LoaderCircle aria-hidden="true" className="size-4 shrink-0 animate-spin" />
        Connection lost — reconnecting. Your seat is saved.
      </p>
    </div>
  );
}

type RejoinScreenProps = { status: PartyStatus; everConnected: boolean; onLeave: () => void };

function RejoinScreen({ status, everConnected, onLeave }: RejoinScreenProps) {
  const unreachable = status === "reconnecting" && !everConnected;
  return (
    <div className="grid flex-1 place-items-center px-3 py-4 sm:p-6">
      <section className={`flex w-full max-w-md flex-col items-center gap-3 p-7 text-center ${GLASS_CARD}`} aria-live="polite">
        <span className="grid size-14 place-items-center rounded-2xl border border-white/20 bg-white/10 inset-shadow-[0_1px_0_rgba(255,255,255,0.2)]">
          {unreachable ? (
            <ServerCrash aria-hidden="true" className="size-7 text-rose-300" />
          ) : (
            <LoaderCircle aria-hidden="true" className="size-7 animate-spin text-amber-300" />
          )}
        </span>
        <p className="text-lg font-semibold">
          {status === "open" ? "Rejoining your party…" : unreachable ? "Can't reach the party server" : "Reconnecting…"}
        </p>
        <p className="text-sm text-white/75">
          {unreachable ? <ServerWakingUp /> : "Your seat is saved — you'll be back in a moment."}
        </p>
        <button type="button" onClick={onLeave} className={`${GLASS_BUTTON} mt-2`}>
          <LogOut aria-hidden="true" className="size-4" /> Leave this party
        </button>
        <Link href="/" className="text-sm text-amber-300 hover:underline">
          Back to home
        </Link>
      </section>
    </div>
  );
}
