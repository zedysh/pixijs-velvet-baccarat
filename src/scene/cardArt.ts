/**
 * The playing cards, drawn in code on a 2D canvas and uploaded as textures. No image files.
 *
 * There are two faces for every card, for two jobs:
 *  - The table face is read from across the table, small and foreshortened, so it is a jumbo
 *    index: one big rank and one big suit. Each also has a sideways twin for the third card,
 *    which lies across its place, so it still reads the right way up.
 *  - The squeeze face is a full card: rank and suit in two corners, pips for ace to ten and a
 *    gold-framed panel for the court cards. Peeling an edge shows a row of pips, a corner
 *    index or the frame of a court card, and the player reads the card as it comes out.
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

const isCourt = (card: Card) => rankIndex(card) >= 10;
const inkOf = (card: Card) => (isRed(card) ? CARD_INK.red : CARD_INK.black);
/** Court cards and aces wear a little gold, as the house's own cards would. */
const GOLD = '#b8913f';

/**
 * The jumbo index used on the table: one big rank and one big suit, centred in a box of
 * `bw` × `bh` whose top left is (bx, by). Upright for a portrait box, side by side for a
 * landscape one.
 */
function jumboIndex(ctx: Ctx, bx: number, by: number, bw: number, bh: number, card: Card) {
  const rank = rankOf(card);
  ctx.fillStyle = inkOf(card);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (bh >= bw) {
    ctx.font = `800 ${bw * (rank === '10' ? 0.46 : 0.56)}px "${FONT_DISPLAY}", sans-serif`;
    ctx.fillText(rank, bx + bw / 2, by + bh * 0.31);
    pip(ctx, suitOf(card), bx + bw / 2, by + bh * 0.71, bh * 0.36);
  } else {
    ctx.font = `800 ${bh * (rank === '10' ? 0.4 : 0.5)}px "${FONT_DISPLAY}", sans-serif`;
    ctx.fillText(rank, bx + bw * 0.3, by + bh * 0.52);
    pip(ctx, suitOf(card), bx + bw * 0.74, by + bh * 0.5, bh * 0.42);
  }
}

/** A thin inner frame: gold on court cards, so they read as "paint" even across the table. */
function tableFrame(ctx: Ctx, x: number, y: number, w: number, h: number, card: Card) {
  if (!isCourt(card)) return;
  const m = Math.min(w, h) * 0.07;
  roundedRect(ctx, x + m, y + m, w - m * 2, h - m * 2, Math.min(w, h) * 0.045);
  ctx.globalAlpha = 0.09;
  ctx.fillStyle = inkOf(card);
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.lineWidth = Math.max(1, Math.min(w, h) * 0.018);
  ctx.strokeStyle = GOLD;
  ctx.stroke();
}

/** The table face: a big rank over a big suit, readable from across the table. */
function drawTableFace(ctx: Ctx, x: number, y: number, w: number, h: number, card: Card) {
  paper(ctx, x, y, w, h);
  tableFrame(ctx, x, y, w, h, card);
  jumboIndex(ctx, x, y, w, h, card);
}

/**
 * The same face for a card lying sideways (the third card of a hand). The mesh lays the
 * texture on its side with its top towards the left of the screen, so the content is drawn
 * turned a quarter clockwise in the texture and comes out upright on the table.
 */
function drawSidewaysFace(ctx: Ctx, x: number, y: number, w: number, h: number, card: Card | null) {
  ctx.save();
  ctx.translate(x + w / 2, y + h / 2);
  ctx.rotate(Math.PI / 2);
  // Now a landscape card h wide and w tall, centred on the origin.
  if (card === null) drawBack(ctx, -h / 2, -w / 2, h, w);
  else {
    paper(ctx, -h / 2, -w / 2, h, w);
    tableFrame(ctx, -h / 2, -w / 2, h, w, card);
    jumboIndex(ctx, -h / 2, -w / 2, h, w, card);
  }
  ctx.restore();
}

/** Pip positions per rank (ace to ten), as [column, row]: column 0 left, 1 centre, 2 right; row is a fraction of the height. */
const PIPS: readonly (readonly (readonly [number, number])[])[] = [
  [[1, 0.5]],
  [
    [1, 0.2],
    [1, 0.8],
  ],
  [
    [1, 0.2],
    [1, 0.5],
    [1, 0.8],
  ],
  [
    [0, 0.2],
    [2, 0.2],
    [0, 0.8],
    [2, 0.8],
  ],
  [
    [0, 0.2],
    [2, 0.2],
    [1, 0.5],
    [0, 0.8],
    [2, 0.8],
  ],
  [
    [0, 0.2],
    [2, 0.2],
    [0, 0.5],
    [2, 0.5],
    [0, 0.8],
    [2, 0.8],
  ],
  [
    [0, 0.2],
    [2, 0.2],
    [1, 0.35],
    [0, 0.5],
    [2, 0.5],
    [0, 0.8],
    [2, 0.8],
  ],
  [
    [0, 0.2],
    [2, 0.2],
    [1, 0.35],
    [0, 0.5],
    [2, 0.5],
    [1, 0.65],
    [0, 0.8],
    [2, 0.8],
  ],
  [
    [0, 0.2],
    [2, 0.2],
    [0, 0.4],
    [2, 0.4],
    [1, 0.5],
    [0, 0.6],
    [2, 0.6],
    [0, 0.8],
    [2, 0.8],
  ],
  [
    [0, 0.2],
    [2, 0.2],
    [1, 0.3],
    [0, 0.4],
    [2, 0.4],
    [0, 0.6],
    [2, 0.6],
    [1, 0.7],
    [0, 0.8],
    [2, 0.8],
  ],
];
/** Kept clear of the corner indices. */
const PIP_COLUMNS = [0.32, 0.5, 0.68];

/** Rank over suit in the top left corner, as on any deck. Draw it again turned half round for the bottom right. */
function cornerIndex(ctx: Ctx, x: number, y: number, w: number, card: Card) {
  const rank = rankOf(card);
  ctx.fillStyle = inkOf(card);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `800 ${w * (rank === '10' ? 0.105 : 0.135)}px "${FONT_DISPLAY}", sans-serif`;
  const cx = x + w * 0.115;
  ctx.fillText(rank, cx, y + w * 0.135);
  pip(ctx, suitOf(card), cx, y + w * 0.29, w * 0.1);
}

/** A small crown, `size` wide, its base centred on (cx, cy). */
function crown(ctx: Ctx, cx: number, cy: number, size: number, points: number) {
  const half = size / 2;
  const top = cy - size * 0.55;
  ctx.beginPath();
  ctx.moveTo(cx - half, cy);
  for (let i = 0; i <= points * 2; i++) {
    const px = cx - half + (size * i) / (points * 2);
    ctx.lineTo(px, i % 2 === 0 ? top : cy - size * 0.22);
  }
  ctx.lineTo(cx + half, cy);
  ctx.closePath();
  ctx.fill();
  for (let i = 0; i <= points; i++) {
    ctx.beginPath();
    ctx.arc(cx - half + (size * i) / points, top - size * 0.04, size * 0.06, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillRect(cx - half, cy + size * 0.04, size, size * 0.1);
}

/** One half of a court card's panel: crown or star, the letter, the suit. Drawn twice, the second turned half round, so it reads either way up. */
function courtHalf(ctx: Ctx, cx: number, top: number, w: number, card: Card) {
  const rank = rankOf(card);
  ctx.fillStyle = GOLD;
  if (rank === 'J') pip(ctx, 'diamonds', cx, top + w * 0.07, w * 0.07);
  else crown(ctx, cx, top + w * 0.11, w * (rank === 'K' ? 0.18 : 0.15), rank === 'K' ? 3 : 2);
  ctx.fillStyle = inkOf(card);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `800 ${w * 0.26}px "${FONT_DISPLAY}", sans-serif`;
  ctx.fillText(rank, cx, top + w * 0.27);
  pip(ctx, suitOf(card), cx, top + w * 0.44, w * 0.1);
}

/** The squeeze face: a full card with corner indices, pips for ace to ten and a framed panel for the court cards. */
function drawSqueezeFace(ctx: Ctx, x: number, y: number, w: number, h: number, card: Card) {
  paper(ctx, x, y, w, h);
  const suit = suitOf(card);
  const ink = inkOf(card);
  const rank = rankIndex(card);

  // Both corners: top left upright, bottom right turned half round.
  cornerIndex(ctx, x, y, w, card);
  ctx.save();
  ctx.translate(x + w, y + h);
  ctx.rotate(Math.PI);
  cornerIndex(ctx, 0, 0, w, card);
  ctx.restore();

  ctx.fillStyle = ink;
  if (rank === 0) {
    // The ace: one big pip in a thin gold ring.
    ctx.beginPath();
    ctx.arc(x + w / 2, y + h / 2, w * 0.27, 0, Math.PI * 2);
    ctx.lineWidth = w * 0.008;
    ctx.strokeStyle = GOLD;
    ctx.stroke();
    pip(ctx, suit, x + w / 2, y + h / 2, w * 0.36);
    return;
  }
  if (rank < 10) {
    const size = w * 0.17;
    for (const [column, row] of PIPS[rank]) pip(ctx, suit, x + w * PIP_COLUMNS[column], y + h * row, size, row > 0.5);
    return;
  }

  // A court card: a gold-framed panel, the same picture in each half.
  const fx = x + w * 0.21;
  const fy = y + h * 0.075;
  const fw = w * 0.58;
  const fh = h * 0.85;
  roundedRect(ctx, fx, fy, fw, fh, w * 0.035);
  ctx.save();
  ctx.globalAlpha = 0.08;
  ctx.fill();
  ctx.restore();
  ctx.lineWidth = w * 0.014;
  ctx.strokeStyle = GOLD;
  ctx.stroke();
  roundedRect(ctx, fx + w * 0.025, fy + w * 0.025, fw - w * 0.05, fh - w * 0.05, w * 0.02);
  ctx.lineWidth = w * 0.005;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(fx + w * 0.06, fy + fh / 2);
  ctx.lineTo(fx + fw - w * 0.06, fy + fh / 2);
  ctx.stroke();
  courtHalf(ctx, x + w / 2, fy + w * 0.06, w, card);
  ctx.save();
  ctx.translate(x + w, y + h);
  ctx.rotate(Math.PI);
  courtHalf(ctx, w / 2, h - (fy - y) - fh + w * 0.06, w, card);
  ctx.restore();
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
  /** The same faces for a card lying sideways, top to the left of the screen (see drawSidewaysFace). */
  sidewaysFaces: Texture[];
  back: Texture;
  sidewaysBack: Texture;
  /** A blurred dark card shape, drawn under each card. In the same texture so it batches with them. */
  shadow: Texture;
  destroy(): void;
}

const ATLAS_COLUMNS = 12;

/**
 * Draw all 52 table faces, their sideways twins and both backs into one canvas. `cellWidth` is
 * the width of one card in texture pixels: 192 gives a 2304 × 2421 atlas (22 MB on the GPU), 96 a quarter of that.
 * The display font must be loaded before this is called.
 */
export function buildCardAtlas(cellWidth: number): CardAtlas {
  const w = cellWidth;
  const h = Math.round(cellWidth * CARD_RATIO);
  const cells = 107;
  const { canvas, ctx } = canvasOf(ATLAS_COLUMNS * w, Math.ceil(cells / ATLAS_COLUMNS) * h);
  const origin = (i: number) => ({ x: (i % ATLAS_COLUMNS) * w, y: Math.floor(i / ATLAS_COLUMNS) * h });
  for (let card = 0; card < 52; card++) {
    const { x, y } = origin(card);
    drawTableFace(ctx, x, y, w, h, card);
  }
  for (let card = 0; card < 52; card++) {
    const { x, y } = origin(52 + card);
    drawSidewaysFace(ctx, x, y, w, h, card);
  }
  const backAt = origin(104);
  drawBack(ctx, backAt.x, backAt.y, w, h);
  const sideBackAt = origin(105);
  drawSidewaysFace(ctx, sideBackAt.x, sideBackAt.y, w, h, null);
  const shadowAt = origin(106);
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
    sidewaysFaces: Array.from({ length: 52 }, (_, card) => frame(52 + card)),
    back: frame(104),
    sidewaysBack: frame(105),
    shadow: frame(106),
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
