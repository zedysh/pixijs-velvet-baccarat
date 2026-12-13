import type { Spector } from 'spectorjs';

/**
 * Spector.js, the WebGL frame debugger (https://spector.babylonjs.com). It records every GL call
 * of one frame: draw calls with their state, shaders, uniforms, textures and the framebuffer after
 * each step.
 *
 * It has to wrap `getContext` before PixiJS creates its context, so `startSpector()` runs before
 * the scene is initialised, and only with `?spector`: the spy slows every GL call down.
 */
let instance: Spector | null = null;

export async function startSpector(): Promise<Spector> {
  if (instance) return instance;
  const { Spector } = await import('spectorjs');
  instance = new Spector();
  instance.spyCanvases();
  instance.displayUI();
  return instance;
}

export const spector = () => instance;
