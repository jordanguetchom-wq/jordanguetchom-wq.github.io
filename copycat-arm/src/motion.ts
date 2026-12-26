import { JOINT_NAMES, LIMITS, clamp, type Joints } from "./kinematics.js";

/** What each motor can do. Real arms are slow at the base and quick at the wrist. */
export const MOTORS: Record<keyof Joints, { maxSpeed: number; maxAccel: number }> = {
  yaw: { maxSpeed: 4.0, maxAccel: 38 },
  shoulder: { maxSpeed: 3.4, maxAccel: 34 },
  elbow: { maxSpeed: 4.4, maxAccel: 46 },
  wrist: { maxSpeed: 6.5, maxAccel: 75 },
  roll: { maxSpeed: 8.0, maxAccel: 90 },
};

const GAIN = 22;

/** Moves the joints toward a goal without ever breaking a motor's speed or acceleration limit. */
export class JointDriver {
  angle: Joints;
  speed: Joints = { yaw: 0, shoulder: 0, elbow: 0, wrist: 0, roll: 0 };

  constructor(start: Joints) { this.angle = { ...start }; }

  step(goal: Joints, dt: number): Joints {
    for (const k of JOINT_NAMES) {
      const { maxSpeed, maxAccel } = MOTORS[k];
      const error = goal[k] - this.angle[k];
      // The fastest speed from which the motor can still stop in the distance left.
      const canStop = Math.sqrt(2 * maxAccel * 0.8 * Math.abs(error));
      const want = Math.sign(error) * Math.min(maxSpeed, canStop, GAIN * Math.abs(error));
      this.speed[k] += clamp(want - this.speed[k], -maxAccel * dt, maxAccel * dt);
      this.angle[k] = clamp(this.angle[k] + this.speed[k] * dt, LIMITS[k][0], LIMITS[k][1]);
    }
    return this.angle;
  }
}
