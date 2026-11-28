/**
 * The win panel: a title, an amount that counts up, a line of detail and, once it has loaded,
 * a Spine coin. Amounts are whole cents. The banner makes no sound; the caller passes hooks.
 */
import { BitmapText, Container, Graphics, Text } from 'pixi.js';
import gsap from 'gsap';
import { formatCents, type Cents } from '../engine/money';
import { BITMAP_FONT, FONT_DISPLAY, FONT_UI, THEME } from './theme';

/** Banner size in design pixels; the scene scales the banner to fit the canvas. */
export const BANNER_W = 420;
export const BANNER_H = 200;

/** Seconds the amount takes to count up. */
const COUNT_SECONDS = 1.2;

export class WinBanner extends Container {
  private readonly title: Text;
  private readonly amount: BitmapText;
  private readonly detail: Text;
  private readonly counter = { value: 0 };
  private tween: gsap.core.Tween | null = null;

  constructor() {
    super();
    const panel = new Graphics()
      .roundRect(-BANNER_W / 2, -BANNER_H / 2, BANNER_W, BANNER_H, 22)
      .fill({ color: THEME.ink, alpha: 0.86 })
      .stroke({ width: 2, color: THEME.gold, alpha: 0.9 });
    this.title = new Text({ text: 'You win', style: { fontFamily: FONT_DISPLAY, fontWeight: '800', fontSize: 30, fill: THEME.win } });
    this.title.anchor.set(0.5);
    this.title.y = -56;
    this.amount = new BitmapText({ text: '0.00', style: { fontFamily: BITMAP_FONT, fontSize: 58 } });
    this.amount.anchor.set(0.5);
    this.amount.y = 6;
    this.detail = new Text({ text: '', style: { fontFamily: FONT_UI, fontWeight: '700', fontSize: 17, fill: THEME.ivory } });
    this.detail.anchor.set(0.5);
    this.detail.y = 64;
    this.addChild(panel, this.title, this.amount, this.detail);
    this.visible = false;
    this.eventMode = 'none';
  }

  /** Add the Spine coin above the panel. Called when the Spine chunk has loaded, which is after the first frame. */
  attachCoin(coin: Container) {
    coin.scale.set(0.34);
    coin.y = -BANNER_H / 2 - 4;
    this.addChildAt(coin, 0);
  }

  /**
   * Show a win of `amount` cents and count up to it. Resolves when the count is done.
   * @param scale the size to show at (1 is the design size)
   * @param onTick called about twenty times during the count, for a tick sound
   */
  show(amount: Cents, title: string, detail: string, scale: number, onTick?: () => void): Promise<void> {
    this.title.text = title;
    this.detail.text = detail;
    this.counter.value = 0;
    this.amount.text = formatCents(0);
    this.visible = true;
    this.alpha = 0;
    gsap.killTweensOf(this);
    this.tween?.kill();
    gsap.to(this, { alpha: 1, duration: 0.2 });
    gsap.fromTo(this.scale, { x: scale * 0.6, y: scale * 0.6 }, { x: scale, y: scale, duration: 0.45, ease: 'back.out(2.2)' });
    return new Promise((resolve) => {
      let lastStep = -1;
      this.tween = gsap.to(this.counter, {
        value: amount,
        duration: COUNT_SECONDS,
        ease: 'power2.out',
        onUpdate: () => {
          this.amount.text = formatCents(Math.round(this.counter.value));
          const step = Math.floor((this.counter.value / Math.max(1, amount)) * 20);
          if (step !== lastStep) {
            lastStep = step;
            onTick?.();
          }
        },
        onComplete: () => {
          this.amount.text = formatCents(amount);
          gsap.fromTo(this.amount.scale, { x: 1.2, y: 1.2 }, { x: 1, y: 1, duration: 0.35, ease: 'back.out(3)' });
          resolve();
        },
      });
    });
  }

  /** Fade out and stop any running count. */
  hide() {
    if (!this.visible) return;
    this.tween?.kill();
    gsap.killTweensOf(this);
    gsap.to(this, {
      alpha: 0,
      duration: 0.25,
      onComplete: () => {
        this.visible = false;
      },
    });
  }

  override destroy() {
    this.tween?.kill();
    gsap.killTweensOf([this, this.scale, this.amount.scale]);
    super.destroy({ children: true });
  }
}
