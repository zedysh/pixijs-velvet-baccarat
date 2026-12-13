/**
 * The PixiJS side of the game: the picture of the table, and everything that moves on it.
 *
 * The table is a still rendered in Blender (blender/studio.py). The same script exports where
 * each card place is in the picture, so the cards are drawn as perspective quads that sit
 * exactly on the boxes printed on the felt. Cards, their shadows and the back share one
 * texture, which makes the whole table one batch.
 *
 * The scene never decides anything: every card it shows is passed in from a server message.
 * It never reads the Redux store and it makes no sound; the controller passes callbacks.
 *
 * Layers, back to front: studio picture · bokeh shimmer · winner glow · cards · totals and
 * ribbon · particles · squeeze overlay · win banner.
 */
import 'pixi.js/events';
import { Application, BitmapText, Container, FillGradient, Graphics, PerspectiveMesh, Sprite, Text, type Texture } from 'pixi.js';
import gsap from 'gsap';
import type { Card } from '../engine/cards';
import type { Winner } from '../engine/coup';
import type { Cents } from '../engine/money';
import type { Side } from '../roads/roads';
import { STUDIO, loadStudio } from './art';
import { type CardAtlas, buildCardAtlas, squeezeBackTexture, squeezeFaceTexture } from './cardArt';
import { type FeedLayout, type Quad, type SlotName, computeFeedLayout, mixQuad, shiftQuad, turnQuad } from './feedLayout';
import { Particles } from './Particles';
import { QualityGovernor } from './QualityGovernor';
import { SqueezeCard } from './SqueezeCard';
import { createGlowTexture, createParticleTextures, installBitmapFont } from './textures';
import { BITMAP_FONT, FONT_DISPLAY, FONT_UI, THEME } from './theme';
import { wait } from './timing';
import { BANNER_H, BANNER_W, WinBanner } from './WinBanner';

/** HD or Lite. */
export type Quality = 'high' | 'low';

/** Moments the scene reports, so the controller can play a sound for them. */
export type SceneCue = 'deal' | 'flip' | 'peel' | 'reveal' | 'tick';

/** What the scene reports back. It never dispatches to the store itself. */
export interface SceneCallbacks {
  /** The frame rate stayed low in HD: the app should offer Lite. */
  onSlowDevice?: () => void;
  onCue?: (cue: SceneCue) => void;
}

/** A card to squeeze: which place on the table it lies in, and what it is. */
export interface SqueezeEntry {
  slot: SlotName;
  card: Card;
}

interface TableCard {
  card: Card;
  faceUp: boolean;
  mesh: PerspectiveMesh;
  shadow: PerspectiveMesh;
}

const SIDE_COLOR: Record<Winner, number> = { player: THEME.player, banker: THEME.banker, tie: THEME.tie };
const SIDE_NAME: Record<Side, string> = { player: 'Player', banker: 'Banker' };
const SLOTS_OF: Record<Side, readonly SlotName[]> = { player: ['p1', 'p2', 'p3'], banker: ['b1', 'b2', 'b3'] };

/** Seconds. Short enough that four cards fit in the two seconds the server allows for them. */
const DEAL_SECONDS = 0.38;
const FLIP_SECONDS = 0.3;
/** How long a squeezed card stays up before the overlay closes. */
const SQUEEZE_HOLD = 0.7;
/** The dealer finishes any card the player has not, this long before the window ends. */
const SQUEEZE_RESERVE = 1.15;

/** Lights in the room behind the table, as fractions of the picture: [x, y, size, colour]. They shimmer in HD. */
const BOKEH: readonly (readonly [number, number, number, number])[] = [
  [0.12, 0.03, 1.0, 0xffe2a8],
  [0.22, 0.09, 0.7, 0xffffff],
  [0.31, 0.04, 0.9, 0xffe2a8],
  [0.38, 0.12, 0.6, 0x9fd0ff],
  [0.47, 0.05, 1.1, 0xffffff],
  [0.55, 0.11, 0.7, 0xffe2a8],
  [0.63, 0.03, 0.9, 0xff9a8a],
  [0.71, 0.09, 0.8, 0xffffff],
  [0.8, 0.04, 1.0, 0xffe2a8],
  [0.9, 0.1, 0.7, 0x9fd0ff],
];

/** See the file header. */
export class TableScene {
  /** Public for the ?debug tools, which read its renderer, ticker and stage. */
  readonly app = new Application();
  private backdrop: Sprite | null = null;
  /** Blends the top of the picture into the dark above it, when the canvas is taller than the picture. */
  private topFade = new Graphics();
  private bokeh = new Container();
  private glows: Record<Side, Sprite> | null = null;
  private shadowLayer = new Container();
  private cardLayer = new Container();
  private cards = new Map<SlotName, TableCard>();
  private totals: Record<Side, { badge: Container; text: BitmapText; disc: Graphics }> | null = null;
  private ribbon: Text | null = null;
  private particles!: Particles;
  private overlay = new Container();
  private banner = new WinBanner();
  private atlas!: CardAtlas;
  private squeezeBack: Texture | null = null;
  private glowTexture!: Texture;
  private layout!: FeedLayout;
  private quality: Quality = 'high';
  private destroyed = false;
  /** Resolves when the scene is built. destroy() waits on it: tearing Pixi down mid-init throws. */
  private ready: Promise<void> | null = null;
  /** True once the scene is built; until then quality changes only record the setting. */
  private built = false;
  private clock = 0;
  /** The player asked the system for less motion: no shimmer, no pulsing, no particles. Cards still move, because that is the game. */
  private readonly calm = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  /** Last measured frame rate, for the debug hook and the quality governor. */
  fps = 60;

  constructor(
    private host: HTMLElement,
    private cb: SceneCallbacks = {},
  ) {}

  /** Read through a method so the check is not narrowed away across an `await`: destroy() can run while init waits. */
  private isDestroyed(): boolean {
    return this.destroyed;
  }

  /** Create the PixiJS application and build the empty table. Safe to call twice: the second call returns the first promise. */
  init(quality: Quality): Promise<void> {
    this.quality = quality;
    this.ready ??= this.build();
    return this.ready;
  }

  private async build() {
    await this.app.init({
      resizeTo: this.host,
      antialias: this.quality === 'high', // MSAA is the first thing a weak GPU can do without
      autoDensity: true,
      resolution: this.resolutionFor(this.quality),
      background: THEME.backdrop, // an opaque canvas composites faster than a transparent one
      preference: 'webgl',
      powerPreference: 'high-performance',
      skipExtensionImports: true, // no accessibility, DOM or filter layers: the chrome is real DOM
    });
    if (this.isDestroyed()) return;
    this.host.appendChild(this.app.canvas);
    this.app.canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    // Cards and labels are drawn with web fonts: wait for them, or the first ones render in a fallback face.
    const fonts = [`800 20px '${FONT_DISPLAY}'`, `700 20px '${FONT_DISPLAY}'`, `700 16px '${FONT_UI}'`];
    await Promise.all(fonts.map((f) => document.fonts.load(f))).catch(() => undefined);

    const { width, height } = this.app.screen;
    this.layout = computeFeedLayout(width, height, STUDIO);
    const resolution = this.resolutionFor(this.quality);
    // The half-size picture is enough until the canvas is wider than it in device pixels.
    const studio = await loadStudio(width * resolution <= 900).catch(() => null);
    if (this.isDestroyed()) return;
    installBitmapFont();

    // A card texture a little larger than the card will be drawn, so it is never stretched.
    const onScreen = this.layout.cardWidth * resolution;
    this.atlas = buildCardAtlas(onScreen > 130 ? 192 : onScreen > 70 ? 128 : 96);
    this.glowTexture = createGlowTexture();

    if (studio) {
      this.backdrop = new Sprite(studio);
      this.app.stage.addChild(this.backdrop, this.topFade);
    }
    for (const [, , , colour] of BOKEH) {
      const light = new Sprite(this.glowTexture);
      light.anchor.set(0.5);
      light.tint = colour;
      light.blendMode = 'add';
      light.alpha = 0.12; // where it stays when the shimmer is off
      this.bokeh.addChild(light);
    }
    const glow = (side: Side) => {
      const sprite = new Sprite(this.glowTexture);
      sprite.anchor.set(0.5);
      sprite.blendMode = 'add';
      sprite.tint = SIDE_COLOR[side];
      sprite.alpha = 0;
      return sprite;
    };
    this.glows = { player: glow('player'), banker: glow('banker') };
    const total = (side: Side) => {
      const badge = new Container();
      const disc = new Graphics();
      const text = new BitmapText({ text: '0', style: { fontFamily: BITMAP_FONT, fontSize: 64 } });
      text.anchor.set(0.5);
      badge.addChild(disc, text);
      badge.visible = false;
      badge.label = side;
      return { badge, text, disc };
    };
    this.totals = { player: total('player'), banker: total('banker') };
    this.ribbon = new Text({
      text: '',
      style: {
        fontFamily: FONT_DISPLAY,
        fontWeight: '800',
        fontSize: 40,
        fill: 0xffffff,
        stroke: { color: THEME.ink, width: 6, join: 'round' },
        padding: 8,
      },
    });
    this.ribbon.anchor.set(0.5);
    this.ribbon.visible = false;
    this.particles = new Particles(createParticleTextures(this.app.renderer), width, height);
    this.overlay.visible = false;

    for (const layer of [this.bokeh, this.shadowLayer, this.cardLayer, this.particles]) layer.eventMode = 'none';
    this.app.stage.addChild(
      this.bokeh,
      this.glows.player,
      this.glows.banker,
      this.shadowLayer,
      this.cardLayer,
      this.totals.player.badge,
      this.totals.banker.badge,
      this.ribbon,
      this.particles,
      this.overlay,
      this.banner,
    );

    this.built = true;
    this.app.renderer.on('resize', () => this.relayout());
    this.relayout();
    this.applyQuality(this.quality);

    const governor = new QualityGovernor();
    const auto = !new URLSearchParams(location.search).has('noauto');
    this.app.ticker.add((t) => {
      const dt = Math.min(t.deltaMS / 1000, 0.1);
      this.clock += dt;
      this.particles.update(dt);
      if (this.quality === 'high' && !this.calm) this.shimmer();
      const verdict = governor.frame(t.elapsedMS, auto && this.quality === 'high');
      this.fps = governor.fps;
      if (verdict === 'slow') this.cb.onSlowDevice?.();
    });
    this.loadCoin();
  }

  /** The Spine runtime and coin are only needed for a win: fetch them when the browser is idle. */
  private loadCoin() {
    const load = () => {
      import('./spineCoin')
        .then((m) => m.loadCoin(this.app.renderer))
        .then((coin) => {
          if (this.isDestroyed()) return;
          coin.state.setAnimation(0, 'animation', true);
          this.banner.attachCoin(coin);
        })
        .catch(() => undefined); // the banner works without it
    };
    // Not before the table has been on screen for a couple of seconds: the first win is at least a
    // round away, and nothing that is not needed for the first frame should compete with it.
    // The idle timeout matters too: a game that renders every frame may never be "idle".
    setTimeout(() => {
      if (this.isDestroyed()) return;
      if ('requestIdleCallback' in window) window.requestIdleCallback(load, { timeout: 2500 });
      else load();
    }, 2000);
  }

  /** Tear the scene down. Waits for `init` first: PixiJS v8 throws if it is destroyed half way through initialising. */
  destroy() {
    this.destroyed = true;
    const done = () => {
      gsap.killTweensOf('*');
      if (this.built) {
        this.atlas.destroy();
        this.squeezeBack?.destroy(true);
        this.glowTexture.destroy(true);
      }
      this.app.destroy(true, { children: true });
    };
    // destroy() before init() resolves would throw: chain it
    if (this.ready) void this.ready.then(done, done);
  }

  // ---------- quality and layout ----------

  private resolutionFor(q: Quality) {
    return q === 'high' ? Math.min(window.devicePixelRatio || 1, 2) : 1;
  }

  /** Switch between HD and Lite: resolution, particle budget and the shimmer of the lights. */
  applyQuality(q: Quality) {
    this.quality = q;
    if (!this.built) return;
    const res = this.resolutionFor(q);
    if (this.app.renderer.resolution !== res) this.app.renderer.resize(this.app.screen.width, this.app.screen.height, res);
    this.particles.budget = q === 'high' ? 360 : 110;
    this.bokeh.visible = q === 'high';
  }

  private relayout() {
    const { width, height } = this.app.screen;
    const L = (this.layout = computeFeedLayout(width, height, STUDIO));
    const cw = L.cardWidth;
    const [pictureW, pictureH] = STUDIO.size;

    if (this.backdrop) {
      this.backdrop.position.set(L.x, L.y);
      this.backdrop.setSize(pictureW * L.scale, pictureH * L.scale);
    }
    this.topFade.clear();
    if (L.y > 0) {
      const fade = new FillGradient({
        end: { x: 0, y: 1 },
        colorStops: [
          { offset: 0, color: THEME.backdrop },
          { offset: 1, color: 'rgba(18,6,10,0)' },
        ],
      });
      this.topFade.rect(0, L.y - 1, width, pictureH * L.scale * 0.1).fill(fade);
    }
    this.bokeh.children.forEach((light, i) => {
      const [fx, fy, size] = BOKEH[i];
      light.position.set(L.x + fx * pictureW * L.scale, L.y + fy * pictureH * L.scale);
      light.setSize(cw * 1.5 * size);
    });
    for (const side of ['player', 'banker'] as const) {
      const glow = this.glows?.[side];
      glow?.position.set(L.hands[side].x, L.hands[side].y);
      glow?.setSize(cw * 5.2, cw * 3.4);

      const total = this.totals?.[side];
      if (total) {
        const r = Math.max(11, cw * 0.27);
        total.disc
          .clear()
          .circle(0, 0, r)
          .fill({ color: THEME.ink, alpha: 0.86 })
          .stroke({ width: Math.max(1.5, r * 0.12), color: SIDE_COLOR[side] });
        total.text.scale.set((r * 1.15) / 64);
        total.badge.position.set(L.totals[side].x, L.totals[side].y + r * 0.6);
      }
    }
    for (const [slot, card] of this.cards) this.place(card, L.slots[slot]);
    this.placeRibbon();
    this.particles.resize(width, height);
    this.banner.position.set(width / 2, this.clearAbove() * 0.58);
    this.banner.scale.set(this.bannerScale());
  }

  /** The height of the picture above the cards and the ribbon: where the win banner goes, so it never covers a card. */
  private clearAbove() {
    const top = Math.min(...this.layout.slots.p1.map((p) => p.y));
    return Math.max(60, top - this.layout.cardWidth * 1.05);
  }

  private bannerScale() {
    // The coin sits on top of the panel and needs about a third of its height again.
    return Math.min(1, (this.app.screen.width * 0.86) / BANNER_W, (this.clearAbove() * 0.66) / BANNER_H);
  }

  private shimmer() {
    this.bokeh.children.forEach((light, i) => {
      light.alpha = 0.1 + 0.09 * Math.sin(this.clock * (0.5 + (i % 4) * 0.23) + i * 1.9);
    });
  }

  // ---------- cards ----------

  private place(card: TableCard, quad: Quad, lift = 0) {
    const [a, b, c, d] = quad;
    card.mesh.setCorners(a.x, a.y, b.x, b.y, c.x, c.y, d.x, d.y);
    // The shadow slides away from the card as it leaves the felt.
    const cw = this.layout.cardWidth;
    const [sa, sb, sc, sd] = shiftQuad(quad, cw * (0.03 + lift * 0.2), cw * (0.05 + lift * 0.5));
    card.shadow.setCorners(sa.x, sa.y, sb.x, sb.y, sc.x, sc.y, sd.x, sd.y);
    card.shadow.alpha = 0.75 - lift * 0.4;
  }

  /** A card's face for its place: the sideways twin where the card lies across. */
  private faceOf(slot: SlotName, card: Card) {
    return this.layout.sideways[slot] ? this.atlas.sidewaysFaces[card] : this.atlas.faces[card];
  }

  private backOf(slot: SlotName) {
    return this.layout.sideways[slot] ? this.atlas.sidewaysBack : this.atlas.back;
  }

  private addCard(slot: SlotName, card: Card, faceUp: boolean): TableCard {
    this.removeCard(slot);
    // 6 × 6 vertices: enough for a card this size, and under the 100-vertex limit for batching.
    const mesh = new PerspectiveMesh({ texture: faceUp ? this.faceOf(slot, card) : this.backOf(slot), verticesX: 6, verticesY: 6 });
    const shadow = new PerspectiveMesh({ texture: this.atlas.shadow, verticesX: 2, verticesY: 2 });
    this.shadowLayer.addChild(shadow);
    this.cardLayer.addChild(mesh);
    const entry: TableCard = { card, faceUp, mesh, shadow };
    this.cards.set(slot, entry);
    return entry;
  }

  private removeCard(slot: SlotName) {
    const old = this.cards.get(slot);
    if (!old) return;
    gsap.killTweensOf(old);
    old.mesh.destroy();
    old.shadow.destroy();
    this.cards.delete(slot);
  }

  /**
   * Deal a card face down from the shoe to its place.
   * @param instant put it there without the flight (used when the game is catching up)
   */
  async dealCard(slot: SlotName, card: Card, instant = false): Promise<void> {
    if (!this.built) return;
    const entry = this.addCard(slot, card, false);
    const to = () => this.layout.slots[slot];
    if (instant) {
      this.place(entry, to());
      return;
    }
    // It leaves the shoe upright and turns on the way; the sideways back goes on as it lands.
    entry.mesh.texture = this.atlas.back;
    this.cb.onCue?.('deal');
    const flight = { t: 0 };
    this.place(entry, this.layout.shoe);
    await gsap.to(flight, {
      t: 1,
      duration: DEAL_SECONDS,
      ease: 'power2.out',
      onUpdate: () => {
        if (this.cards.get(slot) !== entry) return;
        // The layout is read every frame, so a resize in mid-flight still lands on the box.
        const lift = Math.sin(flight.t * Math.PI);
        this.place(entry, shiftQuad(mixQuad(this.layout.shoe, to(), flight.t), 0, -lift * this.layout.cardWidth * 0.35), lift);
      },
    });
    if (this.cards.get(slot) === entry && !entry.faceUp) entry.mesh.texture = this.backOf(slot);
  }

  /** Turn a card on the table face up. */
  async flipCard(slot: SlotName, instant = false): Promise<void> {
    const entry = this.cards.get(slot);
    if (!entry || entry.faceUp) return;
    entry.faceUp = true;
    if (instant) {
      entry.mesh.texture = this.faceOf(slot, entry.card);
      this.place(entry, this.layout.slots[slot]);
      return;
    }
    this.cb.onCue?.('flip');
    const turn = { open: 1 };
    const draw = () => {
      if (this.cards.get(slot) !== entry) return;
      const lift = 1 - Math.abs(turn.open);
      this.place(entry, shiftQuad(turnQuad(this.layout.slots[slot], turn.open), 0, -lift * this.layout.cardWidth * 0.18), lift * 0.6);
    };
    await gsap.to(turn, { open: 0, duration: FLIP_SECONDS * 0.45, ease: 'power2.in', onUpdate: draw });
    if (this.cards.get(slot) !== entry) return;
    entry.mesh.texture = this.faceOf(slot, entry.card);
    await gsap.to(turn, { open: 1, duration: FLIP_SECONDS * 0.55, ease: 'power2.out', onUpdate: draw });
  }

  /** Put a whole coup on the table face up, with no animation. For a player who joins when the cards are already out. */
  setTable(player: readonly Card[], banker: readonly Card[]) {
    if (!this.built) return;
    this.clearNow();
    const put = (side: Side, cards: readonly Card[]) =>
      cards.forEach((card, i) => {
        const slot = SLOTS_OF[side][i];
        this.place(this.addCard(slot, card, true), this.layout.slots[slot]);
      });
    put('player', player);
    put('banker', banker);
  }

  /** Show a hand's total next to it, or hide it with `null`. */
  showTotal(side: Side, total: number | null) {
    const entry = this.totals?.[side];
    if (!entry) return;
    if (total === null) {
      entry.badge.visible = false;
      return;
    }
    entry.text.text = String(total);
    if (!entry.badge.visible) {
      entry.badge.visible = true;
      gsap.fromTo(entry.badge, { alpha: 0 }, { alpha: 1, duration: 0.2 });
    }
  }

  /** Sweep the cards into the discard tray and reset the table for a new round. */
  async clearTable(): Promise<void> {
    if (!this.built) return;
    this.hideResult();
    this.banner.hide();
    this.showTotal('player', null);
    this.showTotal('banker', null);
    const leaving = [...this.cards.entries()];
    this.cards.clear();
    await Promise.all(
      leaving.map(([slot, entry], i) => {
        const sweep = { t: 0 };
        const from = this.layout.slots[slot];
        return gsap.to(sweep, {
          t: 1,
          duration: 0.34,
          delay: i * 0.04,
          ease: 'power2.in',
          onUpdate: () => {
            this.place(entry, mixQuad(from, this.layout.discard, sweep.t));
            entry.mesh.alpha = 1 - sweep.t * sweep.t;
          },
          onComplete: () => {
            entry.mesh.destroy();
            entry.shadow.destroy();
          },
        });
      }),
    );
  }

  private clearNow() {
    for (const slot of [...this.cards.keys()]) this.removeCard(slot);
    this.hideResult();
    this.showTotal('player', null);
    this.showTotal('banker', null);
  }

  // ---------- squeeze ----------

  /**
   * Bring cards up close to be squeezed, then put them back on the table face up.
   *
   * The window is fixed: whatever the player does, this resolves within `ms`, because every
   * player at the table sees the same hand on the same clock. Cards the player has not opened
   * near the end are opened for them.
   *
   * @param side whose hand it is, for the title
   * @param entries the cards, already lying face down in their places
   * @param interactive true if this player squeezes; false if they watch the dealer do it
   * @param ms the length of the window
   * @param onReveal called as each card is opened, so its total can be shown
   */
  async squeeze(
    side: Side,
    entries: readonly SqueezeEntry[],
    interactive: boolean,
    ms: number,
    onReveal?: (slot: SlotName) => void,
  ): Promise<void> {
    if (!this.built || entries.length === 0) return;
    const seconds = ms / 1000;
    // No time for a squeeze (the game is catching up): turn the cards over where they lie.
    if (seconds < SQUEEZE_RESERVE + 0.6) {
      for (const { slot } of entries) {
        await this.flipCard(slot, seconds < 0.4);
        onReveal?.(slot);
      }
      return;
    }

    const { width, height } = this.app.screen;
    const cardWidth = Math.min((width * 0.8) / (entries.length * 1.12), (height * 0.62) / 1.4, 300);
    const texturePx = this.quality === 'high' ? 420 : 260;
    this.squeezeBack ??= squeezeBackTexture(texturePx);

    const dim = new Graphics().rect(0, 0, width, height).fill({ color: THEME.ink, alpha: 0.74 });
    dim.eventMode = 'static'; // swallow taps on the table underneath
    const hint = new Text({
      text: interactive ? `Your ${SIDE_NAME[side]} hand. Drag any edge to peel a card.` : `The dealer squeezes the ${SIDE_NAME[side]} hand`,
      style: { fontFamily: FONT_UI, fontWeight: '700', fontSize: Math.max(11, Math.min(16, height * 0.042)), fill: THEME.ivory },
    });
    hint.anchor.set(0.5);
    hint.position.set(width / 2, height * 0.925);
    const timer = new Graphics().rect(-width * 0.2, 0, width * 0.4, 3).fill(SIDE_COLOR[side]);
    timer.position.set(width / 2, height * 0.975);
    this.overlay.removeChildren();
    this.overlay.addChild(dim, hint, timer);

    const faces: Texture[] = [];
    const cards = entries.map(({ card }, i) => {
      const face = squeezeFaceTexture(card, texturePx);
      faces.push(face);
      const squeeze = new SqueezeCard(this.squeezeBack ?? face, face, cardWidth, interactive);
      squeeze.position.set(width / 2 + (i - (entries.length - 1) / 2) * cardWidth * 1.12, height * 0.49);
      let lastCreak = 0;
      squeeze.onPeel = (fraction) => {
        // a creak for every 4% of the card lifted, in either direction
        const step = Math.round(fraction * 25);
        if (step !== lastCreak) this.cb.onCue?.('peel');
        lastCreak = step;
      };
      this.overlay.addChild(squeeze);
      return squeeze;
    });

    this.overlay.visible = true;
    this.overlay.alpha = 0;
    gsap.to(this.overlay, { alpha: 1, duration: 0.22 });
    gsap.fromTo(timer.scale, { x: 1 }, { x: 0, duration: seconds, ease: 'none' });

    let open = 0;
    const allOpen = Promise.all(
      cards.map((squeeze, i) =>
        squeeze.revealed.then(() => {
          open++;
          this.cb.onCue?.('reveal');
          void this.flipCard(entries[i].slot, true);
          onReveal?.(entries[i].slot);
        }),
      ),
    );

    const usable = seconds - SQUEEZE_RESERVE;
    if (interactive) {
      // Whatever is still shut near the end, the dealer opens.
      gsap.delayedCall(usable, () => cards.forEach((squeeze) => squeeze.autoPeel(0.5, false)));
    } else {
      const each = Math.min(2.4, (usable - 0.3) / cards.length);
      cards.forEach((squeeze, i) => {
        gsap.delayedCall(0.35 + i * each, () => squeeze.autoPeel(each * 0.92, each > 1.2));
      });
    }

    await allOpen;
    await wait(Math.min(SQUEEZE_HOLD, open > 0 ? SQUEEZE_HOLD : 0));
    await gsap.to(this.overlay, { alpha: 0, duration: 0.22 });
    gsap.killTweensOf(timer.scale);
    this.overlay.visible = false;
    this.overlay.removeChildren().forEach((child) => child.destroy({ children: true }));
    faces.forEach((face) => face.destroy(true));
  }

  // ---------- result and wins ----------

  /** Light up the winning hand (both, for a tie) and put the result in words above the cards. */
  showResult(winner: Winner, playerTotal: number, bankerTotal: number) {
    if (!this.glows || !this.ribbon) return;
    this.showTotal('player', playerTotal);
    this.showTotal('banker', bankerTotal);
    for (const side of ['player', 'banker'] as const) {
      const glow = this.glows[side];
      const lit = winner === 'tie' || winner === side;
      glow.tint = SIDE_COLOR[winner];
      gsap.killTweensOf(glow);
      if (!lit) glow.alpha = 0;
      else if (this.calm) glow.alpha = 0.4;
      else gsap.fromTo(glow, { alpha: 0 }, { alpha: 0.55, duration: 0.5, ease: 'sine.inOut', yoyo: true, repeat: -1, repeatDelay: 0.1 });
      // The losing hand steps back.
      for (const slot of SLOTS_OF[side]) {
        const card = this.cards.get(slot);
        if (card) gsap.to(card.mesh, { alpha: lit ? 1 : 0.5, duration: 0.3 });
      }
    }
    this.ribbon.text = winner === 'tie' ? 'Tie' : `${SIDE_NAME[winner]} wins`;
    this.ribbon.style.fill = SIDE_COLOR[winner];
    this.ribbon.visible = true;
    this.ribbon.label = winner;
    this.placeRibbon();
    gsap.fromTo(this.ribbon, { alpha: 0 }, { alpha: 1, duration: 0.25 });
    if (this.quality === 'high' && !this.calm) {
      const at = winner === 'tie' ? { x: this.app.screen.width / 2, y: this.layout.hands.player.y } : this.layout.hands[winner];
      this.particles.burst(at.x, at.y, {
        kind: 'spark',
        count: 26,
        speed: this.layout.cardWidth * 4,
        tint: SIDE_COLOR[winner],
        scale: 0.7,
      });
    }
  }

  private placeRibbon() {
    const ribbon = this.ribbon;
    if (!ribbon?.visible) return;
    const L = this.layout;
    const winner = ribbon.label as Winner;
    const x = winner === 'tie' ? this.app.screen.width / 2 : L.hands[winner].x;
    const top = Math.min(...L.slots.p1.map((p) => p.y));
    ribbon.scale.set(Math.max(0.3, Math.min(1, (L.cardWidth * 0.5) / 40)));
    ribbon.position.set(x, top - L.cardWidth * 0.62);
  }

  private hideResult() {
    if (!this.glows || !this.ribbon) return;
    for (const glow of Object.values(this.glows)) {
      gsap.killTweensOf(glow);
      glow.alpha = 0;
    }
    this.ribbon.visible = false;
  }

  /**
   * Show the win banner and count up to `amount` cents. Resolves when the count is done.
   * Only ever called for a return above the round's stake (see game/winTier.ts).
   */
  celebrate(amount: Cents, title: string, detail: string, big: boolean): Promise<void> {
    if (!this.built) return Promise.resolve();
    if (!this.calm) {
      const speed = Math.max(220, this.app.screen.height * 0.8);
      this.particles.burst(this.app.screen.width / 2, this.banner.y, { kind: 'coin', count: big ? 34 : 14, speed, gravity: 900, up: true });
      if (big) this.particles.shower(this.quality === 'high' ? 70 : 24);
    }
    return this.banner.show(amount, title, detail, this.bannerScale(), () => this.cb.onCue?.('tick'));
  }

  /** Take the win banner down. */
  hideBanner() {
    this.banner.hide();
  }

  /** Numbers for the debug hook and the automated checks. */
  stats() {
    return {
      fps: this.fps,
      cards: this.cards.size,
      squeezing: this.overlay.visible,
      width: this.app.screen.width,
      height: this.app.screen.height,
    };
  }
}
