import { UPDATE_PRIORITY, type Application, type WebGLRenderer } from 'pixi.js';

/** What the GPU was asked to do in one frame. */
export interface FrameCounts {
  drawCalls: number;
  triangles: number;
  /** `useProgram`: shader switches, which also break batches. */
  programs: number;
  textureBinds: number;
  /** Textures sent to the GPU this frame (`texImage2D` and friends). Should be 0 in steady play. */
  textureUploads: number;
  /** Bytes sent with `bufferData` / `bufferSubData`: the batcher's vertices, mostly. */
  bufferBytes: number;
  /** Render target switches: filters, masks and render textures each cost one or two. */
  framebuffers: number;
  /** CPU time spent inside `renderer.render`, in ms. */
  renderMs: number;
}

const zero = (): FrameCounts => ({
  drawCalls: 0,
  triangles: 0,
  programs: 0,
  textureBinds: 0,
  textureUploads: 0,
  bufferBytes: 0,
  framebuffers: 0,
  renderMs: 0,
});

type GlFn = (...args: unknown[]) => unknown;

/**
 * Counts draw calls, triangles and state changes by wrapping the WebGL context's own methods.
 * PixiJS v8 has no draw-call counter, and wrapping the context sees every call: the batcher,
 * filters, masks, render textures and Spine alike. A frame closes after the render (ticker
 * UTILITY priority), so a `generateTexture` mid-frame counts towards the frame it happened in.
 */
export class GpuCounters {
  /** The last finished frame. */
  last = zero();
  private live = zero();
  private readonly undo: (() => void)[] = [];

  constructor(private readonly app: Application) {
    const renderer = app.renderer as WebGLRenderer;
    this.hookGl(renderer.gl);
    this.timeRenders(renderer);
    app.ticker.add(this.closeFrame, undefined, UPDATE_PRIORITY.UTILITY);
  }

  private readonly closeFrame = () => {
    this.last = this.live;
    this.live = zero();
  };

  /** CPU time of each `renderer.render`, from the renderer's own prerender / postrender runners. */
  private timeRenders(renderer: WebGLRenderer) {
    let depth = 0;
    let start = 0;
    const timer = {
      prerender: () => {
        if (depth++ === 0) start = performance.now();
      },
      postrender: () => {
        if (--depth === 0) this.live.renderMs += performance.now() - start;
      },
    };
    renderer.runners.prerender.add(timer);
    renderer.runners.postrender.add(timer);
    this.undo.push(() => {
      renderer.runners.prerender.remove(timer);
      renderer.runners.postrender.remove(timer);
    });
  }

  private hookGl(gl: WebGL2RenderingContext) {
    const fns = gl as unknown as Record<string, GlFn>;
    const wrap = (name: string, count: (args: unknown[]) => void) => {
      const original = fns[name];
      if (typeof original !== 'function') return;
      fns[name] = (...args: unknown[]) => {
        count(args);
        return original.apply(gl, args);
      };
      this.undo.push(() => {
        // eslint-disable-next-line @typescript-eslint/no-dynamic-delete -- removes our own override, the prototype method shows through again
        delete fns[name];
      });
    };
    const triangles = (mode: number, vertices: number, instances = 1) => {
      if (mode === gl.TRIANGLES) return Math.floor(vertices / 3) * instances;
      if (mode === gl.TRIANGLE_STRIP || mode === gl.TRIANGLE_FAN) return Math.max(0, vertices - 2) * instances;
      return 0;
    };
    const n = (v: unknown) => (typeof v === 'number' ? v : 0);
    const draw = (mode: unknown, vertices: unknown, instances: unknown = 1) => {
      this.live.drawCalls++;
      this.live.triangles += triangles(n(mode), n(vertices), n(instances));
    };

    wrap('drawElements', (a) => draw(a[0], a[1]));
    wrap('drawArrays', (a) => draw(a[0], a[2]));
    wrap('drawElementsInstanced', (a) => draw(a[0], a[1], a[4]));
    wrap('drawArraysInstanced', (a) => draw(a[0], a[2], a[3]));
    wrap('useProgram', () => this.live.programs++);
    wrap('bindTexture', () => this.live.textureBinds++);
    wrap('bindFramebuffer', () => this.live.framebuffers++);
    for (const name of ['texImage2D', 'texSubImage2D', 'compressedTexImage2D', 'texImage3D', 'texStorage2D']) {
      wrap(name, () => this.live.textureUploads++);
    }
    const bytes = (v: unknown) => (typeof v === 'number' ? v : ArrayBuffer.isView(v) || v instanceof ArrayBuffer ? v.byteLength : 0);
    wrap('bufferData', (a) => (this.live.bufferBytes += bytes(a[1])));
    wrap('bufferSubData', (a) => (this.live.bufferBytes += bytes(a[2])));
  }

  destroy() {
    this.app.ticker.remove(this.closeFrame);
    for (const undo of this.undo.splice(0)) undo();
  }
}
