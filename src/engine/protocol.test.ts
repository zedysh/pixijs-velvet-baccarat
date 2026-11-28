import { describe, expect, it } from 'vitest';
import { DEFAULT_RULES, UKGC_RULES, rulesFor } from './jurisdiction';
import { isSessionId, parseClientMessage, parseServerMessage } from './protocol';

const SESSION = '0123456789abcdef0123456789abcdef';

describe('parseClientMessage', () => {
  it('reads each message a client may send', () => {
    expect(parseClientMessage('{"type":"HELLO"}')).toEqual({ type: 'HELLO' });
    expect(parseClientMessage(`{"type":"HELLO","session":"${SESSION}","betMs":8000,"rules":"ukgc"}`)).toEqual({
      type: 'HELLO',
      session: SESSION,
      betMs: 8000,
      rules: 'ukgc',
    });
    expect(parseClientMessage('{"type":"PLACE_BETS","roundId":7,"bets":{"banker":500}}')).toEqual({
      type: 'PLACE_BETS',
      roundId: 7,
      bets: { banker: 500 },
    });
  });

  it('drops anything that is not a known message', () => {
    for (const raw of [
      '',
      'not json',
      'null',
      '[]',
      '42',
      '{}',
      '{"type":"SETTLE","payout":1e9}',
      '{"type":"PLACE_BETS"}',
      '{"type":"PLACE_BETS","roundId":"7","bets":{}}',
      '{"type":"PLACE_BETS","roundId":7,"bets":[1,2]}',
    ]) {
      expect(parseClientMessage(raw), raw).toBeNull();
    }
  });

  it('keeps only the fields it knows, and only a well-formed session id', () => {
    expect(parseClientMessage('{"type":"HELLO","session":"../../etc/passwd","balance":1e9,"betMs":"fast"}')).toEqual({ type: 'HELLO' });
    expect(isSessionId(SESSION)).toBe(true);
    for (const bad of ['short', 'has spaces in it !!', 'x'.repeat(65), 42, null]) expect(isSessionId(bad)).toBe(false);
  });
});

describe('parseServerMessage', () => {
  it('passes known messages and drops the rest', () => {
    expect(parseServerMessage('{"type":"BETS_CLOSED","roundId":1,"stake":500,"balance":99500}')).toEqual({
      type: 'BETS_CLOSED',
      roundId: 1,
      stake: 500,
      balance: 99_500,
    });
    expect(parseServerMessage('{"type":"JACKPOT"}')).toBeNull();
    expect(parseServerMessage('<html>502</html>')).toBeNull();
  });

  it('only accepts a deal the rules of the game could have produced', () => {
    const deal = (player: number[], banker: number[]) =>
      JSON.stringify({ type: 'DEAL', roundId: 1, coup: { player, banker }, at: 0, presentMs: 9000 });
    expect(parseServerMessage(deal([3, 4], [1, 2]))).not.toBeNull(); // a natural nine against five
    expect(parseServerMessage(deal([3, 4], [1, 2, 5]))).toBeNull(); // a card drawn after a natural
    expect(parseServerMessage(deal([3, 99], [1, 2]))).toBeNull(); // not a card
    expect(parseServerMessage('{"type":"DEAL","roundId":1}')).toBeNull();
  });
});

describe('rulesFor', () => {
  it('finds a rule set by name and falls back to the default', () => {
    expect(rulesFor('ukgc')).toBe(UKGC_RULES);
    for (const unknown of [undefined, null, '', 'mars', 'constructor', 'toString']) expect(rulesFor(unknown)).toBe(DEFAULT_RULES);
  });
});
