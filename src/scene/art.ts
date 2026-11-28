/** The studio render and the card places exported with it (blender/studio.py, scripts/pack-art.py). */
import { Assets, type Texture } from 'pixi.js';
import layout from '../assets/layout.json';
import studioSmUrl from '../assets/studio-sm.webp';
import studioUrl from '../assets/studio.webp';
import type { StudioLayout } from './feedLayout';

/** Where each card place is in the picture, as fractions of it. */
export const STUDIO = layout as unknown as StudioLayout;

/** Load the studio picture. `small` picks the half-size one for phones and Lite mode. */
export const loadStudio = (small: boolean) => Assets.load<Texture>(small ? studioSmUrl : studioUrl);
