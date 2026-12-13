import type { Application, WebGLRenderer } from 'pixi.js';
import type { GpuCounters } from './counters';
import { countScene, managedTextures, textureBytes, type SceneCounts } from './inspect';

const SAMPLES = 120;
const GRAPH_W = 298;
const GRAPH_H = 52;

/** The GPU's name, where the browser still tells it. */
function gpuName(gl: WebGL2RenderingContext | undefined) {
  if (!gl) return 'unknown';
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const name: unknown = info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
  return (typeof name === 'string' ? name : 'unknown').replace(/^ANGLE \((.*)\)$/, '$1');
}

const fmt = (n: number) => n.toLocaleString('en-US');
const mb = (bytes: number) => `${(bytes / 1048576).toFixed(1)} MB`;

/**
 * The live numbers: frame rate and frame time with a graph, then what the GPU was asked to do
 * (from GpuCounters), what is in memory and what is in the scene. Text updates four times a
 * second; the graph every frame.
 */
export class StatsHud {
  readonly element = document.createElement('div');
  private readonly canvas = document.createElement('canvas');
  private readonly ctx: CanvasRenderingContext2D;
  private readonly rows = new Map<string, HTMLElement>();
  private readonly frameMs = new Float32Array(SAMPLES);
  private readonly draws = new Float32Array(SAMPLES);
  private cursor = 0;
  private lastText = 0;
  private scene: SceneCounts | null = null;
  private readonly gpu: string;

  constructor(
    private readonly app: Application,
    private readonly counters: GpuCounters,
    private readonly skip?: () => unknown,
  ) {
    this.element.className = 'pixi-debug-stats';
    this.canvas.width = GRAPH_W * 2;
    this.canvas.height = GRAPH_H * 2;
    this.canvas.style.width = `${GRAPH_W}px`;
    this.canvas.style.height = `${GRAPH_H}px`;
    const ctx = this.canvas.getContext('2d');
    if (!ctx) throw new Error('no 2d context');
    this.ctx = ctx;
    this.ctx.scale(2, 2);
    this.element.append(this.canvas);
    const list = document.createElement('dl');
    for (const [key, title] of [
      ['fps', 'Frame rate (min)'],
      ['frame', 'Frame · render CPU'],
      ['draws', 'Draw calls'],
      ['tris', 'Triangles'],
      ['state', 'Shader · texture binds'],
      ['fb', 'Render target switches'],
      ['upload', 'Uploads (tex · buffers)'],
      ['textures', 'GPU textures (est.)'],
      ['objects', 'Objects (drawn)'],
      ['kinds', 'Sprite · text · gfx · mesh'],
      ['interactive', 'Interactive'],
      ['renderer', 'Renderer'],
      ['gpu', 'GPU'],
      ['heap', 'JS heap'],
    ] as const) {
      const dt = document.createElement('dt');
      dt.textContent = title;
      const dd = document.createElement('dd');
      if (key === 'gpu') dd.className = 'wrap';
      list.append(dt, dd);
      this.rows.set(key, dd);
    }
    this.element.append(list);
    const renderer = app.renderer as WebGLRenderer;
    this.gpu = gpuName(renderer.gl);
    app.ticker.add(this.tick);
  }

  private set(key: string, text: string) {
    const row = this.rows.get(key);
    if (row && row.textContent !== text) row.textContent = text;
  }

  private readonly tick = () => {
    const ticker = this.app.ticker;
    this.frameMs[this.cursor] = ticker.deltaMS / Math.max(ticker.speed, 0.0001);
    this.draws[this.cursor] = this.counters.last.drawCalls;
    this.cursor = (this.cursor + 1) % SAMPLES;
    this.drawGraph();

    const now = performance.now();
    if (now - this.lastText < 250) return;
    const firstText = this.lastText === 0;
    this.lastText = now;
    if (firstText || Math.floor(now / 1000) !== Math.floor((now - 250) / 1000)) {
      this.scene = countScene(this.app.stage, this.skip?.() as never);
    }
    this.writeText();
  };

  private drawGraph() {
    const { ctx } = this;
    ctx.clearRect(0, 0, GRAPH_W, GRAPH_H);
    ctx.fillStyle = 'rgba(255,255,255,0.04)';
    ctx.fillRect(0, 0, GRAPH_W, GRAPH_H);
    // 16.7 ms (60 fps) and 33.3 ms (30 fps) guides, on a 0–40 ms scale that grows for slow frames.
    const top = Math.max(40, ...this.frameMs);
    const y = (ms: number) => GRAPH_H - (ms / top) * (GRAPH_H - 14);
    ctx.strokeStyle = 'rgba(255,255,255,0.18)';
    ctx.setLineDash([3, 3]);
    for (const guide of [16.7, 33.3]) {
      ctx.beginPath();
      ctx.moveTo(0, y(guide));
      ctx.lineTo(GRAPH_W, y(guide));
      ctx.stroke();
    }
    ctx.setLineDash([]);
    const maxDraws = Math.max(10, ...this.draws);
    const line = (values: Float32Array, colour: string, scale: (v: number) => number) => {
      ctx.strokeStyle = colour;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (let i = 0; i < SAMPLES; i++) {
        const v = values[(this.cursor + i) % SAMPLES];
        const px = (i / (SAMPLES - 1)) * GRAPH_W;
        if (i === 0) ctx.moveTo(px, scale(v));
        else ctx.lineTo(px, scale(v));
      }
      ctx.stroke();
    };
    line(this.draws, '#fb923c', (v) => GRAPH_H - (v / maxDraws) * (GRAPH_H - 14));
    line(this.frameMs, '#4ade80', y);
    ctx.font = '10px ui-monospace, monospace';
    ctx.fillStyle = '#4ade80';
    ctx.fillText('frame ms', 4, 11);
    ctx.fillStyle = '#fb923c';
    ctx.fillText(`draw calls (max ${maxDraws})`, 60, 11);
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.textAlign = 'right';
    ctx.fillText(`${Math.round(top)} ms`, GRAPH_W - 4, 11);
    ctx.textAlign = 'left';
  }

  private writeText() {
    const samples = [...this.frameMs].filter((v) => v > 0);
    const avg = samples.reduce((a, b) => a + b, 0) / Math.max(samples.length, 1);
    const worst = Math.max(...samples, 0);
    const c = this.counters.last;
    const renderer = this.app.renderer as WebGLRenderer;
    this.set('fps', `${Math.round(1000 / Math.max(avg, 0.001))} (${Math.round(1000 / Math.max(worst, 0.001))})`);
    this.set('frame', `${avg.toFixed(1)} ms · ${c.renderMs.toFixed(2)} ms`);
    this.set('draws', fmt(c.drawCalls));
    this.set('tris', fmt(c.triangles));
    this.set('state', `${c.programs} · ${c.textureBinds}`);
    this.set('fb', fmt(c.framebuffers));
    this.set('upload', `${c.textureUploads} · ${(c.bufferBytes / 1024).toFixed(1)} KB`);
    const textures = managedTextures(renderer);
    this.set('textures', `${textures.length} · ${mb(textures.reduce((sum, s) => sum + textureBytes(s), 0))}`);
    if (this.scene) {
      const k = this.scene.byKind;
      this.set('objects', `${fmt(this.scene.total)} (${fmt(this.scene.drawn)})`);
      this.set('kinds', `${k.sprite} · ${k.text} · ${k.graphics} · ${k.mesh + k.view}`);
      this.set('interactive', fmt(this.scene.interactive));
    }
    const version = renderer.context.webGLVersion;
    this.set(
      'renderer',
      `${renderer.name === 'webgl' ? `WebGL ${version}` : renderer.name} · ×${renderer.resolution} · ${renderer.width}×${renderer.height}`,
    );
    this.set('gpu', this.gpu);
    const memory = (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory;
    this.set('heap', memory ? mb(memory.usedJSHeapSize) : 'n/a (Chrome only)');
  }

  destroy() {
    this.app.ticker.remove(this.tick);
    this.element.remove();
  }
}
