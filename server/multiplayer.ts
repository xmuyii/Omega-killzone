import http from 'http';
import crypto from 'crypto';
import { WebSocketServer, WebSocket } from 'ws';
import {
  ActiveGrenade,
  Bullet,
  Bush,
  CaptureZone,
  CombatSkillId,
  CompanionUnit,
  CustomRoomConfig,
  EffectId,
  GameMode,
  GameWorldState,
  HeroId,
  KillEvent,
  MapId,
  MatchPhase,
  Pickup,
  PlayerState,
  SafeZoneState,
  SearchDestroyState,
  SoundEcho,
  TeamId,
  Turret,
  Wall,
  WeaponId,
} from '../src/types/game';
import { HERO_DEFINITIONS, MAP_CONFIG, DEFAULT_PISTOL_STATS } from '../src/game/constants';
import { generateMap } from '../src/game/mapData';
import { CUSTOM_WEAPONS, SPECIAL_EFFECTS, TURRET_CONFIG, hasSkill } from '../src/game/loadoutData';
import { pickBusinessNames } from '../src/game/botUtils';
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
} from '../src/game/modeLogic';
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

const WAITING_LIST_DURATION_MS = 45_000;
const COUNTDOWN_DURATION_MS = 8_000;
const BREAK_DURATION_MS = 30_000;
const DEFAULT_ROOM_PLAYERS = 8; // 4v4 default
const MAX_ROOM_PLAYERS = 18;
const TICK_RATE_MS = 40; // 25Hz server-authoritative loop

const HERO_POOL: HeroId[] = ['sniper', 'shotgun', 'assault', 'marksman'];

const VALID_MODES: GameMode[] = ['ffa', 'tdm', 'tdm_warzone', 'br', 'search_and_destroy', 'training'];
const VALID_MAPS: MapId[] = ['cyber-complex', 'bunker-9', 'neon-slums', 'desert-outpost'];

export interface WaitingWarrior {
  id: string;
  name: string;
  heroId: HeroId;
  team?: TeamId;
  weaponId: WeaponId;
  effectId: EffectId;
  turretCount: number;
  skinId?: string;
  trailId?: string;
  skills?: CombatSkillId[];
  joinedAt: number;
}

interface ClientConn {
  ws: WebSocket;
  playerId: string;
  roomId: string | null;
}

class SharedMatchRoom {
  public readonly id: string;
  public roomName: string;
  public gameMode: GameMode;
  public mapId: MapId;
  public phase: MatchPhase = 'waiting';
  public phaseEndsAt: number = 0;
  public waitEndsAt: number;
  public customConfig: CustomRoomConfig;
  public waitingPlayers: Map<string, WaitingWarrior> = new Map();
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
  public companions: CompanionUnit[] = [];
  public captureZones: CaptureZone[] = [];
  public searchDestroy?: SearchDestroyState;
  public soundEchoes: SoundEcho[] = [];
  public recentKills: KillEvent[] = [];
  public teamScores: Record<string, number> = { alpha: 0, bravo: 0 };
  public teamLives: Record<string, number> = { alpha: 100, bravo: 100 };
  public dominationTeam: TeamId | null = null;
  public dominationEndsAt: number = 0;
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
  private companionHitTrack: Map<string, Set<string>> = new Map();
  private lastWaitBroadcastAt: number = 0;

  constructor(id: string, gameMode: GameMode, mapId: MapId, config?: Partial<CustomRoomConfig>) {
    this.id = id;
    this.gameMode = gameMode;
    this.mapId = mapId;
    const maxP =
      typeof config?.maxPlayers === 'number'
        ? Math.max(2, Math.min(MAX_ROOM_PLAYERS, Math.floor(config.maxPlayers)))
        : DEFAULT_ROOM_PLAYERS;
    const botC =
      typeof config?.botCount === 'number'
        ? Math.max(0, Math.min(MAX_ROOM_PLAYERS - 1, Math.floor(config.botCount)))
        : Math.max(0, maxP - 1);

    this.customConfig = {
      roomName: (config?.roomName || `Arena ${id}`).slice(0, 28),
      maxPlayers: maxP,
      botCount: botC,
      isPrivate: Boolean(config?.isPrivate),
      inviteCode: config?.inviteCode || id,
      creatorId: config?.creatorId,
    };
    this.roomName = this.customConfig.roomName || `Arena ${id}`;
    this.waitEndsAt = Date.now() + WAITING_LIST_DURATION_MS;
    this.matchDurationMs = SharedMatchRoom.durationForMode(gameMode);
  }

  private static durationForMode(mode: GameMode): number {
    if (mode === 'tdm' || mode === 'tdm_warzone') return 600_000;
    if (mode === 'search_and_destroy') return 960_000;
    if (mode === 'br') return 360_000;
    return 300_000;
  }

  public canHotJoin(): boolean {
    if (this.gameMode === 'br' && (this.phase === 'playing' || this.phase === 'countdown')) {
      return false; // BR mid-match join strictly locked
    }
    return this.getHumanCount() < this.customConfig.maxPlayers;
  }

  public addWaitingPlayer(ws: WebSocket, op: WaitingWarrior) {
    if (this.waitingPlayers.size === 0 && this.phase === 'waiting') {
      this.waitEndsAt = Date.now() + WAITING_LIST_DURATION_MS;
      if (!this.customConfig.creatorId) this.customConfig.creatorId = op.id;
    }

    const modeTeams = getTeamsForMode(this.gameMode);
    if (modeTeams.length > 0 && (!op.team || !modeTeams.includes(op.team))) {
      let minTeam = modeTeams[0];
      let minCount = Infinity;
      for (const t of modeTeams) {
        const c = Array.from(this.waitingPlayers.values()).filter((p) => p.team === t).length;
        if (c < minCount) {
          minCount = c;
          minTeam = t;
        }
      }
      op.team = minTeam;
    }

    this.sockets.set(op.id, ws);
    this.waitingPlayers.set(op.id, op);

    if (this.phase === 'playing' || this.phase === 'countdown') {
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
    } else if (this.phase === 'break') {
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
    const modeTeams = getTeamsForMode(this.gameMode);
    // Team-switching locked during Search & Destroy active match
    const allowTeamChange =
      this.gameMode !== 'search_and_destroy' || this.phase === 'waiting';
    if (allowTeamChange && team && modeTeams.includes(team)) {
      op.team = team;
    }
    if (this.phase === 'waiting') {
      this.broadcastWaitingRoom(true);
    } else if (this.phase === 'playing' || this.phase === 'countdown') {
      this.selectHeroInMatch(playerId, op.heroId);
    }
  }

  public updateCustomConfig(playerId: string, patch: Partial<CustomRoomConfig>) {
    // Only creator can modify config while creator is still in room
    if (this.customConfig.creatorId && this.customConfig.creatorId !== playerId) return;
    if (typeof patch.maxPlayers === 'number') {
      this.customConfig.maxPlayers = Math.max(2, Math.min(MAX_ROOM_PLAYERS, Math.floor(patch.maxPlayers)));
    }
    if (typeof patch.botCount === 'number') {
      this.customConfig.botCount = Math.max(0, Math.min(MAX_ROOM_PLAYERS - 1, Math.floor(patch.botCount)));
    }
    if (typeof patch.isPrivate === 'boolean') {
      this.customConfig.isPrivate = patch.isPrivate;
    }
    if (typeof patch.roomName === 'string' && patch.roomName.trim()) {
      this.customConfig.roomName = patch.roomName.trim().slice(0, 28);
      this.roomName = this.customConfig.roomName;
    }
    this.broadcastWaitingRoom(true);
  }

  public removePlayer(playerId: string) {
    this.sockets.delete(playerId);
    this.waitingPlayers.delete(playerId);
    this.playerInputs.delete(playerId);
    if (this.customConfig.creatorId === playerId) {
      // Lock creator controls once original creator departs
      this.customConfig.creatorId = '__locked__';
    }
    if (this.players[playerId]) {
      delete this.players[playerId];
    }
    if (this.phase === 'waiting') {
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
    if (this.phase !== 'waiting') return;
    const now = Date.now();
    if (!force && now - this.lastWaitBroadcastAt < 900) return;
    this.lastWaitBroadcastAt = now;

    const secondsRemaining = Math.max(0, Math.ceil((this.waitEndsAt - now) / 1000));
    this.broadcast({
      type: 'waiting_room_update',
      roomId: this.id,
      roomName: this.roomName,
      gameMode: this.gameMode,
      mapId: this.mapId,
      status: this.phase,
      waitEndsAt: this.waitEndsAt,
      secondsRemaining,
      maxPlayers: this.customConfig.maxPlayers,
      botCount: this.customConfig.botCount,
      isPrivate: this.customConfig.isPrivate,
      creatorId: this.customConfig.creatorId,
      players: Array.from(this.waitingPlayers.values()).map((p) => ({
        id: p.id,
        name: p.name,
        heroId: p.heroId,
        team: p.team,
        joinedAt: p.joinedAt,
      })),
    });
  }

  public startMatchNow(isRotation: boolean = false) {
    if (this.waitingPlayers.size === 0) return;
    if (!isRotation && this.phase !== 'waiting') return;

    const now = Date.now();
    this.phase = 'countdown';
    this.phaseEndsAt = now + COUNTDOWN_DURATION_MS;
    this.matchStartedAt = this.phaseEndsAt;
    this.matchDurationMs = SharedMatchRoom.durationForMode(this.gameMode);

    const map = generateMap(this.mapId);
    this.walls = map.walls;
    this.bushes = map.bushes;
    this.pickups = map.pickups.map((p) => ({ ...p }));
    this.spawnPoints = map.spawnPoints;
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

    for (const op of this.waitingPlayers.values()) {
      this.spawnHumanInActiveMatch(op);
    }

    const desiredBots = Math.min(
      this.customConfig.botCount,
      Math.max(0, this.customConfig.maxPlayers - this.waitingPlayers.size)
    );
    if (desiredBots > 0) {
      this.spawnBots(desiredBots);
    }

    const snapshot = this.getWorldState();
    for (const op of this.waitingPlayers.values()) {
      if (isRotation) {
        this.sendToPlayer(op.id, {
          type: 'map_transition',
          mapId: this.mapId,
          gameMode: this.gameMode,
          walls: this.walls,
          bushes: this.bushes,
        });
      }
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

  private spawnHumanInActiveMatch(op: WaitingWarrior) {
    const hero = HERO_DEFINITIONS[op.heroId] || HERO_DEFINITIONS.assault;
    const customWeapon = CUSTOM_WEAPONS[op.weaponId] || null;
    const maxAmmo = customWeapon ? customWeapon.maxAmmo : hero.maxAmmo;
    const modeTeams = getTeamsForMode(this.gameMode);
    let assignedTeam: TeamId | undefined = undefined;
    if (modeTeams.length > 0) {
      if (op.team && modeTeams.includes(op.team)) {
        assignedTeam = op.team;
      } else {
        let minTeam = modeTeams[0];
        let minCount = Infinity;
        for (const t of modeTeams) {
          const c = Object.values(this.players).filter((p) => p.team === t).length;
          if (c < minCount) {
            minCount = c;
            minTeam = t;
          }
        }
        assignedTeam = minTeam;
      }
    }

    const spawn = selectTacticalSpawn({
      spawnPoints: this.spawnPoints,
      walls: this.walls,
      existingPlayers: Object.values(this.players),
      gameMode: this.gameMode,
      team: assignedTeam,
      captureZones: this.captureZones,
      searchDestroy: this.searchDestroy,
    });

    const p: PlayerState = {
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
      skills: op.skills ? [...op.skills].slice(0, 2) : [],
    };
    applyCharacterSpawnTraits(p);
    this.players[op.id] = p;
  }

  private spawnBots(count: number) {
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
        skinId: randomBotSkin(hId),
        trailId: 'none',
      };
      applyCharacterSpawnTraits(npc);
      this.players[botId] = npc;
    }
  }

  public setInput(playerId: string, moveX: number, moveY: number, angle: number, isSprint: boolean) {
    if (this.phase !== 'playing') return;
    this.playerInputs.set(playerId, {
      moveX: Number.isFinite(moveX) ? Math.max(-1, Math.min(1, moveX)) : 0,
      moveY: Number.isFinite(moveY) ? Math.max(-1, Math.min(1, moveY)) : 0,
      angle: Number.isFinite(angle) ? angle : 0,
      isSprint: Boolean(isSprint),
    });
  }

  /**
   * Strict Respawn-Only Loadout Lock:
   * - While alive in active combat, queue `pendingHeroId` until player respawns.
   * - While dead (`!isAlive`) or pre-combat, apply immediately.
   */
  public selectHeroInMatch(playerId: string, heroId: HeroId) {
    const p = this.players[playerId];
    const hero = HERO_DEFINITIONS[heroId];
    if (!p || !hero) return;

    if (p.isAlive && this.phase === 'playing') {
      p.pendingHeroId = heroId;
      return;
    }
    p.pendingHeroId = undefined;
    p.heroId = heroId;
    applyCharacterSpawnTraits(p);
  }

  public equipLoadoutInMatch(playerId: string, weaponId: WeaponId, effectId: EffectId) {
    const p = this.players[playerId];
    if (!p) return;

    if (p.isAlive && this.phase === 'playing') {
      p.pendingWeaponId = weaponId;
      p.pendingEffectId = effectId;
      return;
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
  }

  public equipSkillsInMatch(playerId: string, skills: CombatSkillId[]) {
    const p = this.players[playerId];
    if (!p) return;
    const next = Array.from(new Set(skills)).slice(0, 2);

    if (p.isAlive && this.phase === 'playing') {
      p.pendingSkills = next;
      return;
    }
    p.pendingSkills = undefined;
    p.skills = next;
    applyCharacterSpawnTraits(p);
  }

  public useAbility(playerId: string) {
    if (this.phase !== 'playing') return;
    const p = this.players[playerId];
    if (!p || !p.isAlive) return;
    const now = Date.now();
    if (now < p.abilityReadyAt || (p.paralyzedUntil || 0) > now) return;

    const hero = HERO_DEFINITIONS[p.heroId];
    const cooldownSec = hero.abilityCooldown * (hasSkill(p.skills, 'alagbede_tech') ? 0.78 : 1);
    p.abilityReadyAt = now + cooldownSec * 1000;

    if (isSundayHero(hero.id)) {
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

  public reload(playerId: string) {
    if (this.phase !== 'playing') return;
    const p = this.players[playerId];
    if (!p || !p.isAlive || p.isReloading) return;

    const hero = HERO_DEFINITIONS[p.heroId];
    const customWeapon = p.weaponId && CUSTOM_WEAPONS[p.weaponId] ? CUSTOM_WEAPONS[p.weaponId] : null;
    const maxAmmo = p.isUsingPistol ? DEFAULT_PISTOL_STATS.maxAmmo : customWeapon ? customWeapon.maxAmmo : hero.maxAmmo;
    const baseReloadTime = p.isUsingPistol ? DEFAULT_PISTOL_STATS.reloadTime : customWeapon ? customWeapon.reloadTime : hero.reloadTime;
    const reloadTime = baseReloadTime * (hasSkill(p.skills, 'osun_fury') ? 0.82 : 1);
    if (p.ammo >= maxAmmo) return;

    p.isReloading = true;
    p.reloadEndsAt = Date.now() + reloadTime * 1000;
  }

  public deployTurret(playerId: string) {
    if (this.phase !== 'playing') return;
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
    if (this.phase !== 'playing') return;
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
      damage: hasSkill(p.skills, 'ogun_ironbreaker') ? 504 : 420,
    });
  }

  public tick(now: number, dt: number) {
    if (this.phase === 'waiting') {
      if (this.waitingPlayers.size > 0 && now >= this.waitEndsAt) {
        this.startMatchNow(false);
      } else {
        this.broadcastWaitingRoom(false);
      }
      return;
    }

    if (this.phase === 'countdown') {
      if (now >= this.phaseEndsAt) {
        this.phase = 'playing';
      }
      this.broadcast({ type: 'world_update', world: this.getWorldState() });
      return;
    }

    if (this.phase === 'break') {
      if (now >= this.phaseEndsAt && this.waitingPlayers.size > 0) {
        this.mapId = getNextMapId(this.mapId);
        this.startMatchNow(true);
      } else {
        this.broadcast({ type: 'world_update', world: this.getWorldState() });
      }
      return;
    }

    if (this.phase !== 'playing') return;

    const accelBlend = 1 - Math.exp(-18 * dt);
    for (const [id, inp] of this.playerInputs.entries()) {
      const p = this.players[id];
      if (!p || !p.isAlive) continue;
      if ((p.paralyzedUntil || 0) > now) {
        p.vx = 0;
        p.vy = 0;
        continue;
      }
      p.angle = inp.angle;
      const hero = HERO_DEFINITIONS[p.heroId];
      let speed = hero.speed * p.speedMultiplier;
      if (hasSkill(p.skills, 'okunkun_phantom')) speed *= 1.12;
      if (p.abilityActive?.type === 'shield' && !isOyekuHero(p.heroId)) speed *= 1.18;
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
        if (this.gameMode === 'br' || this.gameMode === 'search_and_destroy') {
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
            captureZones: this.captureZones,
            searchDestroy: this.searchDestroy,
          });
          p.x = spawn.x;
          p.y = spawn.y;
          p.angle = spawn.angle;
          p.isAlive = true;
          p.respawnAt = 0;
          applyCharacterSpawnTraits(p);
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

      if ((p.paralyzedUntil || 0) > now) {
        p.vx = 0;
        p.vy = 0;
      } else if (p.vx !== 0 || p.vy !== 0) {
        const resolved = resolveWallCollision(p.x + p.vx * dt, p.y + p.vy * dt, MAP_CONFIG.playerRadius, this.walls);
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

      p.isInBush = this.bushes.some((b) => Math.hypot(p.x - b.x, p.y - b.y) <= b.radius);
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
      if (this.phase !== 'playing') return;
    }

    this.updateAutoFire(now);
    this.updateBullets(dt);
    this.updateTurrets(dt, now);
    this.updateGrenades(dt, now);
    this.updateSafeZone(dt, now);
    this.updatePickups(now);

    this.soundEchoes = this.soundEchoes.filter((e) => now - e.timestamp < 1800);

    if (now >= this.matchStartedAt + this.matchDurationMs) {
      if (isTeamGameMode(this.gameMode)) {
        const teams = getTeamsForMode(this.gameMode);
        const topTeam = [...teams].sort((a, b) => (this.teamLives[b] ?? this.teamScores[b] ?? 0) - (this.teamLives[a] ?? this.teamScores[a] ?? 0))[0] || 'alpha';
        this.endMatch(getTeamDisplayName(topTeam));
      } else {
        const ranked = Object.values(this.players).sort((a, b) => b.score - a.score || b.kills - a.kills);
        this.endMatch(ranked[0]?.name || 'Match Concluded');
      }
      return;
    }

    this.broadcast({ type: 'world_update', world: this.getWorldState() });
  }

  private stepSearchDestroy(now: number) {
    const snd = this.searchDestroy;
    if (!snd) return;

    const aliveAttackers = Object.values(this.players).filter((p) => p.isAlive && p.team === snd.attackingTeam);
    const aliveDefenders = Object.values(this.players).filter((p) => p.isAlive && p.team === snd.defendingTeam);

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
    if (aliveDefenders.length === 0) roundWinner = snd.attackingTeam;
    else if (snd.roundPhase === 'planted' && snd.plantEndsAt && now >= snd.plantEndsAt) roundWinner = snd.attackingTeam;
    else if (snd.roundPhase === 'active' && aliveAttackers.length === 0) roundWinner = snd.defendingTeam;
    else if (now >= snd.roundEndsAt && snd.roundPhase === 'active') roundWinner = snd.defendingTeam;
    else if (snd.roundPhase === 'planted') {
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
      if ((snd.round >= 8 && aScore !== bScore) || snd.round >= 9 || aScore >= 5 || bScore >= 5) {
        this.endMatch(aScore >= bScore ? 'Squad Alpha' : 'Squad Bravo');
        return;
      }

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
      const customWeapon = shooter.weaponId && CUSTOM_WEAPONS[shooter.weaponId] ? CUSTOM_WEAPONS[shooter.weaponId] : null;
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

      for (const comp of this.companions) {
        if ((comp.kind !== 'hound' && comp.kind !== 'dark_spirit') || comp.hp <= 0) continue;
        if (comp.ownerId === shooter.id) continue;
        if (areTeammates(this.gameMode, shooter, { team: comp.ownerTeam })) continue;

        const dx = comp.x - shooter.x;
        const dy = comp.y - shooter.y;
        const dist = Math.hypot(dx, dy);
        if (dist > effectiveRange) continue;

        const diff = Math.abs(angleDiff(Math.atan2(dy, dx), shooter.angle));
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
    const activeWeaponId = isPistol ? undefined : (weapon?.id || shooter.weaponId || 'standard');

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
      let hitCompIdx = -1;
      let hitPlayer: PlayerState | null = null;
      let lateral = 0;

      for (let cIdx = this.companions.length - 1; cIdx >= 0; cIdx--) {
        const comp = this.companions[cIdx];
        if (comp.kind === 'sword' || comp.ownerId === b.shooterId) continue;
        if (areTeammates(this.gameMode, shooter, { team: comp.ownerTeam })) continue;
        const c = closestApproach(px, py, b.x, b.y, comp.x, comp.y);
        if (c.dist <= 24 && c.t < hitT) {
          hitT = c.t;
          hitCompIdx = cIdx;
          hitTurretIdx = -1;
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
        this.bullets.splice(i, 1);
        continue;
      }

      if (hitT !== Number.POSITIVE_INFINITY) {
        b.x = px + stepX * hitT;
        b.y = py + stepY * hitT;
      }

      if (hitCompIdx >= 0) {
        const comp = this.companions[hitCompIdx];
        const resist = comp.bulletResist || 0;
        const weaponDef = b.weaponId && CUSTOM_WEAPONS[b.weaponId] ? CUSTOM_WEAPONS[b.weaponId] : null;
        const weaponMult = comp.kind === 'hound' ? (weaponDef?.antiArmorMult ?? 1) : 1;
        const skillMult = hasSkill(shooter?.skills, 'ogun_ironbreaker') ? 1.65 : 1;
        const dmg = Math.max(4, Math.round(b.damage * (1 - resist) * weaponMult * skillMult));
        comp.hp -= dmg;
        const destroyed = comp.hp <= 0;
        this.broadcast({
          type: 'damage_fx',
          victimId: comp.id,
          attackerId: b.shooterId,
          shooterId: b.shooterId,
          x: comp.x,
          y: comp.y,
          damage: dmg,
          isArmor: comp.kind === 'hound',
          isKill: destroyed,
          weaponId: b.weaponId,
        });
        if (destroyed) {
          if (shooter) shooter.score += 25;
          this.broadcast({ type: 'explosion_fx', x: comp.x, y: comp.y });
          this.companions.splice(hitCompIdx, 1);
        }
        this.bullets.splice(i, 1);
        continue;
      }

      if (hitTurretIdx >= 0) {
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
      if (areTeammates(this.gameMode, attacker, p)) continue;
      const dist = Math.hypot(p.x - x, p.y - y);
      if (dist <= radius) this.damagePlayer(p, damage * (1 - (dist / radius) * 0.4), attackerId);
    }

    for (let cIdx = this.companions.length - 1; cIdx >= 0; cIdx--) {
      const comp = this.companions[cIdx];
      if (comp.kind === 'sword' || areTeammates(this.gameMode, attacker, { team: comp.ownerTeam })) continue;
      const dist = Math.hypot(comp.x - x, comp.y - y);
      if (dist <= radius) {
        comp.hp -= damage * 1.35 * (1 - (dist / radius) * 0.3);
        if (comp.hp <= 0) this.companions.splice(cIdx, 1);
      }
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
    if (areTeammates(this.gameMode, attacker, victim)) return;

    const hadArmor = victim.armor > 0;
    let damage = Math.round(rawDamage * (victim.isDemonic ? 0.75 : 1));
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

    if (this.gameMode === 'br' || this.gameMode === 'search_and_destroy') {
      victim.respawnAt = 0;
      if (this.gameMode === 'br') {
        victim.brPlacement = Object.values(this.players).filter((p) => p.isAlive).length + 1;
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

    victim.killStreak = 0;
    victim.multiKillCount = 0;

    for (const a of result.assists) {
      const assister = this.players[a.assisterId];
      if (assister) assister.assists = (assister.assists || 0) + 1;
      this.callbacksPlaceholder?.();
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

    if (this.gameMode === 'tdm' || this.gameMode === 'tdm_warzone') {
      const teams = getTeamsForMode(this.gameMode);
      const aliveTeams = teams.filter((t) => (this.teamLives[t] ?? 0) > 0);
      if (aliveTeams.length <= 1) {
        const winTeam = aliveTeams[0] || [...teams].sort((a, b) => (this.teamScores[b] || 0) - (this.teamScores[a] || 0))[0];
        this.endMatch(getTeamDisplayName(winTeam));
      }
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

  private callbacksPlaceholder?: () => void;

  private updateTurrets(dt: number, now: number) {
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
        if (dist <= TURRET_CONFIG.range && hasLineOfSight(turret.x, turret.y, p.x, p.y, this.walls) && dist < nearestDist) {
          nearestDist = dist;
          nearestTarget = p;
        }
      }
      for (const comp of this.companions) {
        if ((comp.kind !== 'hound' && comp.kind !== 'dark_spirit') || comp.hp <= 0) continue;
        if (comp.ownerId === turret.ownerId) continue;
        if (areTeammates(this.gameMode, turret, { team: comp.ownerTeam })) continue;
        const dist = Math.hypot(comp.x - turret.x, comp.y - turret.y);
        if (dist <= TURRET_CONFIG.range && hasLineOfSight(turret.x, turret.y, comp.x, comp.y, this.walls) && dist < nearestDist) {
          nearestDist = dist;
          nearestTarget = comp;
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
    if (this.phase === 'break' || this.phase === 'ended') return;
    const now = Date.now();
    this.phase = 'break';
    this.phaseEndsAt = now + BREAK_DURATION_MS;
    this.matchWinner = winnerName;
    const durationSeconds = Math.max(1, Math.round((now - this.matchStartedAt) / 1000));

    for (const [playerId] of this.sockets.entries()) {
      const p = this.players[playerId];
      const isVictory = p
        ? (isTeamGameMode(this.gameMode) && p.team && winnerName.toLowerCase().includes(p.team)) ||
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
        winner: winnerName,
        teamScores: isTeamGameMode(this.gameMode) ? { ...this.teamScores } : undefined,
        coinsAwarded,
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
          teamScores: isTeamGameMode(this.gameMode) ? { ...this.teamScores } : undefined,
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
      enableBots: this.botIds.size > 0,
      safeZone: this.safeZone,
      matchEndsAt: this.matchStartedAt + this.matchDurationMs,
      matchTimeRemaining: remainingSec,
      isMatchEnded: this.phase === 'break' || this.phase === 'ended',
      matchWinner: this.matchWinner,
      spectatorCount: 0,
      maxServerCapacity: this.customConfig.maxPlayers,
      connectedPlayersCount: this.sockets.size,
      customConfig: this.customConfig,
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

  public createCustomRoom(params: {
    roomName?: string;
    gameMode?: GameMode;
    mapId?: MapId;
    maxPlayers?: number;
    botCount?: number;
    isPrivate?: boolean;
    creatorId?: string;
  }) {
    const mode: GameMode = VALID_MODES.includes(params.gameMode as GameMode) ? (params.gameMode as GameMode) : 'ffa';
    const mapId: MapId = VALID_MAPS.includes(params.mapId as MapId) ? (params.mapId as MapId) : 'cyber-complex';
    const roomId = `KZ-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    const room = new SharedMatchRoom(roomId, mode, mapId, {
      roomName: params.roomName,
      maxPlayers: params.maxPlayers ?? DEFAULT_ROOM_PLAYERS,
      botCount: params.botCount,
      isPrivate: params.isPrivate,
      inviteCode: roomId,
      creatorId: params.creatorId,
    });
    this.rooms.set(roomId, room);
    return room;
  }

  public listRooms(filters?: { mode?: string; openOnly?: boolean; phase?: string; includePrivate?: boolean }) {
    return Array.from(this.rooms.values())
      .filter((r) => {
        if (!filters?.includePrivate && r.customConfig.isPrivate) return false;
        if (filters?.mode && filters.mode !== 'all' && r.gameMode !== filters.mode) return false;
        if (filters?.openOnly && !r.canHotJoin()) return false;
        if (filters?.phase && filters.phase !== 'all' && r.phase !== filters.phase) return false;
        return true;
      })
      .map((r) => ({
        id: r.id,
        name: r.roomName,
        mode: r.gameMode,
        gameMode: r.gameMode,
        mapId: r.mapId,
        phase: r.phase,
        status: r.phase === 'playing' || r.phase === 'countdown' ? 'in_progress' : r.phase === 'break' ? 'break' : 'waiting',
        playerCount: r.getHumanCount(),
        maxPlayers: r.customConfig.maxPlayers,
        botCount: r.customConfig.botCount,
        isPrivate: r.customConfig.isPrivate,
        creatorId: r.customConfig.creatorId,
        secondsRemaining: r.phase === 'waiting' ? Math.max(0, Math.ceil((r.waitEndsAt - Date.now()) / 1000)) : 0,
      }));
  }

  public handleConnection(ws: WebSocket) {
    const conn: ClientConn = {
      ws,
      playerId: `wr-${crypto.randomBytes(4).toString('hex')}`,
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

    if (msg.type === 'join_queue' || msg.type === 'join') {
      if (conn.roomId) {
        this.rooms.get(conn.roomId)?.removePlayer(conn.playerId);
      }

      const mode: GameMode = VALID_MODES.includes(msg.gameMode) ? msg.gameMode : 'ffa';
      const mapId: MapId = VALID_MAPS.includes(msg.mapId) ? msg.mapId : 'cyber-complex';
      const requestedCode =
        typeof msg.roomId === 'string'
          ? msg.roomId.replace(/[^a-zA-Z0-9_-]/g, '').toUpperCase().slice(0, 20)
          : '';

      let targetRoom: SharedMatchRoom | undefined;
      if (requestedCode) {
        targetRoom = this.rooms.get(requestedCode);
        if (targetRoom && !targetRoom.canHotJoin()) {
          // Spill over to next fresh room on next map if locked or full
          const nextMap = getNextMapId(targetRoom.mapId);
          const spillId = `KZ-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
          targetRoom = new SharedMatchRoom(spillId, targetRoom.gameMode, nextMap, {
            ...msg.customConfig,
            creatorId: conn.playerId,
          });
          this.rooms.set(spillId, targetRoom);
        } else if (!targetRoom || targetRoom.phase === 'ended') {
          targetRoom = new SharedMatchRoom(requestedCode, mode, mapId, {
            ...msg.customConfig,
            creatorId: conn.playerId,
          });
          this.rooms.set(requestedCode, targetRoom);
        }
      } else {
        for (const r of this.rooms.values()) {
          if (!r.customConfig.isPrivate && r.gameMode === mode && r.canHotJoin()) {
            targetRoom = r;
            break;
          }
        }
        if (!targetRoom) {
          const genId = `KZ-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
          targetRoom = new SharedMatchRoom(genId, mode, mapId, {
            ...msg.customConfig,
            creatorId: conn.playerId,
          });
          this.rooms.set(genId, targetRoom);
        }
      }

      conn.roomId = targetRoom.id;
      const cleanName = (typeof msg.name === 'string' ? msg.name : 'WARRIOR').trim().slice(0, 16) || 'WARRIOR';
      const heroId: HeroId = HERO_DEFINITIONS[msg.heroId as HeroId] ? (msg.heroId as HeroId) : 'assault';

      targetRoom.addWaitingPlayer(conn.ws, {
        id: conn.playerId,
        name: cleanName,
        heroId,
        team: msg.team,
        weaponId: (msg.weaponId as WeaponId) || 'standard',
        effectId: (msg.effectId as EffectId) || 'neon_cyan',
        turretCount: typeof msg.turretCount === 'number' ? Math.max(0, Math.min(3, msg.turretCount)) : 1,
        skinId: typeof msg.skinId === 'string' ? msg.skinId : undefined,
        trailId: typeof msg.trailId === 'string' ? msg.trailId : undefined,
        skills: Array.isArray(msg.skills) ? msg.skills.slice(0, 2) : [],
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
      case 'update_room_config':
        if (msg.customConfig) room.updateCustomConfig(conn.playerId, msg.customConfig);
        break;
      case 'start_match_now':
        room.startMatchNow(false);
        break;
      case 'input':
        room.setInput(conn.playerId, msg.moveX, msg.moveY, msg.angle, msg.isSprint);
        break;
      case 'select_hero':
        room.selectHeroInMatch(conn.playerId, msg.heroId);
        break;
      case 'equip_loadout':
        room.equipLoadoutInMatch(conn.playerId, msg.weaponId, msg.effectId);
        break;
      case 'equip_skills':
        room.equipSkillsInMatch(conn.playerId, Array.isArray(msg.skills) ? msg.skills : []);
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
  console.log('[Multiplayer] WebSocket arena server attached on /ws (5 modes, custom 2-18 player rooms, 30s rotation)');
  return wss;
}
