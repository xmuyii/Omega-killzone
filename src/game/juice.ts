import { WeaponJuice } from '../types/game';
import { playHit, playKill } from './juiceAudio';

/**
 * Engine-agnostic combat feedback. Create one JuiceFX per match and:
 *   fx.hit({...})            when a bullet connects (local player is shooter or victim)
 *   fx.update(dtMs)          once per frame (skip world sim while fx.frozen for hit-stop)
 *   const s = fx.shakeOffset(); ctx.translate(s.x, s.y)  before drawing the world
 *   fx.drawWorld(ctx)        after world sprites, inside the camera transform
 *   fx.drawScreen(ctx,w,h)   last, in screen space (hit-marker + flash)
 */
interface FloatingText {
  x: number; y: number; vy: number; life: number; maxLife: number; text: string; color: string; size: number;
}

export interface HitEvent {
  x: number;
  y: number;
  damage: number;
  crit?: boolean;
  kill?: boolean;
  killStreak?: number;
  weaponJuice?: WeaponJuice;
  /** true when the local player was hit (red flash, no hit-marker) */
  incoming?: boolean;
}

export class JuiceFX {
  private texts: FloatingText[] = [];
  private shakeMag = 0;
  private freezeMs = 0;
  private flashA = 0;
  private flashColor = '#ffffff';
  private markerLife = 0;
  private markerKill = false;

  get frozen(): boolean {
    return this.freezeMs > 0;
  }

  hit(e: HitEvent) {
    const wj = e.weaponJuice ?? { shake: 1.5, hitStopMs: 0, tone: 'tick' as const };
    if (e.incoming) {
      this.shakeMag = Math.max(this.shakeMag, 3 + Math.min(6, e.damage / 25));
      this.flashA = 0.28;
      this.flashColor = '#ef4444';
      playHit('thump', false);
      return;
    }
    const crit = Boolean(e.crit);
    this.texts.push({
      x: e.x + (Math.random() - 0.5) * 14,
      y: e.y - 10,
      vy: -48 - Math.random() * 18,
      life: 0,
      maxLife: crit || e.kill ? 900 : 650,
      text: String(Math.round(e.damage)),
      color: e.kill ? '#fbbf24' : crit ? '#fde047' : '#ffffff',
      size: e.kill ? 22 : crit ? 18 : 13,
    });
    this.markerLife = e.kill ? 260 : 120;
    this.markerKill = Boolean(e.kill);
    this.shakeMag = Math.max(this.shakeMag, wj.shake * (crit ? 1.5 : 1) * (e.kill ? 1.6 : 1));
    this.freezeMs = Math.max(this.freezeMs, wj.hitStopMs * (e.kill ? 1.5 : 1));
    if (e.kill) {
      this.flashA = 0.12;
      this.flashColor = '#fbbf24';
      playKill(e.killStreak ?? 1);
    } else {
      playHit(wj.tone, crit);
    }
  }

  update(dtMs: number) {
    this.freezeMs = Math.max(0, this.freezeMs - dtMs);
    this.shakeMag *= Math.pow(0.001, dtMs / 1000);
    if (this.shakeMag < 0.05) this.shakeMag = 0;
    this.flashA = Math.max(0, this.flashA - dtMs / 600);
    this.markerLife = Math.max(0, this.markerLife - dtMs);
    for (const t of this.texts) {
      t.life += dtMs;
      t.y += (t.vy * dtMs) / 1000;
      t.vy *= 0.96;
    }
    this.texts = this.texts.filter((t) => t.life < t.maxLife);
  }

  shakeOffset(): { x: number; y: number } {
    if (!this.shakeMag) return { x: 0, y: 0 };
    return { x: (Math.random() - 0.5) * 2 * this.shakeMag, y: (Math.random() - 0.5) * 2 * this.shakeMag };
  }

  drawWorld(ctx: CanvasRenderingContext2D) {
    ctx.save();
    ctx.textAlign = 'center';
    for (const t of this.texts) {
      const p = t.life / t.maxLife;
      ctx.globalAlpha = 1 - p * p;
      ctx.font = `900 ${t.size * (1 + (p < 0.12 ? (0.12 - p) * 3 : 0))}px ui-monospace, monospace`;
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(0,0,0,0.75)';
      ctx.strokeText(t.text, t.x, t.y);
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, t.x, t.y);
    }
    ctx.restore();
  }

  drawScreen(ctx: CanvasRenderingContext2D, w: number, h: number) {
    if (this.flashA > 0) {
      ctx.save();
      ctx.globalAlpha = this.flashA;
      ctx.fillStyle = this.flashColor;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }
    if (this.markerLife > 0) {
      const cx = w / 2;
      const cy = h / 2;
      const spread = 6 + (this.markerLife / 260) * 6;
      const len = this.markerKill ? 11 : 7;
      ctx.save();
      ctx.strokeStyle = this.markerKill ? '#ef4444' : '#ffffff';
      ctx.lineWidth = this.markerKill ? 3 : 2;
      ctx.beginPath();
      for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        ctx.moveTo(cx + sx * spread, cy + sy * spread);
        ctx.lineTo(cx + sx * (spread + len), cy + sy * (spread + len));
      }
      ctx.stroke();
      ctx.restore();
    }
  }
}
