export interface RandomSource {
  /** Integer in [0, maxExclusive). */
  nextInt(maxExclusive: number): number;
}

function fnv1a32(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193) >>> 0;
  }
  return hash;
}

export function seededRandom(seed: string): RandomSource {
  let a = fnv1a32(seed);
  const nextU32 = (): number => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return (t ^ (t >>> 14)) >>> 0;
  };
  return {
    nextInt(maxExclusive: number): number {
      if (!Number.isInteger(maxExclusive) || maxExclusive < 1) {
        throw new RangeError('maxExclusive must be a positive integer');
      }
      return Math.floor((nextU32() * maxExclusive) / 2 ** 32);
    },
  };
}

export function deriveRandom(seed: string, label: string): RandomSource {
  return seededRandom(`${seed}/${label}`);
}

export function shuffle<T>(items: readonly T[], random: RandomSource): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = random.nextInt(i + 1);
    const a = out[i] as T;
    out[i] = out[j] as T;
    out[j] = a;
  }
  return out;
}
