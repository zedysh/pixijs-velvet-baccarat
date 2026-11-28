/**
 * The messages between the game client and the table server, as JSON over a WebSocket (or over
 * `postMessage` when the same server runs in a Web Worker). docs/protocol.md has the sequence.
 *
 * The server owns the clock, the shoe, the wallet and the payout. The client sends its bets and
 * shows what it is told. Money is whole cents. Times are epoch milliseconds on the server's
 * clock; `at` is when the thing happened at the table, which is what a client lines its
 * picture up with (see net/streamClock.ts).
 */
import type { Coup, SettledBet, Winner } from './coup';
import { isValidCoup } from './coup';
import type { JurisdictionRules } from './jurisdiction';
import type { Cents } from './money';
import type { Bets } from './rules';

export type { Coup, SettledBet, Winner };

/** Bumped when a message changes shape in a way an older client cannot read. */
export const PROTOCOL_VERSION = 1;

/** One finished coup, as the roadmaps need it. */
export interface Result {
  roundId: number;
  winner: Winner;
  playerPair: boolean;
  bankerPair: boolean;
  natural: boolean;
}

/** Where a round is, for a player who joins or comes back in the middle of one. */
export interface RoundSnapshot {
  roundId: number;
  phase: 'betting' | 'closed' | 'dealing';
  closesAt: number;
  /** This player's bets: the last accepted snapshot while betting, the locked bets after. */
  bets: Bets;
  /** Taken from the wallet for this round. Zero while betting is still open. */
  stake: Cents;
  /** The cards, once they are being dealt. */
  deal: { coup: Coup; at: number; presentMs: number } | null;
}

export type ServerMessage =
  /** First message after HELLO. `session` identifies the player from now on; send it back to resume. */
  | {
      type: 'WELCOME';
      version: number;
      session: string;
      balance: Cents;
      /** When this session began and what the wallet held then: time played and net position are measured from here. */
      sessionStartedAt: number;
      sessionStartBalance: Cents;
      rules: JurisdictionRules;
      shoe: number;
      /** Every result of the current shoe, oldest first. */
      results: Result[];
      serverTime: number;
      /** The round in progress, or null between rounds. */
      round: RoundSnapshot | null;
    }
  /** Betting is open until `closesAt`. A new `shoe` number means the cards were shuffled and the roads start again. */
  | { type: 'ROUND_OPEN'; roundId: number; shoe: number; closesAt: number; serverTime: number }
  | { type: 'BETS_ACCEPTED'; roundId: number; total: Cents; balance: Cents }
  /** The snapshot was refused; the last accepted one still stands. `reason` is safe to show. */
  | { type: 'BETS_REJECTED'; roundId: number; reason: string; balance: Cents }
  /** Betting is over. `stake` has been taken from the wallet; `balance` is what is left. */
  | { type: 'BETS_CLOSED'; roundId: number; stake: Cents; balance: Cents }
  /** The whole coup. Dealing starts at `at` and the result is up `presentMs` later. */
  | { type: 'DEAL'; roundId: number; coup: Coup; at: number; presentMs: number }
  /** Payouts are in the wallet. `payout` includes returned stakes. */
  | { type: 'SETTLE'; roundId: number; at: number; result: Result; payout: Cents; stake: Cents; balance: Cents; wins: SettledBet[] };

export type ClientMessage =
  /**
   * Join the table. `session` resumes an earlier session (same wallet, same bets in the round).
   * `betMs` and `rules` are requests only the in-browser demo server honours.
   */
  | { type: 'HELLO'; session?: string; betMs?: number; rules?: string }
  /** The player's whole table for this round. Replaces any earlier snapshot, so it is safe to resend. */
  | { type: 'PLACE_BETS'; roundId: number; bets: Bets };

const SERVER_TYPES: ReadonlySet<string> = new Set<ServerMessage['type']>([
  'WELCOME',
  'ROUND_OPEN',
  'BETS_ACCEPTED',
  'BETS_REJECTED',
  'BETS_CLOSED',
  'DEAL',
  'SETTLE',
]);

/** Session ids are opaque tokens: letters, digits, dash and underscore, 16 to 64 long. */
const SESSION_ID = /^[\w-]{16,64}$/;
export const isSessionId = (value: unknown): value is string => typeof value === 'string' && SESSION_ID.test(value);

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

const parseJson = (raw: string): unknown => {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
};

/**
 * Read a message from a client. Anything that is not well-formed JSON of a known shape is
 * dropped (null) rather than trusted, and only known fields are copied. The amounts inside
 * `bets` are checked later, by `validateBets`, which also knows the limits.
 */
export function parseClientMessage(raw: string): ClientMessage | null {
  const msg = parseJson(raw);
  if (!isRecord(msg)) return null;
  if (msg.type === 'HELLO') {
    const hello: ClientMessage = { type: 'HELLO' };
    if (isSessionId(msg.session)) hello.session = msg.session;
    if (typeof msg.betMs === 'number' && Number.isFinite(msg.betMs)) hello.betMs = msg.betMs;
    if (typeof msg.rules === 'string') hello.rules = msg.rules;
    return hello;
  }
  if (msg.type === 'PLACE_BETS' && Number.isInteger(msg.roundId) && isRecord(msg.bets)) {
    return { type: 'PLACE_BETS', roundId: msg.roundId as number, bets: msg.bets };
  }
  return null;
}

/**
 * Read a message from the server. The client trusts the server's numbers, so this guards
 * against garbage, against a newer server sending a message this build does not know, and
 * against a coup that the rules of the game could not have produced.
 */
export function parseServerMessage(raw: string): ServerMessage | null {
  const msg = parseJson(raw);
  if (!isRecord(msg) || typeof msg.type !== 'string' || !SERVER_TYPES.has(msg.type)) return null;
  if (msg.type === 'DEAL' && !(isRecord(msg.coup) && isValidCoup(msg.coup as unknown as Coup))) return null;
  return msg as ServerMessage;
}
