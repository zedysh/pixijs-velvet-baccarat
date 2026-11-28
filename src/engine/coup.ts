/**
 * One coup (one round of baccarat) as pure functions: the drawing rules, the outcome, and what
 * every bet returns. The game has no decisions: once the cards are in the shoe, the rules alone
 * say who draws a third card, so a coup is fully described by its cards in order.
 */
import { type Card, isCard, pointsOf, rankIndex } from './cards';
import type { Cents } from './money';
import { isCents } from './money';
import { type BetKey, type Bets, LIMITS, PROFIT_PER_100, isBetKey, spotMax } from './rules';

/** The cards of a coup, each hand in the order it was dealt. Two or three cards a side. */
export interface Coup {
  player: Card[];
  banker: Card[];
}

export type Winner = 'player' | 'banker' | 'tie';

/** Everything a coup decides. */
export interface Outcome {
  winner: Winner;
  /** 0 to 9. */
  playerTotal: number;
  bankerTotal: number;
  /** The first two cards of the hand are the same rank. */
  playerPair: boolean;
  bankerPair: boolean;
  /** Either hand made 8 or 9 with its first two cards, which ends the coup at once. */
  natural: boolean;
}

/** A winning or returned bet. */
export interface SettledBet {
  key: BetKey;
  stake: Cents;
  /** Returned to the player: stake plus profit, or just the stake for a push. */
  payout: Cents;
  /** Player and Banker bets are handed back, not lost, when the coup is a tie. */
  push?: true;
}

/** A hand's value: the last digit of the sum of its cards. */
export const handTotal = (cards: readonly Card[]): number => cards.reduce((sum, card) => sum + pointsOf(card), 0) % 10;

/** The player hand draws a third card on 0 to 5 and stands on 6 and 7. */
export const playerDraws = (total: number): boolean => total <= 5;

/**
 * Whether the banker hand draws a third card.
 * @param total the banker's two-card total (0 to 7; on 8 or 9 the coup is already over)
 * @param playerThird the point value of the player's third card, or null if the player stood
 */
export function bankerDraws(total: number, playerThird: number | null): boolean {
  if (playerThird === null) return total <= 5; // the player stood: the banker plays by the player's rule
  switch (total) {
    case 0:
    case 1:
    case 2:
      return true;
    case 3:
      return playerThird !== 8;
    case 4:
      return playerThird >= 2 && playerThird <= 7;
    case 5:
      return playerThird >= 4 && playerThird <= 7;
    case 6:
      return playerThird === 6 || playerThird === 7;
    default:
      return false;
  }
}

/**
 * Deal a coup. `draw` takes the next card from the shoe; it is called four to six times, in
 * table order: player, banker, player, banker, then the player's third card, then the banker's.
 */
export function dealCoup(draw: () => Card): Coup {
  const player = [draw()];
  const banker = [draw()];
  player.push(draw());
  banker.push(draw());
  const playerTotal = handTotal(player);
  const bankerTotal = handTotal(banker);
  if (playerTotal >= 8 || bankerTotal >= 8) return { player, banker };

  let playerThird: number | null = null;
  if (playerDraws(playerTotal)) {
    const card = draw();
    player.push(card);
    playerThird = pointsOf(card);
  }
  if (bankerDraws(bankerTotal, playerThird)) banker.push(draw());
  return { player, banker };
}

/**
 * Whether a set of cards is a coup the rules could have produced: valid cards, two or three a
 * side, and third cards exactly where the drawing rules call for them. The client checks every
 * coup it is sent with this before showing it.
 */
export function isValidCoup(coup: Coup): boolean {
  const { player, banker } = coup;
  if (![player, banker].every((hand) => Array.isArray(hand) && (hand.length === 2 || hand.length === 3) && hand.every(isCard)))
    return false;
  const cards = [player[0], banker[0], player[1], banker[1], ...player.slice(2), ...banker.slice(2)];
  let next = 0;
  const replay = dealCoup(() => cards[next++]);
  return next === cards.length && replay.player.length === player.length && replay.banker.length === banker.length;
}

/** Read the result off the cards. */
export function outcomeOf(coup: Coup): Outcome {
  const playerTotal = handTotal(coup.player);
  const bankerTotal = handTotal(coup.banker);
  return {
    winner: playerTotal > bankerTotal ? 'player' : bankerTotal > playerTotal ? 'banker' : 'tie',
    playerTotal,
    bankerTotal,
    playerPair: rankIndex(coup.player[0]) === rankIndex(coup.player[1]),
    bankerPair: rankIndex(coup.banker[0]) === rankIndex(coup.banker[1]),
    natural: handTotal(coup.player.slice(0, 2)) >= 8 || handTotal(coup.banker.slice(0, 2)) >= 8,
  };
}

/** The spots that have money on them, as typed pairs. */
export const entriesOf = (bets: Bets): [BetKey, Cents][] =>
  (Object.entries(bets) as [BetKey, Cents | undefined][]).filter((e): e is [BetKey, Cents] => !!e[1]);

/** Sum of every stake on the table. */
export function totalOf(bets: Bets): Cents {
  let total = 0;
  for (const stake of Object.values(bets)) total += stake;
  return total;
}

/** Why a bet snapshot cannot be accepted, in words a player can read, or null when it is fine. */
export function validateBets(bets: Bets): string | null {
  for (const [key, stake] of Object.entries(bets) as [string, unknown][]) {
    if (!isBetKey(key)) return 'Unknown bet spot';
    if (!isCents(stake) || stake === 0) return 'Bet amounts must be positive';
    if (stake % LIMITS.minBet !== 0) return `Bets go up in steps of ${LIMITS.minBet / 100}`;
    if (stake > spotMax(key)) return `Maximum on that spot is ${spotMax(key) / 100}`;
  }
  if (totalOf(bets) > LIMITS.maxTotal) return `Total bet is over the ${LIMITS.maxTotal / 100} table limit`;
  return null;
}

/** Whether a bet wins on an outcome. */
export const wins = (key: BetKey, outcome: Outcome): boolean =>
  key === 'playerPair' ? outcome.playerPair : key === 'bankerPair' ? outcome.bankerPair : key === outcome.winner;

/**
 * What a set of bets returns for an outcome. Winning bets return the stake plus profit; Player
 * and Banker bets are pushed (stake returned) on a tie; everything else is lost.
 */
export function settle(bets: Bets, outcome: Outcome): { payout: Cents; wins: SettledBet[] } {
  const settled: SettledBet[] = [];
  let payout = 0;
  for (const [key, stake] of entriesOf(bets)) {
    if (wins(key, outcome)) {
      settled.push({ key, stake, payout: stake + (stake * PROFIT_PER_100[key]) / 100 });
    } else if (outcome.winner === 'tie' && (key === 'player' || key === 'banker')) {
      settled.push({ key, stake, payout: stake, push: true });
    } else continue;
    payout += settled[settled.length - 1].payout;
  }
  return { payout, wins: settled };
}
