import { describe, expect, it } from 'vitest';
import { outcomeOf } from '../engine/coup';
import { moneySentence, resultSentence } from './sentences';

describe('resultSentence', () => {
  it('names the winner and puts the winning total first', () => {
    // Player 9♠ + K♠ = 9 against Banker 4♠ + 3♠ = 7
    expect(resultSentence(outcomeOf({ player: [8, 12], banker: [3, 2] }))).toBe('Player wins, 9 to 7 (natural)');
    // Player 2 + 3 + 10 = 5 against Banker 3 + 4 = 7
    expect(resultSentence(outcomeOf({ player: [1, 2, 9], banker: [2, 3] }))).toBe('Banker wins, 7 to 5');
  });

  it('says a tie is a tie', () => {
    expect(resultSentence(outcomeOf({ player: [2, 2], banker: [12, 5] }))).toBe('Tie, 6 all');
  });
});

describe('moneySentence', () => {
  it('says nothing without a bet, or when everything was lost', () => {
    expect(moneySentence(null)).toBe('');
    expect(moneySentence({ amount: 0, stake: 0 })).toBe('');
    expect(moneySentence({ amount: 0, stake: 1500 })).toBe('');
  });

  it('gives the return next to the stake', () => {
    expect(moneySentence({ amount: 1950, stake: 1000 })).toBe('19.50 paid on 10.00 staked');
  });

  it('never calls a return at or below the stake a win', () => {
    expect(moneySentence({ amount: 1500, stake: 1500 })).toBe('Your bets are returned');
    expect(moneySentence({ amount: 1000, stake: 1500 })).toBe('10.00 returned on 15.00 staked');
  });
});
