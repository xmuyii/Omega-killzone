import express from 'express';
import { HeroId } from '../src/types/game';
import { INITIAL_LEADERBOARD_DATA } from '../src/game/leaderboardData';
import {
  getDatabaseStatus,
  getPlayerProfile,
  savePlayerProfile,
  updatePlayerTokens,
  getLeaderboard,
  recordMatchScore,
  SUPABASE_SQL_SCHEMA,
  getSectorsFromDatabase,
  getMmoSectorLiveState,
  getMmoBounties,
  SECTOR8_SQL_MIGRATION,
  getSector8Leaderboard,
  recordSector8MatchScore,
  isBotPlayer,
  deductTeleportCharge,
  rechargeTeleportCharges,
  isPlayerTimedOut,
  authenticatePlayer,
  getSupabaseConfigStatus,
  sanitizeProfileForClient,
  syncMmoBattleOutcome,
} from './db';

const VALID_HEROES: HeroId[] = ['sniper', 'shotgun', 'assault', 'marksman'];

function sanitizeCallsign(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[^a-zA-Z0-9_\-\s]/g, '').trim().slice(0, 16);
}

function clampInt(val: unknown, min: number, max: number, fallback = 0): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

export function createApiApp(): express.Express {
  const app = express();
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      mode: 'single-player-mvp',
      time: Date.now(),
      vercel: Boolean(process.env.VERCEL),
    });
  });

  app.get('/api/database/status', (_req, res) => {
    res.json(getDatabaseStatus());
  });

  app.get('/api/database/schema', (_req, res) => {
    res.type('text/plain').send(SUPABASE_SQL_SCHEMA);
  });

  app.get('/api/player/:callsign', async (req, res) => {
    try {
      const callsign = sanitizeCallsign(req.params.callsign) || 'Agent';
      const profile = await getPlayerProfile(callsign);
      res.json({ success: true, profile: sanitizeProfileForClient(profile) });
    } catch {
      res.status(500).json({ success: false, error: 'Unable to load operative profile.' });
    }
  });

  app.post('/api/player/sync', async (req, res) => {
    try {
      const body = req.body || {};
      const callsign = sanitizeCallsign(body.callsign);
      if (!callsign) {
        return res.status(400).json({ success: false, error: 'Valid operative callsign required.' });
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
      res.status(500).json({ success: false, error: 'Unable to sync operative profile.' });
    }
  });

  app.post('/api/auth/login', async (req, res) => {
    try {
      const callsign = sanitizeCallsign(req.body?.callsign);
      const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.slice(0, 32) : undefined;
      const result = await authenticatePlayer(callsign, passcode);
      if (!result.success) {
        return res.status(400).json(result);
      }
      res.json(result);
    } catch {
      res.status(500).json({ success: false, error: 'Authentication service unavailable.' });
    }
  });

  app.post('/api/auth/register', async (req, res) => {
    try {
      const callsign = sanitizeCallsign(req.body?.callsign);
      const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.slice(0, 32) : undefined;
      const result = await authenticatePlayer(callsign, passcode);
      if (!result.success) {
        return res.status(400).json(result);
      }
      res.json(result);
    } catch {
      res.status(500).json({ success: false, error: 'Registration service unavailable.' });
    }
  });

  app.get('/api/auth/status', (_req, res) => {
    try {
      const status = getSupabaseConfigStatus();
      res.json({ success: true, ...status });
    } catch {
      res.status(500).json({ success: false, error: 'Unable to check auth status.' });
    }
  });

  app.post('/api/player/tokens', async (req, res) => {
    try {
      const callsign = sanitizeCallsign(req.body?.callsign);
      if (!callsign) {
        return res.status(400).json({ success: false, error: 'Valid operative callsign required.' });
      }
      const deltaTokens = clampInt(req.body?.deltaTokens, -100000, 100000, 0);
      const tokens = await updatePlayerTokens(callsign, deltaTokens);
      res.json({ success: true, tokens });
    } catch {
      res.status(500).json({ success: false, error: 'Unable to update tokens.' });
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

  app.get('/api/sector8/migration', (_req, res) => {
    res.type('text/plain').send(SECTOR8_SQL_MIGRATION);
  });

  app.post('/api/leaderboard/submit', async (req, res) => {
    try {
      const body = req.body || {};
      const cleanName = sanitizeCallsign(body.name);
      const score = clampInt(body.score, 0, 100000, 0);
      const kills = clampInt(body.kills, 0, 500, 0);
      const deaths = clampInt(body.deaths, 0, 500, 0);
      const wins = clampInt(body.wins, 0, 1, 0);
      const coinsAwarded = clampInt(body.coinsAwarded, 0, 5000, 0);
      const heroId: HeroId =
        typeof body.heroId === 'string' && VALID_HEROES.includes(body.heroId as HeroId)
          ? (body.heroId as HeroId)
          : 'assault';

      if (!cleanName || isBotPlayer(cleanName, Boolean(body.isBot))) {
        return res.json({
          success: true,
          ignored: true,
          reason: 'Bots and empty callsigns are excluded from leaderboards.',
        });
      }

      if (score <= 0 && kills <= 0) {
        const leaderboard = await getLeaderboard();
        return res.json({ success: true, ignored: true, leaderboard });
      }

      // Accumulate lifetime profile totals safely server-side
      const existingProfile = await getPlayerProfile(cleanName);
      const updatedProfile = await savePlayerProfile({
        callsign: cleanName,
        tokens: existingProfile.tokens + coinsAwarded,
        kills: existingProfile.kills + kills,
        deaths: existingProfile.deaths + deaths,
        wins: existingProfile.wins + wins,
        matches: existingProfile.matches + 1,
        highScore: Math.max(existingProfile.highScore, score),
        equippedHero: heroId,
      });

      const isSector8 =
        body.sectorNumber === 8 ||
        body.sectorNumber === '8' ||
        body.sectorId === 8 ||
        body.sectorId === '8';

      if (isSector8) {
        await recordSector8MatchScore({
          name: cleanName,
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
          playerName: cleanName,
          score,
          kills,
          deaths,
          isWinner: wins > 0,
          coinsAwarded,
        });
      }

      const leaderboard = await recordMatchScore({
        name: cleanName,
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
        return res.status(400).json({ success: false, error: 'Callsign required' });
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
      const callsign = sanitizeCallsign(req.body?.callsign);
      if (!callsign) return res.status(400).json({ success: false, error: 'Callsign required' });
      const amount = clampInt(req.body?.amount, 1, 10, 5);
      const newCharges = await rechargeTeleportCharges(callsign, amount);
      res.json({ success: true, chargesRemaining: newCharges });
    } catch {
      res.status(500).json({ success: false, error: 'Unable to recharge teleport.' });
    }
  });

  app.get('/api/player/timeout/:callsign', async (req, res) => {
    try {
      const callsign = sanitizeCallsign(req.params.callsign) || 'Agent';
      const status = await isPlayerTimedOut(callsign);
      res.json(status);
    } catch {
      res.status(500).json({ isTimedOut: false, secondsRemaining: 0 });
    }
  });

  return app;
}
