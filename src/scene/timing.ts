import gsap from 'gsap';

/**
 * A pause on GSAP's clock, so it slows down, pauses and is killed together with the tweens
 * around it (a `setTimeout` would keep running while the tab is hidden and the ticker sleeps).
 */
export const wait = (seconds: number): Promise<void> =>
  new Promise<void>((resolve) => {
    gsap.delayedCall(seconds, resolve);
  });
