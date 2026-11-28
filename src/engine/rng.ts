// Random numbers behind one small interface, so the engine never cares where they come from:
// the server uses the platform CSPRNG, tests and the RTP simulator use a seeded generator.

export interface Rng {
  /** Uniform integer in [0, n). */
  int(n: number): number;
}

/**
 * Cryptographic RNG with rejection sampling. `x % n` on a raw 32-bit value favours small
 * results whenever 2^32 is not a multiple of n; rejecting the uneven tail removes that bias.
 */
export const cryptoRng: Rng = {
  int(n) {
    const limit = Math.floor(0x1_0000_0000 / n) * n;
    const buf = new Uint32Array(1);
    for (;;) {
      crypto.getRandomValues(buf);
      if (buf[0] < limit) return buf[0] % n;
    }
  },
};

/** mulberry32: fast, well distributed and reproducible. Never used for real rounds. */
export function seededRng(seed: number): Rng {
  let a = seed >>> 0;
  return {
    int(n) {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return Math.floor((((t ^ (t >>> 14)) >>> 0) / 0x1_0000_0000) * n);
    },
  };
}

/** Pick an index from a list of integer weights. */
export function weighted(rng: Rng, weights: readonly number[]): number {
  let total = 0;
  for (const w of weights) total += w;
  let roll = rng.int(total);
  for (let i = 0; i < weights.length; i++) {
    roll -= weights[i];
    if (roll < 0) return i;
  }
  return weights.length - 1;
}
