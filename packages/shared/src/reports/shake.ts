// Whether a phone was shaken on purpose, from its accelerometer. Pure, so each app's check runs it on made-up motion.
// The numbers are a starting point worked out on paper, not yet measured on a phone.

/** One reading, in g (1 = gravity), with when it was taken. */
export type Motion = { x: number; y: number; z: number; atMs: number };

/** How often to read the sensor: slower than this can miss half of a quick shake. */
export const SHAKE_READ_MS = 50;

/** Motion on top of gravity that counts as a jolt: a hand swinging on a run mostly stays under it. */
const JOLT_G = 1.8;
/** Back-and-forth jolts needed, and how long they may take together. */
const JOLTS = 4;
const WINDOW_MS = 900;
/** Two readings of the same swing count once. */
const SAME_SWING_MS = 80;
/** After a shake, nothing counts for this long, so one shake opens one question. */
const REST_MS = 5000;
const GRAVITY_KEEP = 0.9;

type Vector = [number, number, number];

const dot = (a: Vector, b: Vector) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/**
 * Feed it each reading; it answers true once per shake. Only jolts that turn back on the one before count, so a bump
 * or a drop doesn't add up to a shake, and they have to come faster than an arm swings on a run.
 */
export function createShakeDetector(): (motion: Motion) => boolean {
  let gravity: Vector | null = null;
  let jolts: { atMs: number; push: Vector }[] = [];
  let restUntil = 0;
  return ({ x, y, z, atMs }) => {
    const before: Vector = gravity ?? [x, y, z];
    const settled: Vector = [
      before[0] * GRAVITY_KEEP + x * (1 - GRAVITY_KEEP),
      before[1] * GRAVITY_KEEP + y * (1 - GRAVITY_KEEP),
      before[2] * GRAVITY_KEEP + z * (1 - GRAVITY_KEEP),
    ];
    gravity = settled;
    if (atMs < restUntil) return false;
    const push: Vector = [x - settled[0], y - settled[1], z - settled[2]];
    if (Math.sqrt(dot(push, push)) < JOLT_G) return false;
    const recent = jolts.filter((jolt) => atMs - jolt.atMs <= WINDOW_MS);
    const last = recent.at(-1);
    if (last && (dot(last.push, push) >= 0 || atMs - last.atMs < SAME_SWING_MS)) {
      jolts = recent;
      return false;
    }
    jolts = [...recent, { atMs, push }];
    if (jolts.length < JOLTS) return false;
    jolts = [];
    restUntil = atMs + REST_MS;
    return true;
  };
}
