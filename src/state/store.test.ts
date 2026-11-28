import { describe, expect, it } from 'vitest';
import { outcomeOf } from '../engine/coup';
import { DEFAULT_RULES } from '../engine/jurisdiction';
import type { Result } from '../engine/protocol';
import { LIMITS } from '../engine/rules';
import { type GameState, actions, reducer } from './store';

const result = (roundId: number, winner: Result['winner'] = 'banker'): Result => ({
  roundId,
  winner,
  playerPair: false,
  bankerPair: false,
  natural: false,
});

/** A table with betting open and 1,000.00 in the wallet. */
function open(balance = 100_000): GameState {
  let s = reducer(
    undefined,
    actions.welcome({ balance, sessionStartedAt: 0, sessionStartBalance: balance, rules: DEFAULT_RULES, shoe: 1, results: [] }),
  );
  s = reducer(s, actions.roundOpened({ roundId: 1, shoe: 1, closesAt: 15_000, bettingMs: 15_000 }));
  return s;
}
const run = (s: GameState, ...list: Parameters<typeof reducer>[1][]) => list.reduce(reducer, s);

describe('placing chips', () => {
  it('puts the selected chip on a spot and remembers the order', () => {
    const s = run(
      open(),
      actions.placeChip({ key: 'banker' }),
      actions.selectChip(2500),
      actions.placeChip({ key: 'tie' }),
      actions.placeChip({ key: 'banker' }),
    );
    expect(s.bets).toEqual({ banker: 3000, tie: 2500 });
    expect(s.betStack).toEqual([
      { key: 'banker', amount: 500 },
      { key: 'tie', amount: 2500 },
      { key: 'banker', amount: 2500 },
    ]);
  });

  it('does nothing unless betting is open', () => {
    const closed = reducer(open(), actions.betsClosed({ balance: 100_000, stake: 0 }));
    expect(reducer(closed, actions.placeChip({ key: 'player' })).bets).toEqual({});
  });

  it('trims a chip to what the spot can still take', () => {
    let s = reducer(open(), actions.selectChip(2500));
    s = run(
      s,
      actions.placeChip({ key: 'playerPair' }),
      actions.placeChip({ key: 'playerPair' }),
      actions.placeChip({ key: 'playerPair' }),
    );
    expect(s.bets.playerPair).toBe(LIMITS.maxPair);
    expect(s.notice).toBe('That spot is at its limit');
    expect(s.betStack).toHaveLength(2);
  });

  it('trims a chip to what the wallet can still cover, in whole units', () => {
    let s = reducer(open(1250), actions.selectChip(2500));
    s = reducer(s, actions.placeChip({ key: 'player' }));
    expect(s.bets.player).toBe(1200); // 12.50 in the wallet: twelve whole units fit
    s = reducer(s, actions.placeChip({ key: 'banker' }));
    expect(s.bets.banker).toBeUndefined();
    expect(s.notice).toBe('Not enough balance for that chip');
  });

  it('never lets the table go over the table limit', () => {
    let s = reducer(open(500_000), actions.selectChip(50_000));
    s = run(s, actions.placeChip({ key: 'player' }), actions.placeChip({ key: 'banker' }), actions.placeChip({ key: 'tie' }));
    expect(s.bets).toEqual({ player: 50_000, banker: 50_000 });
  });
});

describe('undo, clear, double, repeat', () => {
  it('undo takes chips back one at a time, last first', () => {
    let s = run(open(), actions.placeChip({ key: 'banker' }), actions.placeChip({ key: 'banker' }), actions.placeChip({ key: 'tie' }));
    s = reducer(s, actions.undo());
    expect(s.bets).toEqual({ banker: 1000 });
    s = run(s, actions.undo(), actions.undo());
    expect(s.bets).toEqual({});
    expect(reducer(s, actions.undo()).bets).toEqual({});
  });

  it('clear empties the table', () => {
    const s = run(open(), actions.placeChip({ key: 'banker' }), actions.placeChip({ key: 'tie' }), actions.clear());
    expect(s.bets).toEqual({});
    expect(s.betStack).toEqual([]);
  });

  it('double doubles every spot, and one undo takes one doubling back', () => {
    let s = run(open(), actions.placeChip({ key: 'banker' }), actions.placeChip({ key: 'tie' }), actions.double());
    expect(s.bets).toEqual({ banker: 1000, tie: 1000 });
    s = run(s, actions.undo(), actions.undo());
    expect(s.bets).toEqual({ banker: 500, tie: 500 });
  });

  it('double stops at a spot limit and pushes only what was really added', () => {
    let s = reducer(open(), actions.selectChip(2500));
    s = run(s, actions.placeChip({ key: 'bankerPair' }), actions.placeChip({ key: 'bankerPair' }), actions.double());
    expect(s.bets.bankerPair).toBe(LIMITS.maxPair);
    expect(s.betStack).toHaveLength(2); // nothing was added, so nothing to undo
  });

  it('double is refused when the wallet cannot cover it', () => {
    let s = reducer(open(1500), actions.selectChip(500));
    s = run(s, actions.placeChip({ key: 'banker' }), actions.placeChip({ key: 'banker' }), actions.double());
    expect(s.bets).toEqual({ banker: 1000 });
    expect(s.notice).toMatch(/balance or the table limit/);
  });

  it('repeat puts back the bets of the last round that had any', () => {
    let s = run(open(), actions.placeChip({ key: 'banker' }), actions.placeChip({ key: 'tie' }));
    s = reducer(s, actions.betsClosed({ balance: 99_000, stake: 1000 }));
    s = reducer(s, actions.roundOpened({ roundId: 2, shoe: 1, closesAt: 40_000, bettingMs: 15_000 }));
    expect(s.bets).toEqual({});
    s = reducer(s, actions.repeat());
    expect(s.bets).toEqual({ banker: 500, tie: 500 });
    // a round with no bet does not wipe what repeat remembers
    s = run(
      s,
      actions.clear(),
      actions.betsClosed({ balance: 99_000, stake: 0 }),
      actions.roundOpened({ roundId: 3, shoe: 1, closesAt: 70_000, bettingMs: 15_000 }),
      actions.repeat(),
    );
    expect(s.bets).toEqual({ banker: 500, tie: 500 });
  });

  it('repeat is refused when the wallet cannot cover it', () => {
    let s = run(open(), actions.placeChip({ key: 'banker' }), actions.betsClosed({ balance: 300, stake: 500 }));
    s = run(s, actions.roundOpened({ roundId: 2, shoe: 1, closesAt: 40_000, bettingMs: 15_000 }), actions.repeat());
    expect(s.bets).toEqual({});
    expect(s.notice).toBe('Not enough balance to repeat');
  });
});

describe('the round', () => {
  it('a new round clears the table but keeps the results of the shoe', () => {
    let s = run(open(), actions.placeChip({ key: 'banker' }), actions.betsClosed({ balance: 99_500, stake: 500 }), actions.dealing());
    const outcome = outcomeOf({ player: [1, 2, 9], banker: [2, 3] });
    s = run(s, actions.cardsShown({ side: 'banker', cards: [2, 3] }), actions.resultShown({ outcome, result: result(1) }));
    expect(s.phase).toBe('result');
    expect(s.results).toHaveLength(1);
    s = reducer(s, actions.roundOpened({ roundId: 2, shoe: 1, closesAt: 40_000, bettingMs: 15_000 }));
    expect(s).toMatchObject({ phase: 'betting', bets: {}, outcome: null, lastWin: null, shown: { player: [], banker: [] } });
    expect(s.results).toHaveLength(1);
  });

  it('a new shoe starts the roads again', () => {
    let s = reducer(open(), actions.resultShown({ outcome: outcomeOf({ player: [1, 2, 9], banker: [2, 3] }), result: result(1) }));
    s = reducer(s, actions.roundOpened({ roundId: 2, shoe: 2, closesAt: 40_000, bettingMs: 15_000 }));
    expect(s.results).toEqual([]);
    expect(s.shoe).toBe(2);
  });

  it('a result is recorded once, whether it arrives with the cards, with the money, or both', () => {
    const outcome = outcomeOf({ player: [1, 2, 9], banker: [2, 3] });
    const settled = actions.settled({ balance: 100_000, payout: 0, stake: 0, wins: [], result: result(1) });
    expect(run(open(), actions.resultShown({ outcome, result: result(1) }), settled).results).toHaveLength(1);
    expect(run(open(), settled).results).toHaveLength(1);
  });

  it('takes the balance from the server at close and at settlement, never from its own sums', () => {
    let s = run(open(), actions.placeChip({ key: 'banker' }), actions.betsClosed({ balance: 99_500, stake: 500 }));
    expect(s.balance).toBe(99_500);
    s = reducer(
      s,
      actions.settled({ balance: 100_475, payout: 975, stake: 500, wins: [{ key: 'banker', stake: 500, payout: 975 }], result: result(1) }),
    );
    expect(s).toMatchObject({ phase: 'payout', balance: 100_475, lastWin: { amount: 975, stake: 500 } });
  });

  it('shows what the server locked when bets close with nothing staked', () => {
    const s = run(open(), actions.placeChip({ key: 'banker' }), actions.betsClosed({ balance: 100_000, stake: 0 }));
    expect(s.bets).toEqual({});
  });

  it('puts the server-held bets back after a reconnect, as one undo step per spot', () => {
    const s = reducer(open(), actions.betsRestored({ player: 2500, tie: 500 }));
    expect(s.bets).toEqual({ player: 2500, tie: 500 });
    expect(s.betStack).toHaveLength(2);
  });

  it('a rejection shows the reason and the balance the server reports', () => {
    const s = reducer(open(), actions.betsRejected({ reason: 'Betting is closed', balance: 98_000 }));
    expect(s).toMatchObject({ notice: 'Betting is closed', balance: 98_000 });
  });
});
