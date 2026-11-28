import { describe, expect, it } from 'vitest';
import { StreamClock } from './streamClock';

/** A local clock the test moves by hand. */
function clock(start: number, delayMs = 0) {
  let now = start;
  const stream = new StreamClock(() => now, delayMs);
  return { stream, advance: (ms: number) => (now += ms), set: (t: number) => (now = t) };
}

describe('StreamClock', () => {
  it('is the identity before any message has been seen', () => {
    const { stream } = clock(1000);
    expect(stream.toLocal(5000)).toBe(5000);
  });

  it('moves server times onto a local clock that runs ahead or behind', () => {
    const ahead = clock(10_000);
    ahead.stream.sync(4000); // the local clock is 6 s ahead of the server
    expect(ahead.stream.toLocal(4500)).toBe(10_500);

    const behind = clock(1000);
    behind.stream.sync(9000);
    expect(behind.stream.toLocal(9500)).toBe(1500);
  });

  it('keeps the sample with the least network delay', () => {
    const { stream, set } = clock(1100);
    stream.sync(1000); // 100 ms in transit
    set(2020);
    stream.sync(2000); // 20 ms in transit: a better estimate
    set(3300);
    stream.sync(3000); // 300 ms in transit: ignored
    expect(stream.toLocal(5000)).toBe(5020);
  });

  it('shows a table event when the delayed picture reaches it', () => {
    const { stream, advance } = clock(50_000, 2500);
    stream.sync(50_000);
    // The cards were dealt at 60 s on the server clock. The picture is 2.5 s behind.
    expect(stream.showAt(60_000)).toBe(62_500);
    expect(stream.untilShown(60_000)).toBe(12_500);
    advance(12_000);
    expect(stream.untilShown(60_000)).toBe(500);
    advance(5000);
    expect(stream.untilShown(60_000)).toBe(0); // late is shown at once, never in the past
  });

  it('does not delay the betting countdown: bets close on the server clock', () => {
    const { stream } = clock(50_000, 2500);
    stream.sync(50_000);
    expect(stream.toLocal(65_000)).toBe(65_000);
  });

  it('lets the delay be changed while running', () => {
    const { stream } = clock(0, 300);
    stream.sync(0);
    stream.delayMs = 3000;
    expect(stream.showAt(1000)).toBe(4000);
  });
});
