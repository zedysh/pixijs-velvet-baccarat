/**
 * Measures the frame rate and decides when a device is too slow for HD.
 *
 * It has no PixiJS in it: the scene feeds it the time each frame took, so the rule ("three
 * seconds under 42 fps, after a warm-up, then say so once") can be unit-tested with plain numbers.
 */

/** Frame rate is averaged over windows of this many ms. */
const WINDOW_MS = 500;
/** Below this many frames per second a window counts as slow. */
const SLOW_FPS = 42;
/** Windows ignored at the start, while shaders compile and textures upload (3 s). */
const WARM_UP_WINDOWS = 6;
/** Slow windows in a row before the device is called slow (3 s). */
const SLOW_WINDOWS = 6;

/** See the file header. */
export class QualityGovernor {
  /** Last measured frame rate. Starts at the display's usual 60 until the first window closes. */
  fps = 60;
  private elapsed = 0;
  private frames = 0;
  private windows = 0;
  private slowInARow = 0;

  /**
   * Call once per rendered frame.
   * @param elapsedMs real time since the previous frame, in ms
   * @param watching whether a slow verdict is wanted right now (HD mode, governor not disabled)
   * @returns 'slow' on the frame the device is judged too slow, otherwise null. After a verdict
   *   the count starts again, so the caller decides whether to keep asking.
   */
  frame(elapsedMs: number, watching: boolean): 'slow' | null {
    this.elapsed += elapsedMs;
    this.frames++;
    if (this.elapsed <= WINDOW_MS) return null;

    this.fps = Math.round((this.frames * 1000) / this.elapsed);
    this.elapsed = 0;
    this.frames = 0;
    if (!watching || ++this.windows <= WARM_UP_WINDOWS) return null;

    this.slowInARow = this.fps < SLOW_FPS ? this.slowInARow + 1 : 0;
    if (this.slowInARow < SLOW_WINDOWS) return null;
    this.slowInARow = 0;
    return 'slow';
  }
}
