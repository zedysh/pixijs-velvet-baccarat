import { describe, expect, it } from 'vitest';
import { CARDS_PER_DECK, DECKS, cardName, cardSpoken, isCard, isRed, pointsOf, rankOf, shuffledShoe, suitOf } from './cards';
import { seededRng } from './rng';

describe('cards', () => {
  it('number a deck suit by suit, ace to king', () => {
    expect(cardName(0)).toBe('A♠');
    expect(cardName(12)).toBe('K♠');
    expect(cardName(13)).toBe('A♥');
    expect(cardName(51)).toBe('K♣');
    expect(cardSpoken(11)).toBe('Queen of spades');
    expect(cardSpoken(22)).toBe('10 of hearts');
    expect([suitOf(0), suitOf(13), suitOf(26), suitOf(39)]).toEqual(['spades', 'hearts', 'diamonds', 'clubs']);
    expect([isRed(0), isRed(13), isRed(26), isRed(39)]).toEqual([false, true, true, false]);
  });

  it('count ace as 1, two to nine at face value, tens and court cards as 0', () => {
    const points = Array.from({ length: 13 }, (_, rank) => pointsOf(rank));
    expect(points).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 0, 0, 0, 0]);
    for (let card = 0; card < CARDS_PER_DECK; card++) expect(pointsOf(card)).toBe(pointsOf(card % 13));
    expect(rankOf(9)).toBe('10');
  });

  it('accept only whole numbers from 0 to 51 as cards', () => {
    for (const ok of [0, 17, 51]) expect(isCard(ok)).toBe(true);
    for (const bad of [-1, 52, 1.5, Number.NaN, '7', null, undefined]) expect(isCard(bad)).toBe(false);
  });
});

describe('shuffledShoe', () => {
  it('holds eight of every card', () => {
    const shoe = shuffledShoe(seededRng(1));
    expect(shoe).toHaveLength(DECKS * CARDS_PER_DECK);
    const counts = new Array<number>(CARDS_PER_DECK).fill(0);
    for (const card of shoe) counts[card]++;
    expect(counts.every((n) => n === DECKS)).toBe(true);
  });

  it('is in a different order for a different seed and the same order for the same seed', () => {
    expect(shuffledShoe(seededRng(1))).toEqual(shuffledShoe(seededRng(1)));
    expect(shuffledShoe(seededRng(1))).not.toEqual(shuffledShoe(seededRng(2)));
  });

  it('puts every card in every position about equally often', () => {
    // 20,000 one-deck shuffles; where does the ace of spades land? Chi-square, 51 degrees of freedom: 87.97 is the 0.1% point.
    const rng = seededRng(99);
    const seen = new Array<number>(CARDS_PER_DECK).fill(0);
    const shuffles = 20_000;
    for (let i = 0; i < shuffles; i++) seen[shuffledShoe(rng, 1).indexOf(0)]++;
    const expected = shuffles / CARDS_PER_DECK;
    expect(seen.reduce((sum, n) => sum + (n - expected) ** 2 / expected, 0)).toBeLessThan(87.97);
  });
});
