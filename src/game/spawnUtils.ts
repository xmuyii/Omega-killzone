import { GameMode, PlayerState, TeamId, Wall } from '../types/game';
import { MAP_CONFIG } from './constants';
import { resolveWallCollision } from './raycast';

export interface SpawnPointResult {
  x: number;
  y: number;
  angle: number;
}

/**
 * Selects a tactical spawn position that:
 * - In TDM: places Squad Alpha in the North-West base sector and Squad Bravo in the opposite South-East base sector.
 * - In FFA / BR / Training: places each combatant as far as possible (>= 900px preferred) from all other alive combatants.
 */
export function selectTacticalSpawn(params: {
  spawnPoints: { x: number; y: number }[];
  walls: Wall[];
  existingPlayers: PlayerState[];
  gameMode: GameMode;
  team?: TeamId;
}): SpawnPointResult {
  const { spawnPoints, walls, existingPlayers, gameMode, team } = params;
  const W = MAP_CONFIG.width;
  const H = MAP_CONFIG.height;
  const radius = MAP_CONFIG.playerRadius;
  const alivePlayers = existingPlayers.filter((p) => p.isAlive);

  let candidates: { x: number; y: number }[] = [];

  if (gameMode === 'tdm' && team) {
    if (team === 'alpha') {
      // North-West quadrant stronghold (opposite Bravo)
      candidates = [
        { x: 170, y: 170 },
        { x: 290, y: 170 },
        { x: 170, y: 290 },
        { x: 460, y: 170 },
        { x: 170, y: 460 },
        { x: 210, y: 660 },
        { x: 660, y: 200 },
      ];
    } else {
      // South-East quadrant stronghold (opposite Alpha)
      candidates = [
        { x: W - 170, y: H - 170 },
        { x: W - 290, y: H - 170 },
        { x: W - 170, y: H - 290 },
        { x: W - 460, y: H - 170 },
        { x: W - 170, y: H - 460 },
        { x: W - 210, y: H - 660 },
        { x: W - 660, y: H - 200 },
      ];
    }
  } else {
    // Broad perimeter + map spawn points for maximum dispersion in FFA / BR / Training
    const perimeterExtras = [
      { x: 180, y: 180 },
      { x: W - 180, y: 180 },
      { x: 180, y: H - 180 },
      { x: W - 180, y: H - 180 },
      { x: W / 2, y: 180 },
      { x: W / 2, y: H - 180 },
      { x: 180, y: H / 2 },
      { x: W - 180, y: H / 2 },
      { x: 580, y: 210 },
      { x: W - 580, y: H - 210 },
      { x: 210, y: H - 580 },
      { x: W - 210, y: 580 },
    ];
    candidates = [...spawnPoints, ...perimeterExtras];
  }

  // Deduplicate & resolve clear of walls
  const resolvedCandidates = candidates.map((pt) => {
    const jitteredX = Math.max(radius + 50, Math.min(W - radius - 50, pt.x + (Math.random() - 0.5) * 28));
    const jitteredY = Math.max(radius + 50, Math.min(H - radius - 50, pt.y + (Math.random() - 0.5) * 28));
    return resolveWallCollision(jitteredX, jitteredY, radius + 4, walls);
  });

  if (alivePlayers.length === 0) {
    const pick = resolvedCandidates[Math.floor(Math.random() * resolvedCandidates.length)] || {
      x: gameMode === 'tdm' && team === 'bravo' ? W - 200 : 200,
      y: gameMode === 'tdm' && team === 'bravo' ? H - 200 : 200,
    };
    return {
      x: pick.x,
      y: pick.y,
      angle: Math.atan2(H / 2 - pick.y, W / 2 - pick.x),
    };
  }

  let bestPoint = resolvedCandidates[0];
  let bestScore = -Infinity;

  for (const pt of resolvedCandidates) {
    let minEnemyDist = Infinity;
    let minAllyDist = Infinity;
    let totalEnemyDist = 0;
    let enemyCount = 0;

    for (const p of alivePlayers) {
      const d = Math.hypot(p.x - pt.x, p.y - pt.y);
      if (gameMode === 'tdm' && team && p.team === team) {
        if (d < minAllyDist) minAllyDist = d;
      } else {
        if (d < minEnemyDist) minEnemyDist = d;
        totalEnemyDist += d;
        enemyCount += 1;
      }
    }

    const effectiveMinEnemy = enemyCount > 0 ? minEnemyDist : 2000;
    const avgEnemyDist = enemyCount > 0 ? totalEnemyDist / enemyCount : 2000;
    // Penalize stacking right on top of a teammate
    const allyOverlapPenalty = minAllyDist < 90 ? (90 - minAllyDist) * 12 : 0;
    // Slight randomization so identical ties pick different lanes
    const tieBreak = Math.random() * 45;

    const score = effectiveMinEnemy * 2.2 + avgEnemyDist * 0.35 - allyOverlapPenalty + tieBreak;
    if (score > bestScore) {
      bestScore = score;
      bestPoint = pt;
    }
  }

  const finalPoint = resolveWallCollision(bestPoint.x, bestPoint.y, radius + 2, walls);
  return {
    x: finalPoint.x,
    y: finalPoint.y,
    angle: Math.atan2(H / 2 - finalPoint.y, W / 2 - finalPoint.x),
  };
}
