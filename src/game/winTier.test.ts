import { describe, expect, it } from 'vitest';
import { outcomeOf, settle } from '../engine/coup';
import { celebrates, isBigWin } from './winTier';

describe('celebrates', () => {
  it('is false for a loss, a partial return and a push (no losses disguised as wins)', () => {
    expect(celebrates(0, 1000)).toBe(false);
    expect(celebrates(200, 1000)).toBe(false);
    expect(celebrates(1000, 1000)).toBe(false);
  });

  it('is true only when the player ends the round ahead', () => {
    expect(celebrates(1050, 1000)).toBe(true);
  });

  it('does not celebrate a tie that only hands the bets back', () => {
    // 6 v 6: a Player bet and a Banker bet are both returned. Nothing was won.
    const tie = outcomeOf({ player: [2, 2], banker: [12, 5] });
    expect(tie.winner).toBe('tie');
    const { payout } = settle({ player: 1000, banker: 500 }, tie);
    expect(payout).toBe(1500);
    expect(celebrates(payout, 1500)).toBe(false);
  });

  it('does not celebrate a Banker win that pays less than was staked across the table', () => {
    // 100 on Banker wins 195, but 300 more was lost on Tie and the pairs.
    expect(celebrates(195, 400)).toBe(false);
  });
});

describe('isBigWin', () => {
  it('starts at five times the stake of the round', () => {
    expect(isBigWin(900, 100)).toBe(true); // a tie
    expect(isBigWin(1200, 100)).toBe(true); // a pair
    expect(isBigWin(200, 100)).toBe(false); // Player
    expect(isBigWin(900, 1000)).toBe(false);
    expect(isBigWin(0, 0)).toBe(false);
  });
});
