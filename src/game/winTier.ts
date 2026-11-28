/**
 * How much ceremony a result gets. Pure rules on server amounts, kept apart from the controller
 * so they can be tested without a scene. Money is whole cents.
 */
import type { Cents } from '../engine/money';

/** A return of this many times the round's stake or more gets the bigger celebration. Only a tie or a pair can do it. */
export const BIG_WIN_FROM = 5;

/**
 * Whether a return may be celebrated at all. A return at or below the stake is a loss or a
 * push, and presenting it as a win is a "loss disguised as a win" (banned under UKGC RTS 14F,
 * and bad practice everywhere else). In baccarat this matters on every tie: Player and Banker
 * bets come back, and that is a refund, not a win.
 */
export const celebrates = (payout: Cents, stake: Cents): boolean => payout > stake;

/** Whether a win is big enough for the coin shower. */
export const isBigWin = (payout: Cents, stake: Cents): boolean => stake > 0 && payout >= stake * BIG_WIN_FROM;
