/**
 * The table server: the stand-in for a live-casino game server. It owns the clock, the shoe,
 * every wallet and the payouts, and runs unchanged in two places: behind a real WebSocket
 * (server/ws-server.ts) and inside a Web Worker (worker.ts) for the static demo.
 *
 * One round, for everyone at the table:
 *   ROUND_OPEN → (PLACE_BETS …) → BETS_CLOSED → DEAL → SETTLE → next round
 *
 * Players are sessions, not connections. A player who drops and comes back with the same
 * session id finds their wallet, their bets and the round where they left them; a round with
 * money on it is always settled, whether or not its player is still connected.
 */
import { type Card, shuffledShoe } from './cards';
import { type Coup, dealCoup, outcomeOf, settle, totalOf, validateBets } from './coup';
import { DEFAULT_RULES, type JurisdictionRules } from './jurisdiction';
import type { Cents } from './money';
import { PROTOCOL_VERSION, type ClientMessage, type Result, type RoundSnapshot, type ServerMessage, isSessionId } from './protocol';
import { cryptoRng, type Rng } from './rng';
import { BETTING_WINDOW, type Bets, CUT_CARD, START_BALANCE, TIMING, minRoundMs, presentationMs } from './rules';

type Send = (msg: ServerMessage) => void;

interface Player {
  session: string;
  /** Null while the player is disconnected. */
  send: Send | null;
  balance: Cents;
  startedAt: number;
  startBalance: Cents;
  /** The last accepted snapshot of this round. Becomes `locked` when betting closes. */
  pending: Bets;
  /** Bets the wallet has paid for; these are the ones that get settled. */
  locked: Bets;
  /** When the player disconnected, or null while connected. */
  leftAt: number | null;
}

export interface ServerOptions {
  /** Length of the betting window in ms. */
  betMs?: number;
  /** Source of randomness. Defaults to the platform CSPRNG; tests pass a seeded one. */
  rng?: Rng;
  /** Clock, in epoch ms. Injectable so tests control time. */
  now?: () => number;
  /** The market's rule set. Sent to the client in WELCOME. */
  rules?: JurisdictionRules;
  /**
   * Coups dealt before the first player sits down, so the roadmaps of a table that has "been
   * running" are not empty. Nobody has money on them.
   */
  warmUp?: number;
}

/** A disconnected session is kept this long, in ms, then forgotten. */
export const SESSION_TTL_MS = 10 * 60_000;

export class TableServer {
  private readonly sessions = new Map<string, Player>();
  /** Connection id → session id. */
  private readonly connections = new Map<string, string>();
  private readonly rng: Rng;
  private readonly now: () => number;
  private readonly rules: JurisdictionRules;
  private betMs: number;
  private roundId: number;
  private phase: 'idle' | 'betting' | 'closed' | 'dealing' = 'idle';
  private closesAt = 0;
  private deal: RoundSnapshot['deal'] = null;
  private shoe: Card[] = [];
  private shoeId = 0;
  private results: Result[] = [];
  private timers: ReturnType<typeof setTimeout>[] = [];

  constructor(options: ServerOptions = {}) {
    this.rng = options.rng ?? cryptoRng;
    this.now = options.now ?? (() => Date.now());
    this.rules = options.rules ?? DEFAULT_RULES;
    this.betMs = options.betMs ?? TIMING.betting;
    // A table must not be able to run faster than its market allows. Checked once, here, against
    // the shortest window any client could ask for, so it cannot be configured around.
    if (minRoundMs(Math.min(this.betMs, BETTING_WINDOW.min)) < this.rules.minRoundMs) {
      throw new Error(`This table's rounds can be shorter than the ${this.rules.id} minimum of ${this.rules.minRoundMs} ms`);
    }
    this.roundId = 1000 + this.rng.int(9000);
    this.newShoe();
    for (let i = 0; i < (options.warmUp ?? 0); i++) {
      this.roundId += 1;
      this.results.push(this.resultOf(this.roundId, this.dealFromShoe()));
    }
  }

  /** Seat a connection. A known `session` resumes that player; anything else starts a new one. */
  connect(connectionId: string, send: Send, hello: { session?: string; betMs?: number } = {}): void {
    this.forgetExpired();
    // A shorter window can only be asked for while the table is empty, so nobody's round changes under them.
    const { betMs } = hello;
    if (betMs !== undefined && betMs >= BETTING_WINDOW.min && betMs <= BETTING_WINDOW.max && this.phase === 'idle') this.betMs = betMs;

    let player = hello.session ? this.sessions.get(hello.session) : undefined;
    if (!player) {
      player = {
        session: this.newSessionId(),
        send: null,
        balance: START_BALANCE,
        startedAt: this.now(),
        startBalance: START_BALANCE,
        pending: {},
        locked: {},
        leftAt: null,
      };
      this.sessions.set(player.session, player);
    }
    player.send = send;
    player.leftAt = null;
    this.connections.set(connectionId, player.session);

    send({
      type: 'WELCOME',
      version: PROTOCOL_VERSION,
      session: player.session,
      balance: player.balance,
      sessionStartedAt: player.startedAt,
      sessionStartBalance: player.startBalance,
      rules: this.rules,
      shoe: this.shoeId,
      results: this.results,
      serverTime: this.now(),
      round: this.snapshotFor(player),
    });
    if (this.phase === 'idle') this.openRound();
  }

  /** The connection is gone. The session, its wallet and any bets in the round stay. */
  disconnect(connectionId: string): void {
    const player = this.playerOf(connectionId);
    this.connections.delete(connectionId);
    if (!player) return;
    player.send = null;
    player.leftAt = this.now();
  }

  /** Process one message from a seated connection. Unknown connections are ignored. */
  handle(connectionId: string, msg: ClientMessage): void {
    const player = this.playerOf(connectionId);
    if (!player || msg.type !== 'PLACE_BETS') return; // HELLO is handled by connect()

    const reject = (reason: string) => player.send?.({ type: 'BETS_REJECTED', roundId: msg.roundId, reason, balance: player.balance });
    if (msg.roundId !== this.roundId || this.phase !== 'betting' || this.now() > this.closesAt) {
      reject('Bets are closed for this round');
      return;
    }
    const error = validateBets(msg.bets);
    if (error) {
      reject(error);
      return;
    }
    const total = totalOf(msg.bets);
    if (total > player.balance) {
      reject('Not enough balance');
      return;
    }
    // The snapshot replaces the previous one. Nothing is debited until betting closes.
    player.pending = { ...msg.bets };
    player.send?.({ type: 'BETS_ACCEPTED', roundId: this.roundId, total, balance: player.balance });
  }

  /** Cancel every pending step. For shutting a server down; a running round is abandoned. */
  stop(): void {
    this.timers.forEach(clearTimeout);
    this.timers = [];
    this.phase = 'idle';
  }

  private playerOf(connectionId: string): Player | undefined {
    const session = this.connections.get(connectionId);
    return session === undefined ? undefined : this.sessions.get(session);
  }

  /** 128 random bits as hex. Unguessable when the RNG is the platform CSPRNG. */
  private newSessionId(): string {
    let id = '';
    for (let i = 0; i < 4; i++)
      id += this.rng
        .int(2 ** 32)
        .toString(16)
        .padStart(8, '0');
    if (!isSessionId(id)) throw new Error('Generated an invalid session id');
    return id;
  }

  private forgetExpired(): void {
    const cutoff = this.now() - SESSION_TTL_MS;
    for (const [session, player] of this.sessions) {
      // A session with money in the current round is never dropped before that round is settled.
      if (player.leftAt !== null && player.leftAt < cutoff && totalOf(player.locked) === 0) this.sessions.delete(session);
    }
  }

  private snapshotFor(player: Player): RoundSnapshot | null {
    if (this.phase === 'idle') return null;
    const betting = this.phase === 'betting';
    return {
      roundId: this.roundId,
      phase: this.phase,
      closesAt: this.closesAt,
      bets: betting ? player.pending : player.locked,
      stake: betting ? 0 : totalOf(player.locked),
      deal: this.phase === 'dealing' ? this.deal : null,
    };
  }

  private later(ms: number, step: () => void): void {
    this.timers.push(setTimeout(step, ms));
  }

  private broadcast(msg: ServerMessage): void {
    for (const player of this.sessions.values()) player.send?.(msg);
  }

  private anyoneConnected(): boolean {
    for (const player of this.sessions.values()) if (player.send) return true;
    return false;
  }

  private newShoe(): void {
    this.shoe = shuffledShoe(this.rng);
    this.shoeId += 1;
    this.results = [];
  }

  private dealFromShoe(): Coup {
    return dealCoup(() => {
      const card = this.shoe.pop();
      if (card === undefined) throw new Error('The shoe ran out mid-coup: the cut card is set too low');
      return card;
    });
  }

  private resultOf(roundId: number, coup: Coup): Result {
    const { winner, playerPair, bankerPair, natural } = outcomeOf(coup);
    return { roundId, winner, playerPair, bankerPair, natural };
  }

  private openRound(): void {
    this.timers = [];
    if (this.shoe.length < CUT_CARD) this.newShoe();
    this.roundId += 1;
    this.phase = 'betting';
    this.closesAt = this.now() + this.betMs;
    this.deal = null;
    for (const player of this.sessions.values()) {
      player.pending = {};
      player.locked = {};
    }
    this.broadcast({ type: 'ROUND_OPEN', roundId: this.roundId, shoe: this.shoeId, closesAt: this.closesAt, serverTime: this.now() });
    this.later(this.betMs, () => this.closeBets());
  }

  private closeBets(): void {
    this.phase = 'closed';
    const roundId = this.roundId;
    for (const player of this.sessions.values()) {
      player.locked = player.pending;
      player.pending = {};
      const stake = totalOf(player.locked);
      player.balance -= stake;
      player.send?.({ type: 'BETS_CLOSED', roundId, stake, balance: player.balance });
    }

    // The cards are drawn here: after the last bet is locked, before anything is shown.
    const coup = this.dealFromShoe();
    const presentMs = presentationMs(coup.player.length + coup.banker.length);
    this.later(TIMING.closedPause, () => {
      this.phase = 'dealing';
      this.deal = { coup, at: this.now(), presentMs };
      this.broadcast({ type: 'DEAL', roundId, coup, at: this.deal.at, presentMs });
    });
    this.later(TIMING.closedPause + presentMs, () => this.settleRound(coup));
  }

  private settleRound(coup: Coup): void {
    const roundId = this.roundId;
    const outcome = outcomeOf(coup);
    const result = this.resultOf(roundId, coup);
    this.results.push(result);
    const at = this.now();

    for (const player of this.sessions.values()) {
      const stake = totalOf(player.locked);
      const { payout, wins } = settle(player.locked, outcome);
      player.balance += payout;
      player.locked = {};
      player.send?.({ type: 'SETTLE', roundId, at, result, payout, stake, balance: player.balance, wins });
    }
    this.phase = 'idle';
    this.deal = null;
    // The table only keeps dealing while someone is watching it.
    this.later(TIMING.payoutHold, () => {
      if (this.phase === 'idle' && this.anyoneConnected()) this.openRound();
    });
  }
}
