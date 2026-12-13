/* eslint-disable no-console -- these are console tools: they print the scene and textures on purpose */
import {
  AnimatedSprite,
  BitmapText,
  Graphics,
  HTMLText,
  Mesh,
  NineSliceSprite,
  ParticleContainer,
  Sprite,
  Text,
  TilingSprite,
  type Container,
  type Renderer,
  type TextureSource,
  type WebGLRenderer,
} from 'pixi.js';

/** What kind of thing a display object is, for the overlay colours and the scene log. */
export type Kind = 'sprite' | 'text' | 'graphics' | 'mesh' | 'particles' | 'view' | 'container';

export function kindOf(obj: Container): Kind {
  if (obj instanceof Sprite || obj instanceof AnimatedSprite || obj instanceof TilingSprite || obj instanceof NineSliceSprite)
    return 'sprite';
  if (obj instanceof Text || obj instanceof BitmapText || obj instanceof HTMLText) return 'text';
  if (obj instanceof Graphics) return 'graphics';
  if (obj instanceof Mesh) return 'mesh';
  if (obj instanceof ParticleContainer) return 'particles';
  // Anything else that draws (Spine, PerspectiveMesh subclasses…) is a ViewContainer with a render pipe.
  if ('renderPipeId' in obj) return 'view';
  return 'container';
}

export interface SceneCounts {
  total: number;
  /** Visible and renderable all the way up: what the renderer actually walks. */
  drawn: number;
  /** eventMode static or dynamic: what the event system hit-tests. */
  interactive: number;
  byKind: Record<Kind, number>;
}

export function countScene(root: Container, skip?: Container): SceneCounts {
  const counts: SceneCounts = {
    total: 0,
    drawn: 0,
    interactive: 0,
    byKind: { sprite: 0, text: 0, graphics: 0, mesh: 0, particles: 0, view: 0, container: 0 },
  };
  const walk = (node: Container, shown: boolean) => {
    if (node === skip) return;
    counts.total++;
    const visible = shown && node.visible && node.renderable && node.alpha > 0;
    if (visible) counts.drawn++;
    if (node.eventMode === 'static' || node.eventMode === 'dynamic') counts.interactive++;
    counts.byKind[kindOf(node)]++;
    for (const child of node.children) walk(child, visible);
  };
  walk(root, true);
  return counts;
}

/** Bytes per pixel for the formats a 2D game uses; anything unusual is counted as RGBA8. */
function bytesPerPixel(format: string) {
  if (format.startsWith('rgba16')) return 8;
  if (format.startsWith('rgba32')) return 16;
  if (format.startsWith('r8')) return 1;
  if (format.startsWith('rg8')) return 2;
  return 4;
}

/** An estimate of one texture's size on the GPU: width × height × bytes, plus a third for mipmaps. */
export function textureBytes(source: TextureSource) {
  const mips = source.autoGenerateMipmaps || source.mipLevelCount > 1 ? 4 / 3 : 1;
  return source.pixelWidth * source.pixelHeight * bytesPerPixel(source.format) * mips;
}

export function managedTextures(renderer: Renderer): readonly TextureSource[] {
  // Deprecated since 8.15, but still the only public list: its replacement in the GC system is private.
  // eslint-disable-next-line @typescript-eslint/no-deprecated
  return (renderer as WebGLRenderer).texture.managedTextures;
}

/** Prints the scene graph as a collapsible tree in the console. */
export function logScene(root: Container, skip?: Container) {
  const label = (node: Container) => {
    const name = node.label || node.constructor.name;
    const flags = [
      !node.visible && 'hidden',
      node.alpha === 0 && 'alpha 0',
      node.eventMode === 'static' && 'interactive',
      node.filters.length && 'filters',
      node.mask && 'mask',
    ]
      .filter(Boolean)
      .join(', ');
    return `${name} · ${kindOf(node)}${node.children.length ? ` · ${node.children.length} children` : ''}${flags ? ` · ${flags}` : ''}`;
  };
  const walk = (node: Container) => {
    if (node === skip) return;
    if (node.children.length === 0) {
      console.log(label(node));
      return;
    }
    console.groupCollapsed(label(node));
    node.children.forEach(walk);
    console.groupEnd();
  };
  walk(root);
}

/** Prints every texture on the GPU, biggest first. */
export function logTextures(renderer: Renderer) {
  const rows = [...managedTextures(renderer)]
    .map((s) => ({
      label: s.label || s.uid,
      size: `${s.pixelWidth} × ${s.pixelHeight}`,
      format: s.format,
      mipmaps: s.autoGenerateMipmaps,
      KB: Math.round(textureBytes(s) / 1024),
    }))
    .sort((a, b) => b.KB - a.KB);
  console.table(rows);
}
