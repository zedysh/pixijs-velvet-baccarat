/**
 * URL switches for the debug tools. This file is tiny and has no imports, so the game can
 * check them without pulling the tools into the main bundle.
 *
 *   ?debug    stats panel, lil-gui controls and the PixiJS DevTools hook
 *   ?spector  all of that, plus Spector.js watching the WebGL context from the first frame
 */
const params = typeof location === 'undefined' ? new URLSearchParams() : new URLSearchParams(location.search);

export const SPECTOR = params.has('spector');
export const DEBUG_TOOLS = params.has('debug') || SPECTOR;
