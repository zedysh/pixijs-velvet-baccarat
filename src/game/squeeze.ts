/**
 * Who squeezes which hand. A pure rule, kept apart from the controller so it can be tested.
 *
 * At a squeeze table the hand goes to whoever has the most riding on it. This is a one-seat
 * demo, so: the player squeezes the side their larger main bet is on, and with nothing on
 * either side they watch the dealer squeeze the Player hand. Side bets do not count; a Tie or
 * a pair bet does not make either hand "yours".
 */
import type { Bets } from '../engine/rules';
import type { Side } from '../roads/roads';

/** The hand that is squeezed this round, and whether the player does it themselves. */
export interface SqueezeChoice {
  side: Side;
  interactive: boolean;
}

export function squeezeChoice(bets: Bets): SqueezeChoice {
  const player = bets.player ?? 0;
  const banker = bets.banker ?? 0;
  if (player === 0 && banker === 0) return { side: 'player', interactive: false };
  return { side: banker > player ? 'banker' : 'player', interactive: true };
}
