// The maths that turns "put the gripper here" into joint angles, and back.
// Units are scene units, angles are radians. The base sits at the origin, y is up,
// and the arm faces the viewer along +z.

export interface Vec3 { x: number; y: number; z: number }

/** One angle per motor, from the base up to the wrist. */
export interface Joints { yaw: number; shoulder: number; elbow: number; wrist: number; roll: number }

export const JOINT_NAMES = ["yaw", "shoulder", "elbow", "wrist", "roll"] as const;

/** Link lengths. `tool` runs from the wrist to the point between the finger pads. */
export const ARM = { shoulderHeight: 0.92, upper: 1.5, fore: 1.36, tool: 0.78 };

const deg = Math.PI / 180;
export const LIMITS: Record<keyof Joints, [number, number]> = {
  yaw: [-150 * deg, 150 * deg],
  shoulder: [-10 * deg, 150 * deg],
  elbow: [-165 * deg, -4 * deg],
  wrist: [-165 * deg, 30 * deg],
  roll: [-175 * deg, 175 * deg],
};

export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Forward kinematics: where every joint and the grip point end up for given angles. */
export function forward(j: Joints) {
  const at = (r: number, y: number): Vec3 => ({ x: r * Math.sin(j.yaw), y, z: r * Math.cos(j.yaw) });
  const a = j.shoulder, b = a + j.elbow, c = b + j.wrist;
  const elbowR = ARM.upper * Math.cos(a), elbowY = ARM.shoulderHeight + ARM.upper * Math.sin(a);
  const wristR = elbowR + ARM.fore * Math.cos(b), wristY = elbowY + ARM.fore * Math.sin(b);
  return {
    shoulder: at(0, ARM.shoulderHeight),
    elbow: at(elbowR, elbowY),
    wrist: at(wristR, wristY),
    tip: at(wristR + ARM.tool * Math.cos(c), wristY + ARM.tool * Math.sin(c)),
    /** Tilt of the tool from horizontal. -90 degrees means it points straight down. */
    pitch: c,
  };
}

/** The part of space the arm is allowed to work in. */
export const REACH = { rMin: 0.95, rMax: 2.05, yMin: 0.1, yMax: 2.6 };

const STRETCH = (ARM.upper + ARM.fore) * 0.995;

/** Highest the grip point can go at distance r from the base, with the gripper pointing down. */
export const ceilingAt = (r: number) => Math.min(REACH.yMax, Math.sqrt(Math.max(0, STRETCH ** 2 - r * r)) - ARM.tool + ARM.shoulderHeight);

/** Pulls any request back to the nearest point the arm can actually get to. */
export function clampTarget(p: Vec3): Vec3 {
  const r = clamp(Math.hypot(p.x, p.z), REACH.rMin, REACH.rMax);
  const yaw = clamp(Math.atan2(p.x, p.z), -100 * deg, 100 * deg);
  const y = clamp(p.y, REACH.yMin, ceilingAt(r));
  return { x: r * Math.sin(yaw), y, z: r * Math.cos(yaw) };
}

/**
 * Inverse kinematics, solved exactly rather than by trial and error.
 * The base yaw comes straight from the target. What is left is a flat two-link problem
 * (law of cosines), and the wrist makes up the difference so the gripper stays vertical.
 */
export function inverse(target: Vec3, toolYaw = 0, pitch = -Math.PI / 2): { joints: Joints; reachable: boolean } {
  const yaw = Math.atan2(target.x, target.z);
  const r = Math.hypot(target.x, target.z) - ARM.tool * Math.cos(pitch);
  const h = target.y - ARM.tool * Math.sin(pitch) - ARM.shoulderHeight;
  const cosElbow = (r * r + h * h - ARM.upper ** 2 - ARM.fore ** 2) / (2 * ARM.upper * ARM.fore);
  const elbow = -Math.acos(clamp(cosElbow, -1, 1)); // negative keeps the elbow up, off the table
  const shoulder = Math.atan2(h, r) - Math.atan2(ARM.fore * Math.sin(elbow), ARM.upper + ARM.fore * Math.cos(elbow));
  const wrist = pitch - shoulder - elbow;
  // toolYaw is measured in the room, so take away what the base has already turned.
  // Two fingers look the same after half a turn, so use that when the wrist would pass its limit.
  let roll = wrapAngle(toolYaw - yaw);
  if (roll > LIMITS.roll[1]) roll -= Math.PI;
  if (roll < LIMITS.roll[0]) roll += Math.PI;
  const joints = { yaw, shoulder, elbow, wrist, roll };
  let reachable = Math.abs(cosElbow) <= 1;
  for (const k of JOINT_NAMES) {
    const [lo, hi] = LIMITS[k];
    if (joints[k] < lo - 1e-9 || joints[k] > hi + 1e-9) reachable = false;
    joints[k] = clamp(joints[k], lo, hi);
  }
  return { joints, reachable };
}

export function wrapAngle(a: number): number {
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return a;
}

/** The angle equivalent to `angle` (repeating every `step`) that is closest to `from`. */
export function nearestTurn(from: number, angle: number, step: number): number {
  return angle + Math.round((from - angle) / step) * step;
}
