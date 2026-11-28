/**
 * Playing cards and the shoe. A card is a number from 0 to 51, so a whole coup is a short list of
 * small integers on the wire and in the store.
 */
import type { Rng } from './rng';

export const SUITS = ['spades', 'hearts', 'diamonds', 'clubs'] as const;
export type Suit = (typeof SUITS)[number];
export const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'] as const;
export type Rank = (typeof RANKS)[number];

/** A card: `suit × 13 + rank`, with rank 0 the ace and 12 the king. */
export type Card = number;

export const CARDS_PER_DECK = 52;
/** Baccarat is dealt from eight decks. */
export const DECKS = 8;

/** 0 (ace) to 12 (king). */
export const rankIndex = (card: Card): number => card % 13;
export const rankOf = (card: Card): Rank => RANKS[rankIndex(card)];
export const suitOf = (card: Card): Suit => SUITS[Math.floor(card / 13)];
/** Hearts and diamonds. */
export const isRed = (card: Card): boolean => suitOf(card) === 'hearts' || suitOf(card) === 'diamonds';

/** What a card counts for in baccarat: ace 1, two to nine their face value, tens and court cards 0. */
export const pointsOf = (card: Card): number => {
  const rank = rankIndex(card);
  return rank >= 9 ? 0 : rank + 1;
};

/** True for a whole number from 0 to 51. Used on anything that arrives from the wire. */
export const isCard = (value: unknown): value is Card =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < CARDS_PER_DECK;

const SUIT_SYMBOL: Record<Suit, string> = { spades: '♠', hearts: '♥', diamonds: '♦', clubs: '♣' };
/** "K♠", "10♥": for logs, tests and screen readers' short form. */
export const cardName = (card: Card): string => `${rankOf(card)}${SUIT_SYMBOL[suitOf(card)]}`;
/** "King of spades": the long form a screen reader announces. */
export const cardSpoken = (card: Card): string => {
  const names: Partial<Record<Rank, string>> = { A: 'Ace', J: 'Jack', Q: 'Queen', K: 'King' };
  return `${names[rankOf(card)] ?? rankOf(card)} of ${suitOf(card)}`;
};

/**
 * A freshly shuffled shoe: `decks` full decks in random order (Fisher–Yates, which gives every
 * ordering the same chance provided the RNG is unbiased). Cards are dealt from the end.
 */
export function shuffledShoe(rng: Rng, decks: number = DECKS): Card[] {
  const shoe: Card[] = [];
  for (let d = 0; d < decks; d++) for (let card = 0; card < CARDS_PER_DECK; card++) shoe.push(card);
  for (let i = shoe.length - 1; i > 0; i--) {
    const j = rng.int(i + 1);
    [shoe[i], shoe[j]] = [shoe[j], shoe[i]];
  }
  return shoe;
}
