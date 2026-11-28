import { describe, expect, it } from 'vitest';
import type { Result } from '../engine/protocol';
import {
  ROAD_ROWS,
  type Mark,
  type Placed,
  beadPlate,
  bigRoadColumns,
  buildRoads,
  derivedMarks,
  inView,
  placeColumns,
  predict,
  runs,
  shoeStats,
} from './roads';

/** Results from a string: B, P and T, with optional lower-case flags after a letter (p: player pair, b: banker pair, n: natural). */
function shoe(pattern: string): Result[] {
  const results: Result[] = [];
  for (const ch of pattern.replace(/\s/g, '')) {
    const last = results.at(-1);
    if (ch === 'B' || ch === 'P' || ch === 'T') {
      results.push({
        roundId: results.length + 1,
        winner: ch === 'B' ? 'banker' : ch === 'P' ? 'player' : 'tie',
        playerPair: false,
        bankerPair: false,
        natural: false,
      });
    } else if (last && ch === 'p') last.playerPair = true;
    else if (last && ch === 'b') last.bankerPair = true;
    else if (last && ch === 'n') last.natural = true;
    else throw new Error(`bad pattern character ${ch}`);
  }
  return results;
}

const lengths = (pattern: string) => bigRoadColumns(shoe(pattern)).map((column) => column.length);
/** Draw placed items as text rows, for readable expectations. */
function draw<T>(placed: Placed<T>[], symbol: (item: T) => string, rows = ROAD_ROWS): string[] {
  const cols = placed.reduce((max, p) => Math.max(max, p.col), -1) + 1;
  const grid = Array.from({ length: rows }, () => new Array<string>(cols).fill('.'));
  for (const p of placed) grid[p.row][p.col] = symbol(p.item);
  return grid.map((row) => row.join('')).filter((row) => /[^.]/.test(row));
}
const r = 'red' as const;
const b = 'blue' as const;

describe('big road', () => {
  it('starts a new column whenever the winner changes', () => {
    expect(lengths('BBB P BB PPPP')).toEqual([3, 1, 2, 4]);
    expect(bigRoadColumns(shoe('BBP')).map((column) => column[0].side)).toEqual(['banker', 'player']);
  });

  it('marks ties on the entry before them and never gives them a cell', () => {
    const columns = bigRoadColumns(shoe('B T T P T B'));
    expect(columns.map((column) => column.length)).toEqual([1, 1, 1]);
    expect(columns.map((column) => column[0].ties)).toEqual([2, 1, 0]);
  });

  it('does not break a run for a tie in the middle of it', () => {
    const columns = bigRoadColumns(shoe('B B T B'));
    expect(columns).toHaveLength(1);
    expect(columns[0].map((entry) => entry.ties)).toEqual([0, 1, 0]);
  });

  it('holds ties that open a shoe for the first real entry', () => {
    expect(bigRoadColumns(shoe('T T'))).toEqual([]);
    expect(bigRoadColumns(shoe('T T P'))[0][0]).toMatchObject({ side: 'player', ties: 2 });
  });

  it('carries pairs and naturals onto the entry', () => {
    expect(bigRoadColumns(shoe('Bbn Pp'))).toMatchObject([
      [{ bankerPair: true, natural: true, playerPair: false }],
      [{ playerPair: true, bankerPair: false }],
    ]);
  });
});

describe('placing runs on the grid', () => {
  it('fills a column downwards', () => {
    expect(draw(placeColumns(bigRoadColumns(shoe('BBB PP B'))), (e) => (e.side === 'banker' ? 'B' : 'P'))).toEqual(['BPB', 'BP.', 'B..']);
  });

  it('turns right at the bottom: a dragon tail', () => {
    expect(draw(placeColumns(bigRoadColumns(shoe('BBBBBBBBB'))), () => 'B')).toEqual(['B...', 'B...', 'B...', 'B...', 'B...', 'BBBB']);
  });

  it('turns right early when the cell below is taken by an earlier tail', () => {
    // Eight bankers run down and along row 5. The player run after them is stopped at row 4.
    const placed = placeColumns(bigRoadColumns(shoe('BBBBBBBB PPPPPPP')));
    expect(draw(placed, (e) => (e.side === 'banker' ? 'B' : 'P'))).toEqual(['BP..', 'BP..', 'BP..', 'BP..', 'BPPP', 'BBB.']);
  });

  it('starts the run after a tail in the next free top cell', () => {
    const placed = placeColumns(bigRoadColumns(shoe('BBBBBBBB P B')));
    expect(placed.filter((p) => p.row === 0).map((p) => p.col)).toEqual([0, 1, 2]);
  });

  it('never puts two entries in one cell', () => {
    const placed = placeColumns(bigRoadColumns(shoe('BBBBBBBBBB PPPPPPPPP BBBBBBBB PPPPPPP BBBBBB PPPPP B P BBBBBBBBBBBB')));
    expect(new Set(placed.map((p) => `${p.col},${p.row}`)).size).toBe(placed.length);
    expect(placed.every((p) => p.row >= 0 && p.row < ROAD_ROWS)).toBe(true);
  });
});

describe('derived roads', () => {
  it('have not started while the big road is too short', () => {
    expect(derivedMarks(lengths('BBBB'), 1)).toEqual([]);
    expect(derivedMarks(lengths('BBBB P'), 1)).toEqual([]); // column 1, row 0: one entry short
    expect(derivedMarks(lengths('B P B'), 2)).toEqual([]);
    expect(derivedMarks(lengths('B P B P'), 3)).toEqual([]);
  });

  it('big eye boy starts at the second entry of the second column', () => {
    // Column 0 has four entries, so row 1 of column 1 has a neighbour to its left: red.
    expect(derivedMarks(lengths('BBBB PP'), 1)).toEqual([r]);
  });

  it('big eye boy starts at the third column when the second has one entry', () => {
    // New column: compare the two columns before it. 1 against 4: different, blue.
    expect(derivedMarks(lengths('BBBB P B'), 1)).toEqual([b]);
  });

  it('is all red for a perfect chop (B P B P …): every column repeats the last', () => {
    expect(derivedMarks(lengths('B P B P B P B P'), 1)).toEqual([r, r, r, r, r, r]);
    expect(derivedMarks(lengths('B P B P B P B P'), 2)).toEqual([r, r, r, r, r]);
    expect(derivedMarks(lengths('B P B P B P B P'), 3)).toEqual([r, r, r, r]);
  });

  it('is all red for equal doubles (BB PP BB PP)', () => {
    expect(derivedMarks(lengths('BB PP BB PP'), 1)).toEqual([r, r, r, r, r]);
  });

  it('goes blue the moment a run stops one short of its neighbour, and red again past it', () => {
    // Columns: 2, then a run that grows to 4. Row 1 has a neighbour (red); row 2 is one past
    // the neighbour's end (blue); row 3 is two past it (red again).
    expect(derivedMarks(lengths('BB PPPP'), 1)).toEqual([r, b, r]);
  });

  it('goes blue on a new column when the last two columns differ in length', () => {
    // 3, 1, then a new column: 1 against 3 → blue. Then 1, 1 → red.
    expect(derivedMarks(lengths('BBB P B P'), 1)).toEqual([b, r]);
  });

  it('small road looks two columns back, cockroach three', () => {
    // Columns 3, 1, 3, 1, 3. Looking two back, every column matches: the small road is all red.
    const pattern = 'BBB P BBB P BBB';
    expect(derivedMarks(lengths(pattern), 2)).toEqual([r, r, r, r, r, r]);
    // Looking one back (3 against 1) the big eye boy sees nothing but change at the top…
    expect(derivedMarks(lengths(pattern), 1).filter((m) => m === b).length).toBeGreaterThan(0);
    // …and the cockroach compares 3 with 1 again.
    expect(derivedMarks(lengths('BBB P BBB P BBB P'), 3).filter((m) => m === b).length).toBeGreaterThan(0);
  });

  it('ignores ties: they change no column length', () => {
    expect(derivedMarks(lengths('BB T PP T T BB PP'), 1)).toEqual(derivedMarks(lengths('BB PP BB PP'), 1));
  });

  it('adds exactly one mark per big-road entry once it has started', () => {
    const pattern = 'BBPBPPPBBBBPBPPBBPBBBPPPPBPB';
    for (const gap of [1, 2, 3] as const) {
      let previous = 0;
      let started = false;
      for (let n = 1; n <= pattern.length; n++) {
        const count = derivedMarks(lengths(pattern.slice(0, n)), gap).length;
        if (started) expect(count - previous).toBe(1);
        if (count > 0) started = true;
        previous = count;
      }
      expect(started).toBe(true);
    }
  });
});

describe('runs', () => {
  it('groups consecutive equal marks', () => {
    expect(runs<Mark>([r, r, b, r, r, r])).toEqual([[r, r], [b], [r, r, r]]);
    expect(runs([])).toEqual([]);
  });
});

describe('bead plate', () => {
  it('fills columns of six, top to bottom, ties included', () => {
    const placed = beadPlate(shoe('BPTBPB PB'));
    expect(draw(placed, (result) => result.winner[0].toUpperCase())).toEqual(['BP', 'PB', 'T.', 'B.', 'P.', 'B.']);
  });
});

describe('inView', () => {
  it('leaves a road that fits alone', () => {
    const placed = beadPlate(shoe('BPBPBP BP'));
    expect(inView(placed, 10)).toEqual(placed);
  });

  it('scrolls so the newest column is the last one shown', () => {
    const placed = beadPlate(shoe('BPBPBP'.repeat(5))); // five full columns
    const shown = inView(placed, 3);
    expect(Math.max(...shown.map((p) => p.col))).toBe(2);
    expect(shown).toHaveLength(18);
    expect(shown[0].item.roundId).toBe(13); // the first two columns scrolled off
  });
});

describe('predict', () => {
  it('says what each derived road would add for either winner', () => {
    const results = shoe('BB PP BB P');
    // Another P makes the last column 2 long, level with its neighbour: red on the big eye boy.
    expect(predict(results, 'player').bigEye).toBe(r);
    // A B starts a new column after a run of 1 where the pattern had 2: blue.
    expect(predict(results, 'banker').bigEye).toBe(b);
  });

  it('agrees with what the roads really do next', () => {
    const pattern = 'BBPBPPPBBBBPBPPBBPBBBPPPPBPB';
    for (let n = 6; n < pattern.length; n++) {
      const before = shoe(pattern.slice(0, n));
      const side = pattern[n] === 'B' ? 'banker' : 'player';
      const after = buildRoads(shoe(pattern.slice(0, n + 1)));
      const said = predict(before, side);
      const marks = (placed: Placed<Mark>[]) => placed.length;
      const now = buildRoads(before);
      if (marks(after.bigEye) > marks(now.bigEye)) expect(said.bigEye).not.toBeNull();
      if (marks(after.small) > marks(now.small)) expect(said.small).not.toBeNull();
      if (marks(after.cockroach) > marks(now.cockroach)) expect(said.cockroach).not.toBeNull();
    }
  });

  it('predicts nothing before a road has started', () => {
    expect(predict(shoe('B'), 'banker')).toEqual({ bigEye: null, small: null, cockroach: null });
  });
});

describe('shoeStats', () => {
  it('counts winners, pairs and naturals', () => {
    expect(shoeStats(shoe('Bb Pn T Bbp Pn'))).toEqual({ coups: 5, banker: 2, player: 2, tie: 1, bankerPair: 2, playerPair: 1, natural: 2 });
  });
});

describe('buildRoads', () => {
  it('builds all five from one list of results', () => {
    const roads = buildRoads(shoe('BB PP BB PP T B'));
    expect(roads.bead).toHaveLength(10);
    expect(roads.big).toHaveLength(9); // the tie has no cell
    expect(roads.bigEye.length).toBeGreaterThan(roads.small.length);
    expect(roads.small.length).toBeGreaterThan(roads.cockroach.length);
  });

  it('is empty for a new shoe', () => {
    expect(buildRoads([])).toEqual({ bead: [], big: [], bigEye: [], small: [], cockroach: [] });
  });
});
