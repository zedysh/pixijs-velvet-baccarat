# 13. A rendered table with exported card places; cards drawn in code

- Status: accepted
- Date: 2026-11-29

## Context

The table should look like a place, at the camera angle of a live table, and cards have to land on it convincingly. A full 3D scene in the browser is not on the stack and is not needed for a camera that never moves.

## Decision

- **The table is rendered once** in Blender from a script (`blender/studio.py`): felt, rail, shoe, discard tray, lights in the room behind. The same script projects the corners of each card place through the camera and writes them to `layout.json` as fractions of the picture.
- **Cards are `PerspectiveMesh` quads** whose corners are those exported points, so they sit on the felt at exactly the render's perspective. Dealing and turning are interpolations of the four corners.
- **Card art is drawn in code** on a 2D canvas: a jumbo-index face for the table (it is read small and foreshortened), an index-less pip face for the squeeze, one back. Suits are vector paths.
- The picture's fit to the canvas is a pure function that never crops a card place.

## Considered

- **Card images.** 53 files, or an atlas to license or draw by hand, and two sets for two purposes. Drawing them costs about 330 lines and no bytes on the wire.
- **Flat cards over the picture.** No perspective maths, and it looks like a sticker.
- **Suit glyphs from a font** (♠ ♥ ♦ ♣). Some phones replace them with colour emoji.

## Consequences

- Moving the camera or the layout is a re-render; the script is in the repository and the positions follow automatically.
- One texture for every card on the table: one draw call.
- The table has no parallax and no moving dealer. It is a still, and the README says so.
- `PerspectiveMesh` is not drawn by PixiJS's Canvas renderer. The game asks for WebGL and does not support the Canvas fallback.
