import type { AvatarRef } from "@/lib/avatars/mascots";
import { haversineDistanceKm } from "@/lib/game/distance";
import { calculateScore } from "@/lib/game/scoring";
import type { Coordinates } from "@/types/geo";
import type { DuelGuess, DuelPhase, DuelPlayer, DuelRoundResult, DuelView, RatingChange } from "./protocol";
import {
  AFTER_FIRST_GUESS_SECONDS,
  INTRO_SECONDS,
  MAX_ROUNDS,
  RESULTS_SECONDS,
  ROUND_SECONDS,
  START_HEALTH,
  TEAM_SIZE,
  damageMultiplier,
  otherTeam,
  roundDamage,
  teamRoundScore,
  type DuelMode,
  type Team,
} from "./rules";

// The rules of ONE duel, as plain code: no network, no database, no timers. The duel server feeds it events
// ("Ana guessed", "time is up", "Ben left") and sends each player the view it produces. Because it's plain
// code, every rule is covered by automated tests (duelRoom.test.ts).

export type DuelLocation = Coordinates & { country: string };

type Player = {
  id: string;
  token: string; // secret, lets this player rejoin after a refresh
  name: string;
  avatar: AvatarRef | null;
  userId: string | null; // signed-in account, or null for a guest
  rating: number | null; // ranked duels only
  team: Team;
  connected: boolean;
  left: boolean;
};

type Round = {
  location: DuelLocation;
  endsAt: number;
  guesses: Map<string, DuelGuess>; // locked: the player pressed Guess
  // Each player's latest pin that is NOT locked yet. When time runs out it counts as their guess.
  pins: Map<string, Coordinates>;
};

export class DuelError extends Error {}

export class DuelRoom {
  readonly id: string;
  readonly mode: DuelMode;
  readonly ranked: boolean;
  readonly code: string | null; // private duels only
  readonly mapName: string;
  hostId: string | null = null;
  phase: DuelPhase = "lobby";
  health: Record<Team, number> = { a: START_HEALTH, b: START_HEALTH };
  nextAt: number | null = null;
  winner: Team | "draw" | null = null;
  ratingChanges: Record<string, RatingChange> | null = null;
  readonly history: DuelRoundResult[] = [];
  private players = new Map<string, Player>();
  // After a public 2 vs 2: who pressed "Play again together" (and is still here).
  private playAgainVotes = new Set<string>();
  private locations: DuelLocation[] = [];
  private rounds: Round[] = [];

  constructor(options: { id: string; mode: DuelMode; ranked: boolean; code?: string | null; mapName?: string }) {
    this.id = options.id;
    this.mode = options.mode;
    this.ranked = options.ranked;
    this.code = options.code ?? null;
    this.mapName = options.mapName ?? "World";
  }

  get teamSize() {
    return TEAM_SIZE[this.mode];
  }
  get currentRound() {
    return this.rounds.at(-1) ?? null;
  }
  get roundNumber() {
    return this.rounds.length;
  }
  get playerCount() {
    return this.players.size;
  }
  get connectedCount() {
    return [...this.players.values()].filter((player) => player.connected).length;
  }
  get isOver() {
    return this.phase === "final";
  }
  playerIds() {
    return [...this.players.keys()];
  }
  // Everyone still playing (not left), with what the rating update needs.
  roster() {
    return [...this.players.values()].map(({ id, userId, rating, team, left }) => ({ id, userId, rating, team, left }));
  }
  private teamCount(team: Team) {
    return [...this.players.values()].filter((player) => player.team === team).length;
  }
  private activeMembers(team: Team) {
    return [...this.players.values()].filter((player) => player.team === team && !player.left);
  }
  isFull() {
    return this.teamCount("a") === this.teamSize && this.teamCount("b") === this.teamSize;
  }

  // ---------- Lobby ----------

  addPlayer(input: {
    id: string;
    token: string;
    name: string;
    userId: string | null;
    avatar?: AvatarRef | null;
    rating?: number | null;
    team?: Team;
  }) {
    if (this.phase !== "lobby") throw new DuelError("This duel has already started.");
    if (this.isFull()) throw new DuelError("This duel is full.");
    if (input.userId && [...this.players.values()].some((player) => player.userId === input.userId)) {
      throw new DuelError("You're already in this duel (in another tab?).");
    }
    // Fill the smaller team first, so friends arriving one by one end up evenly split.
    const team = input.team ?? (this.teamCount("a") <= this.teamCount("b") ? "a" : "b");
    if (this.teamCount(team) >= this.teamSize) throw new DuelError("That team is full.");
    this.players.set(input.id, {
      id: input.id,
      token: input.token,
      name: input.name,
      avatar: input.avatar ?? null,
      userId: input.userId,
      rating: input.rating ?? null,
      team,
      connected: true,
      left: false,
    });
    // A private duel belongs to whoever created it: they press Start.
    if (this.code && !this.hostId) this.hostId = input.id;
  }

  playerForToken(token: string): string | null {
    for (const player of this.players.values()) if (player.token === token && !player.left) return player.id;
    return null;
  }

  setConnected(playerId: string, connected: boolean) {
    const player = this.players.get(playerId);
    if (player && !player.left) player.connected = connected;
    if (!connected) this.playAgainVotes.delete(playerId); // gone: can't play again together
  }

  // "Play again together" after a public 2 vs 2. Returns the whole team (to search together for new opponents)
  // once every teammate wants to, otherwise null. A teammate who has gone can't be waited for: the player then
  // looks for a new duel on their own.
  votePlayAgain(playerId: string): { id: string; name: string; avatar: AvatarRef | null; userId: string | null }[] | null {
    const player = this.players.get(playerId);
    if (!player || player.left || !player.connected) throw new DuelError("You're not in this duel.");
    if (this.phase !== "final") throw new DuelError("The duel isn't over yet.");
    if (this.mode !== "2v2" || this.code) throw new DuelError("Playing again together is for 2 vs 2 searches.");
    this.playAgainVotes.add(playerId);
    const team = [...this.players.values()].filter((member) => member.team === player.team);
    if (!team.every((member) => member.connected && !member.left && this.playAgainVotes.has(member.id))) return null;
    return team.map(({ id, name, avatar, userId }) => ({ id, name, avatar, userId }));
  }

  switchTeam(playerId: string) {
    const player = this.players.get(playerId);
    if (!player) throw new DuelError("You're not in this duel.");
    if (this.phase !== "lobby") throw new DuelError("Teams are fixed once the duel starts.");
    const target = otherTeam(player.team);
    if (this.teamCount(target) >= this.teamSize) throw new DuelError("The other team is full.");
    player.team = target;
  }

  checkCanStart(playerId: string) {
    if (this.code && playerId !== this.hostId) throw new DuelError("Only the player who created the duel can start it.");
    if (this.phase !== "lobby") throw new DuelError("The duel has already started.");
    if (!this.isFull()) {
      throw new DuelError(`Waiting for players: ${this.playerCount} of ${this.teamSize * 2} have joined.`);
    }
  }

  // Locations are picked by the server (database) and handed in; round 1 begins after the intro screen.
  start(locations: DuelLocation[], now: number) {
    if (this.phase !== "lobby" || !this.isFull()) throw new DuelError("The duel can't start yet.");
    if (locations.length === 0) throw new DuelError("No places to play on this map.");
    this.locations = locations.slice(0, MAX_ROUNDS);
    this.phase = "intro";
    this.nextAt = now + INTRO_SECONDS * 1000;
  }

  // ---------- Rounds ----------

  // Called by the server's timer: intro → round 1, results → next round (or the end).
  advance(now: number) {
    if (this.phase !== "intro" && this.phase !== "results") return;
    if (this.rounds.length >= this.locations.length) return this.finishByHealth();
    const location = this.locations[this.rounds.length];
    this.rounds.push({ location, endsAt: now + ROUND_SECONDS * 1000, guesses: new Map(), pins: new Map() });
    this.phase = "round";
    this.nextAt = null;
  }

  private requireRoundPlayer(playerId: string) {
    const round = this.currentRound;
    if (this.phase !== "round" || !round) throw new DuelError("There's no round to guess in.");
    const player = this.players.get(playerId);
    if (!player || player.left) throw new DuelError("You're not playing in this duel.");
    return round;
  }

  pin(playerId: string, point: Coordinates) {
    const round = this.currentRound;
    const player = this.players.get(playerId);
    if (this.phase !== "round" || !round || !player || player.left || round.guesses.has(playerId)) return;
    round.pins.set(playerId, { lat: point.lat, lng: point.lng });
  }

  // The SERVER works out distance and points from the true location (the browser only sends a point).
  private scoreGuess(round: Round, playerId: string, point: Coordinates) {
    const distanceKm = haversineDistanceKm(point, round.location);
    round.guesses.set(playerId, { playerId, lat: point.lat, lng: point.lng, distanceKm, score: calculateScore(distanceKm) });
    round.pins.delete(playerId);
  }

  guess(playerId: string, point: Coordinates, now: number) {
    const round = this.requireRoundPlayer(playerId);
    if (round.guesses.has(playerId)) throw new DuelError("You've already guessed this round.");
    this.scoreGuess(round, playerId, point);
    // Once anybody has guessed, everybody else has at most AFTER_FIRST_GUESS_SECONDS left.
    round.endsAt = Math.min(round.endsAt, now + AFTER_FIRST_GUESS_SECONDS * 1000);
  }

  // Every connected player still in the duel has guessed → the round can end early.
  // (Nobody connected at all: wait for the clock, they may be refreshing.)
  everyoneGuessed() {
    const round = this.currentRound;
    if (this.phase !== "round" || !round || round.guesses.size === 0) return false;
    return [...this.players.values()].every((player) => player.left || !player.connected || round.guesses.has(player.id));
  }

  // Time's up (or everyone guessed): score the teams, apply the damage, and either show the results or end.
  endRound(now: number) {
    const round = this.currentRound;
    if (this.phase !== "round" || !round) return;
    for (const [playerId, point] of round.pins) this.scoreGuess(round, playerId, point);

    const scoresOf = (team: Team) =>
      [...round.guesses.values()].filter((guess) => this.players.get(guess.playerId)?.team === team).map((guess) => guess.score);
    const teamScores = { a: teamRoundScore(scoresOf("a")), b: teamRoundScore(scoresOf("b")) };
    const damage = roundDamage(teamScores, this.roundNumber);
    if (damage) this.health[damage.team] = Math.max(0, this.health[damage.team] - damage.amount);

    this.history.push({
      roundNumber: this.roundNumber,
      answer: { lat: round.location.lat, lng: round.location.lng },
      country: round.location.country,
      guesses: [...round.guesses.values()],
      teamScores,
      multiplier: damageMultiplier(this.roundNumber),
      damage,
      health: { ...this.health },
    });

    if (this.health.a === 0 || this.health.b === 0) {
      this.winner = this.health.a === 0 ? "b" : "a";
      this.phase = "final";
      this.nextAt = null;
      return;
    }
    this.phase = "results";
    this.nextAt = now + RESULTS_SECONDS * 1000;
  }

  // Out of rounds (MAX_ROUNDS, or the map ran out of places): more health wins.
  private finishByHealth() {
    this.winner = this.health.a === this.health.b ? "draw" : this.health.a > this.health.b ? "a" : "b";
    this.phase = "final";
    this.nextAt = null;
  }

  // A player leaves (or lost connection for good). In the lobby they simply go; if the creator of a private
  // duel leaves, it's disbanded (returns true). Mid-duel their team plays on without them — and a team with
  // nobody left forfeits.
  removePlayer(playerId: string): { disband: boolean } {
    const player = this.players.get(playerId);
    if (!player) return { disband: false };
    if (this.phase === "lobby") {
      this.players.delete(playerId);
      return { disband: playerId === this.hostId };
    }
    // Going after the end (Home, "Find another duel", closing the tab) doesn't change the result: marking them as
    // left would make the winner's screen say the opponent left, as if it had been a forfeit. They're just not
    // here any more — which their teammate sees (they can't play again together).
    if (this.phase === "final") {
      this.setConnected(playerId, false);
      return { disband: false };
    }
    player.left = true;
    player.connected = false;
    this.currentRound?.pins.delete(playerId);
    if (this.activeMembers(player.team).length === 0) {
      this.winner = otherTeam(player.team);
      this.phase = "final";
      this.nextAt = null;
    }
    return { disband: false };
  }

  setRatingChanges(changes: Record<string, RatingChange>) {
    this.ratingChanges = changes;
    for (const [playerId, change] of Object.entries(changes)) {
      const player = this.players.get(playerId);
      if (player) player.rating = change.after;
    }
  }

  // ---------- What each player sees ----------

  viewFor(playerId: string): DuelView {
    const me = this.players.get(playerId);
    if (!me) throw new DuelError("You're not in this duel.");
    const round = this.currentRound;
    const inRound = this.phase === "round" && round !== null;
    const players: DuelPlayer[] = [...this.players.values()].map((player) => ({
      id: player.id,
      name: player.name,
      avatar: player.avatar,
      team: player.team,
      rating: this.ranked ? player.rating : null,
      signedIn: player.userId !== null,
      connected: player.connected,
      left: player.left,
      guessed: inRound ? round.guesses.has(player.id) : false,
      playAgain: this.playAgainVotes.has(player.id),
    }));
    const yourGuess = inRound ? round.guesses.get(playerId) : undefined;

    return {
      id: this.id,
      code: this.code,
      you: playerId,
      yourTeam: me.team,
      hostId: this.hostId,
      mode: this.mode,
      ranked: this.ranked,
      mapName: this.mapName,
      phase: this.phase,
      players,
      health: { ...this.health },
      roundNumber: this.roundNumber,
      multiplier: damageMultiplier(Math.max(1, this.roundNumber)),
      // Street View needs the place itself, so the round's location is shared while it's played — the same
      // trade-off as single player and party mode. Scores are still worked out only here, on the server.
      panorama: inRound ? { lat: round.location.lat, lng: round.location.lng } : null,
      endsAt: inRound ? round.endsAt : null,
      nextAt: this.nextAt,
      yourGuess: yourGuess ? { lat: yourGuess.lat, lng: yourGuess.lng } : null,
      result: this.phase === "results" || this.phase === "final" ? (this.history.at(-1) ?? null) : null,
      history: this.phase === "final" ? [...this.history] : [],
      winner: this.winner,
      ratingChanges: this.ratingChanges,
    };
  }
}
