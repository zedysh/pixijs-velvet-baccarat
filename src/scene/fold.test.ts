import { describe, expect, it } from 'vitest';
import {
  type Pt,
  apply,
  area,
  clip,
  flapTransform,
  foldFromDrag,
  grabAt,
  liftedFraction,
  limitDrag,
  rectCorners,
  reflect,
  rotationOf,
  sideOf,
} from './fold';

const W = 100;
const H = 140;
const near = (p: Pt, x: number, y: number) => {
  expect(p.x).toBeCloseTo(x, 9);
  expect(p.y).toBeCloseTo(y, 9);
};
/** Peel from the middle of the bottom edge straight up by `d` pixels. */
const peelUp = (d: number) => foldFromDrag({ x: 0, y: H / 2 }, { x: 0, y: H / 2 - d });

describe('foldFromDrag', () => {
  it('is the perpendicular bisector of the drag', () => {
    const fold = foldFromDrag({ x: 0, y: 70 }, { x: 0, y: 30 });
    expect(fold).toEqual({ mx: 0, my: 50, nx: 0, ny: -1 });
  });

  it('puts the grabbed point on the lifted side and the pointer on the flat side, equally far', () => {
    const grab = { x: 50, y: 70 };
    const pointer = { x: 10, y: 20 };
    const fold = foldFromDrag(grab, pointer);
    if (!fold) throw new Error('expected a fold');
    expect(sideOf(fold, grab)).toBeCloseTo(-sideOf(fold, pointer), 9);
    expect(sideOf(fold, grab)).toBeLessThan(0);
  });

  it('is nothing for a drag too small to see', () => {
    expect(foldFromDrag({ x: 0, y: 0 }, { x: 0.2, y: 0.1 })).toBeNull();
  });
});

describe('reflect', () => {
  it('brings the grabbed point down exactly where the finger is', () => {
    const grab = { x: 50, y: 70 };
    const pointer = { x: 12, y: 33 };
    const fold = foldFromDrag(grab, pointer);
    if (!fold) throw new Error('expected a fold');
    near(reflect(fold, grab), pointer.x, pointer.y);
  });

  it('leaves points on the fold line where they are, and undoes itself', () => {
    const fold = foldFromDrag({ x: 0, y: 70 }, { x: 0, y: 30 });
    if (!fold) throw new Error('expected a fold');
    near(reflect(fold, { x: 33, y: 50 }), 33, 50);
    near(reflect(fold, reflect(fold, { x: 17, y: -4 })), 17, -4);
  });
});

describe('flapTransform', () => {
  it('is a rotation, not a mirror: the folded paper shows the true face', () => {
    for (const fold of [peelUp(40), foldFromDrag({ x: 50, y: 70 }, { x: 10, y: 20 }), foldFromDrag({ x: -50, y: 0 }, { x: 5, y: 3 })]) {
      if (!fold) throw new Error('expected a fold');
      const t = flapTransform(fold);
      expect(t.a * t.d - t.b * t.c).toBeCloseTo(1, 9); // determinant +1: no mirroring, no scaling
    }
  });

  it('turns the face upside down when peeling from the bottom edge', () => {
    const fold = peelUp(40);
    if (!fold) throw new Error('expected a fold');
    expect(Math.abs(rotationOf(flapTransform(fold)))).toBeCloseTo(Math.PI, 9);
  });

  it('keeps the face upright when peeling from the side', () => {
    const fold = foldFromDrag({ x: W / 2, y: 0 }, { x: 0, y: 0 });
    if (!fold) throw new Error('expected a fold');
    expect(rotationOf(flapTransform(fold))).toBeCloseTo(0, 9);
  });

  it('shows, at each spot of the flap, the face that was underneath the paper lying there', () => {
    // A point p of the lifted paper lands at reflect(p). Seen from above, a face-down card has
    // the face texel (−p.x, p.y) under point p. So the texel (−p.x, p.y) must be drawn at reflect(p).
    const fold = foldFromDrag({ x: 50, y: 70 }, { x: 10, y: 20 });
    if (!fold) throw new Error('expected a fold');
    const t = flapTransform(fold);
    for (const p of [
      { x: 50, y: 70 },
      { x: 40, y: 60 },
      { x: 48, y: 30 },
    ]) {
      const landed = reflect(fold, p);
      near(apply(t, { x: -p.x, y: p.y }), landed.x, landed.y);
    }
  });
});

describe('clip and liftedFraction', () => {
  it('splits the card into two parts that add up to the whole', () => {
    const fold = foldFromDrag({ x: 50, y: 70 }, { x: 5, y: 10 });
    if (!fold) throw new Error('expected a fold');
    const card = rectCorners(W, H);
    expect(area(clip(card, fold, true)) + area(clip(card, fold, false))).toBeCloseTo(W * H, 6);
  });

  it('lifts a quarter of the card when the bottom edge is pulled half way up', () => {
    // Pulling the edge up by half the height puts the fold a quarter of the way up.
    const fold = peelUp(H / 2);
    if (!fold) throw new Error('expected a fold');
    expect(liftedFraction(fold, W, H)).toBeCloseTo(0.25, 9);
  });

  it('grows steadily as the peel goes on, from nothing to everything', () => {
    let previous = 0;
    for (let d = 10; d <= 2 * H; d += 10) {
      const fold = peelUp(d);
      if (!fold) throw new Error('expected a fold');
      const lifted = liftedFraction(fold, W, H);
      expect(lifted).toBeGreaterThanOrEqual(previous);
      previous = lifted;
    }
    expect(previous).toBeCloseTo(1, 9);
  });

  it('lifts a small triangle when a corner is nudged', () => {
    const fold = foldFromDrag({ x: 50, y: 70 }, { x: 40, y: 60 });
    if (!fold) throw new Error('expected a fold');
    const lifted = clip(rectCorners(W, H), fold, false);
    expect(lifted).toHaveLength(3);
    expect(liftedFraction(fold, W, H)).toBeCloseTo((10 * 10) / 2 / (W * H), 9); // legs of 10 px each
  });
});

describe('grabAt', () => {
  it('takes the nearest edge, with the way into the card', () => {
    expect(grabAt({ x: 0, y: 60 }, W, H)).toEqual({ point: { x: 0, y: 70 }, kind: 'edge', inward: [{ x: 0, y: -1 }] });
    expect(grabAt({ x: -45, y: 5 }, W, H)).toEqual({ point: { x: -50, y: 5 }, kind: 'edge', inward: [{ x: 1, y: 0 }] });
    expect(grabAt({ x: 10, y: -66 }, W, H).point).toEqual({ x: 10, y: -70 });
  });

  it('takes the corner itself when the touch is near one', () => {
    const grab = grabAt({ x: 38, y: 55 }, W, H);
    expect(grab).toEqual({
      point: { x: 50, y: 70 },
      kind: 'corner',
      inward: [
        { x: -1, y: 0 },
        { x: 0, y: -1 },
      ],
    });
    expect(grabAt({ x: -49, y: -69 }, W, H).point).toEqual({ x: -50, y: -70 });
  });

  it('brings a touch outside the card onto it', () => {
    expect(grabAt({ x: 90, y: 100 }, W, H).point).toEqual({ x: 50, y: 70 });
    expect(grabAt({ x: 0, y: 200 }, W, H).point).toEqual({ x: 0, y: 70 });
  });
});

describe('limitDrag', () => {
  const bottom = grabAt({ x: 0, y: 70 }, W, H);
  const corner = grabAt({ x: 50, y: 70 }, W, H);

  it('rolls an edge straight back, whatever the finger does sideways', () => {
    expect(limitDrag(bottom, { x: 30, y: 20 }, W, H)).toEqual({ x: 0, y: 20 });
  });

  it('does not let an edge or a corner be pulled away from the card', () => {
    expect(limitDrag(bottom, { x: 0, y: 120 }, W, H)).toEqual({ x: 0, y: 70 });
    expect(limitDrag(corner, { x: 90, y: 110 }, W, H)).toEqual({ x: 50, y: 70 });
    // out past one edge but in past the other: only the inward part counts
    expect(limitDrag(corner, { x: 80, y: 40 }, W, H)).toEqual({ x: 50, y: 40 });
  });

  it('lets a corner be pulled anywhere across the card', () => {
    expect(limitDrag(corner, { x: 10, y: 30 }, W, H)).toEqual({ x: 10, y: 30 });
  });

  it('stops where the whole card has been turned over', () => {
    const limited = limitDrag(bottom, { x: 0, y: -900 }, W, H);
    near(limited, 0, 70 - 2 * H);
    const fold = foldFromDrag(bottom.point, limited);
    if (!fold) throw new Error('expected a fold');
    expect(liftedFraction(fold, W, H)).toBeCloseTo(1, 9);
  });

  it('always starts a fold from nothing: a small movement in any direction lifts only a sliver', () => {
    // The property that makes the card feel like paper. Without the limits, a sideways nudge on
    // an edge, or a pull away from the card, would turn half the card over in one pixel.
    for (let i = 0; i < 400; i++) {
      const touch = { x: (((i * 37) % 140) - 70) * 1.1, y: (((i * 53) % 180) - 90) * 1.1 };
      const grab = grabAt(touch, W, H);
      const angle = (i * 2.399963) % (Math.PI * 2);
      const nudge = { x: grab.point.x + Math.cos(angle) * 3, y: grab.point.y + Math.sin(angle) * 3 };
      const fold = foldFromDrag(grab.point, limitDrag(grab, nudge, W, H));
      const lifted = fold ? liftedFraction(fold, W, H) : 0;
      expect(lifted).toBeLessThan(0.025);
    }
  });

  it('lifts more the further the finger goes, all the way to everything', () => {
    for (const grab of [bottom, corner, grabAt({ x: -50, y: 10 }, W, H)]) {
      const heading = grab.kind === 'corner' ? { x: -0.5, y: -1 } : grab.inward[0];
      let previous = 0;
      for (let d = 4; d <= 400; d += 4) {
        const fold = foldFromDrag(grab.point, limitDrag(grab, { x: grab.point.x + heading.x * d, y: grab.point.y + heading.y * d }, W, H));
        const lifted = fold ? liftedFraction(fold, W, H) : 0;
        expect(lifted).toBeGreaterThanOrEqual(previous - 1e-9);
        previous = lifted;
      }
      expect(previous).toBeCloseTo(1, 6);
    }
  });
});
