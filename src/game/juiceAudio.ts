/**
 * Synthesised "juice" audio — no asset files. Leans on West African percussion:
 * talking-drum pitch glides (dùndún), agogo bells, and short metallic hits.
 * Independent of ../game/audio so it can be dropped in without touching it.
 */
export type HitTone = 'tick' | 'thump' | 'crack' | 'zap' | 'ring';

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let muted = false;

export function setMuted(m: boolean) {
  muted = m;
}

function ac(): AudioContext | null {
  if (muted || typeof window === 'undefined') return null;
  try {
    if (!ctx) {
      const Ctor = (window as any).AudioContext || (window as any).webkitAudioContext;
      if (!Ctor) return null;
      ctx = new Ctor() as AudioContext;
      master = ctx.createGain();
      master.gain.value = 0.7;
      master.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

interface OscOpts {
  type?: OscillatorType;
  f: number;
  to?: number;
  t?: number;
  dur: number;
  peak?: number;
  attack?: number;
}

function osc(c: AudioContext, o: OscOpts) {
  const t = c.currentTime + (o.t ?? 0);
  const os = c.createOscillator();
  const g = c.createGain();
  os.type = o.type ?? 'sine';
  os.frequency.setValueAtTime(o.f, t);
  if (o.to) os.frequency.exponentialRampToValueAtTime(o.to, t + o.dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(o.peak ?? 0.2, t + (o.attack ?? 0.004));
  g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
  os.connect(g);
  g.connect(master!);
  os.start(t);
  os.stop(t + o.dur + 0.05);
}

function noise(c: AudioContext, o: { t?: number; dur: number; peak?: number; freq: number; q?: number; type?: BiquadFilterType }) {
  const t = c.currentTime + (o.t ?? 0);
  const len = Math.max(1, Math.floor(c.sampleRate * o.dur));
  const buf = c.createBuffer(1, len, c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = c.createBufferSource();
  src.buffer = buf;
  const f = c.createBiquadFilter();
  f.type = o.type ?? 'bandpass';
  f.frequency.value = o.freq;
  f.Q.value = o.q ?? 1;
  const g = c.createGain();
  g.gain.setValueAtTime(o.peak ?? 0.25, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
  src.connect(f);
  f.connect(g);
  g.connect(master!);
  src.start(t);
}

/** Talking-drum stroke: pitch squeezes upward like a dùndún. */
function drum(c: AudioContext, pitch: number, t: number, peak = 0.35) {
  osc(c, { type: 'sine', f: pitch * 0.8, to: pitch * 1.25, t, dur: 0.22, peak });
  osc(c, { type: 'triangle', f: pitch * 1.6, to: pitch * 2.2, t, dur: 0.12, peak: peak * 0.3 });
}

/** Agogo bell: two inharmonic metallic partials. */
function agogo(c: AudioContext, t: number, base = 740, peak = 0.13) {
  osc(c, { type: 'triangle', f: base, t, dur: 0.38, peak });
  osc(c, { type: 'triangle', f: base * 1.51, t, dur: 0.3, peak: peak * 0.75 });
}

export function playHit(tone: HitTone = 'tick', crit = false) {
  const c = ac();
  if (!c) return;
  const j = 1 + (Math.random() - 0.5) * 0.12;
  switch (tone) {
    case 'thump':
      noise(c, { dur: 0.12, freq: 220 * j, peak: 0.4, type: 'lowpass' });
      osc(c, { f: 130 * j, to: 55, dur: 0.16, peak: 0.45 });
      break;
    case 'crack':
      noise(c, { dur: 0.09, freq: 2400 * j, q: 0.7, peak: 0.35, type: 'highpass' });
      osc(c, { type: 'square', f: 900 * j, to: 180, dur: 0.1, peak: 0.12 });
      break;
    case 'zap':
      osc(c, { type: 'sawtooth', f: 1400 * j, to: 260, dur: 0.14, peak: 0.12 });
      noise(c, { dur: 0.06, freq: 3500, peak: 0.12, type: 'highpass' });
      break;
    case 'ring':
      agogo(c, 0, 880 * j, 0.1);
      break;
    default:
      osc(c, { type: 'square', f: 1100 * j, to: 700, dur: 0.045, peak: 0.07 });
  }
  if (crit) agogo(c, 0.02, 1320, 0.14);
}

export function playKill(streak = 1) {
  const c = ac();
  if (!c) return;
  const base = 520 + Math.min(streak, 8) * 55;
  agogo(c, 0, base, 0.16);
  agogo(c, 0.09, base * 1.25, 0.14);
  if (streak >= 3) drum(c, 180, 0.04, 0.3);
  if (streak >= 5) drum(c, 240, 0.18, 0.32);
}

export function playXpTick(step = 0) {
  const c = ac();
  if (!c) return;
  osc(c, { type: 'triangle', f: 600 + step * 40, dur: 0.05, peak: 0.07 });
}

export function playClaim() {
  const c = ac();
  if (!c) return;
  agogo(c, 0, 880, 0.14);
  agogo(c, 0.1, 1175, 0.12);
}

export function playUnlock() {
  const c = ac();
  if (!c) return;
  drum(c, 200, 0, 0.3);
  agogo(c, 0.12, 990, 0.14);
}

export function playLevelUp() {
  const c = ac();
  if (!c) return;
  drum(c, 220, 0, 0.3);
  agogo(c, 0.1, 784, 0.14);
  agogo(c, 0.22, 988, 0.14);
}

/** A short drum phrase, then bells over a held chord. */
export function playRankUp() {
  const c = ac();
  if (!c) return;
  [[220, 0], [220, 0.16], [330, 0.32], [440, 0.5], [330, 0.62], [440, 0.74]].forEach(([p, t]) => drum(c, p, t, 0.4));
  [[740, 0.95], [990, 1.12], [1245, 1.3]].forEach(([f, t]) => agogo(c, t, f, 0.16));
  [220, 277, 330].forEach((f) => osc(c, { type: 'triangle', f, t: 0.95, dur: 1.8, peak: 0.07, attack: 0.08 }));
}
