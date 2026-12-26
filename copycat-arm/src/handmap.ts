import { clamp } from "./kinematics.js";

/** A point in the camera picture: x and y run 0 to 1 across the video frame. */
export interface Landmark { x: number; y: number }
export interface Point3 { x: number; y: number; z: number }

/** One hand from the tracker: where its 21 points are in the picture, and their shape in metres. */
export interface Hand { points: Landmark[]; world: Point3[] }

/** Everything we read from one frame. Lengths are in video pixels, x is mirrored. */
export interface HandReading { x: number; y: number; palm: number; roll: number; pinch: number; curl: number }

/** Boils 21 points down to position, size, tilt and what the fingers are doing. */
export function readHand({ points: p, world: q }: Hand, w: number, h: number): HandReading {
  const flat = (a: number, b: number) => Math.hypot((p[a].x - p[b].x) * w, (p[a].y - p[b].y) * h);
  const real = (a: number, b: number) => Math.hypot(q[a].x - q[b].x, q[a].y - q[b].y, q[a].z - q[b].z);
  const middle = (axis: "x" | "y") => [0, 5, 9, 13, 17].reduce((sum, i) => sum + p[i][axis], 0) / 5;
  // Two ways to measure the palm. Tilting the hand shortens one of them, so keep the longer.
  const palm = Math.max(flat(0, 9), flat(5, 17) * 1.45);
  return {
    x: (1 - middle("x")) * w, y: middle("y") * h, palm,
    // From wrist to middle knuckle, 0 when the hand is upright. Mirrored like the video.
    roll: Math.atan2(-(p[9].x - p[0].x) * w, -(p[9].y - p[0].y) * h),
    // Thumb tip to index tip. The picture and the 3D guess go wrong in different ways, so average them.
    pinch: (flat(4, 8) / palm + real(4, 8) / real(0, 9)) / 2,
    // Straight fingers reach nearly twice as far from the wrist as their knuckles. In a fist they fold back.
    curl: (real(8, 0) / real(5, 0) + real(12, 0) / real(9, 0)) / 2,
  };
}

/**
 * Is the hand open or closed? A fist and a pinch both count as closed, null means somewhere in between.
 * The limits come from photos of real hands: fists fold to 0.9 or less, relaxed open hands stay above 1.25.
 */
export function gripOf(hand: HandReading): { closed: boolean | null; open: number } {
  const closed = hand.curl < 1.1 || hand.pinch < 0.36 ? true : hand.curl > 1.22 && hand.pinch > 0.46 ? false : null;
  return { closed, open: clamp(Math.min((hand.curl - 1.1) / 0.45, (hand.pinch - 0.36) / 0.35), 0, 1) };
}
