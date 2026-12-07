import { CalcError } from "./CalcError";

/** Root finding for I/Y, IRR and YLD: find the sign change nearest the guess, then bisect to full precision. */
export class Solver {
  // ponytail: bracket + bisection (~200 evaluations) instead of Newton; exact to 1e-15 and never diverges.
  static root(f: (x: number) => number, guess: number, min: number, max: number): number {
    const fx = (x: number) => {
      const y = f(x);
      if (!Number.isFinite(y)) throw new CalcError(7);
      return y;
    };
    if (fx(guess) === 0) return guess;
    // Walk outward from the guess on both sides in growing steps; the first bracket found wins (root closest to guess).
    let step = 1e-6;
    let up = guess;
    let down = guess;
    while (up < max || down > min) {
      const nextUp = Math.min(max, up + step);
      const nextDown = Math.max(min, down - step);
      if (nextUp > up && Math.sign(fx(up)) !== Math.sign(fx(nextUp))) return Solver.bisect(fx, up, nextUp);
      if (nextDown < down && Math.sign(fx(down)) !== Math.sign(fx(nextDown))) return Solver.bisect(fx, nextDown, down);
      up = nextUp;
      down = nextDown;
      step *= 1.5;
    }
    throw new CalcError(7);
  }

  private static bisect(f: (x: number) => number, lo: number, hi: number): number {
    let flo = f(lo);
    for (let k = 0; k < 200 && hi - lo > 1e-15 * Math.max(1, Math.abs(lo)); k++) {
      const mid = (lo + hi) / 2;
      const fm = f(mid);
      if (fm === 0) return mid;
      if (Math.sign(fm) === Math.sign(flo)) {
        lo = mid;
        flo = fm;
      } else hi = mid;
    }
    return (lo + hi) / 2;
  }
}
