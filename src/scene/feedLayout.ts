/**
 * Where the studio picture goes in the canvas, and where the card places printed on it end up.
 *
 * The picture is 3:2 and always fills the canvas from side to side. A wider canvas crops it
 * top and bottom, steered to keep the card row at a fixed height. A narrower canvas would have
 * to crop the sides, and the third-card places are out there, so it stops zooming at the
 * point where all six places still fit. The picture then sits on the bottom edge and the room
 * above it, which is black in the render, simply continues.
 *
 * Pure: the same size always gives the same layout, which is what the tests rely on.
 */
export interface Point {
  x: number;
  y: number;
}

/** Four corners in texture order: top left, top right, bottom right, bottom left. */
export type Quad = [Point, Point, Point, Point];

/** A point or corner as a fraction of the picture, as exported from the Blender camera. */
export type Fraction = readonly [x: number, y: number];

/** What blender/studio.py writes to layout.json. */
export interface StudioLayout {
  size: readonly [width: number, height: number];
  slots: Record<'p1' | 'p2' | 'p3' | 'b1' | 'b2' | 'b3', readonly Fraction[]>;
  shoe: readonly Fraction[];
  discard: readonly Fraction[];
  totals: { player: Fraction; banker: Fraction };
  hands: { player: Fraction; banker: Fraction };
  focus: Fraction;
}

export type SlotName = keyof StudioLayout['slots'];

/** The picture placed in a canvas. All values are CSS pixels of the canvas. */
export interface FeedLayout {
  width: number;
  height: number;
  /** Picture pixels to canvas pixels. */
  scale: number;
  /** Top left corner of the picture. `x` is never positive. `y` is positive when the picture is shorter than the canvas: that much room is left above it. */
  x: number;
  y: number;
  slots: Record<SlotName, Quad>;
  /** Places where the card lies across, as the third card does. Their quads always turn the card's top to the left. */
  sideways: Record<SlotName, boolean>;
  shoe: Quad;
  discard: Quad;
  totals: { player: Point; banker: Point };
  hands: { player: Point; banker: Point };
  /** Width of a card lying in a slot, measured along its top edge. Sizes text and effects. */
  cardWidth: number;
}

/** Where the card row sits in the canvas, as a fraction of its height, when the crop allows. */
const ROW_AT = 0.6;
/** Kept clear outside the outermost card places, as a fraction of the picture's width. */
const SIDE_MARGIN = 0.02;
/** Pixels kept clear above the shoe. */
const SHOE_MARGIN = 8;

export function computeFeedLayout(width: number, height: number, studio: StudioLayout): FeedLayout {
  const [pictureW, pictureH] = studio.size;
  // The widest the table gets in the picture: from the outer edge of one third-card place to the other.
  const edges = Object.values(studio.slots).flatMap((corners) => corners.map(([fx]) => fx));
  const span = Math.max(...edges) - Math.min(...edges) + 2 * SIDE_MARGIN;
  const cover = Math.max(width / pictureW, height / pictureH);
  const scale = Math.min(cover, width / (span * pictureW));
  const x = (width - pictureW * scale) / 2;

  let y: number;
  if (pictureH * scale <= height) {
    y = height - pictureH * scale; // shorter than the canvas: stand it on the bottom edge
  } else {
    // Steer the vertical crop so the cards land at ROW_AT, without showing past the picture's edge.
    const rowAt = height * ROW_AT - studio.focus[1] * pictureH * scale;
    // On a very wide canvas that would push the shoe off the top, and cards must be seen leaving it.
    const shoeTop = Math.min(...studio.shoe.map(([, fy]) => fy));
    const keepShoe = SHOE_MARGIN - shoeTop * pictureH * scale;
    y = Math.min(0, Math.max(height - pictureH * scale, rowAt, keepShoe));
  }

  const point = ([fx, fy]: Fraction): Point => ({ x: x + fx * pictureW * scale, y: y + fy * pictureH * scale });
  const quad = (corners: readonly Fraction[]): Quad => [point(corners[0]), point(corners[1]), point(corners[2]), point(corners[3])];
  const slots = Object.fromEntries(Object.entries(studio.slots).map(([name, corners]) => [name, leftUp(quad(corners))])) as Record<
    SlotName,
    Quad
  >;
  const sideways = Object.fromEntries(Object.entries(slots).map(([name, q]) => [name, isSideways(q)])) as Record<SlotName, boolean>;

  return {
    width,
    height,
    scale,
    x,
    y,
    slots,
    sideways,
    shoe: quad(studio.shoe),
    discard: quad(studio.discard),
    totals: { player: point(studio.totals.player), banker: point(studio.totals.banker) },
    hands: { player: point(studio.hands.player), banker: point(studio.hands.banker) },
    cardWidth: slots.p1[1].x - slots.p1[0].x,
  };
}

/** Which way the card's top edge faces on screen: from the middle of its bottom edge to the middle of its top edge. */
function upOf(q: Quad): Point {
  return { x: (q[0].x + q[1].x - q[2].x - q[3].x) / 2, y: (q[0].y + q[1].y - q[2].y - q[3].y) / 2 };
}

const isSideways = (q: Quad) => Math.abs(upOf(q).x) > Math.abs(upOf(q).y);

/**
 * A card lying across its place could face either side; the render exports the two third-card
 * places facing opposite ways. Turn every sideways quad so the card's top points left, so one
 * set of sideways faces (drawn a quarter turn round) reads upright in both places.
 */
export function leftUp(q: Quad): Quad {
  return isSideways(q) && upOf(q).x > 0 ? [q[2], q[3], q[0], q[1]] : q;
}

/** A quad part of the way from one to another, corner by corner. `t` runs from 0 to 1. */
export function mixQuad(from: Quad, to: Quad, t: number): Quad {
  const mix = (a: Point, b: Point): Point => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
  return [mix(from[0], to[0]), mix(from[1], to[1]), mix(from[2], to[2]), mix(from[3], to[3])];
}

/**
 * A quad squeezed towards the line through the middles of its top and bottom edges: what a
 * card looks like part of the way through being turned over. `open` is 1 for the full card and
 * close to 0 for edge-on. It never reaches 0: a quad with no width cannot be drawn in perspective.
 */
export function turnQuad(quad: Quad, open: number): Quad {
  const k = Math.max(0.04, Math.abs(open));
  const top = { x: (quad[0].x + quad[1].x) / 2, y: (quad[0].y + quad[1].y) / 2 };
  const bottom = { x: (quad[3].x + quad[2].x) / 2, y: (quad[3].y + quad[2].y) / 2 };
  const towards = (p: Point, centre: Point): Point => ({ x: centre.x + (p.x - centre.x) * k, y: centre.y + (p.y - centre.y) * k });
  return [towards(quad[0], top), towards(quad[1], top), towards(quad[2], bottom), towards(quad[3], bottom)];
}

/** Move a quad without changing its shape. */
export const shiftQuad = (quad: Quad, dx: number, dy: number): Quad => quad.map((p) => ({ x: p.x + dx, y: p.y + dy })) as Quad;
