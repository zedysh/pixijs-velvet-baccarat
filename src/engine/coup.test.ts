import { describe, expect, it } from 'vitest';
import { type Card, pointsOf, shuffledShoe } from './cards';
import {
  type Coup,
  type Outcome,
  bankerDraws,
  dealCoup,
  handTotal,
  isValidCoup,
  outcomeOf,
  playerDraws,
  settle,
  totalOf,
  validateBets,
  wins,
} from './coup';
import { seededRng } from './rng';
import { type Bets, LIMITS } from './rules';

/** The first card of a rank in spades: `c('K')` is the king, `c(7)` the seven, `c('A')` the ace. */
const c = (rank: number | 'A' | 'J' | 'Q' | 'K'): Card =>
  rank === 'A' ? 0 : rank === 'J' ? 10 : rank === 'Q' ? 11 : rank === 'K' ? 12 : rank - 1;
/** Deal a coup from a fixed list of cards, in table order: P, B, P, B, then third cards. */
const deal = (...cards: Card[]) => {
  let next = 0;
  const coup = dealCoup(() => cards[next++]);
  return { coup, used: next };
};

describe('hand totals', () => {
  it('are the last digit of the sum', () => {
    expect(handTotal([c(7), c(8)])).toBe(5);
    expect(handTotal([c('K'), c('Q')])).toBe(0);
    expect(handTotal([c('A'), c(9)])).toBe(0);
    expect(handTotal([c(9), c(9), c(9)])).toBe(7);
  });
});

describe('drawing rules', () => {
  it('player draws on 0 to 5 and stands on 6 and 7', () => {
    expect([0, 1, 2, 3, 4, 5, 6, 7].map(playerDraws)).toEqual([true, true, true, true, true, true, false, false]);
  });

  it('banker follows the player rule when the player stood', () => {
    expect([0, 1, 2, 3, 4, 5, 6, 7].map((total) => bankerDraws(total, null))).toEqual([true, true, true, true, true, true, false, false]);
  });

  it('banker follows the third-card table when the player drew', () => {
    // The table as printed on every baccarat layout: banker total → the player third cards it draws against.
    const table: Record<number, number[]> = {
      0: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
      1: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
      2: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
      3: [0, 1, 2, 3, 4, 5, 6, 7, 9],
      4: [2, 3, 4, 5, 6, 7],
      5: [4, 5, 6, 7],
      6: [6, 7],
      7: [],
    };
    for (let total = 0; total <= 7; total++) {
      for (let third = 0; third <= 9; third++)
        expect(bankerDraws(total, third), `banker ${total} v ${third}`).toBe(table[total].includes(third));
    }
  });
});

describe('dealCoup', () => {
  it('deals player, banker, player, banker', () => {
    const { coup } = deal(c(2), c(3), c(4), c(5), c(9), c(9));
    expect(coup.player.slice(0, 2)).toEqual([c(2), c(4)]);
    expect(coup.banker.slice(0, 2)).toEqual([c(3), c(5)]);
  });

  it('stops at four cards on a natural, for either hand', () => {
    expect(deal(c(4), c(2), c(5), c(3), c(9), c(9)).used).toBe(4); // player 9
    expect(deal(c(2), c(4), c(3), c(4), c(9), c(9)).used).toBe(4); // banker 8
  });

  it('stops at four cards when both stand', () => {
    expect(deal(c(3), c(3), c(3), c(4), c(9), c(9)).used).toBe(4); // 6 v 7
  });

  it('gives the banker a card when the player stands on 6 and the banker has 5', () => {
    const { coup, used } = deal(c(3), c(2), c(3), c(3), c(4));
    expect(used).toBe(5);
    expect(coup.player).toHaveLength(2);
    expect(coup.banker).toEqual([c(2), c(3), c(4)]);
  });

  it('deals the player third card before the banker one', () => {
    const { coup, used } = deal(c(2), c(2), c(2), c('K'), c(5), c(8)); // player 4 draws a 5; banker 2 draws
    expect(used).toBe(6);
    expect(coup.player[2]).toBe(c(5));
    expect(coup.banker[2]).toBe(c(8));
  });

  it('lets the banker stand on 3 against a player third card of 8', () => {
    const { coup, used } = deal(c(2), c(3), c(3), c('K'), c(8), c(9));
    expect(used).toBe(5);
    expect(coup.banker).toHaveLength(2);
  });

  it('always uses four to six cards and never draws after a natural', () => {
    const rng = seededRng(4);
    for (let i = 0; i < 20_000; i++) {
      const shoe = shuffledShoe(rng, 1);
      let used = 0;
      const coup = dealCoup(() => shoe[used++]);
      expect(used).toBeGreaterThanOrEqual(4);
      expect(used).toBeLessThanOrEqual(6);
      expect(used).toBe(coup.player.length + coup.banker.length);
      if (outcomeOf(coup).natural) expect(used).toBe(4);
      expect(isValidCoup(coup)).toBe(true);
    }
  });
});

describe('isValidCoup', () => {
  it('rejects a coup the rules could not have produced', () => {
    const natural: Coup = { player: [c(4), c(5)], banker: [c(2), c(3)] };
    expect(isValidCoup(natural)).toBe(true);
    expect(isValidCoup({ ...natural, banker: [c(2), c(3), c(4)] })).toBe(false); // no drawing after a natural
    expect(isValidCoup({ player: [c(2), c(2)], banker: [c(3), c(4)] })).toBe(false); // player 4 must draw
    expect(isValidCoup({ player: [c(3), c(3), c(2)], banker: [c(3), c(4)] })).toBe(false); // player 6 must stand
  });

  it('rejects malformed hands', () => {
    expect(isValidCoup({ player: [c(4)], banker: [c(2), c(3)] })).toBe(false);
    expect(isValidCoup({ player: [c(4), 52], banker: [c(2), c(3)] })).toBe(false);
    expect(isValidCoup({ player: [c(4), c(5)], banker: 'KK' } as unknown as Coup)).toBe(false);
    expect(isValidCoup({ player: [1, 2, 3, 4], banker: [c(2), c(3)] })).toBe(false);
  });
});

describe('outcomeOf', () => {
  it('names the higher hand, or a tie', () => {
    expect(outcomeOf({ player: [c(4), c(5)], banker: [c(2), c(3)] })).toMatchObject({
      winner: 'player',
      playerTotal: 9,
      bankerTotal: 5,
      natural: true,
    });
    expect(outcomeOf({ player: [c(3), c(3)], banker: [c(3), c(4)] })).toMatchObject({ winner: 'banker', natural: false });
    expect(outcomeOf({ player: [c(3), c(3)], banker: [c('K'), c(6)] }).winner).toBe('tie');
  });

  it('spots pairs by rank, not by points', () => {
    const queenKing = outcomeOf({ player: [c('Q'), c('K')], banker: [c(7), 6 + 13] });
    expect(queenKing.playerPair).toBe(false); // both worth 0, but not a pair
    expect(queenKing.bankerPair).toBe(true); // seven of spades and seven of hearts
  });
});

const outcome = (over: Partial<Outcome>): Outcome => ({
  winner: 'player',
  playerTotal: 7,
  bankerTotal: 4,
  playerPair: false,
  bankerPair: false,
  natural: false,
  ...over,
});

describe('settle', () => {
  it('pays Player 1 to 1', () => {
    expect(settle({ player: 1000 }, outcome({ winner: 'player' }))).toEqual({
      payout: 2000,
      wins: [{ key: 'player', stake: 1000, payout: 2000 }],
    });
  });

  it('pays Banker 0.95 to 1: the 5% commission', () => {
    expect(settle({ banker: 1000 }, outcome({ winner: 'banker' })).payout).toBe(1950);
    expect(settle({ banker: 100 }, outcome({ winner: 'banker' })).payout).toBe(195);
  });

  it('pays Tie 8 to 1 and hands Player and Banker bets back', () => {
    const result = settle({ tie: 500, player: 1000, banker: 2000 }, outcome({ winner: 'tie' }));
    expect(result.payout).toBe(4500 + 1000 + 2000);
    expect(result.wins).toEqual([
      { key: 'tie', stake: 500, payout: 4500 },
      { key: 'player', stake: 1000, payout: 1000, push: true },
      { key: 'banker', stake: 2000, payout: 2000, push: true },
    ]);
  });

  it('pays pairs 11 to 1, whoever wins the hand', () => {
    expect(settle({ playerPair: 100, bankerPair: 100 }, outcome({ winner: 'banker', playerPair: true })).payout).toBe(1200);
    expect(settle({ playerPair: 100, bankerPair: 100 }, outcome({ winner: 'tie', playerPair: true, bankerPair: true })).payout).toBe(2400);
  });

  it('pays nothing on losing bets', () => {
    expect(settle({ player: 1000, tie: 500, playerPair: 100 }, outcome({ winner: 'banker' }))).toEqual({ payout: 0, wins: [] });
    expect(settle({}, outcome({}))).toEqual({ payout: 0, wins: [] });
  });

  it('always pays whole cents, at every stake the table accepts', () => {
    for (let stake: number = LIMITS.minBet; stake <= LIMITS.maxMain; stake += LIMITS.minBet) {
      expect(Number.isInteger(settle({ banker: stake }, outcome({ winner: 'banker' })).payout)).toBe(true);
    }
  });

  it('agrees with wins() about which spots are paid', () => {
    const o = outcome({ winner: 'banker', bankerPair: true });
    expect((['player', 'banker', 'tie', 'playerPair', 'bankerPair'] as const).filter((key) => wins(key, o))).toEqual([
      'banker',
      'bankerPair',
    ]);
  });
});

describe('validateBets', () => {
  it('accepts an ordinary table and an empty one', () => {
    expect(validateBets({ player: 2500, tie: 100, bankerPair: 500 })).toBeNull();
    expect(validateBets({})).toBeNull();
    expect(totalOf({ player: 2500, tie: 100 })).toBe(2600);
  });

  it('accepts each spot at its limit and refuses one step over', () => {
    const limits: [keyof Bets, number][] = [
      ['player', LIMITS.maxMain],
      ['banker', LIMITS.maxMain],
      ['tie', LIMITS.maxTie],
      ['playerPair', LIMITS.maxPair],
      ['bankerPair', LIMITS.maxPair],
    ];
    for (const [key, max] of limits) {
      expect(validateBets({ [key]: max }), key).toBeNull();
      expect(validateBets({ [key]: max + LIMITS.minBet }), key).toMatch(/Maximum/);
    }
  });

  it('refuses a table over the round limit', () => {
    expect(validateBets({ player: 50_000, banker: 50_000 })).toBeNull();
    expect(validateBets({ player: 50_000, banker: 50_000, tie: 100 })).toMatch(/table limit/);
  });

  it('refuses amounts that are not whole, positive steps of the smallest bet', () => {
    for (const bad of [0, -100, 50, 150, 100.5, Number.NaN, Infinity, 2 ** 53])
      expect(validateBets({ player: bad }), String(bad)).not.toBeNull();
    expect(validateBets({ player: '500' } as unknown as Bets)).not.toBeNull();
  });

  it('refuses spots that do not exist, including inherited object properties', () => {
    for (const key of ['dragon', 'constructor', '__proto__', 'toString'])
      expect(validateBets({ [key]: 500 }), key).toBe('Unknown bet spot');
  });
});

describe('points', () => {
  it('make every total reachable', () => {
    const totals = new Set<number>();
    for (let a = 0; a < 13; a++) for (let b = 0; b < 13; b++) totals.add((pointsOf(a) + pointsOf(b)) % 10);
    expect([...totals].sort()).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });
});
