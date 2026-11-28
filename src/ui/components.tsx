/**
 * The DOM chrome around the canvas: everything the player reads or presses.
 *
 * Every component here is presentational. It gets props, draws, and calls back; none of them
 * reads the store or the controller, which is what lets Storybook show each one in any state.
 *
 * The bet spots are real buttons, not shapes in the canvas, so they can be reached with a
 * keyboard, read by a screen reader and sized for a thumb. The canvas is the picture.
 */
import { memo, useEffect, useRef } from 'react';
import { type Card, cardSpoken } from '../engine/cards';
import { type Outcome, wins } from '../engine/coup';
import { DEFAULT_RULES, type JurisdictionRules } from '../engine/jurisdiction';
import { exactOdds, theoreticalRtp } from '../engine/math';
import { type Cents, formatCents, formatChip } from '../engine/money';
import {
  BET_KEYS,
  BET_LABELS,
  type BetKey,
  type Bets,
  CHIP_VALUES,
  type ChipValue,
  LIMITS,
  TIMING,
  oddsLabel,
  spotMax,
} from '../engine/rules';
import type { Side } from '../roads/roads';
import type { Phase } from '../state/store';
import { moneySentence, resultSentence } from './sentences';
import { useCountdown } from './useCountdown';

// ---------- top bar ----------

export interface TopBarProps {
  connection: 'connecting' | 'online' | 'offline';
  transport: 'websocket' | 'worker' | null;
  sound: boolean;
  quality: 'high' | 'low';
  onToggleSound: () => void;
  onToggleQuality: () => void;
  onInfo: () => void;
}

/** Brand, connection state and the three settings buttons. */
export function TopBar(p: TopBarProps) {
  const link =
    p.connection !== 'online'
      ? p.connection === 'connecting'
        ? 'Connecting'
        : 'Reconnecting'
      : p.transport === 'websocket'
        ? 'Live server'
        : 'Local server';
  return (
    <header className="topbar">
      <div className="brand">
        <span className="brand-mark" aria-hidden>
          V
        </span>
        <span className="brand-name">Velvet Baccarat</span>
      </div>
      <span
        className={`link link-${p.connection}`}
        title={p.transport === 'websocket' ? 'Connected over WebSocket' : 'Table server running in a Web Worker'}
      >
        {link}
      </span>
      <div className="topbar-buttons">
        <button className="icon-btn" onClick={p.onToggleSound} aria-pressed={p.sound} aria-label={p.sound ? 'Mute sound' : 'Turn sound on'}>
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden>
            <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5H4z" fill="currentColor" />
            {p.sound ? (
              <path
                d="M15.5 8.5a5 5 0 010 7M18 6a8.5 8.5 0 010 12"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
              />
            ) : (
              <path d="M15.5 9.5l5 5m0-5l-5 5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            )}
          </svg>
        </button>
        <button
          className="icon-btn text"
          onClick={p.onToggleQuality}
          aria-label={`Graphics quality: ${p.quality === 'high' ? 'HD' : 'Lite'}. Switch`}
        >
          {p.quality === 'high' ? 'HD' : 'Lite'}
        </button>
        <button className="icon-btn" onClick={p.onInfo} aria-label="Rules and payouts">
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden>
            <circle cx="12" cy="12" r="9.5" fill="none" stroke="currentColor" strokeWidth="1.8" />
            <path d="M12 11v6" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
            <circle cx="12" cy="7.6" r="1.3" fill="currentColor" />
          </svg>
        </button>
      </div>
    </header>
  );
}

// ---------- status ----------

export interface StatusProps {
  phase: Phase;
  closesAt: number;
  bettingMs: number;
  squeezing: Side | null;
  outcome: Outcome | null;
  lastWin: { amount: Cents; stake: Cents } | null;
}

/** The line over the table that says where the round is, with the betting countdown. */
export function Status(p: StatusProps) {
  const left = useCountdown(p.closesAt, p.phase === 'betting');
  const seconds = Math.ceil(left / 1000);
  let text: string;
  let tone = 'calm';
  if (p.phase === 'connecting') text = 'Joining the table';
  else if (p.phase === 'betting') {
    text = 'Place your bets';
    if (seconds <= 3) tone = 'urgent';
  } else if (p.phase === 'closed') text = 'No more bets';
  else if (p.phase === 'dealing') text = p.squeezing ? `Squeezing the ${p.squeezing === 'player' ? 'Player' : 'Banker'} hand` : 'Dealing';
  else {
    text = p.outcome ? resultSentence(p.outcome) : '';
    tone = p.outcome?.winner ?? 'calm';
  }
  const money = p.phase === 'payout' ? moneySentence(p.lastWin) : '';
  return (
    <div className={`status status-${tone}`}>
      <span className="status-text">{text}</span>
      {money && <span className="status-money">{money}</span>}
      {p.phase === 'betting' && (
        <>
          <span className="status-seconds" aria-hidden>
            {seconds}
          </span>
          <span className="status-bar" aria-hidden>
            <i style={{ transform: `scaleX(${Math.min(1, left / Math.max(1, p.bettingMs))})` }} />
          </span>
        </>
      )}
    </div>
  );
}

/**
 * What a screen reader hears as the round goes on. One polite live region, updated a few
 * times a round, so the game can be followed without seeing the canvas.
 */
export function Announcer(p: {
  phase: Phase;
  outcome: Outcome | null;
  shown: { player: Card[]; banker: Card[] };
  lastWin: { amount: Cents; stake: Cents } | null;
}) {
  let text = '';
  if (p.phase === 'betting') text = 'Bets are open.';
  else if (p.phase === 'closed') text = 'No more bets.';
  else if (p.phase === 'result' && p.outcome) {
    const hand = (name: string, cards: Card[]) => `${name}: ${cards.map(cardSpoken).join(', ')}.`;
    text = `${resultSentence(p.outcome)}. ${hand('Player', p.shown.player)} ${hand('Banker', p.shown.banker)}`;
  } else if (p.phase === 'payout') text = moneySentence(p.lastWin);
  return (
    <div className="sr-only" role="status" aria-live="polite">
      {text}
    </div>
  );
}

// ---------- betting ----------

const CHIP_CLASS: Record<ChipValue, string> = { 100: 'chip-1', 500: 'chip-5', 2500: 'chip-25', 10_000: 'chip-100', 50_000: 'chip-500' };
/** The chip a stack is shown as: the largest denomination that fits in it. */
const chipFor = (stake: Cents): ChipValue => [...CHIP_VALUES].reverse().find((value) => stake >= value) ?? CHIP_VALUES[0];

/** A casino chip with its value on it. Decoration only; whatever holds it has the accessible name. */
export function Chip({ value, label, small = false }: { value: ChipValue; label?: string; small?: boolean }) {
  return (
    <span className={`chip ${CHIP_CLASS[value]}${small ? ' chip-small' : ''}`} aria-hidden>
      <b>{label ?? formatChip(value)}</b>
    </span>
  );
}

const SPOT_KEYS: Partial<Record<BetKey, string>> = { player: 'P', banker: 'B', tie: 'T' };

export interface BetSpotsProps {
  bets: Bets;
  /** True while bets can be placed. */
  open: boolean;
  /** The result on the table, to light the spots that won. */
  outcome: Outcome | null;
  onPlace: (key: BetKey) => void;
}

/** The five betting spots, laid out as they are printed on a table: pairs outside, Tie in the middle. */
export const BetSpots = memo(function BetSpots({ bets, open, outcome, onPlace }: BetSpotsProps) {
  return (
    <div className="spots" role="group" aria-label="Betting spots">
      {BET_KEYS.map((key) => {
        const stake = bets[key] ?? 0;
        const won = outcome ? wins(key, outcome) : false;
        const pushed = outcome?.winner === 'tie' && (key === 'player' || key === 'banker') && stake > 0;
        const state = outcome ? (won ? ' spot-won' : pushed ? ' spot-push' : stake > 0 ? ' spot-lost' : '') : '';
        const shortcut = SPOT_KEYS[key];
        return (
          <button
            key={key}
            className={`spot spot-${key}${state}`}
            disabled={!open}
            onClick={() => onPlace(key)}
            aria-label={`${BET_LABELS[key]}, pays ${oddsLabel(key)}. ${stake > 0 ? `Your bet: ${formatCents(stake)}` : 'No bet'}${won ? '. Won' : ''}`}
            aria-keyshortcuts={shortcut}
          >
            <span className="spot-name">{BET_LABELS[key]}</span>
            <span className="spot-odds">{oddsLabel(key)}</span>
            {stake > 0 && <Chip value={chipFor(stake)} label={formatChip(stake)} small />}
          </button>
        );
      })}
    </div>
  );
});

export interface ChipTrayProps {
  selected: ChipValue;
  open: boolean;
  /** What is on the table now, and what was on it last round: they decide which buttons do anything. */
  staked: Cents;
  lastStaked: Cents;
  onSelect: (value: ChipValue) => void;
  onUndo: () => void;
  onClear: () => void;
  onDouble: () => void;
  onRepeat: () => void;
}

/** The chips to bet with, and the four things you can do to the table. */
export const ChipTray = memo(function ChipTray(p: ChipTrayProps) {
  return (
    <div className="tray">
      <div className="tray-chips" role="radiogroup" aria-label="Chip value">
        {CHIP_VALUES.map((value) => (
          <button
            key={value}
            className={`chip-btn${value === p.selected ? ' is-selected' : ''}`}
            role="radio"
            aria-checked={value === p.selected}
            aria-label={`Chip ${formatCents(value)}`}
            onClick={() => p.onSelect(value)}
          >
            <Chip value={value} />
          </button>
        ))}
      </div>
      <div className="tray-actions">
        <button onClick={p.onUndo} disabled={!p.open || p.staked === 0}>
          Undo
        </button>
        <button onClick={p.onClear} disabled={!p.open || p.staked === 0}>
          Clear
        </button>
        <button onClick={p.onDouble} disabled={!p.open || p.staked === 0}>
          Double
        </button>
        <button onClick={p.onRepeat} disabled={!p.open || p.staked > 0 || p.lastStaked === 0}>
          Repeat
        </button>
      </div>
    </div>
  );
});

/** Balance, what is staked this round, and the last return. */
export const Wallet = memo(function Wallet({
  balance,
  staked,
  lastWin,
}: {
  balance: Cents;
  staked: Cents;
  lastWin: { amount: Cents; stake: Cents } | null;
}) {
  // "Win" shows what came back only when it was more than what went out.
  const won = lastWin && lastWin.amount > lastWin.stake ? lastWin.amount : 0;
  return (
    <dl className="wallet">
      <div>
        <dt>Balance</dt>
        <dd>{formatCents(balance)}</dd>
      </div>
      <div>
        <dt>Bet</dt>
        <dd>{formatCents(staked)}</dd>
      </div>
      <div className={won > 0 ? 'wallet-win' : ''}>
        <dt>Win</dt>
        <dd>{formatCents(won)}</dd>
      </div>
    </dl>
  );
});

/** How long the session has run and how much the player is up or down. Shown where the rule set asks for it. */
export function SessionInfo({ startedAt, net }: { startedAt: number; net: Cents }) {
  const ref = useRef<HTMLSpanElement>(null);
  // The clock is written straight to the DOM once a second: no React render for a ticking number.
  useEffect(() => {
    const write = () => {
      const seconds = Math.max(0, Math.floor((Date.now() - startedAt) / 1000));
      const text = `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
      if (ref.current) ref.current.textContent = text;
    };
    write();
    const id = setInterval(write, 1000);
    return () => clearInterval(id);
  }, [startedAt]);
  return (
    <div className="session" aria-label="Session">
      <span>
        Time played <b ref={ref}>00:00</b>
      </span>
      <span>
        Net position{' '}
        <b className={net < 0 ? 'is-down' : ''}>
          {net < 0 ? '−' : net > 0 ? '+' : ''}
          {formatCents(Math.abs(net))}
        </b>
      </span>
    </div>
  );
}

/** A short message that goes away by itself. */
export function Notice({ text, onDismiss }: { text: string | null; onDismiss: () => void }) {
  useEffect(() => {
    if (!text) return;
    const id = setTimeout(onDismiss, 3200);
    return () => clearTimeout(id);
  }, [text, onDismiss]);
  if (!text) return null;
  return (
    <div className="notice" role="alert" onClick={onDismiss}>
      {text}
    </div>
  );
}

/** Shown when the demo wallet cannot cover the smallest bet. */
export function OutOfCredits({ onNewSession }: { onNewSession: () => void }) {
  return (
    <div className="broke" role="alert">
      <span>You are out of demo credits.</span>
      <button onClick={onNewSession}>Start a new session</button>
    </div>
  );
}

/** Frame rate, for `?debug`. Written straight to the DOM twice a second. */
export function FpsBadge({ read }: { read: () => number }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const id = setInterval(() => {
      if (ref.current) ref.current.textContent = `${read()} fps`;
    }, 500);
    return () => clearInterval(id);
  }, [read]);
  return <span className="fps" ref={ref} />;
}

// ---------- rules dialog ----------

const percent = (value: number, digits = 2) => `${(value * 100).toFixed(digits)}%`;

/** Rules, payouts with the return worked out from the engine, and how to read the scoreboard. */
export function InfoDialog({ open, onClose, rules = DEFAULT_RULES }: { open: boolean; onClose: () => void; rules?: JurisdictionRules }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  // Worked out from the rules, not typed in: if a payout changes, this table changes with it.
  const odds = open ? exactOdds() : null;
  const chance: Record<BetKey, number> = odds
    ? { player: odds.player, banker: odds.banker, tie: odds.tie, playerPair: odds.pair, bankerPair: odds.pair }
    : { player: 0, banker: 0, tie: 0, playerPair: 0, bankerPair: 0 };
  return (
    <dialog
      ref={ref}
      className="info"
      onClose={onClose}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
    >
      <div className="info-body">
        <h2>How Velvet Baccarat works</h2>
        <p>
          Two hands are dealt, Player and Banker. You bet on which one ends closer to nine, or on a tie. Aces count one, tens and picture
          cards count nothing, and only the last digit of a total counts, so a 7 and an 8 make 5.
        </p>
        <table>
          <thead>
            <tr>
              <th scope="col">Bet</th>
              <th scope="col">Pays</th>
              <th scope="col">Chance</th>
              <th scope="col">Return</th>
              <th scope="col">Limit</th>
            </tr>
          </thead>
          <tbody>
            {(['banker', 'player', 'tie', 'bankerPair', 'playerPair'] as const).map((key) => (
              <tr key={key}>
                <th scope="row">{BET_LABELS[key]}</th>
                <td>{oddsLabel(key)}</td>
                <td>{odds ? percent(chance[key]) : ''}</td>
                <td>{odds ? percent(theoreticalRtp(key)) : ''}</td>
                <td>{formatCents(spotMax(key))}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="info-small">
          Return is the long-run share of stakes paid back, for the first hand of an eight-deck shoe. Banker pays 0.95 to 1 because that
          hand wins slightly more often. On a tie, Player and Banker bets are returned. Bets from {formatCents(LIMITS.minBet)}, up to{' '}
          {formatCents(LIMITS.maxTotal)} a round.
        </p>

        <h3>Third cards</h3>
        <p>
          An 8 or 9 on the first two cards is a natural and the hand ends there. Otherwise Player draws on 0 to 5 and stands on 6 or 7.
          Banker then draws or stands by a fixed table that depends on Player&rsquo;s third card. Nobody chooses anything: the rules play
          the hand.
        </p>

        <h3>The squeeze</h3>
        <p>
          Bet on Player or Banker and that hand is yours to open. Drag any edge of a card to peel it back; the cards have no corner numbers,
          so you read them from the pips. Every hand runs on the table&rsquo;s clock: the first two cards have{' '}
          {TIMING.squeezeInitial / 1000} seconds, and whatever is still shut at the end the dealer opens. With no bet on either hand, the
          dealer squeezes.
        </p>

        <h3>The scoreboard</h3>
        <ul className="info-list">
          <li>
            <b>Bead plate</b> Every result in order: B, P or T. A red corner dot is a Banker pair, a blue one a Player pair.
          </li>
          <li>
            <b>Big road</b> Streaks. A new column starts each time the winner changes. A green slash is a tie.
          </li>
          <li>
            <b>Big eye boy, small road, cockroach</b> These do not show who won. Red means the big road is repeating its pattern, blue means
            it is not.
          </li>
          <li>
            <b>Next</b> What those three roads would add if Banker or Player wins the next hand.
          </li>
        </ul>
        <p className="info-small">The roads are a record. Every hand is independent of them, and nothing here predicts a result.</p>

        <h3>Keys</h3>
        <p>
          <kbd>P</kbd> Player, <kbd>B</kbd> Banker, <kbd>T</kbd> Tie, <kbd>U</kbd> undo, <kbd>R</kbd> repeat.
        </p>

        <p className="info-small">
          Demo credits only: this is a portfolio project and no money is involved. Results come from the table server, which shuffles eight
          decks with a cryptographic random number generator. If the connection drops, the server still finishes the hand and pays your
          session, and you rejoin the same table when it comes back.
          {rules.id === 'ukgc' &&
            ` Rule set: Great Britain. A round takes at least ${rules.minRoundMs / 1000} seconds, and time played and net position stay on screen.`}
        </p>
        <button className="info-close" onClick={onClose}>
          Close
        </button>
      </div>
    </dialog>
  );
}
