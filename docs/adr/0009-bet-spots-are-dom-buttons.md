# 9. Bet spots are DOM buttons, not shapes in the canvas

- Status: accepted
- Date: 2026-11-29

## Context

In Crystal Rush the betting layout is drawn in PixiJS with polygon hit areas. It looks right and it has a cost recorded in that game's compliance notes: the spots cannot be reached by keyboard or read by a screen reader. A baccarat table has five spots, not forty-nine.

## Decision

The five bet spots, the chip tray and the actions are HTML buttons under the canvas, styled as felt print. The canvas shows the table and the cards and takes pointer input only for the squeeze.

## Considered

- **Spots in the canvas with PixiJS's accessibility extension.** It overlays invisible DOM elements on display objects. It works, but it is a second, hidden interface to keep in step with the visible one, and focus styling is limited.
- **Spots in the canvas, on the felt in perspective.** The most "live" look. On a phone the felt in the picture is about 60 pixels deep: too small to press.

## Consequences

- Keyboard, screen reader, focus rings and touch-target size come from the platform.
- The player's chips are shown on the buttons, not on the rendered felt. That is the convention on phone layouts of live tables, and less so on desktop.
- The scene needs no hit-testing for bets and its layers can all be `eventMode = 'none'` except the squeeze.
- Each spot is a story in Storybook, in every state.
