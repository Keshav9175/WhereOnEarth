import { describe, expect, it } from "vitest";
import { DEFAULT_MAP_STYLE, isMapStyle, MAP_STYLES } from "./mapStyle";

describe("map styles", () => {
  it("offers the plain map, terrain and satellite, with the plain map first", () => {
    expect(MAP_STYLES.map((style) => style.id)).toEqual(["roadmap", "terrain", "hybrid"]);
    expect(DEFAULT_MAP_STYLE).toBe("roadmap");
  });

  it("only accepts the styles we offer (a saved value could be anything)", () => {
    expect(isMapStyle("hybrid")).toBe(true);
    expect(isMapStyle("satellite")).toBe(false);
    expect(isMapStyle(null)).toBe(false);
    expect(isMapStyle(42)).toBe(false);
  });
});
