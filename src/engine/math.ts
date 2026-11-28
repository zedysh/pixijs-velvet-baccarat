/**
 * The odds of baccarat from a fresh eight-deck shoe, worked out exactly.
 *
 * Suits do not matter to who wins and neither does which ten-valued card is which, so a coup is
 * a sequence of up to six point values (0 to 9). There are at most a million such sequences;
 * this walks all of them, weighting each by the chance of drawing those values in that order
 * without replacement, and applies the same drawing rules the server deals by.
 *
 * rtp.test.ts checks the result against the published figures for the game and against a
 * seeded simulation through the real settle code.
 */
import { CARDS_PER_DECK, DECKS } from './cards';
import { bankerDraws, playerDraws } from './coup';
import { type BetKey, PROFIT_PER_100 } from './rules';

/** Chances that sum to one, plus the chance of a pair on either hand. */
export interface Odds {
  player: number;
  banker: number;
  tie: number;
  /** The first two cards of one hand share a rank. The same for both hands. */
  pair: number;
}

const cache = new Map<number, Odds>();

/** Exact outcome probabilities for the first coup from a shoe of `decks` decks. */
export function exactOdds(decks: number = DECKS): Odds {
  const cached = cache.get(decks);
  if (cached) return cached;

  // Cards left of each point value: sixteen per deck are worth 0 (10, J, Q, K), four of each other value.
  const left = Array.from({ length: 10 }, (_, value) => (value === 0 ? 16 : 4) * decks);
  let remaining = CARDS_PER_DECK * decks;
  const won = { player: 0, banker: 0, tie: 0 };

  const finish = (playerTotal: number, bankerTotal: number, chance: number) => {
    won[playerTotal > bankerTotal ? 'player' : bankerTotal > playerTotal ? 'banker' : 'tie'] += chance;
  };
  /** Call `then` once for each value that can be drawn next, with the chance of drawing it. */
  const eachDraw = (chance: number, then: (value: number, chance: number) => void) => {
    for (let value = 0; value < 10; value++) {
      if (left[value] === 0) continue;
      const p = (chance * left[value]) / remaining;
      left[value]--;
      remaining--;
      then(value, p);
      left[value]++;
      remaining++;
    }
  };

  eachDraw(1, (p1, c1) =>
    eachDraw(c1, (b1, c2) =>
      eachDraw(c2, (p2, c3) =>
        eachDraw(c3, (b2, c4) => {
          const playerTotal = (p1 + p2) % 10;
          const bankerTotal = (b1 + b2) % 10;
          if (playerTotal >= 8 || bankerTotal >= 8) {
            finish(playerTotal, bankerTotal, c4);
          } else if (playerDraws(playerTotal)) {
            eachDraw(c4, (p3, c5) => {
              const player = (playerTotal + p3) % 10;
              if (bankerDraws(bankerTotal, p3)) eachDraw(c5, (b3, c6) => finish(player, (bankerTotal + b3) % 10, c6));
              else finish(player, bankerTotal, c5);
            });
          } else if (bankerDraws(bankerTotal, null)) {
            eachDraw(c4, (b3, c5) => finish(playerTotal, (bankerTotal + b3) % 10, c5));
          } else {
            finish(playerTotal, bankerTotal, c4);
          }
        }),
      ),
    ),
  );

  // A pair: whatever the first card is, the second must be one of the other cards of its rank.
  const pair = (4 * decks - 1) / (CARDS_PER_DECK * decks - 1);
  const odds: Odds = { ...won, pair };
  cache.set(decks, odds);
  return odds;
}

/**
 * Long-run return of one bet as a fraction of the stake, from a fresh shoe.
 * Player and Banker get their stake back on a tie, which is why the tie chance is added in.
 */
export function theoreticalRtp(key: BetKey, decks: number = DECKS): number {
  const odds = exactOdds(decks);
  const returned = 1 + PROFIT_PER_100[key] / 100;
  switch (key) {
    case 'player':
      return odds.player * returned + odds.tie;
    case 'banker':
      return odds.banker * returned + odds.tie;
    case 'tie':
      return odds.tie * returned;
    case 'playerPair':
    case 'bankerPair':
      return odds.pair * returned;
  }
}
