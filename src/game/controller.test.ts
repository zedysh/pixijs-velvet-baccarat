/**
 * The controller on a fake clock, with the transport, the sound and the Pixi scene replaced by
 * stand-ins. What is under test is ordering and timing: that every step of a coup is shown at
 * its fixed place on the table's clock, that the picture's delay moves the cards but not the
 * betting, and that the server's word always wins over what the client thought it had.
 *
 * Each test loads a fresh copy of the controller and the store, so nothing leaks between them.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Coup } from '../engine/coup';
import { outcomeOf, settle } from '../engine/coup';
import { DEFAULT_RULES } from '../engine/jurisdiction';
import { type ClientMessage, PROTOCOL_VERSION, type ServerMessage } from '../engine/protocol';
import { seededRng } from '../engine/rng';
import { type Bets, TIMING, presentationMs } from '../engine/rules';
import { TableServer } from '../engine/server';
import type { TableScene } from '../scene/TableScene';

interface Handlers {
  onMessage: (msg: ServerMessage) => void;
  onStatus: (status: 'connecting' | 'online' | 'offline') => void;
}

const link = vi.hoisted(() => ({
  handlers: null as Handlers | null,
  hello: null as (() => ClientMessage) | null,
  sent: [] as ClientMessage[],
  /** Set by a test that wants a real server on the other end. */
  onSend: null as ((msg: ClientMessage) => void) | null,
}));

vi.mock('../net/transport', () => ({
  createTransport: (handlers: Handlers, hello: () => ClientMessage) => {
    link.handlers = handlers;
    link.hello = hello;
    const send = (msg: ClientMessage) => {
      link.sent.push(msg);
      link.onSend?.(msg);
    };
    send(hello());
    return { kind: 'worker', send, close: () => undefined };
  },
}));

// Sound has no part in these tests: every call is accepted and does nothing.
vi.mock('./audio', () => ({ sfx: new Proxy({}, { get: () => () => undefined, set: () => true }) }));

const START = 1_800_000_000_000;
const BET_MS = 6000;
/** Player 2 + 3, then a 10: five. Banker 3 + 4: seven, stands. Banker wins 7 to 5 in five cards. */
const BANKER_WINS: Coup = { player: [1, 2, 9], banker: [2, 3] };
/** Six all, both hands stand: a tie in four cards. */
const TIE: Coup = { player: [2, 2], banker: [12, 5] };

/** A scene whose every move finishes at once, and which records what it was asked to do and when. */
function fakeScene() {
  const calls: { name: string; at: number; args: unknown[] }[] = [];
  const scene = new Proxy(
    {},
    {
      get:
        (_target, name: string) =>
        (...args: unknown[]) => {
          calls.push({ name, at: Date.now() - START, args });
          return Promise.resolve();
        },
    },
  ) as unknown as TableScene;
  const when = (name: string) => calls.filter((call) => call.name === name).map((call) => call.at);
  return { scene, calls, when };
}

/** Load a fresh controller and store, as the page would with this query string, and sit down at a scripted table. */
async function sit(search = '') {
  vi.resetModules();
  vi.stubGlobal('location', { search });
  link.sent.length = 0;
  link.onSend = null;
  const { controller } = await import('./controller');
  const { store } = await import('../state/store');
  const { scene, calls, when } = fakeScene();
  controller.attach(scene);
  controller.start();
  const server = link.handlers;
  if (!server) throw new Error('the controller did not open a transport');
  const game = () => store.getState().game;
  const say = (msg: ServerMessage) => server.onMessage(msg);

  let balance = 100_000;
  /** The script: the messages a table server would send, at the times it would send them. */
  const table = {
    welcome(round: Extract<ServerMessage, { type: 'WELCOME' }>['round'] = null, session = 'session-0123456789abcdef') {
      say({
        type: 'WELCOME',
        version: PROTOCOL_VERSION,
        session,
        balance,
        sessionStartedAt: Date.now(),
        sessionStartBalance: 100_000,
        rules: DEFAULT_RULES,
        shoe: 1,
        results: [],
        serverTime: Date.now(),
        round,
      });
    },
    open(roundId = 1) {
      say({ type: 'ROUND_OPEN', roundId, shoe: 1, closesAt: Date.now() + BET_MS, serverTime: Date.now() });
    },
    /** Close betting with `bets` locked, deal `coup`, and settle it, each at the server's own time. Leaves the clock at SETTLE. */
    async play(coup: Coup, bets: Bets = {}, roundId = 1) {
      const stake = Object.values(bets).reduce((sum, amount) => sum + amount, 0);
      balance -= stake;
      say({ type: 'BETS_CLOSED', roundId, stake, balance });
      await vi.advanceTimersByTimeAsync(TIMING.closedPause);
      const presentMs = presentationMs(coup.player.length + coup.banker.length);
      const dealtAt = Date.now();
      say({ type: 'DEAL', roundId, coup, at: dealtAt, presentMs });
      await vi.advanceTimersByTimeAsync(presentMs);
      const outcome = outcomeOf(coup);
      const { payout, wins } = settle(bets, outcome);
      balance += payout;
      const result = {
        roundId,
        winner: outcome.winner,
        playerPair: outcome.playerPair,
        bankerPair: outcome.bankerPair,
        natural: outcome.natural,
      };
      say({ type: 'SETTLE', roundId, at: Date.now(), result, payout, stake, balance, wins });
      return { dealtAt: dealtAt - START, presentMs, payout, stake };
    },
  };
  return { controller, store, game, calls, when, table, say };
}

describe('GameController', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(START);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => {
    expect(console.error).not.toHaveBeenCalled();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  describe('joining', () => {
    it('says hello, then takes its wallet and rules from WELCOME', async () => {
      const { game, table } = await sit();
      expect(link.sent).toEqual([{ type: 'HELLO' }]);
      table.welcome();
      expect(game()).toMatchObject({ balance: 100_000, shoe: 1, phase: 'connecting' });
    });

    it('passes the demo options in the address on to the server', async () => {
      await sit('?rules=ukgc&bet=10');
      expect(link.sent[0]).toEqual({ type: 'HELLO', rules: 'ukgc', betMs: 10_000 });
    });

    it('sends its session id when the connection comes back', async () => {
      const { table } = await sit();
      table.welcome(null, 'session-aaaaaaaaaaaaaaaa');
      expect(link.hello?.()).toEqual({ type: 'HELLO', session: 'session-aaaaaaaaaaaaaaaa' });
    });

    it('picks up a round that is open, with the bets the server is holding', async () => {
      const { game, table } = await sit();
      table.welcome({ roundId: 7, phase: 'betting', closesAt: Date.now() + 4000, bets: { banker: 2500 }, stake: 0, deal: null });
      expect(game()).toMatchObject({ phase: 'betting', roundId: 7, bets: { banker: 2500 }, closesAt: START + 4000 });
    });

    it('picks up a round whose cards are already out, and shows the result when it is due', async () => {
      const { game, table, when, calls } = await sit();
      const presentMs = presentationMs(5);
      // The cards were dealt ten seconds ago: the squeeze is over, the last third card is still to come.
      table.welcome({
        roundId: 7,
        phase: 'dealing',
        closesAt: Date.now() - 11_000,
        bets: { banker: 2500 },
        stake: 2500,
        deal: { coup: BANKER_WINS, at: Date.now() - 10_000, presentMs },
      });
      await vi.advanceTimersByTimeAsync(0);
      expect(game().phase).toBe('dealing');
      await vi.advanceTimersByTimeAsync(presentMs - TIMING.resultHold - 10_000 - 1);
      expect(game().phase).toBe('dealing');
      await vi.advanceTimersByTimeAsync(1);
      expect(game()).toMatchObject({ phase: 'result', outcome: { winner: 'banker', bankerTotal: 7, playerTotal: 5 } });
      // Everything it missed was put on the table without animation.
      const deals = calls.filter((call) => call.name === 'dealCard');
      expect(deals).toHaveLength(5);
      expect(deals.slice(0, 4).every((call) => call.args[2] === true)).toBe(true);
      expect(when('showResult')).toHaveLength(1);
    });

    it('shows a result that is already up as it stands', async () => {
      const { game, table, calls } = await sit();
      const presentMs = presentationMs(4);
      table.welcome({
        roundId: 7,
        phase: 'dealing',
        closesAt: 0,
        bets: {},
        stake: 0,
        deal: { coup: TIE, at: Date.now() - presentMs + 200, presentMs },
      });
      await vi.advanceTimersByTimeAsync(0);
      expect(game()).toMatchObject({ phase: 'result', outcome: { winner: 'tie' }, shown: { player: [2, 2], banker: [12, 5] } });
      expect(calls.map((call) => call.name)).toContain('setTable');
      expect(calls.map((call) => call.name)).not.toContain('dealCard');
    });
  });

  describe('betting', () => {
    it('sends the whole table to the server every time it changes', async () => {
      const { controller, game, table } = await sit();
      table.welcome();
      table.open();
      await vi.advanceTimersByTimeAsync(0);
      controller.placeChip('banker');
      controller.placeChip('tie');
      controller.undo();
      expect(link.sent.slice(1)).toEqual([
        { type: 'PLACE_BETS', roundId: 1, bets: { banker: 500 } },
        { type: 'PLACE_BETS', roundId: 1, bets: { banker: 500, tie: 500 } },
        { type: 'PLACE_BETS', roundId: 1, bets: { banker: 500 } },
      ]);
      expect(game().bets).toEqual({ banker: 500 });
    });

    it('sends nothing when a press changes nothing', async () => {
      const { controller, table } = await sit();
      table.welcome();
      controller.placeChip('banker'); // betting is not open yet
      controller.undo();
      expect(link.sent).toHaveLength(1);
    });

    it('goes back to the last accepted table when the server refuses a snapshot', async () => {
      const { controller, game, table, say } = await sit();
      table.welcome();
      table.open();
      await vi.advanceTimersByTimeAsync(0);
      controller.placeChip('banker');
      say({ type: 'BETS_ACCEPTED', roundId: 1, total: 500, balance: 100_000 });
      controller.placeChip('tie');
      say({ type: 'BETS_REJECTED', roundId: 1, reason: 'Tie is over its limit', balance: 100_000 });
      expect(game()).toMatchObject({ bets: { banker: 500 }, notice: 'Tie is over its limit' });
    });

    it('shows what the server locked, not what the client last sent, when a chip arrives after the bell', async () => {
      const { controller, game, table, say } = await sit();
      table.welcome();
      table.open();
      await vi.advanceTimersByTimeAsync(0);
      controller.placeChip('banker');
      say({ type: 'BETS_ACCEPTED', roundId: 1, total: 500, balance: 100_000 });
      controller.placeChip('banker'); // on its way when betting closed: never accepted
      say({ type: 'BETS_CLOSED', roundId: 1, stake: 500, balance: 99_500 });
      await vi.advanceTimersByTimeAsync(0);
      expect(game()).toMatchObject({ phase: 'closed', bets: { banker: 500 }, balance: 99_500 });
    });

    it('counts the betting window down on the server clock', async () => {
      const { game, table } = await sit();
      table.welcome();
      table.open();
      await vi.advanceTimersByTimeAsync(0);
      expect(game()).toMatchObject({ phase: 'betting', closesAt: START + BET_MS, bettingMs: BET_MS });
    });
  });

  describe('presenting a coup', () => {
    it('shows each step at its fixed place on the table clock', async () => {
      const { game, table, when, calls } = await sit();
      table.welcome();
      table.open();
      await vi.advanceTimersByTimeAsync(BET_MS);
      const { dealtAt } = await table.play(BANKER_WINS);
      const t = (ms: number) => dealtAt + ms;

      // four cards, half a second apart, Player first
      expect(when('dealCard').slice(0, 4)).toEqual([t(0), t(500), t(1000), t(1500)]);
      expect(calls.filter((call) => call.name === 'dealCard').map((call) => call.args[0])).toEqual(['p1', 'b1', 'p2', 'b2', 'p3']);
      // nobody bet, so the dealer squeezes Player and turns Banker's cards first
      const flips = calls.filter((call) => call.name === 'flipCard');
      expect(flips.map((call) => call.args[0])).toEqual(['b1', 'b2']);
      expect(flips[0].at).toBe(t(2000));
      const squeezes = calls.filter((call) => call.name === 'squeeze');
      expect(squeezes.map((call) => [call.at, call.args[0], call.args[2]])).toEqual([
        [t(2900), 'player', false],
        [t(8900), 'player', false], // the third card, in its own window
      ]);
      // the squeeze is told how long it has: its window, less a small margin
      expect(squeezes[0].args[3]).toBe(TIMING.squeezeInitial - 150);
      // the result goes up exactly one hold before the server settles
      expect(when('showResult')).toEqual([t(presentationMs(5) - TIMING.resultHold)]);
      await vi.advanceTimersByTimeAsync(0);
      expect(game()).toMatchObject({ phase: 'payout', outcome: { winner: 'banker' } });
    });

    it('lets the player squeeze the hand their bet is on', async () => {
      const { controller, table, calls } = await sit();
      table.welcome();
      table.open();
      await vi.advanceTimersByTimeAsync(0);
      controller.placeChip('banker');
      await table.play(BANKER_WINS, { banker: 500 });
      const squeezes = calls.filter((call) => call.name === 'squeeze');
      expect(squeezes).toHaveLength(1); // Banker stood on two cards, so there is one squeeze
      expect(squeezes[0].args.slice(0, 3)).toEqual([
        'banker',
        [
          { slot: 'b1', card: 2 },
          { slot: 'b2', card: 3 },
        ],
        true,
      ]);
      // the other hand's third card is simply turned by the dealer
      expect(calls.filter((call) => call.name === 'flipCard').map((call) => call.args[0])).toEqual(['p1', 'p2', 'p3']);
    });

    it('moves through the phases in order and never shows a card the server has not dealt', async () => {
      const { store, game, table } = await sit();
      const phases: string[] = [game().phase];
      store.subscribe(() => {
        if (phases.at(-1) !== game().phase) phases.push(game().phase);
      });
      table.welcome();
      table.open();
      await vi.advanceTimersByTimeAsync(BET_MS);
      await table.play(TIE);
      await vi.advanceTimersByTimeAsync(0);
      expect(phases).toEqual(['connecting', 'betting', 'closed', 'dealing', 'result', 'payout']);
      expect(game().shown).toEqual({ player: TIE.player, banker: TIE.banker });
      expect(game().results).toEqual([{ roundId: 1, winner: 'tie', playerPair: true, bankerPair: false, natural: false }]);
    });
  });

  describe('the money', () => {
    it('celebrates a return above the stake', async () => {
      const { controller, game, table, calls } = await sit();
      table.welcome();
      table.open();
      await vi.advanceTimersByTimeAsync(0);
      controller.placeChip('banker');
      const { payout } = await table.play(BANKER_WINS, { banker: 500 });
      await vi.advanceTimersByTimeAsync(0);
      expect(payout).toBe(975);
      const [celebration] = calls.filter((call) => call.name === 'celebrate');
      expect(celebration.args).toEqual([975, 'You win', 'Banker pays 0.95:1', false]);
      expect(game()).toMatchObject({ balance: 100_475, lastWin: { amount: 975, stake: 500 } });
    });

    it('does not celebrate a tie that only hands the bets back', async () => {
      const { controller, game, table, calls } = await sit();
      table.welcome();
      table.open();
      await vi.advanceTimersByTimeAsync(0);
      controller.placeChip('banker');
      const { payout, stake } = await table.play(TIE, { banker: 500 });
      await vi.advanceTimersByTimeAsync(0);
      expect(payout).toBe(stake);
      expect(calls.map((call) => call.name)).not.toContain('celebrate');
      expect(game().balance).toBe(100_000);
    });

    it('does not celebrate a win on one spot that is smaller than the loss on the others', async () => {
      const { table, calls } = await sit();
      table.welcome();
      table.open();
      await vi.advanceTimersByTimeAsync(0);
      // 5 on Banker wins 9.75 back; 10 on Tie is lost. 9.75 returned on 15 staked.
      await table.play(BANKER_WINS, { banker: 500, tie: 1000 });
      await vi.advanceTimersByTimeAsync(0);
      expect(calls.map((call) => call.name)).not.toContain('celebrate');
    });

    it('calls a return of five times the stake a big win', async () => {
      const { table, calls } = await sit();
      table.welcome();
      table.open();
      await vi.advanceTimersByTimeAsync(0);
      await table.play(TIE, { tie: 500 });
      await vi.advanceTimersByTimeAsync(0);
      expect(calls.find((call) => call.name === 'celebrate')?.args).toEqual([4500, 'Big win', 'Tie pays 8:1', true]);
    });
  });

  describe('a delayed picture (?latency=)', () => {
    it('shows the cards late by the delay, and leaves the betting clock alone', async () => {
      const { game, table, when } = await sit('?latency=2500');
      table.welcome();
      table.open();
      await vi.advanceTimersByTimeAsync(0);
      expect(game().closesAt).toBe(START + BET_MS); // bets close when the server says, not when the picture does
      await vi.advanceTimersByTimeAsync(BET_MS);
      const { dealtAt } = await table.play(TIE);
      expect(game().phase).toBe('dealing'); // the server has settled; the player's picture has not got there yet
      await vi.advanceTimersByTimeAsync(2500);
      expect(when('dealCard')[0]).toBe(dealtAt + 2500);
      expect(when('showResult')).toEqual([dealtAt + 2500 + presentationMs(4) - TIMING.resultHold]);
      expect(game().phase).toBe('payout');
    });

    it('holds the next round back until the result has been seen', async () => {
      const { game, table, when } = await sit('?latency=4000');
      table.welcome();
      table.open();
      await vi.advanceTimersByTimeAsync(BET_MS);
      await table.play(TIE);
      // The server opens the next round while this player is still watching the last one.
      await vi.advanceTimersByTimeAsync(TIMING.payoutHold);
      table.open(2);
      await vi.advanceTimersByTimeAsync(0);
      expect(game()).toMatchObject({ roundId: 1, phase: 'result' });
      await vi.advanceTimersByTimeAsync(200 + 1200);
      expect(game()).toMatchObject({ roundId: 2, phase: 'betting' });
      expect(when('clearTable')).toHaveLength(2);
    });

    it('never accepts a delay longer than the shortest betting window', async () => {
      const { table, when } = await sit('?latency=60000');
      table.welcome();
      table.open();
      await vi.advanceTimersByTimeAsync(BET_MS);
      const { dealtAt } = await table.play(TIE);
      await vi.advanceTimersByTimeAsync(4000);
      expect(when('dealCard')[0]).toBe(dealtAt + 4000);
    });
  });

  describe('with a real table server on the other end', () => {
    it('plays three rounds and ends each one with the server and the client agreeing on the wallet', async () => {
      vi.resetModules();
      vi.stubGlobal('location', { search: '' });
      link.sent.length = 0;
      const server = new TableServer({ rng: seededRng(11), betMs: BET_MS, now: () => Date.now() });
      const inbox: ServerMessage[] = [];
      // Messages cross as JSON in both directions, as they do over a socket or to a worker.
      const overTheWire = <T>(msg: T): T => JSON.parse(JSON.stringify(msg)) as T;
      link.onSend = (msg) => {
        if (msg.type === 'HELLO') {
          server.connect('c1', (out) => {
            inbox.push(overTheWire(out));
            link.handlers?.onMessage(overTheWire(out));
          });
        } else server.handle('c1', overTheWire(msg));
      };
      const { controller } = await import('./controller');
      const { store } = await import('../state/store');
      controller.attach(fakeScene().scene);
      controller.start();
      const game = () => store.getState().game;

      for (let round = 1; round <= 3; round++) {
        await vi.advanceTimersByTimeAsync(100);
        expect(game().phase).toBe('betting');
        controller.placeChip('banker');
        controller.placeChip('player');
        controller.placeChip('tie');
        // A coup is four, five or six cards long, so run the clock until the server has settled this one.
        const settles = () => inbox.filter((msg) => msg.type === 'SETTLE');
        while (settles().length < round) await vi.advanceTimersByTimeAsync(100);
        const settled = settles().at(-1);
        expect(settled?.stake).toBe(1500);
        expect(game()).toMatchObject({ phase: 'payout', balance: settled?.balance, lastWin: { amount: settled?.payout, stake: 1500 } });
        expect(game().results).toHaveLength(round);
        await vi.advanceTimersByTimeAsync(TIMING.payoutHold);
      }
      expect(inbox.filter((msg) => msg.type === 'BETS_REJECTED')).toEqual([]);
      server.stop();
    });
  });
});
