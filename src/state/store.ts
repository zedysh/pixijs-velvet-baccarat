/**
 * The Redux Toolkit store: everything the React chrome needs to read.
 *
 * It holds settled facts only: the phase, the balance, the bets on the table, the cards that
 * are face up, the results of the shoe. Anything that changes per frame (a card in flight, a
 * peel in progress, a count-up) lives in the scene and never passes through here, so React
 * renders a few times a round, not sixty times a second.
 *
 * Money is whole cents throughout (see engine/money.ts). Times are epoch ms on the local clock.
 */
import { configureStore, createSlice, type PayloadAction } from '@reduxjs/toolkit';
import type { Card } from '../engine/cards';
import { type Outcome, type SettledBet, entriesOf, totalOf } from '../engine/coup';
import { DEFAULT_RULES, type JurisdictionRules } from '../engine/jurisdiction';
import type { Cents } from '../engine/money';
import type { Result } from '../engine/protocol';
import { type BetKey, type Bets, CHIP_VALUES, type ChipValue, LIMITS, spotMax } from '../engine/rules';
import type { Side } from '../roads/roads';

/** Where the round is. Set by the controller as it presents each server message. */
export type Phase = 'connecting' | 'betting' | 'closed' | 'dealing' | 'result' | 'payout';

/** The cards that are face up, per hand, in the order they were dealt. */
export interface Shown {
  player: Card[];
  banker: Card[];
}

/** The whole slice. */
export interface GameState {
  phase: Phase;
  connection: 'connecting' | 'online' | 'offline';
  transport: 'websocket' | 'worker' | null;
  roundId: number;
  /** The shoe the results belong to. A new number means a shuffle: the roads start again. */
  shoe: number;
  /** When betting closes. */
  closesAt: number;
  bettingMs: number;
  /** The last balance the server confirmed. */
  balance: Cents;
  /** When this session began and what the wallet held then. Time played and net position are measured from here. */
  sessionStartedAt: number;
  sessionStartBalance: Cents;
  rules: JurisdictionRules;
  bets: Bets;
  /** Every chip placed this round, in order, so undo can take them back one at a time. */
  betStack: Array<{ key: BetKey; amount: Cents }>;
  lastRoundBets: Bets;
  selectedChip: ChipValue;
  /** Every result of the current shoe, oldest first. */
  results: Result[];
  shown: Shown;
  /** The hand being squeezed right now, if any. */
  squeezing: Side | null;
  /** The result on the table, from the moment it is announced until the next round opens. */
  outcome: Outcome | null;
  lastWin: { amount: Cents; stake: Cents; wins: SettledBet[] } | null;
  notice: string | null;
  sound: boolean;
  quality: 'high' | 'low';
}

const PREFIX = 'velvet-baccarat:';
const readPref = <T>(key: string, fallback: T): T => {
  try {
    const v = localStorage.getItem(PREFIX + key);
    return v === null ? fallback : (JSON.parse(v) as T);
  } catch {
    return fallback;
  }
};
/** Save a setting to `localStorage`. Failing (private mode) is fine: settings are a convenience. */
export const writePref = (key: string, value: unknown) => {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    /* private mode */
  }
};

const lowEndGuess = (): 'high' | 'low' =>
  typeof navigator !== 'undefined' && ((navigator as Partial<Navigator>).hardwareConcurrency ?? 8) <= 4 ? 'low' : 'high';

const initialState: GameState = {
  phase: 'connecting',
  connection: 'connecting',
  transport: null,
  roundId: 0,
  shoe: 0,
  closesAt: 0,
  bettingMs: 15_000,
  balance: 0,
  sessionStartedAt: 0,
  sessionStartBalance: 0,
  rules: DEFAULT_RULES,
  bets: {},
  betStack: [],
  lastRoundBets: {},
  selectedChip: 500,
  results: [],
  shown: { player: [], banker: [] },
  squeezing: null,
  outcome: null,
  lastWin: null,
  notice: null,
  sound: readPref('sound', true),
  quality: readPref('quality', lowEndGuess()),
};

export { totalOf };

const game = createSlice({
  name: 'game',
  initialState,
  reducers: {
    connection(s, a: PayloadAction<{ status: GameState['connection']; transport: GameState['transport'] }>) {
      s.connection = a.payload.status;
      if (a.payload.transport) s.transport = a.payload.transport;
    },
    welcome(
      s,
      a: PayloadAction<{
        balance: Cents;
        sessionStartedAt: number;
        sessionStartBalance: Cents;
        rules: JurisdictionRules;
        shoe: number;
        results: Result[];
      }>,
    ) {
      Object.assign(s, a.payload);
    },
    roundOpened(s, a: PayloadAction<{ roundId: number; shoe: number; closesAt: number; bettingMs: number }>) {
      const { roundId, shoe, closesAt, bettingMs } = a.payload;
      if (shoe !== s.shoe) s.results = []; // a new shoe: the roads start again
      Object.assign(s, { phase: 'betting', roundId, shoe, closesAt, bettingMs });
      s.bets = {};
      s.betStack = [];
      s.shown = { player: [], banker: [] };
      s.squeezing = null;
      s.outcome = null;
      s.lastWin = null;
    },
    /** Put back the bets the server is holding for this player, after a reconnect. */
    betsRestored(s, a: PayloadAction<Bets>) {
      s.bets = { ...a.payload };
      s.betStack = entriesOf(a.payload).map(([key, amount]) => ({ key, amount }));
    },
    placeChip(s, a: PayloadAction<{ key: BetKey; amount?: Cents }>) {
      if (s.phase !== 'betting') return;
      const { key } = a.payload;
      const amount = a.payload.amount ?? s.selectedChip;
      const current = s.bets[key] ?? 0;
      const onTable = totalOf(s.bets);
      // The chip is trimmed to whatever still fits: the spot's limit, the table limit and the wallet.
      const room = Math.min(spotMax(key) - current, LIMITS.maxTotal - onTable, s.balance - onTable);
      if (room < LIMITS.minBet) {
        s.notice = s.balance - onTable < LIMITS.minBet ? 'Not enough balance for that chip' : 'That spot is at its limit';
        return;
      }
      const add = Math.min(amount, room - (room % LIMITS.minBet));
      s.bets[key] = current + add;
      s.betStack.push({ key, amount: add });
      s.notice = null;
    },
    undo(s) {
      if (s.phase !== 'betting') return;
      const last = s.betStack.pop();
      if (!last) return;
      const { [last.key]: stake = 0, ...others } = s.bets;
      const left = stake - last.amount;
      s.bets = left > 0 ? { ...others, [last.key]: left } : others;
    },
    clear(s) {
      if (s.phase !== 'betting') return;
      s.bets = {};
      s.betStack = [];
    },
    repeat(s) {
      if (s.phase !== 'betting' || totalOf(s.lastRoundBets) === 0) return;
      if (totalOf(s.lastRoundBets) > s.balance) {
        s.notice = 'Not enough balance to repeat';
        return;
      }
      s.bets = { ...s.lastRoundBets };
      s.betStack = entriesOf(s.lastRoundBets).map(([key, amount]) => ({ key, amount }));
    },
    double(s) {
      if (s.phase !== 'betting') return;
      const doubled: Bets = {};
      for (const [key, stake] of entriesOf(s.bets)) doubled[key] = Math.min(stake * 2, spotMax(key));
      if (totalOf(doubled) > Math.min(s.balance, LIMITS.maxTotal)) {
        s.notice = 'Doubling would go over your balance or the table limit';
        return;
      }
      // Each doubled spot goes on the undo stack as one more chip of its old size.
      s.betStack.push(
        ...entriesOf(s.bets)
          .map(([key, amount]) => ({ key, amount: (doubled[key] ?? amount) - amount }))
          .filter((e) => e.amount > 0),
      );
      s.bets = doubled;
    },
    selectChip(s, a: PayloadAction<ChipValue>) {
      if (CHIP_VALUES.includes(a.payload)) s.selectedChip = a.payload;
    },
    betsRejected(s, a: PayloadAction<{ reason: string; balance: Cents }>) {
      s.notice = a.payload.reason;
      s.balance = a.payload.balance;
    },
    betsClosed(s, a: PayloadAction<{ balance: Cents; stake: Cents }>) {
      s.phase = 'closed';
      s.balance = a.payload.balance;
      if (a.payload.stake === 0) s.bets = {};
      if (a.payload.stake > 0) s.lastRoundBets = { ...s.bets };
      s.notice = null;
    },
    dealing(s) {
      s.phase = 'dealing';
      s.shown = { player: [], banker: [] };
    },
    /** One or more cards of a hand have been turned face up. */
    cardsShown(s, a: PayloadAction<{ side: Side; cards: Card[] }>) {
      s.shown[a.payload.side] = a.payload.cards;
    },
    squeezing(s, a: PayloadAction<Side | null>) {
      s.squeezing = a.payload;
    },
    /** The result is on the table. It joins the roads now; the money follows in `settled`. */
    resultShown(s, a: PayloadAction<{ outcome: Outcome; result: Result }>) {
      s.phase = 'result';
      s.outcome = a.payload.outcome;
      s.squeezing = null;
      if (!s.results.some((r) => r.roundId === a.payload.result.roundId)) s.results.push(a.payload.result);
    },
    settled(s, a: PayloadAction<{ balance: Cents; payout: Cents; stake: Cents; wins: SettledBet[]; result: Result }>) {
      s.phase = 'payout';
      s.balance = a.payload.balance;
      s.lastWin = { amount: a.payload.payout, stake: a.payload.stake, wins: a.payload.wins };
      if (!s.results.some((r) => r.roundId === a.payload.result.roundId)) s.results.push(a.payload.result);
    },
    dismissNotice(s) {
      s.notice = null;
    },
    notify(s, a: PayloadAction<string>) {
      s.notice = a.payload;
    },
    toggleSound(s) {
      s.sound = !s.sound;
      writePref('sound', s.sound);
    },
    setQuality(s, a: PayloadAction<'high' | 'low'>) {
      s.quality = a.payload;
      writePref('quality', s.quality);
    },
  },
});

/** Action creators for the game slice. */
export const actions = game.actions;
/** The slice reducer on its own, for tests. */
export const reducer = game.reducer;
/** The app's single store. */
export const store = configureStore({ reducer: { game: game.reducer } });
export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;
/** Select the game slice. */
export const selectGame = (s: RootState) => s.game;
