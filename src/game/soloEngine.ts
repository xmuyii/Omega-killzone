import {
  ActiveGrenade,
  AssistEvent,
  Bullet,
  Bush,
  EffectId,
  GameMode,
  GameWorldState,
  HeroId,
  KillEvent,
  MapId,
  MatchProgressionSummary,
  Pickup,
  PlayerState,
  SafeZoneState,
  SoundEcho,
  StreakEvent,
  TeamId,
  Turret,
  Wall,
  WeaponId,
  WeaponJuice,
} from '../types/game';
import { HERO_DEFINITIONS, MAP_CONFIG, DEFAULT_PISTOL_STATS } from './constants';
import { generateMap } from './mapData';
import {
  CUSTOM_WEAPONS,
  SPECIAL_EFFECTS,
  TURRET_CONFIG,
  cosmeticsBySlot,
  getProgression,
  rankForLevel,
} from './loadoutData';
import { BOT_NAMES_YORUBA } from './botUtils';
import { resolveWallCollision, hasLineOfSight, angleDiff } from './raycast';
import { resolveSectorMmoInfo } from './sectorData';
import { selectTacticalSpawn } from './spawnUtils';
import {
  ScoreTracker,
  HEADSHOT_RADIUS,
  HEADSHOT_DAMAGE_MULT,
  HEADSHOT_MIN_DAMAGE,
  closestApproach,
  firstWallHit,
} from './combat';
import {
  isValidSkinId,
  isValidTrailId,
  defaultSkinId,
  skinArchetypeForHero,
  randomBotSkin,
  type XpLine,
} from './progression';

export { BOT_NAMES_YORUBA };

export interface SoloMatchSummary {
  winner: string;
  isVictory: boolean;
  gameMode: GameMode;
  mapId: MapId;
  score: number;
  kills: number;
  deaths: number;
  assists: number;
  placement?: number;
  coinsAwarded: number;
  teamScores?: { alpha: number; bravo: number };
  durationSeconds: number;
  xpGained?: number;
  xpBreakdown?: XpLine[];
  headshots?: number;
  clutchKills?: number;
  bestStreak?: number;
  progression?: MatchProgressionSummary;
}

export interface EngineHitEvent {
  x: number;
  y: number;
  damage: number;
  crit?: boolean;
  isArmor: boolean;
  isKill: boolean;
  incoming: boolean;
  killStreak?: number;
  weaponId?: WeaponId;
  juice?: WeaponJuice;
}

export interface SoloEngineCallbacks {
  onKill?: (kill: KillEvent) => void;
  onStreak?: (streak: StreakEvent) => void;
  onAssist?: (assist: AssistEvent) => void;
  onShot?: (heroId: HeroId, isLocal: boolean, x: number, y: number, angle: number, color: string, shooterId?: string) => void;
  onHit?: (e: EngineHitEvent) => void;
  onPlayerDamaged?: (
    x: number,
    y: number,
    damage: number,
    isArmor: boolean,
    meta?: {
      shooterId?: string;
      victimId?: string;
      isKill?: boolean;
      killStreak?: number;
      weaponId?: WeaponId;
      isCrit?: boolean;
      isHeadshot?: boolean;
    }
  ) => void;
  onShieldBlock?: (x: number, y: number, victimId: string) => void;
  onExplosion?: (x: number, y: number) => void;
  onMatchEnd?: (summary: SoloMatchSummary) => void;
}

export interface SoloMatchConfig {
  playerName: string;
  heroId: HeroId;
  gameMode: GameMode;
  mapId: MapId;
  team?: TeamId;
  weaponId?: WeaponId;
  effectId?: EffectId;
  turretCount?: number;
  roomId?: string;
  skinId?: string;
  trailId?: string;
}

const HERO_POOL: HeroId[] = ['sniper', 'shotgun', 'assault', 'marksman'];

export class SoloGameEngine {
  public readonly localPlayerId: string = 'solo-local-player';
  public gameMode: GameMode;
  public mapId: MapId;
  public roomId: string;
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
  public isMatchEnded: boolean = false;
  public matchWinner: string = '';

  private botIds: Set<string> = new Set();
  private callbacks: SoloEngineCallbacks;
  private matchStartedAt: number = Date.now();
  private matchDurationMs: number;
  private nextShootTimes: Record<string, number> = {};
  private nextBotAiTick: number = 0;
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
  private marks: Record<string, Record<string, number>> = {};
  private slowUntil: Record<string, number> = {};
  private burns: Record<string, { attackerId: string; ticksLeft: number; nextTickAt: number; dmg: number }> = {};
  private freezeUntil: number = 0;

  constructor(config: SoloMatchConfig, callbacks: SoloEngineCallbacks = {}) {
    this.callbacks = callbacks;
    this.gameMode = config.gameMode || 'ffa';
    this.mapId = config.mapId || 'cyber-complex';
    this.roomId = config.roomId || 'solo-arena';
    // Fast-paced solo blitz durations so players can finish runs & sync scores cleanly
    this.matchDurationMs =
      this.gameMode === 'tdm'
        ? 150 * 1000
        : this.gameMode === 'training'
        ? 180 * 1000
        : this.gameMode === 'br'
        ? 240 * 1000
        : 120 * 1000;

    this.initMatch(config);
  }

  private initMatch(config: SoloMatchConfig) {
    const map = generateMap(this.mapId);
    this.walls = map.walls;
    this.bushes = map.bushes;
    this.pickups = map.pickups.map((p) => ({ ...p }));
    this.spawnPoints = map.spawnPoints;
    this.matchStartedAt = Date.now();
    this.isMatchEnded = false;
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
    this.marks = {};
    this.slowUntil = {};
    this.burns = {};
    this.freezeUntil = 0;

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

    // Spawn human operative using distant / team-opposite spawn rules
    const assignedTeam: TeamId | undefined =
      this.gameMode === 'tdm' ? config.team || 'alpha' : undefined;
    const spawn = selectTacticalSpawn({
      spawnPoints: this.spawnPoints,
      walls: this.walls,
      existingPlayers: [],
      gameMode: this.gameMode,
      team: assignedTeam,
    });
    const hero = HERO_DEFINITIONS[config.heroId] || HERO_DEFINITIONS.assault;
    const customWeapon =
      config.weaponId && CUSTOM_WEAPONS[config.weaponId] ? CUSTOM_WEAPONS[config.weaponId] : null;
    const maxAmmo = customWeapon ? customWeapon.maxAmmo : hero.maxAmmo;

    this.players[this.localPlayerId] = {
      id: this.localPlayerId,
      name: (config.playerName || 'OPERATIVE').trim().slice(0, 16),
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
      weaponId: config.weaponId || 'standard',
      effectId: config.effectId || 'neon_cyan',
      turretInventory: typeof config.turretCount === 'number' ? config.turretCount : 1,
      grenadeInventory: 2,
      isUsingPistol: false,
      primaryAmmo: maxAmmo,
      maxPrimaryAmmo: maxAmmo,
      ...this.localCosmeticFields(config, hero.id),
    };

    // Spawn 5 AI bots balanced across teams and separated from player & each other
    this.spawnBots(5, assignedTeam);
  }

  private localCosmeticFields(
    config: SoloMatchConfig,
    heroId: HeroId
  ): Pick<
    PlayerState,
    'skinId' | 'trailId' | 'emblemId' | 'camoId' | 'rankTier' | 'level'
  > {
    const prog = getProgression();
    const arch = skinArchetypeForHero(heroId);
    const chosenSkin = config.skinId || prog.equipped.skinId;
    const chosenTrail = config.trailId || prog.equipped.trailId;
    return {
      skinId: isValidSkinId(chosenSkin, arch) ? chosenSkin : defaultSkinId(arch),
      trailId: isValidTrailId(chosenTrail) ? chosenTrail : 'none',
      emblemId: prog.equipped.emblemId,
      camoId: prog.equipped.camoId,
      rankTier: prog.rankTier,
      level: prog.level,
    };
  }

  private botCosmeticFields(
    heroId: HeroId
  ): Pick<
    PlayerState,
    'skinId' | 'trailId' | 'emblemId' | 'camoId' | 'rankTier' | 'level'
  > {
    const pick = <T,>(arr: T[]): T => arr[Math.floor(Math.random() * arr.length)];
    const trails = cosmeticsBySlot('trail');
    const emblems = cosmeticsBySlot('emblem');
    const camos = cosmeticsBySlot('camo');
    const level = 1 + Math.floor(Math.random() * 45);
    return {
      skinId: randomBotSkin(heroId),
      trailId: Math.random() < 0.65 ? pick(trails)?.id || 'no_trail' : 'no_trail',
      emblemId: pick(emblems)?.id || 'ogbe_meji',
      camoId: pick(camos)?.id || 'plain_camo',
      rankTier: rankForLevel(level).id,
      level,
    };
  }

  private spawnBots(count: number, playerTeam?: TeamId) {
    const used = new Set(Object.values(this.players).map((p) => p.name.toLowerCase()));
    const shuffled = [...BOT_NAMES_YORUBA].sort(() => Math.random() - 0.5);

    for (let i = 0; i < count; i++) {
      const botId = `bot-${i + 1}-${Math.random().toString(36).slice(2, 6)}`;
      const hId = HERO_POOL[i % HERO_POOL.length];
      const hero = HERO_DEFINITIONS[hId];

      const candidateName =
        shuffled.find((n) => !used.has(n.toLowerCase())) || `Operative_${100 + i}`;
      used.add(candidateName.toLowerCase());

      let botTeam: TeamId | undefined;
      if (this.gameMode === 'tdm') {
        const alphaCount = Object.values(this.players).filter((p) => p.team === 'alpha').length;
        const bravoCount = Object.values(this.players).filter((p) => p.team === 'bravo').length;
        if (alphaCount < 3 && (alphaCount <= bravoCount || playerTeam === 'bravo')) {
          botTeam = alphaCount <= bravoCount ? 'alpha' : 'bravo';
        } else {
          botTeam = alphaCount <= bravoCount ? 'alpha' : 'bravo';
        }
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
        ...this.botCosmeticFields(hId),
      };
    }
  }

  private getSafeRespawn(player: PlayerState): { x: number; y: number; angle: number } {
    return selectTacticalSpawn({
      spawnPoints: this.spawnPoints,
      walls: this.walls,
      existingPlayers: Object.values(this.players).filter((p) => p.id !== player.id),
      gameMode: this.gameMode,
      team: player.team,
    });
  }

  private desiredLocalVx: number = 0;
  private desiredLocalVy: number = 0;

  public setLocalInput(moveX: number, moveY: number, angle: number, isSprint: boolean = false) {
    if (this.isMatchEnded) return;
    const p = this.players[this.localPlayerId];
    if (!p || !p.isAlive) return;

    p.angle = angle;
    const hero = HERO_DEFINITIONS[p.heroId];
    let speed = hero.speed * p.speedMultiplier;
    if (isSprint) speed *= 1.15;
    if (p.isShooting) speed *= 0.65;

    const mag = Math.hypot(moveX, moveY);
    if (mag > 0.05) {
      const clampedMag = Math.min(1, mag);
      this.desiredLocalVx = (moveX / mag) * speed * clampedMag;
      this.desiredLocalVy = (moveY / mag) * speed * clampedMag;
    } else {
      this.desiredLocalVx = 0;
      this.desiredLocalVy = 0;
    }
    // Smooth acceleration & crisp deceleration
    const isStopping = this.desiredLocalVx === 0 && this.desiredLocalVy === 0;
    const blend = isStopping ? 0.36 : 0.28;
    p.vx += (this.desiredLocalVx - p.vx) * blend;
    p.vy += (this.desiredLocalVy - p.vy) * blend;
    if (Math.hypot(p.vx, p.vy) < 4 && isStopping) {
      p.vx = 0;
      p.vy = 0;
    }
  }

  public selectHero(heroId: HeroId) {
    const p = this.players[this.localPlayerId];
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

  public equipLoadout(weaponId: WeaponId, effectId: EffectId) {
    const p = this.players[this.localPlayerId];
    if (!p) return;
    p.weaponId = weaponId;
    p.effectId = effectId;
    const customWeapon = CUSTOM_WEAPONS[weaponId];
    if (customWeapon) {
      p.maxAmmo = customWeapon.maxAmmo;
      p.ammo = Math.min(p.ammo, customWeapon.maxAmmo);
    }
  }

  public setTurrets(count: number) {
    const p = this.players[this.localPlayerId];
    if (!p) return;
    p.turretInventory = Math.max(0, Math.min(TURRET_CONFIG.maxInventory, count));
  }

  public useAbility(playerId: string = this.localPlayerId) {
    if (this.isMatchEnded) return;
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
    } else if (hero.id === 'valkyrie' || hero.id === 'raven' || hero.id === 'mirage' || hero.id === 'sniper') {
      p.abilityActive = { type: 'scan', endsAt: now + hero.abilityDuration * 1000 };
    } else if (hero.id === 'sparkle' || hero.id === 'shotgun') {
      const grenadeRange = 220;
      const gx = p.x + Math.cos(p.angle) * grenadeRange;
      const gy = p.y + Math.sin(p.angle) * grenadeRange;
      this.pendingExplosions.push({
        x: gx,
        y: gy,
        radius: 150,
        damage: 340,
        attackerId: p.id,
        detonateAt: now + 950,
      });
    } else if (hero.id === 'firefly') {
      this.pendingExplosions.push({
        x: p.x,
        y: p.y,
        radius: 120,
        damage: 260,
        attackerId: p.id,
        detonateAt: now + 2200,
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

  public reload(playerId: string = this.localPlayerId) {
    if (this.isMatchEnded) return;
    const p = this.players[playerId];
    if (!p || !p.isAlive || p.isReloading) return;

    const hero = HERO_DEFINITIONS[p.heroId];
    const customWeapon = p.weaponId && CUSTOM_WEAPONS[p.weaponId] ? CUSTOM_WEAPONS[p.weaponId] : null;
    const isPistol = Boolean(p.isUsingPistol);
    const maxAmmo = isPistol
      ? DEFAULT_PISTOL_STATS.maxAmmo
      : customWeapon
      ? customWeapon.maxAmmo
      : hero.maxAmmo;
    const reloadTime = isPistol
      ? DEFAULT_PISTOL_STATS.reloadTime
      : customWeapon
      ? customWeapon.reloadTime
      : hero.reloadTime;

    if (p.ammo >= maxAmmo) return;

    p.isReloading = true;
    p.reloadEndsAt = Date.now() + reloadTime * 1000;

    this.soundEchoes.push({
      id: `echo-${Math.random().toString(36).slice(2)}`,
      x: p.x,
      y: p.y,
      type: 'reload',
      sourcePlayerId: p.id,
      timestamp: Date.now(),
      radius: 260,
    });
  }

  public deployTurret(): boolean {
    if (this.isMatchEnded) return false;
    const p = this.players[this.localPlayerId];
    if (!p || !p.isAlive || (p.turretInventory || 0) <= 0) return false;

    p.turretInventory = (p.turretInventory || 0) - 1;
    const dist = MAP_CONFIG.playerRadius + 28;
    const safePos = resolveWallCollision(
      p.x + Math.cos(p.angle) * dist,
      p.y + Math.sin(p.angle) * dist,
      20,
      this.walls
    );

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

    this.soundEchoes.push({
      id: `echo-${Math.random().toString(36).slice(2)}`,
      x: safePos.x,
      y: safePos.y,
      type: 'ability',
      sourcePlayerId: p.id,
      timestamp: Date.now(),
      radius: 340,
    });
    return true;
  }

  public throwGrenade(): boolean {
    if (this.isMatchEnded) return false;
    const p = this.players[this.localPlayerId];
    if (!p || !p.isAlive || (p.grenadeInventory || 0) <= 0) return false;

    p.grenadeInventory = (p.grenadeInventory || 0) - 1;
    const throwSpeed = 540;
    this.grenades.push({
      id: `grenade-${Math.random().toString(36).slice(2, 8)}`,
      ownerId: p.id,
      ownerName: p.name,
      team: p.team,
      x: p.x + Math.cos(p.angle) * (MAP_CONFIG.playerRadius + 14),
      y: p.y + Math.sin(p.angle) * (MAP_CONFIG.playerRadius + 14),
      vx: Math.cos(p.angle) * throwSpeed,
      vy: Math.sin(p.angle) * throwSpeed,
      explodesAt: Date.now() + 1150,
      radius: 170,
      damage: 420,
    });
    return true;
  }

  public finishAndSyncEarly() {
    if (this.isMatchEnded) return;
    const local = this.players[this.localPlayerId];
    if (!local) return;

    if (this.gameMode === 'tdm') {
      const winner =
        this.teamScores.alpha >= this.teamScores.bravo ? 'Squad Alpha' : 'Squad Bravo';
      this.endMatch(winner);
      return;
    }

    const sorted = Object.values(this.players).sort(
      (a, b) => b.score - a.score || b.kills - a.kills
    );
    const top = sorted[0];
    this.endMatch(top ? top.name : local.name);
  }

  public tick(rawDtSeconds: number) {
    if (this.isMatchEnded) return;
    const dt = Math.min(0.05, Math.max(0.001, rawDtSeconds));
    const now = Date.now();
    if (now < this.freezeUntil) return;

    // 1. Update AI bots
    if (now >= this.nextBotAiTick) {
      this.updateBotAi(now);
      this.nextBotAiTick = now + 110;
    }

    // 2. Process scheduled hero explosions
    for (let i = this.pendingExplosions.length - 1; i >= 0; i--) {
      const exp = this.pendingExplosions[i];
      if (now >= exp.detonateAt) {
        this.detonateExplosion(exp.x, exp.y, exp.radius, exp.damage, exp.attackerId);
        this.pendingExplosions.splice(i, 1);
      }
    }

    // 3. Update players
    for (const id in this.players) {
      const p = this.players[id];

      // Handle temporary pickup boosts expiration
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
          const spawn = this.getSafeRespawn(p);
          const hero = HERO_DEFINITIONS[p.heroId];
          const customWeapon =
            p.weaponId && CUSTOM_WEAPONS[p.weaponId] ? CUSTOM_WEAPONS[p.weaponId] : null;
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

      if (p.abilityActive && now >= p.abilityActive.endsAt) {
        p.abilityActive = null;
      }

      if (p.isReloading && now >= p.reloadEndsAt) {
        const hero = HERO_DEFINITIONS[p.heroId];
        const customWeapon =
          p.weaponId && CUSTOM_WEAPONS[p.weaponId] ? CUSTOM_WEAPONS[p.weaponId] : null;
        if (p.isUsingPistol) {
          p.ammo = DEFAULT_PISTOL_STATS.maxAmmo;
          p.maxAmmo = DEFAULT_PISTOL_STATS.maxAmmo;
        } else {
          p.ammo = customWeapon ? customWeapon.maxAmmo : hero.maxAmmo;
          p.maxAmmo = p.ammo;
        }
        p.isReloading = false;
      }

      if (p.vx !== 0 || p.vy !== 0) {
        const slowMult = (this.slowUntil[id] || 0) > now ? 0.85 : 1;
        const resolved = resolveWallCollision(
          p.x + p.vx * dt * slowMult,
          p.y + p.vy * dt * slowMult,
          MAP_CONFIG.playerRadius,
          this.walls
        );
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

      p.isInBush = false;
      for (const b of this.bushes) {
        if (Math.hypot(p.x - b.x, p.y - b.y) <= b.radius) {
          p.isInBush = true;
          break;
        }
      }
    }

    // 4. Combat mechanics
    this.updateAutoFire(now);
    this.updateBullets(dt);
    this.updateBurns(now);
    this.updateTurrets(dt, now);
    this.updateGrenades(dt, now);
    this.updateSafeZone(dt, now);
    this.updatePickups(now);

    // 5. Prune old echoes
    this.soundEchoes = this.soundEchoes.filter((e) => now - e.timestamp < 1800);

    // 6. Check match timer & win conditions
    this.checkMatchConditions(now);
  }

  private updateBotAi(now: number) {
    const aliveList = Object.values(this.players).filter((p) => p.isAlive);

    for (const bId of this.botIds) {
      const bot = this.players[bId];
      if (!bot || !bot.isAlive) continue;
      const hero = HERO_DEFINITIONS[bot.heroId];

      // In BR mode, bots pull back into safezone if near/outside border
      if (this.gameMode === 'br' && this.safeZone) {
        const distFromZone = Math.hypot(
          bot.x - this.safeZone.centerX,
          bot.y - this.safeZone.centerY
        );
        if (distFromZone > this.safeZone.radius * 0.88) {
          const toCenter = Math.atan2(
            this.safeZone.centerY - bot.y,
            this.safeZone.centerX - bot.x
          );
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
        // Require either line-of-sight or close acoustic range so bots explore instead of wall-tracking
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
        // Patrol naturally around arena lanes to search for opponents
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
      const customWeapon =
        shooter.weaponId && CUSTOM_WEAPONS[shooter.weaponId]
          ? CUSTOM_WEAPONS[shooter.weaponId]
          : null;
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

        const angleToTarget = Math.atan2(dy, dx);
        const diff = Math.abs(angleDiff(angleToTarget, shooter.angle));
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
    const weapon =
      shooter.weaponId && CUSTOM_WEAPONS[shooter.weaponId] ? CUSTOM_WEAPONS[shooter.weaponId] : null;
    const effect =
      shooter.effectId && SPECIAL_EFFECTS[shooter.effectId]
        ? SPECIAL_EFFECTS[shooter.effectId]
        : null;

    if (shooter.ammo <= 0) return;
    shooter.ammo -= 1;

    if (shooter.abilityActive?.type === 'camo') {
      shooter.abilityActive = null;
    }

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
    const spreadAngle = isPistol
      ? DEFAULT_PISTOL_STATS.bulletSpread
      : weapon
      ? weapon.bulletSpread
      : hero.bulletSpread;
    const bulletSpeed = isPistol
      ? DEFAULT_PISTOL_STATS.bulletSpeed
      : weapon
      ? weapon.bulletSpeed
      : hero.bulletSpeed;
    const baseDamage = isPistol
      ? DEFAULT_PISTOL_STATS.bulletDamage
      : weapon
      ? weapon.damage
      : hero.bulletDamage;
    const bulletColor = isPistol
      ? DEFAULT_PISTOL_STATS.color
      : effect
      ? effect.color
      : weapon
      ? weapon.color
      : hero.color;
    const maxDist =
      (isPistol ? DEFAULT_PISTOL_STATS.fireRange : weapon ? weapon.fireRange : hero.fireRange) *
      1.05;

    const activeWeaponId = isPistol ? undefined : (weapon?.id || shooter.weaponId || 'standard');
    const hasPierce = Boolean(!isPistol && weapon?.traits?.includes('pierce'));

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
        weaponId: activeWeaponId,
        pierceLeft: hasPierce ? 1 : 0,
        hitIds: hasPierce ? [] : undefined,
      });
    }

    this.callbacks.onShot?.(
      shooter.heroId,
      shooter.id === this.localPlayerId,
      shooter.x,
      shooter.y,
      baseAngle,
      bulletColor,
      shooter.id
    );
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
        if (b.hitIds?.includes(p.id)) continue;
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
        b.x = px + stepX * tWall;
        b.y = py + stepY * tWall;
        if (b.isExplosive) {
          this.detonateExplosion(b.x, b.y, 80, b.damage * 0.75, b.shooterId);
        }
        this.bullets.splice(i, 1);
        continue;
      }

      if (hitTurretIdx >= 0) {
        b.x = px + stepX * hitT;
        b.y = py + stepY * hitT;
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
        const impactX = px + stepX * hitT;
        const impactY = py + stepY * hitT;

        if (target.abilityActive?.type === 'shield') {
          const bulletAngle = Math.atan2(b.vy, b.vx);
          const blockDiff = Math.abs(angleDiff(bulletAngle + Math.PI, target.angle));
          if (blockDiff < Math.PI * 0.35) {
            this.callbacks.onShieldBlock?.(impactX, impactY, target.id);
            if (b.isExplosive) {
              this.detonateExplosion(impactX, impactY, 80, b.damage * 0.75, b.shooterId);
            }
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

        this.applyBulletHit(target, b, isHeadshot);
        if ((b.pierceLeft || 0) > 0) {
          b.pierceLeft = (b.pierceLeft || 0) - 1;
          b.hitIds = [...(b.hitIds || []), target.id];
          b.damage *= 0.8;
        } else {
          if (b.isExplosive) {
            this.detonateExplosion(impactX, impactY, 80, b.damage * 0.75, b.shooterId);
          }
          this.bullets.splice(i, 1);
          continue;
        }
      }

      if (b.distanceTraveled >= b.maxDistance) {
        if (b.isExplosive) {
          this.detonateExplosion(b.x, b.y, 80, b.damage * 0.75, b.shooterId);
        }
        this.bullets.splice(i, 1);
      }
    }
  }

  private applyBulletHit(victim: PlayerState, b: Bullet, isCrit: boolean) {
    const now = Date.now();
    const weapon = b.weaponId && CUSTOM_WEAPONS[b.weaponId] ? CUSTOM_WEAPONS[b.weaponId] : null;
    const traits = weapon?.traits || [];

    let rawDmg = b.damage * (isCrit ? HEADSHOT_DAMAGE_MULT : 1);
    if ((this.marks[victim.id]?.[b.shooterId] || 0) > now) {
      rawDmg *= 1.12;
    }
    if (traits.includes('marked_prey')) {
      if (!this.marks[victim.id]) this.marks[victim.id] = {};
      this.marks[victim.id][b.shooterId] = now + 3000;
    }

    const dealt = this.damagePlayer(victim, rawDmg, b.shooterId, {
      weaponId: b.weaponId,
      armorMelt: traits.includes('armor_melt'),
      crit: isCrit,
    });

    if (traits.includes('suppress') && victim.isAlive) {
      this.slowUntil[victim.id] = now + 1500;
    }

    if (traits.includes('life_siphon') && dealt > 0) {
      const shooter = this.players[b.shooterId];
      if (shooter && shooter.isAlive) {
        shooter.hp = Math.min(shooter.maxHp, shooter.hp + Math.round(dealt * 0.08));
      }
    }

    if (traits.includes('thermite_burn') && victim.isAlive) {
      this.burns[victim.id] = {
        attackerId: b.shooterId,
        ticksLeft: 4,
        nextTickAt: now + 500,
        dmg: 12,
      };
    }

    if (traits.includes('chain_arc') && dealt > 0) {
      const shooter = this.players[b.shooterId];
      let nearest: PlayerState | null = null;
      let nearestDist = 140;
      for (const otherId in this.players) {
        const other = this.players[otherId];
        if (!other.isAlive || other.id === victim.id || other.id === b.shooterId) continue;
        if (this.gameMode === 'tdm' && shooter?.team && other.team === shooter.team) continue;
        const d = Math.hypot(other.x - victim.x, other.y - victim.y);
        if (d <= nearestDist) {
          nearestDist = d;
          nearest = other;
        }
      }
      if (nearest) {
        this.damagePlayer(nearest, dealt * 0.3, b.shooterId, { weaponId: b.weaponId });
      }
    }
  }

  private updateBurns(now: number) {
    for (const vId in this.burns) {
      const burn = this.burns[vId];
      const victim = this.players[vId];
      if (!victim || !victim.isAlive || burn.ticksLeft <= 0) {
        delete this.burns[vId];
        continue;
      }
      if (now >= burn.nextTickAt) {
        burn.ticksLeft -= 1;
        burn.nextTickAt = now + 500;
        this.damagePlayer(victim, burn.dmg, burn.attackerId);
        if (burn.ticksLeft <= 0 || !victim.isAlive) {
          delete this.burns[vId];
        }
      }
    }
  }

  private detonateExplosion(
    x: number,
    y: number,
    radius: number,
    damage: number,
    attackerId: string
  ) {
    this.callbacks.onExplosion?.(x, y);
    this.soundEchoes.push({
      id: `echo-${Math.random().toString(36).slice(2)}`,
      x,
      y,
      type: 'gunfire',
      sourcePlayerId: attackerId,
      timestamp: Date.now(),
      radius: 650,
    });

    const attacker = this.players[attackerId];
    for (const pId in this.players) {
      const p = this.players[pId];
      if (!p.isAlive || p.id === attackerId) continue;
      if (this.gameMode === 'tdm' && attacker?.team && p.team === attacker.team) continue;
      const dist = Math.hypot(p.x - x, p.y - y);
      if (dist <= radius) {
        this.damagePlayer(p, damage * (1 - (dist / radius) * 0.4), attackerId);
      }
    }

    for (const t of this.turrets) {
      if (t.hp <= 0) continue;
      if (this.gameMode === 'tdm' && attacker?.team && t.team === attacker.team) continue;
      const dist = Math.hypot(t.x - x, t.y - y);
      if (dist <= radius) {
        t.hp -= damage * (1 - (dist / radius) * 0.4);
      }
    }
  }

  private damagePlayer(
    victim: PlayerState,
    rawDamage: number,
    attackerId: string,
    opts?: { weaponId?: WeaponId; armorMelt?: boolean; crit?: boolean }
  ): number {
    if (!victim.isAlive || victim.id === attackerId) return 0;
    const attacker = this.players[attackerId];
    if (this.gameMode === 'tdm' && attacker?.team && victim.team === attacker.team) return 0;

    const hadArmor = victim.armor > 0;
    let damage = Math.round(rawDamage);
    let absorbed = 0;
    if (victim.armor > 0) {
      const armorDamageTarget = Math.round(damage * (opts?.armorMelt ? 0.75 : 0.6));
      absorbed = Math.min(victim.armor, armorDamageTarget);
      victim.armor -= absorbed;
      damage = Math.max(0, damage - Math.min(absorbed, Math.round(damage * 0.6)));
    }

    victim.hp -= damage;

    const willKill = victim.hp <= 0;
    const prevStreak = attacker ? attacker.killStreak ?? 0 : 0;

    if (victim.id === this.localPlayerId || attackerId === this.localPlayerId) {
      const wId = opts?.weaponId || attacker?.weaponId;
      const wJuice = wId && CUSTOM_WEAPONS[wId] ? CUSTOM_WEAPONS[wId].juice : undefined;
      if (attackerId === this.localPlayerId && wJuice?.hitStopMs) {
        this.freezeUntil = Math.max(
          this.freezeUntil,
          Date.now() + wJuice.hitStopMs * (willKill ? 1.5 : 1)
        );
      }
      this.callbacks.onHit?.({
        x: victim.x,
        y: victim.y,
        damage: Math.max(1, damage),
        crit: opts?.crit,
        isArmor: hadArmor,
        isKill: willKill,
        incoming: victim.id === this.localPlayerId,
        killStreak: willKill ? prevStreak + 1 : prevStreak,
        weaponId: wId,
        juice: wJuice,
      });
      this.callbacks.onPlayerDamaged?.(victim.x, victim.y, Math.max(1, damage), hadArmor, {
        shooterId: attackerId,
        victimId: victim.id,
        isKill: willKill,
        killStreak: willKill ? prevStreak + 1 : prevStreak,
        weaponId: wId,
        isCrit: opts?.crit,
        isHeadshot: Boolean(opts?.crit),
      });
    }

    const totalApplied = Math.max(1, damage + absorbed);
    if (attacker) {
      this.scoring.recordDamage(victim.id, attackerId, totalApplied, Date.now());
    }

    if (victim.hp <= 0) {
      this.handleElimination(victim, attacker, Boolean(opts?.crit));
    }
    return totalApplied;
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
      const aliveRemaining = Object.values(this.players).filter((p) => p.isAlive).length;
      victim.brPlacement = aliveRemaining + 1;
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

    delete this.marks[victim.id];
    delete this.slowUntil[victim.id];
    delete this.burns[victim.id];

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
      this.callbacks.onAssist?.(a);
    }

    for (const s of result.streaks) {
      this.callbacks.onStreak?.(s);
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
    this.callbacks.onKill?.(killEvent);

    // Drop loot
    this.pickups.push({
      id: `drop-ammo-${now}-${Math.random().toString(36).slice(2, 6)}`,
      type: 'ammo',
      x: victim.x,
      y: victim.y,
      amount: 30,
    });
    if (Math.random() < 0.4) {
      const itemType = Math.random() < 0.5 ? 'grenade' : 'turret';
      this.pickups.push({
        id: `drop-${itemType}-${now}-${Math.random().toString(36).slice(2, 6)}`,
        type: itemType,
        x: victim.x + (Math.random() - 0.5) * 32,
        y: victim.y + (Math.random() - 0.5) * 32,
        amount: 1,
      });
    }

    // Check immediate win conditions
    if (this.gameMode === 'tdm') {
      if (this.teamScores.alpha >= 100) {
        this.endMatch('Squad Alpha');
      } else if (this.teamScores.bravo >= 100) {
        this.endMatch('Squad Bravo');
      }
    } else if (this.gameMode === 'br') {
      const local = this.players[this.localPlayerId];
      if (victim.id === this.localPlayerId) {
        // In Solo BR, if the human operative is eliminated, conclude the run cleanly and sync score!
        const aliveRemaining = Object.values(this.players).filter((p) => p.isAlive);
        this.endMatch(aliveRemaining[0]?.name || 'Arena Survivor');
        return;
      }
      const aliveRemaining = Object.values(this.players).filter((p) => p.isAlive);
      if (aliveRemaining.length <= 1) {
        const winner = aliveRemaining[0];
        if (winner) {
          winner.brPlacement = 1;
          if (local && winner.id === local.id) {
            local.score += 150; // Victory Royal bonus!
          }
          this.endMatch(winner.name);
        }
      }
    }
  }

  private updateTurrets(dt: number, now: number) {
    if (this.turrets.length === 0) return;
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
        if (dist <= TURRET_CONFIG.range && hasLineOfSight(turret.x, turret.y, p.x, p.y, this.walls)) {
          if (dist < nearestDist) {
            nearestDist = dist;
            nearestTarget = p;
          }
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

      for (const w of this.walls) {
        if (g.x >= w.x - 8 && g.x <= w.x + w.width + 8 && g.y >= w.y - 8 && g.y <= w.y + w.height + 8) {
          g.vx = -g.vx * 0.5;
          g.vy = -g.vy * 0.5;
          break;
        }
      }

      if (now >= g.explodesAt) {
        this.detonateExplosion(g.x, g.y, g.radius, g.damage, g.ownerId);
        this.grenades.splice(i, 1);
      }
    }
  }

  private updateSafeZone(dt: number, now: number) {
    if (this.gameMode !== 'br' || !this.safeZone) return;

    if (
      !this.safeZone.isShrinking &&
      now >= this.safeZone.nextShrinkTime &&
      this.safeZone.phase <= this.safeZone.maxPhases
    ) {
      this.safeZone.isShrinking = true;
      const targetRadii = [1350, 950, 620, 360, 160, 60];
      this.safeZone.targetRadius = targetRadii[this.safeZone.phase] || 60;
    }

    if (this.safeZone.isShrinking) {
      if (this.safeZone.radius > this.safeZone.targetRadius) {
        this.safeZone.radius = Math.max(
          this.safeZone.targetRadius,
          this.safeZone.radius - this.safeZone.shrinkSpeed * dt
        );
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
      const dist = Math.hypot(p.x - this.safeZone.centerX, p.y - this.safeZone.centerY);
      if (dist > this.safeZone.radius) {
        p.hp -= this.safeZone.dps * dt;
        if (p.hp <= 0) {
          this.handleElimination(p);
        }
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
        const customWeapon =
          player.weaponId && CUSTOM_WEAPONS[player.weaponId]
            ? CUSTOM_WEAPONS[player.weaponId]
            : null;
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
          this.boostExpirations[pId] = {
            ...(this.boostExpirations[pId] || {}),
            speedEndsAt: now + 6000,
          };
          picked = true;
        } else if (p.type === 'damage_boost') {
          player.damageMultiplier = 1.3;
          this.boostExpirations[pId] = {
            ...(this.boostExpirations[pId] || {}),
            damageEndsAt: now + 6000,
          };
          picked = true;
        }

        if (picked) {
          if (p.id.startsWith('drop-')) {
            this.pickups.splice(idx, 1);
          } else {
            p.respawnTime = now + 18000;
          }
          break;
        }
      }
    }
  }

  private checkMatchConditions(now: number) {
    if (this.isMatchEnded) return;
    if (now >= this.matchStartedAt + this.matchDurationMs) {
      if (this.gameMode === 'tdm') {
        const winner =
          this.teamScores.alpha >= this.teamScores.bravo ? 'Squad Alpha' : 'Squad Bravo';
        this.endMatch(winner);
      } else {
        const ranked = Object.values(this.players).sort(
          (a, b) => b.score - a.score || b.kills - a.kills
        );
        this.endMatch(ranked[0]?.name || 'Match Concluded');
      }
    }
  }

  private endMatch(winnerName: string) {
    if (this.isMatchEnded) return;
    this.isMatchEnded = true;
    this.matchWinner = winnerName;

    const local = this.players[this.localPlayerId];
    const isVictory = local
      ? (this.gameMode === 'tdm' &&
          local.team &&
          winnerName.toLowerCase().includes(local.team)) ||
        winnerName === local.name ||
        (this.gameMode === 'br' && local.brPlacement === 1)
      : false;

    const kills = local?.kills || 0;
    const assists = local?.assists || 0;
    const deaths = local?.deaths || 0;
    const score = local?.score || 0;
    const coinsAwarded = kills * 12 + assists * 6 + (isVictory ? 80 : 30);
    const durationSeconds = Math.max(1, Math.round((Date.now() - this.matchStartedAt) / 1000));
    const xp = local
      ? this.scoring.computeXp(local, {
          isVictory: Boolean(isVictory),
          placement: local.brPlacement,
          gameMode: this.gameMode,
          durationSeconds,
        })
      : { total: 0, lines: [] };
    const stats = local ? this.scoring.getStats(local.id) : undefined;

    this.callbacks.onMatchEnd?.({
      winner: winnerName,
      isVictory: Boolean(isVictory),
      gameMode: this.gameMode,
      mapId: this.mapId,
      score,
      kills,
      deaths,
      assists,
      placement: local?.brPlacement,
      coinsAwarded,
      teamScores: this.gameMode === 'tdm' ? { ...this.teamScores } : undefined,
      durationSeconds,
      xpGained: xp.total,
      xpBreakdown: xp.lines,
      headshots: stats?.headshotKills ?? 0,
      clutchKills: stats?.clutchKills ?? 0,
      bestStreak: stats?.bestStreak ?? 0,
    });
  }

  public getWorldState(): GameWorldState {
    const now = Date.now();
    const remainingSec = Math.max(
      0,
      Math.floor((this.matchStartedAt + this.matchDurationMs - now) / 1000)
    );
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
      enableBots: true,
      safeZone: this.safeZone,
      matchEndsAt: this.matchStartedAt + this.matchDurationMs,
      matchTimeRemaining: remainingSec,
      isMatchEnded: this.isMatchEnded,
      matchWinner: this.matchWinner,
      spectatorCount: 0,
      maxServerCapacity: 1,
      connectedPlayersCount: 1,
      sectorMmoInfo: this.roomId.includes('sector')
        ? resolveSectorMmoInfo(this.roomId)
        : undefined,
    };
  }
}
