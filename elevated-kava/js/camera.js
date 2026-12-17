// The geometry of moving a camera into a flat photo.
//
// Distances are in units of "how far away the nearest thing in the photo is": 1 is the nearest, FARTHEST the back wall.
// Places in a photo run 0 to 1 from its top left. Places on screen run from -LENS / 2 to LENS / 2 around the middle.
import { mix } from './math.js';

export const FARTHEST = 4;

/** How much of the crop is in view. Under 1, so there is spare picture at the edges when the camera sways. */
export const LENS = 0.94;

// An opening is "walked through" once it reaches this far from the middle, safely past the screen edge at LENS / 2
const OPENING_FILLS_SCREEN = 0.6;

/** Depth maps store 1 for the nearest thing and 0 for the farthest, spaced evenly in 1 / distance. */
export const distanceFromDepth = depth => 1 / mix(1 / FARTHEST, 1, depth);

/** From lens units around the middle to a 0 to 1 fraction of the screen. */
export const toScreen = place => place / LENS + 0.5;

/** The largest crop of a photo that fills the screen, aimed at a spot. `maxHeight` zooms in on tall photos. */
export function cropToScreen(photo, screen, { aimX = 0.5, aimY = 0.5, maxHeight = 1 } = {}) {
  let width = Math.min(1, screen.aspect / photo.aspect);
  let height = Math.min(1, photo.aspect / screen.aspect);
  if (height > maxHeight) {
    width *= maxHeight / height;
    height = maxHeight;
  }
  return {
    width, height,
    centerX: mix(width / 2, 1 - width / 2, aimX),
    centerY: mix(height / 2, 1 - height / 2, aimY),
  };
}

/**
 * Walk through an opening in a photo as `progress` goes 0 to 1.
 * `window` is where the opening is on screen, for drawing the next room in it.
 */
export function walkThrough(photo, crop, opening, progress, sway) {
  const halfWidth = opening.width / 2 / crop.width;
  const halfHeight = opening.height / 2 / crop.height;
  const magnified = (OPENING_FILLS_SCREEN / Math.min(halfWidth, halfHeight)) ** progress;

  const distance = photo.distanceAt(opening.x, opening.y);
  const cameraZ = distance * (1 - 1 / magnified);
  const startX = (opening.x - crop.centerX) / crop.width;
  const startY = (opening.y - crop.centerY) / crop.height;
  const x = (startX + sway.x) * (1 - progress); // slides to the middle of the screen
  const y = (startY + sway.y) * (1 - progress);

  return {
    camera: {
      x: startX * distance - x * (distance - cameraZ),
      y: startY * distance - y * (distance - cameraZ),
      z: cameraZ,
    },
    window: {
      left: toScreen(x - halfWidth * magnified), top: toScreen(y - halfHeight * magnified),
      right: toScreen(x + halfWidth * magnified), bottom: toScreen(y + halfHeight * magnified),
    },
  };
}
