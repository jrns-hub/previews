export const clamp = (value, low = 0, high = 1) => Math.min(high, Math.max(low, value));

export const mix = (from, to, amount) => from + (to - from) * amount;

/** 0 before `start`, 1 after `end`, with a soft S-curve between. `start` may be larger than `end` to fade out. */
export function ramp([start, end], value) {
  const t = clamp((value - start) / (end - start));
  return t * t * (3 - 2 * t);
}

/** Move `current` toward `target` at the same pace on any refresh rate, landing exactly once within `closeEnough`. */
export function follow(current, target, elapsedMs, paceMs, closeEnough) {
  const next = current + (target - current) * (1 - Math.exp(-elapsedMs / paceMs));
  return Math.abs(target - next) < closeEnough ? target : next;
}
