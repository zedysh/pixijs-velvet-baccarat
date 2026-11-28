/**
 * Lines the game's picture up with the table's clock.
 *
 * A live table produces two streams: the data (bets open, cards, result) and the video of the
 * dealer. The data arrives in a few milliseconds; the video is always behind it, by a fraction
 * of a second over WebRTC and by a few seconds over HLS. A client that showed each result the
 * moment its message arrived would spoil the hand before the dealer turned the card.
 *
 * So every table event carries `at`, the server time it happened. This clock works out how far
 * the local clock is from the server's, and answers one question: at what local time should an
 * event stamped `at` be shown? Answer: when the player's picture reaches that moment, which is
 * `at`, moved onto the local clock, plus the picture's delay.
 *
 * Betting is the exception. Bets close on the server's clock, not the picture's, so the
 * countdown uses `toLocal` with no delay added.
 *
 * In this demo the "video" is the game's own rendering of the table, so the delay is a setting
 * (`?latency=2500`) instead of a property of a stream. The logic is the same.
 */
export class StreamClock {
  /** Local clock minus server clock, in ms. */
  private offset = 0;
  private synced = false;

  /**
   * @param now the local clock, in epoch ms
   * @param delayMs how far the player's picture is behind the table, in ms
   */
  constructor(
    private readonly now: () => number = () => Date.now(),
    public delayMs = 0,
  ) {}

  /**
   * Feed in the `serverTime` of a message at the moment it arrives. Each sample is the true
   * offset plus that message's travel time, so the smallest one seen is the best estimate.
   */
  sync(serverTime: number): void {
    const sample = this.now() - serverTime;
    this.offset = this.synced ? Math.min(this.offset, sample) : sample;
    this.synced = true;
  }

  /** A server time on the local clock. For things that follow the server, like the betting countdown. */
  toLocal(serverTime: number): number {
    return serverTime + this.offset;
  }

  /** The local time at which a table event stamped `at` should appear. */
  showAt(at: number): number {
    return this.toLocal(at) + this.delayMs;
  }

  /** Milliseconds from now until a table event stamped `at` should appear. Never negative. */
  untilShown(at: number): number {
    return Math.max(0, this.showAt(at) - this.now());
  }
}
