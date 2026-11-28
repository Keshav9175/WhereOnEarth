import { describe, expect, it } from "vitest";
import {
  centerKeepingPointAtPixel,
  panCenterForRotatedDrag,
  panoramaPovForRotatedDrag,
  rotatedMapPixelToCoordinates,
  screenDeltaToRotatedMapDelta,
  screenToRotatedMapPixel,
} from "./rotatedMapInteraction";

describe("rotated map touch coordinates", () => {
  it("maps screen coordinates back to landscape map pixels after clockwise rotation", () => {
    expect(screenToRotatedMapPixel(270, 140, { top: 40, right: 310 })).toEqual({ x: 100, y: 40 });
  });

  it("maps screen drag deltas back to landscape axes", () => {
    expect(screenDeltaToRotatedMapDelta({ x: 12, y: -8 })).toEqual({ x: -8, y: -12 });
  });

  it("resolves the center pixel to the map center", () => {
    expect(rotatedMapPixelToCoordinates({ x: 200, y: 100 }, { width: 400, height: 200 }, { lat: 0, lng: 0 }, 2)).toEqual({
      lat: 0,
      lng: 0,
    });
  });

  it("pans the map opposite the finger movement after axis rotation", () => {
    const center = panCenterForRotatedDrag({ lat: 0, lng: 0 }, 2, { x: 0, y: 20 });
    expect(center.lng).toBeLessThan(0);
    expect(center.lat).toBeCloseTo(0);
  });
});

describe("rotated Street View drags", () => {
  // In the rotated stage the player's "right" is physical screen down (+y) and "down" is screen left (−x).
  const start = { heading: 100, pitch: 0 };

  it("turns left when the player swipes right, at Google's native rate", () => {
    const pov = panoramaPovForRotatedDrag(start, 0, 839, { x: 0, y: 100 });
    expect(pov.heading).toBeCloseTo(100 - (188 * 100) / 839);
    expect(pov.pitch).toBeCloseTo(0);
  });

  it("looks up when the player swipes down (the scene follows the finger)", () => {
    const pov = panoramaPovForRotatedDrag(start, 0, 839, { x: -100, y: 0 });
    expect(pov.heading).toBeCloseTo(100);
    expect(pov.pitch).toBeCloseTo((188 * 100) / 839);
  });

  it("turns half as far one zoom level closer", () => {
    const pov = panoramaPovForRotatedDrag(start, 1, 839, { x: 0, y: 100 });
    expect(pov.heading).toBeCloseTo(100 - (188 * 100) / 839 / 2);
  });

  it("keeps the heading in 0–360 and the pitch within ±90", () => {
    const pov = panoramaPovForRotatedDrag({ heading: 5, pitch: 80 }, 0, 400, { x: -400, y: 100 });
    expect(pov.heading).toBeGreaterThanOrEqual(0);
    expect(pov.heading).toBeLessThan(360);
    expect(pov.pitch).toBe(90);
  });
});

describe("rotated map pinch zoom", () => {
  const size = { width: 400, height: 200 };

  it("centers on the anchor when it sits in the middle of the map", () => {
    const center = centerKeepingPointAtPixel({ lat: 10, lng: 20 }, 3, { x: 200, y: 100 }, size);
    expect(center.lat).toBeCloseTo(10);
    expect(center.lng).toBeCloseTo(20);
  });

  it("keeps the pinched place under the fingers at the new zoom", () => {
    const anchor = { lat: 48.85, lng: 2.35 };
    const pixel = { x: 300, y: 60 };
    const center = centerKeepingPointAtPixel(anchor, 5, pixel, size);
    const underFingers = rotatedMapPixelToCoordinates(pixel, size, center, 5);
    expect(underFingers.lat).toBeCloseTo(anchor.lat);
    expect(underFingers.lng).toBeCloseTo(anchor.lng);
  });
});
