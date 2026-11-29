import { randomBytes, randomInt, randomUUID } from "node:crypto";
import type { IncomingMessage } from "node:http";
import type { Duplex } from "node:stream";
import { WebSocketServer, type WebSocket } from "ws";
import { DuelError, DuelRoom, type DuelLocation } from "@/lib/duel/duelRoom";
import { findMatch } from "@/lib/duel/matchmaker";
import { duelClientMessageSchema, SIGN_IN_TO_DUEL, type DuelClientMessage, type DuelServerMessage } from "@/lib/duel/protocol";
import { MAX_ROUNDS, START_RATING, TEAM_SIZE, type DuelMode, type Team } from "@/lib/duel/rules";
import { DEFAULT_MAP_ID, findMap } from "@/lib/maps/catalog";
import { readTicket, type TicketPlayer } from "@/lib/party/ticket";
import type { AvatarRef } from "@/lib/avatars/mascots";
import { getAvatar } from "@/server/services/avatarService";
import { applyDuelResult, getDuelRating } from "@/server/services/duelRatingService";
import { pickGameLocations } from "@/server/services/gameService";

// Duels (1 vs 1 and 2 vs 2): matchmaking queues, private duels with a code, and the live matches.
// Runs inside the party server program (src/party/server.ts) on the same port, at the WebSocket path /duel
// (D-034). The duel rules live in src/lib/duel/ (tested); this file handles connections, queues and timers.

const PARTY_SECRET = process.env.PARTY_SECRET ?? "";
// A player who presses Leave is out at once — in 1 vs 1 the opponent wins straight away. A player whose
// connection DROPS (tab closed, network lost) keeps their seat only this long — just enough for a page refresh —
// then they're out the same way. (The server can't tell a closed tab from a refresh.)
const REJOIN_GRACE_MS = 10_000;
const LOBBY_GRACE_MS = 60_000; // in a private lobby, nobody's waiting on you yet
const FINISHED_DUEL_TTL_MS = 2 * 60_000; // the final screen stays rejoinable this long
const MESSAGES_PER_10S = 40; // flood protection per connection
const MATCH_CHECK_MS = 3000; // ranked searches get less picky over time, so look again regularly

// One player in a search.
type SearchMember = {
  connection: Connection;
  name: string;
  avatar: AvatarRef | null; // their picture, shown in their map pin (D-037)
  userId: string | null;
  rating: number;
};

// One entry in a queue: a player on their own, or (2 vs 2, "Play again together") a pair of teammates who stay
// together. `rating` is the members' average (what matchmaking compares).
type Search = {
  key: string;
  mode: DuelMode;
  ranked: boolean;
  members: SearchMember[];
  rating: number;
  since: number;
};

type Connection = {
  key: string;
  socket: WebSocket;
  alive: boolean;
  recentMessages: number[];
  duelId: string | null;
  playerId: string | null;
  search: Search | null;
};

type Duel = {
  room: DuelRoom;
  sockets: Map<string, Connection>;
  timer: NodeJS.Timeout | null;
  leaveTimers: Map<string, NodeJS.Timeout>;
  closeTimer: NodeJS.Timeout | null;
  busy: boolean; // picking places (async) — ignore a double "start"
  rated: boolean;
};

const queues = new Map<string, Search[]>(); // "1v1:ranked" → players searching, in arrival order
const duels = new Map<string, Duel>();
const privateCodes = new Map<string, string>(); // 6-digit code → duel id
const connections = new Map<WebSocket, Connection>();

// ---------- Helpers ----------

function send(connection: Connection, message: DuelServerMessage) {
  if (connection.socket.readyState === connection.socket.OPEN) connection.socket.send(JSON.stringify(message));
}

// Everyone gets their OWN view (the room hides what each player isn't allowed to see yet).
function broadcast(duel: Duel) {
  const serverNow = Date.now();
  for (const [playerId, connection] of duel.sockets) {
    send(connection, { type: "state", view: duel.room.viewFor(playerId), serverNow });
  }
}

const queueKey = (mode: DuelMode, ranked: boolean) => `${mode}:${ranked ? "ranked" : "unranked"}`;

function newCode() {
  for (;;) {
    const code = String(randomInt(100_000, 1_000_000));
    if (!privateCodes.has(code)) return code;
  }
}

// Every duel needs an account (D-034) — ranked, unranked and private. The pass is checked here, on the server:
// a guest (no pass, or a forged / expired one) gets a clear message and never reaches a queue or a duel.
function requireAccount(ticket: string | undefined): TicketPlayer {
  const user = ticket && PARTY_SECRET ? readTicket(ticket, PARTY_SECRET) : null;
  if (!user) throw new DuelError(SIGN_IN_TO_DUEL);
  return user;
}

// Players appear under their account name (an account with a blank name still gets one).
const accountName = (user: TicketPlayer) => user.name.trim().slice(0, 20) || "Player";

// Places for a whole duel, up front (World map). A duel rarely lasts more than 6–8 rounds; MAX_ROUNDS is the cap.
async function pickDuelLocations(): Promise<DuelLocation[]> {
  const world = findMap(DEFAULT_MAP_ID);
  if (!world) throw new Error("The World map is missing from the catalog.");
  const locations = await pickGameLocations(world, [], MAX_ROUNDS);
  return locations.map((location) => ({ lat: location.lat, lng: location.lng, country: location.country }));
}

function createDuel(options: { mode: DuelMode; ranked: boolean; code: string | null }): Duel {
  const duel: Duel = {
    room: new DuelRoom({ id: randomUUID(), mode: options.mode, ranked: options.ranked, code: options.code }),
    sockets: new Map(),
    timer: null,
    leaveTimers: new Map(),
    closeTimer: null,
    busy: false,
    rated: false,
  };
  duels.set(duel.room.id, duel);
  if (options.code) privateCodes.set(options.code, duel.room.id);
  return duel;
}

function seat(connection: Connection, duel: Duel, playerId: string, token: string) {
  connection.duelId = duel.room.id;
  connection.playerId = playerId;
  duel.sockets.set(playerId, connection);
  send(connection, { type: "seat", duelId: duel.room.id, token });
}

function detach(connection: Connection) {
  connection.duelId = null;
  connection.playerId = null;
}

function closeDuel(duel: Duel) {
  if (duel.timer) clearTimeout(duel.timer);
  duel.leaveTimers.forEach(clearTimeout);
  if (duel.closeTimer) clearTimeout(duel.closeTimer);
  for (const connection of duel.sockets.values()) detach(connection);
  if (duel.room.code) privateCodes.delete(duel.room.code);
  duels.delete(duel.room.id);
}

// ONE timer per duel for whatever happens next on its own: intro → round 1, the round's clock running out,
// or the results → next round. Called after every change, so a new deadline replaces the old one.
function schedule(duel: Duel) {
  if (duel.timer) clearTimeout(duel.timer);
  duel.timer = null;
  const { room } = duel;
  const at = room.phase === "round" ? room.currentRound?.endsAt : room.phase === "intro" || room.phase === "results" ? room.nextAt : null;
  if (!at) return;
  duel.timer = setTimeout(() => {
    if (room.phase === "round") room.endRound(Date.now());
    else room.advance(Date.now());
    afterChange(duel);
  }, Math.max(0, at - Date.now()));
}

// After anything that may have changed the duel: end the round if everyone guessed, re-arm the timer,
// settle a finished duel (ratings, cleanup), and send everyone the new state.
function afterChange(duel: Duel) {
  const { room } = duel;
  if (room.everyoneGuessed()) room.endRound(Date.now());
  schedule(duel);
  if (room.isOver) finish(duel);
  broadcast(duel);
}

function finish(duel: Duel) {
  const { room } = duel;
  if (!duel.closeTimer) duel.closeTimer = setTimeout(() => closeDuel(duel), FINISHED_DUEL_TTL_MS);
  if (!room.ranked || duel.rated || !room.winner) return;
  duel.rated = true;
  const winner = room.winner;
  applyDuelResult(room.mode, room.roster(), winner)
    .then((changes) => {
      room.setRatingChanges(changes);
      broadcast(duel);
    })
    .catch((error) => console.error("Duel server: saving ratings failed:", error));
}

// ---------- Queues ----------

function broadcastQueue(key: string) {
  const queue = queues.get(key) ?? [];
  const searching = queue.reduce((total, search) => total + search.members.length, 0);
  for (const search of queue) {
    for (const member of search.members) {
      const partner = search.members.find((other) => other !== member);
      send(member.connection, {
        type: "queued",
        mode: search.mode,
        ranked: search.ranked,
        searching,
        rating: search.ranked ? member.rating : null,
        partner: partner?.name ?? null,
      });
    }
  }
}

function enqueue(search: Search) {
  for (const member of search.members) member.connection.search = search;
  const key = queueKey(search.mode, search.ranked);
  queues.set(key, [...(queues.get(key) ?? []), search]);
  matchQueue(key);
}

// Stop this connection's search. A pair searches together, so their search stops for BOTH: the partner is told why.
function leaveQueue(connection: Connection) {
  const search = connection.search;
  if (!search) return;
  const leaving = search.members.find((member) => member.connection === connection);
  for (const member of search.members) {
    member.connection.search = null;
    if (member.connection !== connection) {
      send(member.connection, { type: "closed", message: `${leaving?.name ?? "Your teammate"} stopped searching, so your search together ended.` });
    }
  }
  const key = queueKey(search.mode, search.ranked);
  queues.set(key, (queues.get(key) ?? []).filter((other) => other !== search));
  broadcastQueue(key);
}

// Start every match this queue can make right now.
function matchQueue(key: string) {
  const queue = queues.get(key) ?? [];
  if (queue.length === 0) return;
  const { mode, ranked } = queue[0];
  for (;;) {
    const current = queues.get(key) ?? [];
    const playersNeeded = (TEAM_SIZE[mode] * 2) as 2 | 4;
    const searchers = current.map(({ key: k, rating, since, members }) => ({ key: k, rating, since, size: members.length }));
    const match = findMatch(searchers, playersNeeded, ranked, Date.now());
    if (!match) break;
    const chosen = current.filter((search) => match.teams[search.key]);
    queues.set(key, current.filter((search) => !match.teams[search.key]));
    for (const search of chosen) for (const member of search.members) member.connection.search = null;
    void startMatchedDuel(chosen, match.teams, mode, ranked);
  }
  broadcastQueue(key);
}

async function startMatchedDuel(searches: Search[], teams: Record<string, Team>, mode: DuelMode, ranked: boolean) {
  const duel = createDuel({ mode, ranked, code: null });
  // A pair's two players both go on the team the matchmaker gave the pair.
  for (const search of searches) {
    for (const member of search.members) {
      const id = randomUUID();
      const token = randomBytes(24).toString("base64url");
      duel.room.addPlayer({
        id,
        token,
        name: member.name,
        avatar: member.avatar,
        userId: member.userId,
        rating: ranked ? member.rating : null,
        team: teams[search.key],
      });
      seat(member.connection, duel, id, token);
    }
  }
  try {
    duel.room.start(await pickDuelLocations(), Date.now());
  } catch (error) {
    console.error("Duel server: could not start a matched duel:", error);
    for (const connection of duel.sockets.values()) {
      send(connection, { type: "closed", message: "We couldn't start that duel. Please search again." });
    }
    return closeDuel(duel);
  }
  afterChange(duel);
}

// ---------- Handling messages ----------

async function handle(connection: Connection, message: DuelClientMessage) {
  const duel = connection.duelId ? duels.get(connection.duelId) : undefined;
  const me = connection.playerId;

  // A finished duel doesn't hold you: searching again or starting a new duel simply leaves it. (Your teammate
  // sees you've gone, so they don't wait for you to "Play again together".)
  if (duel && duel.room.isOver && ["queue", "create", "join"].includes(message.type)) {
    duel.sockets.delete(me ?? "");
    detach(connection);
    if (me) duel.room.setConnected(me, false);
    broadcast(duel);
  } else if (duel && ["queue", "create", "join"].includes(message.type)) {
    throw new DuelError("Finish or leave your current duel first.");
  }

  switch (message.type) {
    case "queue": {
      const user = requireAccount(message.ticket);
      leaveQueue(connection);
      // One search per account: searching in a second tab replaces the first one.
      for (const queue of queues.values()) {
        for (const search of queue) {
          const other = search.members.find((member) => member.userId === user.id);
          if (!other) continue;
          leaveQueue(other.connection);
          send(other.connection, { type: "closed", message: "You started searching in another tab." });
        }
      }
      const [rating, avatar] = await Promise.all([
        message.ranked ? getDuelRating(user.id, message.mode) : START_RATING,
        getAvatar(user.id),
      ]);
      if (connection.socket.readyState !== connection.socket.OPEN) return; // left while we looked the rating up
      return enqueue({
        key: connection.key,
        mode: message.mode,
        ranked: message.ranked,
        members: [{ connection, name: accountName(user), avatar, userId: user.id, rating }],
        rating,
        since: Date.now(),
      });
    }
    case "cancelQueue":
      return leaveQueue(connection);

    case "create":
    case "join": {
      const user = requireAccount(message.ticket);
      leaveQueue(connection);
      const avatar = await getAvatar(user.id);
      let target: Duel | undefined;
      if (message.type === "join") {
        target = duels.get(privateCodes.get(message.code) ?? "");
        if (!target) throw new DuelError("No duel with that code. Check the 6 digits.");
      }
      const joining = target ?? createDuel({ mode: message.type === "create" ? message.mode : "1v1", ranked: false, code: newCode() });
      const id = randomUUID();
      const token = randomBytes(24).toString("base64url");
      try {
        joining.room.addPlayer({ id, token, name: accountName(user), userId: user.id, avatar });
      } catch (error) {
        if (!target) closeDuel(joining);
        throw error;
      }
      seat(connection, joining, id, token);
      return broadcast(joining);
    }

    case "rejoin": {
      const target = duels.get(message.duelId);
      const playerId = target?.room.playerForToken(message.token);
      if (!target || !playerId) return send(connection, { type: "closed", message: "That duel has ended." });
      const old = target.sockets.get(playerId);
      if (old && old !== connection) {
        detach(old);
        old.socket.close();
      }
      clearTimeout(target.leaveTimers.get(playerId));
      target.leaveTimers.delete(playerId);
      target.room.setConnected(playerId, true);
      seat(connection, target, playerId, message.token);
      return broadcast(target);
    }
  }

  if (message.type === "leave") {
    leaveQueue(connection);
    if (!duel || !me) return;
    const { disband } = duel.room.removePlayer(me);
    duel.sockets.delete(me);
    detach(connection);
    if (disband) {
      for (const other of duel.sockets.values()) {
        send(other, { type: "closed", message: "The player who created the duel left, so it was cancelled." });
      }
      return closeDuel(duel);
    }
    if (duel.room.playerCount === 0) return closeDuel(duel);
    return afterChange(duel);
  }

  // Everything below needs you to be in a duel.
  if (!duel || !me) throw new DuelError("You're not in a duel.");

  switch (message.type) {
    case "switchTeam":
      duel.room.switchTeam(me);
      return broadcast(duel);
    case "start": {
      if (duel.busy) return;
      duel.room.checkCanStart(me);
      duel.busy = true;
      try {
        duel.room.start(await pickDuelLocations(), Date.now());
      } finally {
        duel.busy = false;
      }
      return afterChange(duel);
    }
    case "pin":
      duel.room.pin(me, { lat: message.lat, lng: message.lng });
      return;
    case "guess":
      duel.room.guess(me, { lat: message.lat, lng: message.lng }, Date.now());
      return afterChange(duel);
    case "playAgain":
      return playAgainTogether(duel, me);
  }
}

// "Play again together" (public 2 vs 2, after the end). Everyone sees who wants to; once the whole team does, the
// team leaves this duel and searches as a pair: same teammate, new opponents.
async function playAgainTogether(duel: Duel, me: string) {
  const team = duel.room.votePlayAgain(me);
  broadcast(duel);
  if (!team) return;
  const { mode, ranked } = duel.room;
  const ratings = await Promise.all(
    team.map((member) => (ranked && member.userId ? getDuelRating(member.userId, mode) : Promise.resolve(START_RATING))),
  );
  // Still all here after looking the ratings up? (Someone may have closed the tab, or searched on their own.)
  const members = team.map((member, index) => ({ ...member, rating: ratings[index], connection: duel.sockets.get(member.id) }));
  if (members.some(({ connection }) => !connection || connection.socket.readyState !== connection.socket.OPEN || connection.duelId !== duel.room.id)) {
    return;
  }
  for (const member of members) {
    duel.sockets.delete(member.id);
    detach(member.connection!);
    duel.room.setConnected(member.id, false);
  }
  broadcast(duel);
  enqueue({
    key: members.map((member) => member.connection!.key).join("+"),
    mode,
    ranked,
    members: members.map((member) => ({
      connection: member.connection!,
      name: member.name,
      avatar: member.avatar,
      userId: member.userId,
      rating: member.rating,
    })),
    rating: Math.round(ratings.reduce((total, rating) => total + rating, 0) / ratings.length),
    since: Date.now(),
  });
}

// ---------- Connections ----------

const duelSockets = new WebSocketServer({ noServer: true, maxPayload: 4 * 1024 });

duelSockets.on("connection", (socket) => {
  const connection: Connection = {
    key: randomUUID(),
    socket,
    alive: true,
    recentMessages: [],
    duelId: null,
    playerId: null,
    search: null,
  };
  connections.set(socket, connection);
  socket.on("pong", () => (connection.alive = true));

  socket.on("message", async (raw) => {
    const now = Date.now();
    connection.recentMessages = connection.recentMessages.filter((time) => now - time < 10_000);
    if (connection.recentMessages.length >= MESSAGES_PER_10S) return;
    connection.recentMessages.push(now);

    let parsed;
    try {
      parsed = duelClientMessageSchema.safeParse(JSON.parse(String(raw)));
    } catch {
      return send(connection, { type: "error", message: "Invalid message." });
    }
    if (!parsed.success) {
      return send(connection, { type: "error", message: parsed.error.issues[0]?.message ?? "Invalid message." });
    }
    try {
      await handle(connection, parsed.data);
    } catch (error) {
      if (error instanceof DuelError) return send(connection, { type: "error", message: error.message });
      console.error("Duel server error:", error);
      send(connection, { type: "error", message: "Something went wrong. Please try again." });
    }
  });

  socket.on("close", () => {
    connections.delete(socket);
    leaveQueue(connection);
    const duel = connection.duelId ? duels.get(connection.duelId) : undefined;
    const playerId = connection.playerId;
    if (!duel || !playerId || duel.sockets.get(playerId) !== connection) return;

    // Keep the seat for a while (they may be refreshing); after that their team plays on without them.
    duel.sockets.delete(playerId);
    duel.room.setConnected(playerId, false);
    duel.leaveTimers.set(
      playerId,
      setTimeout(
        () => {
          duel.leaveTimers.delete(playerId);
          const { disband } = duel.room.removePlayer(playerId);
          if (disband) {
            for (const other of duel.sockets.values()) {
              send(other, { type: "closed", message: "The player who created the duel left, so it was cancelled." });
            }
            return closeDuel(duel);
          }
          if (duel.room.connectedCount === 0 && !duel.room.isOver && duel.room.phase === "lobby") return closeDuel(duel);
          afterChange(duel);
        },
        duel.room.phase === "lobby" ? LOBBY_GRACE_MS : REJOIN_GRACE_MS,
      ),
    );
    afterChange(duel);
  });
});

// Every 30 s, drop connections that stopped answering (e.g. a laptop that went to sleep).
const heartbeat = setInterval(() => {
  for (const [socket, connection] of connections) {
    if (!connection.alive) {
      socket.terminate();
      continue;
    }
    connection.alive = false;
    socket.ping();
  }
}, 30_000);

// Ranked searches widen their rating range as they wait: look for matches again every few seconds.
const matcher = setInterval(() => {
  for (const key of queues.keys()) matchQueue(key);
}, MATCH_CHECK_MS);

duelSockets.on("close", () => {
  clearInterval(heartbeat);
  clearInterval(matcher);
});

// Called by src/party/server.ts for WebSocket requests to /duel (after it checked the website's origin).
export function handleDuelUpgrade(request: IncomingMessage, socket: Duplex, head: Buffer) {
  duelSockets.handleUpgrade(request, socket, head, (ws) => duelSockets.emit("connection", ws, request));
}
