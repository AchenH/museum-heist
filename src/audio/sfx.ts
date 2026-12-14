/** Tiny procedural WebAudio sound bank — no external audio assets. */

export type SfxName =
  | 'start'
  | 'pickup'
  | 'hook'
  | 'pulse'
  | 'door'
  | 'locked'
  | 'card'
  | 'switch'
  | 'unlock'
  | 'hide'
  | 'unhide'
  | 'drop'
  | 'guardAlert'
  | 'alarm'
  | 'win'
  | 'lose'
  | 'click';

const MUTE_KEY = 'museum-heist-muted';

class Sfx {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private muted = false;
  private failed = false;
  private musicTimer: number | null = null;
  private musicGain: GainNode | null = null;
  private musicNodes: AudioNode[] = [];

  constructor() {
    try {
      this.muted = localStorage.getItem(MUTE_KEY) === '1';
    } catch {
      this.muted = false;
    }
  }

  get isMuted(): boolean {
    return this.muted;
  }

  get isMusicPlaying(): boolean {
    return this.musicTimer != null;
  }

  /** Soft procedural heist ambience: a low A-minor drone plus sparse high notes. */
  startMusic(): void {
    if (this.musicTimer != null) return;
    const ctx = this.ensure();
    if (!ctx || !this.master) return;
    try {
      const g = ctx.createGain();
      g.gain.value = 0;
      g.connect(this.master);
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 520;
      filter.Q.value = 0.5;
      filter.connect(g);
      this.musicGain = g;
      this.musicNodes = [filter, g];
      const specs: [number, OscillatorType, number][] = [
        [55, 'sine', 0.05],
        [82.41, 'triangle', 0.022],
        [110, 'sine', 0.018],
      ];
      for (const [freq, type, gain] of specs) {
        const osc = ctx.createOscillator();
        osc.type = type;
        osc.frequency.value = freq;
        const og = ctx.createGain();
        og.gain.value = gain;
        osc.connect(og).connect(filter);
        osc.start();
        this.musicNodes.push(osc, og);
      }
      g.gain.linearRampToValueAtTime(1, ctx.currentTime + 2.2);
      const schedule = (): void => {
        const c = this.ctx;
        const dest = this.musicGain;
        if (!c || !dest) return;
        const seq: [number, number, OscillatorType, number][] = [
          [220, 0.5, 'sine', 0.0],
          [329.63, 0.55, 'sine', 0.55],
          [293.66, 0.45, 'triangle', 1.05],
          [261.63, 0.75, 'sine', 1.55],
          [329.63, 0.5, 'sine', 2.35],
          [196, 0.85, 'triangle', 2.9],
        ];
        for (const [freq, dur, type, delay] of seq) {
          this.tone(c, freq, dur, type, 0.024, undefined, delay, dest);
        }
      };
      schedule();
      this.musicTimer = window.setInterval(schedule, 4200);
    } catch {
      /* music must never block gameplay */
    }
  }

  stopMusic(): void {
    if (this.musicTimer != null) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
    const g = this.musicGain;
    const ctx = this.ctx;
    if (g && ctx) {
      try {
        g.gain.cancelScheduledValues(ctx.currentTime);
        g.gain.setTargetAtTime(0, ctx.currentTime, 0.08);
      } catch {
        /* noop */
      }
    }
    const nodes = this.musicNodes;
    this.musicGain = null;
    this.musicNodes = [];
    if (nodes.length) {
      window.setTimeout(() => {
        for (const n of nodes) {
          try {
            const s = n as OscillatorNode;
            if (typeof s.stop === 'function') s.stop();
          } catch {
            /* already stopped */
          }
          try {
            n.disconnect();
          } catch {
            /* noop */
          }
        }
      }, 450);
    }
  }

  setMuted(v: boolean): void {
    this.muted = v;
    try {
      localStorage.setItem(MUTE_KEY, v ? '1' : '0');
    } catch {
      /* storage can be unavailable (private mode / file://) */
    }
    if (this.master) this.master.gain.value = v ? 0 : 0.5;
  }

  toggle(): boolean {
    this.setMuted(!this.muted);
    if (!this.muted) this.play('click');
    return this.muted;
  }

  private ensure(): AudioContext | null {
    if (this.failed || typeof window === 'undefined') return null;
    try {
      if (!this.ctx) {
        const AC =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AC) {
          this.failed = true;
          return null;
        }
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        this.master.gain.value = this.muted ? 0 : 0.5;
        this.master.connect(this.ctx.destination);
      }
      if (this.ctx.state === 'suspended') void this.ctx.resume().catch(() => undefined);
      return this.ctx;
    } catch {
      this.failed = true;
      return null;
    }
  }

  private tone(
    ctx: AudioContext,
    freq: number,
    dur: number,
    type: OscillatorType = 'sine',
    gain = 0.08,
    slideTo?: number,
    delay = 0,
    dest?: AudioNode,
  ): void {
    const target = dest ?? this.master;
    if (!target) return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(30, freq), t0);
    if (slideTo != null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t0 + dur);
    }
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(target);
    osc.start(t0);
    osc.stop(t0 + dur + 0.04);
  }

  private noise(
    ctx: AudioContext,
    dur: number,
    gain = 0.06,
    freq = 1200,
    q = 1,
    delay = 0,
  ): void {
    if (!this.master) return;
    const t0 = ctx.currentTime + delay;
    const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f).connect(g).connect(this.master);
    src.start(t0);
    src.stop(t0 + dur + 0.02);
  }

  play(name: SfxName): void {
    if (this.muted) return;
    const ctx = this.ensure();
    if (!ctx) return;
    try {
      switch (name) {
        case 'start':
          this.tone(ctx, 392, 0.16, 'triangle', 0.08);
          this.tone(ctx, 523, 0.16, 'triangle', 0.08, undefined, 0.1);
          this.tone(ctx, 659, 0.3, 'triangle', 0.08, undefined, 0.2);
          break;
        case 'pickup':
          this.tone(ctx, 620, 0.1, 'triangle', 0.08, 930);
          this.tone(ctx, 1040, 0.12, 'sine', 0.05, undefined, 0.08);
          break;
        case 'hook':
          this.noise(ctx, 0.14, 0.06, 2100, 1.4);
          this.tone(ctx, 980, 0.16, 'triangle', 0.06, 380);
          break;
        case 'pulse':
          this.tone(ctx, 150, 0.4, 'sawtooth', 0.12, 42);
          this.tone(ctx, 1280, 0.28, 'square', 0.025, 280, 0.03);
          this.noise(ctx, 0.32, 0.1, 650, 0.7);
          break;
        case 'door':
          this.noise(ctx, 0.16, 0.055, 320, 1);
          this.tone(ctx, 130, 0.12, 'sine', 0.05, 80);
          break;
        case 'locked':
          this.tone(ctx, 140, 0.08, 'square', 0.035);
          this.tone(ctx, 110, 0.12, 'square', 0.035, undefined, 0.1);
          break;
        case 'card':
          this.tone(ctx, 880, 0.08, 'sine', 0.05);
          this.tone(ctx, 1320, 0.12, 'sine', 0.04, undefined, 0.07);
          break;
        case 'switch':
          this.noise(ctx, 0.04, 0.08, 1800, 0.8);
          this.noise(ctx, 0.05, 0.07, 900, 0.8, 0.07);
          this.tone(ctx, 90, 0.18, 'sawtooth', 0.06, 55, 0.01);
          break;
        case 'unlock':
          this.noise(ctx, 0.05, 0.06, 1500, 1);
          this.tone(ctx, 460, 0.15, 'triangle', 0.05, 860, 0.05);
          break;
        case 'hide':
          this.tone(ctx, 320, 0.18, 'sine', 0.05, 170);
          this.noise(ctx, 0.12, 0.03, 500, 0.8);
          break;
        case 'unhide':
          this.tone(ctx, 180, 0.16, 'sine', 0.05, 360);
          break;
        case 'drop':
          this.noise(ctx, 0.12, 0.05, 360, 0.8);
          this.tone(ctx, 160, 0.16, 'sine', 0.07, 80);
          break;
        case 'guardAlert':
          this.tone(ctx, 880, 0.1, 'square', 0.045);
          this.tone(ctx, 660, 0.1, 'square', 0.045, undefined, 0.13);
          this.tone(ctx, 880, 0.12, 'square', 0.045, undefined, 0.26);
          break;
        case 'alarm':
          this.tone(ctx, 880, 0.07, 'square', 0.035);
          this.tone(ctx, 880, 0.07, 'square', 0.035, undefined, 0.14);
          break;
        case 'win':
          [523, 659, 784, 1047].forEach((f, i) =>
            this.tone(ctx, f, 0.22, 'triangle', 0.08, undefined, i * 0.11),
          );
          break;
        case 'lose':
          [392, 330, 262, 196].forEach((f, i) =>
            this.tone(ctx, f, 0.22, 'sawtooth', 0.055, undefined, i * 0.13),
          );
          break;
        case 'click':
          this.tone(ctx, 720, 0.05, 'triangle', 0.035);
          break;
      }
    } catch {
      /* never let audio break gameplay */
    }
  }
}

export const sfx = new Sfx();
