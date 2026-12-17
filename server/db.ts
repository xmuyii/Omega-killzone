import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import dotenv from 'dotenv';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import {
  LeaderboardData,
  LeaderboardEntry,
  HeroId,
  MmoSectorLiveState,
  MmoCommanderOccupant,
  MmoBounty,
  ProgressionState,
  RankTierId,
  QuestKind,
  MatchProgressInput,
  MatchProgressionSummary,
  CombatSkillId,
} from '../src/types/game';
import { INITIAL_LEADERBOARD_DATA } from '../src/game/leaderboardData';
import {
  defaultProgression,
  normalizeProgression,
  computeMatchProgression,
  claimReward,
  unlockCosmeticPure,
  equipCosmeticPure,
  unlockSkillPure,
  setEquippedSkillsPure,
} from '../src/game/loadoutData';
import { isBotPlayer } from '../src/game/botUtils';

// Load local .env / .env.local if present (safe no-op in cloud environments)
try {
  dotenv.config({ path: path.resolve(process.cwd(), '.env.local'), quiet: true } as any);
  dotenv.config({ quiet: true } as any);
} catch {
  // Ignore if .env files are absent
}

export interface PlayerProfile {
  callsign: string;
  tokens: number;
  kills: number;
  deaths: number;
  wins: number;
  matches: number;
  highScore: number;
  unlockedItems: string[];
  equippedHero: HeroId;
  updatedAt: number;
  passcodeHash?: string;
  xp?: number;
  level?: number;
  rankTier?: RankTierId;
  progression?: ProgressionState;
  // Synced from persistent MMO 'players' table:
  mmoUserId?: string;
  mmoBaseName?: string;
  mmoBaseHqLevel?: number;
  mmoTotalPower?: number;
  mmoPowerTier?: string;
  mmoWarPoints?: number;
  mmoSector?: number;
  mmoHomeSector?: number;
  mmoAllianceId?: string;
  mmoGold?: number;
  mmoCredits?: number;
  mmoEnergy?: number;
  mmoIsBountyHunter?: boolean;
  teleportCharges?: number;
  bountyTimeoutUntil?: number;
  failedLoginAttempts?: number;
  isBlocked?: boolean;
}

function hashSecret(secret: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(secret, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

function verifySecret(secret: string, storedHash: string): boolean {
  if (!storedHash) return false;
  if (storedHash.startsWith('scrypt:')) {
    const parts = storedHash.split(':');
    if (parts.length !== 3) return false;
    const [, salt, hexDigest] = parts;
    const derived = crypto.scryptSync(secret, salt, 64);
    const expected = Buffer.from(hexDigest, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  }
  const a = Buffer.from(secret);
  const b = Buffer.from(storedHash);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function unpackCredentialHashes(raw?: string): { pinHash?: string; recoveryHash?: string } {
  if (!raw) return {};
  if (raw.startsWith('v2|')) {
    const parts = raw.split('|');
    return {
      pinHash: parts[1] || undefined,
      recoveryHash: parts[2] || undefined,
    };
  }
  return { pinHash: raw };
}

function packCredentialHashes(pinHash?: string, recoveryHash?: string): string | undefined {
  if (!pinHash && !recoveryHash) return undefined;
  return `v2|${pinHash || ''}|${recoveryHash || ''}`;
}

function generateRecoveryKey(): string {
  const raw = crypto.randomBytes(6).toString('hex').toUpperCase();
  return `KZ-${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}`;
}

function normalizeRecoveryKey(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
}

function cleanEnvValue(raw?: string): string | undefined {
  if (!raw || typeof raw !== 'string') return undefined;
  const trimmed = raw.trim().replace(/^['"]+|['"]+$/g, '').trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function resolveSupabaseUrl(): string | undefined {
  const raw =
    cleanEnvValue(process.env.SUPABASE_URL) ||
    cleanEnvValue(process.env.NEXT_PUBLIC_SUPABASE_URL) ||
    cleanEnvValue(process.env.VITE_SUPABASE_URL);
  if (!raw) return undefined;

  // If user accidentally pasted a Supabase Dashboard URL like https://supabase.com/dashboard/project/<ref>
  const dashboardMatch = raw.match(/supabase\.com\/dashboard\/project\/([a-z0-9]+)/i);
  if (dashboardMatch?.[1]) {
    return `https://${dashboardMatch[1]}.supabase.co`;
  }

  try {
    const parsed = new URL(raw);
    return parsed.origin;
  } catch {
    return raw.replace(/\/+$/, '');
  }
}

const EPHEMERAL_RUNTIME_SECRET = crypto.randomBytes(32).toString('hex');

function getSessionSigningSecret(): string {
  const explicit = cleanEnvValue(process.env.AUTH_SESSION_SECRET);
  if (explicit) return explicit;
  // Derive deterministic secret across Vercel serverless invocations from configured DB credentials
  const url = resolveSupabaseUrl() || '';
  const { key } = getSupabaseKeyInfo();
  if (key || url) {
    return crypto
      .createHmac('sha256', 'oyeku-killzone-0-session-v1')
      .update(`${url}|${key || ''}`)
      .digest('hex');
  }
  return EPHEMERAL_RUNTIME_SECRET;
}

export function signSessionToken(callsign: string): string {
  const now = Date.now();
  const payload = {
    sub: callsign.trim().toUpperCase(),
    iat: now,
    exp: now + 7 * 24 * 60 * 60 * 1000,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sigB64 = crypto
    .createHmac('sha256', getSessionSigningSecret())
    .update(payloadB64)
    .digest('base64url');
  return `${payloadB64}.${sigB64}`;
}

export function verifySessionToken(token?: string | null): { callsign: string } | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSessionSigningSecret())
    .update(payloadB64)
    .digest('base64url');

  const sigBuf = Buffer.from(sigB64);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf-8'));
    if (!parsed || typeof parsed.sub !== 'string' || typeof parsed.exp !== 'number') {
      return null;
    }
    if (parsed.exp <= Date.now()) return null;
    return { callsign: parsed.sub.toUpperCase() };
  } catch {
    return null;
  }
}

export function isValidOperativeCallsign(raw: string): { valid: boolean; reason?: string; callsign: string } {
  const callsign = (raw || '').trim().toUpperCase();
  if (!/^[A-Z0-9_-]{3,16}$/.test(callsign)) {
    return {
      valid: false,
      callsign,
      reason: 'Warrior Name must be 3–16 characters (letters, numbers, _ or - only).',
    };
  }
  if (isBotPlayer(callsign)) {
    return {
      valid: false,
      callsign,
      reason: 'Reserved rival crew names are not permitted.',
    };
  }
  if (
    callsign.startsWith('GUEST_') ||
    callsign.startsWith('GUEST-') ||
    callsign.startsWith('AGENT_') ||
    callsign.startsWith('AGENT-')
  ) {
    return {
      valid: false,
      callsign,
      reason: 'Choose a personal Warrior Name (GUEST / AGENT prefixes are reserved for unranked guest play).',
    };
  }
  return { valid: true, callsign };
}

export function sanitizeProfileForClient(
  profile: PlayerProfile
): Omit<PlayerProfile, 'passcodeHash'> & { hasPasscode: boolean; hasRecoveryKey: boolean } {
  const { passcodeHash, ...safeProfile } = profile;
  const { pinHash, recoveryHash } = unpackCredentialHashes(passcodeHash);
  return {
    ...safeProfile,
    hasPasscode: Boolean(pinHash),
    hasRecoveryKey: Boolean(recoveryHash),
  };
}

// On Vercel Serverless, process.cwd() is read-only; only /tmp is writable.
// True persistence across invocations comes from Supabase.
const DATA_DIR = process.env.VERCEL
  ? '/tmp/killzone-data'
  : path.join(process.cwd(), 'data');
const PROFILES_FILE = path.join(DATA_DIR, 'player_profiles.json');
const LEADERBOARD_FILE = path.join(DATA_DIR, 'leaderboard.json');

// Ensure writable data folder exists without crashing on read-only filesystems
let canWriteDisk = false;
try {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  canWriteDisk = true;
} catch (err) {
  console.warn('[Database] Data directory unavailable (serverless/read-only); relying on memory + Supabase.');
}

// Supabase lazy client
let supabaseClient: SupabaseClient | null = null;
let lastSupabaseUrl: string | undefined;
let lastSupabaseKey: string | undefined;
let isSupabaseConfigured = false;
let lastSupabaseInitError: string | null = null;

export function getSupabaseKeyInfo(): { key: string | undefined; keyType: 'service_role' | 'anon' | 'custom' | 'none' } {
  const serviceRole = cleanEnvValue(process.env.SUPABASE_SERVICE_ROLE_KEY) || cleanEnvValue(process.env.SUPABASE_SERVICE_KEY);
  if (serviceRole) {
    return { key: serviceRole, keyType: 'service_role' };
  }
  const customKey = cleanEnvValue(process.env.SUPABASE_KEY);
  if (customKey) {
    return { key: customKey, keyType: 'custom' };
  }
  const anonKey =
    cleanEnvValue(process.env.SUPABASE_ANON_KEY) ||
    cleanEnvValue(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) ||
    cleanEnvValue(process.env.VITE_SUPABASE_ANON_KEY);
  if (anonKey) {
    return { key: anonKey, keyType: 'anon' };
  }
  return { key: undefined, keyType: 'none' };
}

export function initSupabase(): SupabaseClient | null {
  const url = resolveSupabaseUrl();
  const { key, keyType } = getSupabaseKeyInfo();

  if (url && key) {
    if (!/^https?:\/\//i.test(url)) {
      isSupabaseConfigured = false;
      lastSupabaseInitError = 'SUPABASE_URL must start with https:// or http://';
      return null;
    }

    // Re-initialize only if env vars changed or client hasn't been created yet
    if (!supabaseClient || url !== lastSupabaseUrl || key !== lastSupabaseKey) {
      try {
        supabaseClient = createClient(url, key, {
          auth: { persistSession: false },
        });
        lastSupabaseUrl = url;
        lastSupabaseKey = key;
        isSupabaseConfigured = true;
        lastSupabaseInitError = null;
        console.log(`[Database] Supabase client initialized with ${keyType.toUpperCase()} key.`);
      } catch (err: any) {
        isSupabaseConfigured = false;
        lastSupabaseInitError = err?.message || 'Failed to initialize Supabase client.';
        console.error('[Database] Failed to initialize Supabase client:', err);
      }
    }
  } else {
    isSupabaseConfigured = false;
    supabaseClient = null;
    if (!url && !key) {
      lastSupabaseInitError = 'Missing SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (or SUPABASE_ANON_KEY).';
    } else if (!url) {
      lastSupabaseInitError = 'Missing SUPABASE_URL environment variable.';
    } else {
      lastSupabaseInitError = 'Missing SUPABASE_SERVICE_ROLE_KEY or SUPABASE_ANON_KEY environment variable.';
    }
  }
  return supabaseClient;
}

export async function checkDatabaseHealth(): Promise<{
  configured: boolean;
  connected: boolean;
  keyType: 'service_role' | 'anon' | 'custom' | 'none';
  hasSessionSecret: boolean;
  error: string | null;
}> {
  const { keyType } = getSupabaseKeyInfo();
  const sb = initSupabase();
  const hasSessionSecret = Boolean(cleanEnvValue(process.env.AUTH_SESSION_SECRET));

  if (!sb) {
    return {
      configured: false,
      connected: false,
      keyType,
      hasSessionSecret,
      error: lastSupabaseInitError || 'Supabase environment variables are not set.',
    };
  }

  const url = resolveSupabaseUrl();
  let host: string | null = null;
  if (url) {
    try {
      host = new URL(url).hostname;
    } catch {
      host = null;
    }
  }

  try {
    const { error } = await sb.from('player_profiles').select('callsign, passcode_hash').limit(1);
    if (error) {
      const code = (error as any).code || '';
      const msg = error.message || 'Database query error';
      const details = typeof (error as any).details === 'string' && (error as any).details.trim() ? ` — ${(error as any).details.trim()}` : '';
      if (msg.includes('passcode_hash') || code === '42703' || code === 'PGRST204') {
        return {
          configured: true,
          connected: true,
          keyType,
          hasSessionSecret,
          error: "Table 'player_profiles' is missing column 'passcode_hash'. Run: ALTER TABLE public.player_profiles ADD COLUMN IF NOT EXISTS passcode_hash TEXT;",
        };
      }
      if (code === '42P01' || code === 'PGRST205') {
        return {
          configured: true,
          connected: true,
          keyType,
          hasSessionSecret,
          error: "Table 'player_profiles' not found in Supabase. Create it or run the Oyeku Killzone 0 schema SQL.",
        };
      }
      return {
        configured: true,
        connected: false,
        keyType,
        hasSessionSecret,
        error: `Supabase query failed (${code || 'error'}${host ? ` @ ${host}` : ''}): ${msg}${details}`,
      };
    }

    return {
      configured: true,
      connected: true,
      keyType,
      hasSessionSecret,
      error: null,
    };
  } catch (err: any) {
    const causeMsg = err?.cause?.code || err?.cause?.message || '';
    return {
      configured: isSupabaseConfigured,
      connected: false,
      keyType,
      hasSessionSecret,
      error: `${err?.message || 'Unable to reach Supabase host.'}${causeMsg ? ` (${causeMsg})` : ''}${host ? ` [${host}]` : ''}`,
    };
  }
}

// In-memory caches for high-performance tick access
let playerProfilesCache: Map<string, PlayerProfile> = new Map();
let leaderboardCache: LeaderboardData = JSON.parse(JSON.stringify(INITIAL_LEADERBOARD_DATA));

// Load initial persistent disk cache
function loadDiskCache() {
  try {
    if (fs.existsSync(PROFILES_FILE)) {
      const data = JSON.parse(fs.readFileSync(PROFILES_FILE, 'utf-8'));
      for (const [key, val] of Object.entries(data)) {
        playerProfilesCache.set(key.toLowerCase(), val as PlayerProfile);
      }
      console.log(`[Database] Loaded ${playerProfilesCache.size} player profiles from persistent storage.`);
    }
  } catch (err) {
    console.warn('[Database] Could not load profiles from disk:', err);
  }

  try {
    if (fs.existsSync(LEADERBOARD_FILE)) {
      const raw = JSON.parse(fs.readFileSync(LEADERBOARD_FILE, 'utf-8'));
      const cleanList = (list?: LeaderboardEntry[]) =>
        (Array.isArray(list) ? list : []).filter((e) => !isBotPlayer(e.name));
      leaderboardCache = {
        daily: cleanList(raw.daily),
        thisWeek: cleanList(raw.thisWeek),
        lastWeek: cleanList(raw.lastWeek),
        allTime: cleanList(raw.allTime),
      };
      console.log('[Database] Loaded human tournament leaderboards from persistent storage.');
    }
  } catch (err) {
    console.warn('[Database] Could not load leaderboard from disk:', err);
  }
}

loadDiskCache();

// Flush profiles to persistent file
function persistProfilesToDisk() {
  if (!canWriteDisk) return;
  try {
    const obj: Record<string, PlayerProfile> = {};
    for (const [key, val] of playerProfilesCache.entries()) {
      obj[key] = val;
    }
    fs.writeFileSync(PROFILES_FILE, JSON.stringify(obj, null, 2), 'utf-8');
  } catch (err) {
    console.warn('[Database] Failed to write profiles to disk:', err);
  }
}

// Flush leaderboard to persistent file
function persistLeaderboardToDisk() {
  if (!canWriteDisk) return;
  try {
    fs.writeFileSync(LEADERBOARD_FILE, JSON.stringify(leaderboardCache, null, 2), 'utf-8');
  } catch (err) {
    console.warn('[Database] Failed to write leaderboard to disk:', err);
  }
}

let lastSupabaseLookupError: string | null = null;

/**
 * Fetch an existing saved profile if one exists (without creating a blank persisted record).
 */
export async function findExistingProfile(callsign: string): Promise<PlayerProfile | null> {
  const key = (callsign || '').trim().toLowerCase();
  if (!key) return null;
  lastSupabaseLookupError = null;

  const sb = initSupabase();
  if (sb) {
    try {
      const { data, error } = await sb
        .from('player_profiles')
        .select('*')
        .eq('callsign', key)
        .maybeSingle();

      if (error) {
        lastSupabaseLookupError = error.message || 'Supabase query error';
        console.warn('[Database] Profile lookup query error:', lastSupabaseLookupError);
      } else if (data) {
        const progression = normalizeProgression(
          data.progression && typeof data.progression === 'object' && Object.keys(data.progression).length > 0
            ? data.progression
            : data.xp
            ? { xp: data.xp }
            : null
        );
        const profile: PlayerProfile = {
          callsign: data.callsign,
          tokens: data.tokens ?? 500,
          kills: data.kills ?? 0,
          deaths: data.deaths ?? 0,
          wins: data.wins ?? 0,
          matches: data.matches ?? 0,
          highScore: data.high_score ?? 0,
          unlockedItems: Array.isArray(data.unlocked_items) ? data.unlocked_items : ['frag_grenade'],
          equippedHero: (data.equipped_hero as HeroId) || 'assault',
          teleportCharges: data.teleport_charges ?? 5,
          passcodeHash: data.passcode_hash || undefined,
          failedLoginAttempts: Number(data.failed_login_attempts ?? 0),
          isBlocked: Boolean(data.is_blocked),
          xp: progression.xp,
          level: progression.level,
          rankTier: progression.rankTier,
          progression,
          updatedAt: data.updated_at ? new Date(data.updated_at).getTime() : Date.now(),
        };
        playerProfilesCache.set(key, profile);
        return profile;
      }
    } catch (err: any) {
      lastSupabaseLookupError = err?.message || 'Unable to reach Supabase host.';
      console.warn('[Database] Profile lookup error:', lastSupabaseLookupError);
    }
  }

  return playerProfilesCache.get(key) || null;
}

/**
 * Fetch a player profile by callsign. Checks Supabase first if available, falls back to disk/cache.
 */
export async function getPlayerProfile(callsign: string): Promise<PlayerProfile> {
  const key = (callsign || 'Agent').trim().toLowerCase();
  const sb = initSupabase();

  let profile: PlayerProfile | undefined;

  if (sb) {
    try {
      const { data, error } = await sb
        .from('player_profiles')
        .select('*')
        .eq('callsign', key)
        .maybeSingle();

      if (!error && data) {
        const progression = normalizeProgression(
          data.progression && typeof data.progression === 'object' && Object.keys(data.progression).length > 0
            ? data.progression
            : data.xp
            ? { xp: data.xp }
            : null
        );
        profile = {
          callsign: data.callsign,
          tokens: data.tokens ?? 500,
          kills: data.kills ?? 0,
          deaths: data.deaths ?? 0,
          wins: data.wins ?? 0,
          matches: data.matches ?? 0,
          highScore: data.high_score ?? 0,
          unlockedItems: Array.isArray(data.unlocked_items) ? data.unlocked_items : [],
          equippedHero: (data.equipped_hero as HeroId) || 'assault',
          teleportCharges: data.teleport_charges ?? 5,
          passcodeHash: data.passcode_hash || undefined,
          failedLoginAttempts: Number(data.failed_login_attempts ?? 0),
          isBlocked: Boolean(data.is_blocked),
          xp: progression.xp,
          level: progression.level,
          rankTier: progression.rankTier,
          progression,
          updatedAt: data.updated_at ? new Date(data.updated_at).getTime() : Date.now(),
        };
      }
    } catch (err) {
      console.warn('[Database] Supabase query error, falling back to local storage:', err);
    }

    // Check user's persistent MMO 'players' table to link cross-game MMO base data
    try {
      const { data: mmoPlayer } = await sb
        .from('players')
        .select('*')
        .ilike('username', key)
        .maybeSingle();

      if (mmoPlayer) {
        if (!profile) {
          profile = {
            callsign: mmoPlayer.username || callsign.trim() || 'Agent',
            tokens: (mmoPlayer.credits || 500),
            kills: 0,
            deaths: 0,
            wins: mmoPlayer.wins || 0,
            matches: (mmoPlayer.wins || 0) + (mmoPlayer.losses || 0),
            highScore: mmoPlayer.war_points || 0,
            unlockedItems: ['frag_grenade'],
            equippedHero: 'assault',
            updatedAt: Date.now(),
          };
        }
        profile.mmoUserId = mmoPlayer.user_id;
        profile.mmoBaseName = mmoPlayer.base_name;
        profile.mmoBaseHqLevel = mmoPlayer.base_hq_level;
        profile.mmoTotalPower = mmoPlayer.total_power ? Number(mmoPlayer.total_power) : undefined;
        profile.mmoPowerTier = mmoPlayer.power_tier;
        profile.mmoWarPoints = mmoPlayer.war_points;
        profile.mmoSector = mmoPlayer.sector;
        profile.mmoHomeSector = mmoPlayer.home_sector;
        profile.mmoAllianceId = mmoPlayer.alliance_id;
        profile.mmoGold = mmoPlayer.gold;
        profile.mmoCredits = mmoPlayer.credits;
        profile.mmoEnergy = mmoPlayer.energy;
        profile.mmoIsBountyHunter = mmoPlayer.is_bounty_hunter;
      }
    } catch (err) {
      // Table may not be queried or player not found
    }
  }

  if (profile) {
    playerProfilesCache.set(key, profile);
    return profile;
  }

  // Fallback to cache or ephemeral default (do NOT persist unauthenticated guest lookups)
  profile = playerProfilesCache.get(key);
  if (!profile) {
    profile = {
      callsign: callsign.trim() || 'Agent',
      tokens: 500,
      kills: 0,
      deaths: 0,
      wins: 0,
      matches: 0,
      highScore: 0,
      unlockedItems: ['frag_grenade'],
      equippedHero: 'assault',
      teleportCharges: 5,
      updatedAt: Date.now(),
    };
  }
  if (typeof profile.teleportCharges !== 'number') {
    profile.teleportCharges = 5;
  }
  return profile;
}

/**
 * Save or sync a player profile. Writes to memory, disk, and Supabase asynchronously.
 */
export async function savePlayerProfile(profile: Partial<PlayerProfile> & { callsign: string }): Promise<PlayerProfile> {
  const key = profile.callsign.trim().toLowerCase();
  const existing = await getPlayerProfile(profile.callsign);

  const normalizedProg = normalizeProgression(profile.progression ?? existing.progression);
  const updated: PlayerProfile = {
    ...existing,
    ...profile,
    callsign: profile.callsign.trim(),
    tokens: profile.tokens !== undefined ? profile.tokens : existing.tokens,
    kills: profile.kills !== undefined ? profile.kills : existing.kills,
    deaths: profile.deaths !== undefined ? profile.deaths : existing.deaths,
    wins: profile.wins !== undefined ? profile.wins : existing.wins,
    matches: profile.matches !== undefined ? profile.matches : existing.matches,
    highScore: Math.max(existing.highScore, profile.highScore || 0),
    unlockedItems: profile.unlockedItems || existing.unlockedItems,
    equippedHero: profile.equippedHero || existing.equippedHero,
    teleportCharges: profile.teleportCharges !== undefined ? profile.teleportCharges : (existing.teleportCharges ?? 5),
    bountyTimeoutUntil: profile.bountyTimeoutUntil !== undefined ? profile.bountyTimeoutUntil : existing.bountyTimeoutUntil,
    passcodeHash: profile.passcodeHash !== undefined ? profile.passcodeHash : existing.passcodeHash,
    failedLoginAttempts: profile.failedLoginAttempts !== undefined ? profile.failedLoginAttempts : (existing.failedLoginAttempts ?? 0),
    isBlocked: profile.isBlocked !== undefined ? profile.isBlocked : Boolean(existing.isBlocked),
    progression: normalizedProg,
    xp: normalizedProg.xp,
    level: normalizedProg.level,
    rankTier: normalizedProg.rankTier,
    updatedAt: Date.now(),
  };

  playerProfilesCache.set(key, updated);
  persistProfilesToDisk();

  // Async sync to Supabase if configured
  const sb = initSupabase();
  if (sb) {
    const baseRow = {
      callsign: key,
      tokens: updated.tokens,
      kills: updated.kills,
      deaths: updated.deaths,
      wins: updated.wins,
      matches: updated.matches,
      high_score: updated.highScore,
      unlocked_items: updated.unlockedItems,
      equipped_hero: updated.equippedHero,
      teleport_charges: updated.teleportCharges ?? 5,
      passcode_hash: updated.passcodeHash,
      updated_at: new Date().toISOString(),
    };
    try {
      const { error } = await sb.from('player_profiles').upsert(
        {
          ...baseRow,
          progression: updated.progression,
          xp: updated.xp,
          level: updated.level,
          rank_tier: updated.rankTier,
        },
        { onConflict: 'callsign' }
      );
      if (error && (String(error.code) === '42703' || String(error.code) === 'PGRST204' || (error.message || '').includes('progression'))) {
        // Fallback before supabase_progression.sql is run
        await sb.from('player_profiles').upsert(baseRow, { onConflict: 'callsign' });
      }
    } catch (err) {
      console.warn('[Database] Could not upsert player profile to Supabase:', err);
    }
  }

  return updated;
}

/**
 * Add or subtract combat tokens from a player account.
 */
export async function updatePlayerTokens(callsign: string, deltaTokens: number): Promise<number> {
  const prof = await getPlayerProfile(callsign);
  const newTokens = Math.max(0, prof.tokens + deltaTokens);
  await savePlayerProfile({ ...prof, tokens: newTokens });
  return newTokens;
}

/**
 * Deducts 1 teleport charge for warping into Sector 8
 */
export async function deductTeleportCharge(callsign: string): Promise<{ success: boolean; chargesRemaining: number; error?: string }> {
  const prof = await getPlayerProfile(callsign);
  const currentCharges = typeof prof.teleportCharges === 'number' ? prof.teleportCharges : 5;
  if (currentCharges <= 0) {
    return { success: false, chargesRemaining: 0, error: 'NO TELEPORT CHARGES REMAINING. Replenish charges to warp to Sector 8.' };
  }
  const updated = await savePlayerProfile({
    callsign: prof.callsign,
    teleportCharges: currentCharges - 1,
  });
  return { success: true, chargesRemaining: updated.teleportCharges ?? 0 };
}

/**
 * Replenishes teleport charges
 */
export async function rechargeTeleportCharges(callsign: string, amount: number = 5): Promise<number> {
  const prof = await getPlayerProfile(callsign);
  const current = typeof prof.teleportCharges === 'number' ? prof.teleportCharges : 0;
  const newCharges = Math.min(10, current + amount);
  const updated = await savePlayerProfile({
    callsign: prof.callsign,
    teleportCharges: newCharges,
  });
  return updated.teleportCharges ?? newCharges;
}

/**
 * Sets bounty elimination timeout penalty (default 60 seconds)
 */
export async function setBountyTimeout(callsign: string, seconds: number = 60): Promise<number> {
  const timeoutUntil = Date.now() + seconds * 1000;
  await savePlayerProfile({
    callsign,
    bountyTimeoutUntil: timeoutUntil,
  });
  return timeoutUntil;
}

/**
 * Checks if a player has an active bounty elimination lockout from Sector 8
 */
export async function isPlayerTimedOut(callsign: string): Promise<{ isTimedOut: boolean; secondsRemaining: number }> {
  const prof = await getPlayerProfile(callsign);
  if (!prof.bountyTimeoutUntil) {
    return { isTimedOut: false, secondsRemaining: 0 };
  }
  const remaining = Math.max(0, Math.ceil((prof.bountyTimeoutUntil - Date.now()) / 1000));
  return { isTimedOut: remaining > 0, secondsRemaining: remaining };
}

/**
 * Retrieve current persistent leaderboard data
 */
export async function getLeaderboard(): Promise<LeaderboardData> {
  const sb = initSupabase();
  if (sb) {
    try {
      const { data, error } = await sb
        .from('leaderboard_entries')
        .select('*')
        .order('score', { ascending: false })
        .limit(150);

      if (!error && data && data.length > 0) {
        const categorized: LeaderboardData = {
          thisWeek: [],
          allTime: [],
          lastWeek: [],
          daily: [],
        };

        for (const row of data) {
          if (isBotPlayer(row.name)) continue;
          const cat = (row.category as keyof LeaderboardData) || 'thisWeek';
          if (categorized[cat]) {
            const cleanUpper = String(row.name || '').trim().toUpperCase();
            // Deduplicate by player name within each board (keep highest score)
            const existingIdx = categorized[cat].findIndex((e) => e.name.toUpperCase() === cleanUpper);
            const candidate: LeaderboardEntry = {
              id: row.id,
              name: cleanUpper,
              score: Number(row.score) || 0,
              kills: Number(row.kills) || 0,
              deaths: Number(row.deaths) || 0,
              wins: Number(row.wins) || 0,
              kd: String(row.kd || '0.00'),
              heroId: (row.hero_id as HeroId) || 'assault',
              rank: 1,
              badge: row.badge || undefined,
              title: row.title || undefined,
            };
            if (existingIdx === -1) {
              categorized[cat].push(candidate);
            } else if (candidate.score > categorized[cat][existingIdx].score) {
              categorized[cat][existingIdx] = candidate;
            }
          }
        }

        (['daily', 'thisWeek', 'lastWeek', 'allTime'] as const).forEach((cat) => {
          if (categorized[cat].length > 0) {
            categorized[cat].sort((a, b) => b.score - a.score || b.kills - a.kills);
            categorized[cat].forEach((entry, i) => {
              entry.rank = i + 1;
            });
            leaderboardCache[cat] = categorized[cat].slice(0, 50);
          }
        });
      }

      // Query optional persistent 'last_week_winners' table
      try {
        const { data: lwData } = await sb
          .from('last_week_winners')
          .select('*')
          .order('rank', { ascending: true })
          .limit(20);

        if (Array.isArray(lwData) && lwData.length > 0) {
          const heroRotation: HeroId[] = ['sniper', 'assault', 'shotgun', 'marksman'];
          const filteredLw = lwData.filter((r) => !isBotPlayer(r.username || r.name));
          if (filteredLw.length > 0) {
            leaderboardCache.lastWeek = filteredLw.map((row, idx) => ({
              id: `lww-${row.id || row.user_id || idx}`,
              name: (row.username || row.name || 'Commander').toUpperCase(),
              heroId: heroRotation[idx % heroRotation.length],
              kills: Math.round((row.points || row.weekly_points || 1200) / 60),
              deaths: Math.max(1, Math.round((row.points || row.weekly_points || 1200) / 320)),
              wins: Math.max(1, Math.round((row.points || row.weekly_points || 1200) / 180)),
              score: row.points || row.weekly_points || 0,
              rank: row.rank || (idx + 1),
              kd: ((row.points || 1000) / 450).toFixed(2),
              badge: row.rank === 1 ? 'TOURNAMENT CHAMPION' : row.rank <= 3 ? 'APEX PODIUM' : 'TOP 10 ACE',
              title: `Level ${row.level || 1} Sector Ace`,
              level: row.level,
              weekKey: row.week_key,
            }));
          }
        }
      } catch {
        // Optional table not configured
      }
    } catch (err) {
      console.warn('[Database] Could not fetch leaderboards from Supabase:', err);
    }
  }

  const cleanList = (list?: LeaderboardEntry[]) =>
    (Array.isArray(list) ? list : []).filter((e) => !isBotPlayer(e.name));

  leaderboardCache.daily = cleanList(leaderboardCache.daily);
  leaderboardCache.thisWeek = cleanList(leaderboardCache.thisWeek);
  leaderboardCache.lastWeek = cleanList(leaderboardCache.lastWeek);
  leaderboardCache.allTime = cleanList(leaderboardCache.allTime);

  return leaderboardCache;
}

/**
 * Record and accumulate a solo player's run onto persistent leaderboards (daily, thisWeek, allTime).
 * Uses deterministic IDs per player+category so Supabase upserts update existing standings cleanly.
 */
export async function recordMatchScore(entry: {
  name: string;
  score: number;
  kills: number;
  deaths: number;
  wins: number;
  heroId: HeroId;
  isBot?: boolean;
}): Promise<LeaderboardData> {
  if (isBotPlayer(entry.name, entry.isBot) || entry.score <= 0) {
    return leaderboardCache;
  }

  const cleanName = entry.name.trim().slice(0, 16).toUpperCase();
  const matchScore = Math.max(0, Math.min(100000, Math.round(entry.score)));
  const matchKills = Math.max(0, Math.min(500, Math.round(entry.kills || 0)));
  const matchDeaths = Math.max(0, Math.min(500, Math.round(entry.deaths || 0)));
  const matchWins = Math.max(0, Math.min(1, Math.round(entry.wins || 0)));

  const heroTitle =
    entry.heroId === 'sniper'
      ? 'Ghost Sharpshooter'
      : entry.heroId === 'shotgun'
      ? 'Breach Operator'
      : entry.heroId === 'marksman'
      ? 'Deadeye Vanguard'
      : 'Assault Commando';

  const sb = initSupabase();

  // If Supabase is connected, pull latest persisted rows for this player first so cold starts merge cleanly
  const remoteExisting: Partial<Record<'daily' | 'thisWeek' | 'allTime', LeaderboardEntry>> = {};
  if (sb) {
    try {
      const idsToFetch = [`daily:${cleanName}`, `thisWeek:${cleanName}`, `allTime:${cleanName}`];
      const { data } = await sb
        .from('leaderboard_entries')
        .select('*')
        .in('id', idsToFetch);
      if (Array.isArray(data)) {
        for (const row of data) {
          const cat = row.category as 'daily' | 'thisWeek' | 'allTime';
          if (cat === 'daily' || cat === 'thisWeek' || cat === 'allTime') {
            remoteExisting[cat] = {
              id: row.id,
              name: cleanName,
              score: Number(row.score) || 0,
              kills: Number(row.kills) || 0,
              deaths: Number(row.deaths) || 0,
              wins: Number(row.wins) || 0,
              kd: String(row.kd || '0.00'),
              heroId: (row.hero_id as HeroId) || entry.heroId,
              rank: 1,
              badge: row.badge || undefined,
              title: row.title || heroTitle,
            };
          }
        }
      }
    } catch (err) {
      console.warn('[Database] Could not read prior Supabase leaderboard row:', err);
    }
  }

  const upsertRows: any[] = [];
  const categories: Array<'daily' | 'thisWeek' | 'allTime'> = ['daily', 'thisWeek', 'allTime'];

  for (const cat of categories) {
    const list = (leaderboardCache[cat] || []).filter((e) => !isBotPlayer(e.name));
    const idx = list.findIndex((e) => e.name.toUpperCase() === cleanName);
    const base = remoteExisting[cat] || (idx !== -1 ? list[idx] : undefined);

    const totalScore = (base?.score || 0) + matchScore;
    const totalKills = (base?.kills || 0) + matchKills;
    const totalDeaths = (base?.deaths || 0) + matchDeaths;
    const totalWins = (base?.wins || 0) + matchWins;
    const kd = (totalKills / Math.max(1, totalDeaths)).toFixed(2);
    const badge = totalScore >= 2500 ? 'ACE WARRIOR' : totalScore >= 1000 ? 'VETERAN' : undefined;

    const updatedEntry: LeaderboardEntry = {
      id: `${cat}:${cleanName}`,
      name: cleanName,
      heroId: entry.heroId,
      kills: totalKills,
      deaths: totalDeaths,
      wins: totalWins,
      score: totalScore,
      rank: 1,
      kd,
      badge,
      title: heroTitle,
      lastActive: new Date().toISOString(),
    };

    if (idx !== -1) {
      list[idx] = updatedEntry;
    } else {
      list.push(updatedEntry);
    }

    list.sort((a, b) => b.score - a.score || b.kills - a.kills);
    list.forEach((item, rankIdx) => {
      item.rank = rankIdx + 1;
    });
    leaderboardCache[cat] = list.slice(0, 50);

    upsertRows.push({
      id: updatedEntry.id,
      name: updatedEntry.name,
      score: updatedEntry.score,
      kills: updatedEntry.kills,
      deaths: updatedEntry.deaths,
      wins: updatedEntry.wins,
      kd: updatedEntry.kd,
      hero_id: updatedEntry.heroId,
      category: cat,
      badge: updatedEntry.badge || null,
      title: updatedEntry.title || heroTitle,
      created_at: new Date().toISOString(),
    });
  }

  persistLeaderboardToDisk();

  if (sb && upsertRows.length > 0) {
    try {
      await sb.from('leaderboard_entries').upsert(upsertRows, { onConflict: 'id' });
    } catch (err) {
      console.warn('[Database] Could not upsert scores to Supabase:', err);
    }
  }

  return getLeaderboard();
}

export interface SectorRecord {
  id: string;
  name: string;
  region?: string;
  mode?: string;
  max_players?: number;
  description?: string;
  is_active?: boolean;
}

export async function getSectorsFromDatabase(): Promise<SectorRecord[]> {
  const sb = initSupabase();
  if (sb) {
    try {
      const { data, error } = await sb
        .from('sectors')
        .select('*')
        .order('id', { ascending: true });
      if (!error && Array.isArray(data) && data.length > 0) {
        console.log(`[Database] Successfully loaded ${data.length} sectors from Supabase.`);
        return data as SectorRecord[];
      }
    } catch (err) {
      console.warn('[Database] Could not fetch sectors from Supabase:', err);
    }
  }
  return [];
}

/**
 * Query live state of a persistent MMO Sector (such as Sector 8) from Supabase:
 * - Reads public.sector_state (dominance, occupancy, event_log, phase)
 * - Reads public.players (active commanders in this sector, HQ level, power, shield)
 * - Reads public.bounty_board (bounties active in this sector)
 */
export async function getMmoSectorLiveState(sectorId: number): Promise<MmoSectorLiveState> {
  const sb = initSupabase();
  let sectorStateRow: any = null;
  let occupants: MmoCommanderOccupant[] = [];
  let bounties: MmoBounty[] = [];

  if (sb) {
    try {
      // 1. Query sector_state
      const { data: sData } = await sb
        .from('sector_state')
        .select('*')
        .eq('sector_id', sectorId)
        .maybeSingle();

      if (sData) {
        sectorStateRow = sData;
      }

      // 2. Query players in this sector
      const { data: pData } = await sb
        .from('players')
        .select('user_id, username, level, total_power, power_tier, base_name, base_hq_level, alliance_id, war_points, base_shielded, is_bounty_hunter')
        .eq('sector', sectorId)
        .order('total_power', { ascending: false })
        .limit(15);

      if (Array.isArray(pData) && pData.length > 0) {
        occupants = pData.map((p) => ({
          userId: p.user_id,
          username: p.username,
          level: p.level,
          totalPower: p.total_power ? Number(p.total_power) : undefined,
          powerTier: p.power_tier,
          baseName: p.base_name,
          baseHqLevel: p.base_hq_level,
          allianceId: p.alliance_id,
          warPoints: p.war_points,
          baseShielded: p.base_shielded,
          isBountyHunter: p.is_bounty_hunter,
        }));
      }

      // 3. Query bounty_board for target_home_sector = sectorId or open bounties
      const { data: bData } = await sb
        .from('bounty_board')
        .select('*')
        .or(`target_home_sector.eq.${sectorId},status.eq.open`)
        .order('reward_gold', { ascending: false })
        .limit(8);

      if (Array.isArray(bData) && bData.length > 0) {
        bounties = bData.map((b) => ({
          bountyId: b.bounty_id,
          targetId: b.target_id,
          targetName: b.target_name,
          targetHomeSector: b.target_home_sector,
          postedByName: b.posted_by_name,
          rewardGold: b.reward_gold || 0,
          reason: b.reason,
          status: b.status || 'open',
        }));
      }
    } catch (err) {
      console.warn('[Database] Could not query MMO tables for sector:', sectorId, err);
    }
  }

  // Realistic fallback defaults for Sector 8 if database row is empty or offline
  if (!sectorStateRow && sectorId === 8) {
    sectorStateRow = {
      sector_id: 8,
      last_phase_name: 'CONTESTED OUTPOST SIEGE (PHASE 3)',
      dominance: { alliance: 'ALLIANCE-DELTA', percentage: 68 },
      event_log: [
        {
          timestamp: new Date().toISOString(),
          type: 'killzone_combat',
          message: 'Sector 8 Outpost Crucible fortified by Vanguard Forces.',
          commander: 'Vanguard-Actual',
        },
      ],
    };
  }

  if (occupants.length === 0 && sectorId === 8) {
    occupants = [
      {
        username: 'VANGUARD-PRIME',
        baseName: 'Crucible Citadel HQ',
        baseHqLevel: 7,
        totalPower: 125000,
        powerTier: 'Fortress Class V',
        warPoints: 480,
        allianceId: 'ALLIANCE-DELTA',
        baseShielded: true,
      },
      {
        username: 'SHADOW-SPECTRE',
        baseName: 'Silent Outpost 08',
        baseHqLevel: 5,
        totalPower: 72000,
        powerTier: 'Bastion Class III',
        warPoints: 290,
        allianceId: 'IRON-LEGION',
        baseShielded: false,
      },
      {
        username: 'REAP_COMMANDER',
        baseName: 'Heavy Armory Sector 8',
        baseHqLevel: 6,
        totalPower: 98000,
        powerTier: 'Fortress Class IV',
        warPoints: 375,
        allianceId: 'ALLIANCE-DELTA',
        isBountyHunter: true,
      },
    ];
  }

  if (bounties.length === 0 && sectorId === 8) {
    bounties = [
      {
        bountyId: 'BOUNTY-801',
        targetName: 'SHADOW-SPECTRE',
        targetHomeSector: 8,
        postedByName: 'High Command',
        rewardGold: 1200,
        reason: 'Sabotaged Outpost Power Grid in Sector 8',
        status: 'open',
      },
      {
        bountyId: 'BOUNTY-802',
        targetName: 'CIPHER-NINE',
        targetHomeSector: 8,
        postedByName: 'Frontline Alliance',
        rewardGold: 850,
        reason: 'Intercepted Convoy across Crucible Canyon',
        status: 'open',
      },
    ];
  }

  return {
    sectorId,
    dominance: sectorStateRow?.dominance,
    occupancy: sectorStateRow?.occupancy,
    lastPhaseName: sectorStateRow?.last_phase_name || `Sector ${sectorId} Garrison Active`,
    lastUpdated: sectorStateRow?.last_updated || new Date().toISOString(),
    eventLog: Array.isArray(sectorStateRow?.event_log) ? sectorStateRow.event_log : [],
    occupants,
    bounties,
  };
}

/**
 * Synchronizes battle results from Oyeku Killzone 0 directly into the persistent MMO tables:
 * - Appends live battle log to public.sector_state.event_log
 * - Awards War Points, Gold, and Credits to public.players
 * - Updates public.weekly_leaderboard
 * - Automatically resolves and claims open bounties in public.bounty_board if a target is slain
 */
export async function syncMmoBattleOutcome(params: {
  roomId: string;
  sectorNumber?: string | number;
  playerName: string;
  score: number;
  kills: number;
  deaths: number;
  isWinner: boolean;
  coinsAwarded: number;
  victimNames?: string[];
}): Promise<void> {
  const sb = initSupabase();
  const sectorNum = params.sectorNumber
    ? Number(params.sectorNumber)
    : params.roomId.startsWith('sector-')
    ? Number(params.roomId.split('-')[1])
    : undefined;

  if (sectorNum && !isNaN(sectorNum)) {
    console.log(
      `[MMO Sync] Synchronizing battle outcome for Sector ${sectorNum} - Operative: ${params.playerName} (Winner: ${params.isWinner}, Kills: ${params.kills})`
    );

    if (sb) {
      try {
        // 1. Update sector_state event_log & last_updated
        const { data: sState } = await sb
          .from('sector_state')
          .select('event_log')
          .eq('sector_id', sectorNum)
          .maybeSingle();

        const currentLog = Array.isArray(sState?.event_log) ? sState.event_log : [];
        const battleLogEntry = {
          timestamp: new Date().toISOString(),
          type: 'killzone_combat',
          message: `[OYEKU KILLZONE 0] Sector ${sectorNum} Outpost skirmish: Commander ${params.playerName} ${
            params.isWinner ? 'secured tactical victory (+35 War Points)' : 'engaged hostile forces'
          }.`,
          commander: params.playerName,
          kills: params.kills,
          deaths: params.deaths,
          victory: params.isWinner,
        };
        const updatedLog = [battleLogEntry, ...currentLog].slice(0, 30);

        await sb.from('sector_state').upsert(
          {
            sector_id: sectorNum,
            event_log: updatedLog,
            last_updated: new Date().toISOString(),
          },
          { onConflict: 'sector_id' }
        );

        // 2. Update players table
        const { data: playerRow } = await sb
          .from('players')
          .select('id, user_id, war_points, wins, losses, credits, gold, hunter_kills, is_bounty_hunter')
          .ilike('username', params.playerName)
          .maybeSingle();

        if (playerRow) {
          const warPointsGain = params.isWinner ? 35 : 10;
          const goldGain = params.isWinner ? 25 : 5;
          await sb
            .from('players')
            .update({
              war_points: (playerRow.war_points || 0) + warPointsGain,
              wins: (playerRow.wins || 0) + (params.isWinner ? 1 : 0),
              losses: (playerRow.losses || 0) + (params.isWinner ? 0 : 1),
              credits: (playerRow.credits || 0) + params.coinsAwarded,
              gold: (playerRow.gold || 0) + goldGain,
              hunter_kills: playerRow.is_bounty_hunter
                ? (playerRow.hunter_kills || 0) + params.kills
                : playerRow.hunter_kills,
              updated_at: new Date().toISOString(),
            })
            .eq('id', playerRow.id);

          console.log(
            `[MMO Sync] Updated player ${params.playerName} in MMO table: +${warPointsGain} War Points, +${goldGain} Gold, +${params.coinsAwarded} Credits.`
          );
        }

        // 3. Update weekly_leaderboard table
        const { data: wLeader } = await sb
          .from('weekly_leaderboard')
          .select('user_id, weekly_points')
          .ilike('username', params.playerName)
          .maybeSingle();

        if (wLeader) {
          await sb
            .from('weekly_leaderboard')
            .update({
              weekly_points: (wLeader.weekly_points || 0) + (params.isWinner ? 35 : 10),
            })
            .eq('user_id', wLeader.user_id);
        }

        // 4. Check bounty_board for claimed bounties if kills occurred
        if (params.victimNames && params.victimNames.length > 0) {
          for (const victim of params.victimNames) {
            const { data: openBounty } = await sb
              .from('bounty_board')
              .select('*')
              .ilike('target_name', victim)
              .eq('status', 'open')
              .maybeSingle();

            if (openBounty) {
              await sb
                .from('bounty_board')
                .update({
                  status: 'claimed',
                  claimed_by_id: params.playerName,
                  claimed_at: new Date().toISOString(),
                })
                .eq('bounty_id', openBounty.bounty_id);

              console.log(
                `[MMO Sync] Bounty on ${victim} claimed by ${params.playerName}! Reward: ${openBounty.reward_gold} Gold.`
              );
            }
          }
        }
      } catch (err) {
        console.warn('[MMO Sync] Error syncing battle outcome with MMO tables:', err);
      }
    }
  }
}

/**
 * Fetch active bounties from public.bounty_board
 */
export async function getMmoBounties(sectorId?: number): Promise<MmoBounty[]> {
  const sb = initSupabase();
  if (sb) {
    try {
      let query = sb.from('bounty_board').select('*').eq('status', 'open');
      if (sectorId !== undefined) {
        query = query.eq('target_home_sector', sectorId);
      }
      const { data, error } = await query.order('reward_gold', { ascending: false }).limit(20);
      if (!error && Array.isArray(data) && data.length > 0) {
        return data.map((b) => ({
          bountyId: b.bounty_id,
          targetId: b.target_id,
          targetName: b.target_name,
          targetHomeSector: b.target_home_sector,
          postedByName: b.posted_by_name,
          rewardGold: b.reward_gold || 0,
          reason: b.reason,
          status: b.status || 'open',
        }));
      }
    } catch (err) {
      console.warn('[Database] Could not fetch bounties:', err);
    }
  }
  return [];
}

/**
 * Helper to identify bots: Bots must NEVER appear on any leaderboard!
 * Re-exported from authoritative bot utility.
 */
export { isBotPlayer };

/**
 * Checks if an operative entering Sector 8 has an active open bounty on them.
 */
export async function checkPlayerBounty(
  playerName: string,
  sectorNumber: number = 8
): Promise<MmoBounty | null> {
  const sb = initSupabase();
  const cleanName = playerName.trim().toUpperCase();

  if (sb) {
    try {
      const { data, error } = await sb
        .from('bounty_board')
        .select('*')
        .ilike('target_name', cleanName)
        .eq('status', 'open')
        .maybeSingle();

      if (!error && data) {
        return {
          bountyId: data.bounty_id,
          targetId: data.target_id,
          targetName: data.target_name,
          targetHomeSector: data.target_home_sector,
          postedByName: data.posted_by_name,
          rewardGold: data.reward_gold || 250,
          reason: data.reason || 'Wanted by Sector 8 High Command',
          status: 'open',
        };
      }
    } catch (err) {
      console.warn('[Bounty Check] Error checking player bounty:', err);
    }
  }

  // Fallback check against known open high-profile rogue targets
  const fallbackBounties = [
    { targetName: 'VIPER_ONE', rewardGold: 750, reason: 'High-Value Outpost Infiltrator' },
    { targetName: 'COMMANDER_KANE', rewardGold: 500, reason: 'Rogue Sector 8 Warlord' },
    { targetName: 'CYBER_STORM', rewardGold: 400, reason: 'Hostile Dominance Assault' },
  ];
  const match = fallbackBounties.find((b) => b.targetName.toUpperCase() === cleanName);
  if (match) {
    return {
      bountyId: `bounty-${match.targetName.toLowerCase()}`,
      targetName: match.targetName,
      targetHomeSector: 8,
      postedByName: 'Sector 8 High Command',
      rewardGold: match.rewardGold,
      reason: match.reason,
      status: 'open',
    };
  }

  return null;
}

/**
 * Resolves a claimed bounty:
 * - Updates bounty_board row to 'claimed' with killer callsign and claimed_at timestamp
 * - Directly deposits reward gold, hunter kills, and war points into killer's record in public.players
 */
export async function claimMmoBounty(params: {
  bountyId?: string;
  targetName: string;
  killerName: string;
  rewardGold: number;
  isKillerBot?: boolean;
}): Promise<boolean> {
  console.log(
    `[Bounty System] Processing bounty claim on ${params.targetName} by ${params.killerName} (${params.rewardGold} Gold)`
  );
  const sb = initSupabase();
  if (sb) {
    try {
      if (params.bountyId) {
        await sb
          .from('bounty_board')
          .update({
            status: 'claimed',
            claimed_by_id: params.killerName,
            claimed_at: new Date().toISOString(),
          })
          .eq('bounty_id', params.bountyId);
      } else {
        await sb
          .from('bounty_board')
          .update({
            status: 'claimed',
            claimed_by_id: params.killerName,
            claimed_at: new Date().toISOString(),
          })
          .ilike('target_name', params.targetName)
          .eq('status', 'open');
      }

      // If killer is not a bot, deposit reward gold into public.players
      if (!params.isKillerBot) {
        const { data: pRow } = await sb
          .from('players')
          .select('id, gold, hunter_kills, war_points')
          .ilike('username', params.killerName)
          .maybeSingle();

        if (pRow) {
          await sb
            .from('players')
            .update({
              gold: (pRow.gold || 0) + params.rewardGold,
              hunter_kills: (pRow.hunter_kills || 0) + 1,
              war_points: (pRow.war_points || 0) + 50,
              updated_at: new Date().toISOString(),
            })
            .eq('id', pRow.id);
        }
      }
      return true;
    } catch (err) {
      console.warn('[Bounty System] Error resolving bounty in Supabase:', err);
    }
  }
  return false;
}

// Initial human-only fallback cache for Sector 8 (Bots are strictly excluded!)
const sector8DefaultCache: LeaderboardData = {
  daily: [],
  thisWeek: [],
  lastWeek: [],
  allTime: [],
};

/**
 * Fetch dedicated Sector 8 leaderboards from Supabase or memory cache.
 * Excludes bots strictly!
 */
export async function getSector8Leaderboard(): Promise<LeaderboardData> {
  const sb = initSupabase();
  const s8Data: LeaderboardData = {
    daily: [...sector8DefaultCache.daily],
    thisWeek: [...sector8DefaultCache.thisWeek],
    lastWeek: [...sector8DefaultCache.lastWeek],
    allTime: [...sector8DefaultCache.allTime],
  };

  if (sb) {
    try {
      // 1. Daily
      const { data: dailyRows } = await sb
        .from('sector8_leaderboard_daily')
        .select('*')
        .order('score', { ascending: false })
        .limit(20);

      if (Array.isArray(dailyRows) && dailyRows.length > 0) {
        const humanRows = dailyRows.filter((r) => !isBotPlayer(r.username || r.user_id));
        if (humanRows.length > 0) {
          s8Data.daily = humanRows.map((r, idx) => ({
            id: `s8-d-${r.user_id || idx}`,
            name: (r.username || r.user_id).toUpperCase(),
            heroId: (r.hero_id as HeroId) || 'assault',
            kills: r.kills || 0,
            deaths: r.deaths || 0,
            wins: r.wins || 0,
            score: r.score || r.daily_points || 0,
            rank: idx + 1,
            kd: String(r.kd || '0.00'),
            badge: idx === 0 ? 'SECTOR 8 #1' : idx < 3 ? 'OUTPOST DEFENDER' : undefined,
            title: r.badge || 'Sector 8 Combatant',
            level: r.level || 1,
          }));
        }
      }

      // 2. Weekly
      const { data: weeklyRows } = await sb
        .from('sector8_leaderboard_weekly')
        .select('*')
        .order('weekly_points', { ascending: false })
        .limit(20);

      if (Array.isArray(weeklyRows) && weeklyRows.length > 0) {
        const humanRows = weeklyRows.filter((r) => !isBotPlayer(r.username || r.user_id));
        if (humanRows.length > 0) {
          s8Data.thisWeek = humanRows.map((r, idx) => ({
            id: `s8-w-${r.user_id || idx}`,
            name: (r.username || r.user_id).toUpperCase(),
            heroId: (r.hero_id as HeroId) || 'assault',
            kills: r.kills || 0,
            deaths: r.deaths || 0,
            wins: r.wins || 0,
            score: r.weekly_points || r.score || 0,
            rank: idx + 1,
            kd: String(r.kd || '0.00'),
            badge: idx === 0 ? 'WEEKLY APEX CHAMPION' : idx < 3 ? 'OUTPOST TITAN' : undefined,
            title: r.badge || 'Sector 8 Vanguard',
            level: r.level || 1,
          }));
        }
      }

      // 3. Last Week Winners
      const { data: lwwRows } = await sb
        .from('sector8_last_week_winners')
        .select('*')
        .order('rank', { ascending: true })
        .limit(10);

      if (Array.isArray(lwwRows) && lwwRows.length > 0) {
        const humanRows = lwwRows.filter((r) => !isBotPlayer(r.username || r.user_id));
        if (humanRows.length > 0) {
          s8Data.lastWeek = humanRows.map((r, idx) => ({
            id: `s8-lww-${r.id || r.user_id || idx}`,
            name: (r.username || r.user_id).toUpperCase(),
            heroId: (r.hero_id as HeroId) || 'assault',
            kills: r.kills || 0,
            deaths: r.deaths || 0,
            wins: r.wins || 0,
            score: r.points || 0,
            rank: r.rank || (idx + 1),
            kd: String(r.kd || '0.00'),
            badge: r.badge || 'SECTOR 8 ACE',
            title: `Level ${r.level || 1} Outpost Victor`,
            level: r.level || 1,
            weekKey: r.week_key,
          }));
        }
      }

      // 4. All-Time
      const { data: allTimeRows } = await sb
        .from('sector8_leaderboard_alltime')
        .select('*')
        .order('score', { ascending: false })
        .limit(20);

      if (Array.isArray(allTimeRows) && allTimeRows.length > 0) {
        const humanRows = allTimeRows.filter((r) => !isBotPlayer(r.username || r.user_id));
        if (humanRows.length > 0) {
          s8Data.allTime = humanRows.map((r, idx) => ({
            id: `s8-at-${r.user_id || idx}`,
            name: (r.username || r.user_id).toUpperCase(),
            heroId: (r.hero_id as HeroId) || 'assault',
            kills: r.kills || 0,
            deaths: r.deaths || 0,
            wins: r.wins || 0,
            score: r.score || r.all_time_points || 0,
            rank: idx + 1,
            kd: String(r.kd || '0.00'),
            badge: idx === 0 ? 'SECTOR 8 LEGEND #1' : idx < 3 ? 'HALL OF FAME' : undefined,
            title: r.badge || 'Grand Sector Commander',
            level: r.level || 1,
          }));
        }
      }
    } catch (err) {
      console.warn('[Sector 8 Leaderboard] Query error (tables may not exist yet):', err);
    }
  }

  return s8Data;
}

/**
 * Record match score into Sector 8 Leaderboards:
 * - Bots are strictly excluded.
 * - user_id is the player's username.
 */
export async function recordSector8MatchScore(entry: {
  name: string;
  score: number;
  kills: number;
  deaths: number;
  wins: number;
  heroId: HeroId;
  isBot?: boolean;
}): Promise<void> {
  // CRITICAL RULE: Bots are never present on the leaderboard!
  if (isBotPlayer(entry.name, entry.isBot) || entry.score <= 0) {
    return;
  }

  const cleanUsername = entry.name.trim().toUpperCase();
  const kd = (entry.kills / Math.max(1, entry.deaths)).toFixed(2);

  // Update in-memory cache
  const updateList = (list: LeaderboardEntry[], isPoints: boolean) => {
    const existingIdx = list.findIndex((e) => e.name === cleanUsername);
    if (existingIdx !== -1) {
      if (entry.score > list[existingIdx].score) {
        list[existingIdx] = {
          ...list[existingIdx],
          score: entry.score,
          kills: Math.max(list[existingIdx].kills, entry.kills),
          kd: parseFloat(kd) > parseFloat(list[existingIdx].kd) ? kd : list[existingIdx].kd,
          heroId: entry.heroId,
          wins: list[existingIdx].wins + entry.wins,
        };
      }
    } else {
      list.push({
        id: `s8-entry-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: cleanUsername,
        heroId: entry.heroId,
        kills: entry.kills,
        deaths: entry.deaths,
        wins: entry.wins,
        score: entry.score,
        rank: 1,
        kd,
        badge: entry.score >= 2500 ? 'OUTPOST DOMINATOR' : entry.score >= 1200 ? 'SECTOR 8 ACE' : undefined,
        title: 'Sector 8 Operative',
      });
    }
    list.sort((a, b) => b.score - a.score);
    list.forEach((item, idx) => {
      item.rank = idx + 1;
    });
    return list.slice(0, 15);
  };

  sector8DefaultCache.daily = updateList(sector8DefaultCache.daily, false);
  sector8DefaultCache.thisWeek = updateList(sector8DefaultCache.thisWeek, true);
  sector8DefaultCache.allTime = updateList(sector8DefaultCache.allTime, true);

  // Async push to Supabase if configured
  const sb = initSupabase();
  if (sb) {
    try {
      // 1. Upsert into sector8_leaderboard_daily (user_id = cleanUsername)
      await sb.from('sector8_leaderboard_daily').upsert(
        {
          user_id: cleanUsername,
          username: cleanUsername,
          hero_id: entry.heroId,
          kills: entry.kills,
          deaths: entry.deaths,
          wins: entry.wins,
          score: entry.score,
          daily_points: entry.score,
          kd: Number(kd),
          badge: entry.score >= 2500 ? 'OUTPOST DOMINATOR' : 'SECTOR 8 VETERAN',
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id' }
      );

      // 2. Upsert into sector8_leaderboard_weekly
      await sb.from('sector8_leaderboard_weekly').upsert(
        {
          user_id: cleanUsername,
          username: cleanUsername,
          hero_id: entry.heroId,
          kills: entry.kills,
          deaths: entry.deaths,
          wins: entry.wins,
          weekly_points: entry.score,
          score: entry.score,
          kd: Number(kd),
          badge: entry.score >= 2500 ? 'TOURNAMENT APEX' : 'OUTPOST TITAN',
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id' }
      );

      // 3. Upsert into sector8_leaderboard_alltime
      await sb.from('sector8_leaderboard_alltime').upsert(
        {
          user_id: cleanUsername,
          username: cleanUsername,
          hero_id: entry.heroId,
          kills: entry.kills,
          deaths: entry.deaths,
          wins: entry.wins,
          score: entry.score,
          all_time_points: entry.score,
          kd: Number(kd),
          badge: entry.score >= 2500 ? 'SECTOR 8 LEGEND' : 'OUTPOST DEFENDER',
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id' }
      );
    } catch (err) {
      console.warn('[Database] Could not write score to Sector 8 Supabase tables:', err);
    }
  }
}

export async function persistProfileCredentials(
  profile: PlayerProfile
): Promise<{ ok: boolean; error?: string }> {
  const key = profile.callsign.trim().toLowerCase();
  playerProfilesCache.set(key, profile);
  persistProfilesToDisk();

  const sb = initSupabase();
  if (sb) {
    const normalizedProg = normalizeProgression(profile.progression);
    const baseRow = {
      callsign: key,
      tokens: profile.tokens,
      kills: profile.kills,
      deaths: profile.deaths,
      wins: profile.wins,
      matches: profile.matches,
      high_score: profile.highScore,
      unlocked_items: profile.unlockedItems,
      equipped_hero: profile.equippedHero,
      teleport_charges: profile.teleportCharges ?? 5,
      passcode_hash: profile.passcodeHash,
      updated_at: new Date().toISOString(),
    };
    try {
      let { error } = await sb.from('player_profiles').upsert(
        {
          ...baseRow,
          progression: normalizedProg,
          xp: normalizedProg.xp,
          level: normalizedProg.level,
          rank_tier: normalizedProg.rankTier,
          failed_login_attempts: profile.failedLoginAttempts ?? 0,
          is_blocked: Boolean(profile.isBlocked),
        },
        { onConflict: 'callsign' }
      );
      if (
        error &&
        ((error.message || '').includes('progression') ||
          (error.message || '').includes('rank_tier') ||
          (error.message || '').includes('failed_login_attempts') ||
          (error.message || '').includes('is_blocked'))
      ) {
        ({ error } = await sb.from('player_profiles').upsert(baseRow, { onConflict: 'callsign' }));
      }

      if (error) {
        const msg = error.message || 'Database write rejected';
        const code = (error as any).code || '';
        const details = typeof (error as any).details === 'string' && (error as any).details.trim() ? ` — ${(error as any).details.trim()}` : '';
        console.warn(`[Database] Supabase player_profiles upsert error (${code}): ${msg}${details}`);
        if (msg.includes('passcode_hash') || code === '42703' || code === 'PGRST204') {
          return {
            ok: false,
            error: "Database is missing 'passcode_hash' column on 'player_profiles'. Run: ALTER TABLE public.player_profiles ADD COLUMN IF NOT EXISTS passcode_hash TEXT;",
          };
        }
        if (code === '42501' || msg.toLowerCase().includes('row-level security')) {
          return {
            ok: false,
            error: 'Supabase Row-Level Security blocked saving profile. Add SUPABASE_SERVICE_ROLE_KEY or enable RLS write policy on player_profiles.',
          };
        }
        return { ok: false, error: `Database error (${code || 'write'}): ${msg}${details}` };
      }
    } catch (err: any) {
      const causeMsg = err?.cause?.code || err?.cause?.message || '';
      console.warn('[Database] Could not sync authenticated profile:', err);
      return {
        ok: false,
        error: `${err?.message || 'Network error reaching Supabase database.'}${causeMsg ? ` (${causeMsg})` : ''}`,
      };
    }
  }
  return { ok: true };
}

/**
 * Register a new PIN-protected Operative Callsign (or secure a legacy PIN-less record).
 * Generates a one-time Recovery Key stored as a salted scrypt hash.
 */
export async function registerOperative(
  rawCallsign: string,
  rawPasscode?: string
): Promise<{
  success: boolean;
  profile?: ReturnType<typeof sanitizeProfileForClient>;
  recoveryKey?: string;
  token?: string;
  isNew?: boolean;
  error?: string;
}> {
  const check = isValidOperativeCallsign(rawCallsign);
  if (!check.valid) {
    return { success: false, error: check.reason };
  }

  const passcode = typeof rawPasscode === 'string' ? rawPasscode.trim() : '';
  if (passcode.length < 4 || passcode.length > 24) {
    return { success: false, error: 'Access PIN must be 4–24 characters.' };
  }

  const existing = await findExistingProfile(check.callsign);
  if (existing) {
    const { pinHash } = unpackCredentialHashes(existing.passcodeHash);
    if (pinHash) {
      return {
        success: false,
        error: `Warrior Name [${check.callsign}] is already claimed. Switch to Sign In and enter its PIN.`,
      };
    }
  }

  const recoveryKey = generateRecoveryKey();
  const packedHash = packCredentialHashes(
    hashSecret(passcode),
    hashSecret(normalizeRecoveryKey(recoveryKey))
  );

  const profile: PlayerProfile = existing
    ? {
        ...existing,
        callsign: check.callsign,
        passcodeHash: packedHash,
        failedLoginAttempts: 0,
        isBlocked: false,
        updatedAt: Date.now(),
      }
    : {
        callsign: check.callsign,
        tokens: 500,
        kills: 0,
        deaths: 0,
        wins: 0,
        matches: 0,
        highScore: 0,
        unlockedItems: ['frag_grenade'],
        equippedHero: 'assault',
        teleportCharges: 5,
        passcodeHash: packedHash,
        failedLoginAttempts: 0,
        isBlocked: false,
        updatedAt: Date.now(),
      };

  const saved = await persistProfileCredentials(profile);
  if (!saved.ok && process.env.VERCEL) {
    return {
      success: false,
      error: saved.error || 'Unable to save Obara account credentials to database.',
    };
  }
  const token = signSessionToken(check.callsign);

  return {
    success: true,
    profile: sanitizeProfileForClient(profile),
    recoveryKey,
    token,
    isNew: !existing,
  };
}

/**
 * Sign in to an existing PIN-protected Obara Warrior Profile.
 * Permanently blocks account after 5 failed PIN attempts until unlocked by support.
 */
export async function loginOperative(
  rawCallsign: string,
  rawPasscode?: string
): Promise<{
  success: boolean;
  profile?: ReturnType<typeof sanitizeProfileForClient>;
  token?: string;
  recoveryKey?: string;
  blocked?: boolean;
  remainingAttempts?: number;
  error?: string;
}> {
  const check = isValidOperativeCallsign(rawCallsign);
  if (!check.valid) {
    return { success: false, error: check.reason };
  }

  const passcode = typeof rawPasscode === 'string' ? rawPasscode.trim() : '';
  if (!passcode || passcode.length < 4) {
    return { success: false, error: 'Please enter your Access PIN (minimum 4 characters).' };
  }

  const profile = await findExistingProfile(check.callsign);
  if (!profile) {
    if (lastSupabaseLookupError && process.env.VERCEL) {
      return {
        success: false,
        error: `Database connection error (${lastSupabaseLookupError}). Verify SUPABASE_URL & SUPABASE_SERVICE_ROLE_KEY in environment variables.`,
      };
    }
    return {
      success: false,
      error: `Obara Warrior [${check.callsign}] not found. Switch to "Create Obara" to claim this Warrior Name.`,
    };
  }

  if (profile.isBlocked) {
    return {
      success: false,
      blocked: true,
      remainingAttempts: 0,
      error:
        'Obara account permanently blocked after 5 failed PIN attempts. Email oyekumonster.support@gmail.com with your Warrior Name to unlock your account.',
    };
  }

  const { pinHash, recoveryHash } = unpackCredentialHashes(profile.passcodeHash);
  if (!pinHash) {
    return {
      success: false,
      error: `Warrior Name [${check.callsign}] has no PIN set yet. Switch to "Create Obara" to lock it with a PIN.`,
    };
  }

  if (!verifySecret(passcode, pinHash)) {
    const attempts = (profile.failedLoginAttempts || 0) + 1;
    profile.failedLoginAttempts = attempts;
    if (attempts >= 5) {
      profile.isBlocked = true;
    }
    profile.updatedAt = Date.now();
    await persistProfileCredentials(profile);

    if (profile.isBlocked) {
      return {
        success: false,
        blocked: true,
        remainingAttempts: 0,
        error:
          'Obara account permanently blocked after 5 failed PIN attempts. Email oyekumonster.support@gmail.com with your Warrior Name to unlock your account.',
      };
    }
    const remaining = Math.max(1, 5 - attempts);
    return {
      success: false,
      blocked: false,
      remainingAttempts: remaining,
      error: `Incorrect Access PIN. ${remaining} attempt${remaining === 1 ? '' : 's'} remaining before permanent Obara account block.`,
    };
  }

  // Upgrade legacy PINs, reset failed counter, and issue a recovery key if missing
  let rotatedRecoveryKey: string | undefined;
  let needsSave = (profile.failedLoginAttempts || 0) > 0;
  let nextPinHash = pinHash;
  let nextRecoveryHash = recoveryHash;

  if (!pinHash.startsWith('scrypt:')) {
    nextPinHash = hashSecret(passcode);
    needsSave = true;
  }
  if (!recoveryHash) {
    rotatedRecoveryKey = generateRecoveryKey();
    nextRecoveryHash = hashSecret(normalizeRecoveryKey(rotatedRecoveryKey));
    needsSave = true;
  }

  profile.failedLoginAttempts = 0;
  if (needsSave) {
    profile.passcodeHash = packCredentialHashes(nextPinHash, nextRecoveryHash);
    profile.updatedAt = Date.now();
    await persistProfileCredentials(profile);
  }

  const token = signSessionToken(profile.callsign);
  return {
    success: true,
    profile: sanitizeProfileForClient(profile),
    token,
    recoveryKey: rotatedRecoveryKey,
  };
}

/**
 * Reset a forgotten Access PIN using the one-time Recovery Key and rotate a fresh Recovery Key.
 */
export async function resetOperativePin(
  rawCallsign: string,
  rawRecoveryKey: string,
  rawNewPasscode: string
): Promise<{
  success: boolean;
  profile?: ReturnType<typeof sanitizeProfileForClient>;
  recoveryKey?: string;
  token?: string;
  blocked?: boolean;
  error?: string;
}> {
  const check = isValidOperativeCallsign(rawCallsign);
  if (!check.valid) {
    return { success: false, error: check.reason };
  }

  const newPasscode = typeof rawNewPasscode === 'string' ? rawNewPasscode.trim() : '';
  if (newPasscode.length < 4 || newPasscode.length > 24) {
    return { success: false, error: 'New Access PIN must be 4–24 characters.' };
  }

  const normalizedKey = normalizeRecoveryKey(typeof rawRecoveryKey === 'string' ? rawRecoveryKey : '');
  if (normalizedKey.length < 8) {
    return { success: false, error: 'Please enter a valid Recovery Key.' };
  }

  const profile = await findExistingProfile(check.callsign);
  if (!profile) {
    return { success: false, error: `Obara Warrior [${check.callsign}] not found.` };
  }

  if (profile.isBlocked) {
    return {
      success: false,
      blocked: true,
      error:
        'Obara account permanently blocked after 5 failed PIN attempts. Email oyekumonster.support@gmail.com with your Warrior Name to unlock your account.',
    };
  }

  const { recoveryHash } = unpackCredentialHashes(profile.passcodeHash);
  if (!recoveryHash || !verifySecret(normalizedKey, recoveryHash)) {
    return { success: false, error: 'Invalid Recovery Key for this Warrior Name.' };
  }

  const nextRecoveryKey = generateRecoveryKey();
  profile.passcodeHash = packCredentialHashes(
    hashSecret(newPasscode),
    hashSecret(normalizeRecoveryKey(nextRecoveryKey))
  );
  profile.failedLoginAttempts = 0;
  profile.updatedAt = Date.now();
  await persistProfileCredentials(profile);

  const token = signSessionToken(profile.callsign);
  return {
    success: true,
    profile: sanitizeProfileForClient(profile),
    recoveryKey: nextRecoveryKey,
    token,
  };
}

// ---------------------------------------------------------------------------
// Server-authoritative Progression, Quests, Season Pass & Cosmetics
// ---------------------------------------------------------------------------

export async function getProfileProgression(callsign: string): Promise<{
  progression: ProgressionState;
  tokens: number;
}> {
  const prof = await getPlayerProfile(callsign);
  const progression = normalizeProgression(prof.progression ?? defaultProgression());
  return { progression, tokens: prof.tokens };
}

export async function recordMatchProgressionForProfile(
  callsign: string,
  input: MatchProgressInput,
  statsDelta?: {
    kills?: number;
    deaths?: number;
    wins?: number;
    score?: number;
    heroId?: HeroId;
    coinsAwarded?: number;
  }
): Promise<{
  profile: PlayerProfile;
  progression: ProgressionState;
  progressionSummary: MatchProgressionSummary;
}> {
  const existing = await getPlayerProfile(callsign);
  const { state: nextProg, result } = computeMatchProgression(existing.progression, input);
  const baseCoins = statsDelta?.coinsAwarded ?? input.coinsAwarded ?? 0;

  const updated = await savePlayerProfile({
    callsign: existing.callsign,
    tokens: existing.tokens + baseCoins + result.coinsBonus,
    kills: existing.kills + (statsDelta?.kills ?? input.kills),
    deaths: existing.deaths + (statsDelta?.deaths ?? input.deaths),
    wins: existing.wins + (statsDelta?.wins ?? (input.isVictory ? 1 : 0)),
    matches: existing.matches + 1,
    highScore: Math.max(existing.highScore, statsDelta?.score ?? input.score),
    equippedHero: statsDelta?.heroId || existing.equippedHero,
    progression: nextProg,
    xp: nextProg.xp,
    level: nextProg.level,
    rankTier: nextProg.rankTier,
  });

  return {
    profile: updated,
    progression: nextProg,
    progressionSummary: result,
  };
}

export async function claimProgressionRewardForProfile(
  callsign: string,
  kind: QuestKind,
  id: string | number
): Promise<
  | {
      ok: true;
      progression: ProgressionState;
      tokens: number;
      grant: { xp: number; coins: number; cosmeticId?: string; levelUp: boolean; rankedUp: boolean };
    }
  | { ok: false; error: string }
> {
  const existing = await getPlayerProfile(callsign);
  const res = claimReward(existing.progression, kind, id);
  if (!res.ok) {
    return { ok: false, error: 'error' in res ? res.error : 'Unable to claim reward.' };
  }

  const nextTokens = existing.tokens + res.grant.coins;
  await savePlayerProfile({
    callsign: existing.callsign,
    tokens: nextTokens,
    progression: res.state,
    xp: res.state.xp,
    level: res.state.level,
    rankTier: res.state.rankTier,
  });

  return {
    ok: true,
    progression: res.state,
    tokens: nextTokens,
    grant: res.grant,
  };
}

export async function updateProfileCosmetics(
  callsign: string,
  payload: { unlock?: string; equip?: string }
): Promise<
  | { ok: true; progression: ProgressionState; tokens: number }
  | { ok: false; error: string }
> {
  const existing = await getPlayerProfile(callsign);
  let state = normalizeProgression(existing.progression);
  let tokens = existing.tokens;

  if (typeof payload.unlock === 'string' && payload.unlock.trim()) {
    const unlocked = unlockCosmeticPure(state, payload.unlock.trim());
    if (!unlocked.ok) return { ok: false, error: 'error' in unlocked ? unlocked.error : 'Locked.' };
    if (unlocked.cost > 0) {
      if (tokens < unlocked.cost) {
        return { ok: false, error: 'Not enough tokens.' };
      }
      tokens -= unlocked.cost;
    }
    const equipped = equipCosmeticPure(unlocked.state, payload.unlock.trim());
    state = equipped.ok ? equipped.state : unlocked.state;
  }

  if (typeof payload.equip === 'string' && payload.equip.trim()) {
    const equipped = equipCosmeticPure(state, payload.equip.trim());
    if (!equipped.ok) return { ok: false, error: 'error' in equipped ? equipped.error : 'Not unlocked.' };
    state = equipped.state;
  }

  await savePlayerProfile({
    callsign: existing.callsign,
    tokens,
    progression: state,
    xp: state.xp,
    level: state.level,
    rankTier: state.rankTier,
  });

  return { ok: true, progression: state, tokens };
}

export async function updateProfileSkills(
  callsign: string,
  payload: { unlock?: CombatSkillId; equip?: CombatSkillId[] }
): Promise<
  | { ok: true; progression: ProgressionState; tokens: number }
  | { ok: false; error: string }
> {
  const existing = await getPlayerProfile(callsign);
  let state = normalizeProgression(existing.progression);
  let tokens = existing.tokens;

  if (typeof payload.unlock === 'string' && payload.unlock.trim()) {
    const skillId = payload.unlock.trim() as CombatSkillId;
    const unlocked = unlockSkillPure(state, skillId);
    if (!unlocked.ok) return { ok: false, error: 'error' in unlocked ? unlocked.error : 'Unable to unlock skill.' };
    if (unlocked.cost > 0) {
      if (tokens < unlocked.cost) {
        return { ok: false, error: 'Not enough coins to unlock this combat skill.' };
      }
      tokens -= unlocked.cost;
    }
    state = unlocked.state;
    if (state.equippedSkills.length < 2 && !state.equippedSkills.includes(skillId)) {
      const autoEquipped = setEquippedSkillsPure(state, [...state.equippedSkills, skillId]);
      if (autoEquipped.ok) {
        state = autoEquipped.state;
      }
    }
  }

  if (Array.isArray(payload.equip)) {
    const equipped = setEquippedSkillsPure(state, payload.equip);
    if (!equipped.ok) return { ok: false, error: 'error' in equipped ? equipped.error : 'Unable to equip skills.' };
    state = equipped.state;
  }

  await savePlayerProfile({
    callsign: existing.callsign,
    tokens,
    progression: state,
    xp: state.xp,
    level: state.level,
    rankTier: state.rankTier,
  });

  return { ok: true, progression: state, tokens };
}
