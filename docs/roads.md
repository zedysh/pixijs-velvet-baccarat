# The roadmaps

Every baccarat table shows a scoreboard of five "roads". They are a record of the shoe, drawn in fixed ways that players read at a glance. Nothing about them predicts the next hand: every hand is independent of the picture they make. They are in the game because a baccarat table without them looks broken to anyone who plays.

All five are pure functions of the list of results (`src/roads/roads.ts`) and are drawn as SVG (`src/ui/roads.tsx`). Banker is red, Player is blue, Tie is green.

## Bead plate

Every result in order, filling each column of six from top to bottom: a disc with B, P or T. A red dot in the top left corner is a Banker pair; a blue dot in the bottom right is a Player pair.

## Big road

Streaks. Only Player and Banker wins get a cell:

- The first result goes top left. Each further win by the same side goes below it. When the winner changes, a new column starts.
- **A tie** does not get a cell. It is drawn as a green slash on the entry before it, with a count if there is more than one. Ties do not break a streak.
- **Ties before the first win** have no entry to sit on yet. They are held and drawn on the first entry when it comes (`bigRoadColumns`).
- **The dragon tail.** A column is six cells tall. A streak that reaches the bottom, or runs into a cell an earlier tail already used, turns right and continues along that row. The next streak still starts at the top of the next free column (`placeColumns`).

## The three derived roads

Big eye boy, small road and cockroach road do not record who won. They record whether the big road is **repeating its own shape**. Red means it is; blue means it is not. All three use one rule and differ only in how far back they look: one column for the big eye boy, two for the small road, three for the cockroach road (`derivedMarks(columnLengths, gap)`).

A road starts once the big road has an entry in the second row of column `gap + 1`, or, failing that, in the first row of the column after. From then on, each new big-road entry adds one mark:

| The new entry | Compare | Red | Blue |
| --- | --- | --- | --- |
| Starts a new column | The column just finished with the one `gap` columns before it | Same length | Different length |
| Continues a column, in row *r* | The column `gap` back, at row *r* | It reaches row *r*, or stopped two or more short | It stopped exactly one short |

The marks are then laid out like the big road: same colour continues down, a change of colour starts a new column, tails turn right. Big eye boy is drawn as rings, the small road as discs, the cockroach road as slashes.

Two consequences worth knowing, both in the tests:

- A perfect chop (B P B P …) is completely regular, so all three roads run solid red.
- Ties change no column length, so they never add a mark.

## Predictions

"Next" shows what each derived road would add if Banker, or Player, won the next hand. It is computed by appending a pretend result and seeing what mark appears (`predict`). A test plays a shoe and checks, hand by hand, that the prediction for the side that then won is the mark the road then gets.

A dot means that road has not started yet.

## What is tested

`roads.test.ts`, 30 cases: new columns, ties in the middle of a run and at the start of a shoe, pairs and naturals carried onto the entry, dragon tails including a tail that blocks a later column, the start point of each derived road, chops and equal doubles, a mark going blue then red again as a run passes its neighbour, one mark per entry, the bead plate, scrolling to the newest column, predictions against reality, and an empty shoe.

Storybook has the shapes that are easy to get wrong as fixed shoes: `Roads / Big road: dragon tail`, `Roads / Big road: a shoe that opens with ties`, `Roads / Derived roads: a chopping shoe`.

## Accessibility

Each road is an `img` with a text label: the bead plate reads out the most recent results, the big road its length and last entry, the derived roads their red and blue counts, and each prediction reads as a sentence. The bead plate carries letters, so it does not depend on colour. The big road and the derived roads do depend on red against blue, as they do at every table; the shoe totals above them give the same information in numbers.
