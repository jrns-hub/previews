// Finds the sharpest picture this machine can draw smoothly, by watching real frame times instead of guessing from
// the browser's description of itself.
const SHARPEST = 1.5;
const BLURRIEST = 0.5;
const SOFTWARE_START = 0.6;
const STEP_DOWN = 0.82;

const SLOW_FRAME_MS = 36;
const HOPELESS_FRAME_MS = 140;
const SLOW_FRAMES_BEFORE_STEP = 12;
const HOPELESS_FRAMES_BEFORE_QUITTING = 40;

export class RenderQuality {
  #slowFrames = 0;
  #hopelessFrames = 0;

  constructor({ softwareRendered }) {
    this.pixelRatio = softwareRendered ? SOFTWARE_START : Math.min(devicePixelRatio, SHARPEST);
  }

  /** Returns true when the pixel ratio changed and the canvas needs resizing. */
  record(frameMs) {
    this.#slowFrames = frameMs > SLOW_FRAME_MS ? this.#slowFrames + 1 : Math.max(0, this.#slowFrames - 1);
    const atFloor = this.pixelRatio <= BLURRIEST;
    this.#hopelessFrames = atFloor && frameMs > HOPELESS_FRAME_MS ? this.#hopelessFrames + 1 : 0;

    if (atFloor || this.#slowFrames < SLOW_FRAMES_BEFORE_STEP) return false;
    this.pixelRatio = Math.max(BLURRIEST, this.pixelRatio * STEP_DOWN);
    this.#slowFrames = 0;
    return true;
  }

  get isHopeless() { return this.#hopelessFrames >= HOPELESS_FRAMES_BEFORE_QUITTING; }
}
