/**
 * The playing cards, drawn in code on a 2D canvas and uploaded as textures. No image files.
 *
 * There are two faces for every card, for two jobs:
 *  - The table face is read from across the table, small and foreshortened, so it is a jumbo
 *    index: one big rank and one big suit.
 *  - The squeeze face is a traditional pip card with no index in the corners. That is what
 *    makes a squeeze work: peeling an edge shows a row of pips, or the frame of a court card,
 *    and the player reads the card from how many there are before the whole face is out.
 *
 * All 52 table faces and the back share one canvas, so they are one GPU texture and every card
 * on the table batches into the same draw call.
 */
import { Rectangle, Texture } from 'pixi.js';
import { type Card, type Suit, isRed, rankIndex, rankOf, suitOf } from '../engine/cards';
import { CARD_INK, FONT_DISPLAY } from './theme';

type Ctx = CanvasRenderingContext2D;

/** A card is 1 wide by 1.4 tall, on the table and in every texture. */
export const CARD_RATIO = 1.4;

function roundedRect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Suit shapes as paths in a box from −1 to 1. Drawn, not typed, because "♥" becomes an emoji on some phones. */
const SUIT_PATHS: Record<Suit, (ctx: Ctx) => void> = {
  hearts(ctx) {
    ctx.moveTo(0, 0.95);
    ctx.bezierCurveTo(-0.3, 0.55, -1, 0.25, -1, -0.35);
    ctx.bezierCurveTo(-1, -0.95, -0.2, -1.05, 0, -0.5);
    ctx.bezierCurveTo(0.2, -1.05, 1, -0.95, 1, -0.35);
    ctx.bezierCurveTo(1, 0.25, 0.3, 0.55, 0, 0.95);
  },
  diamonds(ctx) {
    ctx.moveTo(0, -1);
    ctx.lineTo(0.74, 0);
    ctx.lineTo(0, 1);
    ctx.lineTo(-0.74, 0);
  },
  spades(ctx) {
    ctx.moveTo(0, -0.98);
    ctx.bezierCurveTo(0.3, -0.55, 1, -0.2, 1, 0.32);
    ctx.bezierCurveTo(1, 0.8, 0.25, 0.85, 0.06, 0.42);
    ctx.lineTo(0.34, 0.98);
    ctx.lineTo(-0.34, 0.98);
    ctx.lineTo(-0.06, 0.42);
    ctx.bezierCurveTo(-0.25, 0.85, -1, 0.8, -1, 0.32);
    ctx.bezierCurveTo(-1, -0.2, -0.3, -0.55, 0, -0.98);
  },
  clubs(ctx) {
    for (const [x, y] of [
      [0, -0.5],
      [-0.52, 0.14],
      [0.52, 0.14],
    ]) {
      ctx.moveTo(x + 0.45, y);
      ctx.arc(x, y, 0.45, 0, Math.PI * 2);
    }
    ctx.moveTo(0.26, 0);
    ctx.arc(0, 0, 0.26, 0, Math.PI * 2);
    ctx.moveTo(0, 0.1);
    ctx.lineTo(0.32, 0.98);
    ctx.lineTo(-0.32, 0.98);
    ctx.closePath();
  },
};

/** One suit symbol, `size` pixels tall, centred on (cx, cy). `flipped` turns it upside down, as on the lower half of a card. */
function pip(ctx: Ctx, suit: Suit, cx: number, cy: number, size: number, flipped = false) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(size / 2, (size / 2) * (flipped ? -1 : 1));
  ctx.beginPath();
  SUIT_PATHS[suit](ctx);
  ctx.fill();
  ctx.restore();
}

function paper(ctx: Ctx, x: number, y: number, w: number, h: number) {
  roundedRect(ctx, x + 1, y + 1, w - 2, h - 2, w * 0.075);
  ctx.fillStyle = CARD_INK.paper;
  ctx.fill();
  ctx.lineWidth = Math.max(1, w * 0.012);
  ctx.strokeStyle = 'rgba(0,0,0,0.22)';
  ctx.stroke();
}

/** The table face: a big rank over a big suit. */
function drawTableFace(ctx: Ctx, x: number, y: number, w: number, h: number, card: Card) {
  paper(ctx, x, y, w, h);
  const rank = rankOf(card);
  ctx.fillStyle = isRed(card) ? CARD_INK.red : CARD_INK.black;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `800 ${w * (rank === '10' ? 0.46 : 0.56)}px "${FONT_DISPLAY}", sans-serif`;
  ctx.fillText(rank, x + w / 2, y + h * 0.31);
  pip(ctx, suitOf(card), x + w / 2, y + h * 0.71, h * 0.36);
}

/** Pip positions per rank (ace to ten), as [column, row]: column 0 left, 1 centre, 2 right; row is a fraction of the height. */
const PIPS: readonly (readonly (readonly [number, number])[])[] = [
  [[1, 0.5]],
  [
    [1, 0.17],
    [1, 0.83],
  ],
  [
    [1, 0.17],
    [1, 0.5],
    [1, 0.83],
  ],
  [
    [0, 0.17],
    [2, 0.17],
    [0, 0.83],
    [2, 0.83],
  ],
  [
    [0, 0.17],
    [2, 0.17],
    [1, 0.5],
    [0, 0.83],
    [2, 0.83],
  ],
  [
    [0, 0.17],
    [2, 0.17],
    [0, 0.5],
    [2, 0.5],
    [0, 0.83],
    [2, 0.83],
  ],
  [
    [0, 0.17],
    [2, 0.17],
    [1, 0.335],
    [0, 0.5],
    [2, 0.5],
    [0, 0.83],
    [2, 0.83],
  ],
  [
    [0, 0.17],
    [2, 0.17],
    [1, 0.335],
    [0, 0.5],
    [2, 0.5],
    [1, 0.665],
    [0, 0.83],
    [2, 0.83],
  ],
  [
    [0, 0.17],
    [2, 0.17],
    [0, 0.39],
    [2, 0.39],
    [1, 0.5],
    [0, 0.61],
    [2, 0.61],
    [0, 0.83],
    [2, 0.83],
  ],
  [
    [0, 0.17],
    [2, 0.17],
    [1, 0.28],
    [0, 0.39],
    [2, 0.39],
    [0, 0.61],
    [2, 0.61],
    [1, 0.72],
    [0, 0.83],
    [2, 0.83],
  ],
];
const PIP_COLUMNS = [0.26, 0.5, 0.74];

/** The squeeze face: pips only for ace to ten, a framed letter for the court cards, no corner index. */
function drawSqueezeFace(ctx: Ctx, x: number, y: number, w: number, h: number, card: Card) {
  paper(ctx, x, y, w, h);
  const suit = suitOf(card);
  const ink = isRed(card) ? CARD_INK.red : CARD_INK.black;
  ctx.fillStyle = ink;
  const rank = rankIndex(card);

  if (rank < 10) {
    const size = rank === 0 ? h * 0.3 : h * 0.15;
    for (const [column, row] of PIPS[rank]) pip(ctx, suit, x + w * PIP_COLUMNS[column], y + h * row, size, row > 0.5);
    return;
  }
  // A court card is known in a squeeze by its frame ("paint") reaching almost to the edge.
  const fx = x + w * 0.13;
  const fy = y + h * 0.1;
  const fw = w * 0.74;
  const fh = h * 0.8;
  ctx.globalAlpha = 0.1;
  ctx.fillRect(fx, fy, fw, fh);
  ctx.globalAlpha = 1;
  ctx.lineWidth = w * 0.022;
  ctx.strokeStyle = ink;
  ctx.strokeRect(fx, fy, fw, fh);
  ctx.lineWidth = w * 0.008;
  ctx.strokeRect(fx + w * 0.035, fy + w * 0.035, fw - w * 0.07, fh - w * 0.07);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `800 ${w * 0.5}px "${FONT_DISPLAY}", sans-serif`;
  ctx.fillText(rankOf(card), x + w / 2, y + h * 0.5);
  pip(ctx, suit, fx + w * 0.13, fy + w * 0.14, h * 0.11);
  pip(ctx, suit, fx + fw - w * 0.13, fy + fh - w * 0.14, h * 0.11, true);
}

function drawBack(ctx: Ctx, x: number, y: number, w: number, h: number) {
  roundedRect(ctx, x + 1, y + 1, w - 2, h - 2, w * 0.075);
  ctx.fillStyle = CARD_INK.paper;
  ctx.fill();
  const m = w * 0.06;
  roundedRect(ctx, x + m, y + m, w - m * 2, h - m * 2, w * 0.04);
  ctx.fillStyle = CARD_INK.back;
  ctx.fill();
  // a lattice of diagonal lines, clipped to the coloured panel
  ctx.save();
  ctx.clip();
  ctx.strokeStyle = CARD_INK.backLine;
  ctx.globalAlpha = 0.38;
  ctx.lineWidth = Math.max(1, w * 0.008);
  const step = w * 0.11;
  ctx.beginPath();
  for (let d = -h; d < w + h; d += step) {
    ctx.moveTo(x + d, y);
    ctx.lineTo(x + d + h, y + h);
    ctx.moveTo(x + d + h, y);
    ctx.lineTo(x + d, y + h);
  }
  ctx.stroke();
  ctx.restore();
  ctx.lineWidth = w * 0.014;
  ctx.strokeStyle = CARD_INK.backLine;
  roundedRect(ctx, x + m * 1.7, y + m * 1.7, w - m * 3.4, h - m * 3.4, w * 0.03);
  ctx.stroke();
  // the house mark
  ctx.fillStyle = CARD_INK.back;
  ctx.beginPath();
  ctx.arc(x + w / 2, y + h / 2, w * 0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = CARD_INK.backLine;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `800 ${w * 0.22}px "${FONT_DISPLAY}", sans-serif`;
  ctx.fillText('V', x + w / 2, y + h * 0.508);
}

function canvasOf(width: number, height: number): { canvas: HTMLCanvasElement; ctx: Ctx } {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('This browser cannot draw the cards: no 2D canvas');
  return { canvas, ctx };
}

/** Every table face, the back and a soft shadow, as frames of one texture. */
export interface CardAtlas {
  /** Indexed by card, 0 to 51. */
  faces: Texture[];
  back: Texture;
  /** A blurred dark card shape, drawn under each card. In the same texture so it batches with them. */
  shadow: Texture;
  destroy(): void;
}

const ATLAS_COLUMNS = 9;

/**
 * Draw all 52 table faces and the back into one canvas. `cellWidth` is the width of one card in
 * texture pixels: 192 gives a 1728 × 1620 atlas (11 MB on the GPU), 96 a quarter of that.
 * The display font must be loaded before this is called.
 */
export function buildCardAtlas(cellWidth: number): CardAtlas {
  const w = cellWidth;
  const h = Math.round(cellWidth * CARD_RATIO);
  const cells = 54;
  const { canvas, ctx } = canvasOf(ATLAS_COLUMNS * w, Math.ceil(cells / ATLAS_COLUMNS) * h);
  const origin = (i: number) => ({ x: (i % ATLAS_COLUMNS) * w, y: Math.floor(i / ATLAS_COLUMNS) * h });
  for (let card = 0; card < 52; card++) {
    const { x, y } = origin(card);
    drawTableFace(ctx, x, y, w, h, card);
  }
  const backAt = origin(52);
  drawBack(ctx, backAt.x, backAt.y, w, h);
  const shadowAt = origin(53);
  ctx.save();
  ctx.filter = `blur(${w * 0.06}px)`;
  ctx.fillStyle = 'rgba(0,0,0,0.6)';
  roundedRect(ctx, shadowAt.x + w * 0.14, shadowAt.y + w * 0.14, w * 0.72, h - w * 0.28, w * 0.07);
  ctx.fill();
  ctx.restore();

  const sheet = Texture.from(canvas);
  const frame = (i: number) => new Texture({ source: sheet.source, frame: new Rectangle(origin(i).x, origin(i).y, w, h) });
  return {
    faces: Array.from({ length: 52 }, (_, card) => frame(card)),
    back: frame(52),
    shadow: frame(53),
    destroy: () => sheet.destroy(true),
  };
}

/** A close-up squeeze face on its own texture. The caller destroys it (`texture.destroy(true)`) when the squeeze is over. */
export function squeezeFaceTexture(card: Card, width: number): Texture {
  const height = Math.round(width * CARD_RATIO);
  const { canvas, ctx } = canvasOf(width, height);
  drawSqueezeFace(ctx, 0, 0, width, height, card);
  return Texture.from(canvas);
}

/** A close-up card back on its own texture. One is enough for every squeeze. */
export function squeezeBackTexture(width: number): Texture {
  const height = Math.round(width * CARD_RATIO);
  const { canvas, ctx } = canvasOf(width, height);
  drawBack(ctx, 0, 0, width, height);
  return Texture.from(canvas);
}
