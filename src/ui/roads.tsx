/**
 * The scoreboard: the five roads every baccarat table shows, drawn as SVG.
 *
 * These components only draw. The roads themselves are worked out by pure functions in
 * roads/roads.ts and passed in already laid out, so a road can be shown in Storybook, or
 * checked in a test, from nothing more than a list of results.
 *
 * Banker is red and Player is blue, as on every table. Colour is never the only signal: the
 * bead plate carries a letter, and each road has a text alternative for screen readers.
 */
import { memo, useMemo } from 'react';
import type { Result } from '../engine/protocol';
import { type BigRoadEntry, type Mark, type Placed, ROAD_ROWS, type Side, buildRoads, inView, predict, shoeStats } from '../roads/roads';

const LETTER = { player: 'P', banker: 'B', tie: 'T' } as const;
const WORD = { player: 'Player', banker: 'Banker', tie: 'Tie' } as const;

/** The paper grid a road is drawn on. One unit is one cell. */
function Grid({ cols, label, children }: { cols: number; label: string; children: React.ReactNode }) {
  const lines = [];
  for (let c = 1; c < cols; c++) lines.push(<line key={`c${c}`} x1={c} y1={0} x2={c} y2={ROAD_ROWS} />);
  for (let r = 1; r < ROAD_ROWS; r++) lines.push(<line key={`r${r}`} x1={0} y1={r} x2={cols} y2={r} />);
  return (
    <svg className="road" viewBox={`0 0 ${cols} ${ROAD_ROWS}`} role="img" aria-label={label} preserveAspectRatio="xMinYMin meet">
      <g className="road-grid">{lines}</g>
      {children}
    </svg>
  );
}

/** Pair dots: Banker pair top left in red, Player pair bottom right in blue. */
function PairDots({ x, y, playerPair, bankerPair }: { x: number; y: number; playerPair: boolean; bankerPair: boolean }) {
  return (
    <>
      {bankerPair && <circle className="mark-banker-fill dot" cx={x + 0.2} cy={y + 0.2} r={0.14} />}
      {playerPair && <circle className="mark-player-fill dot" cx={x + 0.8} cy={y + 0.8} r={0.14} />}
    </>
  );
}

/** Every result of the shoe in order, down each column: a filled disc with the winner's letter. */
export const BeadPlate = memo(function BeadPlate({ results, cols }: { results: readonly Result[]; cols: number }) {
  const placed = useMemo(() => inView(buildRoads(results).bead, cols), [results, cols]);
  const recent = results.slice(-12).map((r) => WORD[r.winner]);
  return (
    <Grid cols={cols} label={`Bead plate. ${results.length} results. Most recent: ${recent.join(', ') || 'none yet'}.`}>
      {placed.map(({ col, row, item }) => (
        <g key={item.roundId}>
          <circle className={`mark-${item.winner}-fill`} cx={col + 0.5} cy={row + 0.5} r={0.41} />
          <text className="bead-letter" x={col + 0.5} y={row + 0.52}>
            {LETTER[item.winner]}
          </text>
          <PairDots x={col} y={row} playerPair={item.playerPair} bankerPair={item.bankerPair} />
        </g>
      ))}
    </Grid>
  );
});

/** Streaks: a ring per Player or Banker win, a new column when the winner changes, a green slash for ties. */
export const BigRoad = memo(function BigRoad({ placed, cols }: { placed: readonly Placed<BigRoadEntry>[]; cols: number }) {
  const shown = useMemo(() => inView(placed, cols), [placed, cols]);
  const last = placed.at(-1);
  const label = last ? `Big road. ${placed.length} entries. The last one is ${WORD[last.item.side]}.` : 'Big road. Empty.';
  return (
    <Grid cols={cols} label={label}>
      {shown.map(({ col, row, item }, i) => (
        <g key={i}>
          <circle className={`mark-${item.side}-ring`} cx={col + 0.5} cy={row + 0.5} r={0.36} />
          {item.ties > 0 && <line className="mark-tie-slash" x1={col + 0.2} y1={row + 0.8} x2={col + 0.8} y2={row + 0.2} />}
          {item.ties > 1 && (
            <text className="tie-count" x={col + 0.5} y={row + 0.52}>
              {item.ties}
            </text>
          )}
          <PairDots x={col} y={row} playerPair={item.playerPair} bankerPair={item.bankerPair} />
        </g>
      ))}
    </Grid>
  );
});

type DerivedKind = 'bigEye' | 'small' | 'cockroach';
const DERIVED_NAME: Record<DerivedKind, string> = { bigEye: 'Big eye boy', small: 'Small road', cockroach: 'Cockroach road' };

/** One derived-road mark, centred on (x, y): a ring, a disc or a slash, in the mark's colour. */
function DerivedMark({ kind, mark, x, y, size = 1 }: { kind: DerivedKind; mark: Mark; x: number; y: number; size?: number }) {
  if (kind === 'bigEye') return <circle className={`derived-ring derived-${mark}`} cx={x} cy={y} r={0.3 * size} />;
  if (kind === 'small') return <circle className={`derived-fill derived-${mark}`} cx={x} cy={y} r={0.32 * size} />;
  return (
    <line className={`derived-slash derived-${mark}`} x1={x - 0.28 * size} y1={y + 0.28 * size} x2={x + 0.28 * size} y2={y - 0.28 * size} />
  );
}

/**
 * A derived road. It does not record who won: red means the big road is repeating its own
 * shape, blue means it is not. The three roads differ only in how far back they compare.
 */
export const DerivedRoad = memo(function DerivedRoad({
  kind,
  placed,
  cols,
}: {
  kind: DerivedKind;
  placed: readonly Placed<Mark>[];
  cols: number;
}) {
  const shown = useMemo(() => inView(placed, cols), [placed, cols]);
  const reds = placed.filter((p) => p.item === 'red').length;
  return (
    <Grid cols={cols} label={`${DERIVED_NAME[kind]}. ${reds} red, ${placed.length - reds} blue.`}>
      {shown.map(({ col, row, item }, i) => (
        <DerivedMark key={i} kind={kind} mark={item} x={col + 0.5} y={row + 0.5} />
      ))}
    </Grid>
  );
});

/** What the three derived roads would add if this side won next. */
function Prediction({ side, results }: { side: Side; results: readonly Result[] }) {
  const next = useMemo(() => predict(results, side), [results, side]);
  const kinds: DerivedKind[] = ['bigEye', 'small', 'cockroach'];
  const spoken = kinds.map((kind) => `${DERIVED_NAME[kind]} ${next[kind] ?? 'nothing yet'}`).join(', ');
  return (
    <div className={`prediction prediction-${side}`} role="img" aria-label={`If ${WORD[side]} wins next: ${spoken}.`}>
      <span className="prediction-side">{LETTER[side]}</span>
      <svg viewBox="0 0 3 1" aria-hidden>
        {kinds.map((kind, i) => {
          const mark = next[kind];
          return mark ? (
            <DerivedMark key={kind} kind={kind} mark={mark} x={i + 0.5} y={0.5} />
          ) : (
            <circle key={kind} className="prediction-none" cx={i + 0.5} cy={0.5} r={0.06} />
          );
        })}
      </svg>
    </div>
  );
}

/**
 * How many columns each road shows. The derived roads are drawn at half the size of the big
 * road, as on a real scoreboard, so they show twice the columns in the same width.
 * `compact` is the phone layout: the bead plate beside the other four.
 */
const COLUMNS = {
  wide: { bead: 12, big: 22, bigEye: 44, small: 22, cockroach: 22 },
  compact: { bead: 6, big: 24, bigEye: 16, small: 16, cockroach: 16 },
} as const;

/** The whole scoreboard: totals for the shoe, the five roads and the two predictions. */
export const RoadsPanel = memo(function RoadsPanel({
  results,
  shoe,
  compact = false,
}: {
  results: readonly Result[];
  shoe: number;
  compact?: boolean;
}) {
  const roads = useMemo(() => buildRoads(results), [results]);
  const stats = useMemo(() => shoeStats(results), [results]);
  const cols = compact ? COLUMNS.compact : COLUMNS.wide;
  return (
    <section className={`roads${compact ? ' roads-compact' : ''}`} aria-label="Scoreboard">
      <header className="roads-head">
        <h2>
          Shoe {shoe || 1}
          <span className="roads-count">{stats.coups} hands</span>
        </h2>
        <dl className="roads-stats">
          <div className="stat-banker">
            <dt>Banker</dt>
            <dd>{stats.banker}</dd>
          </div>
          <div className="stat-player">
            <dt>Player</dt>
            <dd>{stats.player}</dd>
          </div>
          <div className="stat-tie">
            <dt>Tie</dt>
            <dd>{stats.tie}</dd>
          </div>
          <div>
            <dt>Pairs</dt>
            <dd>{stats.bankerPair + stats.playerPair}</dd>
          </div>
        </dl>
      </header>
      <div className="roads-sheet">
        <div className="road-bead">
          <BeadPlate results={results} cols={cols.bead} />
        </div>
        <div className="road-big">
          <BigRoad placed={roads.big} cols={cols.big} />
        </div>
        <div className="road-eye">
          <DerivedRoad kind="bigEye" placed={roads.bigEye} cols={cols.bigEye} />
        </div>
        <div className="road-small">
          <DerivedRoad kind="small" placed={roads.small} cols={cols.small} />
        </div>
        <div className="road-roach">
          <DerivedRoad kind="cockroach" placed={roads.cockroach} cols={cols.cockroach} />
        </div>
      </div>
      <footer className="roads-foot">
        <span>Next</span>
        <Prediction side="banker" results={results} />
        <Prediction side="player" results={results} />
        <ul className="roads-legend" aria-label="Legend">
          <li className="legend-banker">Banker</li>
          <li className="legend-player">Player</li>
          <li className="legend-tie">Tie</li>
        </ul>
      </footer>
    </section>
  );
});
