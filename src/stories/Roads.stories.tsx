// The scoreboard from fixed shoes. The roads are pure functions of the results, so each story is
// just a list of results; the interesting ones are the shapes that are easy to get wrong.
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useEffect, useState } from 'react';
import { buildRoads } from '../roads/roads';
import { BeadPlate, BigRoad, DerivedRoad, RoadsPanel } from '../ui/roads';
import { CHOP, DRAGON, OPENS_WITH_TIES, TYPICAL } from './fixtures';

const meta: Meta = { title: 'Roads' };
export default meta;

export const Scoreboard: StoryObj<typeof RoadsPanel> = {
  render: (args) => (
    <div className={`story-roads${args.compact ? ' narrow' : ''}`}>
      <RoadsPanel {...args} />
    </div>
  ),
  args: { results: TYPICAL, shoe: 3, compact: false },
};

export const ScoreboardOnAPhone: StoryObj<typeof RoadsPanel> = {
  name: 'Scoreboard: phone layout',
  ...Scoreboard,
  args: { results: TYPICAL, shoe: 3, compact: true },
};
export const EmptyShoe: StoryObj<typeof RoadsPanel> = {
  name: 'Scoreboard: new shoe',
  ...Scoreboard,
  args: { results: [], shoe: 4, compact: false },
};

export const DragonTail: StoryObj = {
  name: 'Big road: dragon tail',
  render: () => (
    <div className="story-roads roads">
      <p>Nine Bankers in a row: the streak reaches the bottom row and turns right. The next column still starts at the top.</p>
      <BigRoad placed={buildRoads(DRAGON).big} cols={22} />
    </div>
  ),
};

export const TiesFirst: StoryObj = {
  name: 'Big road: a shoe that opens with ties',
  render: () => (
    <div className="story-roads roads">
      <p>Two ties before any win: they wait, and are drawn on the first Banker entry with the count.</p>
      <BigRoad placed={buildRoads(OPENS_WITH_TIES).big} cols={22} />
      <BeadPlate results={OPENS_WITH_TIES} cols={12} />
    </div>
  ),
};

export const Derived: StoryObj = {
  name: 'Derived roads: a chopping shoe',
  render: () => {
    const roads = buildRoads(CHOP);
    return (
      <div className="story-roads roads">
        <p>Banker and Player taking turns is a regular pattern, so all three derived roads run red.</p>
        <BigRoad placed={roads.big} cols={22} />
        <DerivedRoad kind="bigEye" placed={roads.bigEye} cols={44} />
        <DerivedRoad kind="small" placed={roads.small} cols={44} />
        <DerivedRoad kind="cockroach" placed={roads.cockroach} cols={44} />
      </div>
    );
  },
};

export const Growing: StoryObj = {
  name: 'A shoe being played',
  render: function GrowingStory() {
    const [count, setCount] = useState(1);
    useEffect(() => {
      const id = setInterval(() => setCount((n) => (n >= TYPICAL.length ? 1 : n + 1)), 700);
      return () => clearInterval(id);
    }, []);
    return (
      <div className="story-roads">
        <RoadsPanel results={TYPICAL.slice(0, count)} shoe={1} />
      </div>
    );
  },
};
