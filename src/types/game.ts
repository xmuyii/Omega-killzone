export type HeroId =
  | 'sniper'
  | 'shotgun'
  | 'assault'
  | 'marksman'
  | 'titan'
  | 'stalker'
  | 'valkyrie'
  | 'bastion'
  | 'mirage'
  | 'sparkle'
  | 'firefly'
  | 'raven';

export type GameMode = 'ffa' | 'tdm' | 'tdm_warzone' | 'br' | 'search_and_destroy' | 'training';
export type TeamId = 'alpha' | 'bravo' | 'charlie' | 'delta';
export type MapId = 'cyber-complex' | 'bunker-9' | 'neon-slums' | 'desert-outpost';
export type MatchPhase = 'waiting' | 'countdown' | 'playing' | 'break' | 'ended';

export type StreakType =
  | 'double_kill'
  | 'triple_kill'
  | 'quad_kill'
  | 'mega_kill'
  | 'killing_spree'
  | 'rampage'
  | 'dominating'
  | 'unstoppable'
  | 'godlike'
  | 'shutdown'
  | 'first_blood'
  | 'headshot'
  | 'clutch';

export interface StreakEvent {
  id: string;
  killerId: string;
  killerName: string;
  killerTeam?: TeamId;
  victimName: string;
  streakType: StreakType;
  title: string;
  subtitle: string;
  count: number;
  bonusPoints: number;
  isMultiKill: boolean;
  isLifeStreak: boolean;
  isShutdown: boolean;
  timestamp: number;
}

export type WeaponId =
  | 'standard'
  | 'ar15_elite'
  | 'dual_smg'
  | 'dragonfire_shotgun'
  | 'plasma_carbine'
  | 'void_railgun'
  | 'arc_blaster'
  | 'oshosi_arrowgun'
  | 'ogun_lmg'
  | 'sango_stormcaster'
  | 'osun_brassgun';

export type EffectId = 'neon_cyan' | 'crimson_blood' | 'void_purple' | 'golden_royale';

export interface WeaponJuice {
  shake: number;
  hitStopMs: number;
  tone: 'tick' | 'thump' | 'crack' | 'zap' | 'ring';
}

export interface CustomWeaponDef {
  id: WeaponId;
  name: string;
  category: string;
  cost: number;
  damage: number;
  fireRate: number;
  fireRange: number;
  bulletSpeed: number;
  bulletSpread: number;
  pellets: number;
  maxAmmo: number;
  reloadTime: number;
  color: string;
  description: string;
  specializedHeroName?: string;
  upgradeTier?: string;
  statBonusText?: string;
  traits?: string[];
  antiArmorMult?: number;
  juice?: WeaponJuice;
}

export type CombatSkillId =
  | 'osun_fury'
  | 'ogun_ironbreaker'
  | 'ase_capturer'
  | 'okunkun_phantom'
  | 'isegun_vanguard'
  | 'alagbede_tech';

export interface CombatSkillDef {
  id: CombatSkillId;
  name: string;
  yoruba: string;
  archetype: 'Slayer' | 'Anti-Armor' | 'Objective' | 'Stealth' | 'Juggernaut' | 'Tactician';
  recommendedModes: GameMode[];
  unlockLevel: number;
  unlockCost: number;
  color: string;
  summary: string;
  effectLines: string[];
}

export interface CustomEffectDef {
  id: EffectId;
  name: string;
  cost: number;
  color: string;
  glowColor: string;
  description: string;
}

export interface SafeZoneState {
  centerX: number;
  centerY: number;
  radius: number;
  targetRadius: number;
  shrinkSpeed: number;
  phase: number;
  maxPhases: number;
  nextShrinkTime: number;
  isShrinking: boolean;
  dps: number;
}

export type SafeZone = SafeZoneState;

export interface Turret {
  id: string;
  ownerId: string;
  ownerName?: string;
  team?: TeamId;
  x: number;
  y: number;
  angle: number;
  hp: number;
  maxHp: number;
  targetPlayerId: string | null;
  lastFiredAt: number;
}

export interface MatchVoteState {
  isVoting: boolean;
  votingEndsAt: number;
  mapVotes: Record<string, MapId>;
  modeVotes: Record<string, GameMode>;
  winnerMap?: MapId;
  winnerMode?: GameMode;
}

export type VotingState = MatchVoteState;

export interface CaptureZone {
  id: string;
  label: string;
  x: number;
  y: number;
  radius: number;
  ownerTeam: TeamId | null;
  capturingTeam: TeamId | null;
  progress: number; // 0 to 1
  state: 'neutral' | 'controlled' | 'neutralizing' | 'neutral_locked' | 'capturing';
  neutralLockEndsAt?: number;
}

export interface SearchDestroyState {
  round: number;
  maxRounds: number;
  attackingTeam: TeamId;
  defendingTeam: TeamId;
  roundScores: Record<TeamId, number>;
  roundEndsAt: number;
  roundPhase: 'active' | 'planted' | 'round_end';
  siteX: number;
  siteY: number;
  siteRadius: number;
  plantedBy?: string;
  plantEndsAt?: number;
  tokenCarrierId?: string | null;
  tokenX?: number;
  tokenY?: number;
  roundWinner?: TeamId | null;
}

export interface CompanionUnit {
  id: string;
  kind: 'sword' | 'dark_spirit' | 'hound';
  ownerId: string;
  ownerTeam?: TeamId;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  hp: number;
  maxHp: number;
  targetId?: string | null;
  createdAt: number;
  expiresAt: number;
  bulletResist?: number;
}

export interface CustomRoomConfig {
  roomName?: string;
  maxPlayers: number; // 2 to 18, default 8 (4v4)
  botCount: number;   // Rival business crew count
  isPrivate: boolean;
  inviteCode?: string;
  creatorId?: string;
}

export interface AssistEvent {
  assisterId: string;
  assisterName: string;
  assisterTeam?: TeamId;
  victimName: string;
  points: number;
  timestamp: number;
}

export interface HeroDefinition {
  id: HeroId;
  name: string;
  title: string;
  role: 'Assault' | 'Tank' | 'Sniper' | 'Shotgun' | 'Artillery' | 'Recon';
  description: string;
  color: string;
  accentColor: string;
  maxHp: number;
  maxArmor: number;
  speed: number;
  // Weapon stats
  weaponName: string;
  fireRange: number;        // in pixels
  fireAngle: number;        // in radians (cone width)
  bulletDamage: number;
  bulletSpeed: number;
  fireRate: number;         // rounds per second
  burstCount: number;       // shots per burst
  burstDelay: number;       // delay between bursts in ms
  bulletSpread: number;     // inaccuracy in radians
  pellets: number;          // pellets per shot (e.g. shotgun)
  maxAmmo: number;
  reloadTime: number;       // in seconds
  // Ability
  abilityName: string;
  abilityIcon: string;
  abilityDescription: string;
  abilityCooldown: number;  // in seconds
  abilityDuration: number;  // in seconds (0 if instant)
}

export interface Wall {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  type: 'wall' | 'crate' | 'pillar';
}

export interface Bush {
  id: string;
  x: number;
  y: number;
  radius: number;
}

export type PickupType = 'health' | 'armor' | 'ammo' | 'speed_boost' | 'damage_boost' | 'turret' | 'grenade';

export interface Pickup {
  id: string;
  type: PickupType;
  x: number;
  y: number;
  amount: number;
  respawnTime?: number;
}

export interface ActiveGrenade {
  id: string;
  ownerId: string;
  ownerName?: string;
  team?: TeamId;
  x: number;
  y: number;
  vx: number;
  vy: number;
  explodesAt: number;
  radius: number;
  damage: number;
}

export interface SoundEcho {
  id: string;
  x: number;
  y: number;
  type: 'footstep' | 'gunfire' | 'reload' | 'ability';
  sourcePlayerId: string;
  timestamp: number;
  radius: number;
  angle?: number;
}

export interface Bullet {
  id: string;
  shooterId: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  damage: number;
  distanceTraveled: number;
  maxDistance: number;
  heroId: HeroId;
  color: string;
  isExplosive?: boolean;
  isTurret?: boolean;
  effectColor?: string;
  weaponId?: WeaponId;
  pierceLeft?: number;
  hitIds?: string[];
}

export interface ActiveAbility {
  type: 'camo' | 'shield' | 'scan' | 'leap';
  endsAt: number;
  value?: number;
}

export interface PlayerState {
  id: string;
  name: string;
  heroId: HeroId;
  team?: TeamId;
  x: number;
  y: number;
  angle: number;           // Facing / aiming angle in radians
  vx: number;
  vy: number;
  hp: number;
  maxHp: number;
  armor: number;
  maxArmor: number;
  ammo: number;
  maxAmmo: number;
  isReloading: boolean;
  reloadEndsAt: number;
  score: number;
  kills: number;
  assists: number;
  deaths: number;
  isAlive: boolean;
  respawnAt: number;
  isBot: boolean;
  isShooting: boolean;
  targetPlayerId: string | null;
  // Ability state
  abilityReadyAt: number;
  abilityActive: ActiveAbility | null;
  isInBush: boolean;
  speedMultiplier: number;
  damageMultiplier: number;
  ping?: number;
  // Killstreak state
  killStreak?: number;
  multiKillCount?: number;
  // Weapon loadout & Turrets
  weaponId?: WeaponId;
  effectId?: EffectId;
  turretInventory?: number;
  grenadeInventory?: number;
  isUsingPistol?: boolean;
  primaryAmmo?: number;
  maxPrimaryAmmo?: number;
  brPlacement?: number;
  hasBounty?: boolean;
  bountyReward?: number;
  bountyId?: string;
  bountyReason?: string;
  homeSector?: number;
  isTimedOut?: boolean;
  timeoutUntil?: number;
  skinId?: string;
  trailId?: string;
  emblemId?: string;
  camoId?: string;
  rankTier?: RankTierId;
  level?: number;
  // Respawn-locked pending loadout & hero-specific combat state
  pendingHeroId?: HeroId;
  pendingWeaponId?: WeaponId;
  pendingEffectId?: EffectId;
  skills?: CombatSkillId[];
  pendingSkills?: CombatSkillId[];
  isDemonic?: boolean;
  paralyzedUntil?: number;
  swordsLeft?: number;
  teleportsLeft?: number;
  silentSteps?: boolean;
}

export interface KillEvent {
  killerId: string;
  killerName: string;
  killerHero: HeroId;
  killerTeam?: TeamId;
  killerWeapon?: string;
  killerHp?: number;
  killerMaxHp?: number;
  killerArmor?: number;
  killerMaxArmor?: number;
  distance?: number;
  victimId: string;
  victimName: string;
  victimHero: HeroId;
  victimTeam?: TeamId;
  killStreak?: number;
  multiKill?: number;
  isShutdown?: boolean;
  isHeadshot?: boolean;
  isClutch?: boolean;
  scoreAwarded?: number;
  xpAwarded?: number;
  timestamp: number;
}

export interface MmoBounty {
  bountyId: string;
  targetId?: string;
  targetName: string;
  targetHomeSector?: number;
  postedByName: string;
  rewardGold: number;
  reason?: string;
  status: string;
}

export interface MmoCommanderOccupant {
  userId?: string;
  username: string;
  level?: number;
  totalPower?: number;
  powerTier?: string;
  baseName?: string;
  baseHqLevel?: number;
  allianceId?: string;
  warPoints?: number;
  baseShielded?: boolean;
  isBountyHunter?: boolean;
}

export interface MmoSectorLiveState {
  sectorId: number;
  dominance?: any;
  occupancy?: any;
  lastPhaseName?: string;
  lastUpdated?: string;
  eventLog?: Array<{
    timestamp: string;
    type: string;
    message: string;
    commander?: string;
    kills?: number;
    victory?: boolean;
  }>;
  occupants: MmoCommanderOccupant[];
  bounties: MmoBounty[];
}

export interface SectorMmoInfo {
  sectorId: string;
  sectorNumber: string;
  sectorName: string;
  mmoContext: string;
  baseStatus: string;
  resourceNode: string;
  isFrontlineCombatZone: boolean;
  liveState?: MmoSectorLiveState;
}

export interface GameWorldState {
  players: Record<string, PlayerState>;
  bullets: Bullet[];
  turrets: Turret[];
  grenades?: ActiveGrenade[];
  companions?: CompanionUnit[];
  captureZones?: CaptureZone[];
  searchDestroy?: SearchDestroyState;
  soundEchoes: SoundEcho[];
  pickups: Pickup[];
  recentKills: KillEvent[];
  serverTime: number;
  gameMode?: GameMode;
  mapId?: MapId;
  phase?: MatchPhase;
  phaseEndsAt?: number;
  teamScores?: Record<string, number>;
  teamLives?: Record<string, number>;
  dominationTeam?: TeamId | null;
  dominationEndsAt?: number;
  enableBots?: boolean;
  safeZone?: SafeZoneState;
  votingState?: MatchVoteState;
  matchEndsAt?: number;
  matchTimeRemaining?: number;
  isMatchEnded?: boolean;
  matchWinner?: string;
  spectatorCount?: number;
  maxServerCapacity?: number;
  connectedPlayersCount?: number;
  customConfig?: CustomRoomConfig;
  sectorMmoInfo?: SectorMmoInfo;
}

export type ClientMessage =
  | {
      type: 'join';
      name: string;
      heroId: HeroId;
      roomId?: string;
      gameMode?: GameMode;
      team?: TeamId;
      enableBots?: boolean;
      weaponId?: WeaponId;
      effectId?: EffectId;
      turretCount?: number;
      isSpectator?: boolean;
      homeSector?: number;
      isTeleport?: boolean;
      skinId?: string;
      trailId?: string;
      skills?: CombatSkillId[];
      customConfig?: CustomRoomConfig;
    }
  | { type: 'select_hero'; heroId: HeroId }
  | { type: 'input'; moveX: number; moveY: number; angle: number; isSprint?: boolean }
  | { type: 'use_ability' }
  | { type: 'reload' }
  | { type: 'place_turret' }
  | { type: 'throw_grenade' }
  | { type: 'toggle_weapon' }
  | { type: 'buy_item'; itemId: string }
  | { type: 'cast_vote'; mapId?: MapId; gameMode?: GameMode }
  | { type: 'equip_loadout'; weaponId: WeaponId; effectId: EffectId }
  | { type: 'equip_skills'; skills: CombatSkillId[] }
  | { type: 'add_turrets'; count: number }
  | { type: 'toggle_bots'; enableBots: boolean }
  | { type: 'set_game_mode'; gameMode: GameMode }
  | { type: 'update_room_config'; customConfig: Partial<CustomRoomConfig> }
  | { type: 'ping'; clientTime: number };

export type ServerMessage =
  | {
      type: 'init';
      playerId: string;
      world: GameWorldState;
      walls: Wall[];
      bushes: Bush[];
      mapSize: { width: number; height: number };
      roomId: string;
      mapId?: MapId;
      isSpectator?: boolean;
      maxServerCapacity?: number;
      connectedPlayersCount?: number;
    }
  | { type: 'world_update'; world: GameWorldState }
  | { type: 'pong'; clientTime: number; serverTime: number }
  | { type: 'player_joined'; player: PlayerState }
  | { type: 'player_left'; playerId: string }
  | { type: 'kill'; kill: KillEvent }
  | { type: 'streak'; streak: StreakEvent }
  | { type: 'assist'; assist: AssistEvent }
  | { type: 'sound_echo'; echo: SoundEcho }
  | { type: 'shot_fx'; playerId: string; heroId: HeroId; x: number; y: number; angle: number; color?: string }
  | {
      type: 'damage_fx';
      victimId: string;
      attackerId: string;
      x: number;
      y: number;
      damage: number;
      isArmor: boolean;
      isCrit?: boolean;
      isHeadshot?: boolean;
      weaponId?: WeaponId;
    }
  | { type: 'shield_fx'; victimId: string; x: number; y: number }
  | { type: 'explosion_fx'; x: number; y: number; radius?: number }
  | {
      type: 'match_ended';
      winner?: string;
      teamScores?: Record<string, number>;
      coinsAwarded?: number;
      stats?: { kills: number; assists: number; placement?: number };
      summary?: {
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
        durationSeconds?: number;
        xpGained?: number;
        xpBreakdown?: XpBreakdownLine[];
        headshots?: number;
        clutchKills?: number;
        bestStreak?: number;
      };
    }
  | {
      type: 'map_transition';
      mapId: MapId;
      gameMode: GameMode;
      walls: Wall[];
      bushes: Bush[];
    }
  | {
      type: 'bounty_alert';
      targetName: string;
      targetId: string;
      rewardGold: number;
      reason?: string;
      sectorNumber?: number;
    }
  | {
      type: 'bounty_claimed';
      killerName: string;
      killerId: string;
      victimName: string;
      victimId: string;
      rewardGold: number;
      sectorNumber?: number;
    }
  | {
      type: 'teleport_arrival';
      playerName: string;
      playerId: string;
      isResident: boolean;
      homeSector: number;
      timestamp: number;
    }
  | {
      type: 'bounty_timeout';
      targetName: string;
      timeoutSeconds: number;
      reason: string;
    };

export type RankTierId =
  | 'omo_ogun'
  | 'ode'
  | 'jagunjagun'
  | 'ogagun'
  | 'seriki'
  | 'balogun'
  | 'aare'
  | 'oluwo';

export type CosmeticSlot = 'skin' | 'trail' | 'emblem' | 'camo';
export type CosmeticRarity = 'common' | 'rare' | 'epic' | 'legendary';

export type QuestMetric =
  | 'kills'
  | 'assists'
  | 'wins'
  | 'matches'
  | 'score'
  | 'ffa_matches'
  | 'tdm_matches'
  | 'tdm_warzone_matches'
  | 'br_matches'
  | 'snd_matches'
  | 'training_matches';

export type QuestKind = 'daily' | 'career' | 'pass';

export interface EquippedCosmetics {
  skinId: string;
  trailId: string;
  emblemId: string;
  camoId: string;
}

export interface CareerStats {
  kills: number;
  assists: number;
  wins: number;
  matches: number;
  score: number;
  ffa_matches: number;
  tdm_matches: number;
  tdm_warzone_matches: number;
  br_matches: number;
  snd_matches: number;
  training_matches: number;
  deaths: number;
  xpEarned: number;
}

export interface ProgressionState {
  version: number;
  xp: number;
  level: number;
  rankTier: RankTierId;
  unlockedCosmetics: string[];
  equipped: EquippedCosmetics;
  unlockedSkills: CombatSkillId[];
  equippedSkills: CombatSkillId[];
  badges: string[];
  career: CareerStats;
  quests: {
    dayKey: string;
    daily: Record<string, number>;
    dailyClaimed: string[];
    careerClaimed: string[];
    streakDays: number;
    lastPlayDayKey: string;
  };
  battlePass: {
    season: string;
    seasonXp: number;
    claimedTiers: number[];
  };
  updatedAt: number;
}

export interface XpBreakdownLine {
  id: string;
  label: string;
  yoruba?: string;
  amount: number;
}

export interface CoinBreakdownLine {
  id: string;
  label: string;
  amount: number;
}

export interface MatchProgressInput {
  kills: number;
  deaths: number;
  assists: number;
  score: number;
  isVictory: boolean;
  gameMode: GameMode;
  coinsAwarded?: number;
}

export interface MatchProgressionSummary {
  xpEarned: number;
  xpBreakdown: XpBreakdownLine[];
  xpBefore: number;
  xpAfter: number;
  levelBefore: number;
  levelAfter: number;
  rankBefore: RankTierId;
  rankAfter: RankTierId;
  leveledUp: boolean;
  rankedUp: boolean;
  coinsBonus: number;
  coinsBonusLines: CoinBreakdownLine[];
  questsCompleted: string[];
  newUnlocks: string[];
}

export interface LeaderboardEntry {
  id: string;
  name: string;
  heroId: HeroId;
  kills: number;
  deaths: number;
  wins: number;
  score: number;
  rank: number;
  kd: string;
  badge?: string;
  title?: string;
  lastActive?: string;
  level?: number;
  xp?: number;
  rankTier?: RankTierId;
  warPoints?: number;
  baseName?: string;
  weekKey?: string;
}

export interface LeaderboardData {
  daily: LeaderboardEntry[];
  thisWeek: LeaderboardEntry[];
  lastWeek: LeaderboardEntry[];
  allTime: LeaderboardEntry[];
}

export type LeaderboardTab = 'daily' | 'thisWeek' | 'lastWeek' | 'allTime';

export interface ServerRoomInfo {
  id: string;
  name: string;
  region: string;
  mode: GameMode;
  mapId?: MapId;
  playerCount: number;
  maxPlayers: number;
  botCount?: number;
  isPrivate?: boolean;
  inviteCode?: string;
  creatorId?: string;
  phase?: MatchPhase;
  status: 'lobby' | 'in_progress' | 'waiting' | 'break';
  sectorMmoInfo?: SectorMmoInfo;
}

export interface PlayerProfile {
  id?: string;
  callsign: string;
  tokens: number;
  kills: number;
  deaths: number;
  wins: number;
  matches: number;
  highScore?: number;
  unlockedItems?: string[];
  equippedHero?: HeroId;
  teleportCharges?: number;
  updatedAt?: number;
  hasPasscode?: boolean;
  hasRecoveryKey?: boolean;
  failedLoginAttempts?: number;
  isBlocked?: boolean;
  xp?: number;
  level?: number;
  rankTier?: RankTierId;
  progression?: ProgressionState;
  equippedSkins?: Record<string, string>;
  equippedTrail?: string;
}


