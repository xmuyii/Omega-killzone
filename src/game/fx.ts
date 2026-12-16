import type { Bullet, HeroId, PlayerState } from '../types/game';
import { resolveArchetype, type Archetype } from './visuals';
import { TRAIL_BY_ID } from './progression';

/**
 * Combat feel for canvasRenderer: hit-stop, trauma-based screen shake, bullet
 * tracers, shell casings, hit markers, crit pops, per-weapon recoil, ability VFX
 * and cosmetic movement trails. All timing uses the renderer's performance.now().
 */

const TAU = Math.PI * 2;
const hash = (x: number, y: number) => {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
};

export type FxEvent = { type: 'shield_break'; playerId: string; isLocal: boolean };
export type PopKind = 'crit' | 'headshot' | 'kill';
export type MarkerKind = 'hit' | 'crit' | 'kill';

interface Casing { x: number; y: number; vx: number; vy: number; rot: number; vr: number; born: number; life: number; len: number; wid: number; color: string; cap: string }
type MoteKind = 'ember' | 'cowrie' | 'bolt' | 'sun' | 'spark' | 'smoke' | 'shard';
interface Mote { x: number; y: number; vx: number; vy: number; born: number; life: number; size: number; color: string; kind: MoteKind; rot: number }
interface Ring { x: number; y: number; r0: number; r1: number; born: number; life: number; color: string; width: number; dash: boolean; fill: boolean }
interface Pop { x: number; y: number; text: string; sub?: string; color: string; born: number; life: number; kind: PopKind }
interface Marker { x: number; y: number; born: number; kind: MarkerKind }
interface Scorch { x: number; y: number; r: number }
interface Lob { x0: number; y0: number; x1: number; y1: number; born: number; life: number }

const RECOIL: Record<Archetype, { kick: number; shake: number; cam: number }> = {
  ode: { kick: 7.5, shake: 0.12, cam: 9 },
  alagbede: { kick: 8.5, shake: 0.16, cam: 12 },
  eso: { kick: 2.4, shake: 0.035, cam: 2.2 },
  omooya: { kick: 4.8, shake: 0.08, cam: 5 },
};

const CASING_LOOK: Record<Archetype, { len: number; wid: number; color: string; cap: string }> = {
  ode: { len: 9, wid: 3, color: '#d4a64a', cap: '#8a6a24' },
  alagbede: { len: 8, wid: 4.2, color: '#b91c1c', cap: '#d4a64a' },
  eso: { len: 5, wid: 2.2, color: '#d4a64a', cap: '#8a6a24' },
  omooya: { len: 7, wid: 2.7, color: '#c9a042', cap: '#8a6a24' },
};

export class CombatFx {
  /** Set this to hear about things the renderer detects (e.g. shield expiry) */
  public onEvent: ((e: FxEvent) => void) | null = null;

  private casings: Casing[] = [];
  private motes: Mote[] = [];
  private rings: Ring[] = [];
  private pops: Pop[] = [];
  private markers: Marker[] = [];
  private scorches: Scorch[] = [];
  private lobs: Lob[] = [];
  private recoil = new Map<string, number>();
  private trailDist = new Map<string, { x: number; y: number; acc: number }>();
  private prev = new Map<string, { readyAt: number; ability: string | null; x: number; y: number }>();
  private scanners = new Map<string, { until: number; x: number; y: number }>();

  private trauma = 0;
  private kick = { x: 0, y: 0 };
  private hitStopUntil = 0;
  private camX = 0;
  private camY = 0;

  // ---- time, shake, camera ------------------------------------------------

  setCamera(cx: number, cy: number) { this.camX = cx; this.camY = cy; }

  /** Multiply the render dt by this. ~0 during hit-stop, 1 otherwise. */
  getTimeScale(now: number): number { return now < this.hitStopUntil ? 0.05 : 1; }
  hitStop(ms: number, now: number) { this.hitStopUntil = Math.max(this.hitStopUntil, now + ms); }

  addTrauma(a: number) { this.trauma = Math.min(1, this.trauma + a); }
  kickCamera(angle: number, px: number) {
    this.kick.x -= Math.cos(angle) * px;
    this.kick.y -= Math.sin(angle) * px;
  }

  /** Smooth shake (trauma squared) plus directional kick. Add to the camera when translating. */
  getCameraOffset(now: number): { x: number; y: number } {
    const s = this.trauma * this.trauma;
    const nx = Math.sin(now * 0.045) * 0.6 + Math.sin(now * 0.083 + 1.7) * 0.4;
    const ny = Math.sin(now * 0.051 + 4.1) * 0.6 + Math.sin(now * 0.097 + 0.6) * 0.4;
    return { x: nx * s * 22 + this.kick.x, y: ny * s * 22 + this.kick.y };
  }

  // ---- shots, recoil, casings --------------------------------------------

  notifyShot(shooterId: string, heroId: HeroId | string, x: number, y: number, angle: number, isLocal: boolean, now: number) {
    const arch = resolveArchetype(heroId);
    const r = RECOIL[arch];
    this.recoil.set(shooterId, Math.min(r.kick * 1.6, (this.recoil.get(shooterId) || 0) + r.kick * 0.75));

    const look = CASING_LOOK[arch];
    const side = angle + Math.PI / 2;
    const spd = 70 + Math.random() * 90;
    this.casings.push({
      x: x + Math.cos(angle) * 10 + Math.cos(side) * 7,
      y: y + Math.sin(angle) * 10 + Math.sin(side) * 7,
      vx: Math.cos(side + (Math.random() - 0.5) * 0.9) * spd,
      vy: Math.sin(side + (Math.random() - 0.5) * 0.9) * spd,
      rot: Math.random() * TAU,
      vr: (Math.random() - 0.5) * 22,
      born: now,
      life: 1900,
      len: look.len,
      wid: look.wid,
      color: look.color,
      cap: look.cap,
    });
    if (this.casings.length > 90) this.casings.shift();

    if (isLocal) {
      this.addTrauma(r.shake);
      this.kickCamera(angle, r.cam * 0.35);
    }
  }

  /** Current weapon kick for a player, in pixels. Feed negated value to drawOperative as recoil. */
  getRecoil(id: string): number { return this.recoil.get(id) || 0; }

  // ---- hit feedback --------------------------------------------------------

  addHitMarker(x: number, y: number, kind: MarkerKind, now: number) {
    this.markers.push({ x, y, born: now, kind });
    if (this.markers.length > 24) this.markers.shift();
  }

  addCritPop(x: number, y: number, text: string, kind: PopKind, now: number, sub?: string) {
    const color = kind === 'kill' ? '#f87171' : kind === 'headshot' ? '#fde047' : '#fb923c';
    this.pops.push({ x: x + (Math.random() - 0.5) * 14, y: y - 26, text, sub, color, born: now, life: kind === 'headshot' ? 950 : 800, kind });
    if (this.pops.length > 16) this.pops.shift();
    if (kind !== 'kill') {
      this.rings.push({ x, y, r0: 6, r1: kind === 'headshot' ? 46 : 32, born: now, life: 260, color, width: 2.5, dash: false, fill: false });
    }
  }

  addExplosion(x: number, y: number, radius: number, now: number) {
    this.rings.push({ x, y, r0: 10, r1: radius * 0.95, born: now, life: 420, color: '#fb923c', width: 5, dash: false, fill: false });
    this.rings.push({ x, y, r0: 0, r1: radius * 0.7, born: now, life: 300, color: '#fde68a', width: 0, dash: false, fill: true });
    for (let i = 0; i < 22; i++) {
      const a = Math.random() * TAU;
      const sp = 140 + Math.random() * 380;
      this.motes.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, born: now, life: 380 + Math.random() * 380, size: 2 + Math.random() * 2.5, color: Math.random() < 0.5 ? '#fbbf24' : '#f97316', kind: 'spark', rot: a });
    }
    for (let i = 0; i < 9; i++) {
      const a = Math.random() * TAU;
      this.motes.push({ x, y, vx: Math.cos(a) * 50, vy: Math.sin(a) * 50, born: now, life: 900 + Math.random() * 500, size: 12 + Math.random() * 14, color: '#2a2522', kind: 'smoke', rot: 0 });
    }
    this.scorches.push({ x, y, r: radius * 0.55 });
    if (this.scorches.length > 24) this.scorches.shift();

    const d = Math.hypot(x - this.camX, y - this.camY);
    const fall = Math.max(0, 1 - d / (radius * 6 + 300));
    if (fall > 0) {
      this.addTrauma(0.65 * fall);
      this.hitStop(40 * fall, now);
    }
  }

  // ---- bullet tracers ------------------------------------------------------

  drawBulletTrail(ctx: CanvasRenderingContext2D, b: Bullet) {
    const sp = Math.hypot(b.vx, b.vy) || 1;
    const dx = b.vx / sp;
    const dy = b.vy / sp;
    const len = Math.min(92, 16 + sp * 0.045) * (b.isExplosive ? 1.2 : 1);
    const col = b.effectColor || b.color || '#f59e0b';
    const w = b.isExplosive ? 4.5 : 2.5;
    ctx.save();
    ctx.lineCap = 'round';
    const steps = 4;
    for (let i = 0; i < steps; i++) {
      const a0 = i / steps;
      const a1 = (i + 1) / steps;
      const x0 = b.x - dx * len * (1 - a0);
      const y0 = b.y - dy * len * (1 - a0);
      const x1 = b.x - dx * len * (1 - a1);
      const y1 = b.y - dy * len * (1 - a1);
      ctx.strokeStyle = col;
      ctx.globalAlpha = 0.1 + a1 * 0.22;
      ctx.lineWidth = w * 3.2 * (0.35 + a1 * 0.65);
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
      ctx.globalAlpha = 0.25 + a1 * 0.75;
      ctx.lineWidth = w * (0.3 + a1 * 0.7);
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.isExplosive ? 3.6 : 2.1, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  // ---- trails (cosmetic) ---------------------------------------------------

  /** Call each frame for players you can see. Spawns a mote every ~16px of travel. */
  emitTrail(id: string, x: number, y: number, trailId: string | undefined, now: number) {
    const st = this.trailDist.get(id);
    if (!st) { this.trailDist.set(id, { x, y, acc: 0 }); return; }
    const moved = Math.hypot(x - st.x, y - st.y);
    st.x = x; st.y = y;
    if (!trailId || trailId === 'none' || trailId === 'no_trail' || !TRAIL_BY_ID[trailId] || moved > 80) return;
    st.acc += moved;
    const def = TRAIL_BY_ID[trailId];
    const kind = def.kind;
    while (st.acc >= 16) {
      st.acc -= 16;
      const j = () => (Math.random() - 0.5) * 12;
      const base = { x: x + j(), y: y + j(), born: now, rot: Math.random() * TAU };
      if (kind === 'ember' || trailId === 'ina' || trailId === 'ember_ogun' || trailId === 'oyeku_voidfire') {
        this.motes.push({ ...base, vx: (Math.random() - 0.5) * 24, vy: -10 - Math.random() * 26, life: 700 + Math.random() * 500, size: 2 + Math.random() * 2.4, color: Math.random() < 0.5 ? def.color : def.color2, kind: 'ember' });
      } else if (kind === 'cowrie' || trailId === 'eyo' || trailId === 'cowrie_sparks') {
        this.motes.push({ ...base, vx: 0, vy: 0, life: 1500, size: 3.2, color: Math.random() < 0.6 ? def.color : def.color2, kind: 'cowrie' });
      } else if (kind === 'bolt' || trailId === 'ara' || trailId === 'edun_ara') {
        this.motes.push({ ...base, vx: 0, vy: 0, life: 320, size: 9 + Math.random() * 7, color: Math.random() < 0.5 ? def.color : def.color2, kind: 'bolt' });
      } else {
        this.motes.push({ ...base, vx: (Math.random() - 0.5) * 14, vy: -14 - Math.random() * 14, life: 950, size: 2.6 + Math.random() * 2, color: Math.random() < 0.5 ? def.color : def.color2, kind: 'sun' });
      }
    }
    if (this.motes.length > 420) this.motes.splice(0, this.motes.length - 420);
  }

  // ---- ability VFX ---------------------------------------------------------

  /**
   * Call once per frame with the world's players. Detects ability use (the cooldown
   * timestamp jumps) and shield expiry (the shield ability disappears) and fires VFX.
   */
  observePlayers(players: Record<string, PlayerState>, localId: string, now: number) {
    for (const id in players) {
      const p = players[id];
      const prev = this.prev.get(id);
      const cur = { readyAt: p.abilityReadyAt, ability: p.abilityActive?.type || null, x: p.x, y: p.y };
      if (prev && p.isAlive) {
        const arch = resolveArchetype(p.heroId);
        if (p.abilityReadyAt > prev.readyAt + 3000) this.abilityStarted(arch, p, id === localId, now);
        if (prev.ability === 'shield' && !cur.ability) {
          this.shieldBreak(p, now);
          this.onEvent?.({ type: 'shield_break', playerId: id, isLocal: id === localId });
        }
      }
      if (p.abilityActive?.type === 'scan') this.scanners.set(id, { until: p.abilityActive.endsAt, x: p.x, y: p.y });
      this.prev.set(id, cur);
    }
    for (const id of this.prev.keys()) if (!players[id]) { this.prev.delete(id); this.recoil.delete(id); this.trailDist.delete(id); }
    for (const [id, sc] of this.scanners) {
      const p = players[id];
      if (!p || !p.isAlive || Date.now() > sc.until) this.scanners.delete(id);
      else { sc.x = p.x; sc.y = p.y; }
    }
  }

  private abilityStarted(arch: Archetype, p: PlayerState, isLocal: boolean, now: number) {
    const a = isLocal ? 1 : 0.55;
    if (arch === 'ode') {
      // thermal recon pulse
      for (let i = 0; i < 3; i++) {
        this.rings.push({ x: p.x, y: p.y, r0: 20, r1: 620 + i * 90, born: now + i * 150, life: 900, color: '#34d399', width: 3 * a, dash: true, fill: false });
      }
      this.addTrauma(isLocal ? 0.1 : 0);
    } else if (arch === 'alagbede') {
      // lobbed frag: matches the engine's 220px throw
      this.lobs.push({ x0: p.x, y0: p.y, x1: p.x + Math.cos(p.angle) * 220, y1: p.y + Math.sin(p.angle) * 220, born: now, life: 950 });
    } else if (arch === 'eso') {
      // adrenaline surge
      this.rings.push({ x: p.x, y: p.y, r0: 14, r1: 96, born: now, life: 480, color: '#38bdf8', width: 4 * a, dash: false, fill: false });
      for (let i = 0; i < 16; i++) {
        const ang = (i / 16) * TAU;
        this.motes.push({ x: p.x + Math.cos(ang) * 18, y: p.y + Math.sin(ang) * 18, vx: Math.cos(ang) * 260, vy: Math.sin(ang) * 260, born: now, life: 380, size: 2.4, color: i % 2 ? '#e0f2fe' : '#38bdf8', kind: 'spark', rot: ang });
      }
    } else {
      // storm shield rises
      this.rings.push({ x: p.x, y: p.y, r0: 18, r1: 84, born: now, life: 420, color: '#c084fc', width: 4 * a, dash: false, fill: false });
      for (let i = 0; i < 12; i++) {
        const ang = p.angle + (Math.random() - 0.5) * 1.8;
        this.motes.push({ x: p.x + Math.cos(ang) * 40, y: p.y + Math.sin(ang) * 40, vx: Math.cos(ang) * 150, vy: Math.sin(ang) * 150, born: now, life: 340, size: 2.2, color: i % 2 ? '#f5d0fe' : '#fbbf24', kind: 'spark', rot: ang });
      }
    }
  }

  private shieldBreak(p: PlayerState, now: number) {
    for (let i = 0; i < 18; i++) {
      const ang = p.angle + (Math.random() - 0.5) * 2.4;
      const sp = 90 + Math.random() * 220;
      this.motes.push({ x: p.x + Math.cos(ang) * 40, y: p.y + Math.sin(ang) * 40, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, born: now, life: 520 + Math.random() * 300, size: 3 + Math.random() * 3.5, color: i % 3 ? '#e9d5ff' : '#fbbf24', kind: 'shard', rot: Math.random() * TAU });
    }
    this.rings.push({ x: p.x, y: p.y, r0: 40, r1: 110, born: now, life: 300, color: '#e9d5ff', width: 2, dash: true, fill: false });
  }

  /** Animated storm shield arc in front of a player. Call inside the player's translated context. */
  drawShield(ctx: CanvasRenderingContext2D, angle: number, rad: number, now: number, isLocal: boolean) {
    const flick = 0.75 + Math.sin(now * 0.03) * 0.15 + Math.sin(now * 0.071) * 0.1;
    const R = rad + 20;
    const half = Math.PI * 0.38;
    ctx.save();
    ctx.rotate(angle);
    ctx.lineCap = 'round';
    ctx.strokeStyle = `rgba(168,85,247,${0.28 * flick})`;
    ctx.lineWidth = 16;
    ctx.beginPath(); ctx.arc(0, 0, R, -half, half); ctx.stroke();
    ctx.strokeStyle = `rgba(192,132,252,${0.85 * flick})`;
    ctx.lineWidth = 5;
    ctx.beginPath(); ctx.arc(0, 0, R, -half, half); ctx.stroke();
    ctx.strokeStyle = `rgba(255,255,255,${0.9 * flick})`;
    ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.arc(0, 0, R + 1, -half, half); ctx.stroke();
    // flickering forks along the arc
    const seed = Math.floor(now / 70);
    ctx.strokeStyle = `rgba(251,191,36,${isLocal ? 0.9 : 0.7})`;
    ctx.lineWidth = 1.4;
    for (let i = 0; i < 4; i++) {
      const a = -half + hash(seed, i) * half * 2;
      const r0 = R + 2;
      const r1 = R + 8 + hash(i, seed) * 9;
      const jag = (hash(seed + i, 3) - 0.5) * 0.14;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
      ctx.lineTo(Math.cos(a + jag) * (r0 + (r1 - r0) * 0.5), Math.sin(a + jag) * (r0 + (r1 - r0) * 0.5));
      ctx.lineTo(Math.cos(a - jag) * r1, Math.sin(a - jag) * r1);
      ctx.stroke();
    }
    ctx.restore();
  }

  // ---- update --------------------------------------------------------------

  update(dt: number, now: number) {
    this.trauma = Math.max(0, this.trauma - 1.7 * dt);
    const kd = Math.exp(-12 * dt);
    this.kick.x *= kd; this.kick.y *= kd;
    const rd = Math.exp(-18 * dt);
    for (const [id, v] of this.recoil) {
      const nv = v * rd;
      if (nv < 0.05) this.recoil.delete(id); else this.recoil.set(id, nv);
    }
    for (const c of this.casings) {
      c.x += c.vx * dt; c.y += c.vy * dt; c.rot += c.vr * dt;
      const f = Math.exp(-6 * dt); c.vx *= f; c.vy *= f; c.vr *= Math.exp(-4 * dt);
    }
    this.casings = this.casings.filter((c) => now - c.born < c.life);

    for (const m of this.motes) {
      m.x += m.vx * dt; m.y += m.vy * dt;
      if (m.kind === 'spark' || m.kind === 'shard') { const f = Math.exp(-3 * dt); m.vx *= f; m.vy *= f; m.rot += dt * 8; }
      if (m.kind === 'smoke') { m.size += dt * 22; const f = Math.exp(-2 * dt); m.vx *= f; m.vy *= f; }
    }
    this.motes = this.motes.filter((m) => now - m.born < m.life);
    this.rings = this.rings.filter((r) => now - r.born < r.life);
    this.pops = this.pops.filter((p) => now - p.born < p.life);
    this.markers = this.markers.filter((m) => now - m.born < 260);
    this.lobs = this.lobs.filter((l) => now - l.born < l.life);
  }

  // ---- drawing -------------------------------------------------------------

  /** Under the players: scorch marks, casings, trails. */
  drawGround(ctx: CanvasRenderingContext2D, now: number) {
    for (const s of this.scorches) {
      const g = ctx.createRadialGradient(s.x, s.y, 2, s.x, s.y, s.r);
      g.addColorStop(0, 'rgba(10,6,4,0.55)');
      g.addColorStop(1, 'rgba(10,6,4,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, TAU); ctx.fill();
    }
    for (const c of this.casings) {
      const age = (now - c.born) / c.life;
      ctx.save();
      ctx.globalAlpha = age > 0.7 ? 1 - (age - 0.7) / 0.3 : 1;
      ctx.translate(c.x, c.y); ctx.rotate(c.rot);
      ctx.fillStyle = c.color; ctx.fillRect(-c.len / 2, -c.wid / 2, c.len, c.wid);
      ctx.fillStyle = c.cap; ctx.fillRect(c.len / 2 - 2, -c.wid / 2, 2, c.wid);
      ctx.restore();
    }
    for (const m of this.motes) {
      if (m.kind === 'spark' || m.kind === 'smoke' || m.kind === 'shard') continue; // drawn over players
      this.drawMote(ctx, m, now);
    }
  }

  /** Over the players: rings, explosions, sparks, pops, hit markers, lobbed grenades, scan sweeps. */
  drawOver(ctx: CanvasRenderingContext2D, now: number) {
    for (const [, sc] of this.scanners) {
      const ang = (now * 0.004) % TAU;
      for (let i = 0; i < 8; i++) {
        ctx.strokeStyle = `rgba(52,211,153,${0.35 - i * 0.04})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(sc.x, sc.y);
        ctx.lineTo(sc.x + Math.cos(ang - i * 0.07) * 520, sc.y + Math.sin(ang - i * 0.07) * 520);
        ctx.stroke();
      }
    }
    for (const l of this.lobs) {
      const t = Math.min(1, (now - l.born) / l.life);
      const x = l.x0 + (l.x1 - l.x0) * t;
      const y = l.y0 + (l.y1 - l.y0) * t - Math.sin(t * Math.PI) * 34;
      const pulse = 0.5 + Math.sin(now * 0.03) * 0.3;
      ctx.strokeStyle = `rgba(239,68,68,${0.35 + pulse * 0.35})`;
      ctx.lineWidth = 2; ctx.setLineDash([5, 5]);
      ctx.beginPath(); ctx.arc(l.x1, l.y1, 150 * (0.4 + 0.6 * t), 0, TAU); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#18181b'; ctx.strokeStyle = '#f97316'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(x, y, 6, 0, TAU); ctx.fill(); ctx.stroke();
    }
    for (const r of this.rings) {
      const t = (now - r.born) / r.life;
      if (t < 0) continue;
      const e = 1 - Math.pow(1 - t, 3);
      const radius = r.r0 + (r.r1 - r.r0) * e;
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - t);
      if (r.fill) {
        const g = ctx.createRadialGradient(r.x, r.y, 0, r.x, r.y, Math.max(1, radius));
        g.addColorStop(0, '#fffbeb'); g.addColorStop(0.45, r.color); g.addColorStop(1, 'rgba(249,115,22,0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(r.x, r.y, Math.max(1, radius), 0, TAU); ctx.fill();
      } else {
        ctx.strokeStyle = r.color; ctx.lineWidth = r.width * (1 - t * 0.5);
        if (r.dash) ctx.setLineDash([14, 10]);
        ctx.beginPath(); ctx.arc(r.x, r.y, radius, 0, TAU); ctx.stroke();
      }
      ctx.restore();
    }
    for (const m of this.motes) {
      if (m.kind === 'spark' || m.kind === 'smoke' || m.kind === 'shard') this.drawMote(ctx, m, now);
    }
    for (const m of this.markers) {
      const t = (now - m.born) / 260;
      const col = m.kind === 'kill' ? '#f87171' : m.kind === 'crit' ? '#fde047' : '#ffffff';
      const s = (m.kind === 'hit' ? 6 : 9) * (0.7 + t * 0.6);
      const gap = 3 + t * 5;
      ctx.save();
      ctx.globalAlpha = 1 - t; ctx.strokeStyle = col; ctx.lineWidth = m.kind === 'hit' ? 2 : 3; ctx.lineCap = 'round';
      ctx.beginPath();
      for (const [sx, sy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
        ctx.moveTo(m.x + sx * gap, m.y + sy * gap);
        ctx.lineTo(m.x + sx * (gap + s), m.y + sy * (gap + s));
      }
      ctx.stroke();
      ctx.restore();
    }
    for (const p of this.pops) {
      const t = (now - p.born) / p.life;
      const pop = t < 0.22 ? 0.4 + (1.35 - 0.4) * (t / 0.22) : 1.35 - 0.35 * Math.min(1, (t - 0.22) / 0.2);
      const alpha = t > 0.65 ? 1 - (t - 0.65) / 0.35 : 1;
      const y = p.y - t * 38;
      ctx.save();
      ctx.translate(p.x, y); ctx.scale(pop, pop); ctx.globalAlpha = alpha;
      if (p.kind === 'headshot' && t < 0.3) {
        ctx.strokeStyle = 'rgba(253,224,71,0.8)'; ctx.lineWidth = 2;
        for (let i = 0; i < 10; i++) {
          const a = (i / 10) * TAU;
          ctx.beginPath();
          ctx.moveTo(Math.cos(a) * (14 + t * 60), Math.sin(a) * (14 + t * 60));
          ctx.lineTo(Math.cos(a) * (24 + t * 90), Math.sin(a) * (24 + t * 90));
          ctx.stroke();
        }
      }
      ctx.font = `900 ${p.kind === 'headshot' ? 20 : 17}px ui-monospace, monospace`;
      ctx.textAlign = 'center'; ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(0,0,0,0.9)'; ctx.lineWidth = 4;
      ctx.strokeText(p.text, 0, 0);
      ctx.fillStyle = p.color; ctx.fillText(p.text, 0, 0);
      if (p.sub) {
        ctx.font = 'bold 9px ui-monospace, monospace';
        ctx.strokeText(p.sub, 0, 13); ctx.fillStyle = '#ffffff'; ctx.fillText(p.sub, 0, 13);
      }
      ctx.restore();
    }
  }

  private drawMote(ctx: CanvasRenderingContext2D, m: Mote, now: number) {
    const t = (now - m.born) / m.life;
    const a = Math.max(0, 1 - t);
    ctx.save();
    ctx.globalAlpha = a;
    if (m.kind === 'ember') {
      const f = 0.7 + Math.sin(now * 0.04 + m.rot) * 0.3;
      ctx.fillStyle = m.color; ctx.beginPath(); ctx.arc(m.x, m.y, m.size * f * (1 - t * 0.5), 0, TAU); ctx.fill();
    } else if (m.kind === 'cowrie') {
      ctx.translate(m.x, m.y); ctx.rotate(m.rot);
      ctx.fillStyle = m.color; ctx.beginPath(); ctx.ellipse(0, 0, m.size, m.size * 0.62, 0, 0, TAU); ctx.fill();
      ctx.strokeStyle = 'rgba(60,40,20,0.7)'; ctx.lineWidth = 0.8;
      ctx.beginPath(); ctx.moveTo(-m.size * 0.6, 0); ctx.lineTo(m.size * 0.6, 0); ctx.stroke();
    } else if (m.kind === 'bolt') {
      ctx.strokeStyle = m.color; ctx.lineWidth = 1.6;
      const seed = Math.floor(now / 55) + m.rot * 10;
      ctx.beginPath(); ctx.moveTo(m.x, m.y);
      let cx = m.x; let cy = m.y;
      for (let i = 0; i < 3; i++) {
        cx += (hash(seed, i) - 0.5) * m.size; cy += (hash(i, seed) - 0.5) * m.size;
        ctx.lineTo(cx, cy);
      }
      ctx.stroke();
    } else if (m.kind === 'sun') {
      const g = ctx.createRadialGradient(m.x, m.y, 0, m.x, m.y, m.size * 3);
      g.addColorStop(0, m.color); g.addColorStop(1, 'rgba(250,204,21,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(m.x, m.y, m.size * 3, 0, TAU); ctx.fill();
    } else if (m.kind === 'spark') {
      ctx.strokeStyle = m.color; ctx.lineWidth = m.size * 0.7; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(m.x, m.y); ctx.lineTo(m.x - m.vx * 0.035, m.y - m.vy * 0.035); ctx.stroke();
    } else if (m.kind === 'smoke') {
      ctx.globalAlpha = a * 0.4; ctx.fillStyle = m.color;
      ctx.beginPath(); ctx.arc(m.x, m.y, m.size, 0, TAU); ctx.fill();
    } else {
      ctx.translate(m.x, m.y); ctx.rotate(m.rot);
      ctx.fillStyle = m.color;
      ctx.beginPath(); ctx.moveTo(m.size, 0); ctx.lineTo(-m.size * 0.6, m.size * 0.6); ctx.lineTo(-m.size * 0.3, -m.size * 0.7); ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }
}
