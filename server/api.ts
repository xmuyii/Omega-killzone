import express from 'express';
import { GameMode, HeroId, MapId, QuestKind, CombatSkillId } from '../src/types/game';
import { INITIAL_LEADERBOARD_DATA } from '../src/game/leaderboardData';
import {
  getPlayerProfile,
  findExistingProfile,
  savePlayerProfile,
  updatePlayerTokens,
  getLeaderboard,
  recordMatchScore,
  getSectorsFromDatabase,
  getMmoSectorLiveState,
  getMmoBounties,
  getSector8Leaderboard,
  recordSector8MatchScore,
  isBotPlayer,
  deductTeleportCharge,
  rechargeTeleportCharges,
  isPlayerTimedOut,
  registerOperative,
  loginOperative,
  resetOperativePin,
  verifySessionToken,
  sanitizeProfileForClient,
  syncMmoBattleOutcome,
  checkDatabaseHealth,
  getProfileProgression,
  recordMatchProgressionForProfile,
  claimProgressionRewardForProfile,
  updateProfileCosmetics,
  updateProfileSkills,
} from './db';

const VALID_HEROES: HeroId[] = ['sniper', 'shotgun', 'assault', 'marksman'];
const VALID_MODES: GameMode[] = ['ffa', 'tdm', 'tdm_warzone', 'br', 'search_and_destroy', 'training'];
const VALID_MAPS: MapId[] = ['cyber-complex', 'bunker-9', 'neon-slums', 'desert-outpost'];
const VALID_QUEST_KINDS: QuestKind[] = ['daily', 'career', 'pass'];

function sanitizeCallsign(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[^a-zA-Z0-9_\-\s]/g, '').trim().slice(0, 16);
}

function clampInt(val: unknown, min: number, max: number, fallback = 0): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

function getClientIp(req: express.Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) {
    return fwd.split(',')[0].trim();
  }
  return req.ip || req.socket?.remoteAddress || 'unknown';
}

function extractBearerSession(req: express.Request): { callsign: string } | null {
  const header = req.headers.authorization;
  if (!header || typeof header !== 'string') return null;
  if (!header.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  return verifySessionToken(token);
}

// Anti-spam registration limits: max 3 new callsigns per IP per hour, 60s cooldown
const registrationLogByIp = new Map<string, number[]>();
const REG_WINDOW_MS = 60 * 60 * 1000;
const REG_MAX_PER_WINDOW = 3;
const REG_COOLDOWN_MS = 60 * 1000;

function checkRegistrationLimit(ip: string): { allowed: boolean; waitSeconds?: number; error?: string } {
  const now = Date.now();
  const timestamps = (registrationLogByIp.get(ip) || []).filter((ts) => now - ts < REG_WINDOW_MS);
  registrationLogByIp.set(ip, timestamps);

  if (timestamps.length >= REG_MAX_PER_WINDOW) {
    const oldest = timestamps[0];
    const waitSeconds = Math.max(1, Math.ceil((REG_WINDOW_MS - (now - oldest)) / 1000));
    return {
      allowed: false,
      waitSeconds,
      error: `Warrior creation limit reached (${REG_MAX_PER_WINDOW} per hour). Please wait or sign in to an existing Obara account.`,
    };
  }

  const last = timestamps[timestamps.length - 1];
  if (last && now - last < REG_COOLDOWN_MS) {
    const waitSeconds = Math.max(1, Math.ceil((REG_COOLDOWN_MS - (now - last)) / 1000));
    return {
      allowed: false,
      waitSeconds,
      error: `Please wait ${waitSeconds}s before registering another Warrior Name.`,
    };
  }

  return { allowed: true };
}

function recordRegistration(ip: string) {
  const now = Date.now();
  const timestamps = (registrationLogByIp.get(ip) || []).filter((ts) => now - ts < REG_WINDOW_MS);
  timestamps.push(now);
  registrationLogByIp.set(ip, timestamps);
}

// Brute-force PIN / Recovery Key limiter: max 5 failures per 15 min per (IP + callsign)
const failedAuthAttempts = new Map<string, number[]>();
const AUTH_WINDOW_MS = 15 * 60 * 1000;
const AUTH_MAX_FAILURES = 5;

function checkAuthAttemptAllowed(ip: string, callsign: string): { allowed: boolean; waitSeconds?: number } {
  const key = `${ip}:${callsign.toUpperCase()}`;
  const now = Date.now();
  const list = (failedAuthAttempts.get(key) || []).filter((ts) => now - ts < AUTH_WINDOW_MS);
  failedAuthAttempts.set(key, list);

  if (list.length >= AUTH_MAX_FAILURES) {
    const waitSeconds = Math.max(1, Math.ceil((AUTH_WINDOW_MS - (now - list[0])) / 1000));
    return { allowed: false, waitSeconds };
  }
  return { allowed: true };
}

function recordAuthFailure(ip: string, callsign: string) {
  const key = `${ip}:${callsign.toUpperCase()}`;
  const now = Date.now();
  const list = (failedAuthAttempts.get(key) || []).filter((ts) => now - ts < AUTH_WINDOW_MS);
  list.push(now);
  failedAuthAttempts.set(key, list);
}

function clearAuthFailures(ip: string, callsign: string) {
  failedAuthAttempts.delete(`${ip}:${callsign.toUpperCase()}`);
}

export interface CreateApiOptions {
  listRooms?: (filters?: { mode?: string; openOnly?: boolean; phase?: string }) => any[];
  createRoom?: (params: {
    roomName?: string;
    gameMode?: GameMode;
    mapId?: MapId;
    maxPlayers?: number;
    botCount?: number;
    isPrivate?: boolean;
  }) => {
    id: string;
    roomName: string;
    gameMode: GameMode;
    mapId: MapId;
    customConfig: {
      maxPlayers: number;
      botCount: number;
      isPrivate: boolean;
      inviteCode?: string;
    };
  };
}

export function createApiApp(options?: CreateApiOptions): express.Express {
  const app = express();
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/rooms', (req, res) => {
    const mode = typeof req.query.mode === 'string' ? req.query.mode : undefined;
    const openOnly = req.query.openOnly === 'true';
    const phase = typeof req.query.phase === 'string' ? req.query.phase : undefined;
    const rooms = options?.listRooms ? options.listRooms({ mode, openOnly, phase }) : [];
    res.json({
      success: true,
      websocketSupported: !process.env.VERCEL,
      rooms,
    });
  });

  app.post('/api/rooms', (req, res) => {
    if (!options?.createRoom) {
      return res.status(503).json({
        success: false,
        error: 'Live room creation requires the real-time arena server.',
      });
    }
    const body = req.body || {};
    const gameMode: GameMode =
      typeof body.gameMode === 'string' && VALID_MODES.includes(body.gameMode as GameMode)
        ? (body.gameMode as GameMode)
        : 'ffa';
    const mapId: MapId =
      typeof body.mapId === 'string' && VALID_MAPS.includes(body.mapId as MapId)
        ? (body.mapId as MapId)
        : 'cyber-complex';
    const maxPlayers = clampInt(body.maxPlayers, 2, 18, 8);
    const botCount = clampInt(body.botCount ?? body.crewCount, 0, maxPlayers - 1, Math.min(7, maxPlayers - 1));
    const isPrivate = Boolean(body.isPrivate);
    const roomName = typeof body.roomName === 'string' ? body.roomName.trim().slice(0, 28) : undefined;

    const room = options.createRoom({
      roomName,
      gameMode,
      mapId,
      maxPlayers,
      botCount,
      isPrivate,
    });

    res.json({
      success: true,
      room: {
        id: room.id,
        roomName: room.roomName,
        gameMode: room.gameMode,
        mapId: room.mapId,
        maxPlayers: room.customConfig.maxPlayers,
        botCount: room.customConfig.botCount,
        isPrivate: room.customConfig.isPrivate,
        inviteCode: room.customConfig.inviteCode || room.id,
      },
    });
  });

  app.get('/api/health', async (_req, res) => {
    const database = await checkDatabaseHealth();
    res.json({
      status: 'ok',
      game: 'Oyeku Killzone 0',
      developer: 'Irete Labs',
      engine: 'OSE Engine',
      mode: process.env.VERCEL ? 'serverless-async' : 'realtime-multiplayer',
      websocketSupported: !process.env.VERCEL,
      database,
      time: Date.now(),
    });
  });

  app.get('/api/player/:callsign', async (req, res) => {
    try {
      const callsign = sanitizeCallsign(req.params.callsign) || 'Agent';
      const profile = await getPlayerProfile(callsign);
      res.json({ success: true, profile: sanitizeProfileForClient(profile) });
    } catch {
      res.status(500).json({ success: false, error: 'Unable to load Warrior profile.' });
    }
  });

  app.post('/api/player/sync', async (req, res) => {
    try {
      const session = extractBearerSession(req);
      if (!session) {
        return res.status(401).json({
          success: false,
          error: 'Sign in with your Warrior Name and Access PIN to sync stats.',
        });
      }

      const body = req.body || {};
      const callsign = sanitizeCallsign(body.callsign);
      if (!callsign || callsign.toUpperCase() !== session.callsign) {
        return res.status(403).json({ success: false, error: 'Session Warrior Name mismatch.' });
      }

      const payload: Parameters<typeof savePlayerProfile>[0] = { callsign };
      if (body.tokens !== undefined) payload.tokens = clampInt(body.tokens, 0, 10_000_000, 500);
      if (body.kills !== undefined) payload.kills = clampInt(body.kills, 0, 1_000_000, 0);
      if (body.deaths !== undefined) payload.deaths = clampInt(body.deaths, 0, 1_000_000, 0);
      if (body.wins !== undefined) payload.wins = clampInt(body.wins, 0, 1_000_000, 0);
      if (body.matches !== undefined) payload.matches = clampInt(body.matches, 0, 1_000_000, 0);
      if (body.highScore !== undefined) payload.highScore = clampInt(body.highScore, 0, 10_000_000, 0);
      if (typeof body.equippedHero === 'string' && VALID_HEROES.includes(body.equippedHero as HeroId)) {
        payload.equippedHero = body.equippedHero as HeroId;
      }

      const profile = await savePlayerProfile(payload);
      res.json({ success: true, profile: sanitizeProfileForClient(profile) });
    } catch {
      res.status(500).json({ success: false, error: 'Unable to sync Warrior profile.' });
    }
  });

  app.post('/api/auth/login', async (req, res) => {
    try {
      const ip = getClientIp(req);
      const callsign = sanitizeCallsign(req.body?.callsign);
      const rawPasscode = req.body?.passcode ?? req.body?.pin;
      const passcode = typeof rawPasscode === 'string' ? rawPasscode.slice(0, 32) : undefined;

      // Secondary IP guard only when callsign is empty; named accounts use persistent 5-fail lock in db.ts
      if (!callsign) {
        const limit = checkAuthAttemptAllowed(ip, 'empty');
        if (!limit.allowed) {
          return res.status(429).json({
            success: false,
            error: `Too many empty login attempts. Try again in ${Math.ceil((limit.waitSeconds || 60) / 60)} minute(s).`,
          });
        }
      }

      const result = await loginOperative(callsign, passcode);
      if (result.blocked) {
        return res.status(423).json(result);
      }
      if (!result.success) {
        if (!callsign) recordAuthFailure(ip, 'empty');
        return res.status(400).json(result);
      }

      clearAuthFailures(ip, callsign || 'empty');
      res.json(result);
    } catch {
      res.status(500).json({ success: false, error: 'Authentication service unavailable.' });
    }
  });

  app.post('/api/auth/register', async (req, res) => {
    try {
      const ip = getClientIp(req);
      const callsign = sanitizeCallsign(req.body?.callsign);
      const rawPasscode = req.body?.passcode ?? req.body?.pin;
      const passcode = typeof rawPasscode === 'string' ? rawPasscode.slice(0, 32) : undefined;

      const regLimit = checkRegistrationLimit(ip);
      if (!regLimit.allowed) {
        return res.status(429).json({
          success: false,
          error: regLimit.error,
        });
      }

      const result = await registerOperative(callsign, passcode);
      if (!result.success) {
        return res.status(400).json(result);
      }

      recordRegistration(ip);
      res.json(result);
    } catch {
      res.status(500).json({ success: false, error: 'Registration service unavailable.' });
    }
  });

  app.post('/api/auth/reset-pin', async (req, res) => {
    try {
      const ip = getClientIp(req);
      const callsign = sanitizeCallsign(req.body?.callsign);
      const recoveryKey = typeof req.body?.recoveryKey === 'string' ? req.body.recoveryKey.slice(0, 48) : '';
      const newPasscode = typeof req.body?.newPasscode === 'string' ? req.body.newPasscode.slice(0, 32) : '';

      const limit = checkAuthAttemptAllowed(ip, `reset:${callsign || 'empty'}`);
      if (!limit.allowed) {
        return res.status(429).json({
          success: false,
          error: `Too many recovery attempts. Please wait ${Math.ceil((limit.waitSeconds || 60) / 60)} minute(s).`,
        });
      }

      const result = await resetOperativePin(callsign, recoveryKey, newPasscode);
      if (result.blocked) {
        return res.status(423).json(result);
      }
      if (!result.success) {
        if (callsign) recordAuthFailure(ip, `reset:${callsign}`);
        return res.status(400).json(result);
      }

      clearAuthFailures(ip, `reset:${callsign}`);
      clearAuthFailures(ip, callsign);
      res.json(result);
    } catch {
      res.status(500).json({ success: false, error: 'PIN reset service unavailable.' });
    }
  });

  app.post('/api/player/tokens', async (req, res) => {
    try {
      const session = extractBearerSession(req);
      if (!session) {
        return res.status(401).json({ success: false, error: 'Obara sign-in required.' });
      }

      const callsign = sanitizeCallsign(req.body?.callsign);
      if (!callsign || callsign.toUpperCase() !== session.callsign) {
        return res.status(403).json({ success: false, error: 'Session Warrior Name mismatch.' });
      }
      const deltaTokens = clampInt(req.body?.deltaTokens, -100000, 100000, 0);
      const tokens = await updatePlayerTokens(callsign, deltaTokens);
      res.json({ success: true, tokens });
    } catch {
      res.status(500).json({ success: false, error: 'Unable to update tokens.' });
    }
  });

  app.get('/api/progression/me', async (req, res) => {
    try {
      const session = extractBearerSession(req);
      if (!session) {
        return res.status(401).json({ success: false, error: 'Obara sign-in required.' });
      }
      const data = await getProfileProgression(session.callsign);
      res.json({ success: true, progression: data.progression, tokens: data.tokens });
    } catch {
      res.status(500).json({ success: false, error: 'Unable to load progression.' });
    }
  });

  app.post('/api/progression/claim', async (req, res) => {
    try {
      const session = extractBearerSession(req);
      if (!session) {
        return res.status(401).json({ success: false, error: 'Obara sign-in required.' });
      }
      const kind = req.body?.kind;
      const id = req.body?.id;
      if (typeof kind !== 'string' || !VALID_QUEST_KINDS.includes(kind as QuestKind)) {
        return res.status(400).json({ success: false, error: 'Invalid reward kind.' });
      }
      if (typeof id !== 'string' && typeof id !== 'number') {
        return res.status(400).json({ success: false, error: 'Invalid reward id.' });
      }
      const outcome = await claimProgressionRewardForProfile(session.callsign, kind as QuestKind, id);
      if (!outcome.ok) {
        return res.status(400).json({
          success: false,
          error: 'error' in outcome ? outcome.error : 'Unable to claim progression reward.',
        });
      }
      res.json({
        success: true,
        progression: outcome.progression,
        tokens: outcome.tokens,
        grant: outcome.grant,
      });
    } catch {
      res.status(500).json({ success: false, error: 'Unable to claim progression reward.' });
    }
  });

  app.post('/api/progression/cosmetics', async (req, res) => {
    try {
      const session = extractBearerSession(req);
      if (!session) {
        return res.status(401).json({ success: false, error: 'Obara sign-in required.' });
      }
      const unlock = typeof req.body?.unlock === 'string' ? req.body.unlock.slice(0, 64) : undefined;
      const equip = typeof req.body?.equip === 'string' ? req.body.equip.slice(0, 64) : undefined;
      const outcome = await updateProfileCosmetics(session.callsign, { unlock, equip });
      if (!outcome.ok) {
        return res.status(400).json({
          success: false,
          error: 'error' in outcome ? outcome.error : 'Unable to update cosmetics.',
        });
      }
      res.json({
        success: true,
        progression: outcome.progression,
        tokens: outcome.tokens,
      });
    } catch {
      res.status(500).json({ success: false, error: 'Unable to update cosmetics.' });
    }
  });

  app.post('/api/progression/skills', async (req, res) => {
    try {
      const session = extractBearerSession(req);
      if (!session) {
        return res.status(401).json({ success: false, error: 'Obara sign-in required.' });
      }
      const unlock =
        typeof req.body?.unlock === 'string' ? (req.body.unlock.trim().slice(0, 64) as CombatSkillId) : undefined;
      const equip = Array.isArray(req.body?.equip)
        ? req.body.equip
            .filter((s: unknown): s is string => typeof s === 'string')
            .map((s: string) => s.trim().slice(0, 64) as CombatSkillId)
        : undefined;
      const outcome = await updateProfileSkills(session.callsign, { unlock, equip });
      if (!outcome.ok) {
        return res.status(400).json({
          success: false,
          error: 'error' in outcome ? outcome.error : 'Unable to update combat skills.',
        });
      }
      res.json({
        success: true,
        progression: outcome.progression,
        tokens: outcome.tokens,
      });
    } catch {
      res.status(500).json({ success: false, error: 'Unable to update combat skills.' });
    }
  });

  app.get('/api/leaderboard', async (req, res) => {
    try {
      if (req.query.sector === '8' || req.query.sectorId === '8') {
        const leaderboard = await getSector8Leaderboard();
        return res.json({ leaderboard, sector: 8 });
      }
      const leaderboard = await getLeaderboard();
      res.json({ leaderboard });
    } catch {
      res.json({ leaderboard: INITIAL_LEADERBOARD_DATA });
    }
  });

  app.get('/api/sector8/leaderboard', async (_req, res) => {
    try {
      const leaderboard = await getSector8Leaderboard();
      res.json({ leaderboard, sector: 8 });
    } catch {
      res.status(500).json({ success: false, error: 'Unable to fetch Sector 8 leaderboard.' });
    }
  });

  app.post('/api/leaderboard/submit', async (req, res) => {
    try {
      const body = req.body || {};
      const cleanName = sanitizeCallsign(body.name);
      const session = extractBearerSession(req);

      if (!session) {
        return res.status(401).json({
          success: false,
          requiresAuth: true,
          error: 'Sign in with a PIN-protected Obara Warrior Name to enter the leaderboard.',
        });
      }

      if (!cleanName || cleanName.toUpperCase() !== session.callsign) {
        return res.status(403).json({
          success: false,
          requiresAuth: true,
          error: 'Authenticated Warrior Name mismatch. Sign in under this Warrior Name to post scores.',
        });
      }

      const verifiedProfile = await findExistingProfile(cleanName);
      if (!verifiedProfile || !verifiedProfile.passcodeHash) {
        return res.status(401).json({
          success: false,
          requiresAuth: true,
          error: 'A registered Warrior Name + Access PIN is required to appear on the leaderboard.',
        });
      }

      const score = clampInt(body.score, 0, 100000, 0);
      const kills = clampInt(body.kills, 0, 500, 0);
      const deaths = clampInt(body.deaths, 0, 500, 0);
      const assists = clampInt(body.assists, 0, 500, 0);
      const wins = clampInt(body.wins, 0, 1, 0);
      const coinsAwarded = clampInt(body.coinsAwarded, 0, 5000, 0);
      const heroId: HeroId =
        typeof body.heroId === 'string' && VALID_HEROES.includes(body.heroId as HeroId)
          ? (body.heroId as HeroId)
          : 'assault';
      const gameMode: GameMode =
        typeof body.gameMode === 'string' && VALID_MODES.includes(body.gameMode as GameMode)
          ? (body.gameMode as GameMode)
          : 'ffa';

      if (isBotPlayer(cleanName, Boolean(body.isBot))) {
        return res.json({
          success: true,
          ignored: true,
          reason: 'Rival business crews and empty names are excluded from leaderboards.',
        });
      }

      if (score <= 0 && kills <= 0) {
        const leaderboard = await getLeaderboard();
        return res.json({ success: true, ignored: true, leaderboard });
      }

      const progUpdate = await recordMatchProgressionForProfile(
        verifiedProfile.callsign,
        {
          kills,
          deaths,
          assists,
          score,
          isVictory: wins > 0,
          gameMode,
          coinsAwarded,
        },
        {
          kills,
          deaths,
          wins,
          score,
          heroId,
          coinsAwarded,
        }
      );
      const updatedProfile = progUpdate.profile;

      const isSector8 =
        body.sectorNumber === 8 ||
        body.sectorNumber === '8' ||
        body.sectorId === 8 ||
        body.sectorId === '8';

      if (isSector8) {
        await recordSector8MatchScore({
          name: verifiedProfile.callsign,
          score,
          kills,
          deaths,
          wins,
          heroId,
          isBot: false,
        });
        await syncMmoBattleOutcome({
          roomId: typeof body.roomId === 'string' ? body.roomId : 'sector-8',
          sectorNumber: 8,
          playerName: verifiedProfile.callsign,
          score,
          kills,
          deaths,
          isWinner: wins > 0,
          coinsAwarded,
        });
      }

      const leaderboard = await recordMatchScore({
        name: verifiedProfile.callsign,
        score,
        kills,
        deaths,
        wins,
        heroId,
        isBot: false,
      });

      res.json({
        success: true,
        leaderboard,
        profile: sanitizeProfileForClient(updatedProfile),
        progression: progUpdate.progression,
        progressionSummary: progUpdate.progressionSummary,
        sector: isSector8 ? 8 : undefined,
      });
    } catch {
      res.status(500).json({ success: false, error: 'Unable to submit match score.' });
    }
  });

  app.get('/api/sectors', async (_req, res) => {
    try {
      const sectors = await getSectorsFromDatabase();
      res.json({ sectors });
    } catch {
      res.json({ sectors: [] });
    }
  });

  app.get('/api/mmo/sector/:sectorId', async (req, res) => {
    try {
      const sectorId = parseInt(req.params.sectorId, 10);
      const liveState = await getMmoSectorLiveState(isNaN(sectorId) ? 8 : sectorId);
      res.json({ success: true, liveState });
    } catch {
      res.status(500).json({ success: false, error: 'Unable to load sector state.' });
    }
  });

  app.get('/api/mmo/bounties', async (req, res) => {
    try {
      const sectorId = req.query.sector ? parseInt(req.query.sector as string, 10) : undefined;
      const bounties = await getMmoBounties(sectorId);
      res.json({ success: true, bounties });
    } catch {
      res.status(500).json({ success: false, error: 'Unable to load sector bounties.' });
    }
  });

  app.post('/api/teleport/sector-8', async (req, res) => {
    try {
      const callsign = sanitizeCallsign(req.body?.callsign);
      if (!callsign) {
        return res.status(400).json({ success: false, error: 'Warrior Name required' });
      }

      const timeoutStatus = await isPlayerTimedOut(callsign);
      if (timeoutStatus.isTimedOut) {
        return res.json({
          success: false,
          isTimedOut: true,
          secondsRemaining: timeoutStatus.secondsRemaining,
          error: `Sector 8 lockout active for ${timeoutStatus.secondsRemaining}s.`,
        });
      }

      const chargeResult = await deductTeleportCharge(callsign);
      if (!chargeResult.success) {
        return res.json({
          success: false,
          chargesRemaining: chargeResult.chargesRemaining,
          error: chargeResult.error || 'No teleport charges remaining.',
        });
      }

      res.json({
        success: true,
        chargesRemaining: chargeResult.chargesRemaining,
        message: 'Teleport authorization granted.',
      });
    } catch {
      res.status(500).json({ success: false, error: 'Unable to process teleport.' });
    }
  });

  app.post('/api/teleport/recharge', async (req, res) => {
    try {
      const session = extractBearerSession(req);
      if (!session) {
        return res.status(401).json({ success: false, error: 'Obara sign-in required.' });
      }
      const callsign = sanitizeCallsign(req.body?.callsign);
      if (!callsign || callsign.toUpperCase() !== session.callsign) {
        return res.status(403).json({ success: false, error: 'Session Warrior Name mismatch.' });
      }
      const amount = clampInt(req.body?.amount, 1, 10, 5);
      const newCharges = await rechargeTeleportCharges(callsign, amount);
      res.json({ success: true, chargesRemaining: newCharges });
    } catch {
      res.status(500).json({ success: false, error: 'Unable to recharge teleport.' });
    }
  });

  app.get('/api/player/timeout/:callsign', async (req, res) => {
    try {
      const callsign = sanitizeCallsign(req.params.callsign) || 'Warrior';
      const status = await isPlayerTimedOut(callsign);
      res.json(status);
    } catch {
      res.status(500).json({ isTimedOut: false, secondsRemaining: 0 });
    }
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({ success: false, error: 'API endpoint not found.' });
  });

  app.use((err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error('[API Error]', err);
    if (!res.headersSent) {
      res.status(500).json({
        success: false,
        error: err?.message ? `Server error: ${err.message}` : 'Internal server error.',
      });
    }
  });

  return app;
}
