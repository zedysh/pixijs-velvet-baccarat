import { initDevtools } from '@pixi/devtools';
import gsap from 'gsap';
import GUI from 'lil-gui';
import { Ticker, type Application, type WebGLRenderer } from 'pixi.js';
import { GpuCounters } from './counters';
import { logScene, logTextures } from './inspect';
import { BoundsOverlay } from './overlay';
import { StatsHud } from './hud';
import { spector } from './spector';
import { SPECTOR } from './flags';
import STYLES from './debug.css?inline';

export interface DebugOptions {
  /** Shown in the panel's title bar. */
  title: string;
  /** Adds the game's own controls (quality, forced results…) in a folder of its own. */
  extra?: (folder: GUI) => void;
}

/**
 * The debug tools, attached after the scene is up. Loaded with a dynamic import only when the URL
 * has ?debug or ?spector, so none of this (lil-gui, the devtools hook, Spector) is in the bundle
 * a player downloads.
 *
 *  - Stats: frame rate and time, draw calls, triangles, state changes, uploads, GPU textures,
 *    scene size, renderer and GPU.
 *  - Time: pause, step one frame, slow motion (Pixi ticker and GSAP together).
 *  - Draw: bounds of everything drawn, coloured by kind; hit areas; renderer resolution.
 *  - Inspect: the scene graph and the texture list in the console; save the frame as a PNG.
 *  - Spector.js: capture one frame's GL calls (or reload with it on).
 *  - PixiJS DevTools: the Chrome extension's scene tree, properties and textures.
 */
export function attachDebug(app: Application, options: DebugOptions) {
  const style = document.createElement('style');
  style.textContent = STYLES;
  document.head.append(style);

  const counters = new GpuCounters(app);
  const overlay = new BoundsOverlay(app);
  const hud = new StatsHud(app, counters, () => overlay.graphics);

  const gui = new GUI({ title: `${options.title} · PixiJS debug`, width: 330 });
  gui.domElement.classList.add('pixi-debug');
  if (window.innerWidth < 700) gui.close();
  const stats = gui.addFolder('Stats');
  stats.$children.append(hud.element);

  // Time: the Pixi ticker drives the render and per-frame logic, GSAP drives the tweens.
  const time = gui.addFolder('Time');
  const state = { paused: false, speed: 1, bounds: false, hitAreas: false, resolution: app.renderer.resolution };
  const setSpeed = (v: number) => {
    app.ticker.speed = v;
    Ticker.shared.speed = v; // AnimatedSprite and friends run on the shared ticker
    gsap.globalTimeline.timeScale(v);
  };
  time
    .add(state, 'paused')
    .name('Pause')
    .onChange((paused: boolean) => {
      if (paused) app.ticker.stop();
      else app.ticker.start();
      gsap.globalTimeline.paused(paused);
    });
  time
    .add(
      {
        step: () => {
          if (!state.paused) return;
          const t = gsap.globalTimeline;
          t.totalTime(t.totalTime() + (1 / 60) * t.timeScale());
          app.ticker.lastTime = performance.now() - 1000 / 60;
          app.ticker.update(performance.now());
        },
      },
      'step',
    )
    .name('Step one frame (while paused)');
  time.add(state, 'speed', 0.05, 2, 0.05).name('Speed').onChange(setSpeed);

  const draw = gui.addFolder('Draw');
  draw
    .add(state, 'bounds')
    .name('Bounds (by kind)')
    .onChange((v: boolean) => (overlay.bounds = v));
  draw
    .add(state, 'hitAreas')
    .name('Hit areas')
    .onChange((v: boolean) => (overlay.hitAreas = v));
  draw
    .add(state, 'resolution', [0.5, 1, 1.5, 2, 3])
    .name('Resolution')
    .onChange((v: number) => (app.renderer.resolution = v));
  const legend = document.createElement('p');
  legend.className = 'pixi-debug-legend';
  legend.innerHTML =
    '<i style="--c:#4ade80"></i>sprite <i style="--c:#facc15"></i>text <i style="--c:#22d3ee"></i>graphics <i style="--c:#e879f9"></i>mesh <i style="--c:#fb923c"></i>particles <i style="--c:#fff"></i>spine/other <i style="--c:#ef4444"></i>hit area';
  draw.$children.append(legend);

  const inspect = gui.addFolder('Inspect');
  inspect.add({ scene: () => logScene(app.stage, overlay.graphics) }, 'scene').name('Log scene graph (console)');
  inspect.add({ textures: () => logTextures(app.renderer) }, 'textures').name('Log GPU textures (console)');
  inspect
    .add(
      {
        frame: () =>
          app.renderer.extract.download({ target: app.stage, filename: `${options.title.toLowerCase().replace(/\W+/g, '-')}-frame.png` }),
      },
      'frame',
    )
    .name('Save frame as PNG');
  // eslint-disable-next-line no-console -- a console tool
  inspect.add({ log: () => console.log('counters', { ...counters.last }) }, 'log').name('Log last frame counters');

  const spectorFolder = gui.addFolder('Spector.js');
  if (SPECTOR) {
    spectorFolder.add({ capture: () => spector()?.captureCanvas(app.canvas) }, 'capture').name('Capture one frame');
  } else {
    spectorFolder
      .add(
        {
          reload: () => {
            const url = new URL(location.href);
            url.searchParams.set('spector', '');
            location.href = url.toString().replace('spector=', 'spector');
          },
        },
        'reload',
      )
      .name('Reload with Spector on');
  }
  spectorFolder.close();

  // PixiJS DevTools (Chrome extension): scene tree, live properties, textures, render instructions.
  void initDevtools({ app });
  const devtools = gui.addFolder('PixiJS DevTools');
  const note = document.createElement('p');
  note.className = 'pixi-debug-legend';
  note.textContent = 'Hooked up. Install the PixiJS DevTools extension, then open the PixiJS tab in Chrome DevTools.';
  devtools.$children.append(note);
  devtools.close();

  if (options.extra) options.extra(gui.addFolder('Game'));

  const api = { app, counters, overlay, gui, renderer: app.renderer as WebGLRenderer };
  (window as unknown as { __pixiDebug: unknown }).__pixiDebug = api;

  return () => {
    hud.destroy();
    overlay.destroy();
    counters.destroy();
    gui.destroy();
    style.remove();
  };
}
