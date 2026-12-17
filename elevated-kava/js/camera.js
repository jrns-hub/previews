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

/** Move in on one spot: as `progress` goes 0 to 1 it grows by `zoom` and slides to `screenTarget`. */
export function moveToward(photo, crop, spot, { zoom, screenTarget, progress, sway }) {
  const distance = photo.distanceAt(spot.x, spot.y);
  const magnified = zoom ** progress;
  const cameraZ = distance * (1 - 1 / magnified);

  const startX = (spot.x - crop.centerX) / crop.width;
  const startY = (spot.y - crop.centerY) / crop.height;
  const x = mix(startX + sway.x, screenTarget.x, progress);
  const y = mix(startY + sway.y, screenTarget.y, progress);

  return {
    camera: {
      x: startX * distance - x * (distance - cameraZ),
      y: startY * distance - y * (distance - cameraZ),
      z: cameraZ,
    },
    spotOnScreen: { x: x / LENS + 0.5, y: y / LENS + 0.5 },
    magnified,
  };
}

/** Walk through an opening in a photo. `window` is where the opening is on screen, for drawing the next room in it. */
export function walkThrough(photo, crop, opening, progress, sway) {
  const halfWidth = opening.width / 2 / crop.width;
  const halfHeight = opening.height / 2 / crop.height;
  const { camera, spotOnScreen, magnified } = moveToward(photo, crop, opening, {
    zoom: OPENING_FILLS_SCREEN / Math.min(halfWidth, halfHeight),
    screenTarget: { x: 0, y: 0 },
    progress, sway,
  });
  const reachX = halfWidth * magnified / LENS;
  const reachY = halfHeight * magnified / LENS;
  return {
    camera,
    window: {
      left: spotOnScreen.x - reachX, top: spotOnScreen.y - reachY,
      right: spotOnScreen.x + reachX, bottom: spotOnScreen.y + reachY,
    },
  };
}
