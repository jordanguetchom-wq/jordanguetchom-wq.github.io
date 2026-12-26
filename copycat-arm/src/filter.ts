/**
 * One Euro filter (Casiez, Roussel and Vogel, 2012).
 * Smooths hard when the hand is still, so the arm doesn't tremble, and barely at all
 * when it moves fast, so the arm doesn't lag.
 */
export class OneEuro {
  private x: number | null = null;
  private dx = 0;

  constructor(private minCutoff = 1.2, private beta = 0.6, private dCutoff = 1) {}

  private static alpha(cutoff: number, dt: number) {
    const tau = 1 / (2 * Math.PI * cutoff);
    return 1 / (1 + tau / dt);
  }

  next(value: number, dt: number): number {
    if (this.x === null || dt <= 0) { this.x = value; this.dx = 0; return value; }
    const a = OneEuro.alpha(this.dCutoff, dt);
    this.dx += a * ((value - this.x) / dt - this.dx);
    const b = OneEuro.alpha(this.minCutoff + this.beta * Math.abs(this.dx), dt);
    this.x += b * (value - this.x);
    return this.x;
  }

  reset() { this.x = null; this.dx = 0; }
}
