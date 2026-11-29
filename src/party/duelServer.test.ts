import { once } from "node:events";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import WebSocket from "ws";
import type { DuelClientMessage, DuelServerMessage, DuelView } from "@/lib/duel/protocol";
import { createTicket } from "@/lib/party/ticket";
import { handleDuelUpgrade } from "./duelServer";

// The duel server over real WebSockets, without a database: accounts come from signed passes as in production,
// and the database lookups (pictures, ratings, places) are replaced by simple stand-ins.

const SECRET = "duel-server-test-secret-0123456789abcdef";
vi.hoisted(() => {
  process.env.PARTY_SECRET = "duel-server-test-secret-0123456789abcdef";
});
vi.mock("@/server/services/avatarService", () => ({ getAvatar: async () => null }));
vi.mock("@/server/services/duelRatingService", () => ({ getDuelRating: async () => 1000, applyDuelResult: async () => ({}) }));
vi.mock("@/server/services/gameService", () => ({ pickGameLocations: async () => [{ lat: 48.8566, lng: 2.3522, country: "France" }] }));

let server: Server;
let url = "";
const sockets: WebSocket[] = [];

beforeAll(async () => {
  server = createServer();
  server.on("upgrade", (request, socket, head) => handleDuelUpgrade(request, socket, head));
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  url = `ws://127.0.0.1:${(server.address() as AddressInfo).port}/duel`;
});

afterAll(() => {
  sockets.forEach((socket) => socket.terminate());
  server.close();
});

type Player = {
  name: string;
  send: (message: DuelClientMessage) => void;
  // The next message (from where the last wait stopped) that passes `test`.
  waitFor: (test: (message: DuelServerMessage) => boolean) => Promise<DuelServerMessage>;
};

async function connect(name: string): Promise<Player> {
  const socket = new WebSocket(url);
  sockets.push(socket);
  const inbox: DuelServerMessage[] = [];
  socket.on("message", (raw) => inbox.push(JSON.parse(String(raw)) as DuelServerMessage));
  await once(socket, "open");
  return {
    name,
    send: (message) => socket.send(JSON.stringify(message)),
    async waitFor(test) {
      const deadline = Date.now() + 3000;
      for (;;) {
        const index = inbox.findIndex(test);
        if (index >= 0) return inbox.splice(0, index + 1)[index];
        if (Date.now() > deadline) throw new Error(`${name}: no matching message; got ${JSON.stringify(inbox.map((m) => m.type))}`);
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
    },
  };
}

const ticket = (name: string) => createTicket({ id: `user-${name}`, name }, SECRET);
const queue = (player: Player) => player.send({ type: "queue", mode: "2v2", ranked: false, ticket: ticket(player.name) });
async function view(player: Player, test: (view: DuelView) => boolean = () => true): Promise<DuelView> {
  const message = await player.waitFor((m) => m.type === "state" && test(m.view));
  return (message as Extract<DuelServerMessage, { type: "state" }>).view;
}
const nameOfTeam = (view: DuelView, team: string) => view.players.filter((player) => player.team === team).map((player) => player.name).sort();

// Four players start a 2 vs 2 and the other team leaves at once: returns the winning pair and the losers.
async function wonDuel(names: string[]) {
  const players = await Promise.all(names.map(connect));
  players.forEach(queue);
  const first = await view(players[0]);
  const byName = new Map(players.map((player) => [player.name, player]));
  const winners = nameOfTeam(first, first.yourTeam).map((name) => byName.get(name)!);
  const losers = players.filter((player) => !winners.includes(player));
  losers.forEach((player) => player.send({ type: "leave" }));
  for (const winner of winners) await view(winner, (v) => v.phase === "final");
  return { winners, losers };
}

describe("duel server: playing again with the same teammate", () => {
  it("queues the pair once both press it, then matches them together against new opponents", async () => {
    const { winners } = await wonDuel(["ana", "ben", "cai", "dee"]);
    const [first, second] = winners;

    first.send({ type: "playAgain" });
    // The teammate sees the choice.
    await view(second, (v) => v.players.find((player) => player.name === first.name)?.playAgain === true);

    second.send({ type: "playAgain" });
    const queued = await first.waitFor((m) => m.type === "queued");
    expect(queued).toMatchObject({ type: "queued", mode: "2v2", partner: second.name });
    expect(await second.waitFor((m) => m.type === "queued")).toMatchObject({ partner: first.name });

    // Two new players: the pair stays together, the newcomers are the opponents.
    const newcomers = await Promise.all(["eve", "fay"].map(connect));
    newcomers.forEach(queue);
    const duel = await view(first, (v) => v.phase === "intro");
    expect(nameOfTeam(duel, duel.yourTeam)).toEqual([first.name, second.name].sort());
    expect(nameOfTeam(duel, duel.yourTeam === "a" ? "b" : "a")).toEqual(["eve", "fay"]);
  });

  it("ends the search for both when one of the pair cancels", async () => {
    const { winners } = await wonDuel(["gus", "hal", "ivy", "jon"]);
    const [first, second] = winners;
    first.send({ type: "playAgain" });
    second.send({ type: "playAgain" });
    await first.waitFor((m) => m.type === "queued");
    await second.waitFor((m) => m.type === "queued");

    second.send({ type: "cancelQueue" });
    expect(await first.waitFor((m) => m.type === "closed")).toMatchObject({ message: `${second.name} stopped searching, so your search together ended.` });
  });

  it("shows a teammate who went home as gone", async () => {
    const { winners } = await wonDuel(["kim", "lou", "max", "ned"]);
    const [first, second] = winners;
    second.send({ type: "leave" });
    const after = await view(first, (v) => v.players.find((player) => player.name === second.name)?.connected === false);
    expect(after.players.find((player) => player.name === second.name)).toMatchObject({ left: false, playAgain: false });
  });
});
