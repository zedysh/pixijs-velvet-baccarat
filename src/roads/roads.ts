/**
 * Baccarat roadmaps as pure functions. A roadmap is a way of drawing the history of a shoe so
 * that patterns (streaks, chops) can be read at a glance; every live baccarat table shows them.
 *
 *  - Bead plate: every result in order, six to a column.
 *  - Big road: one column per run of the same winner. Ties do not start a column; they are
 *    marked on the entry before them.
 *  - Big eye boy, small road, cockroach road: three "derived" roads. They do not show who won.
 *    Each mark says whether the big road is repeating itself (red) or not (blue), looking one,
 *    two or three columns back.
 *
 * Everything here works on plain data and returns plain data; components.tsx draws it.
 */
import type { Result } from '../engine/protocol';

/** Rows in every road. A run longer than this turns right along the bottom: a "dragon tail". */
export const ROAD_ROWS = 6;

export type Side = 'player' | 'banker';

/** One entry of the big road: a Player or Banker win, with whatever came with it. */
export interface BigRoadEntry {
  side: Side;
  /** Ties that followed this result (or came before the very first one). */
  ties: number;
  playerPair: boolean;
  bankerPair: boolean;
  natural: boolean;
}

/** A derived-road mark. Red: the big road is repeating its shape. Blue: it is not. */
export type Mark = 'red' | 'blue';

/** Something placed on a road's grid. */
export interface Placed<T> {
  col: number;
  row: number;
  item: T;
}

/** The big road as runs: one array per column, without any dragon-tail bending. */
export function bigRoadColumns(results: readonly Result[]): BigRoadEntry[][] {
  const columns: BigRoadEntry[][] = [];
  let leadingTies = 0;
  for (const result of results) {
    const column = columns.at(-1);
    if (result.winner === 'tie') {
      const last = column?.at(-1);
      if (last) last.ties += 1;
      else leadingTies += 1; // a shoe that opens with a tie: hold it for the first real entry
      continue;
    }
    const entry: BigRoadEntry = {
      side: result.winner,
      ties: leadingTies,
      playerPair: result.playerPair,
      bankerPair: result.bankerPair,
      natural: result.natural,
    };
    leadingTies = 0;
    if (column && column[0].side === entry.side) column.push(entry);
    else columns.push([entry]);
  }
  return columns;
}

/**
 * One derived road from the lengths of the big road's columns.
 *
 * `gap` is how far back the road looks: 1 for the big eye boy, 2 for the small road, 3 for the
 * cockroach road. The road starts at the second entry of column `gap` (counting from 0), or at
 * the first entry of the column after it. From there every big-road entry adds one mark:
 *
 *  - First entry of a new column: compare the column just finished with the one `gap` columns
 *    before it. Same length: red. Different: blue.
 *  - Any other entry, in row `r`: look `gap` columns back. If that column also reaches row `r`,
 *    red. If it stopped exactly one short, blue. If it stopped earlier still, red.
 */
export function derivedMarks(columnLengths: readonly number[], gap: 1 | 2 | 3): Mark[] {
  const marks: Mark[] = [];
  for (let col = gap; col < columnLengths.length; col++) {
    for (let row = 0; row < columnLengths[col]; row++) {
      if (row === 0) {
        if (col === gap) continue; // the road has not started yet
        marks.push(columnLengths[col - 1] === columnLengths[col - 1 - gap] ? 'red' : 'blue');
      } else {
        marks.push(columnLengths[col - gap] === row ? 'blue' : 'red');
      }
    }
  }
  return marks;
}

/** Group consecutive equal items into runs: the columns of a road. */
export function runs<T>(items: readonly T[], same: (a: T, b: T) => boolean = Object.is): T[][] {
  const out: T[][] = [];
  for (const item of items) {
    const run = out.at(-1);
    if (run && same(run[0], item)) run.push(item);
    else out.push([item]);
  }
  return out;
}

/**
 * Lay runs out on a grid `rows` tall. Each run starts at the top of the first free column and
 * goes down; when the next cell down is taken or off the grid, it turns right and keeps going
 * along that row (the dragon tail).
 */
export function placeColumns<T>(columns: readonly (readonly T[])[], rows: number = ROAD_ROWS): Placed<T>[] {
  const placed: Placed<T>[] = [];
  const taken = new Set<string>();
  const key = (col: number, row: number) => `${col},${row}`;
  let start = 0;
  for (const column of columns) {
    while (taken.has(key(start, 0))) start++;
    let col = start;
    let row = 0;
    let turned = false;
    column.forEach((item, i) => {
      if (i > 0) {
        if (!turned && row + 1 < rows && !taken.has(key(col, row + 1))) row++;
        else {
          turned = true;
          col++;
        }
      }
      taken.add(key(col, row));
      placed.push({ col, row, item });
    });
    start++;
  }
  return placed;
}

/** The bead plate: every result in order, filling each column top to bottom. */
export const beadPlate = (results: readonly Result[], rows: number = ROAD_ROWS): Placed<Result>[] =>
  results.map((item, i) => ({ col: Math.floor(i / rows), row: i % rows, item }));

/**
 * Shift a road left so its newest column fits in a grid `cols` wide, dropping what scrolled
 * off. Roads grow to the right for a whole shoe; the display shows the most recent part.
 */
export function inView<T>(placed: readonly Placed<T>[], cols: number): Placed<T>[] {
  const last = placed.reduce((max, p) => Math.max(max, p.col), -1);
  const shift = Math.max(0, last + 1 - cols);
  return shift === 0 ? [...placed] : placed.filter((p) => p.col >= shift).map((p) => ({ ...p, col: p.col - shift }));
}

/** All five roads for a shoe, laid out and ready to draw. */
export interface Roads {
  bead: Placed<Result>[];
  big: Placed<BigRoadEntry>[];
  bigEye: Placed<Mark>[];
  small: Placed<Mark>[];
  cockroach: Placed<Mark>[];
}

export function buildRoads(results: readonly Result[]): Roads {
  const columns = bigRoadColumns(results);
  const lengths = columns.map((column) => column.length);
  const derived = (gap: 1 | 2 | 3) => placeColumns(runs(derivedMarks(lengths, gap)));
  return { bead: beadPlate(results), big: placeColumns(columns), bigEye: derived(1), small: derived(2), cockroach: derived(3) };
}

/** What each derived road would add if `side` won the next coup, or null where it would add nothing yet. */
export function predict(results: readonly Result[], side: Side): Record<'bigEye' | 'small' | 'cockroach', Mark | null> {
  const lengthsNow = bigRoadColumns(results).map((column) => column.length);
  const next: Result = { roundId: -1, winner: side, playerPair: false, bankerPair: false, natural: false };
  const lengthsThen = bigRoadColumns([...results, next]).map((column) => column.length);
  const added = (gap: 1 | 2 | 3): Mark | null => {
    const then = derivedMarks(lengthsThen, gap);
    return then.length > derivedMarks(lengthsNow, gap).length ? (then.at(-1) ?? null) : null;
  };
  return { bigEye: added(1), small: added(2), cockroach: added(3) };
}

/** Totals for the shoe so far. */
export interface ShoeStats {
  coups: number;
  player: number;
  banker: number;
  tie: number;
  playerPair: number;
  bankerPair: number;
  natural: number;
}

export function shoeStats(results: readonly Result[]): ShoeStats {
  const stats: ShoeStats = { coups: results.length, player: 0, banker: 0, tie: 0, playerPair: 0, bankerPair: 0, natural: 0 };
  for (const result of results) {
    stats[result.winner] += 1;
    if (result.playerPair) stats.playerPair += 1;
    if (result.bankerPair) stats.bankerPair += 1;
    if (result.natural) stats.natural += 1;
  }
  return stats;
}
