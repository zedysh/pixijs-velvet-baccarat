import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { outcomeOf, settle } from './coup';
import { DEFAULT_RULES, UKGC_RULES } from './jurisdiction';
import { PROTOCOL_VERSION, type ServerMessage } from './protocol';
import { seededRng } from './rng';
import { type Bets, START_BALANCE, TIMING, presentationMs } from './rules';
import { SESSION_TTL_MS, type ServerOptions, TableServer } from './server';

type Of<T extends ServerMessage['type']> = Extract<ServerMessage, { type: T }>;

const BET_MS = 6000;

/** A table on a fake clock. Time only moves when a test says so. */
function table(seed = 1, options: ServerOptions = {}) {
  const server = new TableServer({ rng: seededRng(seed), betMs: BET_MS, now: () => Date.now(), ...options });
  let connections = 0;
  /** Sit down. Pass a session id to come back as the same player. */
  const seat = (session?: string) => {
    const connection = `c${++connections}`;
    const inbox: ServerMessage[] = [];
    server.connect(connection, (msg) => inbox.push(msg), session === undefined ? {} : { session });
    const all = <T extends ServerMessage['type']>(type: T) => inbox.filter((m): m is Of<T> => m.type === type);
    const last = <T extends ServerMessage['type']>(type: T): Of<T> => {
      const msg = all(type).at(-1);
      if (!msg) throw new Error(`no ${type} received yet`);
      return msg;
    };
    /** The open round: from ROUND_OPEN, or from the snapshot in WELCOME for someone who joined mid-round. */
    const openRound = () => all('ROUND_OPEN').at(-1)?.roundId ?? last('WELCOME').round?.roundId ?? -1;
    const bet = (bets: Bets, roundId = openRound()) => {
      server.handle(connection, { type: 'PLACE_BETS', roundId, bets });
      const answer = inbox.at(-1);
      if (!answer) throw new Error('the server did not answer');
      return answer;
    };
    return { connection, inbox, all, last, bet, session: last('WELCOME').session, leave: () => server.disconnect(connection) };
  };
  return { server, seat };
}

type Seat = ReturnType<ReturnType<typeof table>['seat']>;

/** Run the clock from an open betting window to the DEAL message. `elapsed` is how much of the window has gone by. */
function toDeal(player: Seat, elapsed = 0) {
  vi.advanceTimersByTime(BET_MS - elapsed + TIMING.closedPause);
  return player.last('DEAL');
}
/** Run the clock from an open betting window to the SETTLE message. */
function finishRound(player: Seat, elapsed = 0) {
  const deal = toDeal(player, elapsed);
  vi.advanceTimersByTime(deal.presentMs);
  return { deal, result: player.last('SETTLE') };
}

describe('TableServer', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(1_800_000_000_000);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('welcomes a player with a session, the demo wallet and the rule set, then opens a round', () => {
    const p = table().seat();
    expect(p.inbox[0]).toEqual({
      type: 'WELCOME',
      version: PROTOCOL_VERSION,
      session: p.session,
      balance: START_BALANCE,
      sessionStartedAt: Date.now(),
      sessionStartBalance: START_BALANCE,
      rules: DEFAULT_RULES,
      shoe: 1,
      results: [],
      serverTime: Date.now(),
      round: null,
    });
    expect(p.session).toMatch(/^[0-9a-f]{32}$/);
    expect(p.inbox[1]).toMatchObject({ type: 'ROUND_OPEN', shoe: 1, closesAt: Date.now() + BET_MS });
  });

  it('plays a round in order: open, closed, deal, settle, open again', () => {
    const p = table().seat();
    p.bet({ player: 500 });
    finishRound(p);
    vi.advanceTimersByTime(TIMING.payoutHold);
    expect(p.inbox.map((m) => m.type)).toEqual(['WELCOME', 'ROUND_OPEN', 'BETS_ACCEPTED', 'BETS_CLOSED', 'DEAL', 'SETTLE', 'ROUND_OPEN']);
    const [first, second] = p.all('ROUND_OPEN');
    expect(second.roundId).toBe(first.roundId + 1);
  });

  it('times the result by the number of cards, so every client can fit its animation', () => {
    const p = table(8).seat();
    for (let round = 0; round < 12; round++) {
      const { deal, result } = finishRound(p);
      const cards = deal.coup.player.length + deal.coup.banker.length;
      expect(deal.presentMs).toBe(presentationMs(cards));
      expect(result.at - deal.at).toBe(deal.presentMs);
      vi.advanceTimersByTime(TIMING.payoutHold);
    }
  });

  it('takes the stake only when betting closes, and pays exactly what settle() says', () => {
    const p = table(3).seat();
    const bets: Bets = { player: 1000, banker: 500, tie: 100, playerPair: 100 };
    expect(p.bet(bets)).toMatchObject({ type: 'BETS_ACCEPTED', total: 1700, balance: START_BALANCE }); // nothing debited yet
    const { deal, result } = finishRound(p);
    expect(p.last('BETS_CLOSED')).toMatchObject({ stake: 1700, balance: START_BALANCE - 1700 });
    const outcome = outcomeOf(deal.coup);
    const expected = settle(bets, outcome);
    expect(result).toMatchObject({
      stake: 1700,
      payout: expected.payout,
      wins: expected.wins,
      balance: START_BALANCE - 1700 + expected.payout,
    });
    expect(result.result).toMatchObject({
      winner: outcome.winner,
      playerPair: outcome.playerPair,
      bankerPair: outcome.bankerPair,
      natural: outcome.natural,
    });
  });

  it('lets a later snapshot replace an earlier one, and keeps the last accepted one when a later one is refused', () => {
    const p = table().seat();
    p.bet({ player: 500 });
    p.bet({ banker: 200 });
    expect(p.bet({ banker: 50 })).toMatchObject({ type: 'BETS_REJECTED', balance: START_BALANCE });
    vi.advanceTimersByTime(BET_MS);
    expect(p.last('BETS_CLOSED').stake).toBe(200);
  });

  it('refuses bets for another round, bets after closing and bets the wallet cannot cover', () => {
    const p = table().seat();
    expect(p.bet({ player: 500 }, 1)).toMatchObject({ type: 'BETS_REJECTED', reason: 'Bets are closed for this round' });
    expect(p.bet({ player: 50_000, banker: 50_000, tie: 100 })).toMatchObject({ type: 'BETS_REJECTED' });
    vi.advanceTimersByTime(BET_MS);
    expect(p.bet({ player: 500 })).toMatchObject({ type: 'BETS_REJECTED', reason: 'Bets are closed for this round' });
    expect(p.last('BETS_CLOSED').stake).toBe(0);
  });

  it('never lets a balance go below zero', () => {
    const p = table(11).seat();
    for (let round = 0; round < 400; round++) {
      const answer = p.bet({ tie: 10_000, playerPair: 5000, bankerPair: 5000 });
      expect(finishRound(p).result.balance).toBeGreaterThanOrEqual(0);
      vi.advanceTimersByTime(TIMING.payoutHold);
      if (answer.type === 'BETS_REJECTED') {
        expect(answer.reason).toBe('Not enough balance');
        return;
      }
    }
    throw new Error('the wallet never ran out on the three worst bets on the table: raise the round count');
  });

  it('gives everyone at the table the same cards and their own wallet', () => {
    const { seat } = table(5);
    const a = seat();
    const b = seat();
    a.bet({ player: 500 });
    b.bet({ banker: 500 });
    const ra = finishRound(a).result;
    const rb = b.last('SETTLE');
    expect(a.last('DEAL').coup).toEqual(b.last('DEAL').coup);
    expect(ra.result).toEqual(rb.result);
    expect(a.session).not.toBe(b.session);
    if (ra.result.winner !== 'tie') expect(ra.payout > 0 && rb.payout > 0).toBe(false); // Player and Banker cannot both win
  });

  it('keeps the results of the shoe, oldest first, for the roadmaps', () => {
    const { seat } = table(2);
    const a = seat();
    const dealt = [];
    for (let round = 0; round < 5; round++) {
      dealt.push(finishRound(a).result.result);
      vi.advanceTimersByTime(TIMING.payoutHold);
    }
    expect(seat().last('WELCOME').results).toEqual(dealt);
  });

  it('can start with coups already dealt, so the roads of a running table are not empty', () => {
    const p = table(4, { warmUp: 26 }).seat();
    const welcome = p.last('WELCOME');
    expect(welcome.results).toHaveLength(26);
    expect(new Set(welcome.results.map((r) => r.roundId)).size).toBe(26);
    expect(p.last('ROUND_OPEN').roundId).toBe(welcome.results[25].roundId + 1);
  });

  it('shuffles a new shoe at the cut card and starts the results again', () => {
    const p = table(6).seat();
    let rounds = 0;
    while (p.last('ROUND_OPEN').shoe === 1) {
      finishRound(p);
      vi.advanceTimersByTime(TIMING.payoutHold);
      if (++rounds > 120) throw new Error('the shoe never ran out');
    }
    expect(rounds).toBeGreaterThan(60); // 416 cards at four to six a coup
    expect(p.last('ROUND_OPEN').shoe).toBe(2);
    expect(table(6).seat().last('WELCOME').results).toHaveLength(0);
  });

  it('is reproducible from a seed', () => {
    const play = () => finishRound(table(77).seat()).deal.coup;
    expect(play()).toEqual(play());
  });

  it('ignores messages from a connection that never sat down', () => {
    const { server } = table();
    expect(() => server.handle('ghost', { type: 'PLACE_BETS', roundId: 1, bets: { player: 500 } })).not.toThrow();
  });

  describe('sessions', () => {
    it('gives a returning player their wallet back, and a stranger a new one', () => {
      const { seat } = table(9);
      const a = seat();
      a.bet({ tie: 5000 });
      const settled = finishRound(a).result;
      a.leave();
      const back = seat(a.session);
      expect(back.last('WELCOME')).toMatchObject({ session: a.session, balance: settled.balance, sessionStartBalance: START_BALANCE });
      expect(seat('0123456789abcdef0123456789abcdef').last('WELCOME').balance).toBe(START_BALANCE);
    });

    it('hands back the bets of a player who drops while betting is open', () => {
      const { seat } = table();
      const a = seat();
      a.bet({ player: 2500, tie: 100 });
      vi.advanceTimersByTime(2000);
      a.leave();
      const back = seat(a.session);
      expect(back.last('WELCOME').round).toMatchObject({ phase: 'betting', bets: { player: 2500, tie: 100 }, stake: 0, deal: null });
      expect(back.last('WELCOME').round?.closesAt).toBe(a.last('ROUND_OPEN').closesAt);
    });

    it('hands back the cards of a player who drops while they are being dealt', () => {
      const { seat } = table(3);
      const a = seat();
      a.bet({ banker: 1000 });
      const deal = toDeal(a);
      a.leave();
      vi.advanceTimersByTime(1500);
      const back = seat(a.session);
      const round = back.last('WELCOME').round;
      expect(round).toMatchObject({ phase: 'dealing', bets: { banker: 1000 }, stake: 1000 });
      expect(round?.deal).toEqual({ coup: deal.coup, at: deal.at, presentMs: deal.presentMs });
      // …and they are there for the result
      vi.advanceTimersByTime(deal.presentMs);
      expect(back.last('SETTLE')).toMatchObject({ stake: 1000, roundId: deal.roundId });
    });

    it('settles a round with money on it even when nobody is connected, then stops dealing', () => {
      const { seat } = table(3);
      const a = seat();
      a.bet({ banker: 1000 });
      const deal = toDeal(a);
      a.leave();
      vi.advanceTimersByTime(deal.presentMs + TIMING.payoutHold + 60_000);
      expect(vi.getTimerCount()).toBe(0); // no new round for an empty table

      const back = seat(a.session);
      const expected = START_BALANCE - 1000 + settle({ banker: 1000 }, outcomeOf(deal.coup)).payout;
      expect(back.last('WELCOME')).toMatchObject({ balance: expected, round: null });
      expect(back.last('ROUND_OPEN').roundId).toBe(deal.roundId + 1);
    });

    it('forgets a session ten minutes after it left', () => {
      const { seat } = table();
      const a = seat();
      a.leave();
      vi.advanceTimersByTime(SESSION_TTL_MS + 1);
      expect(seat(a.session).last('WELCOME').session).not.toBe(a.session);
    });

    it('keeps the session clock running across a reconnect', () => {
      const { seat } = table();
      const a = seat();
      const started = a.last('WELCOME').sessionStartedAt;
      a.leave();
      vi.advanceTimersByTime(90_000);
      expect(seat(a.session).last('WELCOME').sessionStartedAt).toBe(started);
    });
  });

  describe('rule sets', () => {
    it('sends the rule set in WELCOME', () => {
      expect(table(1, { rules: UKGC_RULES }).seat().last('WELCOME').rules).toMatchObject({
        id: 'ukgc',
        minRoundMs: 5000,
        showSessionInfo: true,
      });
    });

    it('refuses to start a table that could run faster than its market allows', () => {
      const tooStrict = { ...UKGC_RULES, minRoundMs: 60_000 };
      expect(() => new TableServer({ rules: tooStrict })).toThrow(/shorter than the ukgc minimum/);
      expect(() => new TableServer({ rules: UKGC_RULES })).not.toThrow();
    });

    it('only shortens the betting window for an empty table, and never below five seconds', () => {
      const server = new TableServer({ rng: seededRng(1), now: () => Date.now() });
      const first: ServerMessage[] = [];
      server.connect('a', (m) => first.push(m), { betMs: 1000 }); // too short: ignored
      expect(first[1]).toMatchObject({ type: 'ROUND_OPEN', closesAt: Date.now() + TIMING.betting });
      const second: ServerMessage[] = [];
      server.connect('b', (m) => second.push(m), { betMs: 8000 }); // a round is already running: ignored
      expect(second[0]).toMatchObject({ type: 'WELCOME', round: { phase: 'betting', closesAt: Date.now() + TIMING.betting } });
    });
  });
});
