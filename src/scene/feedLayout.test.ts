import { describe, expect, it } from 'vitest';
import studioJson from '../assets/layout.json';
import { type Quad, type StudioLayout, computeFeedLayout, mixQuad, shiftQuad, turnQuad } from './feedLayout';

const studio = studioJson as unknown as StudioLayout;

/** Panels the feed is shown in: phones upright, tablets, laptops, wide desktops. */
const PANELS: [name: string, width: number, height: number][] = [
  ['small phone', 360, 240],
  ['phone', 390, 292],
  ['phone, tall panel', 390, 330],
  ['large phone, very tall panel', 430, 460],
  ['phone on its side', 560, 300],
  ['tablet', 820, 520],
  ['tablet upright', 768, 640],
  ['laptop', 900, 506],
  ['desktop', 1280, 620],
  ['wide desktop', 1700, 640],
  ['very wide', 2200, 700],
];

describe('computeFeedLayout', () => {
  it.each(PANELS)('%s: the third cards lie across with their top to the left, the rest stand upright', (_name, width, height) => {
    const feed = computeFeedLayout(width, height, studio);
    for (const [slot, q] of Object.entries(feed.slots) as [keyof typeof feed.slots, Quad][]) {
      const up = { x: (q[0].x + q[1].x - q[2].x - q[3].x) / 2, y: (q[0].y + q[1].y - q[2].y - q[3].y) / 2 };
      const sideways = slot === 'p3' || slot === 'b3';
      expect(feed.sideways[slot]).toBe(sideways);
      // Upright cards have their top up the screen; sideways ones point it left, which the sideways faces are drawn for.
      if (sideways) expect(up.x).toBeLessThan(-Math.abs(up.y));
      else expect(up.y).toBeLessThan(-Math.abs(up.x));
    }
  });

  it.each(PANELS)('%s: the picture fills the panel from side to side and reaches its bottom edge', (_name, width, height) => {
    const feed = computeFeedLayout(width, height, studio);
    expect(feed.x).toBeLessThanOrEqual(0.001);
    expect(feed.x + studio.size[0] * feed.scale).toBeGreaterThanOrEqual(width - 0.001);
    expect(feed.y + studio.size[1] * feed.scale).toBeGreaterThanOrEqual(height - 0.001);
  });

  it('covers a panel wider than the picture completely', () => {
    const feed = computeFeedLayout(1280, 620, studio);
    expect(feed.y).toBeLessThanOrEqual(0);
  });

  it('leaves room above the picture, not beside it, in a panel taller than the picture', () => {
    const feed = computeFeedLayout(430, 460, studio);
    expect(feed.y).toBeGreaterThan(0);
    expect(feed.x).toBeLessThanOrEqual(0);
  });

  it.each(PANELS)('%s: all six card places, both totals and the shoe are inside the panel', (_name, width, height) => {
    const feed = computeFeedLayout(width, height, studio);
    const points = [...Object.values(feed.slots).flat(), feed.totals.player, feed.totals.banker, ...feed.shoe];
    for (const p of points) {
      expect(p.x).toBeGreaterThanOrEqual(0);
      expect(p.x).toBeLessThanOrEqual(width);
      expect(p.y).toBeGreaterThanOrEqual(0);
      expect(p.y).toBeLessThanOrEqual(height);
    }
  });

  it.each(PANELS)('%s: cards are big enough to read', (_name, width, height) => {
    expect(computeFeedLayout(width, height, studio).cardWidth).toBeGreaterThanOrEqual(24);
  });

  it('keeps Player on the left and Banker on the right, mirrored about the middle', () => {
    const feed = computeFeedLayout(1280, 620, studio);
    expect(feed.hands.player.x).toBeLessThan(640);
    expect(feed.hands.banker.x).toBeGreaterThan(640);
    expect(feed.hands.player.x + feed.hands.banker.x).toBeCloseTo(1280, 0);
  });

  it('is a pure function: same size, same layout', () => {
    expect(computeFeedLayout(900, 506, studio)).toEqual(computeFeedLayout(900, 506, studio));
  });
});

const square: Quad = [
  { x: 0, y: 0 },
  { x: 10, y: 0 },
  { x: 10, y: 10 },
  { x: 0, y: 10 },
];

describe('quad helpers', () => {
  it('mix corner by corner', () => {
    const moved = shiftQuad(square, 100, 50);
    expect(mixQuad(square, moved, 0)).toEqual(square);
    expect(mixQuad(square, moved, 1)).toEqual(moved);
    expect(mixQuad(square, moved, 0.5)[2]).toEqual({ x: 60, y: 35 });
  });

  it('turn a card towards its centre line without ever closing it completely', () => {
    expect(turnQuad(square, 1)).toEqual(square);
    const half = turnQuad(square, 0.5);
    expect(half[0].x).toBe(2.5);
    expect(half[1].x).toBe(7.5);
    const shut = turnQuad(square, 0);
    expect(shut[1].x - shut[0].x).toBeGreaterThan(0);
  });
});
