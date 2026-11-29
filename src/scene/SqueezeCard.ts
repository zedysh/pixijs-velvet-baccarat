/**
 * One card in a squeeze: face down, waiting to be peeled open by the player's finger (or by the
 * dealer, when the player is only watching).
 *
 * The geometry is in fold.ts. This class is the drawing: the part of the back that is still
 * flat, the folded-over paper showing the face, and a soft line of shadow along the fold. All
 * three share one stencil mask, a single polygon redrawn only while a peel is moving.
 */
import { Container, Graphics, Matrix, Rectangle, Sprite, type FederatedPointerEvent, type Texture } from 'pixi.js';
import gsap from 'gsap';
import {
  type Fold,
  type Grab,
  type Pt,
  clip,
  flapTransform,
  foldFromDrag,
  grabAt,
  liftedFraction,
  limitDrag,
  rectCorners,
  rotationOf,
  sideOf,
} from './fold';

/** Lift this much of the card and it is yours: the rest turns over by itself. */
const REVEAL_AT = 0.42;
/** Far enough in every direction to cover the folded paper wherever it lands. */
const MASK_REACH = 4000;

export class SqueezeCard extends Container {
  /** Resolves when the card is fully face up. */
  readonly revealed: Promise<void>;
  /** Called while a peel moves, with how much of the card is lifted (0 to 1). For sound. */
  onPeel: ((fraction: number) => void) | null = null;

  private readonly cardHeight: number;
  private readonly folded = new Container();
  private readonly back: Sprite;
  private readonly flap: Sprite;
  private readonly face: Sprite;
  private readonly shade = new Graphics();
  private readonly clipMask = new Graphics();
  private readonly flapMatrix = new Matrix();
  private resolveRevealed: () => void = () => undefined;

  /** Where the card was taken hold of, and where that point has been dragged to. Card-local pixels. */
  private grab: Grab | null = null;
  private readonly pointer = { x: 0, y: 0 };
  private fold: Fold | null = null;
  private dragging = false;
  private done = false;
  private auto: gsap.core.Timeline | gsap.core.Tween | null = null;

  /**
   * @param cardWidth the size to draw the card at, in pixels; the height follows from the texture
   * @param interactive whether the player may peel this card themselves
   */
  constructor(
    backTexture: Texture,
    faceTexture: Texture,
    private readonly cardWidth: number,
    interactive: boolean,
  ) {
    super();
    this.cardHeight = (cardWidth * faceTexture.height) / faceTexture.width;
    const w = cardWidth;
    const h = this.cardHeight;

    const shadow = new Graphics().roundRect(-w / 2 + 6, -h / 2 + 10, w, h, w * 0.08).fill({ color: 0x000000, alpha: 0.35 });
    this.back = new Sprite(backTexture);
    this.back.anchor.set(0.5);
    this.back.setSize(w, h);
    this.flap = new Sprite(faceTexture);
    this.flap.anchor.set(0.5);
    this.flap.visible = false;
    this.face = new Sprite(faceTexture);
    this.face.anchor.set(0.5);
    this.face.setSize(w, h);
    this.face.visible = false;

    this.folded.addChild(this.back, this.flap, this.shade);
    this.folded.mask = this.clipMask;
    this.addChild(shadow, this.folded, this.clipMask, this.face);
    this.drawFold(null);

    this.revealed = new Promise((resolve) => {
      this.resolveRevealed = resolve;
    });

    if (interactive) {
      this.eventMode = 'static';
      this.cursor = 'grab';
      // A little bigger than the card, so a finger that starts just outside an edge still takes hold
      // of it, but never so wide that it reaches over the card lying next to this one.
      this.hitArea = new Rectangle(-w * 0.55, -h * 0.6, w * 1.1, h * 1.2);
      this.on('pointerdown', this.onDown);
      this.on('globalpointermove', this.onMove);
      this.on('pointerup', this.onUp);
      this.on('pointerupoutside', this.onUp);
    }
  }

  get isRevealed(): boolean {
    return this.done;
  }

  /**
   * Peel the card open without the player: a slow lift from a corner that stops to tease, then
   * the turn. Used when the dealer squeezes, and to finish a card when time is up.
   * @param seconds how long the whole thing takes
   * @param tease whether to linger part of the way before turning the card
   */
  autoPeel(seconds: number, tease: boolean): void {
    if (this.done) return;
    this.dragging = false;
    this.auto?.kill();
    const w = this.cardWidth;
    const h = this.cardHeight;
    // Carry on from wherever the player left the card, so finishing a half-done peel does not jump.
    const held = this.grab !== null && Math.hypot(this.pointer.x - this.grab.point.x, this.pointer.y - this.grab.point.y) > 1;
    const grab = this.grab ?? grabAt({ x: w / 2, y: h / 2 }, w, h);
    const start = held ? { ...this.pointer } : { ...grab.point };
    const heading = held ? { x: start.x - grab.point.x, y: start.y - grab.point.y } : { x: -0.45, y: -1 };
    // Far enough along the heading to turn the whole card; limitDrag stops it exactly there.
    const end = limitDrag(grab, { x: grab.point.x + heading.x * 1e4, y: grab.point.y + heading.y * 1e4 }, w, h);
    this.grab = grab;
    const state = { t: 0 };
    const move = () => this.peelTo({ x: start.x + (end.x - start.x) * state.t, y: start.y + (end.y - start.y) * state.t });
    const timeline = gsap.timeline({ onComplete: () => this.finish() });
    if (tease) {
      timeline.to(state, { t: 0.3, duration: seconds * 0.5, ease: 'power1.inOut', onUpdate: move });
      timeline.to(state, { t: 0.24, duration: seconds * 0.16, ease: 'sine.inOut', onUpdate: move });
      timeline.to(state, { t: 1, duration: seconds * 0.34, ease: 'power2.in', onUpdate: move });
    } else {
      timeline.to(state, { t: 1, duration: seconds, ease: 'power2.in', onUpdate: move });
    }
    this.auto = timeline;
  }

  // Arrow functions, so they can be handed to `on` without binding.
  private readonly onDown = (e: FederatedPointerEvent) => {
    if (this.done) return;
    this.auto?.kill();
    this.auto = null;
    const local = this.toLocal(e.global);
    this.grab = grabAt(local, this.cardWidth, this.cardHeight);
    this.dragging = true;
    this.cursor = 'grabbing';
    this.peelTo(local);
  };

  private readonly onMove = (e: FederatedPointerEvent) => {
    if (this.dragging) this.peelTo(this.toLocal(e.global));
  };

  private readonly onUp = () => {
    if (!this.dragging) return;
    this.dragging = false;
    this.cursor = 'grab';
    if (this.fold && liftedFraction(this.fold, this.cardWidth, this.cardHeight) >= REVEAL_AT) {
      this.autoPeel(0.22, false);
      return;
    }
    // Let go too early: the card lies back down.
    const grab = this.grab;
    if (!grab) return;
    const from = { ...this.pointer };
    const state = { t: 0 };
    this.auto = gsap.to(state, {
      t: 1,
      duration: 0.22,
      ease: 'power2.out',
      onUpdate: () => this.peelTo({ x: from.x + (grab.point.x - from.x) * state.t, y: from.y + (grab.point.y - from.y) * state.t }),
      onComplete: () => {
        this.grab = null;
        this.drawFold(null);
      },
    });
  };

  /** Move the grabbed point to `to` (card-local pixels) and redraw the fold. */
  private peelTo(to: Pt) {
    const grab = this.grab;
    if (!grab || this.done) return;
    const limited = limitDrag(grab, to, this.cardWidth, this.cardHeight);
    this.pointer.x = limited.x;
    this.pointer.y = limited.y;
    this.drawFold(foldFromDrag(grab.point, limited));
    if (this.fold) this.onPeel?.(liftedFraction(this.fold, this.cardWidth, this.cardHeight));
  }

  /** Redraw everything that depends on the fold line. `null` lays the card flat. */
  private drawFold(fold: Fold | null) {
    this.fold = fold;
    const reach = rectCorners(MASK_REACH, MASK_REACH);
    this.clipMask.clear();
    this.shade.clear();
    if (!fold) {
      this.flap.visible = false;
      this.clipMask.poly(reach.flatMap((p) => [p.x, p.y])).fill(0xffffff);
      return;
    }
    // One polygon masks both the flat back and the folded paper: everything on the flat side of the line.
    const flat = clip(reach, fold, true);
    this.clipMask.poly(flat.flatMap((p) => [p.x, p.y])).fill(0xffffff);

    // The folded paper: the face texture under a rotation (see flapTransform), scaled from texture pixels to card pixels.
    const t = flapTransform(fold);
    const s = this.cardWidth / this.flap.texture.width;
    this.flap.setFromMatrix(this.flapMatrix.set(t.a * s, t.b * s, t.c * s, t.d * s, t.tx, t.ty));
    this.flap.visible = true;

    // A soft shadow where the paper bends: three strokes of falling strength along the crease.
    const crease = clip(rectCorners(this.cardWidth, this.cardHeight), fold, false).filter((p) => Math.abs(sideOf(fold, p)) < 0.01);
    if (crease.length === 2) {
      for (const [width, alpha] of [
        [this.cardWidth * 0.2, 0.05],
        [this.cardWidth * 0.1, 0.08],
        [this.cardWidth * 0.035, 0.14],
      ]) {
        this.shade.moveTo(crease[0].x, crease[0].y).lineTo(crease[1].x, crease[1].y).stroke({ width, color: 0x000000, alpha });
      }
    }
  }

  /**
   * The card is over: swap the folded pieces for the plain face. Peeled from the top or the
   * bottom, the face comes out upside down; it then spins round to stand upright, so every
   * card ends readable whichever edge was lifted.
   */
  private finish() {
    if (this.done) return;
    this.done = true;
    this.dragging = false;
    this.auto = null;
    const turned = this.fold ? rotationOf(flapTransform(this.fold)) : 0;
    this.face.rotation = turned;
    this.folded.visible = false;
    this.clipMask.visible = false;
    this.face.visible = true;
    this.eventMode = 'none';
    gsap.fromTo(
      this.face.scale,
      { x: this.face.scale.x * 1.07, y: this.face.scale.y * 1.07 },
      { x: this.face.scale.x, y: this.face.scale.y, duration: 0.3, ease: 'back.out(2.5)' },
    );
    if (Math.abs(turned) > 0.01) gsap.to(this.face, { rotation: 0, duration: 0.42, ease: 'power3.inOut', delay: 0.08 });
    this.resolveRevealed();
  }

  override destroy() {
    this.auto?.kill();
    gsap.killTweensOf(this.face.scale);
    gsap.killTweensOf(this.face);
    this.removeAllListeners();
    // The textures belong to whoever made them: the back is shared between cards.
    super.destroy({ children: true });
  }
}
