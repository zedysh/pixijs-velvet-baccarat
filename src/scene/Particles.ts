// A pooled particle system for shards, sparks and coins: one ParticleContainer, one atlas, one
// draw call. Particles are recycled, so nothing is allocated while the game runs.
import { Container, Particle, ParticleContainer, Rectangle, type Texture } from 'pixi.js';
import gsap from 'gsap';

/** Frames of the one particle atlas. */
export interface ParticleTextures {
  coin: Texture;
  shard: Texture;
  spark: Texture;
}

interface Live {
  p: Particle;
  vx: number;
  vy: number;
  vr: number;
  g: number;
  drag: number;
  life: number;
  max: number;
  spin: boolean;
}

/**
 * Coins and sparks. One `ParticleContainer` and one atlas, so every particle on screen is a single draw call.
 * Particles are pooled and capped by `budget`; a burst that would exceed it is simply smaller.
 */
export class Particles extends Container {
  private pc: ParticleContainer<Particle>;
  private live: Live[] = [];
  private pool: Particle[] = [];
  budget = 420;

  constructor(
    private tex: ParticleTextures,
    private width_: number,
    private height_: number,
  ) {
    super();
    this.pc = new ParticleContainer<Particle>({
      texture: tex.coin,
      boundsArea: new Rectangle(0, 0, width_, height_),
      dynamicProperties: { position: true, rotation: true, vertex: true, color: true, uvs: true },
    });
    this.pc.blendMode = 'normal';
    this.addChild(this.pc);
    this.eventMode = 'none';
  }

  /** Tell the container the canvas size (CSS px). Its bounds are not computed from the particles. */
  resize(w: number, h: number) {
    this.width_ = w;
    this.height_ = h;
    this.pc.boundsArea = new Rectangle(0, 0, w, h);
  }

  private take(texture: Texture): Particle | null {
    if (this.live.length >= this.budget) return null;
    let p = this.pool.pop();
    if (!p) {
      p = new Particle({ texture, anchorX: 0.5, anchorY: 0.5 });
      this.pc.addParticle(p);
    }
    p.texture = texture;
    p.alpha = 1;
    return p;
  }

  burst(
    x: number,
    y: number,
    opts: { kind: 'shard' | 'spark' | 'coin'; count: number; speed: number; tint?: number; gravity?: number; scale?: number; up?: boolean },
  ) {
    const texture = this.tex[opts.kind];
    for (let i = 0; i < opts.count; i++) {
      const p = this.take(texture);
      if (!p) break;
      const a = opts.up ? -Math.PI / 2 + (Math.random() - 0.5) * 1.6 : Math.random() * Math.PI * 2;
      const v = opts.speed * (0.45 + Math.random() * 0.75);
      p.x = x;
      p.y = y;
      p.rotation = Math.random() * Math.PI * 2;
      const s = (opts.scale ?? 1) * (0.5 + Math.random() * 0.7);
      p.scaleX = s;
      p.scaleY = s;
      p.tint = opts.tint ?? 0xffffff;
      const max = 0.6 + Math.random() * (opts.kind === 'coin' ? 1.4 : 0.6);
      this.live.push({
        p,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v,
        vr: (Math.random() - 0.5) * 12,
        g: opts.gravity ?? 0,
        drag: opts.kind === 'spark' ? 2.5 : 0.6,
        life: 0,
        max,
        spin: opts.kind === 'coin',
      });
    }
  }

  /** Coins raining from the top of the screen for big wins. */
  shower(count: number) {
    for (let i = 0; i < count; i++) {
      gsap.delayedCall(Math.random() * 1.4, () => {
        this.burst(Math.random() * this.width_, -20, {
          kind: 'coin',
          count: 1,
          speed: 120,
          gravity: 900,
          scale: 0.9 + Math.random() * 0.6,
        });
      });
    }
  }

  /** Move every live particle by `dt` seconds and return the finished ones to the pool. */
  update(dt: number) {
    for (let i = this.live.length - 1; i >= 0; i--) {
      const l = this.live[i];
      l.life += dt;
      const p = l.p;
      l.vy += l.g * dt;
      l.vx *= 1 - l.drag * dt;
      l.vy *= 1 - l.drag * dt * 0.4;
      p.x += l.vx * dt;
      p.y += l.vy * dt;
      p.rotation += l.vr * dt;
      if (l.spin) p.scaleX = Math.abs(Math.cos(l.life * 9)) * p.scaleY; // coin flip
      const k = l.life / l.max;
      p.alpha = k < 0.7 ? 1 : Math.max(0, 1 - (k - 0.7) / 0.3);
      if (l.life >= l.max || p.y > this.height_ + 40) {
        p.alpha = 0;
        this.pool.push(p);
        this.live.splice(i, 1);
      }
    }
  }
}
