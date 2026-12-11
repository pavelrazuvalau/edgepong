/** The client's only source of randomness (toss, rally animations, event ids); injected so tests are deterministic. */
export interface RandomSource {
  nextUint32(): number;
}

export function cryptoRandom(): RandomSource {
  return {
    nextUint32() {
      const buffer = new Uint32Array(1);
      crypto.getRandomValues(buffer);
      return buffer[0] ?? 0;
    },
  };
}

/** mulberry32: a small seeded generator; the same seed gives the same sequence. */
export function seededRandom(seed: number): RandomSource {
  let state = seed | 0;
  return {
    nextUint32() {
      state = (state + 0x6d2b79f5) | 0;
      let t = Math.imul(state ^ (state >>> 15), 1 | state);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return (t ^ (t >>> 14)) >>> 0;
    },
  };
}
