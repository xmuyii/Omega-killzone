import {
  ActiveGrenade,
  AssistEvent,
  Bullet,
  Bush,
  CaptureZone,
  CombatSkillId,
  CompanionUnit,
  EffectId,
  GameMode,
  GameWorldState,
  HeroId,
  KillEvent,
  MapId,
  MatchPhase,
  MatchProgressionSummary,
  Pickup,
  PlayerState,
  SafeZoneState,
  SearchDestroyState,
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
  hasSkill,
  rankForLevel,
} from './loadoutData';
import { BOT_NAMES_YORUBA, pickBusinessNames } from './botUtils';
import {
  applyCharacterSpawnTraits,
  areTeammates,
  createCaptureZones,
  createSearchDestroyState,
  createTeamLives,
  createTeamScores,
  getNextMapId,
  getTeamDisplayName,
  getTeamsForMode,
  isJakitiHero,
  isOyekuHero,
  isSundayHero,
  isTeamGameMode,
  stepCaptureZones,
  stepCompanions,
  updateJakitiDemonicStates,
} from './modeLogic';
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
  teamScores?: Record<string, number>;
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
  skills?: CombatSkillId[];
  botCount?: number;
  maxPlayers?: number;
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
  public companions: CompanionUnit[] = [];
  public captureZones: CaptureZone[] = [];
  public searchDestroy?: SearchDestroyState;
  public soundEchoes: SoundEcho[] = [];
  public recentKills: KillEvent[] = [];
  public teamScores: Record<string, number> = { alpha: 0, bravo: 0 };
  public teamLives: Record<string, number> = { alpha: 100, bravo: 100 };
  public dominationTeam: TeamId | null = null;
  public dominationEndsAt: number = 0;
  public phase: MatchPhase = 'countdown';
  public phaseEndsAt: number = 0;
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
  private companionHitTrack: Map<string, Set<string>> = new Map();
  private freezeUntil: number = 0;
  private configuredBotCount: number;

  constructor(config: SoloMatchConfig, callbacks: SoloEngineCallbacks = {}) {
    this.callbacks = callbacks;
    this.gameMode = config.gameMode || 'ffa';
    this.mapId = config.mapId || 'cyber-complex';
    this.roomId = config.roomId || 'solo-arena';
    this.configuredBotCount =
      typeof config.botCount === 'number'
        ? Math.max(0, Math.min(17, config.botCount))
        : this.gameMode === 'tdm_warzone'
        ? 11
        : 7;

    this.matchDurationMs =
      this.gameMode === 'tdm' || this.gameMode === 'tdm_warzone'
        ? 600 * 1000
        : this.gameMode === 'search_and_destroy'
        ? 960 * 1000
        : this.gameMode === 'training'
        ? 300 * 1000
        : this.gameMode === 'br'
        ? 360 * 1000
        : 300 * 1000; // 5 min FFA

    this.initMatch(config);
  }

  private initMatch(config: SoloMatchConfig) {
    const now = Date.now();
    const map = generateMap(this.mapId);
    this.walls = map.walls;
    this.bushes = map.bushes;
    this.pickups = map.pickups.map((p) => ({ ...p }));
    this.spawnPoints = map.spawnPoints;
    this.phase = 'countdown';
    this.phaseEndsAt = now + 8000; // 8-second pre-match countdown on map load
    this.matchStartedAt = this.phaseEndsAt;
    this.isMatchEnded = false;
    this.matchWinner = '';
    this.teamScores = createTeamScores(this.gameMode);
    this.teamLives = createTeamLives(this.gameMode);
    this.dominationTeam = null;
    this.dominationEndsAt = 0;
    this.bullets = [];
    this.turrets = [];
    this.grenades = [];
    this.companions = [];
    this.companionHitTrack.clear();
    this.captureZones = createCaptureZones(this.gameMode, this.walls);
    this.searchDestroy =
      this.gameMode === 'search_and_destroy'
        ? createSearchDestroyState(this.walls, 1, undefined, this.phaseEndsAt)
        : undefined;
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
        nextShrinkTime: this.phaseEndsAt + 18000,
        isShrinking: false,
        dps: 15,
      };
    } else {
      this.safeZone = undefined;
    }

    const assignedTeam: TeamId | undefined = isTeamGameMode(this.gameMode)
      ? config.team || 'alpha'
      : undefined;
    const spawn = selectTacticalSpawn({
      spawnPoints: this.spawnPoints,
      walls: this.walls,
      existingPlayers: [],
      gameMode: this.gameMode,
      team: assignedTeam,
      captureZones: this.captureZones,
      searchDestroy: this.searchDestroy,
    });
    const hero = HERO_DEFINITIONS[config.heroId] || HERO_DEFINITIONS.assault;
    const customWeapon =
      config.weaponId && CUSTOM_WEAPONS[config.weaponId] ? CUSTOM_WEAPONS[config.weaponId] : null;
    const maxAmmo = customWeapon ? customWeapon.maxAmmo : hero.maxAmmo;

    const localPlayer: PlayerState = {
      id: this.localPlayerId,
      name: (config.playerName || 'WARRIOR').trim().slice(0, 16),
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
      skills: (config.skills || getProgression().equippedSkills || []).slice(0, 2),
      ...this.localCosmeticFields(config, hero.id),
    };
    applyCharacterSpawnTraits(localPlayer);
    this.players[this.localPlayerId] = localPlayer;

    this.spawnBots(this.configuredBotCount, assignedTeam);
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

  private spawnBots(count: number, _playerTeam?: TeamId) {
    const used = new Set(Object.values(this.players).map((p) => p.name));
    const names = pickBusinessNames(count, used);
    const modeTeams = getTeamsForMode(this.gameMode);

    for (let i = 0; i < count; i++) {
      const botId = `crew-${i + 1}-${Math.random().toString(36).slice(2, 6)}`;
      const hId = HERO_POOL[i % HERO_POOL.length];
      const hero = HERO_DEFINITIONS[hId];
      const candidateName = names[i] || `Lagos Grill #${i + 1}`;

      let botTeam: TeamId | undefined;
      if (modeTeams.length > 0) {
        let minTeam = modeTeams[0];
        let minCount = Infinity;
        for (const t of modeTeams) {
          const c = Object.values(this.players).filter((p) => p.team === t).length;
          if (c < minCount) {
            minCount = c;
            minTeam = t;
          }
        }
        botTeam = minTeam;
      }

      const spawn = selectTacticalSpawn({
        spawnPoints: this.spawnPoints,
        walls: this.walls,
        existingPlayers: Object.values(this.players),
        gameMode: this.gameMode,
        team: botTeam,
        captureZones: this.captureZones,
        searchDestroy: this.searchDestroy,
      });

      this.botIds.add(botId);
      const npc: PlayerState = {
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
      applyCharacterSpawnTraits(npc);
      this.players[botId] = npc;
    }
  }

  private getSafeRespawn(player: PlayerState): { x: number; y: number; angle: number } {
    return selectTacticalSpawn({
      spawnPoints: this.spawnPoints,
      walls: this.walls,
      existingPlayers: Object.values(this.players).filter((p) => p.id !== player.id),
      gameMode: this.gameMode,
      team: player.team,
      captureZones: this.captureZones,
      searchDestroy: this.searchDestroy,
    });
  }

  private desiredLocalVx: number = 0;
  private desiredLocalVy: number = 0;

  public setLocalInput(moveX: number, moveY: number, angle: number, isSprint: boolean = false) {
    if (this.isMatchEnded || this.phase === 'countdown' || this.phase === 'break') return;
    const p = this.players[this.localPlayerId];
    if (!p || !p.isAlive) return;
    if ((p.paralyzedUntil || 0) > Date.now()) {
      p.vx = 0;
      p.vy = 0;
      return;
    }

    p.angle = angle;
    const hero = HERO_DEFINITIONS[p.heroId];
    let speed = hero.speed * p.speedMultiplier;
    if (hasSkill(p.skills, 'okunkun_phantom')) speed *= 1.12;
    if (p.abilityActive?.type === 'shield' && !isOyekuHero(p.heroId)) speed *= 1.18;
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
    const isStopping = this.desiredLocalVx === 0 && this.desiredLocalVy === 0;
    const blend = isStopping ? 0.36 : 0.28;
    p.vx += (this.desiredLocalVx - p.vx) * blend;
    p.vy += (this.desiredLocalVy - p.vy) * blend;
    if (Math.hypot(p.vx, p.vy) < 4 && isStopping) {
      p.vx = 0;
      p.vy = 0;
    }
  }

  /**
   * Enforces strict respawn-only swap rule:
   * - While alive in battle, swaps queue to `pendingHeroId` until player is eliminated & respawns.
   * - While waiting to respawn (`!isAlive`), swaps immediately!
   */
  public selectHero(heroId: HeroId): boolean {
    const p = this.players[this.localPlayerId];
    const hero = HERO_DEFINITIONS[heroId];
    if (!p || !hero) return false;

    if (p.isAlive && this.phase === 'playing') {
      p.pendingHeroId = heroId;
      return false;
    }

    p.pendingHeroId = undefined;
    p.heroId = heroId;
    applyCharacterSpawnTraits(p);
    return true;
  }

  public equipLoadout(weaponId: WeaponId, effectId: EffectId): boolean {
    const p = this.players[this.localPlayerId];
    if (!p) return false;

    if (p.isAlive && this.phase === 'playing') {
      p.pendingWeaponId = weaponId;
      p.pendingEffectId = effectId;
      return false;
    }

    p.pendingWeaponId = undefined;
    p.pendingEffectId = undefined;
    p.weaponId = weaponId;
    p.effectId = effectId;
    const customWeapon = CUSTOM_WEAPONS[weaponId];
    if (customWeapon) {
      p.maxAmmo = customWeapon.maxAmmo;
      p.ammo = customWeapon.maxAmmo;
    }
    return true;
  }

  public equipSkills(skills: CombatSkillId[]): boolean {
    const p = this.players[this.localPlayerId];
    if (!p) return false;
    const next = Array.from(new Set(skills)).slice(0, 2);

    if (p.isAlive && this.phase === 'playing') {
      p.pendingSkills = next;
      return false;
    }

    p.pendingSkills = undefined;
    p.skills = next;
    applyCharacterSpawnTraits(p);
    return true;
  }

  public setTurrets(count: number) {
    const p = this.players[this.localPlayerId];
    if (!p) return;
    p.turretInventory = Math.max(0, Math.min(TURRET_CONFIG.maxInventory, count));
  }

  public useAbility(playerId: string = this.localPlayerId) {
    if (this.isMatchEnded || this.phase !== 'playing') return;
    const p = this.players[playerId];
    if (!p || !p.isAlive) return;
    const now = Date.now();
    if (now < p.abilityReadyAt || (p.paralyzedUntil || 0) > now) return;

    const hero = HERO_DEFINITIONS[p.heroId];
    const cooldownSec = hero.abilityCooldown * (hasSkill(p.skills, 'alagbede_tech') ? 0.78 : 1);
    p.abilityReadyAt = now + cooldownSec * 1000;

    if (isSundayHero(hero.id)) {
      // Sunday Dagboru: Throw spinning royal sword (2 per life) + brief speed boost
      if ((p.swordsLeft ?? 0) > 0) {
        p.swordsLeft = (p.swordsLeft ?? 1) - 1;
        this.companions.push({
          id: `sword-${now}-${Math.random().toString(36).slice(2, 6)}`,
          kind: 'sword',
          ownerId: p.id,
          ownerTeam: p.team,
          x: p.x + Math.cos(p.angle) * (MAP_CONFIG.playerRadius + 14),
          y: p.y + Math.sin(p.angle) * (MAP_CONFIG.playerRadius + 14),
          vx: Math.cos(p.angle) * 690,
          vy: Math.sin(p.angle) * 690,
          angle: p.angle,
          hp: 999,
          maxHp: 999,
          createdAt: now,
          expiresAt: now + 900,
        });
      }
      p.speedMultiplier = 1.25;
      this.boostExpirations[p.id] = { ...(this.boostExpirations[p.id] || {}), speedEndsAt: now + 3500 };
    } else if (isJakitiHero(hero.id)) {
      // Jakiti Jagun: Sends 3 cloaked Dark Spirit Ghosts along line of sight that slow/paralyze hit enemies
      for (const offset of [-0.14, 0, 0.14]) {
        const ang = p.angle + offset;
        this.companions.push({
          id: `spirit-${now}-${Math.random().toString(36).slice(2, 6)}`,
          kind: 'dark_spirit',
          ownerId: p.id,
          ownerTeam: p.team,
          x: p.x + Math.cos(ang) * (MAP_CONFIG.playerRadius + 18),
          y: p.y + Math.sin(ang) * (MAP_CONFIG.playerRadius + 18),
          vx: Math.cos(ang) * 320,
          vy: Math.sin(ang) * 320,
          angle: ang,
          hp: 260,
          maxHp: 260,
          createdAt: now,
          expiresAt: now + 2600,
          bulletResist: 0.75,
        });
      }
    } else if (isOyekuHero(hero.id)) {
      // Oyeku Okanran: Shadow Warp Jump (2 per life) + deploy 2 robotic red-eyed Hunter Hounds + acoustic scan
      if ((p.teleportsLeft ?? 0) > 0) {
        p.teleportsLeft = (p.teleportsLeft ?? 1) - 1;
        const jumpTarget = resolveWallCollision(
          p.x + Math.cos(p.angle) * 210,
          p.y + Math.sin(p.angle) * 210,
          MAP_CONFIG.playerRadius + 2,
          this.walls
        );
        p.x = jumpTarget.x;
        p.y = jumpTarget.y;
      }
      for (const offset of [-0.45, 0.45]) {
        const spawnH = resolveWallCollision(
          p.x + Math.cos(p.angle + offset) * 42,
          p.y + Math.sin(p.angle + offset) * 42,
          14,
          this.walls
        );
        this.companions.push({
          id: `hound-${now}-${Math.random().toString(36).slice(2, 6)}`,
          kind: 'hound',
          ownerId: p.id,
          ownerTeam: p.team,
          x: spawnH.x,
          y: spawnH.y,
          vx: 0,
          vy: 0,
          angle: p.angle,
          hp: 220,
          maxHp: 220,
          createdAt: now,
          expiresAt: now + 18_000,
          bulletResist: 0.2,
        });
      }
      p.abilityActive = { type: 'scan', endsAt: now + hero.abilityDuration * 1000 };
    } else {
      // Akanji Ekun: Leopard Shield & Surge
      p.abilityActive = { type: 'shield', endsAt: now + hero.abilityDuration * 1000 };
      p.speedMultiplier = 1.25;
      this.boostExpirations[p.id] = {
        ...(this.boostExpirations[p.id] || {}),
        speedEndsAt: now + hero.abilityDuration * 1000,
      };
    }

    if (!p.silentSteps) {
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
    const baseReloadTime = isPistol
      ? DEFAULT_PISTOL_STATS.reloadTime
      : customWeapon
      ? customWeapon.reloadTime
      : hero.reloadTime;
    const reloadTime = baseReloadTime * (hasSkill(p.skills, 'osun_fury') ? 0.82 : 1);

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
      damage: hasSkill(p.skills, 'ogun_ironbreaker') ? 504 : 420,
    });
    return true;
  }

  public finishAndSyncEarly() {
    if (this.isMatchEnded) return;
    const local = this.players[this.localPlayerId];
    if (!local) return;

    if (isTeamGameMode(this.gameMode)) {
      const teams = getTeamsForMode(this.gameMode);
      const bestTeam = [...teams].sort((a, b) => (this.teamScores[b] || 0) - (this.teamScores[a] || 0))[0] || 'alpha';
      this.endMatch(getTeamDisplayName(bestTeam));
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

    if (this.phase === 'countdown') {
      if (now >= this.phaseEndsAt) {
        this.phase = 'playing';
      } else {
        return;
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
        if (this.gameMode === 'br' || this.gameMode === 'search_and_destroy') {
          p.respawnAt = 0;
          continue;
        }
        if (p.respawnAt > 0 && now >= p.respawnAt) {
          const spawn = this.getSafeRespawn(p);
          p.x = spawn.x;
          p.y = spawn.y;
          p.angle = spawn.angle;
          p.isAlive = true;
          p.respawnAt = 0;
          applyCharacterSpawnTraits(p);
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

      if ((p.paralyzedUntil || 0) > now) {
        p.vx = 0;
        p.vy = 0;
      } else if (p.vx !== 0 || p.vy !== 0) {
        const slowMult = (this.slowUntil[id] || 0) > now ? 0.85 : 1;
        const resolved = resolveWallCollision(
          p.x + p.vx * dt * slowMult,
          p.y + p.vy * dt * slowMult,
          MAP_CONFIG.playerRadius,
          this.walls
        );
        p.x = resolved.x;
        p.y = resolved.y;

        if (!p.silentSteps && (!p.abilityActive || p.abilityActive.type !== 'camo') && Math.random() < 0.08) {
          this.soundEchoes.push({
            id: `echo-${Math.random().toString(36).slice(2)}`,
            x: p.x,
            y: p.y,
            type: 'footstep',
            sourcePlayerId: p.id,
            timestamp: now,
            radius: hasSkill(p.skills, 'okunkun_phantom')
              ? MAP_CONFIG.echoSoundRadius * 0.55
              : MAP_CONFIG.echoSoundRadius,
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

    updateJakitiDemonicStates(this.players, this.gameMode, this.walls);

    stepCompanions({
      companions: this.companions,
      players: this.players,
      walls: this.walls,
      gameMode: this.gameMode,
      dt,
      now,
      hitTrack: this.companionHitTrack,
      onHitPlayer: (target, dmg, ownerId, paralyzeMs) => {
        if (paralyzeMs) {
          target.paralyzedUntil = Math.max(target.paralyzedUntil || 0, now + paralyzeMs);
        }
        this.damagePlayer(target, dmg, ownerId);
      },
    });

    if (this.gameMode === 'tdm' || this.gameMode === 'tdm_warzone') {
      const domRes = stepCaptureZones(this.captureZones, this.players, dt, now, {
        team: this.dominationTeam,
        endsAt: this.dominationEndsAt,
      });
      this.dominationTeam = domRes.dominationTeam;
      this.dominationEndsAt = domRes.dominationEndsAt;
      if (domRes.instantWinner) {
        this.endMatch(getTeamDisplayName(domRes.instantWinner));
        return;
      }
      for (const p of Object.values(this.players)) {
        if (!p.isAlive || !hasSkill(p.skills, 'ase_capturer')) continue;
        const inZone = this.captureZones.some((z) => Math.hypot(p.x - z.x, p.y - z.y) <= z.radius);
        if (inZone && p.hp < p.maxHp) {
          p.hp = Math.min(p.maxHp, p.hp + 12 * dt);
        }
      }
    }

    if (this.gameMode === 'search_and_destroy' && this.searchDestroy) {
      this.stepSearchDestroy(now);
      if (this.isMatchEnded) return;
    }

    this.updateAutoFire(now);
    this.updateBullets(dt);
    this.updateBurns(now);
    this.updateTurrets(dt, now);
    this.updateGrenades(dt, now);
    this.updateSafeZone(dt, now);
    this.updatePickups(now);

    this.soundEchoes = this.soundEchoes.filter((e) => now - e.timestamp < 1800);
    this.checkMatchConditions(now);
  }

  private stepSearchDestroy(now: number) {
    const snd = this.searchDestroy;
    if (!snd) return;

    const aliveAttackers = Object.values(this.players).filter((p) => p.isAlive && p.team === snd.attackingTeam);
    const aliveDefenders = Object.values(this.players).filter((p) => p.isAlive && p.team === snd.defendingTeam);

    // Objective token pickup / carrier advance
    if (!snd.tokenCarrierId && snd.roundPhase === 'active' && snd.tokenX !== undefined && snd.tokenY !== undefined) {
      for (const att of aliveAttackers) {
        if (Math.hypot(att.x - snd.tokenX, att.y - snd.tokenY) <= 44) {
          snd.tokenCarrierId = att.id;
          break;
        }
      }
    }
    if (snd.tokenCarrierId && snd.roundPhase === 'active') {
      const carrier = this.players[snd.tokenCarrierId];
      if (!carrier || !carrier.isAlive) {
        snd.tokenX = carrier?.x ?? snd.siteX;
        snd.tokenY = carrier?.y ?? snd.siteY;
        snd.tokenCarrierId = null;
      } else if (Math.hypot(carrier.x - snd.siteX, carrier.y - snd.siteY) <= snd.siteRadius * 0.7) {
        snd.roundPhase = 'planted';
        snd.plantedBy = carrier.name;
        snd.plantEndsAt = now + 22_000;
      }
    }

    let roundWinner: TeamId | null = null;
    if (aliveDefenders.length === 0) {
      roundWinner = snd.attackingTeam;
    } else if (snd.roundPhase === 'planted' && snd.plantEndsAt && now >= snd.plantEndsAt) {
      roundWinner = snd.attackingTeam;
    } else if (snd.roundPhase === 'active' && aliveAttackers.length === 0) {
      roundWinner = snd.defendingTeam;
    } else if (now >= snd.roundEndsAt && snd.roundPhase === 'active') {
      roundWinner = snd.defendingTeam;
    } else if (snd.roundPhase === 'planted') {
      // Defender standing cleanly on site when no attackers are near defuses
      const defuserNear = aliveDefenders.some((d) => Math.hypot(d.x - snd.siteX, d.y - snd.siteY) < 55);
      const attackerNear = aliveAttackers.some((a) => Math.hypot(a.x - snd.siteX, a.y - snd.siteY) < 95);
      if (defuserNear && !attackerNear && snd.plantEndsAt && snd.plantEndsAt - now < 15_000) {
        roundWinner = snd.defendingTeam;
      }
    }

    if (roundWinner) {
      snd.roundScores[roundWinner] = (snd.roundScores[roundWinner] || 0) + 1;
      this.teamScores = { ...snd.roundScores };

      const aScore = snd.roundScores.alpha || 0;
      const bScore = snd.roundScores.bravo || 0;
      // Check series victory: best of 8 + Round 9 tiebreaker if 4-4
      if (snd.round >= 8 && aScore !== bScore) {
        this.endMatch(aScore > bScore ? 'Squad Alpha' : 'Squad Bravo');
        return;
      }
      if (snd.round >= 9 || aScore >= 5 || bScore >= 5) {
        this.endMatch(aScore >= bScore ? 'Squad Alpha' : 'Squad Bravo');
        return;
      }

      // Advance to next round cleanly
      const nextRound = snd.round + 1;
      this.searchDestroy = createSearchDestroyState(this.walls, nextRound, snd.roundScores, now);
      this.bullets = [];
      this.grenades = [];
      this.companions = [];
      for (const p of Object.values(this.players)) {
        const sp = selectTacticalSpawn({
          spawnPoints: this.spawnPoints,
          walls: this.walls,
          existingPlayers: [],
          gameMode: this.gameMode,
          team: p.team,
          searchDestroy: this.searchDestroy,
        });
        p.x = sp.x;
        p.y = sp.y;
        p.angle = sp.angle;
        p.isAlive = true;
        applyCharacterSpawnTraits(p);
      }
    }
  }

  private updateBotAi(now: number) {
    const aliveList = Object.values(this.players).filter((p) => p.isAlive);

    for (const bId of this.botIds) {
      const bot = this.players[bId];
      if (!bot || !bot.isAlive) continue;
      if ((bot.paralyzedUntil || 0) > now) {
        bot.vx = 0;
        bot.vy = 0;
        continue;
      }
      const hero = HERO_DEFINITIONS[bot.heroId];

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
      const detectRange = Math.min(860, Math.max(580, hero.fireRange * 1.45));

      for (const other of aliveList) {
        if (other.id === bot.id) continue;
        if (areTeammates(this.gameMode, bot, other)) continue;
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
      } else if ((this.gameMode === 'tdm' || this.gameMode === 'tdm_warzone') && this.captureZones.length > 0) {
        // Rival crews advance toward uncaptured or enemy capture zones
        const targetZone =
          this.captureZones.find((z) => z.ownerTeam !== bot.team && z.state !== 'neutral_locked') ||
          this.captureZones[0];
        const ang = Math.atan2(targetZone.y - bot.y, targetZone.x - bot.x);
        bot.angle = ang;
        bot.vx = Math.cos(ang) * (hero.speed * 0.78);
        bot.vy = Math.sin(ang) * (hero.speed * 0.78);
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
      if ((shooter.paralyzedUntil || 0) > now) {
        shooter.isShooting = false;
        shooter.targetPlayerId = null;
        continue;
      }
      const hero = HERO_DEFINITIONS[shooter.heroId];
      const customWeapon =
        shooter.weaponId && CUSTOM_WEAPONS[shooter.weaponId]
          ? CUSTOM_WEAPONS[shooter.weaponId]
          : null;
      const effectiveRange = customWeapon ? customWeapon.fireRange : hero.fireRange;
      const effectiveRate = customWeapon ? customWeapon.fireRate : hero.fireRate;

      let foundTarget: { id: string; x: number; y: number } | null = null;
      let closestTargetDist = effectiveRange;

      for (const target of alivePlayers) {
        if (target.id === shooter.id) continue;
        if (areTeammates(this.gameMode, shooter, target)) continue;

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

      for (const comp of this.companions) {
        if ((comp.kind !== 'hound' && comp.kind !== 'dark_spirit') || comp.hp <= 0) continue;
        if (comp.ownerId === shooter.id) continue;
        if (areTeammates(this.gameMode, shooter, { team: comp.ownerTeam })) continue;

        const dx = comp.x - shooter.x;
        const dy = comp.y - shooter.y;
        const dist = Math.hypot(dx, dy);
        if (dist > effectiveRange) continue;

        const angleToComp = Math.atan2(dy, dx);
        const diff = Math.abs(angleDiff(angleToComp, shooter.angle));
        if (diff > hero.fireAngle / 2) continue;

        if (!hasLineOfSight(shooter.x, shooter.y, comp.x, comp.y, this.walls)) continue;

        if (dist < closestTargetDist) {
          closestTargetDist = dist;
          foundTarget = comp;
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

  private fireWeapon(shooter: PlayerState, target: { x: number; y: number }, now: number) {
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

      let hitCompIdx = -1;
      for (let cIdx = this.companions.length - 1; cIdx >= 0; cIdx--) {
        const comp = this.companions[cIdx];
        if (comp.kind === 'sword' || comp.ownerId === b.shooterId) continue;
        if (areTeammates(this.gameMode, shooter, { team: comp.ownerTeam })) continue;
        const c = closestApproach(px, py, b.x, b.y, comp.x, comp.y);
        if (c.dist <= 24 && c.t < hitT) {
          hitT = c.t;
          hitTurretIdx = -1;
          hitCompIdx = cIdx;
          hitPlayer = null;
        }
      }

      for (let tIdx = this.turrets.length - 1; tIdx >= 0; tIdx--) {
        const t = this.turrets[tIdx];
        if (t.ownerId === b.shooterId) continue;
        if (areTeammates(this.gameMode, shooter, t)) continue;
        const c = closestApproach(px, py, b.x, b.y, t.x, t.y);
        if (c.dist <= 26 && c.t < hitT) {
          hitT = c.t;
          hitTurretIdx = tIdx;
          hitCompIdx = -1;
          hitPlayer = null;
        }
      }

      for (const pId in this.players) {
        const p = this.players[pId];
        if (!p.isAlive || p.id === b.shooterId) continue;
        if (b.hitIds?.includes(p.id)) continue;
        if (areTeammates(this.gameMode, shooter, p)) continue;
        const c = closestApproach(px, py, b.x, b.y, p.x, p.y);
        if (c.dist <= MAP_CONFIG.playerRadius + 4 && c.t < hitT) {
          hitT = c.t;
          hitTurretIdx = -1;
          hitCompIdx = -1;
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

      if (hitCompIdx >= 0) {
        b.x = px + stepX * hitT;
        b.y = py + stepY * hitT;
        const comp = this.companions[hitCompIdx];
        const resist = comp.bulletResist || 0;
        const weaponDef = b.weaponId && CUSTOM_WEAPONS[b.weaponId] ? CUSTOM_WEAPONS[b.weaponId] : null;
        const weaponMult = comp.kind === 'hound' ? (weaponDef?.antiArmorMult ?? 1) : 1;
        const skillMult = hasSkill(shooter?.skills, 'ogun_ironbreaker') ? 1.65 : 1;
        const dmg = Math.max(4, Math.round(b.damage * (1 - resist) * weaponMult * skillMult));
        comp.hp -= dmg;
        const destroyed = comp.hp <= 0;
        if (b.shooterId === this.localPlayerId) {
          this.callbacks.onHit?.({
            x: comp.x,
            y: comp.y,
            damage: dmg,
            isArmor: comp.kind === 'hound',
            isKill: destroyed,
            incoming: false,
            weaponId: b.weaponId,
            juice: weaponDef?.juice,
          });
        }
        if (destroyed) {
          if (shooter) shooter.score += 25;
          this.callbacks.onExplosion?.(comp.x, comp.y);
          this.companions.splice(hitCompIdx, 1);
        }
        this.bullets.splice(i, 1);
        continue;
      }

      if (hitTurretIdx >= 0) {
        b.x = px + stepX * hitT;
        b.y = py + stepY * hitT;
        const t = this.turrets[hitTurretIdx];
        const turretSkillMult = hasSkill(shooter?.skills, 'ogun_ironbreaker') ? 1.65 : 1;
        t.hp -= b.damage * turretSkillMult;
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
      if (areTeammates(this.gameMode, attacker, p)) continue;
      const dist = Math.hypot(p.x - x, p.y - y);
      if (dist <= radius) {
        this.damagePlayer(p, damage * (1 - (dist / radius) * 0.4), attackerId);
      }
    }

    // Grenades / explosions deal heavy full blast damage to Dark Spirit Ghosts & turrets
    for (let cIdx = this.companions.length - 1; cIdx >= 0; cIdx--) {
      const comp = this.companions[cIdx];
      if (comp.kind === 'sword' || areTeammates(this.gameMode, attacker, { team: comp.ownerTeam })) continue;
      const dist = Math.hypot(comp.x - x, comp.y - y);
      if (dist <= radius) {
        comp.hp -= damage * 1.35 * (1 - (dist / radius) * 0.3);
        if (comp.hp <= 0) this.companions.splice(cIdx, 1);
      }
    }

    for (const t of this.turrets) {
      if (t.hp <= 0) continue;
      if (areTeammates(this.gameMode, attacker, t)) continue;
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
    if (areTeammates(this.gameMode, attacker, victim)) return 0;

    const hadArmor = victim.armor > 0;
    // Jakiti Jagun's demonic armor grants 25% damage resistance
    let damage = Math.round(rawDamage * (victim.isDemonic ? 0.75 : 1));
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

    if (this.gameMode === 'br' || this.gameMode === 'search_and_destroy') {
      victim.respawnAt = 0;
      if (this.gameMode === 'br') {
        const aliveRemaining = Object.values(this.players).filter((p) => p.isAlive).length;
        victim.brPlacement = aliveRemaining + 1;
      }
    } else {
      victim.respawnAt = now + 3500;
    }

    if ((this.gameMode === 'tdm' || this.gameMode === 'tdm_warzone') && victim.team) {
      this.teamLives[victim.team] = Math.max(0, (this.teamLives[victim.team] ?? 100) - 1);
    }

    const result = this.scoring.resolveElimination(victim, attacker, this.players, {
      now,
      isHeadshot,
      gameMode: this.gameMode,
    });

    if (attacker) {
      attacker.killStreak = result.meta.killStreak;
      attacker.multiKillCount = result.meta.multiKill;
      if ((this.gameMode === 'tdm' || this.gameMode === 'tdm_warzone') && attacker.team) {
        this.teamScores[attacker.team] = (this.teamScores[attacker.team] || 0) + 1;
      }
      if (attacker.isAlive && hasSkill(attacker.skills, 'osun_fury')) {
        attacker.speedMultiplier = Math.max(attacker.speedMultiplier, 1.15);
        this.boostExpirations[attacker.id] = {
          ...(this.boostExpirations[attacker.id] || {}),
          speedEndsAt: Math.max(this.boostExpirations[attacker.id]?.speedEndsAt || 0, now + 3000),
        };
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

    if (this.gameMode === 'tdm' || this.gameMode === 'tdm_warzone') {
      const teams = getTeamsForMode(this.gameMode);
      const aliveTeams = teams.filter((t) => (this.teamLives[t] ?? 0) > 0);
      if (aliveTeams.length <= 1) {
        const winTeam = aliveTeams[0] || [...teams].sort((a, b) => (this.teamScores[b] || 0) - (this.teamScores[a] || 0))[0];
        this.endMatch(getTeamDisplayName(winTeam));
      }
    } else if (this.gameMode === 'br') {
      const local = this.players[this.localPlayerId];
      if (victim.id === this.localPlayerId) {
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
            local.score += 150;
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

      let nearestTarget: { id: string; x: number; y: number } | null = null;
      let nearestDist = TURRET_CONFIG.range;
      for (const p of alivePlayers) {
        if (p.id === turret.ownerId) continue;
        if (areTeammates(this.gameMode, turret, p)) continue;
        const dist = Math.hypot(p.x - turret.x, p.y - turret.y);
        if (dist <= TURRET_CONFIG.range && hasLineOfSight(turret.x, turret.y, p.x, p.y, this.walls)) {
          if (dist < nearestDist) {
            nearestDist = dist;
            nearestTarget = p;
          }
        }
      }
      for (const comp of this.companions) {
        if ((comp.kind !== 'hound' && comp.kind !== 'dark_spirit') || comp.hp <= 0) continue;
        if (comp.ownerId === turret.ownerId) continue;
        if (areTeammates(this.gameMode, turret, { team: comp.ownerTeam })) continue;
        const dist = Math.hypot(comp.x - turret.x, comp.y - turret.y);
        if (dist <= TURRET_CONFIG.range && hasLineOfSight(turret.x, turret.y, comp.x, comp.y, this.walls)) {
          if (dist < nearestDist) {
            nearestDist = dist;
            nearestTarget = comp;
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

        const healBoost = hasSkill(player.skills, 'isegun_vanguard') ? 1.25 : 1;
        if (p.type === 'health' && player.hp < player.maxHp) {
          player.hp = Math.min(player.maxHp, player.hp + Math.round(p.amount * healBoost));
          picked = true;
        } else if (p.type === 'armor' && player.armor < player.maxArmor) {
          player.armor = Math.min(player.maxArmor, player.armor + Math.round(p.amount * healBoost));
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
    if (this.isMatchEnded || this.phase !== 'playing') return;
    if (now >= this.matchStartedAt + this.matchDurationMs) {
      if (isTeamGameMode(this.gameMode)) {
        const teams = getTeamsForMode(this.gameMode);
        const topTeam = [...teams].sort((a, b) => (this.teamLives[b] ?? this.teamScores[b] ?? 0) - (this.teamLives[a] ?? this.teamScores[a] ?? 0))[0] || 'alpha';
        this.endMatch(getTeamDisplayName(topTeam));
      } else {
        const ranked = Object.values(this.players).sort(
          (a, b) => b.score - a.score || b.kills - a.kills
        );
        this.endMatch(ranked[0]?.name || 'Match Concluded');
      }
    }
  }

  public rotateToNextMap() {
    this.mapId = getNextMapId(this.mapId);
    const local = this.players[this.localPlayerId];
    this.initMatch({
      playerName: local?.name || 'WARRIOR',
      heroId: local?.heroId || 'assault',
      gameMode: this.gameMode,
      mapId: this.mapId,
      team: local?.team,
      weaponId: local?.weaponId,
      effectId: local?.effectId,
      turretCount: local?.turretInventory,
      roomId: this.roomId,
      skinId: local?.skinId,
      trailId: local?.trailId,
      skills: local?.skills,
      botCount: this.configuredBotCount,
    });
  }

  private endMatch(winnerName: string) {
    if (this.isMatchEnded) return;
    this.isMatchEnded = true;
    this.phase = 'break';
    this.phaseEndsAt = Date.now() + 30_000;
    this.matchWinner = winnerName;

    const local = this.players[this.localPlayerId];
    const isVictory = local
      ? (isTeamGameMode(this.gameMode) &&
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
      teamScores: isTeamGameMode(this.gameMode) ? { ...this.teamScores } : undefined,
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
    const remainingSec =
      this.phase === 'countdown' || this.phase === 'break'
        ? Math.max(0, Math.ceil((this.phaseEndsAt - now) / 1000))
        : Math.max(0, Math.floor((this.matchStartedAt + this.matchDurationMs - now) / 1000));
    return {
      players: this.players,
      bullets: this.bullets,
      turrets: this.turrets,
      grenades: this.grenades,
      companions: this.companions,
      captureZones: this.captureZones,
      searchDestroy: this.searchDestroy,
      soundEchoes: this.soundEchoes,
      pickups: this.pickups.filter((p) => !p.respawnTime || now >= p.respawnTime),
      recentKills: this.recentKills,
      serverTime: now,
      gameMode: this.gameMode,
      mapId: this.mapId,
      phase: this.phase,
      phaseEndsAt: this.phaseEndsAt,
      teamScores: this.teamScores,
      teamLives: this.teamLives,
      dominationTeam: this.dominationTeam,
      dominationEndsAt: this.dominationEndsAt,
      enableBots: this.configuredBotCount > 0,
      safeZone: this.safeZone,
      matchEndsAt: this.matchStartedAt + this.matchDurationMs,
      matchTimeRemaining: remainingSec,
      isMatchEnded: this.isMatchEnded,
      matchWinner: this.matchWinner,
      spectatorCount: 0,
      maxServerCapacity: 1 + this.configuredBotCount,
      connectedPlayersCount: 1,
      sectorMmoInfo: this.roomId.includes('sector')
        ? resolveSectorMmoInfo(this.roomId)
        : undefined,
    };
  }
}
