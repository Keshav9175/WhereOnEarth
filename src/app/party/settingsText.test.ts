import { describe, expect, it } from "vitest";
import { settingsLine } from "./settingsText";

describe("settingsLine", () => {
  it("describes the default party game", () => {
    expect(
      settingsLine({ mapId: "world", mapName: "World", rounds: 5, roundSeconds: 60, movement: "moving", roadNames: false }),
    ).toBe("World · 5 rounds · 60 s each · Moving");
  });

  it("mentions no time limit, the Street View rule and shown road names", () => {
    expect(
      settingsLine({ mapId: "europe", mapName: "Europe", rounds: 10, roundSeconds: 0, movement: "nmpz", roadNames: true }),
    ).toBe("Europe · 10 rounds · no time limit · NMPZ · road names shown");
  });
});
