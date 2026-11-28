import { describe, expect, it } from 'vitest';
import { formatCents, formatChip, isCents } from './money';

describe('money', () => {
  it('formats cents with two decimals and thousands separators', () => {
    expect(formatCents(0)).toBe('0.00');
    expect(formatCents(50)).toBe('0.50');
    expect(formatCents(125_050)).toBe('1,250.50');
    expect(formatCents(100_000_000)).toBe('1,000,000.00');
  });

  it('labels chips and stacks compactly', () => {
    expect(formatChip(50)).toBe('½');
    expect(formatChip(100)).toBe('1');
    expect(formatChip(150)).toBe('1.5');
    expect(formatChip(2500)).toBe('25');
    expect(formatChip(10_000)).toBe('100');
    expect(formatChip(100_000)).toBe('1K');
    expect(formatChip(250_000)).toBe('2.5K');
  });

  it('accepts only whole, non-negative, exactly representable amounts', () => {
    for (const ok of [0, 1, 50, 9_007_199_254_740_991]) expect(isCents(ok)).toBe(true);
    for (const bad of [-1, 0.5, Number.NaN, Infinity, 2 ** 53, '100', null, undefined, {}]) expect(isCents(bad)).toBe(false);
  });

  it('does not drift the way floats do', () => {
    // 0.1 + 0.2 !== 0.3 in floating point; ten-cent steps in whole cents stay exact.
    let balance = 0;
    for (let i = 0; i < 1_000_000; i++) balance += 10;
    expect(balance).toBe(10_000_000);
  });
});
