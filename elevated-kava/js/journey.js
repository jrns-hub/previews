// What the camera does at each point of the scroll.
//
// `position` counts scenes from the landing: up to West is negative, down to Downtown is positive. See STOP below.
// Ranges like [1.12, 1.86] read "starts at 1.12 scenes, done by 1.86". All of it was tuned by eye, so nudge freely.
import { mix, ramp } from './math.js';
import { LENS, cropToScreen, toScreen, walkThrough } from './camera.js';

export const STOP = {
  baboon: -3, westBar: -2, dragonStairs: -1,
  landing: 0,
  downtown: 1, stairs: 2, lounge: 3, bar: 4, stage: 5, menu: 6,
};

// Where things sit in their photos, as fractions of the picture measured to the middle of the thing
const TOP_OF_WEST_STAIRS = { x: 0.27, y: 0.33, width: 0.3, height: 0.2 };
const DOOR_GLASS = { x: 0.48, y: 0.689, width: 0.2, height: 0.37 };
const LOUNGE_DOORWAY = { x: 0.535, y: 0.935, width: 0.3, height: 0.13 };
const BALL_ON_STAGE = { x: 0.4331, y: 0.1748, radius: 0.0385 };

const ROOM_SWAY = 2; // photos seen from mid-room can take more movement than ones we walk through
const wordsShadeAt = (position, stop) => ramp([0.5, 0.12], Math.abs(position - stop));

/** A slow push into a room, drifting with the pointer. */
function lookAround(sway, { x = 0, y = 0, z = 0 }) {
  return { x: x - sway.x * ROOM_SWAY, y: y - sway.y * ROOM_SWAY, z };
}

function drawWest({ position, seam, sway, screen, photos, paint }) {
  const climbed = -position;
  const { dragonStairs, westBar, baboon } = photos;
  const intoBar = ramp([1.12, 1.86], climbed);

  if (dragonStairs && seam > 0 && intoBar < 1) {
    const openingUp = ramp([0, 0.8], climbed);
    const crop = cropToScreen(dragonStairs, screen, {
      aimX: screen.isPortrait ? 0.3 : 0.5,
      aimY: mix(0.47, 0.42, openingUp),
      maxHeight: screen.isPortrait ? 0.8 : 1,
    });
    const { camera, window } = walkThrough(dragonStairs, crop, TOP_OF_WEST_STAIRS, intoBar, sway);
    camera.z += mix(-0.05, 0.16, ramp([0, 1.1], climbed)) * (1 - intoBar);
    paint(dragonStairs, crop, {
      camera,
      window: { left: -1, top: -1, right: 2, bottom: seam < 1 ? seam : 2 },
      captionShade: wordsShadeAt(position, STOP.dragonStairs),
    });

    if (westBar && intoBar > 0.4) {
      paint(westBar, cropToScreen(westBar, screen, { aimX: 0.4 }), {
        camera: { x: 0, y: 0, z: -0.4 * (1 - intoBar) }, window, opacity: ramp([0.4, 0.72], intoBar),
      });
    }
  }

  if (westBar && intoBar === 1 && climbed < 2.72) {
    const across = ramp([1.85, 2.75], climbed);
    paint(westBar, cropToScreen(westBar, screen, { aimX: screen.isPortrait ? mix(0.3, 0.62, across) : 0.5 }), {
      camera: lookAround(sway, { x: mix(0, 0.06, across), z: mix(0, 0.5, across) }),
      captionShade: wordsShadeAt(position, STOP.westBar),
    });
  }

  if (baboon && climbed > 2.3) {
    const closer = ramp([2.3, 3.4], climbed);
    paint(baboon, cropToScreen(baboon, screen, { aimX: 0.52 }), {
      camera: lookAround(sway, { y: mix(0.05, 0, closer), z: mix(-0.15, 0.3, closer) }),
      opacity: ramp([2.33, 2.67], climbed),
      captionShade: wordsShadeAt(position, STOP.baboon),
    });
  }
}

function drawDowntown({ position, seam, sway, screen, photos, paint }) {
  const { downtown: door, stairs, lounge, bar } = photos;
  const throughGlass = ramp([1.12, 1.82], position);
  const intoLounge = ramp([2.45, 2.95], position);

  if (door && seam < 1 && throughGlass < 1) {
    const openingUp = ramp([0, 0.8], position);
    const crop = cropToScreen(door, screen, { aimY: mix(0.39, 0.42, openingUp), maxHeight: screen.isPortrait ? 0.8 : 1 });
    const { camera, window } = walkThrough(door, crop, DOOR_GLASS, throughGlass, sway);
    camera.z += mix(-0.05, 0.1, ramp([0, 1], position)) * (1 - throughGlass);
    paint(door, crop, {
      camera,
      window: { left: -1, top: seam > 0 ? seam : -1, right: 2, bottom: 2 },
      captionShade: wordsShadeAt(position, STOP.downtown),
    });

    if (stairs && throughGlass > 0.25) {
      paint(stairs, cropToScreen(stairs, screen, { aimX: 0.55, aimY: 0, maxHeight: 0.62 }), {
        camera: { x: 0, y: 0, z: -0.5 * (1 - throughGlass) }, window, opacity: ramp([0.25, 0.6], throughGlass),
      });
    }
  }

  if (stairs && throughGlass === 1 && intoLounge < 1) {
    // The photo is twice as tall as the screen, so walking down is a pan from the ceiling to the doorway
    const crop = cropToScreen(stairs, screen, { aimX: 0.55, aimY: ramp([1.78, 2.6], position), maxHeight: 0.62 });
    const { camera, window } = walkThrough(stairs, crop, LOUNGE_DOORWAY, intoLounge, sway);
    paint(stairs, crop, { camera, captionShade: wordsShadeAt(position, STOP.stairs) * 0.6 });

    if (lounge && intoLounge > 0.1) {
      paint(lounge, cropToScreen(lounge, screen, { aimX: screen.isPortrait ? 0.42 : 0.5 }), {
        camera: { x: 0, y: 0, z: -0.3 * (1 - intoLounge) }, window, opacity: ramp([0.1, 0.5], intoLounge),
      });
    }
  }

  if (lounge && intoLounge === 1 && position < 3.72) {
    const across = ramp([2.95, 3.75], position);
    paint(lounge, cropToScreen(lounge, screen, { aimX: screen.isPortrait ? mix(0.42, 0.62, across) : 0.5 }), {
      camera: lookAround(sway, { x: mix(0, 0.05, across), z: mix(0, 0.55, across) }),
      captionShade: wordsShadeAt(position, STOP.lounge),
    });
  }

  if (bar && position > 3.3 && position < 4.72) {
    const along = (position - 3.3) / 1.4;
    paint(bar, cropToScreen(bar, screen, { aimX: 0.4, aimY: 0.42, maxHeight: 0.9 }), {
      camera: lookAround(sway, { x: mix(-0.06, 0.04, along), z: mix(-0.1, 0.5, along) }),
      opacity: ramp([3.33, 3.67], position),
      captionShade: wordsShadeAt(position, STOP.bar),
    });
  }
}

/**
 * The stage photo has had its ball painted out, and the live one hangs in the same spot.
 * It comes forward to light the menu on its own, so the room behind stays put and stays sharp.
 */
function drawStage({ position, sway, screen, photos, paint, ball, scrolledIntoMenu }) {
  const { stage, lounge } = photos;
  if (!stage || position <= 4.3) return ball.hide();

  const comingForward = ramp([5.18, 5.96], position);
  const roomArrives = ramp([4.33, 4.67], position);
  const wallOpacity = ramp([5.35, 5.9], position);
  const crop = cropToScreen(stage, screen, { aimX: screen.isPortrait ? 0.36 : 0.5, aimY: 0.3, maxHeight: 0.94 });

  if (wallOpacity < 1) {
    paint(stage, crop, {
      camera: { x: -sway.x, y: -sway.y, z: mix(0, 0.12, comingForward) },
      opacity: roomArrives,
      captionShade: wordsShadeAt(position, STOP.stage),
    });
  }

  const onStage = {
    x: toScreen((BALL_ON_STAGE.x - crop.centerX) / crop.width + sway.x),
    y: toScreen((BALL_ON_STAGE.y - crop.centerY) / crop.height + sway.y),
    radius: BALL_ON_STAGE.radius / crop.width / LENS * screen.width,
  };
  const overMenu = screen.isPortrait
    ? { x: 0.5, y: 0.25, radius: screen.width * 0.29 }
    : { x: 0.78, y: 0.468, radius: Math.min(screen.width * 0.17, screen.height * 0.33) };

  // On phones the ball sits above the menu, so it has to leave with the scroll to keep the words readable
  const scrolledAway = screen.isPortrait ? scrolledIntoMenu : 0;
  ball.draw({
    x: mix(onStage.x, overMenu.x, comingForward) * screen.width,
    y: mix(onStage.y, overMenu.y, comingForward) * screen.height - scrolledAway,
    radius: onStage.radius * (overMenu.radius / onStage.radius) ** comingForward,
  }, {
    room: lounge ?? stage,
    pixelRatio: screen.pixelRatio,
    visibility: roomArrives,
    wallOpacity,
    dotStrength: ramp([4.75, 5.2], position) * mix(0.55, 1, wallOpacity),
    dotsBehindMenu: screen.isPortrait ? 0.42 : 0.34,
  });
}

export function drawJourney(view) {
  drawWest(view);
  drawDowntown(view);
  drawStage(view);
}
