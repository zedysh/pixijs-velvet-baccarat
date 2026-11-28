/**
 * The geometry of peeling a card: pure functions, no PixiJS, so they can be tested with numbers.
 *
 * A face-down card lies centred on the origin. The player takes hold of a point on its edge and
 * drags it. The paper folds along a straight line: the perpendicular bisector of the segment
 * from where the point was to where it is now. Everything on the grabbed side of that line has
 * left the table and lies folded over, showing its other face; everything on the far side has
 * not moved.
 *
 * Coordinates are card-local pixels, x right and y down.
 */
export interface Pt {
  x: number;
  y: number;
}

/**
 * A fold line: a point on it and a unit normal. The normal points away from the grabbed point,
 * towards the part of the card that is still flat on the table.
 */
export interface Fold {
  mx: number;
  my: number;
  nx: number;
  ny: number;
}

/** A 2D affine transform in PixiJS's order: x' = a·x + c·y + tx, y' = b·x + d·y + ty. */
export interface Affine {
  a: number;
  b: number;
  c: number;
  d: number;
  tx: number;
  ty: number;
}

/** The fold made by dragging the point `grab` to `pointer`, or null if it has barely moved. */
export function foldFromDrag(grab: Pt, pointer: Pt): Fold | null {
  const dx = pointer.x - grab.x;
  const dy = pointer.y - grab.y;
  const length = Math.hypot(dx, dy);
  if (length < 0.5) return null;
  return { mx: (grab.x + pointer.x) / 2, my: (grab.y + pointer.y) / 2, nx: dx / length, ny: dy / length };
}

/** Signed distance from the fold line: positive on the flat side, negative on the lifted side. */
export const sideOf = (fold: Fold, p: Pt): number => (p.x - fold.mx) * fold.nx + (p.y - fold.my) * fold.ny;

/** The mirror image of a point in the fold line: where a point of the lifted paper comes down. */
export function reflect(fold: Fold, p: Pt): Pt {
  const distance = sideOf(fold, p);
  return { x: p.x - 2 * distance * fold.nx, y: p.y - 2 * distance * fold.ny };
}

/**
 * The transform that draws the folded-over paper.
 *
 * The card is face down, so seen from above its face is mirrored left to right. Folding the
 * paper over mirrors it again, in the fold line. Two mirrors make a rotation: the flap shows
 * the true face of the card, turned and moved, never a mirror image of it. This is that
 * rotation: mirror in the vertical axis first, then in the fold line.
 */
export function flapTransform(fold: Fold): Affine {
  const { nx, ny, mx, my } = fold;
  // Reflection in the fold line: R = I − 2·n·nᵀ, about the point m.
  const ra = 1 - 2 * nx * nx;
  const rb = -2 * nx * ny;
  const rd = 1 - 2 * ny * ny;
  const tx = mx - (ra * mx + rb * my);
  const ty = my - (rb * mx + rd * my);
  // Apply the left-right mirror first: it negates the first column.
  return { a: -ra, b: -rb, c: rb, d: rd, tx, ty };
}

/** Apply a transform to a point. */
export const apply = (t: Affine, p: Pt): Pt => ({ x: t.a * p.x + t.c * p.y + t.tx, y: t.b * p.x + t.d * p.y + t.ty });

/** The angle a transform turns things by, in radians. */
export const rotationOf = (t: Affine): number => Math.atan2(t.b, t.a);

/** The corners of a `width` × `height` rectangle centred on the origin, clockwise from top left. */
export const rectCorners = (width: number, height: number): Pt[] => [
  { x: -width / 2, y: -height / 2 },
  { x: width / 2, y: -height / 2 },
  { x: width / 2, y: height / 2 },
  { x: -width / 2, y: height / 2 },
];

/**
 * Cut a convex polygon with the fold line and keep one side of it (Sutherland–Hodgman, one
 * clip edge). `flat: true` keeps the part still on the table, `false` the part that was lifted.
 */
export function clip(polygon: readonly Pt[], fold: Fold, flat: boolean): Pt[] {
  const sign = flat ? 1 : -1;
  const out: Pt[] = [];
  for (let i = 0; i < polygon.length; i++) {
    const from = polygon[i];
    const to = polygon[(i + 1) % polygon.length];
    const a = sign * sideOf(fold, from);
    const b = sign * sideOf(fold, to);
    if (a >= 0) out.push(from);
    if (a >= 0 !== b >= 0) {
      const t = a / (a - b);
      out.push({ x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t });
    }
  }
  return out;
}

/** Area of a simple polygon (shoelace formula). */
export function area(polygon: readonly Pt[]): number {
  let twice = 0;
  for (let i = 0; i < polygon.length; i++) {
    const p = polygon[i];
    const q = polygon[(i + 1) % polygon.length];
    twice += p.x * q.y - q.x * p.y;
  }
  return Math.abs(twice) / 2;
}

/** How much of a `width` × `height` card the fold has lifted off the table: 0 (none) to 1 (all of it). */
export function liftedFraction(fold: Fold, width: number, height: number): number {
  return area(clip(rectCorners(width, height), fold, false)) / (width * height);
}

/** Where a card has been taken hold of. */
export interface Grab {
  /** The point of the card under the finger: on an edge, or exactly a corner. */
  point: Pt;
  /** A corner can be pulled in any direction across the card. An edge is rolled straight back. */
  kind: 'corner' | 'edge';
  /** Unit vectors pointing into the card from the grab point. An edge has one; a corner has one along each of its two edges. */
  inward: Pt[];
}

/** A touch this close to a corner, as a fraction of the card's width, takes the corner. */
const CORNER_ZONE = 0.3;

/**
 * Take hold of the card at the edge nearest to `p`: where a finger that lands on or near the
 * card grips it. Near a corner it is the corner itself.
 *
 * Why only edges and corners: a fold has to start from nothing. A point in the middle of an
 * edge dragged sideways, or any point dragged away from the card, would put the fold line
 * through the card at once and turn half of it over in the first pixel of movement. An edge
 * rolled straight back, or a corner pulled across the card, lifts a sliver first.
 */
export function grabAt(p: Pt, width: number, height: number): Grab {
  const hw = width / 2;
  const hh = height / 2;
  const x = Math.max(-hw, Math.min(hw, p.x));
  const y = Math.max(-hh, Math.min(hh, p.y));
  const zone = width * CORNER_ZONE;
  const nearX = hw - Math.abs(x) <= zone;
  const nearY = hh - Math.abs(y) <= zone;
  const sx = x < 0 ? -1 : 1;
  const sy = y < 0 ? -1 : 1;
  if (nearX && nearY) {
    return {
      point: { x: sx * hw, y: sy * hh },
      kind: 'corner',
      inward: [
        { x: -sx, y: 0 },
        { x: 0, y: -sy },
      ],
    };
  }
  // Not a corner: the closest edge, rolled back along its inward normal.
  if (hw - Math.abs(x) < hh - Math.abs(y)) return { point: { x: sx * hw, y }, kind: 'edge', inward: [{ x: -sx, y: 0 }] };
  return { point: { x, y: sy * hh }, kind: 'edge', inward: [{ x: 0, y: -sy }] };
}

/**
 * Where the grabbed point may be dragged to.
 *
 * - An edge only moves along its inward normal, so the fold stays parallel to the edge.
 * - A corner moves anywhere over the card's side of its two edges.
 * - Neither can go further than flat on its back: the drag stops where the whole card is lifted.
 */
export function limitDrag(grab: Grab, pointer: Pt, width: number, height: number): Pt {
  const from = grab.point;
  // Keep only the movement that goes into the card.
  let dx = 0;
  let dy = 0;
  for (const axis of grab.inward) {
    const along = Math.max(0, (pointer.x - from.x) * axis.x + (pointer.y - from.y) * axis.y);
    dx += axis.x * along;
    dy += axis.y * along;
  }
  const length = Math.hypot(dx, dy);
  if (length === 0) return { ...from };
  // The card's extent along the drag direction, measured from the grab point, doubled:
  // the fold line is half way along the drag, so this is the drag that lifts everything.
  const reach = 2 * Math.max(...rectCorners(width, height).map((c) => ((c.x - from.x) * dx + (c.y - from.y) * dy) / length));
  const k = Math.min(1, reach / length);
  return { x: from.x + dx * k, y: from.y + dy * k };
}
