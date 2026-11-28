/** Textures and fonts generated once at start-up. */
import { BitmapFont, Graphics, Rectangle, type Renderer, Texture } from 'pixi.js';
import type { ParticleTextures } from './Particles';
import { BITMAP_FONT, FONT_DISPLAY } from './theme';

/** One atlas for every particle, so a single ParticleContainer draws all of them. */
export function createParticleTextures(renderer: Renderer): ParticleTextures {
  const art = new Graphics();
  // coin (0..32)
  art.circle(16, 16, 15).fill(0xffc24a).stroke({ width: 2, color: 0xfff3d6, alignment: 1 });
  art.circle(16, 16, 9).stroke({ width: 2, color: 0xc98a1e });
  // shard (32..64): a splinter
  art.poly([48, 1, 56, 18, 48, 31, 41, 16]).fill(0xffffff);
  // spark (64..96): a soft four-point star
  art.star(80, 16, 4, 15, 3.5).fill(0xffffff);
  art.circle(80, 16, 4).fill(0xffffff);
  const sheet = renderer.generateTexture({ target: art, resolution: 2, antialias: true, frame: new Rectangle(0, 0, 96, 32) });
  art.destroy();
  const frame = (x: number) => new Texture({ source: sheet.source, frame: new Rectangle(x, 0, 32, 32) });
  return { coin: frame(0), shard: frame(32), spark: frame(64) };
}

/** A soft round glow, white, for tinting and adding over whatever should shine. */
export function createGlowTexture(): Texture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return Texture.WHITE;
  const gradient = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gradient.addColorStop(0, 'rgba(255,255,255,0.9)');
  gradient.addColorStop(0.35, 'rgba(255,255,255,0.35)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);
  return Texture.from(canvas);
}

/** Build the glyph atlas for every number that changes on screen, so the first one does not hitch. */
export function installBitmapFont() {
  BitmapFont.install({
    name: BITMAP_FONT,
    style: { fontFamily: FONT_DISPLAY, fontWeight: '700', fontSize: 64, fill: 0xffffff },
    chars: [['0', '9'], '.,+- '],
    resolution: 2,
  });
}
