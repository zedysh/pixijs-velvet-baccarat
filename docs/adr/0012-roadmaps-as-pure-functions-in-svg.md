# 12. Roadmaps are pure functions, drawn in SVG

- Status: accepted
- Date: 2026-11-29

## Context

The five roads have fiddly rules (dragon tails, ties that open a shoe, three derived roads) and are the part of a baccarat client most often wrong. They change once a round and are made of circles and lines.

## Decision

- `src/roads/roads.ts` computes everything from the list of results: columns, placements on the grid, derived marks, predictions, totals. It imports nothing but the `Result` type.
- The three derived roads are one function with a `gap` parameter, not three implementations.
- `src/ui/roads.tsx` draws the placed marks as SVG inside React, memoised on the results.

## Considered

- **Drawing the roads in PixiJS.** They would batch well and scale with the canvas. They would also be invisible to screen readers, need their own text rendering, and be redrawn by hand on every change, to show something that updates every thirty seconds.
- **Updating the roads incrementally** as each result arrives. Faster in theory. A shoe is at most about eighty hands; rebuilding all five roads takes microseconds and cannot get out of step.

## Consequences

- Thirty unit tests, in Node, with shoes written as strings.
- Each road has a text alternative and can be styled with CSS.
- The scoreboard is plain DOM, so it lays out with the rest of the chrome: a side panel on wide screens, a strip under the table on phones.
