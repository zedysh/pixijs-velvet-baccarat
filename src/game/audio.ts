/**
 * Sound, all of it synthesised with Web Audio: there is no audio file to download.
 *
 * A baccarat table is quiet, so this is a small set of cues: chips, cards on felt, the turn of
 * a card, the peel of a squeeze, the close of betting and the result. Browsers only allow audio
 * after a user gesture, so nothing sounds until unlock() has been called from one.
 */

class Engine {
  ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private dry: GainNode | null = null;
  private wet: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private on = true;

  get enabled() {
    return this.on;
  }
  set enabled(v: boolean) {
    this.on = v;
    if (this.ctx && this.master) this.master.gain.setTargetAtTime(v ? 0.7 : 0, this.ctx.currentTime, 0.05);
  }

  /** Create the graph on the first gesture; later calls only resume it. */
  unlock(): void {
    if (this.ctx) {
      void this.ctx.resume();
      return;
    }
    // Older Safari only has the prefixed constructor.
    const globals = window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext };
    const Ctx = globals.AudioContext ?? globals.webkitAudioContext;
    if (!Ctx) return;
    const ctx = (this.ctx = new Ctx());
    this.master = ctx.createGain();
    this.master.gain.value = this.on ? 0.7 : 0;
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -12;
    limiter.ratio.value = 5;
    this.master.connect(limiter).connect(ctx.destination);
    this.dry = ctx.createGain();
    this.dry.connect(this.master);

    const length = Math.floor(ctx.sampleRate * 1.2);
    this.noise = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;

    // Reverb from a generated impulse: decaying stereo noise is a serviceable small room.
    const irLength = Math.floor(ctx.sampleRate * 1.3);
    const ir = ctx.createBuffer(2, irLength, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      for (let i = 0; i < irLength; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / irLength) ** 3;
    }
    const verb = ctx.createConvolver();
    verb.buffer = ir;
    this.wet = ctx.createGain();
    this.wet.gain.value = 0.35;
    this.wet.connect(verb).connect(this.master);
  }

  /** The time to schedule a sound at, or null when sound is off or not unlocked yet. */
  at(delay = 0): number | null {
    return this.on && this.ctx && this.ctx.state === 'running' ? this.ctx.currentTime + delay : null;
  }

  private out(node: AudioNode, send: number) {
    if (!this.dry) return;
    node.connect(this.dry);
    if (send > 0 && this.wet && this.ctx) {
      const g = this.ctx.createGain();
      g.gain.value = send;
      node.connect(g).connect(this.wet);
    }
  }

  /** One enveloped oscillator note at an absolute context time. */
  tone(t: number, freq: number, dur: number, type: OscillatorType, vol: number, opts: { glide?: number; send?: number } = {}) {
    const ctx = this.ctx;
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (opts.glide) osc.frequency.exponentialRampToValueAtTime(opts.glide, t + dur);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(vol, t + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(gain);
    this.out(gain, opts.send ?? 0);
    osc.start(t);
    osc.stop(t + dur + 0.03);
  }

  /** A burst of filtered noise at an absolute context time. */
  hit(
    t: number,
    dur: number,
    vol: number,
    filter: BiquadFilterType,
    freq: number,
    opts: { sweepTo?: number; send?: number; q?: number } = {},
  ) {
    const ctx = this.ctx;
    if (!ctx || !this.noise) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = filter;
    f.frequency.setValueAtTime(freq, t);
    if (opts.sweepTo) f.frequency.exponentialRampToValueAtTime(opts.sweepTo, t + dur);
    f.Q.value = opts.q ?? 0.8;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(gain);
    this.out(gain, opts.send ?? 0);
    src.start(t, Math.random() * 0.5, dur + 0.02);
  }
}

const engine = new Engine();

/** The cues the game can ask for. */
export type Cue =
  | 'chip'
  | 'undo'
  | 'deny'
  | 'open'
  | 'closed'
  | 'tick'
  | 'deal'
  | 'flip'
  | 'peel'
  | 'reveal'
  | 'result'
  | 'win'
  | 'bigwin'
  | 'lose'
  | 'push';

const CUES: Record<Cue, (t: number) => void> = {
  // a clay chip landing on another: a short knock with a little ring
  chip: (t) => {
    engine.hit(t, 0.05, 0.3, 'bandpass', 2600, { q: 3 });
    engine.tone(t, 1900, 0.06, 'triangle', 0.08);
  },
  undo: (t) => engine.tone(t, 620, 0.08, 'triangle', 0.1, { glide: 420 }),
  deny: (t) => engine.tone(t, 150, 0.2, 'sawtooth', 0.1, { glide: 95 }),
  open: (t) => {
    engine.tone(t, 660, 0.18, 'sine', 0.12, { send: 0.3 });
    engine.tone(t + 0.12, 880, 0.3, 'sine', 0.12, { send: 0.4 });
  },
  closed: (t) => {
    engine.tone(t, 520, 0.22, 'sine', 0.14, { send: 0.3 });
    engine.tone(t + 0.16, 390, 0.4, 'sine', 0.14, { send: 0.4 });
  },
  tick: (t) => engine.tone(t, 1250, 0.04, 'square', 0.035),
  // a card sliding out of the shoe and across the felt
  deal: (t) => engine.hit(t, 0.2, 0.22, 'bandpass', 1400, { sweepTo: 3800, q: 0.7 }),
  flip: (t) => {
    engine.hit(t, 0.07, 0.25, 'highpass', 2400);
    engine.hit(t + 0.06, 0.05, 0.2, 'bandpass', 900, { q: 2 });
  },
  // the dry creak of a card being bent
  peel: (t) => engine.hit(t, 0.05, 0.07, 'bandpass', 3200 + Math.random() * 1200, { q: 5 }),
  reveal: (t) => {
    engine.hit(t, 0.09, 0.3, 'highpass', 1800);
    engine.tone(t + 0.03, 740, 0.25, 'sine', 0.1, { send: 0.5 });
  },
  result: (t) => {
    engine.tone(t, 523.25, 0.35, 'sine', 0.12, { send: 0.5 });
    engine.tone(t + 0.02, 783.99, 0.45, 'sine', 0.09, { send: 0.5 });
  },
  win: (t) => [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => engine.tone(t + i * 0.09, f, 0.35, 'triangle', 0.13, { send: 0.5 })),
  bigwin: (t) => {
    [523.25, 659.25, 783.99, 1046.5, 1318.5, 1568].forEach((f, i) => engine.tone(t + i * 0.08, f, 0.5, 'triangle', 0.14, { send: 0.6 }));
    engine.hit(t + 0.45, 0.8, 0.12, 'highpass', 5000, { send: 0.6 });
  },
  lose: (t) => engine.tone(t, 220, 0.4, 'sine', 0.09, { glide: 165, send: 0.3 }),
  push: (t) => engine.tone(t, 440, 0.3, 'sine', 0.09, { send: 0.3 }),
};

/** The game's one sound engine. Safe to call before the first tap: sounds are skipped until audio is unlocked. */
export const sfx = {
  get enabled() {
    return engine.enabled;
  },
  set enabled(v: boolean) {
    engine.enabled = v;
  },
  /** Call from a user gesture. */
  unlock: () => engine.unlock(),
  /** Play a cue now, or `delay` seconds from now. */
  play(cue: Cue, delay = 0) {
    const t = engine.at(delay);
    if (t !== null) CUES[cue](t);
  },
};
