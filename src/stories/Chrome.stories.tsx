// Every piece of DOM chrome, driven by props alone. Open the Controls panel to change them.
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { outcomeOf } from '../engine/coup';
import { UKGC_RULES } from '../engine/jurisdiction';
import { CHIP_VALUES, type ChipValue } from '../engine/rules';
import {
  Announcer,
  BetSpots,
  Chip,
  ChipTray,
  InfoDialog,
  Notice,
  OutOfCredits,
  SessionInfo,
  Status,
  TopBar,
  Wallet,
} from '../ui/components';

const meta: Meta = { title: 'Chrome' };
export default meta;

const noop = () => undefined;
/** Banker 7 beats Player 5, in five cards. */
const BANKER_WINS = outcomeOf({ player: [1, 2, 9], banker: [2, 3] });
/** Six all. Player's two threes are also a pair. */
const TIE = outcomeOf({ player: [2, 2], banker: [12, 5] });

export const Top: StoryObj<typeof TopBar> = {
  render: (args) => (
    <div className="story-frame">
      <TopBar {...args} />
    </div>
  ),
  args: {
    connection: 'online',
    transport: 'worker',
    sound: true,
    quality: 'high',
    onToggleSound: noop,
    onToggleQuality: noop,
    onInfo: noop,
  },
  argTypes: {
    connection: { control: 'inline-radio', options: ['connecting', 'online', 'offline'] },
    transport: { control: 'inline-radio', options: ['worker', 'websocket'] },
  },
};

export const StatusBetting: StoryObj<typeof Status> = {
  name: 'Status: betting',
  render: (args) => (
    <div className="story-frame feed-frame">
      {/* closesAt is worked out when the story mounts, so the countdown runs */}
      <Status {...args} closesAt={Date.now() + args.bettingMs * 0.7} />
    </div>
  ),
  args: { phase: 'betting', bettingMs: 15_000, squeezing: null, outcome: null, lastWin: null },
};

export const StatusSqueeze: StoryObj<typeof Status> = {
  name: 'Status: squeeze',
  ...StatusBetting,
  render: (args) => (
    <div className="story-frame feed-frame">
      <Status {...args} />
    </div>
  ),
  args: { phase: 'dealing', closesAt: 0, bettingMs: 15_000, squeezing: 'banker', outcome: null, lastWin: null },
  argTypes: { squeezing: { control: 'inline-radio', options: [null, 'player', 'banker'] } },
};

export const StatusResult: StoryObj<typeof Status> = {
  name: 'Status: result and payout',
  ...StatusSqueeze,
  args: { phase: 'payout', closesAt: 0, bettingMs: 15_000, squeezing: null, outcome: BANKER_WINS, lastWin: { amount: 1950, stake: 1500 } },
  argTypes: { phase: { control: 'inline-radio', options: ['result', 'payout'] } },
};

export const StatusPush: StoryObj<typeof Status> = {
  name: 'Status: bets returned on a tie',
  ...StatusSqueeze,
  args: { phase: 'payout', closesAt: 0, bettingMs: 15_000, squeezing: null, outcome: TIE, lastWin: { amount: 1000, stake: 1000 } },
};

export const Spots: StoryObj<typeof BetSpots> = {
  render: (args) => (
    <div className="story-frame">
      <BetSpots {...args} />
    </div>
  ),
  args: { bets: { banker: 2500, tie: 500 }, open: true, outcome: null, onPlace: noop },
};

export const SpotsAfterBankerWin: StoryObj<typeof BetSpots> = {
  name: 'Spots: Banker won',
  ...Spots,
  args: { bets: { banker: 2500, tie: 500, playerPair: 100 }, open: false, outcome: BANKER_WINS, onPlace: noop },
};

export const SpotsAfterTie: StoryObj<typeof BetSpots> = {
  name: 'Spots: tie, main bets returned',
  ...Spots,
  args: { bets: { banker: 2500, player: 500, tie: 500, playerPair: 100 }, open: false, outcome: TIE, onPlace: noop },
};

export const SpotsOnAPhone: StoryObj<typeof BetSpots> = {
  name: 'Spots: phone width',
  render: (args) => (
    <div className="story-frame narrow">
      <BetSpots {...args} />
    </div>
  ),
  args: { bets: { player: 50_000, bankerPair: 5000 }, open: true, outcome: null, onPlace: noop },
};

export const Tray: StoryObj<typeof ChipTray> = {
  render: function TrayStory(args) {
    const [selected, setSelected] = useState<ChipValue>(args.selected);
    return (
      <div className="story-frame">
        <div className="desk">
          <Wallet balance={98_500} staked={args.staked} lastWin={null} />
          <ChipTray {...args} selected={selected} onSelect={setSelected} />
        </div>
      </div>
    );
  },
  args: {
    selected: 500,
    open: true,
    staked: 1500,
    lastStaked: 1500,
    onSelect: noop,
    onUndo: noop,
    onClear: noop,
    onDouble: noop,
    onRepeat: noop,
  },
};

export const Chips: StoryObj = {
  render: () => (
    <div className="story-frame" style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
      {CHIP_VALUES.map((value) => (
        <Chip key={value} value={value} />
      ))}
      <Chip value={2500} label="75" small />
      <Chip value={50_000} label="1.2K" small />
    </div>
  ),
};

export const WalletAfterWin: StoryObj<typeof Wallet> = {
  name: 'Wallet',
  render: (args) => (
    <div className="story-frame">
      <div className="desk">
        <Wallet {...args} />
      </div>
    </div>
  ),
  args: { balance: 100_450, staked: 1500, lastWin: { amount: 1950, stake: 1500 } },
};

export const Session: StoryObj<typeof SessionInfo> = {
  name: 'Session info (UKGC rule set)',
  render: (args) => (
    <div className="story-frame">
      <SessionInfo {...args} startedAt={Date.now() - 754_000} />
    </div>
  ),
  args: { net: -4250 },
};

export const Message: StoryObj<typeof Notice> = {
  render: (args) => (
    <div className="story-frame feed-frame">
      <Notice {...args} />
    </div>
  ),
  args: { text: 'That spot is at its limit', onDismiss: noop },
};

export const Broke: StoryObj<typeof OutOfCredits> = {
  render: (args) => (
    <div className="story-frame">
      <OutOfCredits {...args} />
    </div>
  ),
  args: { onNewSession: noop },
};

export const Rules: StoryObj<typeof InfoDialog> = {
  render: function RulesStory(args) {
    const [open, setOpen] = useState(true);
    return (
      <div className="story-frame">
        <button className="info-close" onClick={() => setOpen(true)}>
          Open the rules
        </button>
        <InfoDialog {...args} open={open} onClose={() => setOpen(false)} />
      </div>
    );
  },
};

export const RulesUkgc: StoryObj<typeof InfoDialog> = { name: 'Rules (UKGC rule set)', ...Rules, args: { rules: UKGC_RULES } };

export const ScreenReader: StoryObj<typeof Announcer> = {
  name: 'What a screen reader hears',
  // The live region is visually hidden in the game; here it is shown so the wording can be reviewed.
  render: (args) => (
    <div className="story-frame" style={{ userSelect: 'text' }}>
      <style>{`.story-frame .sr-only { position: static; width: auto; height: auto; clip-path: none; white-space: normal; }`}</style>
      <Announcer {...args} />
    </div>
  ),
  args: { phase: 'result', outcome: BANKER_WINS, shown: { player: [1, 2, 9], banker: [2, 3] }, lastWin: null },
  argTypes: { phase: { control: 'inline-radio', options: ['betting', 'closed', 'result', 'payout'] } },
};
