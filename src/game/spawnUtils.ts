import { CaptureZone, GameMode, PlayerState, SearchDestroyState, TeamId, Wall } from '../types/game';
import { MAP_CONFIG } from './constants';
import { resolveWallCollision } from './raycast';

export interface SpawnPointResult {
  x: number;
  y: number;
  angle: number;
}

function getTeamBaseCandidates(team: TeamId, mode: GameMode, W: number, H: number, snd?: SearchDestroyState): { x: number; y: number }[] {
  if (mode === 'search_and_destroy' && snd) {
    const isAttacking = team === snd.attackingTeam;
    if (isAttacking) {
      return [
        { x: 220, y: H - 220 },
        { x: 340, y: H - 220 },
        { x: 220, y: H - 360 },
        { x: 460, y: H - 260 },
      ];
    }
    return [
      { x: W - 240, y: 240 },
      { x: W - 360, y: 240 },
      { x: W - 240, y: 380 },
      { x: W - 460, y: 280 },
    ];
  }

  switch (team) {
    case 'alpha':
      return [
        { x: 170, y: 170 },
        { x: 290, y: 170 },
        { x: 170, y: 290 },
        { x: 460, y: 170 },
        { x: 170, y: 460 },
      ];
    case 'bravo':
      return [
        { x: W - 170, y: H - 170 },
        { x: W - 290, y: H - 170 },
        { x: W - 170, y: H - 290 },
        { x: W - 460, y: H - 170 },
        { x: W - 170, y: H - 460 },
      ];
    case 'charlie':
      return [
        { x: W - 170, y: 170 },
        { x: W - 290, y: 170 },
        { x: W - 170, y: 290 },
        { x: W - 460, y: 170 },
        { x: W - 170, y: 460 },
      ];
    case 'delta':
      return [
        { x: 170, y: H - 170 },
        { x: 290, y: H - 170 },
        { x: 170, y: H - 290 },
        { x: 460, y: H - 170 },
        { x: 170, y: H - 460 },
      ];
  }
}

/**
 * Selects a tactical spawn position that:
 * - In TDM / TDM Warzone: prioritizes safe anchors near controlled Capture Zones; falls back to team strongholds or far dispersion if 0 zones held.
 * - In Search & Destroy: places Attackers vs Defenders on opposite tactical sides of the map.
 * - In FFA / BR / Training: maximizes separation from all active combatants.
 */
export function selectTacticalSpawn(params: {
  spawnPoints: { x: number; y: number }[];
  walls: Wall[];
  existingPlayers: PlayerState[];
  gameMode: GameMode;
  team?: TeamId;
  captureZones?: CaptureZone[];
  searchDestroy?: SearchDestroyState;
}): SpawnPointResult {
  const { spawnPoints, walls, existingPlayers, gameMode, team, captureZones, searchDestroy } = params;
  const W = MAP_CONFIG.width;
  const H = MAP_CONFIG.height;
  const radius = MAP_CONFIG.playerRadius;
  const alivePlayers = existingPlayers.filter((p) => p.isAlive);
  const isTeamMode = gameMode === 'tdm' || gameMode === 'tdm_warzone' || gameMode === 'search_and_destroy';

  let candidates: { x: number; y: number }[] = [];

  if ((gameMode === 'tdm' || gameMode === 'tdm_warzone') && team) {
    const ownedZones = (captureZones || []).filter((z) => z.ownerTeam === team && z.state === 'controlled');
    if (ownedZones.length > 0) {
      // Spawn near controlled capture zones if clear of immediate enemies
      for (const z of ownedZones) {
        const offsets = [
          { dx: 0, dy: 0 },
          { dx: 85, dy: 0 },
          { dx: -85, dy: 0 },
          { dx: 0, dy: 85 },
          { dx: 0, dy: -85 },
        ];
        for (const off of offsets) {
          const cx = Math.max(80, Math.min(W - 80, z.x + off.dx));
          const cy = Math.max(80, Math.min(H - 80, z.y + off.dy));
          const enemyNear = alivePlayers.some((p) => p.team !== team && Math.hypot(p.x - cx, p.y - cy) < 320);
          if (!enemyNear) {
            candidates.push({ x: cx, y: cy });
          }
        }
      }
    }

    if (candidates.length === 0) {
      // Fall back to team stronghold + far corners when holding 0 safe zones
      candidates = [
        ...getTeamBaseCandidates(team, gameMode, W, H),
        ...spawnPoints,
      ];
    }
  } else if (gameMode === 'search_and_destroy' && team) {
    candidates = getTeamBaseCandidates(team, gameMode, W, H, searchDestroy);
  } else {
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

  const resolvedCandidates = candidates.map((pt) => {
    const jitteredX = Math.max(radius + 50, Math.min(W - radius - 50, pt.x + (Math.random() - 0.5) * 28));
    const jitteredY = Math.max(radius + 50, Math.min(H - radius - 50, pt.y + (Math.random() - 0.5) * 28));
    return resolveWallCollision(jitteredX, jitteredY, radius + 4, walls);
  });

  if (alivePlayers.length === 0) {
    const pick = resolvedCandidates[Math.floor(Math.random() * resolvedCandidates.length)] || {
      x: isTeamMode && team === 'bravo' ? W - 200 : 200,
      y: isTeamMode && team === 'bravo' ? H - 200 : 200,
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
      if (isTeamMode && team && p.team === team) {
        if (d < minAllyDist) minAllyDist = d;
      } else {
        if (d < minEnemyDist) minEnemyDist = d;
        totalEnemyDist += d;
        enemyCount += 1;
      }
    }

    const effectiveMinEnemy = enemyCount > 0 ? minEnemyDist : 2000;
    const avgEnemyDist = enemyCount > 0 ? totalEnemyDist / enemyCount : 2000;
    const allyOverlapPenalty = minAllyDist < 90 ? (90 - minAllyDist) * 12 : 0;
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
