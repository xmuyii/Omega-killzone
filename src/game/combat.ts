import type { AssistEvent, GameMode, PlayerState, StreakEvent, StreakType, Wall } from '../types/game';
import { HERO_DEFINITIONS } from './constants';
import { computeMatchXp, streakXp, XP_AWARDS, type MatchXpResult } from './progression';

/**
 * Shared by soloEngine.ts and server/multiplayer.ts so hit geometry,
 * score, streaks, headshots, clutch kills, and XP come out identically online and offline.
 */

export const HEADSHOT_RADIUS = 8;
export const HEADSHOT_DAMAGE_MULT = 1.25;
export const HEADSHOT_MIN_DAMAGE = 45;
export const CLUTCH_HP_RATIO = 0.2;

/** Closest approach of segment (x0,y0)-(x1,y1) to point (cx,cy). t is 0..1 along the segment. */
export function closestApproach(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  cx: number,
  cy: number
): { dist: number; t: number } {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len2 = dx * dx + dy * dy;
  const t = len2 < 1e-9 ? 0 : Math.max(0, Math.min(1, ((cx - x0) * dx + (cy - y0) * dy) / len2));
  return { dist: Math.hypot(x0 + dx * t - cx, y0 + dy * t - cy), t };
}

/** Entry parameter (0..1) where a segment first touches a rectangle, or null. Slab method. */
export function segmentRectEntry(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  rx: number,
  ry: number,
  rw: number,
  rh: number
): number | null {
  if (rw <= 0 || rh <= 0) return null;
  const dx = x1 - x0;
  const dy = y1 - y0;
  let tMin = 0;
  let tMax = 1;

  if (Math.abs(dx) < 1e-9) {
    if (x0 < rx || x0 > rx + rw) return null;
  } else {
    const inv = 1 / dx;
    let t1 = (rx - x0) * inv;
    let t2 = (rx + rw - x0) * inv;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return null;
  }

  if (Math.abs(dy) < 1e-9) {
    if (y0 < ry || y0 > ry + rh) return null;
  } else {
    const inv = 1 / dy;
    let t1 = (ry - y0) * inv;
    let t2 = (ry + rh - y0) * inv;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return null;
  }

  return tMin;
}

/** Returns earliest t in [0, 1] along segment that intersects a wall, or Infinity if clear. */
export function firstWallHit(x0: number, y0: number, x1: number, y1: number, walls: Wall[]): number {
  let best = Number.POSITIVE_INFINITY;
  for (let i = 0; i < walls.length; i++) {
    const w = walls[i];
    if (w.width <= 0 || w.height <= 0) continue;
    const t = segmentRectEntry(x0, y0, x1, y1, w.x, w.y, w.width, w.height);
    if (t !== null && t < best) {
      best = t;
    }
  }
  return best;
}

export interface PlayerCombatStats {
  headshotHits: number;
  headshotKills: number;
  clutchKills: number;
  bestStreak: number;
  streakXpTotal: number;
  assists: number;
}

export interface EliminationResolution {
  assists: AssistEvent[];
  streaks: StreakEvent[];
  meta: {
    isFirstBlood: boolean;
    isShutdown: boolean;
    isHeadshot: boolean;
    isClutch: boolean;
    killStreak: number;
    multiKill: number;
    scoreAwarded: number;
    xpAwarded: number;
  };
}

export class ScoreTracker {
  private damageHistory: Record<string, Array<{ attackerId: string; damage: number; time: number }>> = {};
  private playerKillStreaks: Record<string, { streak: number; lastKillTime: number; multiCount: number }> = {};
  private playerStats: Record<string, PlayerCombatStats> = {};
  private matchTotalKills = 0;
  private streakSeq = 0;

  public reset() {
    this.damageHistory = {};
    this.playerKillStreaks = {};
    this.playerStats = {};
    this.matchTotalKills = 0;
    this.streakSeq = 0;
  }

  private ensureStats(playerId: string): PlayerCombatStats {
    if (!this.playerStats[playerId]) {
      this.playerStats[playerId] = {
        headshotHits: 0,
        headshotKills: 0,
        clutchKills: 0,
        bestStreak: 0,
        streakXpTotal: 0,
        assists: 0,
      };
    }
    return this.playerStats[playerId];
  }

  public recordDamage(victimId: string, attackerId: string, damage: number, now: number) {
    if (!victimId || !attackerId || victimId === attackerId || damage <= 0) return;
    const list = this.damageHistory[victimId] || (this.damageHistory[victimId] = []);
    list.push({ attackerId, damage, time: now });
    if (list.length > 32) {
      list.splice(0, list.length - 32);
    }
  }

  public recordHeadshot(shooterId: string) {
    if (!shooterId) return;
    this.ensureStats(shooterId).headshotHits += 1;
  }

  public getStats(playerId: string): PlayerCombatStats {
    return (
      this.playerStats[playerId] || {
        headshotHits: 0,
        headshotKills: 0,
        clutchKills: 0,
        bestStreak: 0,
        streakXpTotal: 0,
        assists: 0,
      }
    );
  }

  public resolveElimination(
    victim: PlayerState,
    attacker: PlayerState | undefined,
    players: Record<string, PlayerState>,
    opts: { now: number; isHeadshot: boolean; gameMode: GameMode }
  ): EliminationResolution {
    const { now, isHeadshot, gameMode } = opts;
    const prevVictimStreak = this.playerKillStreaks[victim.id]?.streak || 0;
    delete this.playerKillStreaks[victim.id];

    const streaks: StreakEvent[] = [];
    const assists: AssistEvent[] = [];

    let isFirstBlood = false;
    let isShutdown = false;
    let isClutch = false;
    let killStreak = 0;
    let multiKill = 0;
    let scoreAwarded = 0;
    let xpAwarded = 0;

    const pushStreak = (
      killer: PlayerState,
      streakType: StreakType,
      title: string,
      subtitle: string,
      count: number,
      bonusPoints: number,
      flags: { isMultiKill?: boolean; isLifeStreak?: boolean; isShutdown?: boolean } = {}
    ) => {
      const xp = streakXp(streakType);
      xpAwarded += xp;
      this.ensureStats(killer.id).streakXpTotal += xp;
      this.streakSeq += 1;
      streaks.push({
        id: `stk-${now}-${this.streakSeq}-${killer.id}`,
        killerId: killer.id,
        killerName: killer.name,
        killerTeam: killer.team,
        victimName: victim.name,
        streakType,
        title,
        subtitle,
        count,
        bonusPoints,
        isMultiKill: Boolean(flags.isMultiKill),
        isLifeStreak: Boolean(flags.isLifeStreak),
        isShutdown: Boolean(flags.isShutdown),
        timestamp: now,
      });
    };

    if (attacker && attacker.id !== victim.id) {
      attacker.kills += 1;
      const attackerStats = this.ensureStats(attacker.id);
      isFirstBlood = this.matchTotalKills === 0;
      this.matchTotalKills += 1;

      const prevState = this.playerKillStreaks[attacker.id] || { streak: 0, lastKillTime: 0, multiCount: 0 };
      killStreak = prevState.streak + 1;
      multiKill = now - prevState.lastKillTime <= 5000 ? prevState.multiCount + 1 : 1;
      this.playerKillStreaks[attacker.id] = {
        streak: killStreak,
        lastKillTime: now,
        multiCount: multiKill,
      };
      if (killStreak > attackerStats.bestStreak) {
        attackerStats.bestStreak = killStreak;
      }

      scoreAwarded += 100;
      xpAwarded += XP_AWARDS.kill;

      if (isFirstBlood) {
        scoreAwarded += 50;
        pushStreak(attacker, 'first_blood', 'ẸJẸ̀ ÀKỌ́KỌ́!', 'First Blood — First Strike in the Arena', 1, 50);
      }

      if (prevVictimStreak >= 3) {
        isShutdown = true;
        const shutBonus = 50 * Math.min(prevVictimStreak, 5);
        scoreAwarded += shutBonus;
        pushStreak(
          attacker,
          'shutdown',
          'ÒPIN!',
          `Shutdown — Ended ${victim.name}'s ${prevVictimStreak}x Streak`,
          prevVictimStreak,
          shutBonus,
          { isShutdown: true }
        );
      }

      if (multiKill === 2) {
        scoreAwarded += 40;
        pushStreak(attacker, 'double_kill', 'MÉJÌ!', 'Double Elimination', 2, 40, { isMultiKill: true });
      } else if (multiKill === 3) {
        scoreAwarded += 80;
        pushStreak(attacker, 'triple_kill', 'MẸ́TA!', 'Triple Elimination', 3, 80, { isMultiKill: true });
      } else if (multiKill === 4) {
        scoreAwarded += 140;
        pushStreak(attacker, 'quad_kill', 'MẸ́RIN!', 'Quad Elimination', 4, 140, { isMultiKill: true });
      } else if (multiKill >= 5) {
        scoreAwarded += 220;
        pushStreak(attacker, 'mega_kill', 'MÁRÙN-ÚN!', `${multiKill}x Rampage Elimination`, multiKill, 220, { isMultiKill: true });
      }

      if (killStreak === 3) {
        scoreAwarded += 50;
        pushStreak(attacker, 'killing_spree', 'ỌDẸ ÌGBÓ!', '3 Eliminations Without Falling', 3, 50, { isLifeStreak: true });
      } else if (killStreak === 5) {
        scoreAwarded += 100;
        pushStreak(attacker, 'rampage', 'ÀÀRÁ!', '5x Thunder Strike Streak', 5, 100, { isLifeStreak: true });
      } else if (killStreak === 7) {
        scoreAwarded += 160;
        pushStreak(attacker, 'dominating', 'ỌBA!', '7x Sovereign Dominance', 7, 160, { isLifeStreak: true });
      } else if (killStreak === 10) {
        scoreAwarded += 250;
        pushStreak(attacker, 'unstoppable', 'ÀṢẸ!', '10x Unstoppable Force', 10, 250, { isLifeStreak: true });
      } else if (killStreak === 15) {
        scoreAwarded += 400;
        pushStreak(attacker, 'godlike', 'ÒRÌṢÀ!', '15x Mythic Ascendance', 15, 400, { isLifeStreak: true });
      }

      if (isHeadshot) {
        attackerStats.headshotKills += 1;
        scoreAwarded += 25;
        xpAwarded += XP_AWARDS.headshot;
        if (!attacker.isBot) {
          pushStreak(attacker, 'headshot', 'ORÍ LÓ GÚN!', 'Precision Headshot Elimination', 1, 25);
        }
      }

      const maxHp = HERO_DEFINITIONS[attacker.heroId]?.maxHp || 1000;
      if (attacker.hp > 0 && attacker.hp <= maxHp * CLUTCH_HP_RATIO) {
        isClutch = true;
        attackerStats.clutchKills += 1;
        scoreAwarded += 35;
        xpAwarded += XP_AWARDS.clutch;
        if (!attacker.isBot) {
          pushStreak(attacker, 'clutch', 'CLUTCH!', 'Survived on a Razor Edge', 1, 35);
        }
      }

      attacker.score += scoreAwarded;
    }

    // Resolve assists from recent non-killer damage
    const recent = this.damageHistory[victim.id] || [];
    const byAttacker = new Map<string, number>();
    for (const entry of recent) {
      if (now - entry.time > 9000) continue;
      if (entry.attackerId === victim.id || entry.attackerId === attacker?.id) continue;
      byAttacker.set(entry.attackerId, (byAttacker.get(entry.attackerId) || 0) + entry.damage);
    }
    delete this.damageHistory[victim.id];

    for (const [assisterId, dmg] of byAttacker.entries()) {
      if (dmg < 25) continue;
      const assister = players[assisterId];
      if (!assister) continue;
      if (gameMode === 'tdm' && attacker?.team && assister.team !== attacker.team) continue;
      assister.score += 35;
      this.ensureStats(assisterId).assists += 1;
      assists.push({
        assisterId: assister.id,
        assisterName: assister.name,
        assisterTeam: assister.team,
        victimName: victim.name,
        points: 35,
        timestamp: now,
      });
    }

    return {
      assists,
      streaks,
      meta: {
        isFirstBlood,
        isShutdown,
        isHeadshot,
        isClutch,
        killStreak,
        multiKill,
        scoreAwarded,
        xpAwarded,
      },
    };
  }

  public computeXp(
    player: PlayerState,
    opts: { isVictory: boolean; placement?: number; gameMode: GameMode; durationSeconds: number }
  ): MatchXpResult {
    const stats = this.getStats(player.id);
    return computeMatchXp({
      kills: player.kills,
      assists: stats.assists,
      deaths: player.deaths,
      headshots: stats.headshotKills,
      clutchKills: stats.clutchKills,
      isVictory: opts.isVictory,
      placement: opts.placement,
      gameMode: opts.gameMode,
      durationSeconds: opts.durationSeconds,
      streakXpTotal: stats.streakXpTotal,
    });
  }
}
