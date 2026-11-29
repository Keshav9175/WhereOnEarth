import { z } from "zod";
import type { AvatarRef } from "@/lib/avatars/mascots";
import type { Coordinates } from "@/types/geo";
import { DUEL_MODES, type Damage, type DuelMode, type Team } from "./rules";

// The messages the browser and the duel server send each other (WebSocket path /duel on the party server).
// Shared by both sides so they always agree. The server checks EVERY incoming message with these schemas
// (never trust the client); anything that doesn't match is rejected.

const code = z.string().regex(/^\d{6}$/, "A duel code is 6 digits");
// Every duel needs an account (D-034): the player sends the website's signed pass (src/lib/party/ticket.ts) and
// plays under their account name. It's optional HERE only so a guest gets the clear "Sign in to play duels."
// from the server instead of a generic "invalid message".
const ticket = z.string().max(1000).optional();
const mode = z.enum(DUEL_MODES);
const point = { lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) };

export const SIGN_IN_TO_DUEL = "Sign in to play duels.";

// ----- Browser → server -----
export const duelClientMessageSchema = z.discriminatedUnion("type", [
  // Look for opponents (and, in 2 vs 2, a teammate).
  z.object({ type: z.literal("queue"), mode, ranked: z.boolean(), ticket }),
  z.object({ type: z.literal("cancelQueue") }),
  // Play with friends: a private duel with a 6-digit code (always unranked).
  z.object({ type: z.literal("create"), mode, ticket }),
  z.object({ type: z.literal("join"), code, ticket }),
  z.object({ type: z.literal("switchTeam") }), // private lobby, 2 vs 2
  z.object({ type: z.literal("start") }), // private lobby, host only
  // Come back after a refresh or a lost connection (the secret token proves it's you).
  z.object({ type: z.literal("rejoin"), duelId: z.string().min(1).max(60), token: z.string().min(10).max(100) }),
  z.object({ type: z.literal("leave") }),
  // After a public 2 vs 2: search again WITH the same teammate (both must press it) for new opponents.
  z.object({ type: z.literal("playAgain") }),
  z.object({ type: z.literal("pin"), ...point }),
  z.object({ type: z.literal("guess"), ...point }),
]);
export type DuelClientMessage = z.infer<typeof duelClientMessageSchema>;

// ----- Server → browser -----
export type DuelPhase = "lobby" | "intro" | "round" | "results" | "final";

export type DuelPlayer = {
  id: string;
  name: string;
  avatar: AvatarRef | null; // their mascot / uploaded picture, shown in their map pin (D-037)
  team: Team;
  rating: number | null; // ranked duels only
  signedIn: boolean;
  connected: boolean;
  left: boolean; // gave up / lost connection for good — their team plays on without them
  guessed: boolean; // in the current round
  playAgain: boolean; // after a public 2 vs 2: pressed "Play again together"
};

export type DuelGuess = Coordinates & { playerId: string; distanceKm: number; score: number };

export type DuelRoundResult = {
  roundNumber: number;
  answer: Coordinates;
  country: string;
  guesses: DuelGuess[];
  teamScores: Record<Team, number>;
  multiplier: number;
  damage: Damage;
  health: Record<Team, number>; // after the damage
};

export type RatingChange = { before: number; after: number };

// What ONE player is allowed to see. The answer is only included after the round ends.
export type DuelView = {
  id: string;
  code: string | null; // private duels: the code friends join with
  you: string;
  yourTeam: Team;
  hostId: string | null; // private duels: who presses Start
  mode: DuelMode;
  ranked: boolean;
  mapName: string;
  phase: DuelPhase;
  players: DuelPlayer[];
  health: Record<Team, number>;
  roundNumber: number; // 0 before round 1
  multiplier: number; // of the current (or just finished) round
  // While a round is played: where Street View points, and when time runs out (server clock, ms).
  panorama: Coordinates | null;
  endsAt: number | null;
  // Intro / results: when the next round starts by itself (server clock, ms).
  nextAt: number | null;
  yourGuess: Coordinates | null;
  result: DuelRoundResult | null; // the round just finished (results), or the last one (final)
  history: DuelRoundResult[]; // every finished round, for the final map
  winner: Team | "draw" | null;
  // Ranked, after the final: each player's rating before and after (filled in a moment after the end).
  ratingChanges: Record<string, RatingChange> | null;
};

export type DuelServerMessage =
  // `partner`: the teammate searching WITH you ("Play again together"), or null when searching on your own.
  | { type: "queued"; mode: DuelMode; ranked: boolean; searching: number; rating: number | null; partner: string | null }
  | { type: "seat"; duelId: string; token: string }
  | { type: "state"; view: DuelView; serverNow: number }
  | { type: "error"; message: string }
  // The duel (or the search) is over for this player: back to the start screen with this message.
  | { type: "closed"; message: string };
