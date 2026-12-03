import { LeaderboardData, LeaderboardEntry, HeroId } from '../types/game';
import { isBotPlayer } from './botUtils';

// Authentic tournament leaderboards: ONLY real human players are tracked.
// Bots and simulated entities are strictly prohibited across all boards.
export const INITIAL_LEADERBOARD_DATA: LeaderboardData = {
  daily: [],
  thisWeek: [],
  lastWeek: [],
  allTime: [],
};

const STORAGE_KEY = 'killstrike_leaderboard_data_v3';
const WINNERS_SEEN_KEY = 'killstrike_last_week_winners_seen_v1';

export function getLeaderboardData(): LeaderboardData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed: LeaderboardData = JSON.parse(raw);
      // Strictly filter out any bot entries from legacy caches
      const cleanList = (list?: LeaderboardEntry[]) =>
        (Array.isArray(list) ? list : []).filter((e) => !isBotPlayer(e.name));

      return {
        daily: cleanList(parsed.daily),
        thisWeek: cleanList(parsed.thisWeek),
        lastWeek: cleanList(parsed.lastWeek),
        allTime: cleanList(parsed.allTime),
      };
    }
  } catch (e) {
    console.warn('Failed to load local leaderboard:', e);
  }
  return INITIAL_LEADERBOARD_DATA;
}

export function saveLeaderboardData(data: LeaderboardData): void {
  try {
    // Purge any bot names before saving
    const cleanList = (list?: LeaderboardEntry[]) =>
      (Array.isArray(list) ? list : []).filter((e) => !isBotPlayer(e.name));

    const cleanData: LeaderboardData = {
      daily: cleanList(data.daily),
      thisWeek: cleanList(data.thisWeek),
      lastWeek: cleanList(data.lastWeek),
      allTime: cleanList(data.allTime),
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(cleanData));
  } catch (e) {
    console.warn('Failed to save leaderboard data:', e);
  }
}

export function recordPlayerMatchResult(params: {
  playerName: string;
  heroId: HeroId;
  kills: number;
  deaths: number;
  score: number;
  isWin: boolean;
}): LeaderboardData {
  const current = getLeaderboardData();
  const { playerName, heroId, kills, deaths, score, isWin } = params;

  // Strict check: bots never enter leaderboards!
  if (!playerName || isBotPlayer(playerName) || (kills === 0 && score === 0)) {
    return current;
  }

  const updateList = (list: LeaderboardEntry[]): LeaderboardEntry[] => {
    // Exclude any bots from existing list
    const filtered = list.filter((e) => !isBotPlayer(e.name));
    const idx = filtered.findIndex((e) => e.name.toLowerCase() === playerName.toLowerCase());

    if (idx >= 0) {
      const existing = filtered[idx];
      const newKills = existing.kills + kills;
      const newDeaths = existing.deaths + deaths;
      const newWins = existing.wins + (isWin ? 1 : 0);
      const newScore = existing.score + score;
      const kd = (newKills / Math.max(1, newDeaths)).toFixed(2);
      filtered[idx] = {
        ...existing,
        heroId,
        kills: newKills,
        deaths: newDeaths,
        wins: newWins,
        score: newScore,
        kd,
      };
    } else {
      const kd = (kills / Math.max(1, deaths)).toFixed(2);
      filtered.push({
        id: `player-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: playerName.toUpperCase(),
        heroId,
        kills,
        deaths,
        wins: isWin ? 1 : 0,
        score,
        rank: filtered.length + 1,
        kd,
        title: 'Verified Combatant',
      });
    }

    // Sort by score descending and recalculate ranks
    filtered.sort((a, b) => b.score - a.score);
    return filtered.map((item, index) => ({
      ...item,
      rank: index + 1,
    }));
  };

  current.daily = updateList(current.daily);
  current.thisWeek = updateList(current.thisWeek);
  current.allTime = updateList(current.allTime);

  saveLeaderboardData(current);
  return current;
}

export function hasSeenLastWeekWinners(): boolean {
  try {
    return sessionStorage.getItem(WINNERS_SEEN_KEY) === 'true';
  } catch {
    return false;
  }
}

export function markLastWeekWinnersAsSeen(): void {
  try {
    sessionStorage.setItem(WINNERS_SEEN_KEY, 'true');
  } catch (e) {
    console.warn(e);
  }
}
