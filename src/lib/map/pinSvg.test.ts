import { describe, expect, it } from "vitest";
import { ANSWER_PIN_SVG, GUESS_PIN_SVG, numberedAnswerPinSvg, playerPinSvg } from "./pinSvg";

describe("guess pin and answer flag", () => {
  it("draws the plain guess pin as a teardrop with a hole and no label", () => {
    expect(GUESS_PIN_SVG).toContain('r="5.5" fill="white"');
    expect(GUESS_PIN_SVG).not.toContain("<text");
  });

  it("plants the answer flag's pole foot on the pin tip, so maps anchor it like a pin", () => {
    // The pole runs from y=6 down to the tip at y=45 (6 + 39), in the middle of the 34-wide picture.
    expect(ANSWER_PIN_SVG).toContain('<rect x="15.9" y="6" width="2.2" height="39"');
    expect(ANSWER_PIN_SVG).toContain('viewBox="0 0 34 50"');
    expect(ANSWER_PIN_SVG).not.toContain("<text");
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
});
