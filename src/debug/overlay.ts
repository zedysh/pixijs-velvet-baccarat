import { Graphics, Polygon, Rectangle, UPDATE_PRIORITY, type Application, type Container, type Matrix } from 'pixi.js';
import { kindOf, type Kind } from './inspect';

/** Local points [x, y, x, y…] through a world transform. */
function toWorld(points: readonly number[], m: Matrix) {
  const out: number[] = [];
  for (let i = 0; i < points.length; i += 2) {
    out.push(m.a * points[i] + m.c * points[i + 1] + m.tx, m.b * points[i] + m.d * points[i + 1] + m.ty);
  }
  return out;
}

const COLOURS: Record<Kind, number> = {
  sprite: 0x4ade80,
  text: 0xfacc15,
  graphics: 0x22d3ee,
  mesh: 0xe879f9,
  particles: 0xfb923c,
  view: 0xffffff,
  container: 0x94a3b8,
};

/**
 * Draws boxes over the scene: the bounds of everything that draws, coloured by kind, and the hit
 * areas of everything that takes input, in red. Redrawn every frame just before the render, so it
 * follows the animation. It is a debug view: `getBounds` on every object each frame costs.
 */
export class BoundsOverlay {
  bounds = false;
  hitAreas = false;
  readonly graphics = new Graphics();

  constructor(private readonly app: Application) {
    this.graphics.label = 'debug overlay';
    this.graphics.eventMode = 'none';
    app.ticker.add(this.draw, undefined, UPDATE_PRIORITY.LOW + 1);
  }

  private readonly draw = () => {
    const g = this.graphics;
    g.clear();
    if (!this.bounds && !this.hitAreas) {
      g.removeFromParent();
      return;
    }
    const stage = this.app.stage;
    if (g.parent !== stage || stage.children[stage.children.length - 1] !== g) stage.addChild(g);
    // Bounds come back in canvas space; undo the stage's own transform so they land there.
    g.setFromMatrix(stage.worldTransform.clone().invert());

    // Invisible and unrenderable objects are skipped by the event system too; alpha 0 ones are
    // still hit-tested (a common way to make an invisible button), so the walk goes on into them.
    const walk = (node: Container, faded: boolean) => {
      if (node === g || !node.visible || !node.renderable) return;
      const hidden = faded || node.alpha === 0;
      const kind = kindOf(node);
      if (this.bounds && !hidden && kind !== 'container') {
        const b = node.getBounds();
        if (b.width > 0 && b.height > 0) g.rect(b.x, b.y, b.width, b.height).stroke({ width: 1, color: COLOURS[kind], alpha: 0.9 });
      }
      if (this.hitAreas && (node.eventMode === 'static' || node.eventMode === 'dynamic')) {
        const area = node.hitArea;
        const local =
          area instanceof Rectangle
            ? [area.x, area.y, area.x + area.width, area.y, area.x + area.width, area.y + area.height, area.x, area.y + area.height]
            : area instanceof Polygon
              ? area.points
              : null;
        if (local) {
          g.poly(toWorld(local, node.worldTransform)).fill({ color: 0xef4444, alpha: 0.12 }).stroke({ width: 1.5, color: 0xef4444 });
        } else {
          const b = node.getBounds();
          g.rect(b.x, b.y, b.width, b.height).fill({ color: 0xef4444, alpha: 0.12 }).stroke({ width: 1.5, color: 0xef4444 });
        }
      }
      for (const child of node.children) walk(child, hidden);
    };
    for (const child of stage.children) walk(child, false);
  };

  destroy() {
    this.app.ticker.remove(this.draw);
    this.graphics.destroy();
  }
}
