export interface SeededRng {
  next(): number;
  range(min: number, max: number): number;
  int(min: number, maxInclusive: number): number;
  chance(probability: number): boolean;
}

/**
 * Deterministic Mulberry32 PRNG for simulation, track generation, and procedural scatter.
 */
export function createRng(seed: number): SeededRng {
  let state = seed >>> 0;

  function next(): number {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  return {
    next,
    range(min: number, max: number): number {
      return min + (max - min) * next();
    },
    int(min: number, maxInclusive: number): number {
      return Math.floor(min + (maxInclusive - min + 1) * next());
    },
    chance(probability: number): boolean {
      return next() < probability;
    },
  };
}

