import { PlayerState, Wall, Bush, Pickup, SoundEcho, Bullet, HeroId, Turret, SafeZone, ActiveGrenade, WeaponId, WeaponJuice, CaptureZone, CompanionUnit, SearchDestroyState, GameMode } from '../types/game';
import { HERO_DEFINITIONS, MAP_CONFIG } from './constants';
import { CUSTOM_WEAPONS, getCosmeticDef, getRankTier } from './loadoutData';
import { castRay, hasLineOfSight, filterWallsNear } from './raycast';
import { detectTheme, drawThemedFloor, drawThemedWall, drawThemedBush, drawOperative, drawCaptureZone, drawCompanionUnit, drawSearchDestroyObjectives, getTeamColorHex, ThemeId } from './visuals';
import * as juiceAudio from './juiceAudio';
import { CombatFx } from './fx';
import { sounds } from './audio';

export interface RendererHitEvent {
  x: number;
  y: number;
  damage: number;
  crit?: boolean;
  isArmor?: boolean;
  isKill?: boolean;
  incoming?: boolean;
  killStreak?: number;
  weaponId?: WeaponId;
  juice?: WeaponJuice;
}

export interface FloatingText {
  id: string;
  x: number;
  y: number;
  text: string;
  color: string;
  size: number;
  createdAt: number;
  life: number;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  alpha: number;
  life: number;
  decay: number;
}

export interface SplatterDecal {
  x: number;
  y: number;
  radius: number;
  alpha: number;
  color: string;
  points: { dx: number; dy: number; r: number }[];
}

export class CanvasRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private floatingTexts: FloatingText[] = [];
  private particles: Particle[] = [];
  private splatterDecals: SplatterDecal[] = [];
  private cameraX: number = 0;
  private cameraY: number = 0;
  private hasInitializedCamera: boolean = false;
  private lastRenderTime: number = 0;
  private playerPrevPos: Map<string, { x: number; y: number; lastMove: number }> = new Map();
  private interpPlayers: Map<string, { x: number; y: number; angle: number }> = new Map();
  private hitFlashA: number = 0;
  private hitFlashColor: string = '#ffffff';
  private hitMarkerLife: number = 0;
  private hitMarkerKill: boolean = false;
  public readonly fx: CombatFx = new CombatFx();

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Cannot acquire 2D context');
    this.ctx = context;
    this.fx.onEvent = (ev) => {
      if (ev.type === 'shield_break' && ev.isLocal) {
        sounds.playShieldBreak();
      }
    };
  }

  public notifyShot(
    shooterId: string,
    heroId: HeroId | string,
    x: number,
    y: number,
    angle: number,
    isLocal: boolean
  ) {
    this.fx.notifyShot(shooterId, heroId, x, y, angle, isLocal, performance.now());
  }

  public addExplosion(x: number, y: number, radius: number = 150) {
    this.fx.addExplosion(x, y, radius, performance.now());
    this.addImpactSparks(x, y, '#fbbf24');
  }

  public addHitMarker(x: number, y: number, kind: 'hit' | 'crit' | 'kill' = 'hit') {
    this.fx.addHitMarker(x, y, kind, performance.now());
  }

  public hitFeedback(e: RendererHitEvent) {
    const now = performance.now();
    const wJuice =
      e.juice ||
      (e.weaponId && CUSTOM_WEAPONS[e.weaponId]?.juice) || {
        shake: 1.5,
        hitStopMs: 0,
        tone: 'tick' as const,
      };

    if (e.incoming) {
      this.fx.addTrauma(0.22 + Math.min(0.35, e.damage / 180));
      this.hitFlashA = 0.28;
      this.hitFlashColor = '#ef4444';
      juiceAudio.playHit('thump', false);
      return;
    }

    const crit = Boolean(e.crit);
    const kill = Boolean(e.isKill);
    const dmg = Math.max(1, Math.round(e.damage));

    this.fx.addHitMarker(e.x, e.y, kill ? 'kill' : crit ? 'crit' : 'hit', now);
    if (kill) {
      this.fx.addCritPop(e.x, e.y, `${dmg}`, 'kill', now, 'ELIMINATED');
    } else if (crit) {
      this.fx.addCritPop(e.x, e.y, `${dmg}!`, 'headshot', now, 'HEADSHOT');
    } else {
      this.addDamageText(e.x, e.y, dmg, Boolean(e.isArmor), false, false);
    }
    this.addImpactSparks(e.x, e.y, e.isArmor ? '#38bdf8' : '#ef4444');

    this.hitMarkerLife = kill ? 260 : 130;
    this.hitMarkerKill = kill;

    if (wJuice.hitStopMs > 0) {
      this.fx.hitStop(wJuice.hitStopMs * (kill ? 1.4 : 1), now);
    }
    this.fx.addTrauma(Math.min(0.45, (wJuice.shake / 16) * (crit ? 1.4 : 1) * (kill ? 1.5 : 1)));

    if (kill) {
      this.hitFlashA = 0.14;
      this.hitFlashColor = '#fbbf24';
      sounds.playHitmarker('kill');
      juiceAudio.playKill(e.killStreak ?? 1);
    } else {
      if (crit) sounds.playHeadshot();
      else sounds.playHitmarker('hit');
      juiceAudio.playHit(wJuice.tone, crit);
    }
  }

  public resize(width: number, height: number) {
    this.canvas.width = width;
    this.canvas.height = height;
  }

  public addDamageText(
    x: number,
    y: number,
    amount: number,
    isArmor: boolean,
    isCrit: boolean = false,
    isHeadshot: boolean = false
  ) {
    const rounded = Math.round(amount);
    if (isHeadshot) {
      this.fx.addCritPop(x, y, `-${rounded}`, 'headshot', performance.now(), 'HEADSHOT');
      return;
    }
    this.floatingTexts.push({
      id: Math.random().toString(),
      x: x + (Math.random() - 0.5) * 18,
      y: y - 18,
      text: isCrit ? `${rounded}!` : `${rounded}`,
      color: isCrit ? '#fde047' : isArmor ? '#38bdf8' : '#ffffff',
      size: isCrit ? 17 : 13,
      createdAt: performance.now(),
      life: isCrit ? 850 : 650,
    });
  }

  public addJuicyKillSplatter(x: number, y: number, heroColor: string = '#ef4444', isLocalKill: boolean = false) {
    // 1. Distance-attenuated CombatFx camera trauma & micro hit-stop
    const camCenterX = this.cameraX + this.canvas.width / 2;
    const camCenterY = this.cameraY + this.canvas.height / 2;
    const dist = Math.hypot(x - camCenterX, y - camCenterY);
    const falloff = Math.max(0, 1 - dist / 950);
    if (falloff > 0) {
      this.fx.addTrauma((isLocalKill ? 0.45 : 0.25) * falloff);
    }
    if (isLocalKill) {
      this.fx.hitStop(70, performance.now());
    }

    // 2. High-impact blood splatter burst droplets (48-60 particles)
    const bloodColors = ['#991b1b', '#b91c1c', '#dc2626', '#ef4444', '#7f1d1d', '#450a0a'];
    const count = 52;
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 140 + Math.random() * 420;
      const size = 3 + Math.random() * 5.5;
      const color = bloodColors[Math.floor(Math.random() * bloodColors.length)];
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size,
        color,
        alpha: 1,
        life: 1,
        decay: 0.02 + Math.random() * 0.03,
      });
    }

    // 3. Persistent floor splatter decals (pools and drippings)
    const dripCount = 10 + Math.floor(Math.random() * 8);
    const points: { dx: number; dy: number; r: number }[] = [];
    for (let i = 0; i < dripCount; i++) {
      const dripAngle = Math.random() * Math.PI * 2;
      const dripDist = 12 + Math.random() * 38;
      points.push({
        dx: Math.cos(dripAngle) * dripDist,
        dy: Math.sin(dripAngle) * dripDist,
        r: 3 + Math.random() * 5,
      });
    }

    this.splatterDecals.push({
      x,
      y,
      radius: 28 + Math.random() * 14,
      alpha: 0.88,
      color: '#7f1d1d',
      points,
    });

    if (this.splatterDecals.length > 50) {
      this.splatterDecals.shift();
    }
  }

  public addMuzzleFlash(
    x: number,
    y: number,
    angle: number,
    color: string,
    heroId?: HeroId | string,
    shooterId?: string,
    isLocal: boolean = false
  ) {
    if (heroId && shooterId) {
      this.fx.notifyShot(shooterId, heroId, x, y, angle, isLocal, performance.now());
    }
    for (let i = 0; i < 6; i++) {
      const pAngle = angle + (Math.random() - 0.5) * 0.8;
      const speed = 100 + Math.random() * 200;
      this.particles.push({
        x: x + Math.cos(angle) * 15,
        y: y + Math.sin(angle) * 15,
        vx: Math.cos(pAngle) * speed,
        vy: Math.sin(pAngle) * speed,
        size: 3 + Math.random() * 3,
        color: color || '#f59e0b',
        alpha: 1,
        life: 1,
        decay: 0.08,
      });
    }
  }

  public addImpactSparks(x: number, y: number, color: string = '#f59e0b') {
    for (let i = 0; i < 8; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 60 + Math.random() * 150;
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: 2 + Math.random() * 3,
        color,
        alpha: 1,
        life: 1,
        decay: 0.05,
      });
    }
  }

  public render(
    localPlayerId: string,
    players: Record<string, PlayerState>,
    bullets: Bullet[],
    pickups: Pickup[],
    walls: Wall[],
    bushes: Bush[],
    soundEchoes: SoundEcho[],
    radarActive: boolean = false,
    turrets: Turret[] = [],
    safeZone?: SafeZone,
    spectatedPlayerId?: string,
    grenades: ActiveGrenade[] = [],
    freeCamPos?: { x: number; y: number } | null,
    captureZones: CaptureZone[] = [],
    companions: CompanionUnit[] = [],
    searchDestroy?: SearchDestroyState,
    gameMode: GameMode = 'ffa'
  ) {
    const ctx = this.ctx;
    const width = this.canvas.width;
    const height = this.canvas.height;
    const now = performance.now();
    const worldClockNow = Date.now();
    const dt = this.lastRenderTime > 0 ? Math.min(0.05, Math.max(0.001, (now - this.lastRenderTime) / 1000)) : 0.016;
    this.lastRenderTime = now;
    const playerAlpha = 1 - Math.exp(-22 * dt);
    const angleAlpha = 1 - Math.exp(-24 * dt);
    const cameraAlpha = 1 - Math.exp(-11 * dt);

    ctx.clearRect(0, 0, width, height);

    // Frame-rate-independent exponential smoothing eliminates stepping jitter across 60Hz-120Hz displays & 25Hz network snapshots
    for (const pId in players) {
      const p = players[pId];
      let interp = this.interpPlayers.get(pId);
      if (!interp) {
        interp = { x: p.x, y: p.y, angle: p.angle };
        this.interpPlayers.set(pId, interp);
      } else {
        const dist = Math.hypot(p.x - interp.x, p.y - interp.y);
        if (dist > 300) {
          interp.x = p.x;
          interp.y = p.y;
          interp.angle = p.angle;
        } else {
          interp.x += (p.x - interp.x) * playerAlpha;
          interp.y += (p.y - interp.y) * playerAlpha;
          let dAngle = p.angle - interp.angle;
          while (dAngle > Math.PI) dAngle -= Math.PI * 2;
          while (dAngle < -Math.PI) dAngle += Math.PI * 2;
          interp.angle += dAngle * angleAlpha;
        }
      }
    }
    for (const id of this.interpPlayers.keys()) {
      if (!players[id]) this.interpPlayers.delete(id);
    }

    const localPlayer = players[localPlayerId];
    const isSpectating = !localPlayer || localPlayerId.startsWith('spec-');

    // Determine target player for camera and fog of war:
    // In Search & Destroy, dead players can ONLY spectate alive teammates!
    const isSnDSpectatorLock = Boolean(localPlayer && !localPlayer.isAlive && gameMode === 'search_and_destroy' && localPlayer.team);
    const spectatedCandidate = spectatedPlayerId ? players[spectatedPlayerId] : undefined;
    const validSpectated = spectatedCandidate && spectatedCandidate.isAlive && (!isSnDSpectatorLock || spectatedCandidate.team === localPlayer?.team)
      ? spectatedCandidate
      : undefined;
    const fallbackAlive = isSnDSpectatorLock
      ? Object.values(players).find((p) => p.isAlive && p.team === localPlayer?.team)
      : Object.values(players).find((p) => p.isAlive);

    const targetPlayer = (localPlayer && localPlayer.isAlive)
      ? localPlayer
      : validSpectated
      ? validSpectated
      : (fallbackAlive || localPlayer || null);

    const targetInterp = targetPlayer ? this.interpPlayers.get(targetPlayer.id) : null;
    const targetPlayerX = targetInterp ? targetInterp.x : (targetPlayer?.x || 0);
    const targetPlayerY = targetInterp ? targetInterp.y : (targetPlayer?.y || 0);
    const targetPlayerAngle = targetInterp ? targetInterp.angle : (targetPlayer?.angle || 0);

    // Camera target: prioritize freeCamPos (if in free cam spectator mode), then targetPlayer
    if (freeCamPos) {
      const targetCamX = freeCamPos.x - width / 2;
      const targetCamY = freeCamPos.y - height / 2;
      const minCamX = 0;
      const maxCamX = Math.max(0, MAP_CONFIG.width - width);
      const minCamY = 0;
      const maxCamY = Math.max(0, MAP_CONFIG.height - height);
      this.cameraX += (Math.max(minCamX, Math.min(maxCamX, targetCamX)) - this.cameraX) * cameraAlpha;
      this.cameraY += (Math.max(minCamY, Math.min(maxCamY, targetCamY)) - this.cameraY) * cameraAlpha;
    } else {
      if (targetPlayer) {
        // Smooth camera leading towards aim direction
        const leadX = Math.cos(targetPlayerAngle) * (isSpectating ? 0 : 75);
        const leadY = Math.sin(targetPlayerAngle) * (isSpectating ? 0 : 75);
        const targetCamX = targetPlayerX + leadX - width / 2;
        const targetCamY = targetPlayerY + leadY - height / 2;

        // Constrain camera within map bounds
        const minCamX = 0;
        const maxCamX = Math.max(0, MAP_CONFIG.width - width);
        const minCamY = 0;
        const maxCamY = Math.max(0, MAP_CONFIG.height - height);
        const clampedX = Math.max(minCamX, Math.min(maxCamX, targetCamX));
        const clampedY = Math.max(minCamY, Math.min(maxCamY, targetCamY));

        if (!this.hasInitializedCamera) {
          this.cameraX = clampedX;
          this.cameraY = clampedY;
          this.hasInitializedCamera = true;
        } else {
          this.cameraX += (clampedX - this.cameraX) * cameraAlpha;
          this.cameraY += (clampedY - this.cameraY) * cameraAlpha;
        }
      }
    }

    // Apply CombatFx trauma/recoil/casings update
    this.fx.setCamera(this.cameraX + width / 2, this.cameraY + height / 2);
    this.fx.observePlayers(players, localPlayerId, now);
    this.fx.update(dt, now);
    const fxCam = this.fx.getCameraOffset(now);
    const simDt = dt * this.fx.getTimeScale(now);

    const theme: ThemeId = detectTheme(walls);

    ctx.save();
    ctx.translate(-(this.cameraX + fxCam.x), -(this.cameraY + fxCam.y));

    // 1. Draw Arena Floor (Themed terrain)
    this.drawFloor(ctx, width, height, theme);

    // 1.5. Draw Visceral Blood Splatter Decals + Scorches / Shell Casings / Cosmetic Trails
    this.drawSplatterDecals(ctx);
    this.fx.drawGround(ctx, now);

    // 2. Draw Battle Royale Safe Zone, Capture Zones, & S&D Objectives (Behind walls/props)
    if (safeZone) {
      this.drawSafeZone(ctx, safeZone, now);
    }
    if (captureZones && captureZones.length > 0) {
      for (const z of captureZones) {
        drawCaptureZone(ctx, z, now, worldClockNow);
      }
    }
    if (searchDestroy) {
      drawSearchDestroyObjectives(ctx, searchDestroy, now, worldClockNow);
    }

    // 3. Draw Pickups
    this.drawPickups(ctx, pickups, now);

    // 4. Draw Bushes (Concealment zones)
    this.drawBushes(ctx, bushes, theme, now);

    // 5. Draw Walls & Pillars
    this.drawWalls(ctx, walls, theme);

    // 6. Draw Deployable Machine Gun Turrets
    if (turrets && turrets.length > 0) {
      this.drawTurrets(ctx, turrets, now, localPlayer);
    }

    // 7. Draw Fog of War & Flashlight Vision Cone for local player or tracked target (spectators have full tactical overview)
    if (targetPlayer && targetPlayer.isAlive && !isSpectating) {
      this.drawFogOfWar(ctx, targetPlayer, walls, width, height);
    }

    // 8. Draw Sound Echoes (Acoustic ripples through the fog)
    this.drawSoundEchoes(ctx, soundEchoes, now, localPlayerId);

    // 9. Draw Bullets
    this.drawBullets(ctx, bullets);

    // 9.5 Draw Active Flying Grenades & Character Companions (Swords, Dark Spirits, Hounds)
    if (grenades && grenades.length > 0) {
      this.drawGrenades(ctx, grenades, now);
    }
    if (companions && companions.length > 0) {
      for (const c of companions) {
        drawCompanionUnit(ctx, c, now);
      }
    }

    // 10. Draw Particles & Sparks
    this.updateAndDrawParticles(ctx, simDt);

    // 11. Draw Players (Check visibility vs local player)
    const offscreenEnemies: { p: PlayerState; angle: number; dist: number }[] = [];

    for (const pId in players) {
      const p = players[pId];
      if (!p.isAlive) {
        // If local player is dead, draw respawn marker
        if (p.id === localPlayerId) {
          this.drawRespawnBeacon(ctx, p, now);
        }
        continue;
      }

      const isLocal = p.id === localPlayerId;
      const isTeammate = Boolean(
        localPlayer &&
        localPlayer.team &&
        p.team === localPlayer.team &&
        !isLocal
      );
      let isDirectlyVisible = isSpectating || isLocal || isTeammate;

      if (!isDirectlyVisible && localPlayer) {
        if (radarActive) {
          isDirectlyVisible = true;
        } else {
          // Check line of sight
          const los = hasLineOfSight(localPlayer.x, localPlayer.y, p.x, p.y, walls);
          const dist = Math.hypot(p.x - localPlayer.x, p.y - localPlayer.y);
          const heroDef = HERO_DEFINITIONS[localPlayer.heroId];

          // Peripheral vision (close proximity)
          if (dist <= MAP_CONFIG.peripheralVisionDistance && los) {
            isDirectlyVisible = true;
          } else if (dist <= heroDef.fireRange * 1.25 && los) {
            // Check flashlight cone
            const angleToEnemy = Math.atan2(p.y - localPlayer.y, p.x - localPlayer.x);
            let dAngle = Math.abs(angleToEnemy - localPlayer.angle);
            while (dAngle > Math.PI) dAngle = Math.PI * 2 - dAngle;

            const isOyekuVision = localPlayer.heroId === 'sniper' || localPlayer.heroId === 'valkyrie' || localPlayer.heroId === 'mirage' || localPlayer.heroId === 'raven';
            const flashConeAngle = isOyekuVision ? MAP_CONFIG.flashlightAngle * 1.4 : MAP_CONFIG.flashlightAngle;
            if (dAngle <= flashConeAngle / 2) {
              if (p.abilityActive?.type === 'camo') {
                isDirectlyVisible = dist < 90 || p.isShooting;
              } else if (p.isInBush && !localPlayer.isInBush && !p.isShooting) {
                isDirectlyVisible = false;
              } else {
                isDirectlyVisible = true;
              }
            }
          }
        }
      }

      // Check if enemy is on-screen vs off-screen for radar chevrons
      const screenX = p.x - this.cameraX;
      const screenY = p.y - this.cameraY;
      const onScreen = screenX >= -50 && screenX <= width + 50 && screenY >= -50 && screenY <= height + 50;

      if (!isLocal && localPlayer && !onScreen && !isSpectating) {
        const dx = p.x - localPlayer.x;
        const dy = p.y - localPlayer.y;
        const dist = Math.hypot(dx, dy);
        offscreenEnemies.push({ p, angle: Math.atan2(dy, dx), dist });
      }

      // Render player: If directly visible, full render; if concealed/shadows, render as tactical acoustic silhouette
      const pInterp = this.interpPlayers.get(p.id) || { x: p.x, y: p.y, angle: p.angle };
      if ((isDirectlyVisible || isLocal || isTeammate) && p.abilityActive?.type !== 'camo') {
        this.fx.emitTrail(p.id, pInterp.x, pInterp.y, p.trailId, now);
      }
      this.drawPlayer(ctx, p, isLocal, now, !isDirectlyVisible && !isTeammate, isTeammate, pInterp.x, pInterp.y, pInterp.angle);
    }

    // 12. Draw CombatFx Overlays (Scan sweeps, lobs, shockwaves, hit markers, crit/headshot pops) & Floating Damage Numbers
    this.fx.drawOver(ctx, now);
    this.drawFloatingTexts(ctx, now);

    ctx.restore();

    // 13. Draw Offscreen Threat Chevrons (Radar HUD overlay in screen coordinates)
    if (localPlayer && !isSpectating) {
      this.drawOffscreenThreats(ctx, offscreenEnemies, width, height);
    }

    // 14. Screen-space hit-marker and damage/kill flash
    this.drawHitOverlay(ctx, width, height, dt);
  }

  private drawRespawnBeacon(ctx: CanvasRenderingContext2D, p: PlayerState, now: number) {
    const interp = this.interpPlayers.get(p.id) || { x: p.x, y: p.y };
    ctx.save();
    ctx.translate(interp.x, interp.y);
    const pulse = Math.sin(now * 0.008) * 0.3 + 0.7;
    ctx.strokeStyle = `rgba(245, 158, 11, ${pulse})`;
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.arc(0, 0, 24, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = 'rgba(245, 158, 11, 0.15)';
    ctx.fill();

    const wallClockNow = Date.now();
    const remainingSec = p.respawnAt > wallClockNow ? Math.ceil((p.respawnAt - wallClockNow) / 1000) : 0;
    ctx.font = 'bold 10px monospace';
    ctx.fillStyle = '#fbbf24';
    ctx.textAlign = 'center';
    ctx.fillText(remainingSec > 0 ? `RESPAWNING: ${remainingSec}s` : 'DEPLOYING...', 0, -32);
    ctx.restore();
  }

  private drawFloor(ctx: CanvasRenderingContext2D, screenW: number, screenH: number, theme: ThemeId) {
    drawThemedFloor(ctx, theme, this.cameraX, this.cameraY, screenW, screenH);
  }

  private drawSafeZone(ctx: CanvasRenderingContext2D, safeZone: SafeZone, now: number) {
    const { centerX, centerY, radius, targetRadius, isShrinking } = safeZone;

    ctx.save();

    // 1. Draw Storm Hazard tint outside safeZone.radius using viewport bounds
    ctx.beginPath();
    ctx.rect(this.cameraX - 10, this.cameraY - 10, this.canvas.width + 20, this.canvas.height + 20);
    ctx.arc(centerX, centerY, radius, 0, Math.PI * 2, true);
    ctx.closePath();
    ctx.fillStyle = 'rgba(239, 68, 68, 0.16)';
    ctx.fill();

    // 2. Hazard boundary pulse ring
    const pulse = Math.sin(now * 0.006) * 0.2 + 0.8;
    ctx.strokeStyle = isShrinking ? `rgba(239, 68, 68, ${pulse})` : `rgba(56, 189, 248, ${pulse * 0.9})`;
    ctx.lineWidth = isShrinking ? 6 : 4;
    ctx.setLineDash([16, 10]);
    ctx.beginPath();
    ctx.arc(centerX, centerY, radius, 0, Math.PI * 2);
    ctx.stroke();

    // Inner bright electric edge
    ctx.setLineDash([]);
    ctx.strokeStyle = isShrinking ? '#ef4444' : '#38bdf8';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(centerX, centerY, radius, 0, Math.PI * 2);
    ctx.stroke();

    // If shrinking, draw target radius ghost circle
    if (isShrinking && targetRadius < radius) {
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 8]);
      ctx.beginPath();
      ctx.arc(centerX, centerY, targetRadius, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.restore();
  }

  private drawTurrets(ctx: CanvasRenderingContext2D, turrets: Turret[], now: number, localPlayer?: PlayerState) {
    const left = this.cameraX - 60;
    const right = this.cameraX + this.canvas.width + 60;
    const top = this.cameraY - 60;
    const bottom = this.cameraY + this.canvas.height + 60;

    for (const t of turrets) {
      if (t.x < left || t.x > right || t.y < top || t.y > bottom) continue;
      ctx.save();
      ctx.translate(t.x, t.y);

      const isOwner = localPlayer && t.ownerId === localPlayer.id;
      const isTeammate = localPlayer && localPlayer.team && t.team === localPlayer.team && !isOwner;
      const teamColor = isOwner ? '#10b981' : isTeammate ? '#38bdf8' : '#ef4444';

      // Base: Fortified circular mount
      ctx.fillStyle = '#1e293b';
      ctx.strokeStyle = teamColor;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, 18, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Inner metallic core ring
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(0, 0, 12, 0, Math.PI * 2);
      ctx.fill();

      // Rotating Twin Turret Cannon Barrels
      ctx.rotate(t.angle);

      // Twin Gun Barrels
      ctx.fillStyle = '#475569';
      ctx.fillRect(4, -6, 16, 4);
      ctx.fillRect(4, 2, 16, 4);

      // Barrel tips
      ctx.fillStyle = '#64748b';
      ctx.fillRect(18, -6.5, 3, 5);
      ctx.fillRect(18, 1.5, 3, 5);

      // Center Gun Pod
      ctx.fillStyle = teamColor;
      ctx.beginPath();
      ctx.arc(0, 0, 7, 0, Math.PI * 2);
      ctx.fill();

      // Laser aiming sight when targeting an enemy
      if (t.targetPlayerId) {
        ctx.strokeStyle = `rgba(239, 68, 68, ${Math.sin(now * 0.02) * 0.3 + 0.6})`;
        ctx.lineWidth = 1.5;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(20, 0);
        ctx.lineTo(240, 0);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      ctx.rotate(-t.angle);

      // Turret Health Bar
      const hpPercent = Math.max(0, Math.min(1, t.hp / t.maxHp));
      const barWidth = 32;
      const barHeight = 4;
      const barY = -26;

      ctx.fillStyle = 'rgba(0, 0, 0, 0.7)';
      ctx.fillRect(-barWidth / 2, barY, barWidth, barHeight);

      ctx.fillStyle = hpPercent > 0.4 ? teamColor : '#ef4444';
      ctx.fillRect(-barWidth / 2, barY, barWidth * hpPercent, barHeight);

      // Name label
      ctx.font = 'bold 8px monospace';
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.fillText(isOwner ? 'YOUR SENTRY' : `${t.ownerName}'S TURRET`, 0, barY - 4);

      ctx.restore();
    }
  }

  private drawPickups(ctx: CanvasRenderingContext2D, pickups: Pickup[], now: number) {
    const left = this.cameraX - 40;
    const right = this.cameraX + this.canvas.width + 40;
    const top = this.cameraY - 40;
    const bottom = this.cameraY + this.canvas.height + 40;

    for (const p of pickups) {
      if (p.x < left || p.x > right || p.y < top || p.y > bottom) continue;
      const bob = Math.sin(now * 0.005 + p.x) * 3;
      const y = p.y + bob;

      // Compact, non-intrusive glow halo
      ctx.beginPath();
      ctx.arc(p.x, y, 15, 0, Math.PI * 2);
      let glowColor = 'rgba(56, 189, 248, 0.2)';
      let mainColor = '#38bdf8';
      let iconText = 'A';

      if (p.type === 'health') {
        glowColor = 'rgba(34, 197, 94, 0.25)';
        mainColor = '#22c55e';
        iconText = '+';
      } else if (p.type === 'armor') {
        glowColor = 'rgba(59, 130, 246, 0.25)';
        mainColor = '#3b82f6';
        iconText = '🛡';
      } else if (p.type === 'ammo') {
        glowColor = 'rgba(234, 179, 8, 0.35)';
        mainColor = '#eab308';
        iconText = '⚡';
      } else if (p.type === 'turret') {
        glowColor = 'rgba(245, 158, 11, 0.35)';
        mainColor = '#f59e0b';
        iconText = '⚙';
      } else if (p.type === 'grenade') {
        glowColor = 'rgba(239, 68, 68, 0.35)';
        mainColor = '#ef4444';
        iconText = '💣';
      } else if (p.type === 'speed_boost') {
        glowColor = 'rgba(168, 85, 247, 0.25)';
        mainColor = '#a855f7';
        iconText = '»';
      } else if (p.type === 'damage_boost') {
        glowColor = 'rgba(239, 68, 68, 0.25)';
        mainColor = '#ef4444';
        iconText = '⚔';
      }

      ctx.fillStyle = glowColor;
      ctx.fill();

      // Compact tactical token crate
      ctx.fillStyle = '#0f172a';
      ctx.strokeStyle = mainColor;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(p.x - 10, y - 10, 20, 20, 4);
      ctx.fill();
      ctx.stroke();

      // Scaled icon
      ctx.fillStyle = mainColor;
      ctx.font = 'bold 10px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(iconText, p.x, y);
    }
  }

  private drawSplatterDecals(ctx: CanvasRenderingContext2D) {
    if (this.splatterDecals.length === 0) return;
    const left = this.cameraX - 60;
    const right = this.cameraX + this.canvas.width + 60;
    const top = this.cameraY - 60;
    const bottom = this.cameraY + this.canvas.height + 60;

    for (const d of this.splatterDecals) {
      if (d.x + d.radius < left || d.x - d.radius > right || d.y + d.radius < top || d.y - d.radius > bottom) {
        continue;
      }
      ctx.globalAlpha = d.alpha;
      ctx.fillStyle = d.color;

      ctx.beginPath();
      // Central puddle
      ctx.arc(d.x, d.y, d.radius, 0, Math.PI * 2);
      // Dripping satellite splatters in same path
      for (const pt of d.points) {
        ctx.moveTo(d.x + pt.dx + pt.r, d.y + pt.dy);
        ctx.arc(d.x + pt.dx, d.y + pt.dy, pt.r, 0, Math.PI * 2);
      }
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  private drawGrenades(ctx: CanvasRenderingContext2D, grenades: ActiveGrenade[], now: number) {
    const left = this.cameraX - 60;
    const right = this.cameraX + this.canvas.width + 60;
    const top = this.cameraY - 60;
    const bottom = this.cameraY + this.canvas.height + 60;

    for (const g of grenades) {
      if (g.x < left || g.x > right || g.y < top || g.y > bottom) continue;
      ctx.save();
      ctx.translate(g.x, g.y);

      // Warning blast radius ring (growing in intensity before detonation)
      const timeLeft = Math.max(0, g.explodesAt - Date.now());
      const pulseRate = Math.sin(now * 0.03) * 0.25 + 0.75;
      ctx.strokeStyle = `rgba(239, 68, 68, ${pulseRate * 0.45})`;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([6, 6]);
      ctx.beginPath();
      ctx.arc(0, 0, g.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      // Grenade body (metallic olive drab canister)
      ctx.fillStyle = '#27272a';
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Flashing fuse LED
      ctx.fillStyle = timeLeft < 400 || (Math.floor(now / 120) % 2 === 0) ? '#ef4444' : '#71717a';
      ctx.beginPath();
      ctx.arc(0, 0, 3.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }
  }

  private drawBushes(ctx: CanvasRenderingContext2D, bushes: Bush[], theme: ThemeId, now: number) {
    const left = this.cameraX - 60;
    const right = this.cameraX + this.canvas.width + 60;
    const top = this.cameraY - 60;
    const bottom = this.cameraY + this.canvas.height + 60;

    for (const b of bushes) {
      if (b.x + b.radius < left || b.x - b.radius > right || b.y + b.radius < top || b.y - b.radius > bottom) {
        continue;
      }
      drawThemedBush(ctx, theme, b, now);
    }
  }

  private drawWalls(ctx: CanvasRenderingContext2D, walls: Wall[], theme: ThemeId) {
    const left = this.cameraX - 60;
    const right = this.cameraX + this.canvas.width + 60;
    const top = this.cameraY - 60;
    const bottom = this.cameraY + this.canvas.height + 60;

    for (const w of walls) {
      if (w.x + w.width < left || w.x > right || w.y + w.height < top || w.y > bottom) {
        continue;
      }
      drawThemedWall(ctx, theme, w);
    }
  }

  private drawFogOfWar(ctx: CanvasRenderingContext2D, localPlayer: PlayerState, walls: Wall[], screenW: number, screenH: number) {
    const heroDef = HERO_DEFINITIONS[localPlayer.heroId];
    const isOyekuVision = localPlayer.heroId === 'sniper' || localPlayer.heroId === 'valkyrie' || localPlayer.heroId === 'mirage' || localPlayer.heroId === 'raven';
    const flashDist = Math.max(heroDef.fireRange * 1.2, MAP_CONFIG.flashlightDistance);
    const flashAngle = isOyekuVision ? MAP_CONFIG.flashlightAngle * 1.4 : MAP_CONFIG.flashlightAngle;
    const periphDist = MAP_CONFIG.peripheralVisionDistance;

    // Save context to draw dark shroud overlay
    ctx.save();

    // Pre-filter candidate walls near player
    const coneWalls = filterWallsNear(localPlayer.x, localPlayer.y, flashDist, walls);
    const periphWalls = filterWallsNear(localPlayer.x, localPlayer.y, periphDist, walls);

    // 1. Raycast the flashlight cone polygon (optimized 40 rays)
    const numRays = 40;
    const halfAngle = flashAngle / 2;
    const startAngle = localPlayer.angle - halfAngle;
    const stepAngle = flashAngle / (numRays - 1);

    const conePoints: { x: number; y: number }[] = [];
    for (let i = 0; i < numRays; i++) {
      const ang = startAngle + i * stepAngle;
      const hit = castRay(localPlayer.x, localPlayer.y, ang, flashDist, coneWalls);
      conePoints.push(hit);
    }

    // 2. Peripheral 360 circle rays
    const periphRays = 24;
    const periphPoints: { x: number; y: number }[] = [];
    for (let i = 0; i < periphRays; i++) {
      const ang = (i / periphRays) * Math.PI * 2;
      const hit = castRay(localPlayer.x, localPlayer.y, ang, periphDist, periphWalls);
      periphPoints.push(hit);
    }

    // Draw ambient darkness over visible screen
    // First, draw a soft flashlight cone beam on the ground (tactical aesthetic)
    const flashGrad = ctx.createRadialGradient(
      localPlayer.x, localPlayer.y, 10,
      localPlayer.x, localPlayer.y, flashDist
    );
    flashGrad.addColorStop(0, 'rgba(255, 255, 255, 0.18)');
    flashGrad.addColorStop(0.6, 'rgba(240, 249, 255, 0.08)');
    flashGrad.addColorStop(1, 'rgba(240, 249, 255, 0)');

    ctx.beginPath();
    ctx.moveTo(localPlayer.x, localPlayer.y);
    for (const pt of conePoints) {
      ctx.lineTo(pt.x, pt.y);
    }
    ctx.closePath();
    ctx.fillStyle = flashGrad;
    ctx.fill();

    // Peripheral ambient glow
    const periphGrad = ctx.createRadialGradient(
      localPlayer.x, localPlayer.y, 5,
      localPlayer.x, localPlayer.y, periphDist
    );
    periphGrad.addColorStop(0, 'rgba(255, 255, 255, 0.12)');
    periphGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');

    ctx.beginPath();
    ctx.arc(localPlayer.x, localPlayer.y, periphDist, 0, Math.PI * 2);
    ctx.fillStyle = periphGrad;
    ctx.fill();

    ctx.restore();
  }

  private drawSoundEchoes(ctx: CanvasRenderingContext2D, echoes: SoundEcho[], _now: number, localPlayerId: string) {
    const wallClockNow = Date.now();
    const left = this.cameraX - 100;
    const right = this.cameraX + this.canvas.width + 100;
    const top = this.cameraY - 100;
    const bottom = this.cameraY + this.canvas.height + 100;

    for (const echo of echoes) {
      if (echo.sourcePlayerId === localPlayerId) continue; // Don't show own echoes
      if (echo.x < left || echo.x > right || echo.y < top || echo.y > bottom) continue;
      const elapsed = wallClockNow - echo.timestamp;
      if (elapsed < 0 || elapsed > 1800) continue;

      const progress = Math.max(0, Math.min(1, elapsed / 1800)); // 0 to 1
      const alpha = (1 - progress) * 0.85;
      const radiusBase = typeof echo.radius === 'number' && Number.isFinite(echo.radius) && echo.radius > 0 ? echo.radius : 50;
      const currentRadius = Math.max(1, radiusBase * (0.3 + progress * 0.7));
      if (!Number.isFinite(currentRadius) || currentRadius <= 0) continue;

      ctx.save();
      ctx.lineWidth = 2.5;

      if (echo.type === 'gunfire') {
        // Red alarming gunfire echo ripple
        ctx.strokeStyle = `rgba(239, 68, 68, ${alpha})`;
        ctx.beginPath();
        ctx.arc(echo.x, echo.y, currentRadius, 0, Math.PI * 2);
        ctx.stroke();

        ctx.fillStyle = `rgba(239, 68, 68, ${alpha * 0.2})`;
        ctx.fill();

        // Acoustic icon
        ctx.fillStyle = `rgba(239, 68, 68, ${alpha})`;
        ctx.font = 'bold 12px monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('⚡ SHOTS', echo.x, echo.y);
      } else if (echo.type === 'footstep') {
        // Amber/Cyan footstep echo arcs
        ctx.strokeStyle = `rgba(251, 191, 36, ${alpha})`;
        ctx.beginPath();
        ctx.arc(echo.x, echo.y, currentRadius, 0, Math.PI * 2);
        ctx.stroke();

        // Footprint ripples
        ctx.fillStyle = `rgba(251, 191, 36, ${alpha * 0.9})`;
        ctx.beginPath();
        ctx.arc(echo.x, echo.y, 4, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Blue reload / ability ping
        ctx.strokeStyle = `rgba(56, 189, 248, ${alpha})`;
        ctx.beginPath();
        ctx.arc(echo.x, echo.y, currentRadius, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.restore();
    }
  }

  private drawBullets(ctx: CanvasRenderingContext2D, bullets: Bullet[]) {
    if (bullets.length === 0) return;
    const left = this.cameraX - 80;
    const right = this.cameraX + this.canvas.width + 80;
    const top = this.cameraY - 80;
    const bottom = this.cameraY + this.canvas.height + 80;

    for (const b of bullets) {
      if (b.x < left || b.x > right || b.y < top || b.y > bottom) continue;
      this.fx.drawBulletTrail(ctx, b);
    }
  }

  private drawPlayer(
    ctx: CanvasRenderingContext2D,
    p: PlayerState,
    isLocal: boolean,
    now: number,
    isShadowSilhouette: boolean = false,
    isTeammate: boolean = false,
    drawX?: number,
    drawY?: number,
    drawAngle?: number
  ) {
    const hero = HERO_DEFINITIONS[p.heroId] || HERO_DEFINITIONS.assault;
    const rad = MAP_CONFIG.playerRadius;
    const posX = drawX ?? p.x;
    const posY = drawY ?? p.y;
    const angle = drawAngle ?? p.angle;

    ctx.save();
    ctx.translate(posX, posY);

    // If teammate, render tactical squad marker
    if (isTeammate) {
      ctx.save();
      ctx.strokeStyle = '#4ade80';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.arc(0, 0, rad + 6, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // If enemy is in shadow / fog, render an acoustic thermal silhouette aura around them, but ALWAYS draw the full character model!
    if (isShadowSilhouette && !isLocal) {
      const pulse = Math.sin(now * 0.008 + p.x) * 0.25 + 0.6;
      ctx.save();
      ctx.strokeStyle = `rgba(239, 68, 68, ${pulse})`;
      ctx.fillStyle = 'rgba(239, 68, 68, 0.14)';
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 4]);

      // Outer acoustic wave ring
      ctx.beginPath();
      ctx.arc(0, 0, rad + 10, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fill();

      // Heading indicator
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(angle) * (rad + 14), Math.sin(angle) * (rad + 14));
      ctx.stroke();

      // Enemy label
      ctx.fillStyle = '#f87171';
      ctx.font = 'bold 9px monospace';
      ctx.textAlign = 'center';
      const label = p.isShooting ? '⚡ [FIRING]' : (Math.abs(p.vx) > 1 || Math.abs(p.vy) > 1) ? '» [MOVING]' : '[ENEMY]';
      ctx.fillText(label, 0, -rad - 12);
      ctx.restore();
    }

    // 1. Draw Auto-Fire Cone (Signature Bullet Echo feature!)
    this.drawAutoFireCone(ctx, p, hero, isLocal, now, angle);

    // 2. Active Special Ability Visuals
    if (p.abilityActive) {
      if (p.abilityActive.type === 'shield') {
        this.fx.drawShield(ctx, angle, rad, now, isLocal);
      } else if (p.abilityActive.type === 'camo') {
        ctx.globalAlpha = isLocal ? 0.45 : 0.25;
      }
    }

    // 3. Dynamic Walking Leg Strides (Visible movement feedback!)
    const prev = this.playerPrevPos.get(p.id);
    let isMoving = Math.abs(p.vx) > 0.5 || Math.abs(p.vy) > 0.5;
    if (prev) {
      const movedDist = Math.hypot(p.x - prev.x, p.y - prev.y);
      if (movedDist > 0.2) {
        isMoving = true;
        prev.lastMove = now;
      } else if (now - prev.lastMove < 250) {
        // Sustain walk cycle between network update ticks
        isMoving = true;
      }
      prev.x = p.x;
      prev.y = p.y;
    } else {
      this.playerPrevPos.set(p.id, { x: p.x, y: p.y, lastMove: isMoving ? now : 0 });
    }

    const strideFreq = 0.016;
    const stride = isMoving ? Math.sin(now * strideFreq) * 9 : 0;

    ctx.save();
    ctx.rotate(angle);

    // 4. Custom Warrior Sprite (Legs, Torso, Gear, Weapon, Headgear & Muzzle Flash)
    const kick = Math.max(this.fx.getRecoil(p.id), p.isShooting ? 1.5 : 0);
    ctx.translate(-kick * 0.3, 0);
    drawOperative(ctx, p.heroId, {
      rad,
      stride,
      recoil: -kick,
      now,
      isShooting: p.isShooting,
      isDemonic: p.isDemonic,
      skinId: p.skinId,
    });
    ctx.translate(kick * 0.3, 0);

    if (p.paralyzedUntil && p.paralyzedUntil > Date.now()) {
      ctx.save();
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.arc(0, 0, rad + 8, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    this.drawSkinOverlay(ctx, p, rad);

    // Local player tactical ring
    if (isLocal) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, rad + 4, 0, Math.PI * 2);
      ctx.stroke();

      // Directional aim arrow
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.moveTo(rad + 7, 0);
      ctx.lineTo(rad + 2, -4);
      ctx.lineTo(rad + 2, 4);
      ctx.closePath();
      ctx.fill();
    }

    ctx.restore(); // restore rotation

    // 5. Status Bars Above Player (HP & Armor)
    const barW = 46;
    const barH = 5;
    const barY = -rad - 22;

    // HP Background
    ctx.fillStyle = 'rgba(0, 0, 0, 0.75)';
    ctx.fillRect(-barW / 2 - 1, barY - 1, barW + 2, barH + 2);

    // HP Bar
    const hpRatio = Math.max(0, p.hp / p.maxHp);
    ctx.fillStyle = hpRatio > 0.5 ? '#22c55e' : hpRatio > 0.25 ? '#eab308' : '#ef4444';
    ctx.fillRect(-barW / 2, barY, barW * hpRatio, barH);

    // Armor Bar
    if (p.maxArmor > 0) {
      const armorRatio = Math.max(0, p.armor / p.maxArmor);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.75)';
      ctx.fillRect(-barW / 2 - 1, barY - 6, barW + 2, 4);

      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(-barW / 2, barY - 5, barW * armorRatio, 3);
    }

    // Status / Name Label (never show [BOT] prefix!)
    if (p.isReloading) {
      ctx.fillStyle = '#fbbf24';
      ctx.font = 'bold 9px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('RELOADING...', 0, barY - 10);
    } else {
      ctx.fillStyle = isLocal ? '#38bdf8' : isTeammate ? '#4ade80' : p.team ? getTeamColorHex(p.team) : '#f87171';
      ctx.font = isLocal ? 'bold 11px sans-serif' : '10px sans-serif';
      ctx.textAlign = 'center';
      const teamTag = p.team ? `[${p.team.toUpperCase()}] ` : '';
      const displayName = `${teamTag}${p.name}`;
      const labelY = barY - (p.maxArmor > 0 ? 10 : 8);
      ctx.fillText(displayName, 0, labelY);
      this.drawRankTag(ctx, p, displayName, labelY);
    }

    // 6. High-Value Bounty Target Overhead Indicator
    if (p.hasBounty && p.bountyReward) {
      const pulse = Math.sin(now * 0.008) * 0.25 + 0.75;
      const bountyY = barY - (p.maxArmor > 0 ? 25 : 22);

      ctx.save();
      // Tactical background pill
      ctx.fillStyle = 'rgba(15, 23, 42, 0.94)';
      ctx.strokeStyle = `rgba(245, 158, 11, ${pulse})`;
      ctx.lineWidth = 2;

      const tagText = `👑 WANTED: ${p.bountyReward} GOLD`;
      ctx.font = 'bold 9px monospace';
      const textMetrics = ctx.measureText(tagText);
      const pillW = textMetrics.width + 16;
      const pillH = 16;

      ctx.beginPath();
      ctx.roundRect(-pillW / 2, bountyY - pillH / 2, pillW, pillH, 4);
      ctx.fill();
      ctx.stroke();

      // Text
      ctx.fillStyle = '#fbbf24';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(tagText, 0, bountyY);
      ctx.restore();

      // Golden targeting reticle around the bounty character
      ctx.save();
      ctx.strokeStyle = `rgba(245, 158, 11, ${pulse * 0.8})`;
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.arc(0, 0, rad + 10, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();
  }

  private drawAutoFireCone(
    ctx: CanvasRenderingContext2D,
    p: PlayerState,
    hero: typeof HERO_DEFINITIONS[HeroId],
    isLocal: boolean,
    now: number,
    aimAngle?: number
  ) {
    const range = hero.fireRange;
    const halfAngle = hero.fireAngle / 2;
    const curAngle = aimAngle ?? p.angle;
    const startAngle = curAngle - halfAngle;
    const endAngle = curAngle + halfAngle;

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, range, startAngle, endAngle);
    ctx.closePath();

    if (p.isShooting && p.targetPlayerId) {
      // TARGET ACQUIRED: Pulse bright red and lock on!
      const pulse = Math.sin(now * 0.02) * 0.1 + 0.25;
      ctx.fillStyle = `rgba(239, 68, 68, ${pulse})`;
      ctx.fill();

      ctx.strokeStyle = 'rgba(239, 68, 68, 0.9)';
      ctx.lineWidth = 2.5;
      ctx.stroke();

      // Range indicator arc line
      ctx.strokeStyle = '#f87171';
      ctx.beginPath();
      ctx.arc(0, 0, range, startAngle, endAngle);
      ctx.stroke();
    } else {
      // Passive search cone
      const alpha = isLocal ? 0.08 : 0.03;
      ctx.fillStyle = isLocal ? `rgba(56, 189, 248, ${alpha})` : 'rgba(255, 255, 255, 0.02)';
      ctx.fill();

      ctx.strokeStyle = isLocal ? 'rgba(56, 189, 248, 0.45)' : 'rgba(255, 255, 255, 0.15)';
      ctx.lineWidth = 1.2;
      ctx.setLineDash([4, 4]);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Delineate Clear Firing Range and Projectile Speed for local player
    if (isLocal) {
      const midAngle = p.angle;
      const textX = Math.cos(midAngle) * (range + 14);
      const textY = Math.sin(midAngle) * (range + 14);

      ctx.fillStyle = p.isShooting ? '#f87171' : '#38bdf8';
      ctx.font = 'bold 9px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${range}px • ${hero.bulletSpeed}px/s`, textX, textY);
    }

    ctx.restore();
  }

  private drawOffscreenThreats(
    ctx: CanvasRenderingContext2D,
    threats: { p: PlayerState; angle: number; dist: number }[],
    screenW: number,
    screenH: number
  ) {
    const margin = 28;
    const centerX = screenW / 2;
    const centerY = screenH / 2;

    for (const t of threats) {
      // Calculate intersection of angle with screen boundary rectangle
      const cos = Math.cos(t.angle);
      const sin = Math.sin(t.angle);

      let edgeX = centerX;
      let edgeY = centerY;

      if (Math.abs(cos) * centerY > Math.abs(sin) * centerX) {
        // Intersects left or right edge
        edgeX = cos > 0 ? screenW - margin : margin;
        edgeY = centerY + (sin / Math.abs(cos)) * (centerX - margin);
      } else {
        // Intersects top or bottom edge
        edgeY = sin > 0 ? screenH - margin : margin;
        edgeX = centerX + (cos / Math.abs(sin)) * (centerY - margin);
      }

      ctx.save();
      ctx.translate(edgeX, edgeY);
      ctx.rotate(t.angle);

      // Red Threat Chevron Arrow
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.moveTo(10, 0);
      ctx.lineTo(-8, -7);
      ctx.lineTo(-4, 0);
      ctx.lineTo(-8, 7);
      ctx.closePath();
      ctx.fill();

      ctx.restore();

      // Distance tag
      ctx.save();
      ctx.translate(edgeX, edgeY);
      ctx.fillStyle = '#f87171';
      ctx.font = 'bold 9px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(`${Math.round(t.dist / 20)}m`, 0, 16);
      ctx.restore();
    }
  }

  private updateAndDrawParticles(ctx: CanvasRenderingContext2D, dt: number) {
    if (this.particles.length === 0) return;
    const left = this.cameraX - 40;
    const right = this.cameraX + this.canvas.width + 40;
    const top = this.cameraY - 40;
    const bottom = this.cameraY + this.canvas.height + 40;

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= p.decay;
      p.alpha = Math.max(0, p.life);

      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }

      if (p.x < left || p.x > right || p.y < top || p.y > bottom) {
        continue;
      }

      ctx.globalAlpha = p.alpha;
      ctx.fillStyle = p.color;
      if (p.size > 0 && Number.isFinite(p.size)) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }

  private drawFloatingTexts(ctx: CanvasRenderingContext2D, now: number) {
    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const ft = this.floatingTexts[i];
      const elapsed = now - ft.createdAt;
      if (elapsed > ft.life) {
        this.floatingTexts.splice(i, 1);
        continue;
      }

      const progress = elapsed / ft.life;
      const alpha = Math.max(0, 1 - progress * progress);
      const curY = ft.y - progress * 35; // float upwards
      const popScale = progress < 0.12 ? 1 + (0.12 - progress) * 2.5 : 1;

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = `900 ${Math.round(ft.size * popScale)}px ui-monospace, monospace`;
      ctx.textAlign = 'center';
      // Crisp outline without expensive canvas shadowBlur
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.85)';
      ctx.lineWidth = 3;
      ctx.strokeText(ft.text, ft.x, curY);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, curY);
      ctx.restore();
    }
  }

  private drawHitOverlay(ctx: CanvasRenderingContext2D, w: number, h: number, dt: number) {
    const dtMs = dt * 1000;
    this.hitFlashA = Math.max(0, this.hitFlashA - dtMs / 600);
    this.hitMarkerLife = Math.max(0, this.hitMarkerLife - dtMs);

    if (this.hitFlashA > 0) {
      ctx.save();
      ctx.globalAlpha = this.hitFlashA;
      ctx.fillStyle = this.hitFlashColor;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }

    if (this.hitMarkerLife > 0) {
      const cx = w / 2;
      const cy = h / 2;
      const spread = 6 + (this.hitMarkerLife / 260) * 6;
      const len = this.hitMarkerKill ? 11 : 7;
      ctx.save();
      ctx.strokeStyle = this.hitMarkerKill ? '#ef4444' : '#ffffff';
      ctx.lineWidth = this.hitMarkerKill ? 3 : 2;
      ctx.beginPath();
      for (const [sx, sy] of [
        [-1, -1],
        [1, -1],
        [-1, 1],
        [1, 1],
      ]) {
        ctx.moveTo(cx + sx * spread, cy + sy * spread);
        ctx.lineTo(cx + sx * (spread + len), cy + sy * (spread + len));
      }
      ctx.stroke();
      ctx.restore();
    }
  }


  private drawSkinOverlay(ctx: CanvasRenderingContext2D, p: PlayerState, rad: number) {
    if (!p.skinId || p.skinId === 'standard_issue') return;
    const skin = getCosmeticDef(p.skinId);
    if (!skin) return;

    ctx.save();
    // Shoulder sash / regalia trim in operative-local coordinates
    ctx.strokeStyle = skin.color;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(0, 0, rad * 0.72, -Math.PI * 0.78, Math.PI * 0.78);
    ctx.stroke();

    // Accent trim band
    ctx.strokeStyle = skin.accent;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(0, 0, rad * 0.54, -Math.PI * 0.65, -Math.PI * 0.18);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, rad * 0.54, Math.PI * 0.18, Math.PI * 0.65);
    ctx.stroke();

    if (skin.rarity === 'legendary' || skin.rarity === 'epic') {
      ctx.strokeStyle = `${skin.accent}66`;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(0, 0, rad + 1.5, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawRankTag(ctx: CanvasRenderingContext2D, p: PlayerState, displayName: string, labelY: number) {
    if (!p.rankTier && !p.emblemId) return;
    const tier = getRankTier(p.rankTier || 'omo_ogun');
    const emblem = p.emblemId ? getCosmeticDef(p.emblemId) : undefined;
    const pattern = emblem?.oduPattern || tier.oduPattern;
    const nameWidth = ctx.measureText(displayName).width;
    const tagX = -nameWidth / 2 - 11;
    const tagY = labelY - 4;

    ctx.save();
    // Tiny rank crest pip + mini Odù bars
    ctx.fillStyle = 'rgba(2, 6, 23, 0.82)';
    ctx.strokeStyle = tier.color;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(tagX - 5, tagY - 5, 10, 10, 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = emblem?.color || tier.color;
    const cols = [-2.2, 1.2];
    for (let row = 0; row < 4; row++) {
      const ch = pattern[row] || '1';
      const ry = tagY - 3.2 + row * 1.9;
      for (const cx of cols) {
        if (ch === '1') {
          ctx.fillRect(tagX + cx - 0.8, ry, 2.2, 1.1);
        } else {
          ctx.fillRect(tagX + cx - 0.8, ry, 0.9, 1.1);
          ctx.fillRect(tagX + cx + 0.5, ry, 0.9, 1.1);
        }
      }
    }
    ctx.restore();
  }
}
