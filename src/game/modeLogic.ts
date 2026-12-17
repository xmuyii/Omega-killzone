import {
  CaptureZone,
  CompanionUnit,
  GameMode,
  HeroId,
  MapId,
  PlayerState,
  SearchDestroyState,
  TeamId,
  Wall,
} from '../types/game';
import { HERO_DEFINITIONS, MAP_CONFIG } from './constants';
import { CUSTOM_WEAPONS, hasSkill } from './loadoutData';
import { hasLineOfSight, resolveWallCollision, angleDiff } from './raycast';

export const MAP_ROTATION_ORDER: MapId[] = [
  'cyber-complex',
  'bunker-9',
  'neon-slums',
  'desert-outpost',
];

export function getNextMapId(current: MapId): MapId {
  const idx = MAP_ROTATION_ORDER.indexOf(current);
  return MAP_ROTATION_ORDER[(idx + 1) % MAP_ROTATION_ORDER.length];
}

export function isTeamGameMode(mode?: GameMode): boolean {
  return mode === 'tdm' || mode === 'tdm_warzone' || mode === 'search_and_destroy';
}

export function getTeamsForMode(mode?: GameMode): TeamId[] {
  if (mode === 'tdm_warzone') return ['alpha', 'bravo', 'charlie', 'delta'];
  if (mode === 'tdm' || mode === 'search_and_destroy') return ['alpha', 'bravo'];
  return [];
}

export function areTeammates(mode: GameMode | undefined, a?: { team?: TeamId }, b?: { team?: TeamId }): boolean {
  if (!isTeamGameMode(mode)) return false;
  return Boolean(a?.team && b?.team && a.team === b.team);
}

export function getTeamDisplayName(team: TeamId): string {
  switch (team) {
    case 'alpha':
      return 'Squad Alpha';
    case 'bravo':
      return 'Squad Bravo';
    case 'charlie':
      return 'Squad Charlie';
    case 'delta':
      return 'Squad Delta';
  }
}

export function createTeamLives(mode: GameMode): Record<string, number> {
  if (mode === 'tdm') return { alpha: 100, bravo: 100 };
  if (mode === 'tdm_warzone') return { alpha: 100, bravo: 100, charlie: 100, delta: 100 };
  return { alpha: 0, bravo: 0 };
}

export function createTeamScores(mode: GameMode): Record<string, number> {
  if (mode === 'tdm_warzone') return { alpha: 0, bravo: 0, charlie: 0, delta: 0 };
  return { alpha: 0, bravo: 0 };
}

export function createCaptureZones(mode: GameMode, walls: Wall[]): CaptureZone[] {
  const W = MAP_CONFIG.width;
  const H = MAP_CONFIG.height;
  const resolveZone = (x: number, y: number) => resolveWallCollision(x, y, 42, walls);

  if (mode === 'tdm') {
    const raw: Array<{ id: string; label: string; x: number; y: number; owner: TeamId | null }> = [
      { id: 'zone-a', label: 'A', x: 520, y: 520, owner: 'alpha' },
      { id: 'zone-b', label: 'B', x: W - 620, y: 580, owner: null },
      { id: 'zone-c', label: 'C', x: 620, y: H - 580, owner: null },
      { id: 'zone-d', label: 'D', x: W - 520, y: H - 520, owner: 'bravo' },
    ];
    return raw.map((z) => {
      const pos = resolveZone(z.x, z.y);
      return {
        id: z.id,
        label: z.label,
        x: pos.x,
        y: pos.y,
        radius: 105,
        ownerTeam: z.owner,
        capturingTeam: null,
        progress: z.owner ? 1 : 0,
        state: z.owner ? 'controlled' : 'neutral',
      };
    });
  }

  if (mode === 'tdm_warzone') {
    const raw: Array<{ id: string; label: string; x: number; y: number; owner: TeamId | null }> = [
      { id: 'zone-a', label: 'A', x: 460, y: 460, owner: 'alpha' },
      { id: 'zone-b', label: 'B', x: W / 2, y: 420, owner: null },
      { id: 'zone-c', label: 'C', x: W - 460, y: 460, owner: 'charlie' },
      { id: 'zone-d', label: 'D', x: 440, y: H / 2, owner: null },
      { id: 'zone-e', label: 'E', x: W - 440, y: H / 2, owner: null },
      { id: 'zone-f', label: 'F', x: 460, y: H - 460, owner: 'delta' },
      { id: 'zone-g', label: 'G', x: W / 2, y: H - 420, owner: null },
      { id: 'zone-h', label: 'H', x: W - 460, y: H - 460, owner: 'bravo' },
    ];
    return raw.map((z) => {
      const pos = resolveZone(z.x, z.y);
      return {
        id: z.id,
        label: z.label,
        x: pos.x,
        y: pos.y,
        radius: 98,
        ownerTeam: z.owner,
        capturingTeam: null,
        progress: z.owner ? 1 : 0,
        state: z.owner ? 'controlled' : 'neutral',
      };
    });
  }

  return [];
}

export function stepCaptureZones(
  zones: CaptureZone[],
  players: Record<string, PlayerState>,
  dt: number,
  now: number,
  domination: { team: TeamId | null; endsAt: number }
): { dominationTeam: TeamId | null; dominationEndsAt: number; instantWinner: TeamId | null } {
  if (zones.length === 0) return { dominationTeam: null, dominationEndsAt: 0, instantWinner: null };
  const alivePlayers = Object.values(players).filter((p) => p.isAlive && p.team);

  for (const zone of zones) {
    if (zone.state === 'neutral_locked') {
      if (zone.neutralLockEndsAt && now >= zone.neutralLockEndsAt) {
        zone.state = 'neutral';
        zone.neutralLockEndsAt = undefined;
        zone.capturingTeam = null;
        zone.progress = 0;
      }
      continue;
    }

    const counts: Partial<Record<TeamId, number>> = {};
    const aseBonuses: Partial<Record<TeamId, number>> = {};
    for (const p of alivePlayers) {
      if (!p.team) continue;
      if (Math.hypot(p.x - zone.x, p.y - zone.y) <= zone.radius) {
        counts[p.team] = (counts[p.team] || 0) + 1;
        if (hasSkill(p.skills, 'ase_capturer')) {
          aseBonuses[p.team] = (aseBonuses[p.team] || 0) + 0.4;
        }
      }
    }

    const teamsPresent = (Object.keys(counts) as TeamId[]).filter((t) => (counts[t] || 0) > 0);
    if (teamsPresent.length !== 1) {
      // Contested or empty
      if (teamsPresent.length === 0) {
        if (zone.state === 'neutralizing' && zone.ownerTeam) {
          zone.progress = Math.min(1, zone.progress + dt / 8);
          if (zone.progress >= 1) zone.state = 'controlled';
        } else if (zone.state === 'capturing') {
          zone.progress = Math.max(0, zone.progress - dt / 8);
          if (zone.progress <= 0) {
            zone.state = 'neutral';
            zone.capturingTeam = null;
          }
        }
      }
      continue;
    }

    const activeTeam = teamsPresent[0];
    const occupants = counts[activeTeam] || 1;
    const speedBoost = 1 + Math.min(1, (occupants - 1) * 0.25) + (aseBonuses[activeTeam] || 0);

    if (zone.ownerTeam === null) {
      // Neutral zone: 10 seconds to capture
      zone.state = 'capturing';
      if (zone.capturingTeam !== activeTeam) {
        zone.capturingTeam = activeTeam;
        zone.progress = 0;
      }
      zone.progress = Math.min(1, zone.progress + (dt * speedBoost) / 10);
      if (zone.progress >= 1) {
        zone.ownerTeam = activeTeam;
        zone.capturingTeam = null;
        zone.state = 'controlled';
        zone.progress = 1;
      }
    } else if (zone.ownerTeam !== activeTeam) {
      // Enemy zone: 5 seconds to neutralize
      zone.state = 'neutralizing';
      zone.capturingTeam = activeTeam;
      zone.progress = Math.max(0, zone.progress - (dt * speedBoost) / 5);
      if (zone.progress <= 0) {
        zone.ownerTeam = null;
        zone.capturingTeam = null;
        zone.progress = 0;
        zone.state = 'neutral_locked';
        zone.neutralLockEndsAt = now + 3000; // 3s neutral cooldown lock
      }
    } else {
      // Friendly zone reinforced
      zone.state = 'controlled';
      zone.capturingTeam = null;
      zone.progress = 1;
    }
  }

  // Check if all capture zones are controlled by a single team for 30s instant domination win
  const firstOwner = zones[0]?.ownerTeam;
  const allHeldByOne = Boolean(firstOwner && zones.every((z) => z.state === 'controlled' && z.ownerTeam === firstOwner));

  if (allHeldByOne && firstOwner) {
    if (domination.team === firstOwner) {
      if (now >= domination.endsAt) {
        return { dominationTeam: firstOwner, dominationEndsAt: domination.endsAt, instantWinner: firstOwner };
      }
      return { dominationTeam: domination.team, dominationEndsAt: domination.endsAt, instantWinner: null };
    }
    return { dominationTeam: firstOwner, dominationEndsAt: now + 30_000, instantWinner: null };
  }

  return { dominationTeam: null, dominationEndsAt: 0, instantWinner: null };
}

export function createSearchDestroyState(
  walls: Wall[],
  round: number = 1,
  roundScores: Record<TeamId, number> = { alpha: 0, bravo: 0, charlie: 0, delta: 0 },
  now: number = Date.now()
): SearchDestroyState {
  // Swap sides after Round 4 (rounds 1-4 alpha attacks, 5-8 bravo attacks, round 9 tiebreaker alpha attacks)
  const attackingTeam: TeamId = round <= 4 || round === 9 ? 'alpha' : 'bravo';
  const defendingTeam: TeamId = attackingTeam === 'alpha' ? 'bravo' : 'alpha';
  const site = resolveWallCollision(MAP_CONFIG.width / 2, MAP_CONFIG.height / 2, 48, walls);

  return {
    round,
    maxRounds: 8,
    attackingTeam,
    defendingTeam,
    roundScores,
    roundEndsAt: now + 120_000,
    roundPhase: 'active',
    siteX: site.x,
    siteY: site.y,
    siteRadius: 115,
    tokenCarrierId: null,
    tokenX: attackingTeam === 'alpha' ? 420 : MAP_CONFIG.width - 420,
    tokenY: attackingTeam === 'alpha' ? MAP_CONFIG.height - 420 : 420,
    roundWinner: null,
  };
}

export function applyCharacterSpawnTraits(p: PlayerState) {
  // Apply queued swap strictly upon spawn/respawn
  if (p.pendingHeroId && HERO_DEFINITIONS[p.pendingHeroId]) {
    p.heroId = p.pendingHeroId;
    p.pendingHeroId = undefined;
  }
  if (p.pendingWeaponId && CUSTOM_WEAPONS[p.pendingWeaponId]) {
    p.weaponId = p.pendingWeaponId;
    p.pendingWeaponId = undefined;
  }
  if (p.pendingEffectId) {
    p.effectId = p.pendingEffectId;
    p.pendingEffectId = undefined;
  }
  if (p.pendingSkills) {
    p.skills = [...p.pendingSkills].slice(0, 2);
    p.pendingSkills = undefined;
  }

  const h = HERO_DEFINITIONS[p.heroId] || HERO_DEFINITIONS.assault;
  const customWeapon = p.weaponId && CUSTOM_WEAPONS[p.weaponId] ? CUSTOM_WEAPONS[p.weaponId] : null;
  const armorBonus = hasSkill(p.skills, 'isegun_vanguard') ? 100 : 0;
  p.maxHp = h.maxHp;
  p.hp = h.maxHp;
  p.maxArmor = h.maxArmor + armorBonus;
  p.armor = h.maxArmor + armorBonus;
  p.maxAmmo = customWeapon ? customWeapon.maxAmmo : h.maxAmmo;
  p.ammo = p.maxAmmo;
  p.isUsingPistol = false;
  p.isReloading = false;
  p.abilityActive = null;
  p.isDemonic = false;
  p.paralyzedUntil = 0;
  p.grenadeInventory = hasSkill(p.skills, 'alagbede_tech') ? 3 : 2;

  // Life-limited warrior charges
  const isSunday = isSundayHero(p.heroId);
  const isOyeku = isOyekuHero(p.heroId);
  p.swordsLeft = isSunday ? 2 : 0;
  p.teleportsLeft = isOyeku ? 2 : 0;
  p.silentSteps = isOyeku;
}

export function isSundayHero(heroId: HeroId): boolean {
  return heroId === 'assault' || heroId === 'stalker' || heroId === 'firefly';
}

export function isJakitiHero(heroId: HeroId): boolean {
  return heroId === 'shotgun' || heroId === 'sparkle';
}

export function isOyekuHero(heroId: HeroId): boolean {
  return heroId === 'sniper' || heroId === 'valkyrie' || heroId === 'mirage' || heroId === 'raven';
}

export function isAkanjiHero(heroId: HeroId): boolean {
  return heroId === 'marksman' || heroId === 'bastion' || heroId === 'titan';
}

export function updateJakitiDemonicStates(players: Record<string, PlayerState>, gameMode: GameMode, walls: Wall[]) {
  const alive = Object.values(players).filter((p) => p.isAlive);
  for (const p of alive) {
    if (!isJakitiHero(p.heroId)) {
      p.isDemonic = false;
      continue;
    }
    const hero = HERO_DEFINITIONS[p.heroId];
    const threatRange = Math.max(300, hero.fireRange * 1.3);
    let seesThreat = false;
    for (const other of alive) {
      if (other.id === p.id || areTeammates(gameMode, p, other)) continue;
      const dist = Math.hypot(other.x - p.x, other.y - p.y);
      if (dist > threatRange) continue;
      const diff = Math.abs(angleDiff(Math.atan2(other.y - p.y, other.x - p.x), p.angle));
      if (diff <= hero.fireAngle * 0.85 && hasLineOfSight(p.x, p.y, other.x, other.y, walls)) {
        seesThreat = true;
        break;
      }
    }
    p.isDemonic = seesThreat;
  }
}

export function stepCompanions(params: {
  companions: CompanionUnit[];
  players: Record<string, PlayerState>;
  walls: Wall[];
  gameMode: GameMode;
  dt: number;
  now: number;
  hitTrack: Map<string, Set<string>>;
  onHitPlayer: (target: PlayerState, dmg: number, ownerId: string, paralyzeMs?: number) => void;
}) {
  const { companions, players, walls, gameMode, dt, now, hitTrack, onHitPlayer } = params;
  const alive = Object.values(players).filter((p) => p.isAlive);

  for (let i = companions.length - 1; i >= 0; i--) {
    const c = companions[i];
    if (c.hp <= 0 || now >= c.expiresAt) {
      hitTrack.delete(c.id);
      companions.splice(i, 1);
      continue;
    }

    const owner = players[c.ownerId];
    if (c.kind === 'sword' || c.kind === 'dark_spirit') {
      c.x += c.vx * dt;
      c.y += c.vy * dt;

      // Stop if colliding with a wall
      const hitWall = walls.some(
        (w) => c.x >= w.x - 10 && c.x <= w.x + w.width + 10 && c.y >= w.y - 10 && c.y <= w.y + w.height + 10
      );
      if (hitWall || c.x < 10 || c.x > MAP_CONFIG.width - 10 || c.y < 10 || c.y > MAP_CONFIG.height - 10) {
        hitTrack.delete(c.id);
        companions.splice(i, 1);
        continue;
      }

      let struckSet = hitTrack.get(c.id);
      if (!struckSet) {
        struckSet = new Set<string>();
        hitTrack.set(c.id, struckSet);
      }

      const hitRadius = c.kind === 'dark_spirit' ? 38 : 30;
      for (const target of alive) {
        if (target.id === c.ownerId || areTeammates(gameMode, owner, target)) continue;
        if (struckSet.has(target.id)) continue;
        if (Math.hypot(target.x - c.x, target.y - c.y) <= MAP_CONFIG.playerRadius + hitRadius) {
          struckSet.add(target.id);
          if (c.kind === 'sword') {
            onHitPlayer(target, 175, c.ownerId);
          } else {
            // Dark Spirit slows and paralyzes struck enemy!
            onHitPlayer(target, 65, c.ownerId, 2400);
          }
        }
      }
      continue;
    }

    // Robotic red-eyed Hunter Hound (Oyeku Okanran)
    if (c.kind === 'hound') {
      let target = c.targetId ? players[c.targetId] : undefined;
      if (!target || !target.isAlive) {
        let best: PlayerState | null = null;
        let bestDist = Infinity;
        for (const p of alive) {
          if (p.id === c.ownerId || areTeammates(gameMode, owner, p)) continue;
          const d = Math.hypot(p.x - c.x, p.y - c.y);
          if (d < bestDist) {
            bestDist = d;
            best = p;
          }
        }
        target = best || undefined;
        c.targetId = target?.id || null;
      }

      if (target) {
        const ang = Math.atan2(target.y - c.y, target.x - c.x);
        c.angle = ang;
        const speed = 315;
        const nextPos = resolveWallCollision(
          c.x + Math.cos(ang) * speed * dt,
          c.y + Math.sin(ang) * speed * dt,
          14,
          walls
        );
        c.x = nextPos.x;
        c.y = nextPos.y;

        if (Math.hypot(target.x - c.x, target.y - c.y) <= MAP_CONFIG.playerRadius + 20) {
          const biteCooldownKey = `${c.id}:${target.id}`;
          const lastBite = Number(hitTrack.get(c.id)?.has(biteCooldownKey) ? 1 : 0);
          if (!lastBite) {
            onHitPlayer(target, 70, c.ownerId);
            const set = hitTrack.get(c.id) || new Set<string>();
            set.add(biteCooldownKey);
            hitTrack.set(c.id, set);
            setTimeout(() => set.delete(biteCooldownKey), 650);
          }
        }
      }
    }
  }
}
