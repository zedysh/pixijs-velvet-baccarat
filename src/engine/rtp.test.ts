import { describe, expect, it } from 'vitest';
import { shuffledShoe } from './cards';
import { dealCoup, outcomeOf, settle } from './coup';
import { exactOdds, theoreticalRtp } from './math';
import { seededRng } from './rng';
import { BET_KEYS, CUT_CARD, type Bets } from './rules';

/**
 * Baccarat's odds are among the best-studied numbers in gambling, which makes them a strong
 * check: the exact enumeration below has to land on the figures every reference gives for an
 * eight-deck shoe, and a simulation through the real deal-and-settle code has to land on the
 * enumeration.
 */
describe('exact odds, eight decks', () => {
  const odds = exactOdds();

  it('sum to one', () => {
    expect(odds.player + odds.banker + odds.tie).toBeCloseTo(1, 10);
  });

  it('match the published figures: Banker 45.86%, Player 44.62%, Tie 9.52%', () => {
    expect(odds.banker).toBeCloseTo(0.458597, 6);
    expect(odds.player).toBeCloseTo(0.446247, 6);
    expect(odds.tie).toBeCloseTo(0.095156, 6);
  });

  it('give a pair 31 times in 415', () => {
    expect(odds.pair).toBeCloseTo(31 / 415, 12);
  });

  it('shift slightly with the number of decks: fewer decks, fewer ties', () => {
    expect(exactOdds(1).tie).toBeLessThan(exactOdds(6).tie);
    expect(exactOdds(6).tie).toBeLessThan(odds.tie);
    expect(exactOdds(1).player + exactOdds(1).banker + exactOdds(1).tie).toBeCloseTo(1, 10);
  });
});

describe('return to player', () => {
  it('is 98.94% on Banker, 98.76% on Player, 85.64% on Tie and 89.64% on a pair', () => {
    expect(theoreticalRtp('banker')).toBeCloseTo(0.98942, 5);
    expect(theoreticalRtp('player')).toBeCloseTo(0.987649, 5);
    expect(theoreticalRtp('tie')).toBeCloseTo(0.856404, 5);
    expect(theoreticalRtp('playerPair')).toBeCloseTo(0.896386, 5);
    expect(theoreticalRtp('bankerPair')).toBe(theoreticalRtp('playerPair'));
  });

  it('never pays more than it takes on any bet', () => {
    for (const key of BET_KEYS) expect(theoreticalRtp(key)).toBeLessThan(1);
  });

  it('matches a seeded simulation of 400,000 coups dealt shoe by shoe', () => {
    // One unit on every spot, dealt the way the server deals: down each shoe to the cut card.
    const table: Bets = { player: 100, banker: 100, tie: 100, playerPair: 100, bankerPair: 100 };
    const rng = seededRng(20_261_129);
    const paid: Record<string, number> = { player: 0, banker: 0, tie: 0, playerPair: 0, bankerPair: 0 };
    const coups = 400_000;
    let shoe: number[] = [];
    for (let i = 0; i < coups; i++) {
      if (shoe.length < CUT_CARD) shoe = shuffledShoe(rng);
      const coup = dealCoup(() => shoe.pop() ?? 0);
      for (const win of settle(table, outcomeOf(coup)).wins) paid[win.key] += win.payout;
    }
    // Standard errors over 400,000 coups, in percentage points: about 0.15 on Player and Banker,
    // 0.42 on Tie and 0.50 on a pair. Each band below is three of them.
    const bands = { player: 0.0045, banker: 0.0045, tie: 0.0126, playerPair: 0.015, bankerPair: 0.015 } as const;
    for (const key of BET_KEYS) {
      const simulated = paid[key] / (coups * 100);
      expect(Math.abs(simulated - theoreticalRtp(key)), `${key}: simulated ${simulated}`).toBeLessThan(bands[key]);
    }
  }, 30_000);
});
