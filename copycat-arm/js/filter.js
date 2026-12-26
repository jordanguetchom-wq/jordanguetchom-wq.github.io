/**
 * One Euro filter (Casiez, Roussel and Vogel, 2012).
 * Smooths hard when the hand is still, so the arm doesn't tremble, and barely at all
 * when it moves fast, so the arm doesn't lag.
 */
export class OneEuro {
    minCutoff;
    beta;
    dCutoff;
    x = null;
    dx = 0;
    constructor(minCutoff = 1.2, beta = 0.6, dCutoff = 1) {
        this.minCutoff = minCutoff;
        this.beta = beta;
        this.dCutoff = dCutoff;
    }
    static alpha(cutoff, dt) {
        const tau = 1 / (2 * Math.PI * cutoff);
        return 1 / (1 + tau / dt);
    }
    next(value, dt) {
        if (this.x === null || dt <= 0) {
            this.x = value;
            this.dx = 0;
            return value;
        }
        const a = OneEuro.alpha(this.dCutoff, dt);
        this.dx += a * ((value - this.x) / dt - this.dx);
        const b = OneEuro.alpha(this.minCutoff + this.beta * Math.abs(this.dx), dt);
        this.x += b * (value - this.x);
        return this.x;
    }
    reset() { this.x = null; this.dx = 0; }
}
