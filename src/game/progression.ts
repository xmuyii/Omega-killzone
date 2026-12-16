import type { GameMode, HeroId, RankTierId, StreakType, XpBreakdownLine } from '../types/game';
import {
  COSMETIC_MAP,
  MAX_LEVEL,
  RANK_TIERS,
  getRankTier,
  levelFromXp,
  levelProgress,
  nextRankTier,
  rankIndex,
  rankForLevel as baseRankForLevel,
  xpForLevel,
  xpToNextLevel,
  type RankTierDef,
} from './loadoutData';

export type SkinArchetype = 'ode' | 'alagbede' | 'eso' | 'omooya';

export type XpLine = XpBreakdownLine;

export interface RankTier extends RankTierDef {
  index: number;
}

export interface SkinVariantDef {
  id: string;
  arch: SkinArchetype;
  variant: string;
  name: string;
  yoruba?: string;
  minLevel: number;
}

export interface TrailDef {
  id: string;
  name: string;
  yoruba?: string;
  color: string;
  accent?: string;
  minLevel: number;
}

export interface MatchXpInput {
  kills: number;
  assists: number;
  deaths: number;
  headshots: number;
  clutchKills: number;
  isVictory: boolean;
  placement?: number;
  gameMode: GameMode;
  durationSeconds: number;
  streakXpTotal?: number;
}

export interface MatchXpResult {
  total: number;
  lines: XpLine[];
}

export interface ApplyXpResult {
  xpBefore: number;
  xpAfter: number;
  levelBefore: number;
  levelAfter: number;
  rankBefore: RankTier;
  rankAfter: RankTier;
  leveledUp: boolean;
  rankedUp: boolean;
  progressBefore: ReturnType<typeof levelProgress>;
  progressAfter: ReturnType<typeof levelProgress>;
  newUnlocks: SkinVariantDef[];
}

export {
  MAX_LEVEL,
  RANK_TIERS,
  getRankTier,
  levelFromXp,
  levelProgress,
  nextRankTier,
  rankIndex,
  xpForLevel,
  xpToNextLevel,
};

export function rankForLevel(level: number): RankTier {
  const tier = baseRankForLevel(level);
  return {
    ...tier,
    index: rankIndex(tier.id),
  };
}

export function skinArchetypeForHero(heroId: HeroId | string): SkinArchetype {
  switch (heroId) {
    case 'sniper':
    case 'valkyrie':
    case 'mirage':
    case 'raven':
      return 'ode';
    case 'shotgun':
    case 'sparkle':
    case 'titan':
      return 'alagbede';
    case 'marksman':
    case 'bastion':
      return 'omooya';
    default:
      return 'eso';
  }
}

export const SKIN_VARIANTS = ['default', 'etu', 'sanyan', 'alaari', 'imole'] as const;

export const SKIN_MIN_LEVEL: Record<(typeof SKIN_VARIANTS)[number], number> = {
  default: 1,
  etu: 3,
  sanyan: 7,
  alaari: 12,
  imole: 20,
};

const ARCH_LABELS: Record<SkinArchetype, string> = {
  ode: 'Ọdẹ',
  alagbede: 'Alágbẹ̀dẹ',
  eso: 'Eṣo',
  omooya: 'Ọmọ Ọya',
};

const VARIANT_LABELS: Record<(typeof SKIN_VARIANTS)[number], { name: string; yoruba: string }> = {
  default: { name: 'Standard Issue', yoruba: 'Ìpìlẹ̀' },
  etu: { name: 'Etù Indigo Weave', yoruba: 'Aṣọ Etù' },
  sanyan: { name: 'Sányán Silk', yoruba: 'Aṣọ Sányán' },
  alaari: { name: 'Àlàárì Royal Crimson', yoruba: 'Aṣọ Àlàárì' },
  imole: { name: 'Ìmọ́lẹ̀ Gilded Aura', yoruba: 'Aṣọ Ìmọ́lẹ̀' },
};

export const SKIN_CATALOG: SkinVariantDef[] = (Object.keys(ARCH_LABELS) as SkinArchetype[]).flatMap((arch) =>
  SKIN_VARIANTS.map((variant) => ({
    id: `${arch}.${variant}`,
    arch,
    variant,
    name: `${ARCH_LABELS[arch]} · ${VARIANT_LABELS[variant].name}`,
    yoruba: VARIANT_LABELS[variant].yoruba,
    minLevel: SKIN_MIN_LEVEL[variant],
  }))
);

export function defaultSkinId(arch: SkinArchetype): string {
  return `${arch}.default`;
}

export function skinsForArchetype(arch: SkinArchetype): SkinVariantDef[] {
  return SKIN_CATALOG.filter((s) => s.arch === arch);
}

export function isValidSkinId(id: string | undefined | null, arch?: SkinArchetype): boolean {
  if (!id || typeof id !== 'string') return false;
  if (COSMETIC_MAP[id]?.slot === 'skin') return true;
  const parts = id.split('.');
  if (parts.length !== 2) return false;
  const [skinArch, variant] = parts;
  if (arch && skinArch !== arch) return false;
  return (SKIN_VARIANTS as readonly string[]).includes(variant) && skinArch in ARCH_LABELS;
}

export function isSkinUnlocked(id: string, level: number, unlockedIds?: string[]): boolean {
  if (unlockedIds?.includes(id)) return true;
  if (COSMETIC_MAP[id]?.slot === 'skin') {
    const u = COSMETIC_MAP[id].unlock;
    if (u.free) return true;
    return Boolean(
      u.level !== undefined &&
        u.coins === undefined &&
        !u.questId &&
        u.passTier === undefined &&
        level >= u.level
    );
  }
  const entry = SKIN_CATALOG.find((s) => s.id === id);
  return Boolean(entry && level >= entry.minLevel);
}

export function randomBotSkin(heroId: HeroId | string): string {
  const arch = skinArchetypeForHero(heroId);
  const pool = SKIN_VARIANTS;
  const pick = pool[Math.floor(Math.random() * pool.length)];
  return `${arch}.${pick}`;
}

/** XP awarded per streak banner (and shown on KillstreakAnnouncer). */
const STREAK_XP: Record<string, number> = {
  first_blood: 25,
  double_kill: 15,
  triple_kill: 30,
  quad_kill: 50,
  mega_kill: 80,
  killing_spree: 20,
  rampage: 35,
  dominating: 50,
  unstoppable: 75,
  godlike: 110,
  shutdown: 30,
  headshot: 10,
  clutch: 25,
};

export function streakXp(type: StreakType | string): number {
  return STREAK_XP[type] ?? 0;
}

/** Trail palette specs used by CombatFx.emitTrail. */
export const TRAIL_BY_ID: Record<
  string,
  { kind: 'none' | 'ember' | 'cowrie' | 'bolt' | 'sun'; color: string; color2: string; accent?: string }
> = {
  none: { kind: 'none', color: '#94a3b8', color2: '#64748b' },
  no_trail: { kind: 'none', color: '#94a3b8', color2: '#64748b' },
  cowrie_sparks: { kind: 'cowrie', color: '#f8fafc', color2: '#fbbf24', accent: '#fbbf24' },
  ember_ogun: { kind: 'ember', color: '#f97316', color2: '#ef4444', accent: '#ef4444' },
  harmattan_dust: { kind: 'cowrie', color: '#d6b88a', color2: '#fff7ed', accent: '#fff7ed' },
  ancestral_smoke: { kind: 'cowrie', color: '#94a3b8', color2: '#e2e8f0', accent: '#e2e8f0' },
  osun_river: { kind: 'sun', color: '#fbbf24', color2: '#fef3c7', accent: '#fef3c7' },
  edun_ara: { kind: 'bolt', color: '#38bdf8', color2: '#f43f5e', accent: '#f43f5e' },
  odu_runes: { kind: 'sun', color: '#d9b26a', color2: '#fff7ed', accent: '#fff7ed' },
  oyeku_voidfire: { kind: 'ember', color: '#a855f7', color2: '#38bdf8', accent: '#38bdf8' },
  ina: { kind: 'ember', color: '#f97316', color2: '#fde047', accent: '#fde047' },
  eyo: { kind: 'cowrie', color: '#f8fafc', color2: '#e2e8f0', accent: '#e2e8f0' },
  ara: { kind: 'bolt', color: '#38bdf8', color2: '#a855f7', accent: '#a855f7' },
  sun: { kind: 'sun', color: '#facc15', color2: '#fb923c', accent: '#fb923c' },
};

export const TRAIL_CATALOG: TrailDef[] = [
  { id: 'none', name: 'No Trail', yoruba: 'Ìṣẹ́lẹ̀', color: '#94a3b8', minLevel: 1 },
  { id: 'ina', name: 'Iná Forge', yoruba: 'Iná Ògún', color: '#f97316', accent: '#fde047', minLevel: 2 },
  { id: 'eyo', name: 'Ẹyọ Mist', yoruba: 'Ẹyọ Àgbà', color: '#f8fafc', accent: '#e2e8f0', minLevel: 5 },
  { id: 'ara', name: 'Àrá Lightning', yoruba: 'Ẹ̀dùn Àrá', color: '#38bdf8', accent: '#a855f7', minLevel: 9 },
  { id: 'sun', name: 'Oòrùn Solar', yoruba: 'Ìtànṣán Oòrùn', color: '#facc15', accent: '#fb923c', minLevel: 15 },
];

export function isValidTrailId(id: string | undefined | null): boolean {
  if (!id || typeof id !== 'string') return false;
  return id in TRAIL_BY_ID || COSMETIC_MAP[id]?.slot === 'trail';
}

export function isTrailUnlocked(id: string, level: number, unlockedIds?: string[]): boolean {
  if (id === 'none' || id === 'no_trail') return true;
  if (unlockedIds?.includes(id)) return true;
  const def = TRAIL_CATALOG.find((t) => t.id === id);
  return Boolean(def && level >= def.minLevel);
}

export const XP_AWARDS = {
  kill: 12,
  headshot: 10,
  clutch: 25,
  assist: 6,
  win: 60,
  loss: 20,
  minute: 4,
} as const;

export function computeMatchXp(input: MatchXpInput): MatchXpResult {
  const lines: XpLine[] = [];
  const kills = Math.max(0, Math.round(input.kills || 0));
  const assists = Math.max(0, Math.round(input.assists || 0));
  const headshots = Math.max(0, Math.round(input.headshots || 0));
  const clutchKills = Math.max(0, Math.round(input.clutchKills || 0));
  const minutes = Math.max(0, Math.floor((input.durationSeconds || 0) / 60));
  const streakBonus = Math.max(0, Math.round(input.streakXpTotal || 0));

  const outcomeXp = input.isVictory ? XP_AWARDS.win : XP_AWARDS.loss;
  lines.push({
    id: input.isVictory ? 'victory' : 'match',
    label: input.isVictory ? 'Victory Bonus' : 'Arena Completion',
    yoruba: input.isVictory ? 'Ìṣẹ́gun' : 'Ìbáṣepọ̀',
    amount: outcomeXp,
  });

  if (kills > 0) {
    lines.push({
      id: 'kills',
      label: `${kills} Elimination${kills === 1 ? '' : 's'}`,
      yoruba: 'Ìparun',
      amount: kills * XP_AWARDS.kill,
    });
  }

  if (headshots > 0) {
    lines.push({
      id: 'headshots',
      label: `${headshots} Headshot${headshots === 1 ? '' : 's'}`,
      yoruba: 'Orí ló gún',
      amount: headshots * XP_AWARDS.headshot,
    });
  }

  if (clutchKills > 0) {
    lines.push({
      id: 'clutch',
      label: `${clutchKills} Clutch Kill${clutchKills === 1 ? '' : 's'}`,
      yoruba: 'Ìgbàlà',
      amount: clutchKills * XP_AWARDS.clutch,
    });
  }

  if (assists > 0) {
    lines.push({
      id: 'assists',
      label: `${assists} Assist${assists === 1 ? '' : 's'}`,
      yoruba: 'Ìrànlọ́wọ́',
      amount: assists * XP_AWARDS.assist,
    });
  }

  if (streakBonus > 0) {
    lines.push({
      id: 'streaks',
      label: 'Streak & Callout Bonus',
      yoruba: 'Ìgboyà',
      amount: streakBonus,
    });
  }

  if (minutes > 0) {
    lines.push({
      id: 'time',
      label: `${minutes}m Survival Time`,
      amount: minutes * XP_AWARDS.minute,
    });
  }

  if (input.gameMode === 'br' && input.placement && input.placement <= 3 && !input.isVictory) {
    lines.push({
      id: 'top3',
      label: `Top ${input.placement} Placement`,
      yoruba: 'Ipò Kínní',
      amount: input.placement === 2 ? 25 : 15,
    });
  }

  const total = lines.reduce((sum, l) => sum + l.amount, 0);
  return { total, lines };
}

export function applyXp(xpBefore: number, xpGained: number): ApplyXpResult {
  const safeBefore = Math.max(0, Math.round(xpBefore));
  const safeGain = Math.max(0, Math.round(xpGained));
  const xpAfter = safeBefore + safeGain;

  const levelBefore = levelFromXp(safeBefore);
  const levelAfter = levelFromXp(xpAfter);
  const rankBefore = rankForLevel(levelBefore);
  const rankAfter = rankForLevel(levelAfter);

  const newUnlocks = SKIN_CATALOG.filter(
    (skin) => skin.minLevel > levelBefore && skin.minLevel <= levelAfter
  );

  return {
    xpBefore: safeBefore,
    xpAfter,
    levelBefore,
    levelAfter,
    rankBefore,
    rankAfter,
    leveledUp: levelAfter > levelBefore,
    rankedUp: rankAfter.index > rankBefore.index,
    progressBefore: levelProgress(safeBefore),
    progressAfter: levelProgress(xpAfter),
    newUnlocks,
  };
}

export function isPromoUnlockedRank(tier: RankTierId, minTier: RankTierId): boolean {
  return rankIndex(tier) >= rankIndex(minTier);
}
