/** Shoes and hands for the stories: fixed, so every story looks the same every time. */
import type { Winner } from '../engine/coup';
import type { Result } from '../engine/protocol';

/**
 * Results from a string: B, P or T for the winner, optionally followed by `b` (Banker pair),
 * `p` (Player pair) or `n` (natural). "B Bb P T Pn" is five coups.
 */
export function shoe(text: string): Result[] {
  const winner: Record<string, Winner> = { B: 'banker', P: 'player', T: 'tie' };
  return text
    .trim()
    .split(/\s+/)
    .map((token, i) => ({
      roundId: i + 1,
      winner: winner[token[0]],
      bankerPair: token.includes('b'),
      playerPair: token.includes('p'),
      natural: token.includes('n'),
    }));
}

/** An ordinary shoe, forty hands in: streaks, chops, a few ties and pairs. */
export const TYPICAL = shoe('B B P Bb T P P P Bn B P B B B B Pp T B P P B Bn P T T B P B B P Pn P B B Bb P B P P B');

/** A long Banker streak that runs off the bottom of the big road and turns: a "dragon tail". */
export const DRAGON = shoe('P B B B B B B B B B P P B P');

/** Player and Banker taking turns, which fills the derived roads with one colour. */
export const CHOP = shoe('B P B P B P B P B P B P B P B P B P');

/** A shoe that opens with ties, before there is any Player or Banker win to hang them on. */
export const OPENS_WITH_TIES = shoe('T T B P T P');
