/** Every colour the scene and the cards use, in one place. */
export const THEME = {
  /** Behind the studio render while it loads, and around it if the panel is taller than the picture. */
  backdrop: 0x12060a,
  felt: 0x5a0c1c,
  gold: 0xd8b56a,
  ivory: 0xf3ecdc,
  ink: 0x0d0709,
  /** Baccarat's own colours: Player is blue and Banker is red on every table and every roadmap. */
  player: 0x3d8bff,
  banker: 0xff4d4d,
  tie: 0x3ecf73,
  win: 0xffd76a,
} as const;

/** Card inks, as CSS colours for the 2D canvas the cards are drawn on. */
export const CARD_INK = { red: '#c4102b', black: '#15151b', paper: '#fbf9f3', back: '#5a0c1c', backLine: '#d8b56a' } as const;

/** Font family names, as loaded through CSS by @fontsource. */
export const FONT_DISPLAY = 'Unbounded';
export const FONT_UI = 'Hanken Grotesk';
/** Name of the glyph atlas built by `installBitmapFont`, used for every number that changes. */
export const BITMAP_FONT = 'VelvetDigits';
