// The arms in the onboarding scenes, as numbers, so the drawing and its check read the same geometry:
// scripts/renderScenes.mjs fails when an arm's length, its hand or a pointing hand's gap is off
// (docs/conventions/mobile-design.md "A drawing is built like a body"; owner, Dec 22: "Arm length is
// unnaturally long, hand small and too close to option").

export type Point = { x: number; y: number };
export type Box = { x: number; y: number; width: number; height: number };

export type ArmSpec = {
  /** Which scene, for the check's message. */
  scene: string;
  /** The person's torso (shirt) height and head width, in the scene's units, after their scale. */
  torsoHeight: number;
  headWidth: number;
  shoulder: Point;
  elbow: Point;
  wrist: Point;
  /** `point` extends a finger along the forearm; `hold` is a closed mitten turned by `handAngle` degrees. */
  hand: 'point' | 'hold';
  handAngle?: number;
  /** What a pointing hand points at: its fingertip keeps a clear gap from this box. */
  target?: Box;
};

/** A hand is about this share of the head's width, long (a mitten with a finger reads at that size). */
export const HAND_TO_HEAD = 0.45;

export const handLength = (arm: ArmSpec) => arm.headWidth * HAND_TO_HEAD;
const length = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y);
export const armLength = (arm: ArmSpec) => length(arm.shoulder, arm.elbow) + length(arm.elbow, arm.wrist);
const angleOf = (a: Point, b: Point) => (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;

/** The hand's direction in degrees: along the forearm for a pointing hand. */
export function handDirection(arm: ArmSpec) {
  return arm.hand === 'hold' && arm.handAngle !== undefined ? arm.handAngle : angleOf(arm.elbow, arm.wrist);
}

/** Bend at the elbow in degrees (0 is a straight arm). */
export function elbowBend(arm: ArmSpec) {
  const bend = Math.abs(angleOf(arm.shoulder, arm.elbow) - angleOf(arm.elbow, arm.wrist)) % 360;
  return bend > 180 ? 360 - bend : bend;
}

export function fingertip(arm: ArmSpec): Point {
  const radians = (handDirection(arm) * Math.PI) / 180;
  const reach = handLength(arm);
  return { x: arm.wrist.x + reach * Math.cos(radians), y: arm.wrist.y + reach * Math.sin(radians) };
}

/** Distance from a point to a box's nearest edge (0 inside it). */
export function gapTo(point: Point, box: Box) {
  const dx = Math.max(box.x - point.x, 0, point.x - (box.x + box.width));
  const dy = Math.max(box.y - point.y, 0, point.y - (box.y + box.height));
  return Math.hypot(dx, dy);
}

/** Page 3: the person (feet at 66, 230, scale 1.05) points at the middle choice (its row at 164, 116). */
export const LEVELS_ARM: ArmSpec = {
  scene: 'LevelsScene',
  torsoHeight: 50 * 1.05,
  headWidth: 26 * 1.05,
  shoulder: { x: 77.5, y: 147 },
  elbow: { x: 104.5, y: 146.5 },
  wrist: { x: 128, y: 138 },
  hand: 'point',
  target: { x: 164, y: 116, width: 122, height: 36 },
};

/** Page 4: the person on the sofa holds a mug near their chest, the arm folded at the elbow. */
export const BREAK_ARM: ArmSpec = {
  scene: 'BreakScene',
  torsoHeight: 54,
  headWidth: 26,
  shoulder: { x: 176, y: 131 },
  elbow: { x: 186, y: 156 },
  wrist: { x: 200, y: 137 },
  hand: 'hold',
  handAngle: -10,
};

export const SCENE_ARMS = [LEVELS_ARM, BREAK_ARM];

/** What's wrong with an arm, as sentences; empty when it reads as a body's. */
export function armProblems(arm: ArmSpec): string[] {
  const problems: string[] = [];
  const ratio = armLength(arm) / arm.torsoHeight;
  if (ratio < 0.9 || ratio > 1.1) {
    problems.push(`arm is ${ratio.toFixed(2)}x the torso (keep 0.9 to 1.1)`);
  }
  const hand = handLength(arm) / arm.headWidth;
  if (hand < 0.35 || hand > 0.6) problems.push(`hand is ${hand.toFixed(2)}x the head's width (keep about 0.45)`);
  if (arm.hand === 'point') {
    const bend = elbowBend(arm);
    if (bend < 5 || bend > 35) problems.push(`pointing arm bends ${bend.toFixed(0)} degrees at the elbow (keep 5 to 35)`);
    if (arm.target) {
      const gap = gapTo(fingertip(arm), arm.target);
      if (gap < 8) problems.push(`fingertip is ${gap.toFixed(1)}pt from what it points at (keep 8 or more)`);
    }
  }
  return problems;
}
