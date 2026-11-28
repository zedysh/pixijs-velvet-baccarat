// The Pixi pieces, live. The squeeze card can be peeled with the mouse or a finger; the table
// story deals a fixed coup through the same scene class the game uses, with no server behind it.
import type { Meta, StoryObj } from '@storybook/react-vite';
import { Application, type Texture } from 'pixi.js';
import { useEffect, useRef } from 'react';
import { type Card, RANKS, SUITS } from '../engine/cards';
import { handTotal, outcomeOf } from '../engine/coup';
import { squeezeBackTexture, squeezeFaceTexture } from '../scene/cardArt';
import { SqueezeCard } from '../scene/SqueezeCard';
import { TableScene } from '../scene/TableScene';

const meta: Meta = { title: 'Scene' };
export default meta;

const cardOf = (rank: string, suit: string): Card =>
  SUITS.indexOf(suit as (typeof SUITS)[number]) * 13 + RANKS.indexOf(rank as (typeof RANKS)[number]);
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

interface SqueezeArgs {
  rank: (typeof RANKS)[number];
  suit: (typeof SUITS)[number];
  dealer: boolean;
}

export const Squeeze: StoryObj<SqueezeArgs> = {
  name: 'Squeeze card',
  args: { rank: '9', suit: 'spades', dealer: false },
  argTypes: {
    rank: { control: 'select', options: [...RANKS] },
    suit: { control: 'inline-radio', options: [...SUITS] },
    dealer: { description: 'Let the dealer squeeze instead' },
  },
  render: function SqueezeStory({ rank, suit, dealer }) {
    const host = useRef<HTMLDivElement>(null);
    useEffect(() => {
      const app = new Application();
      let textures: Texture[] = [];
      const ready = (async () => {
        await app.init({
          width: 520,
          height: 520,
          background: 0x12060a,
          antialias: true,
          resolution: Math.min(2, window.devicePixelRatio),
          autoDensity: true,
        });
        await document.fonts.load("800 20px 'Unbounded'").catch(() => undefined);
        host.current?.appendChild(app.canvas);
        textures = [squeezeBackTexture(420), squeezeFaceTexture(cardOf(rank, suit), 420)];
        const card = new SqueezeCard(textures[0], textures[1], 250, !dealer);
        card.position.set(260, 260);
        app.stage.addChild(card);
        if (dealer) setTimeout(() => card.autoPeel(2.4, true), 600);
      })();
      return () => {
        void ready.then(() => {
          app.destroy(true, { children: true });
          textures.forEach((texture) => texture.destroy(true));
        });
      };
    }, [rank, suit, dealer]);
    return (
      <div>
        <div ref={host} />
        <p style={{ maxWidth: 520 }}>
          Drag any edge or corner. Let go past about 40% and the card turns over; let go earlier and it lies back down.
        </p>
      </div>
    );
  },
};

interface TableArgs {
  quality: 'high' | 'low';
  interactive: boolean;
}

/** Player 4 + 3 = 7. Banker K + 5 = 5, draws a 9: 4. Player wins 7 to 4. */
const COUP = {
  player: [cardOf('4', 'hearts'), cardOf('3', 'spades')],
  banker: [cardOf('K', 'clubs'), cardOf('5', 'diamonds'), cardOf('9', 'spades')],
};

export const Table: StoryObj<TableArgs> = {
  name: 'Table: one coup',
  args: { quality: 'high', interactive: true },
  argTypes: { quality: { control: 'inline-radio', options: ['high', 'low'] } },
  render: function TableStory({ quality, interactive }) {
    const host = useRef<HTMLDivElement>(null);
    useEffect(() => {
      if (!host.current) return;
      const scene = new TableScene(host.current);
      // An object, so the loop's check is not narrowed to a constant.
      const story = { live: true };
      void (async () => {
        await scene.init(quality);
        while (story.live) {
          await scene.clearTable();
          await sleep(600);
          await scene.dealCard('p1', COUP.player[0]);
          await scene.dealCard('b1', COUP.banker[0]);
          await scene.dealCard('p2', COUP.player[1]);
          await scene.dealCard('b2', COUP.banker[1]);
          await scene.flipCard('p1');
          await scene.flipCard('p2');
          scene.showTotal('player', handTotal(COUP.player));
          await sleep(400);
          await scene.squeeze(
            'banker',
            [
              { slot: 'b1', card: COUP.banker[0] },
              { slot: 'b2', card: COUP.banker[1] },
            ],
            interactive,
            6000,
          );
          scene.showTotal('banker', handTotal(COUP.banker.slice(0, 2)));
          await sleep(500);
          await scene.dealCard('b3', COUP.banker[2]);
          await scene.squeeze('banker', [{ slot: 'b3', card: COUP.banker[2] }], interactive, 4000);
          const outcome = outcomeOf(COUP);
          scene.showResult(outcome.winner, outcome.playerTotal, outcome.bankerTotal);
          await sleep(900);
          await scene.celebrate(1000, 'You win', 'Player pays 1:1', false);
          await sleep(2600);
        }
      })();
      return () => {
        story.live = false;
        scene.destroy();
      };
    }, [quality, interactive]);
    return <div ref={host} className="story-canvas" />;
  },
};
