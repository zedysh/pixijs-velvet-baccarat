/** The round in words, for the status line and for screen readers. Pure functions, no React. */
import type { Outcome } from '../engine/coup';
import { type Cents, formatCents } from '../engine/money';

/** The result in a sentence: "Banker wins, 7 to 4", "Tie, 6 all". */
export function resultSentence(outcome: Outcome): string {
  if (outcome.winner === 'tie') return `Tie, ${outcome.playerTotal} all`;
  const [high, low] = outcome.winner === 'player' ? [outcome.playerTotal, outcome.bankerTotal] : [outcome.bankerTotal, outcome.playerTotal];
  return `${outcome.winner === 'player' ? 'Player' : 'Banker'} wins, ${high} to ${low}${outcome.natural ? ' (natural)' : ''}`;
}

/**
 * What happened to the player's money, in a sentence. Empty if they had no bet or lost it all.
 * Every amount is what came back, stakes included, next to what went out, so the banner, the
 * wallet and this line never show different numbers for the same round. A return at or below
 * the stake is never called a win.
 */
export function moneySentence(win: { amount: Cents; stake: Cents } | null): string {
  if (!win || win.stake === 0 || win.amount === 0) return '';
  if (win.amount === win.stake) return 'Your bets are returned';
  return `${formatCents(win.amount)} ${win.amount > win.stake ? 'paid' : 'returned'} on ${formatCents(win.stake)} staked`;
}
