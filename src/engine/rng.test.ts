import { describe, expect, it } from 'vitest';
import { cryptoRng, seededRng, weighted } from './rng';

describe('rng', () => {
  it('seeded: same seed, same sequence', () => {
    const a = seededRng(99),
      b = seededRng(99);
    for (let i = 0; i < 100; i++) expect(a.int(1000)).toBe(b.int(1000));
  });

  it.each([
    ['seeded', seededRng(5)],
    ['crypto', cryptoRng],
  ])('%s stays in range and covers it', (_name, rng) => {
    const seen = new Set<number>();
    for (let i = 0; i < 5000; i++) {
      const v = rng.int(37);
      expect(Number.isInteger(v) && v >= 0 && v < 37).toBe(true);
      seen.add(v);
    }
    expect(seen.size).toBe(37);
  });

  it('weighted follows the weights', () => {
    const rng = seededRng(1);
    const counts = [0, 0, 0];
    for (let i = 0; i < 60_000; i++) counts[weighted(rng, [1, 2, 3])]++;
    expect(counts[0] / 60_000).toBeCloseTo(1 / 6, 1);
    expect(counts[1] / 60_000).toBeCloseTo(2 / 6, 1);
    expect(counts[2] / 60_000).toBeCloseTo(3 / 6, 1);
  });
});
