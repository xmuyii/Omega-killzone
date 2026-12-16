import http from 'http';
import crypto from 'crypto';
import { WebSocketServer, WebSocket } from 'ws';
import {
  ActiveGrenade,
  Bullet,
  Bush,
  EffectId,
  GameMode,
  GameWorldState,
  HeroId,
  KillEvent,
  MapId,
  Pickup,
  PlayerState,
  SafeZoneState,
  SoundEcho,
  TeamId,
  Turret,
  Wall,
  WeaponId,
} from '../src/types/game';
import { HERO_DEFINITIONS, MAP_CONFIG, DEFAULT_PISTOL_STATS } from '../src/game/constants';
import { generateMap } from '../src/game/mapData';
import { CUSTOM_WEAPONS, SPECIAL_EFFECTS, TURRET_CONFIG } from '../src/game/loadoutData';
import { resolveWallCollision, hasLineOfSight, angleDiff } from '../src/game/raycast';
import { resolveSectorMmoInfo } from '../src/game/sectorData';
import { selectTacticalSpawn } from '../src/game/spawnUtils';
import {
  ScoreTracker,
  HEADSHOT_RADIUS,
  HEADSHOT_DAMAGE_MULT,
  HEADSHOT_MIN_DAMAGE,
  closestApproach,
  firstWallHit,
} from '../src/game/combat';
import {
  isValidSkinId,
  isValidTrailId,
  defaultSkinId,
  skinArchetypeForHero,
  randomBotSkin,
} from '../src/game/progression';

const WAITING_LIST_DURATION_MS = 60_000; // 1 minute waiting list window
const MAX_ROOM_PLAYERS = 6;
const TICK_RATE_MS = 40; // 25Hz server-authoritative loop

const AI_BOT_NAMES = [
  'Viper_99',
  'GhostSniper',
  'Kodiak_Ops',
  'Shadow_X',
  'ZeroTrace',
  'DeadShot_Pro',
  'Havoc_Elite',
  'CyberWolf',
  'Talon_Actual',
  'GrimReaper_7',
  'SilentEcho',
  'PulseFire',
  'Frostbite',
  'NovaStrike',
  'IronClad_9',
  'VoidRunner',
];

const HERO_POOL: HeroId[] = ['sniper', 'shotgun', 'assault', 'marksman'];

export interface WaitingOperative {
  id: string;
  name: string;
  heroId: HeroId;
  team?: TeamId;
  weaponId: WeaponId;
  effectId: EffectId;
  turretCount: number;
  skinId?: string;
  trailId?: string;
  joinedAt: number;
}

interface ClientConn {
  ws: WebSocket;
  playerId: string;
  roomId: string | null;
}

class SharedMatchRoom {
  public readonly id: string;
  public gameMode: GameMode;
  public mapId: MapId;
  public status: 'waiting' | 'playing' | 'ended' = 'waiting';
  public waitEndsAt: number;
  public waitingPlayers: Map<string, WaitingOperative> = new Map();
  public sockets: Map<string, WebSocket> = new Map();

  // Active simulation state
  public walls: Wall[] = [];
  public bushes: Bush[] = [];
  public pickups: Pickup[] = [];
  public spawnPoints: { x: number; y: number }[] = [];
  public players: Record<string, PlayerState> = {};
  public bullets: Bullet[] = [];
  public turrets: Turret[] = [];
  public grenades: ActiveGrenade[] = [];
  public soundEchoes: SoundEcho[] = [];
  public recentKills: KillEvent[] = [];
  public teamScores: { alpha: number; bravo: number } = { alpha: 0, bravo: 0 };
  public safeZone?: SafeZoneState;
  public matchWinner: string = '';

  private botIds: Set<string> = new Set();
  private playerInputs: Map<string, { moveX: number; moveY: number; angle: number; isSprint: boolean }> = new Map();
  private nextShootTimes: Record<string, number> = {};
  private nextBotAiTick: number = 0;
  private matchStartedAt: number = 0;
  private matchDurationMs: number;
  private scoring = new ScoreTracker();
  private boostExpirations: Record<string, { speedEndsAt?: number; damageEndsAt?: number }> = {};
  private pendingExplosions: Array<{
    x: number;
    y: number;
    radius: number;
    damage: number;
    attackerId: string;
    detonateAt: number;
  }> = [];
  private lastWaitBroadcastAt: number = 0;

  constructor(id: string, gameMode: GameMode, mapId: MapId) {
    this.id = id;
    this.gameMode = gameMode;
    this.mapId = mapId;
    this.waitEndsAt = Date.now() + WAITING_LIST_DURATION_MS;
    this.matchDurationMs =
      gameMode === 'tdm' ? 180_000 : gameMode === 'br' ? 240_000 : gameMode === 'training' ? 180_000 : 150_000;
  }

  public addWaitingPlayer(ws: WebSocket, op: WaitingOperative) {
    if (this.waitingPlayers.size === 0 && this.status === 'waiting') {
      this.waitEndsAt = Date.now() + WAITING_LIST_DURATION_MS;
    }

    if (this.gameMode === 'tdm' && !op.team) {
      const alphaCount = Array.from(this.waitingPlayers.values()).filter((p) => p.team === 'alpha').length;
      const bravoCount = Array.from(this.waitingPlayers.values()).filter((p) => p.team === 'bravo').length;
      op.team = alphaCount <= bravoCount ? 'alpha' : 'bravo';
    }

    this.sockets.set(op.id, ws);
    this.waitingPlayers.set(op.id, op);

    if (this.status === 'playing') {
      // Hot-join into active match at a safe distant / team-opposite spawn
      this.spawnHumanInActiveMatch(op);
      this.sendToPlayer(op.id, {
        type: 'match_started',
        playerId: op.id,
        roomId: this.id,
        mapId: this.mapId,
        gameMode: this.gameMode,
        walls: this.walls,
        bushes: this.bushes,
        world: this.getWorldState(),
      });
    } else {
      this.broadcastWaitingRoom(true);
    }
  }

  public updateWaitingPreferences(playerId: string, heroId?: HeroId, team?: TeamId) {
    const op = this.waitingPlayers.get(playerId);
    if (!op) return;
    if (heroId && HERO_DEFINITIONS[heroId]) {
      op.heroId = heroId;
    }
    if (this.gameMode === 'tdm' && (team === 'alpha' || team === 'bravo')) {
      op.team = team;
    }
    if (this.status === 'waiting') {
      this.broadcastWaitingRoom(true);
    } else if (this.status === 'playing') {
      this.selectHeroInMatch(playerId, op.heroId);
    }
  }

  public removePlayer(playerId: string) {
    this.sockets.delete(playerId);
    this.waitingPlayers.delete(playerId);
    this.playerInputs.delete(playerId);
    if (this.players[playerId]) {
      delete this.players[playerId];
    }
    if (this.status === 'waiting') {
      this.broadcastWaitingRoom(true);
    }
  }

  public getHumanCount(): number {
    return this.sockets.size;
  }

  public broadcast(payload: unknown) {
    const raw = JSON.stringify(payload);
    for (const ws of this.sockets.values()) {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(raw);
      }
    }
  }

  public sendToPlayer(playerId: string, payload: unknown) {
    const ws = this.sockets.get(playerId);
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }

  public broadcastWaitingRoom(force: boolean = false) {
    if (this.status !== 'waiting') return;
    const now = Date.now();
    if (!force && now - this.lastWaitBroadcastAt < 900) return;
    this.lastWaitBroadcastAt = now;

    const secondsRemaining = Math.max(0, Math.ceil((this.waitEndsAt - now) / 1000));
    this.broadcast({
      type: 'waiting_room_update',
      roomId: this.id,
      gameMode: this.gameMode,
      mapId: this.mapId,
      status: this.status,
      waitEndsAt: this.waitEndsAt,
      secondsRemaining,
      maxPlayers: MAX_ROOM_PLAYERS,
      players: Array.from(this.waitingPlayers.values()).map((p) => ({
        id: p.id,
        name: p.name,
        heroId: p.heroId,
        team: p.team,
        joinedAt: p.joinedAt,
      })),
    });
  }

  public startMatchNow() {
    if (this.status !== 'waiting' || this.waitingPlayers.size === 0) return;

    this.status = 'playing';
    const map = generateMap(this.mapId);
    this.walls = map.walls;
    this.bushes = map.bushes;
    this.pickups = map.pickups.map((p) => ({ ...p }));
    this.spawnPoints = map.spawnPoints;
    this.matchStartedAt = Date.now();
    this.matchWinner = '';
    this.teamScores = { alpha: 0, bravo: 0 };
    this.bullets = [];
    this.turrets = [];
    this.grenades = [];
    this.soundEchoes = [];
    this.recentKills = [];
    this.players = {};
    this.botIds.clear();
    this.nextShootTimes = {};
    this.scoring.reset();
    this.boostExpirations = {};
    this.pendingExplosions = [];

    if (this.gameMode === 'br') {
      this.safeZone = {
        centerX: MAP_CONFIG.width / 2,
        centerY: MAP_CONFIG.height / 2,
        radius: 1350,
        targetRadius: 1350,
        shrinkSpeed: 28,
        phase: 1,
        maxPhases: 5,
        nextShrinkTime: Date.now() + 18000,
        isShrinking: false,
        dps: 15,
      };
    } else {
      this.safeZone = undefined;
    }

    // 1. Spawn all human players cleanly separated / opposite sides in TDM
    for (const op of this.waitingPlayers.values()) {
      this.spawnHumanInActiveMatch(op);
    }

    // 2. Backfill empty slots with AI bots up to MAX_ROOM_PLAYERS (balanced teams in TDM)
    const botsNeeded = Math.max(0, MAX_ROOM_PLAYERS - this.waitingPlayers.size);
    if (botsNeeded > 0) {
      this.spawnBots(botsNeeded);
    }

    // 3. Notify all joined players that the arena has deployed
    const snapshot = this.getWorldState();
    for (const op of this.waitingPlayers.values()) {
      this.sendToPlayer(op.id, {
        type: 'match_started',
        playerId: op.id,
        roomId: this.id,
        mapId: this.mapId,
        gameMode: this.gameMode,
        walls: this.walls,
        bushes: this.bushes,
        world: snapshot,
      });
    }
  }

  private spawnHumanInActiveMatch(op: WaitingOperative) {
    const hero = HERO_DEFINITIONS[op.heroId] || HERO_DEFINITIONS.assault;
    const customWeapon = CUSTOM_WEAPONS[op.weaponId] || null;
    const maxAmmo = customWeapon ? customWeapon.maxAmmo : hero.maxAmmo;
    let assignedTeam: TeamId | undefined = undefined;
    if (this.gameMode === 'tdm') {
      const alphaCount = Object.values(this.players).filter((p) => p.team === 'alpha').length;
      const bravoCount = Object.values(this.players).filter((p) => p.team === 'bravo').length;
      assignedTeam = op.team || (alphaCount <= bravoCount ? 'alpha' : 'bravo');
    }

    const spawn = selectTacticalSpawn({
      spawnPoints: this.spawnPoints,
      walls: this.walls,
      existingPlayers: Object.values(this.players),
      gameMode: this.gameMode,
      team: assignedTeam,
    });

    this.players[op.id] = {
      id: op.id,
      name: op.name,
      heroId: hero.id,
      team: assignedTeam,
      x: spawn.x,
      y: spawn.y,
      angle: spawn.angle,
      vx: 0,
      vy: 0,
      hp: hero.maxHp,
      maxHp: hero.maxHp,
      armor: hero.maxArmor,
      maxArmor: hero.maxArmor,
      ammo: maxAmmo,
      maxAmmo,
      isReloading: false,
      reloadEndsAt: 0,
      score: 0,
      kills: 0,
      assists: 0,
      deaths: 0,
      isAlive: true,
      respawnAt: 0,
      isBot: false,
      isShooting: false,
      targetPlayerId: null,
      abilityReadyAt: 0,
      abilityActive: null,
      isInBush: false,
      speedMultiplier: 1,
      damageMultiplier: 1,
      weaponId: op.weaponId,
      effectId: op.effectId,
      skinId: isValidSkinId(op.skinId, skinArchetypeForHero(hero.id))
        ? op.skinId
        : defaultSkinId(skinArchetypeForHero(hero.id)),
      trailId: isValidTrailId(op.trailId) ? op.trailId : 'none',
      turretInventory: op.turretCount,
      grenadeInventory: 2,
      isUsingPistol: false,
      primaryAmmo: maxAmmo,
      maxPrimaryAmmo: maxAmmo,
    };
  }

  private spawnBots(count: number) {
    const used = new Set(Object.values(this.players).map((p) => p.name.toLowerCase()));
    const shuffled = [...AI_BOT_NAMES].sort(() => Math.random() - 0.5);

    for (let i = 0; i < count; i++) {
      const botId = `bot-${i + 1}-${Math.random().toString(36).slice(2, 6)}`;
      const hId = HERO_POOL[i % HERO_POOL.length];
      const hero = HERO_DEFINITIONS[hId];
      const candidateName = shuffled.find((n) => !used.has(n.toLowerCase())) || `Operative_${100 + i}`;
      used.add(candidateName.toLowerCase());

      let botTeam: TeamId | undefined;
      if (this.gameMode === 'tdm') {
        const alphaCount = Object.values(this.players).filter((p) => p.team === 'alpha').length;
        const bravoCount = Object.values(this.players).filter((p) => p.team === 'bravo').length;
        botTeam = alphaCount <= bravoCount ? 'alpha' : 'bravo';
      }

      const spawn = selectTacticalSpawn({
        spawnPoints: this.spawnPoints,
        walls: this.walls,
        existingPlayers: Object.values(this.players),
        gameMode: this.gameMode,
        team: botTeam,
      });

      this.botIds.add(botId);
      this.players[botId] = {
        id: botId,
        name: candidateName,
        heroId: hId,
        team: botTeam,
        x: spawn.x,
        y: spawn.y,
        angle: spawn.angle,
        vx: 0,
        vy: 0,
        hp: hero.maxHp,
        maxHp: hero.maxHp,
        armor: hero.maxArmor,
        maxArmor: hero.maxArmor,
        ammo: hero.maxAmmo,
        maxAmmo: hero.maxAmmo,
        isReloading: false,
        reloadEndsAt: 0,
        score: 0,
        kills: 0,
        assists: 0,
        deaths: 0,
        isAlive: true,
        respawnAt: 0,
        isBot: true,
        isShooting: false,
        targetPlayerId: null,
        abilityReadyAt: 0,
        abilityActive: null,
        isInBush: false,
        speedMultiplier: 1,
        damageMultiplier: 1,
        skinId: randomBotSkin(hId),
        trailId: 'none',
      };
    }
  }

  public setInput(playerId: string, moveX: number, moveY: number, angle: number, isSprint: boolean) {
    if (this.status !== 'playing') return;
    this.playerInputs.set(playerId, {
      moveX: Number.isFinite(moveX) ? Math.max(-1, Math.min(1, moveX)) : 0,
      moveY: Number.isFinite(moveY) ? Math.max(-1, Math.min(1, moveY)) : 0,
      angle: Number.isFinite(angle) ? angle : 0,
      isSprint: Boolean(isSprint),
    });
  }

  public selectHeroInMatch(playerId: string, heroId: HeroId) {
    const p = this.players[playerId];
    const hero = HERO_DEFINITIONS[heroId];
    if (!p || !hero) return;
    p.heroId = heroId;
    p.maxHp = hero.maxHp;
    p.hp = Math.min(p.hp > 0 ? p.hp : hero.maxHp, hero.maxHp);
    p.maxArmor = hero.maxArmor;
    p.armor = Math.min(p.armor, hero.maxArmor);
    const customWeapon = p.weaponId && CUSTOM_WEAPONS[p.weaponId] ? CUSTOM_WEAPONS[p.weaponId] : null;
    p.maxAmmo = customWeapon ? customWeapon.maxAmmo : hero.maxAmmo;
    p.ammo = p.maxAmmo;
    p.isUsingPistol = false;
    p.isReloading = false;
    p.abilityActive = null;
  }

  public useAbility(playerId: string) {
    if (this.status !== 'playing') return;
    const p = this.players[playerId];
    if (!p || !p.isAlive) return;
    const now = Date.now();
    if (now < p.abilityReadyAt) return;

    const hero = HERO_DEFINITIONS[p.heroId];
    p.abilityReadyAt = now + hero.abilityCooldown * 1000;

    if (hero.id === 'titan' || hero.id === 'bastion' || hero.id === 'marksman') {
      p.abilityActive = { type: 'shield', endsAt: now + hero.abilityDuration * 1000 };
    } else if (hero.id === 'stalker' || hero.id === 'assault') {
      p.abilityActive = { type: 'camo', endsAt: now + hero.abilityDuration * 1000 };
      p.hp = Math.min(p.maxHp, p.hp + 140);
    } else if (hero.id === 'valkyrie' || hero.id === 'raven' || hero.id === 'mirage' || hero.id === 'sniper') {
      p.abilityActive = { type: 'scan', endsAt: now + hero.abilityDuration * 1000 };
    } else if (hero.id === 'sparkle' || hero.id === 'shotgun') {
      const gx = p.x + Math.cos(p.angle) * 220;
      const gy = p.y + Math.sin(p.angle) * 220;
      this.pendingExplosions.push({
        x: gx,
        y: gy,
        radius: 150,
        damage: 340,
        attackerId: p.id,
        detonateAt: now + 950,
      });
    }

    this.soundEchoes.push({
      id: `echo-${Math.random().toString(36).slice(2)}`,
      x: p.x,
      y: p.y,
      type: 'ability',
      sourcePlayerId: p.id,
      timestamp: now,
      radius: 350,
    });
  }

  public reload(playerId: string) {
    if (this.status !== 'playing') return;
    const p = this.players[playerId];
    if (!p || !p.isAlive || p.isReloading) return;

    const hero = HERO_DEFINITIONS[p.heroId];
    const customWeapon = p.weaponId && CUSTOM_WEAPONS[p.weaponId] ? CUSTOM_WEAPONS[p.weaponId] : null;
    const maxAmmo = p.isUsingPistol ? DEFAULT_PISTOL_STATS.maxAmmo : customWeapon ? customWeapon.maxAmmo : hero.maxAmmo;
    const reloadTime = p.isUsingPistol ? DEFAULT_PISTOL_STATS.reloadTime : customWeapon ? customWeapon.reloadTime : hero.reloadTime;
    if (p.ammo >= maxAmmo) return;

    p.isReloading = true;
    p.reloadEndsAt = Date.now() + reloadTime * 1000;
  }

  public deployTurret(playerId: string) {
    if (this.status !== 'playing') return;
    const p = this.players[playerId];
    if (!p || !p.isAlive || (p.turretInventory || 0) <= 0) return;

    p.turretInventory = (p.turretInventory || 0) - 1;
    const dist = MAP_CONFIG.playerRadius + 28;
    const safePos = resolveWallCollision(p.x + Math.cos(p.angle) * dist, p.y + Math.sin(p.angle) * dist, 20, this.walls);

    this.turrets.push({
      id: `turret-${Math.random().toString(36).slice(2, 8)}`,
      ownerId: p.id,
      ownerName: p.name,
      team: p.team,
      x: safePos.x,
      y: safePos.y,
      angle: p.angle,
      hp: TURRET_CONFIG.hp,
      maxHp: TURRET_CONFIG.hp,
      targetPlayerId: null,
      lastFiredAt: 0,
    });
  }

  public throwGrenade(playerId: string) {
    if (this.status !== 'playing') return;
    const p = this.players[playerId];
    if (!p || !p.isAlive || (p.grenadeInventory || 0) <= 0) return;

    p.grenadeInventory = (p.grenadeInventory || 0) - 1;
    this.grenades.push({
      id: `grenade-${Math.random().toString(36).slice(2, 8)}`,
      ownerId: p.id,
      ownerName: p.name,
      team: p.team,
      x: p.x + Math.cos(p.angle) * (MAP_CONFIG.playerRadius + 14),
      y: p.y + Math.sin(p.angle) * (MAP_CONFIG.playerRadius + 14),
      vx: Math.cos(p.angle) * 540,
      vy: Math.sin(p.angle) * 540,
      explodesAt: Date.now() + 1150,
      radius: 170,
      damage: 420,
    });
  }

  public tick(now: number, dt: number) {
    if (this.status === 'waiting') {
      if (this.waitingPlayers.size > 0 && now >= this.waitEndsAt) {
        this.startMatchNow();
      } else {
        this.broadcastWaitingRoom(false);
      }
      return;
    }

    if (this.status !== 'playing') return;

    // Apply latest human inputs with smooth acceleration/deceleration
    const accelBlend = 1 - Math.exp(-18 * dt);
    for (const [id, inp] of this.playerInputs.entries()) {
      const p = this.players[id];
      if (!p || !p.isAlive) continue;
      p.angle = inp.angle;
      const hero = HERO_DEFINITIONS[p.heroId];
      let speed = hero.speed * p.speedMultiplier;
      if (inp.isSprint) speed *= 1.15;
      if (p.isShooting) speed *= 0.65;
      const mag = Math.hypot(inp.moveX, inp.moveY);
      const targetVx = mag > 0.05 ? (inp.moveX / mag) * speed * Math.min(1, mag) : 0;
      const targetVy = mag > 0.05 ? (inp.moveY / mag) * speed * Math.min(1, mag) : 0;
      p.vx += (targetVx - p.vx) * accelBlend;
      p.vy += (targetVy - p.vy) * accelBlend;
      if (mag <= 0.05 && Math.hypot(p.vx, p.vy) < 4) {
        p.vx = 0;
        p.vy = 0;
      }
    }

    if (now >= this.nextBotAiTick) {
      this.updateBotAi(now);
      this.nextBotAiTick = now + 110;
    }

    for (let i = this.pendingExplosions.length - 1; i >= 0; i--) {
      const exp = this.pendingExplosions[i];
      if (now >= exp.detonateAt) {
        this.detonateExplosion(exp.x, exp.y, exp.radius, exp.damage, exp.attackerId);
        this.pendingExplosions.splice(i, 1);
      }
    }

    for (const id in this.players) {
      const p = this.players[id];
      const boosts = this.boostExpirations[id];
      if (boosts) {
        if (boosts.speedEndsAt && now >= boosts.speedEndsAt) {
          p.speedMultiplier = 1;
          boosts.speedEndsAt = undefined;
        }
        if (boosts.damageEndsAt && now >= boosts.damageEndsAt) {
          p.damageMultiplier = 1;
          boosts.damageEndsAt = undefined;
        }
      }

      if (!p.isAlive) {
        if (this.gameMode === 'br') {
          p.respawnAt = 0;
          continue;
        }
        if (p.respawnAt > 0 && now >= p.respawnAt) {
          const spawn = selectTacticalSpawn({
            spawnPoints: this.spawnPoints,
            walls: this.walls,
            existingPlayers: Object.values(this.players).filter((x) => x.id !== p.id),
            gameMode: this.gameMode,
            team: p.team,
          });
          const hero = HERO_DEFINITIONS[p.heroId];
          const customWeapon = p.weaponId && CUSTOM_WEAPONS[p.weaponId] ? CUSTOM_WEAPONS[p.weaponId] : null;
          p.x = spawn.x;
          p.y = spawn.y;
          p.angle = spawn.angle;
          p.hp = hero.maxHp;
          p.armor = hero.maxArmor;
          p.ammo = customWeapon ? customWeapon.maxAmmo : hero.maxAmmo;
          p.maxAmmo = p.ammo;
          p.isUsingPistol = false;
          p.isAlive = true;
          p.isReloading = false;
          p.respawnAt = 0;
          p.abilityActive = null;
        }
        continue;
      }

      if (p.abilityActive && now >= p.abilityActive.endsAt) p.abilityActive = null;

      if (p.isReloading && now >= p.reloadEndsAt) {
        const hero = HERO_DEFINITIONS[p.heroId];
        const customWeapon = p.weaponId && CUSTOM_WEAPONS[p.weaponId] ? CUSTOM_WEAPONS[p.weaponId] : null;
        p.ammo = p.isUsingPistol ? DEFAULT_PISTOL_STATS.maxAmmo : customWeapon ? customWeapon.maxAmmo : hero.maxAmmo;
        p.maxAmmo = p.ammo;
        p.isReloading = false;
      }

      if (p.vx !== 0 || p.vy !== 0) {
        const resolved = resolveWallCollision(p.x + p.vx * dt, p.y + p.vy * dt, MAP_CONFIG.playerRadius, this.walls);
        p.x = resolved.x;
        p.y = resolved.y;

        if ((!p.abilityActive || p.abilityActive.type !== 'camo') && Math.random() < 0.08) {
          this.soundEchoes.push({
            id: `echo-${Math.random().toString(36).slice(2)}`,
            x: p.x,
            y: p.y,
            type: 'footstep',
            sourcePlayerId: p.id,
            timestamp: now,
            radius: MAP_CONFIG.echoSoundRadius,
          });
        }
      }

      p.isInBush = this.bushes.some((b) => Math.hypot(p.x - b.x, p.y - b.y) <= b.radius);
    }

    this.updateAutoFire(now);
    this.updateBullets(dt);
    this.updateTurrets(dt, now);
    this.updateGrenades(dt, now);
    this.updateSafeZone(dt, now);
    this.updatePickups(now);

    this.soundEchoes = this.soundEchoes.filter((e) => now - e.timestamp < 1800);

    if (now >= this.matchStartedAt + this.matchDurationMs) {
      if (this.gameMode === 'tdm') {
        this.endMatch(this.teamScores.alpha >= this.teamScores.bravo ? 'Squad Alpha' : 'Squad Bravo');
      } else {
        const ranked = Object.values(this.players).sort((a, b) => b.score - a.score || b.kills - a.kills);
        this.endMatch(ranked[0]?.name || 'Match Concluded');
      }
      return;
    }

    this.broadcast({ type: 'world_update', world: this.getWorldState() });
  }

  private updateBotAi(now: number) {
    const aliveList = Object.values(this.players).filter((p) => p.isAlive);
    for (const bId of this.botIds) {
      const bot = this.players[bId];
      if (!bot || !bot.isAlive) continue;
      const hero = HERO_DEFINITIONS[bot.heroId];

      if (this.gameMode === 'br' && this.safeZone) {
        const distFromZone = Math.hypot(bot.x - this.safeZone.centerX, bot.y - this.safeZone.centerY);
        if (distFromZone > this.safeZone.radius * 0.88) {
          const toCenter = Math.atan2(this.safeZone.centerY - bot.y, this.safeZone.centerX - bot.x);
          bot.angle = toCenter;
          bot.vx = Math.cos(toCenter) * hero.speed;
          bot.vy = Math.sin(toCenter) * hero.speed;
          continue;
        }
      }

      let nearestTarget: PlayerState | null = null;
      let nearestDist = 99999;
      const detectRange = Math.min(820, Math.max(580, hero.fireRange * 1.45));

      for (const other of aliveList) {
        if (other.id === bot.id) continue;
        if (this.gameMode === 'tdm' && bot.team && other.team === bot.team) continue;
        const dist = Math.hypot(other.x - bot.x, other.y - bot.y);
        if (dist > detectRange) continue;
        const canSense = dist < 340 || hasLineOfSight(bot.x, bot.y, other.x, other.y, this.walls);
        if (canSense && dist < nearestDist) {
          nearestDist = dist;
          nearestTarget = other;
        }
      }

      if (nearestTarget) {
        const aimAngle = Math.atan2(nearestTarget.y - bot.y, nearestTarget.x - bot.x);
        bot.angle = aimAngle;
        const idealRange = hero.fireRange * 0.78;
        if (nearestDist > idealRange + 45) {
          bot.vx = Math.cos(aimAngle) * (hero.speed * 0.92);
          bot.vy = Math.sin(aimAngle) * (hero.speed * 0.92);
        } else if (nearestDist < idealRange - 55) {
          bot.vx = -Math.cos(aimAngle) * (hero.speed * 0.8);
          bot.vy = -Math.sin(aimAngle) * (hero.speed * 0.8);
        } else {
          const strafe = aimAngle + Math.PI / 2;
          bot.vx = Math.cos(strafe) * (hero.speed * 0.72);
          bot.vy = Math.sin(strafe) * (hero.speed * 0.72);
        }

        if (now > bot.abilityReadyAt && Math.random() < 0.09) {
          this.useAbility(bot.id);
        }
      } else if (Math.random() < 0.1 || (bot.vx === 0 && bot.vy === 0)) {
        const targetX = MAP_CONFIG.width / 2 + (Math.random() - 0.5) * 1400;
        const targetY = MAP_CONFIG.height / 2 + (Math.random() - 0.5) * 1400;
        const roamAngle = Math.atan2(targetY - bot.y, targetX - bot.x);
        bot.angle = roamAngle;
        bot.vx = Math.cos(roamAngle) * (hero.speed * 0.75);
        bot.vy = Math.sin(roamAngle) * (hero.speed * 0.75);
      }
    }
  }

  private updateAutoFire(now: number) {
    const alivePlayers = Object.values(this.players).filter((p) => p.isAlive);
    for (const shooter of alivePlayers) {
      const hero = HERO_DEFINITIONS[shooter.heroId];
      const customWeapon = shooter.weaponId && CUSTOM_WEAPONS[shooter.weaponId] ? CUSTOM_WEAPONS[shooter.weaponId] : null;
      const effectiveRange = customWeapon ? customWeapon.fireRange : hero.fireRange;
      const effectiveRate = customWeapon ? customWeapon.fireRate : hero.fireRate;

      let foundTarget: PlayerState | null = null;
      let closestTargetDist = effectiveRange;

      for (const target of alivePlayers) {
        if (target.id === shooter.id) continue;
        if (this.gameMode === 'tdm' && shooter.team && target.team === shooter.team) continue;

        const dx = target.x - shooter.x;
        const dy = target.y - shooter.y;
        const dist = Math.hypot(dx, dy);
        if (dist > effectiveRange) continue;

        const diff = Math.abs(angleDiff(Math.atan2(dy, dx), shooter.angle));
        if (diff > hero.fireAngle / 2) continue;

        if (!hasLineOfSight(shooter.x, shooter.y, target.x, target.y, this.walls)) continue;
        if (target.abilityActive?.type === 'camo' && dist > 75 && !target.isShooting) continue;
        if (target.isInBush && !shooter.isInBush && !target.isShooting) continue;

        if (dist < closestTargetDist) {
          closestTargetDist = dist;
          foundTarget = target;
        }
      }

      if (foundTarget) {
        shooter.isShooting = true;
        shooter.targetPlayerId = foundTarget.id;

        if (!shooter.isReloading && shooter.ammo > 0) {
          const nextShootTime = this.nextShootTimes[shooter.id] || 0;
          if (now >= nextShootTime) {
            this.fireWeapon(shooter, foundTarget, now);
            const rate = shooter.isUsingPistol ? DEFAULT_PISTOL_STATS.fireRate : effectiveRate;
            this.nextShootTimes[shooter.id] = now + (1 / rate) * 1000;
          }
        } else if (shooter.ammo <= 0 && !shooter.isReloading) {
          if (!shooter.isUsingPistol) {
            shooter.isUsingPistol = true;
            shooter.ammo = DEFAULT_PISTOL_STATS.maxAmmo;
            shooter.maxAmmo = DEFAULT_PISTOL_STATS.maxAmmo;
            shooter.isReloading = false;
          } else {
            this.reload(shooter.id);
          }
        }
      } else {
        shooter.isShooting = false;
        shooter.targetPlayerId = null;
      }
    }
  }

  private fireWeapon(shooter: PlayerState, target: PlayerState, now: number) {
    const hero = HERO_DEFINITIONS[shooter.heroId];
    const weapon = shooter.weaponId && CUSTOM_WEAPONS[shooter.weaponId] ? CUSTOM_WEAPONS[shooter.weaponId] : null;
    const effect = shooter.effectId && SPECIAL_EFFECTS[shooter.effectId] ? SPECIAL_EFFECTS[shooter.effectId] : null;
    if (shooter.ammo <= 0) return;
    shooter.ammo -= 1;

    if (shooter.abilityActive?.type === 'camo') shooter.abilityActive = null;

    this.soundEchoes.push({
      id: `echo-${Math.random().toString(36).slice(2)}`,
      x: shooter.x,
      y: shooter.y,
      type: 'gunfire',
      sourcePlayerId: shooter.id,
      timestamp: now,
      radius: MAP_CONFIG.echoSoundRadius * 1.3,
    });

    const baseAngle = Math.atan2(target.y - shooter.y, target.x - shooter.x);
    const isPistol = Boolean(shooter.isUsingPistol);
    const pellets = isPistol ? 1 : weapon ? weapon.pellets : hero.pellets || 1;
    const spreadAngle = isPistol ? DEFAULT_PISTOL_STATS.bulletSpread : weapon ? weapon.bulletSpread : hero.bulletSpread;
    const bulletSpeed = isPistol ? DEFAULT_PISTOL_STATS.bulletSpeed : weapon ? weapon.bulletSpeed : hero.bulletSpeed;
    const baseDamage = isPistol ? DEFAULT_PISTOL_STATS.bulletDamage : weapon ? weapon.damage : hero.bulletDamage;
    const bulletColor = isPistol ? DEFAULT_PISTOL_STATS.color : effect ? effect.color : weapon ? weapon.color : hero.color;
    const maxDist = (isPistol ? DEFAULT_PISTOL_STATS.fireRange : weapon ? weapon.fireRange : hero.fireRange) * 1.05;

    for (let i = 0; i < pellets; i++) {
      const bAngle = baseAngle + (Math.random() - 0.5) * spreadAngle * 2;
      this.bullets.push({
        id: `b-${Math.random().toString(36).slice(2, 8)}`,
        shooterId: shooter.id,
        x: shooter.x + Math.cos(bAngle) * (MAP_CONFIG.playerRadius + 14),
        y: shooter.y + Math.sin(bAngle) * (MAP_CONFIG.playerRadius + 14),
        vx: Math.cos(bAngle) * bulletSpeed,
        vy: Math.sin(bAngle) * bulletSpeed,
        damage: baseDamage * shooter.damageMultiplier,
        distanceTraveled: 0,
        maxDistance: maxDist,
        heroId: hero.id,
        color: bulletColor,
        effectColor: effect?.glowColor || effect?.color,
        isExplosive: hero.id === 'firefly',
      });
    }

    this.broadcast({
      type: 'shot_fx',
      shooterId: shooter.id,
      heroId: shooter.heroId,
      x: shooter.x,
      y: shooter.y,
      angle: baseAngle,
      color: bulletColor,
    });
  }

  private updateBullets(dt: number) {
    for (let i = this.bullets.length - 1; i >= 0; i--) {
      const b = this.bullets[i];
      const px = b.x;
      const py = b.y;
      const stepX = b.vx * dt;
      const stepY = b.vy * dt;
      b.x += stepX;
      b.y += stepY;
      b.distanceTraveled += Math.hypot(stepX, stepY);

      const shooter = this.players[b.shooterId];
      const tWall = firstWallHit(px, py, b.x, b.y, this.walls);
      let hitT = Number.POSITIVE_INFINITY;
      let hitTurretIdx = -1;
      let hitPlayer: PlayerState | null = null;
      let lateral = 0;

      for (let tIdx = this.turrets.length - 1; tIdx >= 0; tIdx--) {
        const t = this.turrets[tIdx];
        if (t.ownerId === b.shooterId) continue;
        if (this.gameMode === 'tdm' && shooter?.team && t.team === shooter.team) continue;
        const c = closestApproach(px, py, b.x, b.y, t.x, t.y);
        if (c.dist <= 26 && c.t < hitT) {
          hitT = c.t;
          hitTurretIdx = tIdx;
          hitPlayer = null;
        }
      }

      for (const pId in this.players) {
        const p = this.players[pId];
        if (!p.isAlive || p.id === b.shooterId) continue;
        if (this.gameMode === 'tdm' && shooter?.team && p.team === shooter.team) continue;
        const c = closestApproach(px, py, b.x, b.y, p.x, p.y);
        if (c.dist <= MAP_CONFIG.playerRadius + 4 && c.t < hitT) {
          hitT = c.t;
          hitTurretIdx = -1;
          hitPlayer = p;
          lateral = c.dist;
        }
      }

      if (tWall !== Number.POSITIVE_INFINITY && tWall <= hitT) {
        this.bullets.splice(i, 1);
        continue;
      }

      if (hitT !== Number.POSITIVE_INFINITY) {
        b.x = px + stepX * hitT;
        b.y = py + stepY * hitT;
      }

      if (hitTurretIdx >= 0) {
        const t = this.turrets[hitTurretIdx];
        t.hp -= b.damage;
        if (t.hp <= 0) {
          this.detonateExplosion(t.x, t.y, 70, 50, b.shooterId);
          this.turrets.splice(hitTurretIdx, 1);
        }
        this.bullets.splice(i, 1);
        continue;
      }

      if (hitPlayer) {
        const target: PlayerState = hitPlayer;
        if (target.abilityActive?.type === 'shield') {
          const bulletAngle = Math.atan2(b.vy, b.vx);
          if (Math.abs(angleDiff(bulletAngle + Math.PI, target.angle)) < Math.PI * 0.35) {
            this.broadcast({ type: 'shield_fx', victimId: target.id, x: b.x, y: b.y });
            this.bullets.splice(i, 1);
            continue;
          }
        }
        const isHeadshot =
          !b.id.startsWith('tb-') &&
          b.damage >= HEADSHOT_MIN_DAMAGE &&
          lateral <= HEADSHOT_RADIUS;
        if (isHeadshot) {
          this.scoring.recordHeadshot(b.shooterId);
        }
        this.damagePlayer(
          target,
          isHeadshot ? b.damage * HEADSHOT_DAMAGE_MULT : b.damage,
          b.shooterId,
          isHeadshot
        );
        this.bullets.splice(i, 1);
        continue;
      }

      if (b.distanceTraveled >= b.maxDistance) {
        this.bullets.splice(i, 1);
      }
    }
  }

  private detonateExplosion(x: number, y: number, radius: number, damage: number, attackerId: string) {
    this.broadcast({ type: 'explosion_fx', x, y });
    const attacker = this.players[attackerId];
    for (const pId in this.players) {
      const p = this.players[pId];
      if (!p.isAlive || p.id === attackerId) continue;
      if (this.gameMode === 'tdm' && attacker?.team && p.team === attacker.team) continue;
      const dist = Math.hypot(p.x - x, p.y - y);
      if (dist <= radius) this.damagePlayer(p, damage * (1 - (dist / radius) * 0.4), attackerId);
    }
  }

  private damagePlayer(
    victim: PlayerState,
    rawDamage: number,
    attackerId: string,
    isHeadshot: boolean = false
  ) {
    if (!victim.isAlive || victim.id === attackerId) return;
    const attacker = this.players[attackerId];
    if (this.gameMode === 'tdm' && attacker?.team && victim.team === attacker.team) return;

    const hadArmor = victim.armor > 0;
    let damage = Math.round(rawDamage);
    let absorbed = 0;
    if (victim.armor > 0) {
      absorbed = Math.min(victim.armor, Math.round(damage * 0.6));
      victim.armor -= absorbed;
      damage -= absorbed;
    }
    victim.hp -= damage;

    const willKill = victim.hp <= 0;
    const prevStreak = attacker ? attacker.killStreak ?? 0 : 0;

    this.broadcast({
      type: 'damage_fx',
      victimId: victim.id,
      attackerId,
      shooterId: attackerId,
      x: victim.x,
      y: victim.y,
      damage: Math.max(1, damage),
      isArmor: hadArmor,
      isHeadshot,
      isCrit: isHeadshot,
      isKill: willKill,
      killStreak: willKill ? prevStreak + 1 : prevStreak,
      weaponId: attacker?.weaponId,
    });

    if (attacker) {
      this.scoring.recordDamage(victim.id, attackerId, Math.max(1, damage + absorbed), Date.now());
    }

    if (victim.hp <= 0) this.handleElimination(victim, attacker, isHeadshot);
  }

  private handleElimination(victim: PlayerState, attacker?: PlayerState, isHeadshot: boolean = false) {
    const now = Date.now();
    victim.hp = 0;
    victim.isAlive = false;
    victim.deaths += 1;
    victim.isShooting = false;
    victim.targetPlayerId = null;

    if (this.gameMode === 'br') {
      victim.respawnAt = 0;
      victim.brPlacement = Object.values(this.players).filter((p) => p.isAlive).length + 1;
    } else {
      victim.respawnAt = now + 3500;
    }

    const result = this.scoring.resolveElimination(victim, attacker, this.players, {
      now,
      isHeadshot,
      gameMode: this.gameMode,
    });

    if (attacker) {
      attacker.killStreak = result.meta.killStreak;
      attacker.multiKillCount = result.meta.multiKill;
      if (this.gameMode === 'tdm' && attacker.team) {
        this.teamScores[attacker.team] = (this.teamScores[attacker.team] || 0) + 10;
      }
    }

    victim.killStreak = 0;
    victim.multiKillCount = 0;

    for (const a of result.assists) {
      const assister = this.players[a.assisterId];
      if (assister) {
        assister.assists = (assister.assists || 0) + 1;
      }
      if (this.gameMode === 'tdm' && a.assisterTeam) {
        this.teamScores[a.assisterTeam] = (this.teamScores[a.assisterTeam] || 0) + 5;
      }
      this.broadcast({ type: 'assist', assist: a });
    }
    for (const s of result.streaks) {
      this.broadcast({ type: 'streak', streak: s });
    }

    const killerHeroDef = attacker ? HERO_DEFINITIONS[attacker.heroId] : null;
    const killEvent: KillEvent = {
      killerId: attacker?.id || 'hazard-zone',
      killerName: attacker?.name || 'The Storm Zone',
      killerHero: attacker?.heroId || 'assault',
      killerTeam: attacker?.team,
      killerWeapon: killerHeroDef?.weaponName || 'Toxic Storm Hazard',
      killerHp: attacker ? Math.round(attacker.hp) : 0,
      killerMaxHp: killerHeroDef?.maxHp || 1000,
      killerArmor: attacker ? Math.round(attacker.armor) : 0,
      killerMaxArmor: killerHeroDef?.maxArmor || 500,
      distance: attacker ? Math.round(Math.hypot(attacker.x - victim.x, attacker.y - victim.y)) : 0,
      victimId: victim.id,
      victimName: victim.name,
      victimHero: victim.heroId,
      victimTeam: victim.team,
      killStreak: result.meta.killStreak,
      multiKill: result.meta.multiKill,
      isShutdown: result.meta.isShutdown,
      isHeadshot: result.meta.isHeadshot,
      isClutch: result.meta.isClutch,
      scoreAwarded: result.meta.scoreAwarded,
      xpAwarded: result.meta.xpAwarded,
      timestamp: now,
    };

    this.recentKills.unshift(killEvent);
    if (this.recentKills.length > 8) this.recentKills.pop();
    this.broadcast({ type: 'kill', kill: killEvent });

    if (this.gameMode === 'tdm') {
      if (this.teamScores.alpha >= 100) this.endMatch('Squad Alpha');
      else if (this.teamScores.bravo >= 100) this.endMatch('Squad Bravo');
    } else if (this.gameMode === 'br') {
      const aliveHumans = Object.values(this.players).filter((p) => p.isAlive && !p.isBot);
      const aliveAll = Object.values(this.players).filter((p) => p.isAlive);
      if (aliveAll.length <= 1 || aliveHumans.length === 0) {
        const winner = aliveAll[0];
        if (winner) {
          winner.brPlacement = 1;
          winner.score += 150;
        }
        this.endMatch(winner?.name || 'Arena Survivor');
      }
    }
  }

  private updateTurrets(dt: number, now: number) {
    const alivePlayers = Object.values(this.players).filter((p) => p.isAlive);
    for (let i = this.turrets.length - 1; i >= 0; i--) {
      const turret = this.turrets[i];
      if (turret.hp <= 0) {
        this.turrets.splice(i, 1);
        continue;
      }
      let nearestTarget: PlayerState | null = null;
      let nearestDist = TURRET_CONFIG.range;
      for (const p of alivePlayers) {
        if (p.id === turret.ownerId) continue;
        if (this.gameMode === 'tdm' && turret.team && p.team === turret.team) continue;
        const dist = Math.hypot(p.x - turret.x, p.y - turret.y);
        if (dist <= TURRET_CONFIG.range && hasLineOfSight(turret.x, turret.y, p.x, p.y, this.walls) && dist < nearestDist) {
          nearestDist = dist;
          nearestTarget = p;
        }
      }
      if (nearestTarget) {
        turret.targetPlayerId = nearestTarget.id;
        turret.angle = Math.atan2(nearestTarget.y - turret.y, nearestTarget.x - turret.x);
        if (now - turret.lastFiredAt >= 1000 / TURRET_CONFIG.fireRate) {
          turret.lastFiredAt = now;
          const bAngle = turret.angle + (Math.random() - 0.5) * 0.08;
          this.bullets.push({
            id: `tb-${Math.random().toString(36).slice(2, 8)}`,
            shooterId: turret.ownerId,
            x: turret.x + Math.cos(bAngle) * 24,
            y: turret.y + Math.sin(bAngle) * 24,
            vx: Math.cos(bAngle) * 880,
            vy: Math.sin(bAngle) * 880,
            damage: TURRET_CONFIG.damage,
            distanceTraveled: 0,
            maxDistance: TURRET_CONFIG.range,
            heroId: 'titan',
            color: '#f59e0b',
            effectColor: '#fbbf24',
          });
        }
      } else {
        turret.targetPlayerId = null;
        turret.angle += dt * 0.8;
      }
    }
  }

  private updateGrenades(dt: number, now: number) {
    for (let i = this.grenades.length - 1; i >= 0; i--) {
      const g = this.grenades[i];
      g.x += g.vx * dt;
      g.y += g.vy * dt;
      g.vx *= 0.94;
      g.vy *= 0.94;
      if (now >= g.explodesAt) {
        this.detonateExplosion(g.x, g.y, g.radius, g.damage, g.ownerId);
        this.grenades.splice(i, 1);
      }
    }
  }

  private updateSafeZone(dt: number, now: number) {
    if (this.gameMode !== 'br' || !this.safeZone) return;
    if (!this.safeZone.isShrinking && now >= this.safeZone.nextShrinkTime && this.safeZone.phase <= this.safeZone.maxPhases) {
      this.safeZone.isShrinking = true;
      const targetRadii = [1350, 950, 620, 360, 160, 60];
      this.safeZone.targetRadius = targetRadii[this.safeZone.phase] || 60;
    }
    if (this.safeZone.isShrinking) {
      if (this.safeZone.radius > this.safeZone.targetRadius) {
        this.safeZone.radius = Math.max(this.safeZone.targetRadius, this.safeZone.radius - this.safeZone.shrinkSpeed * dt);
      } else {
        this.safeZone.isShrinking = false;
        this.safeZone.phase += 1;
        this.safeZone.dps += 8;
        this.safeZone.nextShrinkTime = now + 18000;
      }
    }
    for (const pId in this.players) {
      const p = this.players[pId];
      if (!p.isAlive) continue;
      if (Math.hypot(p.x - this.safeZone.centerX, p.y - this.safeZone.centerY) > this.safeZone.radius) {
        p.hp -= this.safeZone.dps * dt;
        if (p.hp <= 0) this.handleElimination(p);
      }
    }
  }

  private updatePickups(now: number) {
    for (let idx = this.pickups.length - 1; idx >= 0; idx--) {
      const p = this.pickups[idx];
      if (p.respawnTime && now < p.respawnTime) continue;
      for (const pId in this.players) {
        const player = this.players[pId];
        if (!player.isAlive) continue;
        if (Math.hypot(player.x - p.x, player.y - p.y) > MAP_CONFIG.playerRadius + 16) continue;
        const hero = HERO_DEFINITIONS[player.heroId];
        const customWeapon = player.weaponId && CUSTOM_WEAPONS[player.weaponId] ? CUSTOM_WEAPONS[player.weaponId] : null;
        let picked = false;
        if (p.type === 'health' && player.hp < player.maxHp) {
          player.hp = Math.min(player.maxHp, player.hp + p.amount);
          picked = true;
        } else if (p.type === 'armor' && player.armor < player.maxArmor) {
          player.armor = Math.min(player.maxArmor, player.armor + p.amount);
          picked = true;
        } else if (p.type === 'ammo') {
          player.isUsingPistol = false;
          player.ammo = customWeapon ? customWeapon.maxAmmo : hero.maxAmmo;
          player.maxAmmo = player.ammo;
          player.isReloading = false;
          picked = true;
        } else if (p.type === 'turret') {
          player.turretInventory = Math.min(3, (player.turretInventory || 0) + (p.amount || 1));
          picked = true;
        } else if (p.type === 'grenade') {
          player.grenadeInventory = Math.min(4, (player.grenadeInventory || 0) + (p.amount || 2));
          picked = true;
        } else if (p.type === 'speed_boost') {
          player.speedMultiplier = 1.35;
          this.boostExpirations[pId] = { ...(this.boostExpirations[pId] || {}), speedEndsAt: now + 6000 };
          picked = true;
        } else if (p.type === 'damage_boost') {
          player.damageMultiplier = 1.3;
          this.boostExpirations[pId] = { ...(this.boostExpirations[pId] || {}), damageEndsAt: now + 6000 };
          picked = true;
        }
        if (picked) {
          p.respawnTime = now + 18000;
          break;
        }
      }
    }
  }

  public endMatch(winnerName: string) {
    if (this.status === 'ended') return;
    this.status = 'ended';
    this.matchWinner = winnerName;
    const durationSeconds = Math.max(1, Math.round((Date.now() - this.matchStartedAt) / 1000));

    for (const [playerId] of this.sockets.entries()) {
      const p = this.players[playerId];
      const isVictory = p
        ? (this.gameMode === 'tdm' && p.team && winnerName.toLowerCase().includes(p.team)) ||
          winnerName === p.name ||
          (this.gameMode === 'br' && p.brPlacement === 1)
        : false;
      const kills = p?.kills || 0;
      const assists = p?.assists || 0;
      const deaths = p?.deaths || 0;
      const score = p?.score || 0;
      const coinsAwarded = kills * 12 + assists * 6 + (isVictory ? 80 : 30);
      const xp = p
        ? this.scoring.computeXp(p, {
            isVictory: Boolean(isVictory),
            placement: p.brPlacement,
            gameMode: this.gameMode,
            durationSeconds,
          })
        : { total: 0, lines: [] };
      const stats = p ? this.scoring.getStats(p.id) : undefined;

      this.sendToPlayer(playerId, {
        type: 'match_ended',
        summary: {
          winner: winnerName,
          isVictory: Boolean(isVictory),
          gameMode: this.gameMode,
          mapId: this.mapId,
          score,
          kills,
          deaths,
          assists,
          placement: p?.brPlacement,
          coinsAwarded,
          teamScores: this.gameMode === 'tdm' ? { ...this.teamScores } : undefined,
          durationSeconds,
          xpGained: xp.total,
          xpBreakdown: xp.lines,
          headshots: stats?.headshotKills ?? 0,
          clutchKills: stats?.clutchKills ?? 0,
          bestStreak: stats?.bestStreak ?? 0,
        },
      });
    }
  }

  public getWorldState(): GameWorldState {
    const now = Date.now();
    const remainingSec = Math.max(0, Math.floor((this.matchStartedAt + this.matchDurationMs - now) / 1000));
    return {
      players: this.players,
      bullets: this.bullets,
      turrets: this.turrets,
      grenades: this.grenades,
      soundEchoes: this.soundEchoes,
      pickups: this.pickups.filter((p) => !p.respawnTime || now >= p.respawnTime),
      recentKills: this.recentKills,
      serverTime: now,
      gameMode: this.gameMode,
      mapId: this.mapId,
      teamScores: this.teamScores,
      enableBots: this.botIds.size > 0,
      safeZone: this.safeZone,
      matchEndsAt: this.matchStartedAt + this.matchDurationMs,
      matchTimeRemaining: remainingSec,
      isMatchEnded: this.status === 'ended',
      matchWinner: this.matchWinner,
      spectatorCount: 0,
      maxServerCapacity: MAX_ROOM_PLAYERS,
      connectedPlayersCount: this.sockets.size,
      sectorMmoInfo: this.id.toLowerCase().includes('sector') ? resolveSectorMmoInfo(this.id) : undefined,
    };
  }
}

class MultiplayerRoomManager {
  private rooms: Map<string, SharedMatchRoom> = new Map();
  private conns: Map<WebSocket, ClientConn> = new Map();
  private tickInterval: NodeJS.Timeout | null = null;
  private lastTick = Date.now();

  constructor() {
    this.tickInterval = setInterval(() => {
      const now = Date.now();
      const dt = Math.min(0.05, Math.max(0.005, (now - this.lastTick) / 1000));
      this.lastTick = now;

      for (const [roomId, room] of this.rooms.entries()) {
        if (room.getHumanCount() === 0) {
          this.rooms.delete(roomId);
          continue;
        }
        room.tick(now, dt);
      }
    }, TICK_RATE_MS);
  }

  public listRooms() {
    return Array.from(this.rooms.values()).map((r) => ({
      id: r.id,
      gameMode: r.gameMode,
      mapId: r.mapId,
      status: r.status,
      playerCount: r.getHumanCount(),
      maxPlayers: MAX_ROOM_PLAYERS,
      secondsRemaining: r.status === 'waiting' ? Math.max(0, Math.ceil((r.waitEndsAt - Date.now()) / 1000)) : 0,
    }));
  }

  public handleConnection(ws: WebSocket) {
    const conn: ClientConn = {
      ws,
      playerId: `op-${crypto.randomBytes(4).toString('hex')}`,
      roomId: null,
    };
    this.conns.set(ws, conn);

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString());
        this.handleMessage(conn, msg);
      } catch {
        // Ignore malformed packets
      }
    });

    ws.on('close', () => {
      if (conn.roomId) {
        const room = this.rooms.get(conn.roomId);
        room?.removePlayer(conn.playerId);
      }
      this.conns.delete(ws);
    });
  }

  private handleMessage(conn: ClientConn, msg: any) {
    if (!msg || typeof msg.type !== 'string') return;

    if (msg.type === 'ping') {
      conn.ws.send(JSON.stringify({ type: 'pong', clientTime: msg.clientTime, serverTime: Date.now() }));
      return;
    }

    if (msg.type === 'join_queue') {
      if (conn.roomId) {
        this.rooms.get(conn.roomId)?.removePlayer(conn.playerId);
      }

      const mode: GameMode = ['ffa', 'tdm', 'br', 'training'].includes(msg.gameMode) ? msg.gameMode : 'ffa';
      const mapId: MapId = ['cyber-complex', 'bunker-9', 'neon-slums', 'desert-outpost'].includes(msg.mapId)
        ? msg.mapId
        : 'cyber-complex';
      const requestedCode =
        typeof msg.roomId === 'string'
          ? msg.roomId.replace(/[^a-zA-Z0-9_-]/g, '').toUpperCase().slice(0, 20)
          : '';

      let targetRoom: SharedMatchRoom | undefined;
      if (requestedCode) {
        targetRoom = this.rooms.get(requestedCode);
        if (!targetRoom || targetRoom.status === 'ended') {
          targetRoom = new SharedMatchRoom(requestedCode, mode, mapId);
          this.rooms.set(requestedCode, targetRoom);
        }
      } else {
        // Auto-match into any waiting room with matching mode + map and open seats
        for (const r of this.rooms.values()) {
          if (r.status === 'waiting' && r.gameMode === mode && r.mapId === mapId && r.getHumanCount() < MAX_ROOM_PLAYERS) {
            targetRoom = r;
            break;
          }
        }
        if (!targetRoom) {
          const genId = `KZ-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
          targetRoom = new SharedMatchRoom(genId, mode, mapId);
          this.rooms.set(genId, targetRoom);
        }
      }

      conn.roomId = targetRoom.id;
      const cleanName = (typeof msg.name === 'string' ? msg.name : 'OPERATIVE').trim().slice(0, 16) || 'OPERATIVE';
      const heroId: HeroId = HERO_DEFINITIONS[msg.heroId as HeroId] ? (msg.heroId as HeroId) : 'assault';

      targetRoom.addWaitingPlayer(conn.ws, {
        id: conn.playerId,
        name: cleanName,
        heroId,
        team: msg.team === 'alpha' || msg.team === 'bravo' ? msg.team : undefined,
        weaponId: (msg.weaponId as WeaponId) || 'standard',
        effectId: (msg.effectId as EffectId) || 'neon_cyan',
        turretCount: typeof msg.turretCount === 'number' ? Math.max(0, Math.min(3, msg.turretCount)) : 1,
        skinId: typeof msg.skinId === 'string' ? msg.skinId : undefined,
        trailId: typeof msg.trailId === 'string' ? msg.trailId : undefined,
        joinedAt: Date.now(),
      });
      return;
    }

    const room = conn.roomId ? this.rooms.get(conn.roomId) : undefined;
    if (!room) return;

    switch (msg.type) {
      case 'update_lobby_prefs':
        room.updateWaitingPreferences(conn.playerId, msg.heroId, msg.team);
        break;
      case 'start_match_now':
        room.startMatchNow();
        break;
      case 'input':
        room.setInput(conn.playerId, msg.moveX, msg.moveY, msg.angle, msg.isSprint);
        break;
      case 'select_hero':
        room.selectHeroInMatch(conn.playerId, msg.heroId);
        break;
      case 'use_ability':
        room.useAbility(conn.playerId);
        break;
      case 'reload':
        room.reload(conn.playerId);
        break;
      case 'place_turret':
        room.deployTurret(conn.playerId);
        break;
      case 'throw_grenade':
        room.throwGrenade(conn.playerId);
        break;
    }
  }

  public destroy() {
    if (this.tickInterval) clearInterval(this.tickInterval);
  }
}

export const roomManager = new MultiplayerRoomManager();

export function attachMultiplayerWebSocketServer(server: http.Server): WebSocketServer {
  const wss = new WebSocketServer({ server, path: '/ws' });
  wss.on('connection', (ws) => {
    roomManager.handleConnection(ws);
  });
  console.log('[Multiplayer] WebSocket arena server attached on /ws (60s waiting room + bot backfill)');
  return wss;
}
