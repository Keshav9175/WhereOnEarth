import type { Coordinates } from "@/types/geo";

export type RotatedMapRect = {
  top: number;
  right: number;
};

const TILE_SIZE = 256;
const MAX_MERCATOR_LATITUDE = 85.05112878;

// A clockwise-rotated landscape viewport swaps the screen axes. Convert screen touches
// back into the Google map's unrotated landscape pixel coordinates.
export function screenToRotatedMapPixel(
  screenX: number,
  screenY: number,
  rect: RotatedMapRect,
): { x: number; y: number } {
  return { x: screenY - rect.top, y: rect.right - screenX };
}

export function screenDeltaToRotatedMapDelta(screenDelta: { x: number; y: number }): { x: number; y: number } {
  return { x: screenDelta.y, y: -screenDelta.x };
}

function toWorldPixel(point: Coordinates, zoom: number) {
  const latitude = Math.max(-MAX_MERCATOR_LATITUDE, Math.min(MAX_MERCATOR_LATITUDE, point.lat));
  const sin = Math.sin((latitude * Math.PI) / 180);
  const scale = TILE_SIZE * 2 ** zoom;
  return {
    x: ((point.lng + 180) / 360) * scale,
    y: (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * scale,
    scale,
  };
}

function fromWorldPixel(x: number, y: number, scale: number): Coordinates {
  const lng = (x / scale) * 360 - 180;
  const n = Math.PI - (2 * Math.PI * y) / scale;
  const lat = (180 / Math.PI) * Math.atan(Math.sinh(n));
  return { lat, lng };
}

// Resolve a tap in map-local pixels to geographic coordinates using Web Mercator.
export function rotatedMapPixelToCoordinates(
  pixel: { x: number; y: number },
  size: { width: number; height: number },
  center: Coordinates,
  zoom: number,
): Coordinates {
  const world = toWorldPixel(center, zoom);
  return fromWorldPixel(
    world.x + pixel.x - size.width / 2,
    world.y + pixel.y - size.height / 2,
    world.scale,
  );
}

// Pinch zoom: the map center that puts the geographic point `anchor` under the map-local `pixel`
// (the middle of the two fingers) at `zoom`, so the pinched place stays under the fingers.
export function centerKeepingPointAtPixel(
  anchor: Coordinates,
  zoom: number,
  pixel: { x: number; y: number },
  size: { width: number; height: number },
): Coordinates {
  const world = toWorldPixel(anchor, zoom);
  return fromWorldPixel(
    world.x - (pixel.x - size.width / 2),
    world.y - (pixel.y - size.height / 2),
    world.scale,
  );
}

// Measured on Google's own (unrotated) Street View drag: at zoom 0 a finger moving the full width of
// the panorama turns the view about 188°. The rate is the same on both axes, independent of the
// panorama's height, and halves with each zoom level.
const STREET_VIEW_DEGREES_PER_WIDTH = 188;

// Convert a screen-space finger drag on the rotated Street View into its new heading/pitch.
// Like Google's own drag, the scene follows the finger: right → turn left, down → look up.
export function panoramaPovForRotatedDrag(
  pov: { heading: number; pitch: number },
  zoom: number,
  viewWidth: number,
  screenDelta: { x: number; y: number },
): { heading: number; pitch: number } {
  const local = screenDeltaToRotatedMapDelta(screenDelta);
  const degreesPerPixel = STREET_VIEW_DEGREES_PER_WIDTH / (viewWidth * 2 ** zoom);
  const heading = (pov.heading - local.x * degreesPerPixel) % 360;
  return {
    heading: heading < 0 ? heading + 360 : heading,
    pitch: Math.max(-90, Math.min(90, pov.pitch + local.y * degreesPerPixel)),
  };
}

// Convert a screen-space finger drag to the corresponding center movement on the unrotated map.
export function panCenterForRotatedDrag(
  center: Coordinates,
  zoom: number,
  screenDelta: { x: number; y: number },
): Coordinates {
  const world = toWorldPixel(center, zoom);
  const localDeltaX = screenDelta.y;
  const localDeltaY = -screenDelta.x;
  return fromWorldPixel(
    world.x - localDeltaX,
    world.y - localDeltaY,
    world.scale,
  );
}
