/**
 * The table: the bets, what they pay, the limits and the round clock. Pure data and pure
 * functions with no DOM, no PixiJS and no randomness, so the server, the client and the tests
 * all read the same file. The drawing rules of the game itself are in coup.ts.
 *
 * All money is whole cents (see money.ts). All times are milliseconds.
 */
import type { Cents } from './money';

export const BET_KEYS = ['playerPair', 'player', 'tie', 'banker', 'bankerPair'] as const;
/** A bet spot, in the order they sit on the table. */
export type BetKey = (typeof BET_KEYS)[number];
/** What a player has on the table: cents per spot. A spot with nothing on it is absent. */
export type Bets = Partial<Record<BetKey, Cents>>;

export const isBetKey = (key: string): key is BetKey => (BET_KEYS as readonly string[]).includes(key);

/**
 * Profit on a winning bet, in cents per 100 staked. Banker pays 0.95 to 1: the 5% commission is
 * the house's answer to the banker hand winning slightly more often than the player hand.
 */
export const PROFIT_PER_100: Readonly<Record<BetKey, number>> = { player: 100, banker: 95, tie: 800, playerPair: 1100, bankerPair: 1100 };

/** "1:1", "0.95:1", "8:1": how a spot's odds are printed. */
export const oddsLabel = (key: BetKey): string => `${PROFIT_PER_100[key] / 100}:1`;

export const BET_LABELS: Readonly<Record<BetKey, string>> = {
  player: 'Player',
  banker: 'Banker',
  tie: 'Tie',
  playerPair: 'Player pair',
  bankerPair: 'Banker pair',
};

/** Chip denominations in cents, smallest first. */
export const CHIP_VALUES = [100, 500, 2500, 10_000, 50_000] as const;
export type ChipValue = (typeof CHIP_VALUES)[number];

/**
 * Table limits in cents. Every stake is a multiple of `minBet`; because that is a whole unit,
 * the 5% banker commission always comes to a whole number of cents.
 */
export const LIMITS = { minBet: 100, maxMain: 50_000, maxTie: 10_000, maxPair: 5_000, maxTotal: 100_000 } as const;

/** The most a spot can hold. */
export const spotMax = (key: BetKey): Cents =>
  key === 'player' || key === 'banker' ? LIMITS.maxMain : key === 'tie' ? LIMITS.maxTie : LIMITS.maxPair;

/** Demo wallet, in cents. */
export const START_BALANCE: Cents = 100_000;

/** A new shoe is shuffled when fewer cards than this are left. A coup needs at most six. */
export const CUT_CARD = 16;

/**
 * Round clock in ms. The presentation times are part of the rules of the table, not of the
 * client: the server waits exactly this long before it settles, and every client fits its
 * animation into the same windows, so everyone at the table sees the result together.
 */
export const TIMING = {
  betting: 15_000,
  /** "No more bets" before the first card. */
  closedPause: 900,
  /** One card from the shoe to its place. Four are dealt to start. */
  dealCard: 500,
  /** The dealer turns the side that is not being squeezed. */
  reveal: 900,
  /** The window for squeezing the first two cards. */
  squeezeInitial: 6_000,
  /** Dealing a third card and squeezing it. */
  thirdCard: 4_200,
  /** The result stays up before bets are paid. */
  resultHold: 1_400,
  /** Paying out, before the next round opens. */
  payoutHold: 3_800,
} as const;

/** Shortest and longest betting window a client may ask for, in ms. */
export const BETTING_WINDOW = { min: 5_000, max: 30_000 } as const;

/** How long a coup of `cards` cards (four to six) takes from the first card to the result, in ms. */
export const presentationMs = (cards: number): number =>
  4 * TIMING.dealCard + TIMING.reveal + TIMING.squeezeInitial + (cards - 4) * TIMING.thirdCard + TIMING.resultHold;

/**
 * The shortest a whole round can be, from one "bets open" to the next, in ms. Regulators set a
 * floor on this (5 s for table games under UKGC RTS 14); the server refuses to start a table
 * that would run faster than its rule set allows.
 */
export const minRoundMs = (bettingMs: number = BETTING_WINDOW.min): number =>
  bettingMs + TIMING.closedPause + presentationMs(4) + TIMING.payoutHold;
