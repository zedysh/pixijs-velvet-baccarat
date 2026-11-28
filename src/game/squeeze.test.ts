import { describe, expect, it } from 'vitest';
import { squeezeChoice } from './squeeze';

describe('squeezeChoice', () => {
  it('gives the player the side their main bet is on', () => {
    expect(squeezeChoice({ player: 500 })).toEqual({ side: 'player', interactive: true });
    expect(squeezeChoice({ banker: 500 })).toEqual({ side: 'banker', interactive: true });
  });

  it('goes with the larger bet when both sides are covered, and with Player when they are level', () => {
    expect(squeezeChoice({ player: 500, banker: 2500 }).side).toBe('banker');
    expect(squeezeChoice({ player: 2500, banker: 500 }).side).toBe('player');
    expect(squeezeChoice({ player: 500, banker: 500 }).side).toBe('player');
  });

  it('leaves the squeeze to the dealer when nothing is on either hand', () => {
    expect(squeezeChoice({})).toEqual({ side: 'player', interactive: false });
    expect(squeezeChoice({ tie: 1000, playerPair: 500, bankerPair: 500 })).toEqual({ side: 'player', interactive: false });
  });
});
