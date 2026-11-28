/**
 * The conductor. It owns the connection to the table server and turns each message into a
 * sequence of scene moves, sounds and store updates. The scene draws, the store holds what the
 * chrome shows, the server decides; this file is the only place that knows the order things
 * happen in.
 *
 * Nothing here picks an outcome. `present()` replays a DEAL exactly as it arrived. Even the
 * timing is not its own: every step has a fixed place on the table's clock (engine/rules.ts
 * TIMING), so every player at the table sees the same card at the same moment, and a player
 * who peels slowly cannot hold the round up.
 *
 * Two clocks are in play (net/streamClock.ts). Betting follows the server's clock. The cards
 * follow the picture, which is `?latency=` milliseconds behind it.
 */
import type { Card } from '../engine/cards';
import { type Coup, type Outcome, handTotal, outcomeOf, totalOf } from '../engine/coup';
import { formatCents } from '../engine/money';
import type { ClientMessage, Result, ServerMessage } from '../engine/protocol';
import { BET_LABELS, type BetKey, type Bets, type ChipValue, TIMING, oddsLabel } from '../engine/rules';
import { StreamClock } from '../net/streamClock';
import { type Transport, createTransport } from '../net/transport';
import type { Side } from '../roads/roads';
import type { SlotName } from '../scene/feedLayout';
import type { TableScene } from '../scene/TableScene';
import { actions, store } from '../state/store';
import { sfx } from './audio';
import { squeezeChoice } from './squeeze';
import { celebrates, isBigWin } from './winTier';

type Deal = { roundId: number; coup: Coup; at: number; presentMs: number };
type Settle = Extract<ServerMessage, { type: 'SETTLE' }>;
type RoundOpen = Extract<ServerMessage, { type: 'ROUND_OPEN' }>;
type BetsClosed = Extract<ServerMessage, { type: 'BETS_CLOSED' }>;
type Welcome = Extract<ServerMessage, { type: 'WELCOME' }>;

const PARAMS = new URLSearchParams(typeof location === 'undefined' ? '' : location.search);
/** `?debug` in the URL: shows the frame rate and exposes the scene, store and controller on `window`. */
export const DEBUG = PARAMS.has('debug');
/** `?rules=ukgc`: asks the local demo server for a rule set. A real server decides this itself. */
const REQUESTED_RULES = PARAMS.get('rules');
/** `?bet=10`: seconds of betting time, for the local demo server. */
const REQUESTED_BET_SECONDS = Number(PARAMS.get('bet'));
/** The longest stream delay the demo accepts. Betting time is at least five seconds, so the picture is always inside the round it shows. */
export const MAX_LATENCY_MS = 4000;
/** `?latency=2500`: how far the player's picture is behind the table, in ms. */
export const LATENCY_MS = Math.min(MAX_LATENCY_MS, Math.max(0, Number(PARAMS.get('latency')) || 0));

/** A result stays up at least this long before the next round may clear it, however late the picture is running. */
const MIN_RESULT_VIEW_MS = 1200;
/** The squeeze ends this long before its window does, so the total is up before the next step starts. */
const SQUEEZE_MARGIN_MS = 150;
/** A dealt card lies face down this long before the dealer turns it. */
const THIRD_CARD_PAUSE_MS = 350;

const SESSION_KEY = 'velvet-baccarat:session';
const savedSession = (): string | null => {
  try {
    return sessionStorage.getItem(SESSION_KEY);
  } catch {
    return null;
  }
};
const saveSession = (id: string | null) => {
  try {
    if (id === null) sessionStorage.removeItem(SESSION_KEY);
    else sessionStorage.setItem(SESSION_KEY, id);
  } catch {
    /* private mode: the session lasts as long as the page */
  }
};

const SLOTS: Record<Side, readonly [SlotName, SlotName, SlotName]> = { player: ['p1', 'p2', 'p3'], banker: ['b1', 'b2', 'b3'] };
const other = (side: Side): Side => (side === 'player' ? 'banker' : 'player');
const resultOf = (roundId: number, outcome: Outcome): Result => ({
  roundId,
  winner: outcome.winner,
  playerPair: outcome.playerPair,
  bankerPair: outcome.bankerPair,
  natural: outcome.natural,
});

class GameController {
  private scene: TableScene | null = null;
  private transport: Transport | null = null;
  private clock = new StreamClock(() => Date.now(), LATENCY_MS);
  /** The session id the server gave us, kept for the life of the tab so a dropped connection picks up the same wallet. */
  private session: string | null = savedSession();
  /**
   * Table events are presented one after another, in the order they arrived. A message that
   * turns up while the picture is still showing the one before it waits its turn here.
   */
  private chain: Promise<void> = Promise.resolve();
  /** Bumped whenever everything in flight should be abandoned: a new WELCOME, or stop(). */
  private epoch = 0;
  /** The bets the server last accepted for this round, and the snapshots it has not answered yet. */
  private accepted: Bets = {};
  private pending: Bets[] = [];
  private tickTimers: ReturnType<typeof setTimeout>[] = [];

  /** Connect a built scene. */
  attach(scene: TableScene) {
    this.scene = scene;
  }

  /** Open the transport and say hello. `?rules=` and `?bet=` are passed on for the local demo server. */
  start() {
    this.transport = createTransport(
      {
        onMessage: (msg) => this.onMessage(msg),
        onStatus: (status) => store.dispatch(actions.connection({ status, transport: this.transport?.kind ?? null })),
      },
      () => this.hello(),
    );
    store.dispatch(actions.connection({ status: store.getState().game.connection, transport: this.transport.kind }));
  }

  /** Close the connection and abandon whatever is being presented. */
  stop() {
    this.epoch++;
    this.clearTicks();
    this.transport?.close();
    this.transport = null;
    this.scene = null;
  }

  /** Throw the session away and join the table as a new player, with a fresh demo wallet. */
  newSession() {
    const scene = this.scene;
    this.stop();
    this.session = null;
    saveSession(null);
    this.scene = scene;
    this.start();
  }

  private hello(): ClientMessage {
    const hello: ClientMessage = { type: 'HELLO' };
    if (this.session) hello.session = this.session;
    if (REQUESTED_BET_SECONDS > 0) hello.betMs = REQUESTED_BET_SECONDS * 1000;
    if (REQUESTED_RULES) hello.rules = REQUESTED_RULES;
    return hello;
  }

  // ---------- what the player does ----------

  /** Put the selected chip on a spot. */
  placeChip(key: BetKey) {
    sfx.unlock();
    this.edit(actions.placeChip({ key }), 'chip');
  }
  undo() {
    this.edit(actions.undo(), 'undo');
  }
  clear() {
    this.edit(actions.clear(), 'undo');
  }
  /** Put last round's bets back on the table. */
  repeat() {
    sfx.unlock();
    this.edit(actions.repeat(), 'chip');
  }
  double() {
    this.edit(actions.double(), 'chip');
  }
  selectChip(value: ChipValue) {
    sfx.unlock();
    store.dispatch(actions.selectChip(value));
  }

  /** Apply a change to the table and, if it changed anything, send the server the new snapshot. */
  private edit(action: Parameters<typeof store.dispatch>[0], cue: 'chip' | 'undo') {
    const before = store.getState().game.bets;
    store.dispatch(action);
    const game = store.getState().game;
    if (game.bets === before) {
      if (game.phase === 'betting' && game.notice) sfx.play('deny');
      return;
    }
    sfx.play(cue);
    this.pending.push(game.bets);
    this.transport?.send({ type: 'PLACE_BETS', roundId: game.roundId, bets: game.bets });
  }

  // ---------- what the server says ----------

  private onMessage(msg: ServerMessage) {
    switch (msg.type) {
      case 'WELCOME':
        this.onWelcome(msg);
        break;
      case 'BETS_ACCEPTED':
        this.accepted = this.pending.shift() ?? this.accepted;
        break;
      case 'BETS_REJECTED':
        // The server kept the last snapshot it accepted, so the table goes back to that.
        this.pending.shift();
        if (msg.roundId === store.getState().game.roundId && this.pending.length === 0) store.dispatch(actions.betsRestored(this.accepted));
        store.dispatch(actions.betsRejected({ reason: msg.reason, balance: msg.balance }));
        sfx.play('deny');
        break;
      case 'ROUND_OPEN':
        this.clock.sync(msg.serverTime);
        this.enqueue((mine) => this.openRound(msg, mine));
        break;
      case 'BETS_CLOSED':
        this.enqueue(() => {
          this.closeBets(msg);
          return Promise.resolve();
        });
        break;
      case 'DEAL':
        this.enqueue((mine) => this.present(msg, mine));
        break;
      case 'SETTLE':
        this.enqueue((mine) => this.settle(msg, mine));
        break;
    }
  }

  private enqueue(step: (mine: number) => Promise<void>) {
    const mine = this.epoch;
    this.chain = this.chain
      .then(() => (mine === this.epoch ? step(mine) : undefined))
      .catch((error: unknown) => console.error('A table event could not be shown', error));
  }

  /** Wait until a moment on the local clock. False if the presentation was abandoned meanwhile. */
  private async until(localTime: number, mine: number): Promise<boolean> {
    const ms = localTime - Date.now();
    if (ms > 0) await new Promise<void>((resolve) => setTimeout(resolve, ms));
    return mine === this.epoch;
  }

  /** The first message of a connection: who we are, what we have, and where the table is. */
  private onWelcome(msg: Welcome) {
    this.epoch++; // anything still being presented belongs to the connection that dropped
    this.chain = Promise.resolve();
    this.clearTicks();
    this.pending = [];
    this.clock.sync(msg.serverTime);
    this.session = msg.session;
    saveSession(msg.session);
    store.dispatch(
      actions.welcome({
        balance: msg.balance,
        sessionStartedAt: this.clock.toLocal(msg.sessionStartedAt),
        sessionStartBalance: msg.sessionStartBalance,
        rules: msg.rules,
        shoe: msg.shoe,
        results: msg.results,
      }),
    );
    this.scene?.setTable([], []);

    // Join the round in progress, with the bets the server is holding for this session.
    const round = msg.round;
    this.accepted = round?.bets ?? {};
    if (!round) return;
    store.dispatch(
      actions.roundOpened({
        roundId: round.roundId,
        shoe: msg.shoe,
        closesAt: this.clock.toLocal(round.closesAt),
        bettingMs: Math.max(1, round.closesAt - msg.serverTime),
      }),
    );
    store.dispatch(actions.betsRestored(round.bets));
    if (round.phase === 'betting') {
      this.scheduleTicks(this.clock.toLocal(round.closesAt));
      return;
    }
    store.dispatch(actions.betsClosed({ balance: msg.balance, stake: round.stake }));
    const deal = round.deal;
    if (deal) this.enqueue((mine) => this.present({ roundId: round.roundId, ...deal }, mine));
  }

  private async openRound(msg: RoundOpen, _mine: number) {
    const before = store.getState().game;
    const closesAt = this.clock.toLocal(msg.closesAt);
    this.accepted = {};
    this.pending = [];
    store.dispatch(
      actions.roundOpened({ roundId: msg.roundId, shoe: msg.shoe, closesAt, bettingMs: Math.max(1, msg.closesAt - msg.serverTime) }),
    );
    if (before.shoe !== 0 && msg.shoe !== before.shoe)
      store.dispatch(actions.notify('New shoe. The cards have been shuffled and the roads start again.'));
    sfx.play('open');
    this.scheduleTicks(closesAt);
    await this.scene?.clearTable();
  }

  /** A tick for each of the last three seconds of betting. */
  private scheduleTicks(closesAt: number) {
    this.clearTicks();
    for (const before of [3000, 2000, 1000]) {
      const ms = closesAt - before - Date.now();
      if (ms > 0) this.tickTimers.push(setTimeout(() => sfx.play('tick'), ms));
    }
  }
  private clearTicks() {
    this.tickTimers.forEach(clearTimeout);
    this.tickTimers = [];
  }

  private closeBets(msg: BetsClosed) {
    const game = store.getState().game;
    if (msg.roundId !== game.roundId) return;
    // A chip that reached the server after the bell is not in the round: show what was locked.
    if (totalOf(game.bets) !== msg.stake) store.dispatch(actions.betsRestored(this.accepted));
    this.pending = [];
    store.dispatch(actions.betsClosed({ balance: msg.balance, stake: msg.stake }));
    sfx.play('closed');
  }

  /**
   * Play a coup on the table. Every step starts at a fixed offset from the moment the first
   * card left the shoe, as the player's picture shows it. A step whose time has already gone
   * (the tab was in the background, or the player joined late) is done at once, with no
   * animation, so the presentation catches the table up instead of running behind it.
   */
  private async present(deal: Deal, mine: number) {
    const scene = this.scene;
    if (!scene) return;
    const { player, banker } = deal.coup;
    const hands: Record<Side, readonly Card[]> = { player, banker };
    const outcome = outcomeOf(deal.coup);
    const t0 = this.clock.showAt(deal.at);
    const resultAt = t0 + deal.presentMs - TIMING.resultHold;
    const gone = (localTime: number) => Date.now() >= localTime;

    store.dispatch(actions.dealing());
    const show = (side: Side, count: number) => {
      const cards = hands[side].slice(0, count);
      store.dispatch(actions.cardsShown({ side, cards }));
      scene.showTotal(side, handTotal(cards));
    };
    const announce = () => {
      store.dispatch(actions.resultShown({ outcome, result: resultOf(deal.roundId, outcome) }));
      scene.showResult(outcome.winner, outcome.playerTotal, outcome.bankerTotal);
      sfx.play('result');
    };

    // Joined with the result already on the table: show it as it stands.
    if (gone(resultAt)) {
      scene.setTable(player, banker);
      show('player', player.length);
      show('banker', banker.length);
      announce();
      return;
    }

    const choice = squeezeChoice(store.getState().game.bets);
    const watched = other(choice.side);

    // Four cards, one every half second: Player, Banker, Player, Banker.
    const opening: [SlotName, Card][] = [
      ['p1', player[0]],
      ['b1', banker[0]],
      ['p2', player[1]],
      ['b2', banker[1]],
    ];
    for (let i = 0; i < opening.length; i++) {
      if (!(await this.until(t0 + i * TIMING.dealCard, mine))) return;
      void scene.dealCard(opening[i][0], opening[i][1], gone(t0 + (i + 1) * TIMING.dealCard));
    }

    // The dealer turns the hand that is not being squeezed.
    let cursor = t0 + 4 * TIMING.dealCard;
    if (!(await this.until(cursor, mine))) return;
    const hurry = gone(cursor + TIMING.reveal);
    await scene.flipCard(SLOTS[watched][0], hurry);
    await scene.flipCard(SLOTS[watched][1], hurry);
    show(watched, 2);

    // The squeeze: two cards, one window.
    cursor += TIMING.reveal;
    if (!(await this.until(cursor, mine))) return;
    store.dispatch(actions.squeezing(choice.side));
    const squeezed = hands[choice.side];
    await scene.squeeze(
      choice.side,
      [
        { slot: SLOTS[choice.side][0], card: squeezed[0] },
        { slot: SLOTS[choice.side][1], card: squeezed[1] },
      ],
      choice.interactive,
      cursor + TIMING.squeezeInitial - Date.now() - SQUEEZE_MARGIN_MS,
    );
    if (mine !== this.epoch) return;
    store.dispatch(actions.squeezing(null));
    show(choice.side, 2);
    cursor += TIMING.squeezeInitial;

    // Third cards: Player first, then Banker. Each has its own window.
    for (const side of ['player', 'banker'] as const) {
      const third = hands[side].at(2);
      if (third === undefined) continue;
      if (!(await this.until(cursor, mine))) return;
      const slot = SLOTS[side][2];
      const windowEnd = cursor + TIMING.thirdCard;
      await scene.dealCard(slot, third, gone(cursor + TIMING.dealCard));
      if (side === choice.side) {
        store.dispatch(actions.squeezing(side));
        await scene.squeeze(side, [{ slot, card: third }], choice.interactive, windowEnd - Date.now() - SQUEEZE_MARGIN_MS);
        if (mine !== this.epoch) return;
        store.dispatch(actions.squeezing(null));
      } else {
        if (!(await this.until(Math.min(Date.now() + THIRD_CARD_PAUSE_MS, windowEnd), mine))) return;
        await scene.flipCard(slot, gone(windowEnd));
      }
      if (mine !== this.epoch) return;
      show(side, 3);
      cursor = windowEnd;
    }

    if (!(await this.until(resultAt, mine))) return;
    announce();
  }

  /** The money. Shown when the player's picture reaches the moment the dealer paid. */
  private async settle(msg: Settle, mine: number) {
    if (!(await this.until(this.clock.showAt(msg.at), mine))) return;
    store.dispatch(actions.settled({ balance: msg.balance, payout: msg.payout, stake: msg.stake, wins: msg.wins, result: msg.result }));
    if (msg.stake > 0) {
      if (celebrates(msg.payout, msg.stake)) {
        const big = isBigWin(msg.payout, msg.stake);
        sfx.play(big ? 'bigwin' : 'win');
        const paid = msg.wins.filter((win) => !win.push && win.payout > 0);
        const detail =
          paid.length === 1
            ? `${BET_LABELS[paid[0].key]} pays ${oddsLabel(paid[0].key)}`
            : `${paid.length} winning bets, ${formatCents(msg.stake)} staked`;
        void this.scene?.celebrate(msg.payout, big ? 'Big win' : 'You win', detail, big);
      } else {
        // A return at or below the stake is never dressed up as a win (see winTier.ts).
        sfx.play(msg.payout === msg.stake ? 'push' : 'lose');
      }
    }
    await this.until(Date.now() + MIN_RESULT_VIEW_MS, mine);
  }
}

/** The app's single controller. */
export const controller = new GameController();
