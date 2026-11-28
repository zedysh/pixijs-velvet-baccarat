// The Spine runtime and the coin skeleton, in their own chunk. Loaded when the browser is idle,
// long before the first win needs them, and never on the critical path.
import { Assets, type Renderer } from 'pixi.js';
import { Spine, SpinePipe } from '@esotericsoftware/spine-pixi-v8';

/** Load the Spine coin and return a ready instance. The first call fetches the runtime chunk, skeleton and atlas. */
export async function loadCoin(renderer: Renderer): Promise<Spine> {
  // Spine registers its render pipe as a Pixi extension when the module is imported. Renderers
  // collect their pipes at creation, so one that already exists has to be given the pipe by hand.
  const pipes = renderer.renderPipes as unknown as Record<string, unknown>;
  pipes.spine ??= new SpinePipe(renderer);

  Assets.add({ alias: 'coinSkeleton', src: `${import.meta.env.BASE_URL}spine/coin-pro.skel` });
  Assets.add({ alias: 'coinAtlas', src: `${import.meta.env.BASE_URL}spine/coin.atlas` });
  await Assets.load(['coinSkeleton', 'coinAtlas']);
  // `Spine.from` is deprecated in the 4.3 runtime; the constructor takes the same options.
  return new Spine({ skeleton: 'coinSkeleton', atlas: 'coinAtlas', scale: 1 });
}
