import { describe, expect, it } from "vitest";
import { DuelError, DuelRoom, type DuelLocation } from "./duelRoom";
import { AFTER_FIRST_GUESS_SECONDS, INTRO_SECONDS, MAX_ROUNDS, ROUND_SECONDS, START_HEALTH } from "./rules";

const PARIS: DuelLocation = { lat: 48.8566, lng: 2.3522, country: "France" };
const TOKYO: DuelLocation = { lat: 35.6762, lng: 139.6503, country: "Japan" };
const LIMA: DuelLocation = { lat: -12.0464, lng: -77.0428, country: "Peru" };
const T0 = 1_000_000;

let seq = 0;
function join(room: DuelRoom, name: string, team?: "a" | "b") {
  const id = `p${++seq}`;
  room.addPlayer({ id, token: `token-${id}-xxxxxxxx`, name, userId: null, team });
  return id;
}

function startedDuel(mode: "1v1" | "2v2" = "1v1", locations = [PARIS, TOKYO, LIMA]) {
  const room = new DuelRoom({ id: "d1", mode, ranked: false });
  const ids = mode === "1v1" ? [join(room, "Ana", "a"), join(room, "Ben", "b")] : [join(room, "Ana", "a"), join(room, "Cai", "a"), join(room, "Ben", "b"), join(room, "Dee", "b")];
  room.start(locations, T0);
  room.advance(T0 + INTRO_SECONDS * 1000); // intro → round 1
  return { room, ids };
}

describe("a 1 vs 1 duel", () => {
  it("starts with an intro, then round 1 with full health and a 60 s clock", () => {
    const room = new DuelRoom({ id: "d1", mode: "1v1", ranked: false });
    const a = join(room, "Ana");
    join(room, "Ben");
    room.start([PARIS], T0);
    expect(room.viewFor(a).phase).toBe("intro");
    room.advance(T0 + 4000);
    const view = room.viewFor(a);
    expect(view.phase).toBe("round");
    expect(view.health).toEqual({ a: START_HEALTH, b: START_HEALTH });
    expect(view.endsAt).toBe(T0 + 4000 + ROUND_SECONDS * 1000);
  });

  it("puts the two players on opposite teams", () => {
    const { room, ids } = startedDuel();
    const view = room.viewFor(ids[0]);
    expect(view.players.map((player) => player.team)).toEqual(["a", "b"]);
  });

  it("gives the other player 15 s once someone has guessed", () => {
    const { room, ids } = startedDuel();
    const now = T0 + 10_000;
    room.guess(ids[0], PARIS, now);
    expect(room.viewFor(ids[1]).endsAt).toBe(now + AFTER_FIRST_GUESS_SECONDS * 1000);
  });

  it("takes the points gap from the worse guesser's health", () => {
    const { room, ids } = startedDuel();
    room.guess(ids[0], PARIS, T0 + 5000); // perfect: 5000 points
    room.guess(ids[1], { lat: 52.52, lng: 13.405 }, T0 + 6000); // Berlin, ~880 km away
    expect(room.everyoneGuessed()).toBe(true);
    room.endRound(T0 + 7000);
    const view = room.viewFor(ids[0]);
    expect(view.phase).toBe("results");
    expect(view.result?.teamScores.a).toBe(5000);
    expect(view.result?.damage?.team).toBe("b");
    expect(view.health.b).toBe(START_HEALTH - view.result!.damage!.amount);
    expect(view.health.a).toBe(START_HEALTH);
  });

  it("ends the duel as soon as a side's health reaches 0", () => {
    const { room, ids } = startedDuel();
    room.guess(ids[0], PARIS, T0 + 5000); // 5000 points
    room.endRound(T0 + 30_000); // Ben never guessed: 0 points → 5000 damage
    const view = room.viewFor(ids[1]);
    expect(view.phase).toBe("final");
    expect(view.health.b).toBe(0);
    expect(view.winner).toBe("a");
    expect(view.history).toHaveLength(1);
  });

  it("counts an unlocked pin when the time runs out", () => {
    const { room, ids } = startedDuel();
    room.pin(ids[1], PARIS);
    room.guess(ids[0], { lat: 40.4168, lng: -3.7038 }, T0 + 5000); // Madrid
    room.endRound(T0 + 30_000);
    expect(room.viewFor(ids[0]).result?.damage?.team).toBe("a");
  });

  it("refuses a second guess and guesses outside a round", () => {
    const { room, ids } = startedDuel();
    room.guess(ids[0], PARIS, T0 + 5000);
    expect(() => room.guess(ids[0], PARIS, T0 + 6000)).toThrow(DuelError);
    room.endRound(T0 + 7000);
    expect(() => room.guess(ids[1], PARIS, T0 + 8000)).toThrow(DuelError);
  });

  it("hides the answer during the round and shows it in the results", () => {
    const { room, ids } = startedDuel();
    expect(room.viewFor(ids[0]).result).toBeNull();
    room.guess(ids[0], TOKYO, T0 + 5000);
    room.guess(ids[1], LIMA, T0 + 5000);
    room.endRound(T0 + 6000);
    expect(room.viewFor(ids[0]).result?.answer).toEqual({ lat: PARIS.lat, lng: PARIS.lng });
  });

  it("forfeits when a player leaves mid-duel", () => {
    const { room, ids } = startedDuel();
    room.removePlayer(ids[1]);
    const view = room.viewFor(ids[0]);
    expect(view.phase).toBe("final");
    expect(view.winner).toBe("a");
  });

  it("doesn't show the loser as having left when they go after the duel is over", () => {
    const { room, ids } = startedDuel("1v1", [PARIS]);
    room.guess(ids[0], PARIS, T0 + 5000);
    room.guess(ids[1], TOKYO, T0 + 5000);
    room.endRound(T0 + 6000);
    room.advance(T0 + 20_000);
    expect(room.viewFor(ids[0]).winner).toBe("a");
    // The loser presses Home or "Find another duel", or closes the tab: the winner's screen mustn't change
    // to "Your opponent left the duel."
    room.removePlayer(ids[1]);
    const view = room.viewFor(ids[0]);
    expect(view.winner).toBe("a");
    expect(view.players.find((player) => player.id === ids[1])?.left).toBe(false);
  });

  it("ends on health when the places run out, and calls equal health a draw", () => {
    const { room, ids } = startedDuel("1v1", [PARIS]);
    room.guess(ids[0], PARIS, T0 + 5000);
    room.guess(ids[1], PARIS, T0 + 5000);
    room.endRound(T0 + 6000); // a tie: no damage
    room.advance(T0 + 20_000);
    expect(room.viewFor(ids[0]).winner).toBe("draw");
  });

  it("never plays more than MAX_ROUNDS rounds", () => {
    const many = Array.from({ length: MAX_ROUNDS + 5 }, () => PARIS);
    const { room } = startedDuel("1v1", many);
    for (let round = 0; round < MAX_ROUNDS + 5 && room.phase !== "final"; round++) {
      room.endRound(T0); // nobody guesses: a tie every round
      room.advance(T0);
    }
    expect(room.roundNumber).toBe(MAX_ROUNDS);
    expect(room.phase).toBe("final");
  });
});

describe("a 2 vs 2 duel", () => {
  it("counts each team's best guess", () => {
    const { room, ids } = startedDuel("2v2");
    const [ana, cai, ben, dee] = ids;
    room.guess(ana, LIMA, T0 + 5000); // far
    room.guess(cai, PARIS, T0 + 5000); // perfect → team a = 5000
    room.guess(ben, { lat: 50.85, lng: 4.35 }, T0 + 5000); // Brussels
    room.guess(dee, TOKYO, T0 + 5000);
    room.endRound(T0 + 6000);
    const result = room.viewFor(ana).result!;
    expect(result.teamScores.a).toBe(5000);
    expect(result.teamScores.b).toBe(result.guesses.find((guess) => guess.playerId === ben)!.score);
    expect(result.damage?.team).toBe("b");
  });

  it("plays on when one teammate leaves, and forfeits when both have left", () => {
    const { room, ids } = startedDuel("2v2");
    room.removePlayer(ids[2]);
    expect(room.phase).toBe("round");
    room.removePlayer(ids[3]);
    expect(room.phase).toBe("final");
    expect(room.winner).toBe("a");
  });
});

describe("playing again with the same teammate (2 vs 2)", () => {
  // A finished public 2 vs 2: Ana + Cai (team a) beat Ben + Dee (team b).
  function finishedDuel() {
    const { room, ids } = startedDuel("2v2", [PARIS]);
    const [ana, cai, ben, dee] = ids;
    room.guess(ana, PARIS, T0 + 5000);
    room.guess(cai, PARIS, T0 + 5000);
    room.guess(ben, TOKYO, T0 + 5000);
    room.guess(dee, TOKYO, T0 + 5000);
    room.endRound(T0 + 6000);
    room.advance(T0 + 20_000);
    expect(room.phase).toBe("final");
    return { room, ana, cai, ben, dee };
  }

  it("shows who wants to play again, and returns the team once both teammates do", () => {
    const { room, ana, cai } = finishedDuel();
    expect(room.votePlayAgain(ana)).toBeNull(); // Cai hasn't decided yet
    expect(room.viewFor(cai).players.find((player) => player.id === ana)?.playAgain).toBe(true);
    const team = room.votePlayAgain(cai);
    expect(team?.map((member) => member.id).sort()).toEqual([ana, cai].sort());
    expect(team?.[0]).toMatchObject({ name: expect.any(String), userId: null });
  });

  it("doesn't count a teammate who has gone", () => {
    const { room, ana, cai } = finishedDuel();
    room.votePlayAgain(cai);
    room.removePlayer(cai); // Cai pressed Home after voting
    const view = room.viewFor(ana);
    expect(view.players.find((player) => player.id === cai)).toMatchObject({ connected: false, playAgain: false, left: false });
    expect(room.votePlayAgain(ana)).toBeNull();
  });

  it("forgets the vote of a teammate whose connection drops", () => {
    const { room, ana, cai } = finishedDuel();
    room.votePlayAgain(cai);
    room.setConnected(cai, false);
    expect(room.votePlayAgain(ana)).toBeNull();
  });

  it("is only for public 2 vs 2 duels that are over", () => {
    const { room, ids } = startedDuel("2v2");
    expect(() => room.votePlayAgain(ids[0])).toThrow(DuelError); // still playing
    const oneVsOne = startedDuel("1v1", [PARIS]);
    oneVsOne.room.removePlayer(oneVsOne.ids[1]);
    expect(() => oneVsOne.room.votePlayAgain(oneVsOne.ids[0])).toThrow(DuelError);
  });
});

describe("a private duel lobby", () => {
  it("splits friends evenly, lets them switch team, and only the creator starts it", () => {
    const room = new DuelRoom({ id: "d2", mode: "2v2", ranked: false, code: "123456" });
    const host = join(room, "Ana");
    const second = join(room, "Ben");
    expect(room.viewFor(host).players.map((player) => player.team)).toEqual(["a", "b"]);
    room.switchTeam(second); // b → a
    expect(() => join(room, "Cai", "a")).toThrow("That team is full.");
    join(room, "Cai");
    const fourth = join(room, "Dee");
    expect(room.isFull()).toBe(true);
    expect(() => room.checkCanStart(fourth)).toThrow("Only the player who created the duel can start it.");
    expect(() => room.checkCanStart(host)).not.toThrow();
  });

  it("waits until both teams are full", () => {
    const room = new DuelRoom({ id: "d3", mode: "1v1", ranked: false, code: "654321" });
    const host = join(room, "Ana");
    expect(() => room.checkCanStart(host)).toThrow("Waiting for players: 1 of 2 have joined.");
  });

  it("is disbanded when its creator leaves before it starts", () => {
    const room = new DuelRoom({ id: "d4", mode: "1v1", ranked: false, code: "111111" });
    const host = join(room, "Ana");
    join(room, "Ben");
    expect(room.removePlayer(host)).toEqual({ disband: true });
  });

  it("refuses the same account twice", () => {
    const room = new DuelRoom({ id: "d5", mode: "1v1", ranked: false, code: "222222" });
    room.addPlayer({ id: "x1", token: "token-x1-xxxxxxxx", name: "Ana", userId: "user-1" });
    expect(() => room.addPlayer({ id: "x2", token: "token-x2-xxxxxxxx", name: "Ana", userId: "user-1" })).toThrow(DuelError);
  });
});
