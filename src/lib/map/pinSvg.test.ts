import { describe, expect, it } from "vitest";
import { ANSWER_PIN_SVG, GUESS_PIN_SVG, guessPinSvg, numberedAnswerPinSvg, PIN_HEIGHT, PIN_TIP_Y, PIN_WIDTH, playerPinSvg } from "./pinSvg";

describe("guess pin and answer flag", () => {
  it("shows pins at full size on a 40×54 grid, anchored at the tip", () => {
    expect([PIN_WIDTH, PIN_HEIGHT, PIN_TIP_Y]).toEqual([40, 54, 50]);
  });

  it("draws the plain guess pin as a teardrop with a hole and no label", () => {
    expect(GUESS_PIN_SVG).toContain('r="7" fill="white"');
    expect(GUESS_PIN_SVG).not.toContain("<text");
  });

  it("plants a SHORT answer flag: the pole's foot on the pin tip, the pole only 27 units tall", () => {
    // The pole runs from y=23 down to the tip at y=50, in the middle of the 40-wide picture.
    expect(ANSWER_PIN_SVG).toContain('<rect x="18.7" y="23" width="2.6" height="27"');
    expect(ANSWER_PIN_SVG).toContain('viewBox="0 0 40 54"');
    expect(ANSWER_PIN_SVG).not.toContain("<text");
  });

  it("puts the player's mascot or uploaded picture in their guess pin", () => {
    const mascot = guessPinSvg({ kind: "mascot", id: "pinny" });
    expect(mascot).toContain('<svg x="8" y="7" width="24" height="24"');
    expect(mascot).toContain('clip-path="url(#pin-pic-guess)"');
    const image = guessPinSvg({ kind: "image", url: "/api/avatars/u1?v=2" });
    expect(image).toContain('<image href="/api/avatars/u1?v=2"');
  });

  it("never lets a picture address break out of the SVG", () => {
    const svg = guessPinSvg({ kind: "image", url: '/x" onload="alert(1)' });
    expect(svg).not.toContain('" onload="');
    expect(svg).toContain("&quot;");
  });

  it("writes the round number on the numbered flag's cloth", () => {
    const svg = numberedAnswerPinSvg(3);
    expect(svg).toContain(">3</text>");
    expect(svg).toContain('id="flag-drop-answer-3"');
  });
});

describe("playerPinSvg", () => {
  it("shows the player's first letter, upper-cased", () => {
    expect(playerPinSvg("#dc2626", "keshav", "p1")).toContain(">K</text>");
    expect(playerPinSvg("#dc2626", "Émile", "p2")).toContain(">É</text>");
  });

  it("never puts markup from a name or colour into the SVG", () => {
    const svg = playerPinSvg('red" onload="alert(1)', "<script>", "p3");
    expect(svg).not.toContain("<script");
    expect(svg).not.toContain("onload");
    expect(svg).toContain(">S</text>");
  });

  it("uses a question mark when the name has no letters", () => {
    expect(playerPinSvg("#dc2626", "!!!", "p4")).toContain(">?</text>");
  });

  it("shows the player's picture instead of the letter, in the player's own colour", () => {
    const svg = playerPinSvg("#dc2626", "keshav", "p5", { kind: "mascot", id: "globo" });
    expect(svg).toContain('fill="#dc2626"');
    expect(svg).toContain("clip-path");
    expect(svg).not.toContain("<text");
  });
});
