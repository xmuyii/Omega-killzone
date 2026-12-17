import {
  CustomWeaponDef,
  CustomEffectDef,
  WeaponId,
  EffectId,
  HeroId,
  RankTierId,
  CosmeticSlot,
  CosmeticRarity,
  QuestMetric,
  QuestKind,
  EquippedCosmetics,
  CareerStats,
  ProgressionState,
  XpBreakdownLine,
  CoinBreakdownLine,
  MatchProgressInput,
  MatchProgressionSummary,
  CombatSkillId,
  CombatSkillDef,
} from '../types/game';

/**
 * NOTE: this module is imported by BOTH the client and the Express server
 * (server/db.ts + server/api.ts use the pure progression maths below), so it
 * must never touch `localStorage` / `window` at import time. Browser access
 * goes through the safe `store()` helper at the bottom.
 */

// ─────────────────────────────────────────────────────────────────────────────
// WEAPONS  (ids are stable; display names carry the Yoruba identity)
// ─────────────────────────────────────────────────────────────────────────────

export type WeaponTraitId =
  | 'marked_prey'
  | 'suppress'
  | 'chain_arc'
  | 'life_siphon'
  | 'thermite_burn'
  | 'armor_melt'
  | 'pierce'
  | 'anti_armor';

/** Data only — the combat engine must implement these hooks (see handover notes). */
export const WEAPON_TRAIT_INFO: Record<WeaponTraitId, { name: string; text: string }> = {
  marked_prey: { name: 'Marked Prey', text: 'Hits mark a target: +12% damage from you for 3s.' },
  suppress: { name: 'Suppression', text: 'Sustained hits slow the target by 15%.' },
  chain_arc: { name: 'Chain Arc', text: '30% of damage arcs to a nearby enemy within 140px.' },
  life_siphon: { name: 'Siphon', text: '8% of damage dealt restores your HP.' },
  thermite_burn: { name: 'Thermite Burn', text: 'Pellets ignite targets for light damage over time.' },
  armor_melt: { name: 'Armor Melt', text: 'Hits deal +25% damage to armor.' },
  pierce: { name: 'Piercing Dart', text: 'Rounds pass through the first target hit.' },
  anti_armor: { name: 'Anti-Hound Rounds', text: 'Bonus piercing damage vs Oyeku Metal Hounds & Turrets.' },
};

export const CUSTOM_WEAPONS: Record<WeaponId, CustomWeaponDef> = {
  standard: {
    id: 'standard',
    name: 'Standard Service Rifle',
    category: 'Stock Issue',
    cost: 0,
    damage: 65,
    fireRate: 6.0,
    fireRange: 420,
    bulletSpeed: 950,
    bulletSpread: 0.04,
    pellets: 1,
    maxAmmo: 30,
    reloadTime: 1.6,
    color: '#38bdf8',
    description: "The foot warrior's reliable service rifle. Every legend starts with one.",
    specializedHeroName: 'All Warriors (Baseline)',
    upgradeTier: 'Tier 1 • Stock Issue',
    statBonusText: 'Standard baseline warrior firepower (0.65× vs Armored Hounds)',
    antiArmorMult: 0.65,
    juice: { shake: 1.2, hitStopMs: 0, tone: 'tick' },
  },
  ar15_elite: {
    id: 'ar15_elite',
    name: 'Ògúndá-15 Elite',
    category: 'Assault Rifle',
    cost: 250,
    damage: 78,
    fireRate: 7.5,
    fireRange: 470,
    bulletSpeed: 1080,
    bulletSpread: 0.028,
    pellets: 1,
    maxAmmo: 36,
    reloadTime: 1.35,
    color: '#06b6d4',
    description: 'Named for Ògúndá, the Odù of iron and cleared paths. Ported brake, extended mag, no wasted motion.',
    specializedHeroName: 'Sunday Dagboru / Assault',
    upgradeTier: 'Tier 2 • SpecOps Enhanced',
    statBonusText: '+20% Damage • +25% Fire Rate • +6 Mag Capacity vs Stock',
    antiArmorMult: 1.15,
    juice: { shake: 1.6, hitStopMs: 0, tone: 'tick' },
  },
  dual_smg: {
    id: 'dual_smg',
    name: 'Ìbejì Vipers',
    category: 'Akimbo SMG',
    cost: 320,
    damage: 44,
    fireRate: 12.0,
    fireRange: 340,
    bulletSpeed: 900,
    bulletSpread: 0.08,
    pellets: 1,
    maxAmmo: 50,
    reloadTime: 1.25,
    color: '#10b981',
    description: 'Twin machine pistols — Ìbejì, the sacred twins. Where one barks, the other answers.',
    specializedHeroName: 'Èṣù Elégbára / Stalker',
    upgradeTier: 'Tier 2 • Akimbo SpecOps',
    statBonusText: '+100% Fire Rate (12/s) • 50 Round Drum Mag vs Stock SMG',
    antiArmorMult: 1.0,
    juice: { shake: 1.0, hitStopMs: 0, tone: 'tick' },
  },
  dragonfire_shotgun: {
    id: 'dragonfire_shotgun',
    name: 'Ààrá-12 Thunder Breacher',
    category: 'Heavy Shotgun',
    cost: 450,
    damage: 38, // x 8 pellets = 304 max damage
    fireRate: 2.6,
    fireRange: 260,
    bulletSpeed: 780,
    bulletSpread: 0.18,
    pellets: 8,
    maxAmmo: 8,
    reloadTime: 1.4,
    color: '#f97316',
    description: 'Ààrá is thunder. Thermite flechettes that announce themselves before they arrive.',
    specializedHeroName: 'Jakiti Jagun / Shotgun',
    upgradeTier: 'Tier 2 • Heavy Breacher Spec',
    statBonusText: '304 Burst Dmg (8 Pellets) • 1.75× Blast vs Metal Hounds',
    traits: ['thermite_burn', 'anti_armor'],
    antiArmorMult: 1.75,
    juice: { shake: 4.5, hitStopMs: 45, tone: 'thump' },
  },
  plasma_carbine: {
    id: 'plasma_carbine',
    name: 'Òòrùn Plasma Carbine',
    category: 'Energy Rifle',
    cost: 500,
    damage: 96,
    fireRate: 5.8,
    fireRange: 490,
    bulletSpeed: 1200,
    bulletSpread: 0.022,
    pellets: 1,
    maxAmmo: 30,
    reloadTime: 1.6,
    color: '#3b82f6',
    description: 'Òòrùn — the noon sun, bottled. Melts kinetic armor and robotic hounds on contact.',
    specializedHeroName: 'Egúngún / Mirage',
    upgradeTier: 'Tier 2 • Advanced Energy Spec',
    statBonusText: '+48% Single-Shot Damage • 1.85× vs Metal Hounds & Turrets',
    traits: ['armor_melt', 'anti_armor'],
    antiArmorMult: 1.85,
    juice: { shake: 2.2, hitStopMs: 20, tone: 'zap' },
  },
  void_railgun: {
    id: 'void_railgun',
    name: 'Òyèkú Piercer Railgun',
    category: 'Hyper-Railgun',
    cost: 650,
    damage: 185,
    fireRate: 2.0,
    fireRange: 700,
    bulletSpeed: 1650,
    bulletSpread: 0.005,
    pellets: 1,
    maxAmmo: 8,
    reloadTime: 1.9,
    color: '#a855f7',
    description: 'Drawn from Òyèkú Méjì, the Odù of night. One dart across the whole sector; silence after.',
    specializedHeroName: 'Oyeku Okanran / Sniper',
    upgradeTier: 'Tier 3 • Sector Long-Range Hyper-Weapon',
    statBonusText: '185 Penetrator Dmg • 2.25× One-Tap Anti-Hound Plating',
    traits: ['pierce', 'anti_armor'],
    antiArmorMult: 2.25,
    juice: { shake: 6, hitStopMs: 60, tone: 'crack' },
  },
  arc_blaster: {
    id: 'arc_blaster',
    name: 'Edùn Ará Arc Blaster',
    category: 'Tesla Prototype',
    cost: 580,
    damage: 115,
    fireRate: 4.0,
    fireRange: 410,
    bulletSpeed: 1020,
    bulletSpread: 0.04,
    pellets: 2,
    maxAmmo: 20,
    reloadTime: 1.7,
    color: '#eab308',
    description: 'Edùn ará — the thunderstones of Ṣàngó, said to fall where lightning has struck. Twin synchronized arcs.',
    specializedHeroName: 'Ọya Ìyáńsán / Valkyrie',
    upgradeTier: 'Tier 2 • Prototype Shock Weapon',
    statBonusText: 'Twin Bolts (2× 115 Dmg) • 1.90× EMP Surge vs Metal Hounds',
    traits: ['anti_armor'],
    antiArmorMult: 1.9,
    juice: { shake: 3, hitStopMs: 25, tone: 'zap' },
  },
  oshosi_arrowgun: {
    id: 'oshosi_arrowgun',
    name: 'Ọ̀ṣọ́ọ̀sì Hunter Rifle',
    category: 'Hunter DMR',
    cost: 520,
    damage: 130,
    fireRate: 2.8,
    fireRange: 600,
    bulletSpeed: 1400,
    bulletSpread: 0.01,
    pellets: 1,
    maxAmmo: 12,
    reloadTime: 1.7,
    color: '#22c55e',
    description: "Ọ̀ṣọ́ọ̀sì, patron of hunters, never looses an arrow twice at the same target. Mark the prey, finish the hunt.",
    specializedHeroName: 'Akanji Ekun / Marksman',
    upgradeTier: 'Tier 2 • Hunter’s Mark',
    statBonusText: 'Marked Prey (+12% Dmg) • 1.65× Precision vs Hounds',
    traits: ['marked_prey', 'anti_armor'],
    antiArmorMult: 1.65,
    juice: { shake: 3.2, hitStopMs: 30, tone: 'crack' },
  },
  ogun_lmg: {
    id: 'ogun_lmg',
    name: 'Ògún Ironhammer LMG',
    category: 'Light Machine Gun',
    cost: 700,
    damage: 52,
    fireRate: 9.0,
    fireRange: 400,
    bulletSpeed: 980,
    bulletSpread: 0.07,
    pellets: 1,
    maxAmmo: 100,
    reloadTime: 3.2,
    color: '#a8a29e',
    description: 'Struck on the anvil of Ògún, lord of iron. 100 rounds of suppressing hammer-fall.',
    specializedHeroName: 'Akanji Ekun / Heavy',
    upgradeTier: 'Tier 3 • Forge-Lord Heavy',
    statBonusText: '100 Round Belt • 2.0× Shreds Metal Hounds & Turrets',
    traits: ['suppress', 'anti_armor'],
    antiArmorMult: 2.0,
    juice: { shake: 2.4, hitStopMs: 10, tone: 'thump' },
  },
  sango_stormcaster: {
    id: 'sango_stormcaster',
    name: 'Ṣàngó Stormcaster',
    category: 'Arc Launcher',
    cost: 760,
    damage: 88,
    fireRate: 3.2,
    fireRange: 430,
    bulletSpeed: 1100,
    bulletSpread: 0.03,
    pellets: 1,
    maxAmmo: 18,
    reloadTime: 1.8,
    color: '#fde047',
    description: 'Ṣàngó, king of Òyó, rides the storm. Each bolt jumps to the nearest enemy still standing.',
    specializedHeroName: 'Jakiti Jagun / Breacher',
    upgradeTier: 'Tier 3 • Royal Storm Weapon',
    statBonusText: 'Chain Arc (30% Jump) • 1.85× Overloads Robotic Hounds',
    traits: ['chain_arc', 'anti_armor'],
    antiArmorMult: 1.85,
    juice: { shake: 3.4, hitStopMs: 35, tone: 'zap' },
  },
  osun_brassgun: {
    id: 'osun_brassgun',
    name: 'Ọ̀ṣun Brass Carbine',
    category: 'Siphon Carbine',
    cost: 600,
    damage: 58,
    fireRate: 6.5,
    fireRange: 440,
    bulletSpeed: 1000,
    bulletSpread: 0.035,
    pellets: 1,
    maxAmmo: 28,
    reloadTime: 1.5,
    color: '#d4a017',
    description: 'Ọ̀ṣun’s river gives life where it flows. What you take from the enemy, the brass returns to you.',
    specializedHeroName: 'Ọ̀ṣun / Support',
    upgradeTier: 'Tier 2 • River-Blessed',
    statBonusText: 'Siphon (8% Lifesteal) • 1.25× vs Metal Hounds',
    traits: ['life_siphon'],
    antiArmorMult: 1.25,
    juice: { shake: 1.4, hitStopMs: 0, tone: 'ring' },
  },
};

export const SPECIAL_EFFECTS: Record<EffectId, CustomEffectDef> = {
  neon_cyan: {
    id: 'neon_cyan',
    name: 'Òkun Blue Tracer',
    cost: 0,
    color: '#38bdf8',
    glowColor: 'rgba(56, 189, 248, 0.6)',
    description: 'Default high-visibility ballistic rounds, the colour of deep water.',
  },
  crimson_blood: {
    id: 'crimson_blood',
    name: 'Ẹ̀jẹ̀ Crimson Tracer',
    cost: 220,
    color: '#ef4444',
    glowColor: 'rgba(239, 68, 68, 0.75)',
    description: 'Blood-red tracer fire with smoke trails and deep red impact sparks.',
  },
  void_purple: {
    id: 'void_purple',
    name: 'Òkùnkùn Violet Tracer',
    cost: 300,
    color: '#c084fc',
    glowColor: 'rgba(192, 132, 252, 0.75)',
    description: 'Pulsing violet darkness with distorting particle trails.',
  },
  golden_royale: {
    id: 'golden_royale',
    name: 'Wúrà Aláàfin Gold',
    cost: 480,
    color: '#fbbf24',
    glowColor: 'rgba(251, 191, 36, 0.8)',
    description: 'Royal gold munitions, fit for the palace court of Òyó.',
  },
};

export const TURRET_CONFIG = {
  cost: 120, // Cost to buy 1 turret charge in shop
  bundleCost: 300, // 3 turrets bundle
  maxInventory: 5,
  hp: 380,
  range: 440,
  fireRate: 7.5,
  damage: 20,
  bulletSpeed: 850,
};

// ─────────────────────────────────────────────────────────────────────────────
// WARRIOR LORE  (HeroId keys unchanged; display layer uses 4 lead warriors)
// ─────────────────────────────────────────────────────────────────────────────

export const HERO_LORE: Record<HeroId, { callsign: string; epithet: string; lore: string }> = {
  assault: { callsign: 'Sunday Dagboru', epithet: 'Royal Coral Commander', lore: 'Beaded commander wielding the AK-47 and twin throwing swords on the path Ògún cleared.' },
  sniper: { callsign: 'Oyeku Okanran', epithet: 'Silent Hound Hunter', lore: 'Silent steps, wide sightline, shadow warp, and twin metallic red-eyed hounds.' },
  shotgun: { callsign: 'Jakiti Jagun', epithet: 'Obatala & Dark Spirit', lore: 'White-robed warden whose demonic armor awakens in close combat, calling forth Dark Spirit Ghosts.' },
  marksman: { callsign: 'Akanji Ekun', epithet: 'Leopard Pelt Marksman', lore: 'Clad in flowing leopard skin, he tracks the arena with deadly precision and agile bursts.' },
  titan: { callsign: 'Akanji Ekun', epithet: 'Leopard Pelt Marksman', lore: 'Rooted, fearless, and unwavering behind his kinetic barrier.' },
  stalker: { callsign: 'Sunday Dagboru', epithet: 'Royal Coral Commander', lore: 'Every flank is his path. Twin swords answer every ambush.' },
  valkyrie: { callsign: 'Oyeku Okanran', epithet: 'Silent Hound Hunter', lore: 'Strikes unseen and unleashes iron hounds across the sector.' },
  bastion: { callsign: 'Akanji Ekun', epithet: 'Leopard Pelt Marksman', lore: 'Holds strategic capture zones the way elders hold council.' },
  mirage: { callsign: 'Oyeku Okanran', epithet: 'Silent Hound Hunter', lore: 'Steps through shadow warp before a shot rings out.' },
  sparkle: { callsign: 'Jakiti Jagun', epithet: 'Obatala & Dark Spirit', lore: 'Moves in white cloth until battle turns dark and spirits walk the field.' },
  firefly: { callsign: 'Sunday Dagboru', epithet: 'Royal Coral Commander', lore: 'Leads the frontline charge with AK-47 bursts and royal steel.' },
  raven: { callsign: 'Oyeku Okanran', epithet: 'Silent Hound Hunter', lore: 'A silent watcher from the shadows.' },
};

// ─────────────────────────────────────────────────────────────────────────────
// MAPS (unchanged ids)
// ─────────────────────────────────────────────────────────────────────────────

export interface MapVoteOption {
  id: 'cyber-complex' | 'bunker-9' | 'neon-slums' | 'desert-outpost';
  name: string;
  theme: string;
  description: string;
  badgeColor: string;
}

export const MAP_OPTIONS: MapVoteOption[] = [
  {
    id: 'cyber-complex',
    name: 'Oyeku Meji',
    theme: 'The Odu of night, doubled',
    description:
      "Ifá's divination tray laid out as a battlefield. Two columns of paired bars frame a shrine sanctum, with mud-walled compounds in the corners.",
    badgeColor: '#d9b26a',
  },
  {
    id: 'bunker-9',
    name: 'Ibojì Ọba',
    theme: "The King's Tomb",
    description:
      'A cross of pillared halls around a burial chamber, with four sealed vaults. Tight lanes, hard corners, drifting incense smoke.',
    badgeColor: '#7aa2ff',
  },
  {
    id: 'neon-slums',
    name: 'Ọjà Òkùnkùn',
    theme: 'The Dark Market',
    description:
      'A night market of striped stalls and lantern light around a white-wrapped iroko tree. Adire cloth lines hide anyone who wants to disappear.',
    badgeColor: '#f59e0b',
  },
  {
    id: 'desert-outpost',
    name: 'Òyó-Ilé',
    theme: 'Old Oyo, the ruined capital',
    description:
      'Broken city walls and a colonnaded palace court on red laterite. Long sightlines, little cover, and savanna grass between the ruins.',
    badgeColor: '#e8b36a',
  },
];

// ─────────────────────────────────────────────────────────────────────────────
// ODÙ MÉJÌ  (pattern: 4 rows top→bottom; '1' = single mark, '2' = double mark;
//            both columns identical in a Méjì)
//  Themes are broad, traditional associations — have a babaláwo review them.
// ─────────────────────────────────────────────────────────────────────────────

export const ODU_MEJI = [
  { key: 'ogbe', name: 'Ogbè Méjì', pattern: '1111', theme: 'Light & beginnings' },
  { key: 'oyeku', name: 'Òyèkú Méjì', pattern: '2222', theme: 'Night, rest & the ancestors' },
  { key: 'iwori', name: 'Ìwòrì Méjì', pattern: '1221', theme: 'Insight & clear sight' },
  { key: 'odi', name: 'Òdí Méjì', pattern: '2112', theme: 'Boundaries & the womb' },
  { key: 'irosun', name: 'Ìrosùn Méjì', pattern: '1122', theme: 'Blood & ancestral fire' },
  { key: 'owonrin', name: 'Òwónrín Méjì', pattern: '2211', theme: 'Sudden change & chaos' },
  { key: 'obara', name: 'Òbàrà Méjì', pattern: '1222', theme: 'Growth & authority' },
  { key: 'okanran', name: 'Òkànràn Méjì', pattern: '2221', theme: 'The fierce heart' },
  { key: 'ogunda', name: 'Ògúndá Méjì', pattern: '1112', theme: 'Iron & cleared paths' },
  { key: 'osa', name: 'Ọ̀sá Méjì', pattern: '2111', theme: 'Wind & flight' },
  { key: 'ika', name: 'Ìká Méjì', pattern: '2122', theme: 'Cunning & restraint' },
  { key: 'oturupon', name: 'Òtúrúpọ̀n Méjì', pattern: '2212', theme: 'Burdens & healing' },
  { key: 'otura', name: 'Òtúrá Méjì', pattern: '1211', theme: 'Peace & patience' },
  { key: 'irete', name: 'Ìrẹtẹ̀ Méjì', pattern: '1121', theme: 'Pressure & perseverance' },
  { key: 'ose', name: 'Ọ̀ṣẹ́ Méjì', pattern: '1212', theme: 'Sweetness & victory' },
  { key: 'ofun', name: 'Òfún Méjì', pattern: '2121', theme: 'Purity & blessing' },
] as const;

// ─────────────────────────────────────────────────────────────────────────────
// RANK TIERS  (a ladder of Yoruba martial titles; each wears an Odù)
// ─────────────────────────────────────────────────────────────────────────────

export const MAX_LEVEL = 60;

export interface RankTierDef {
  id: RankTierId;
  name: string;
  english: string;
  minLevel: number;
  color: string;
  glow: string;
  oduKey: string;
  oduName: string;
  oduPattern: string;
  blurb: string;
}

const rank = (
  id: RankTierId,
  name: string,
  english: string,
  minLevel: number,
  color: string,
  oduKey: string,
  blurb: string
): RankTierDef => {
  const odu = ODU_MEJI.find((o) => o.key === oduKey)!;
  return { id, name, english, minLevel, color, glow: `${color}99`, oduKey, oduName: odu.name, oduPattern: odu.pattern, blurb };
};

export const RANK_TIERS: RankTierDef[] = [
  rank('omo_ogun', 'Ọmọ Ogun', 'Soldier', 1, '#94a3b8', 'ogbe', 'Every war begins with one who answers the call.'),
  rank('ode', 'Ọdẹ', 'Hunter', 5, '#4ade80', 'iwori', 'You track before you strike.'),
  rank('jagunjagun', 'Jagunjagun', 'Warrior', 12, '#38bdf8', 'ogunda', 'Iron has chosen you.'),
  rank('ogagun', 'Ọ̀gágun', 'Commander', 20, '#a78bfa', 'osa', 'Others now move when you move.'),
  rank('seriki', 'Sẹ́ríkí', 'Field Captain', 30, '#f59e0b', 'obara', 'The young lions follow your lead.'),
  rank('balogun', 'Balógun', 'War Chief', 40, '#f97316', 'otura', 'You command the war, and the peace after it.'),
  rank('aare', 'Aarẹ Ọ̀nàkakanfò', 'Generalissimo', 50, '#ef4444', 'irete', 'Supreme field command of the old Òyó armies.'),
  rank('oluwo', 'Olúwo', 'Ifá Sage', 60, '#fbbf24', 'oyeku', 'You have seen the night and walked through it.'),
];

export const getRankTier = (id: RankTierId): RankTierDef => RANK_TIERS.find((r) => r.id === id) || RANK_TIERS[0];
export const rankIndex = (id: RankTierId): number => Math.max(0, RANK_TIERS.findIndex((r) => r.id === id));
export function rankForLevel(level: number): RankTierDef {
  let current = RANK_TIERS[0];
  for (const t of RANK_TIERS) if (level >= t.minLevel) current = t;
  return current;
}
export const nextRankTier = (id: RankTierId): RankTierDef | null => RANK_TIERS[rankIndex(id) + 1] || null;

// ─────────────────────────────────────────────────────────────────────────────
// XP CURVE
// ─────────────────────────────────────────────────────────────────────────────

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
const num = (v: unknown, fb = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : fb);

export function xpToNextLevel(level: number): number {
  const k = Math.max(1, level);
  return 100 + 30 * k + Math.floor(k * k * 0.6);
}

const LEVEL_XP_TABLE: number[] = (() => {
  const t = [0];
  for (let l = 1; l < MAX_LEVEL; l++) t.push(t[l - 1] + xpToNextLevel(l));
  return t;
})();

export function xpForLevel(level: number): number {
  return LEVEL_XP_TABLE[clamp(Math.floor(level), 1, MAX_LEVEL) - 1];
}

export function levelFromXp(xp: number): number {
  for (let l = MAX_LEVEL; l >= 1; l--) if (xp >= LEVEL_XP_TABLE[l - 1]) return l;
  return 1;
}

export function levelProgress(xp: number): { level: number; into: number; needed: number; frac: number } {
  const level = levelFromXp(xp);
  if (level >= MAX_LEVEL) return { level, into: 0, needed: 0, frac: 1 };
  const base = LEVEL_XP_TABLE[level - 1];
  const needed = xpToNextLevel(level);
  const into = Math.max(0, xp - base);
  return { level, into, needed, frac: Math.min(1, into / needed) };
}

// ─────────────────────────────────────────────────────────────────────────────
// COSMETICS  (skins = aṣọ, trails, weapon camos, Odù emblems)
// ─────────────────────────────────────────────────────────────────────────────

export interface CosmeticUnlock {
  free?: boolean;
  level?: number; // required level (auto-unlocks if no coins/quest/pass given)
  coins?: number; // purchasable (after level gate)
  questId?: string; // granted by claiming this mission
  passTier?: number; // granted by claiming this pass tier
}

export interface CosmeticDef {
  id: string;
  slot: CosmeticSlot;
  name: string;
  yoruba?: string;
  rarity: CosmeticRarity;
  color: string;
  accent: string;
  description: string;
  unlock: CosmeticUnlock;
  oduPattern?: string;
}

export const RARITY_COLORS: Record<CosmeticRarity, string> = {
  common: '#94a3b8',
  rare: '#38bdf8',
  epic: '#c084fc',
  legendary: '#fbbf24',
};

const cos = (
  slot: CosmeticSlot,
  id: string,
  name: string,
  yoruba: string | undefined,
  rarity: CosmeticRarity,
  color: string,
  accent: string,
  unlock: CosmeticUnlock,
  description: string,
  oduPattern?: string
): CosmeticDef => ({ id, slot, name, yoruba, rarity, color, accent, unlock, description, oduPattern });

const SKINS: CosmeticDef[] = [
  cos('skin', 'standard_issue', 'War Garb', 'Ẹ̀wù Ogun', 'common', '#475569', '#94a3b8', { free: true }, 'Plain field fatigues. The cloth comes later.'),
  cos('skin', 'adire_indigo', 'Adire Indigo', 'Aṣọ Adire', 'rare', '#1e3a8a', '#93c5fd', { level: 3, coins: 300 }, 'Indigo resist-dyed cloth, the patterns of Abẹ́òkúta and Ibadan markets.'),
  cos('skin', 'aso_oke', 'Aṣọ Òkè Regalia', 'Aṣọ Òkè', 'rare', '#b91c1c', '#fbbf24', { level: 8, coins: 600 }, 'Hand-woven strip cloth worn to honour the day. Wear it to war.'),
  cos('skin', 'egungun_shroud', 'Egúngún Shroud', 'Egúngún', 'epic', '#7c2d12', '#fde68a', { level: 15, coins: 900 }, 'Layered ancestral masquerade cloth. The living should step aside.'),
  cos('skin', 'gelede_mask', 'Gẹ̀lẹ̀dé Maskbearer', 'Gẹ̀lẹ̀dé', 'epic', '#0f766e', '#facc15', { passTier: 15 }, 'The carved mask that honours the mothers. Season of Iron pass reward.'),
  cos('skin', 'ogun_ironbound', 'Ògún Ironbound', 'Ògún', 'epic', '#475569', '#f97316', { level: 25, coins: 1200 }, 'Forged plate dressed in palm-oil red and iron grey.'),
  cos('skin', 'oya_stormveil', 'Ọya Stormveil', 'Ọya', 'legendary', '#7e22ce', '#f472b6', { level: 35, coins: 2000 }, 'Wine-purple wind-veil of the mother of nine winds.'),
  cos('skin', 'sango_thunder', 'Ṣàngó Thunderbearer', 'Ṣàngó', 'legendary', '#dc2626', '#ffffff', { level: 35, coins: 2000 }, "Red and white. The double-headed axe of Òyó's king."),
  cos('skin', 'eshu_crossroads', 'Èṣù Crossroads', 'Èṣù', 'legendary', '#111827', '#ef4444', { questId: 'c_wins_100' }, 'Half red, half black. Earn it by winning 100 matches.'),
  cos('skin', 'osun_brass', 'Ọ̀ṣun Brasswork', 'Ọ̀ṣun', 'legendary', '#ca8a04', '#fef08a', { passTier: 30 }, 'Polished brass and river-gold. Season of Iron final reward.'),
  cos('skin', 'oyeku_shade', 'Òyèkú Shade', 'Òyèkú', 'legendary', '#020617', '#a78bfa', { level: 60 }, 'For those who reached Olúwo. Night, doubled.'),
];

const TRAILS: CosmeticDef[] = [
  cos('trail', 'no_trail', 'Plain Tracer', undefined, 'common', '#94a3b8', '#e2e8f0', { free: true }, 'No frills. Honest bullets.'),
  cos('trail', 'cowrie_sparks', 'Cowrie Sparks', 'Ẹyọ Owó', 'common', '#fef3c7', '#f59e0b', { level: 2, coins: 250 }, 'Glinting cowrie-white sparks, once the currency of the land.'),
  cos('trail', 'ember_ogun', 'Ògún Forge Embers', 'Ògún', 'rare', '#f97316', '#fde047', { level: 6, coins: 450 }, 'Hot iron cinders trailing every step.'),
  cos('trail', 'harmattan_dust', 'Harmattan Dust', undefined, 'rare', '#d6b88a', '#fff7ed', { passTier: 5 }, 'Dry-season haze kicked up in your wake.'),
  cos('trail', 'ancestral_smoke', 'Ancestral Smoke', 'Èéfín Bàbá', 'rare', '#94a3b8', '#e2e8f0', { level: 12, coins: 800 }, 'Incense-grey smoke from the ancestors’ shrine.'),
  cos('trail', 'osun_river', 'Ọ̀ṣun River Gold', 'Ọ̀ṣun', 'epic', '#fbbf24', '#fef3c7', { passTier: 20 }, 'Rippling golden water. Season of Iron reward.'),
  cos('trail', 'edun_ara', 'Edùn Ará Thunder', 'Edùn Ará', 'epic', '#60a5fa', '#ffffff', { level: 28, coins: 1400 }, 'Blue-white arcs that crack at the edges.'),
  cos('trail', 'odu_runes', 'Odù Ifá Runes', 'Odù', 'legendary', '#d9b26a', '#fff7ed', { passTier: 25 }, 'Single and double marks drift behind you like a cast tray. Season of Iron reward.'),
  cos('trail', 'oyeku_voidfire', 'Òyèkú Voidfire', 'Òyèkú', 'legendary', '#a78bfa', '#1e1b4b', { level: 60 }, 'Violet fire that swallows light. Olúwo only.'),
];

const CAMOS: CosmeticDef[] = [
  cos('camo', 'plain_camo', 'Plain Finish', undefined, 'common', '#334155', '#64748b', { free: true }, 'Factory finish.'),
  cos('camo', 'laterite_red', 'Laterite Dust', undefined, 'common', '#9a3412', '#fdba74', { level: 1, coins: 150 }, 'Red earth ground into the stock.'),
  cos('camo', 'adire_blue', 'Adire Blue', 'Adire', 'common', '#1d4ed8', '#bfdbfe', { level: 2, coins: 200 }, 'Resist-dye geometry wrapped around the barrel.'),
  cos('camo', 'aso_oke_red', 'Aṣọ Òkè Weave', 'Aṣọ Òkè', 'rare', '#b91c1c', '#fcd34d', { level: 5, coins: 350 }, 'Woven strip pattern in crimson and gold.'),
  cos('camo', 'cowrie_white', 'Cowrie Inlay', 'Ẹyọ', 'rare', '#f5f5f4', '#a8a29e', { level: 10, coins: 500 }, 'Cowrie shells set into the grip.'),
  cos('camo', 'iroko_bark', 'Iroko Bark', 'Ìrókò', 'rare', '#78350f', '#a16207', { passTier: 10 }, 'Carved from the sacred tree. Season of Iron reward.'),
  cos('camo', 'ankara_gold', 'Ankara Gold', undefined, 'epic', '#ca8a04', '#7c2d12', { level: 18, coins: 800 }, 'Loud, proud wax-print in gold and burnt orange.'),
];

const EMBLEM_UNLOCKS: Record<string, CosmeticUnlock> = {
  ogbe: { free: true },
  iwori: { level: 5 },
  ogunda: { level: 12 },
  osa: { level: 20 },
  obara: { level: 30 },
  otura: { level: 40 },
  irete: { level: 50 },
  oyeku: { level: 60 },
  okanran: { questId: 'c_kills_100' },
  irosun: { questId: 'c_kills_500' },
  owonrin: { questId: 'c_kills_2000' },
  ose: { questId: 'c_wins_5' },
  ofun: { questId: 'c_wins_25' },
  oturupon: { questId: 'c_assists_50' },
  ika: { questId: 'c_assists_250' },
  odi: { questId: 'c_matches_50' },
};
const EMBLEM_RARITY: Record<string, CosmeticRarity> = {
  ogbe: 'common', iwori: 'rare', ogunda: 'rare', osa: 'epic', obara: 'epic', otura: 'epic', irete: 'legendary', oyeku: 'legendary',
  okanran: 'rare', irosun: 'epic', owonrin: 'legendary', ose: 'rare', ofun: 'epic', oturupon: 'rare', ika: 'epic', odi: 'rare',
};

const EMBLEMS: CosmeticDef[] = ODU_MEJI.map((o) =>
  cos(
    'emblem',
    `${o.key}_meji`,
    o.name,
    o.name,
    EMBLEM_RARITY[o.key],
    RARITY_COLORS[EMBLEM_RARITY[o.key]],
    '#05070f',
    EMBLEM_UNLOCKS[o.key],
    `${o.theme}. Worn beside your Obara profile.`,
    o.pattern
  )
);

export const COSMETICS: CosmeticDef[] = [...SKINS, ...TRAILS, ...CAMOS, ...EMBLEMS];
export const COSMETIC_MAP: Record<string, CosmeticDef> = Object.fromEntries(COSMETICS.map((c) => [c.id, c]));
export const getCosmeticDef = (id: string): CosmeticDef | undefined => COSMETIC_MAP[id];
export const cosmeticsBySlot = (slot: CosmeticSlot): CosmeticDef[] => COSMETICS.filter((c) => c.slot === slot);

const DEFAULT_EQUIPPED: EquippedCosmetics = {
  skinId: 'standard_issue',
  trailId: 'no_trail',
  emblemId: 'ogbe_meji',
  camoId: 'plain_camo',
};
const DEFAULT_UNLOCKED = ['standard_issue', 'no_trail', 'plain_camo', 'ogbe_meji'];
const SLOT_KEY: Record<CosmeticSlot, keyof EquippedCosmetics> = {
  skin: 'skinId',
  trail: 'trailId',
  emblem: 'emblemId',
  camo: 'camoId',
};

/** Cosmetics that unlock by simply reaching a level (no coins/quest/pass). */
export function autoUnlockIds(level: number): string[] {
  return COSMETICS.filter((c) => {
    const u = c.unlock;
    return u.level !== undefined && u.coins === undefined && !u.questId && u.passTier === undefined && level >= u.level;
  }).map((c) => c.id);
}

// ─────────────────────────────────────────────────────────────────────────────
// QUESTS (daily "Iṣẹ́ Ojoojúmọ́" + career missions) AND SEASON PASS
// ─────────────────────────────────────────────────────────────────────────────

export interface QuestDef {
  id: string;
  kind: Exclude<QuestKind, 'pass'>;
  title: string;
  yoruba?: string;
  desc: string;
  metric: QuestMetric;
  target: number;
  rewardXp: number;
  rewardCoins: number;
  rewardCosmetic?: string;
}

const q = (
  id: string,
  kind: 'daily' | 'career',
  title: string,
  yoruba: string | undefined,
  desc: string,
  metric: QuestMetric,
  target: number,
  rewardXp: number,
  rewardCoins: number,
  rewardCosmetic?: string
): QuestDef => ({ id, kind, title, yoruba, desc, metric, target, rewardXp, rewardCoins, rewardCosmetic });

export const QUESTS: QuestDef[] = [
  // Daily pool (3 picked per day)
  q('d_kills_15', 'daily', "Hunter's Day", 'Ọdẹ Ọjọ́', 'Eliminate 15 opponents.', 'kills', 15, 80, 30),
  q('d_kills_30', 'daily', 'Iron Harvest', undefined, 'Eliminate 30 opponents.', 'kills', 30, 160, 60),
  q('d_assists_8', 'daily', 'Hands Together', 'Ọwọ́ Papọ̀', 'Get 8 assists.', 'assists', 8, 70, 25),
  q('d_win_1', 'daily', 'Claim Victory', 'Gbà Ìṣẹ́gun', 'Win 1 match.', 'wins', 1, 100, 40),
  q('d_win_2', 'daily', 'Twice Crowned', undefined, 'Win 2 matches.', 'wins', 2, 180, 70),
  q('d_matches_3', 'daily', 'War Drums', 'Ìlù Ogun', 'Play 3 matches.', 'matches', 3, 90, 30),
  q('d_score_1500', 'daily', 'Rising Renown', 'Òkìkí', 'Earn 1,500 total score.', 'score', 1500, 90, 35),
  q('d_br_1', 'daily', 'Last One Standing', undefined, 'Play 1 Battle Royale.', 'br_matches', 1, 90, 35),
  q('d_tdm_2', 'daily', 'Squad Bond', 'Ẹgbẹ́', 'Play 2 Squad Skirmishes.', 'tdm_matches', 2, 90, 30),
  q('d_ffa_2', 'daily', 'Every Man Fights', undefined, 'Play 2 FFA Blitz matches.', 'ffa_matches', 2, 80, 25),
  // Career
  q('c_matches_10', 'career', 'Initiate', undefined, 'Play 10 matches.', 'matches', 10, 200, 100),
  q('c_kills_100', 'career', 'A Hundred Foes', 'Ọgọ́rùn-ún Ọ̀tá', 'Eliminate 100 opponents.', 'kills', 100, 300, 150, 'okanran_meji'),
  q('c_wins_5', 'career', 'First Crowns', undefined, 'Win 5 matches.', 'wins', 5, 250, 120, 'ose_meji'),
  q('c_assists_50', 'career', 'Shield Brother', undefined, 'Get 50 assists.', 'assists', 50, 300, 150, 'oturupon_meji'),
  q('c_kills_500', 'career', 'Five Hundred Foes', undefined, 'Eliminate 500 opponents.', 'kills', 500, 800, 400, 'irosun_meji'),
  q('c_wins_25', 'career', 'Crowned Veteran', undefined, 'Win 25 matches.', 'wins', 25, 900, 450, 'ofun_meji'),
  q('c_matches_50', 'career', 'Seasoned', undefined, 'Play 50 matches.', 'matches', 50, 700, 300, 'odi_meji'),
  q('c_assists_250', 'career', 'Heart of the Squad', undefined, 'Get 250 assists.', 'assists', 250, 900, 400, 'ika_meji'),
  q('c_score_50000', 'career', 'Legend of the Arena', undefined, 'Earn 50,000 total score.', 'score', 50000, 1500, 600),
  q('c_kills_2000', 'career', 'Two Thousand Foes', undefined, 'Eliminate 2,000 opponents.', 'kills', 2000, 2000, 1000, 'owonrin_meji'),
  q('c_matches_200', 'career', 'Veteran of Òyó', undefined, 'Play 200 matches.', 'matches', 200, 2500, 1000),
  q('c_wins_100', 'career', "Aláàfin's Champion", 'Akọni Aláàfin', 'Win 100 matches.', 'wins', 100, 3000, 1500, 'eshu_crossroads'),
];
export const QUEST_MAP: Record<string, QuestDef> = Object.fromEntries(QUESTS.map((x) => [x.id, x]));
export const CAREER_QUESTS = QUESTS.filter((x) => x.kind === 'career');

// Season pass (free track): fill with match XP
export const PASS_SEASON = 'S1';
export const PASS_SEASON_NAME = 'Season of Iron · Ògún';
export const PASS_TIERS = 30;
export const PASS_XP_PER_TIER = 350;
const PASS_COSMETIC_TIERS: Record<number, string> = {
  5: 'harmattan_dust',
  10: 'iroko_bark',
  15: 'gelede_mask',
  20: 'osun_river',
  25: 'odu_runes',
  30: 'osun_brass',
};
export function getPassReward(tier: number): { tier: number; coins: number; cosmeticId?: string } {
  return { tier, coins: 40 + tier * 4, cosmeticId: PASS_COSMETIC_TIERS[tier] };
}

// Daily reset follows Lagos time (UTC+1), not UTC.
const DAY_MS = 86_400_000;
const DAY_OFFSET_MS = 3_600_000;
export const dayKeyOf = (ts: number): string => new Date(ts + DAY_OFFSET_MS).toISOString().slice(0, 10);
export const msUntilDailyReset = (now = Date.now()): number =>
  (Math.floor((now + DAY_OFFSET_MS) / DAY_MS) + 1) * DAY_MS - DAY_OFFSET_MS - now;

function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function getDailyQuests(dayKey: string): QuestDef[] {
  const bag = QUESTS.filter((x) => x.kind === 'daily');
  const picked: QuestDef[] = [];
  let seed = hashStr(dayKey);
  while (picked.length < 3 && bag.length) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    picked.push(bag.splice(seed % bag.length, 1)[0]);
  }
  return picked;
}

// ─────────────────────────────────────────────────────────────────────────────
// PURE PROGRESSION LOGIC  (shared by client + server)
// ─────────────────────────────────────────────────────────────────────────────

export const MAX_EQUIPPED_SKILLS = 2;

export const COMBAT_SKILLS: CombatSkillDef[] = [
  {
    id: 'osun_fury',
    name: 'Ọ̀ṣun Fury',
    yoruba: 'Ìbínú Ọ̀ṣun',
    archetype: 'Slayer',
    recommendedModes: ['ffa', 'tdm', 'tdm_warzone'],
    unlockLevel: 1,
    unlockCost: 0,
    color: '#f59e0b',
    summary: 'Built for aggressive duelists chaining eliminations across crowded lanes.',
    effectLines: ['+18% Reload Speed', '+15% Movement Surge for 3s after any elimination'],
  },
  {
    id: 'ogun_ironbreaker',
    name: 'Ògún Ironbreaker',
    yoruba: 'Agbára Irin Ògún',
    archetype: 'Anti-Armor',
    recommendedModes: ['ffa', 'tdm', 'tdm_warzone', 'br', 'search_and_destroy'],
    unlockLevel: 1,
    unlockCost: 0,
    color: '#38bdf8',
    summary: 'Hardened rounds forged for shredding Oyeku Metal Hounds, Dark Spirits & Sentry Turrets.',
    effectLines: ['+65% Weapon Damage vs Metal Hounds, Dark Spirits & Turrets', '+20% Grenade Blast Damage'],
  },
  {
    id: 'ase_capturer',
    name: 'Àṣẹ Zonekeeper',
    yoruba: 'Olùṣọ́ Agbègbè',
    archetype: 'Objective',
    recommendedModes: ['tdm', 'tdm_warzone', 'search_and_destroy'],
    unlockLevel: 2,
    unlockCost: 150,
    color: '#10b981',
    summary: 'Anchors Capture Zones A–H and holds contested ground under sustained fire.',
    effectLines: ['+40% Zone Capture & Neutralize Speed', 'Regenerate +12 HP/s while inside active Capture Zones'],
  },
  {
    id: 'okunkun_phantom',
    name: 'Òkùnkùn Phantom',
    yoruba: 'Òjìji Òru',
    archetype: 'Stealth',
    recommendedModes: ['search_and_destroy', 'br', 'ffa'],
    unlockLevel: 4,
    unlockCost: 240,
    color: '#a855f7',
    summary: 'Flanking doctrine that suppresses sound echoes and closes angles unseen.',
    effectLines: ['-45% Footstep Echo Detection Radius', '+12% Base Sprint & Strafe Speed'],
  },
  {
    id: 'isegun_vanguard',
    name: 'Ìṣẹ́gun Vanguard',
    yoruba: 'Apata Ìṣẹ́gun',
    archetype: 'Juggernaut',
    recommendedModes: ['br', 'tdm_warzone', 'tdm'],
    unlockLevel: 6,
    unlockCost: 340,
    color: '#f97316',
    summary: 'Heavy frontline plating suited for last-warrior survival and prolonged firefights.',
    effectLines: ['+100 Bonus Max Armor on spawn', '+25% Stronger Health & Armor Pickups'],
  },
  {
    id: 'alagbede_tech',
    name: 'Alágbẹ̀dẹ Tactician',
    yoruba: 'Ọgbọ́n Alágbẹ̀dẹ',
    archetype: 'Tactician',
    recommendedModes: ['search_and_destroy', 'tdm', 'ffa'],
    unlockLevel: 8,
    unlockCost: 420,
    color: '#ec4899',
    summary: 'Accelerates warrior signature powers and expands explosive utility per life.',
    effectLines: ['-22% Signature Ability Cooldown', '+1 Bonus Frag Grenade [G] every spawn'],
  },
];

export const COMBAT_SKILL_MAP: Record<CombatSkillId, CombatSkillDef> = Object.fromEntries(
  COMBAT_SKILLS.map((s) => [s.id, s])
) as Record<CombatSkillId, CombatSkillDef>;

export const DEFAULT_UNLOCKED_SKILLS: CombatSkillId[] = ['osun_fury', 'ogun_ironbreaker'];
export const DEFAULT_EQUIPPED_SKILLS: CombatSkillId[] = ['osun_fury', 'ogun_ironbreaker'];

export function autoUnlockSkillIds(level: number): CombatSkillId[] {
  return COMBAT_SKILLS.filter((s) => s.unlockCost === 0 && level >= s.unlockLevel).map((s) => s.id);
}

const emptyCareer = (): CareerStats => ({
  kills: 0, assists: 0, wins: 0, matches: 0, score: 0,
  ffa_matches: 0, tdm_matches: 0, tdm_warzone_matches: 0, br_matches: 0, snd_matches: 0, training_matches: 0,
  deaths: 0, xpEarned: 0,
});

export function defaultProgression(now = Date.now()): ProgressionState {
  return {
    version: 1,
    xp: 0,
    level: 1,
    rankTier: 'omo_ogun',
    unlockedCosmetics: [...DEFAULT_UNLOCKED],
    equipped: { ...DEFAULT_EQUIPPED },
    unlockedSkills: [...DEFAULT_UNLOCKED_SKILLS],
    equippedSkills: [...DEFAULT_EQUIPPED_SKILLS],
    badges: [],
    career: emptyCareer(),
    quests: { dayKey: dayKeyOf(now), daily: {}, dailyClaimed: [], careerClaimed: [], streakDays: 0, lastPlayDayKey: '' },
    battlePass: { season: PASS_SEASON, seasonXp: 0, claimedTiers: [] },
    updatedAt: now,
  };
}

const strArr = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);

/** Accepts anything (DB json, localStorage, request body) and returns a safe ProgressionState. */
export function normalizeProgression(raw: unknown): ProgressionState {
  const base = defaultProgression();
  if (!raw || typeof raw !== 'object') return base;
  const r = raw as any;
  const xp = Math.max(0, Math.floor(num(r.xp)));
  const level = levelFromXp(xp);

  const career = emptyCareer();
  for (const k of Object.keys(career) as Array<keyof CareerStats>) {
    career[k] = Math.max(0, Math.floor(num(r.career?.[k])));
  }

  const dailyRaw = r.quests?.daily && typeof r.quests.daily === 'object' ? r.quests.daily : {};
  const daily: Record<string, number> = {};
  for (const id of Object.keys(dailyRaw)) daily[id] = Math.max(0, Math.floor(num(dailyRaw[id])));

  const unlocked = new Set<string>([...DEFAULT_UNLOCKED, ...strArr(r.unlockedCosmetics), ...autoUnlockIds(level)]);
  const owned = (id: unknown, slot: CosmeticSlot, fb: string): string =>
    typeof id === 'string' && unlocked.has(id) && COSMETIC_MAP[id]?.slot === slot ? id : fb;

  const unlockedSkillSet = new Set<CombatSkillId>([
    ...DEFAULT_UNLOCKED_SKILLS,
    ...autoUnlockSkillIds(level),
    ...(strArr(r.unlockedSkills).filter((id): id is CombatSkillId => Boolean(COMBAT_SKILL_MAP[id as CombatSkillId]))),
  ]);
  const rawEquippedSkills = strArr(r.equippedSkills).filter(
    (id): id is CombatSkillId => Boolean(COMBAT_SKILL_MAP[id as CombatSkillId] && unlockedSkillSet.has(id as CombatSkillId))
  );
  const equippedSkills: CombatSkillId[] = Array.isArray(r.equippedSkills)
    ? [...new Set(rawEquippedSkills)].slice(0, MAX_EQUIPPED_SKILLS)
    : [...DEFAULT_EQUIPPED_SKILLS];

  return {
    version: 1,
    xp,
    level,
    rankTier: rankForLevel(level).id,
    unlockedCosmetics: [...unlocked].filter((id) => COSMETIC_MAP[id]),
    equipped: {
      skinId: owned(r.equipped?.skinId, 'skin', DEFAULT_EQUIPPED.skinId),
      trailId: owned(r.equipped?.trailId, 'trail', DEFAULT_EQUIPPED.trailId),
      emblemId: owned(r.equipped?.emblemId, 'emblem', DEFAULT_EQUIPPED.emblemId),
      camoId: owned(r.equipped?.camoId, 'camo', DEFAULT_EQUIPPED.camoId),
    },
    unlockedSkills: [...unlockedSkillSet],
    equippedSkills,
    badges: strArr(r.badges),
    career,
    quests: {
      dayKey: typeof r.quests?.dayKey === 'string' ? r.quests.dayKey : base.quests.dayKey,
      daily,
      dailyClaimed: strArr(r.quests?.dailyClaimed),
      careerClaimed: strArr(r.quests?.careerClaimed),
      streakDays: Math.max(0, Math.floor(num(r.quests?.streakDays))),
      lastPlayDayKey: typeof r.quests?.lastPlayDayKey === 'string' ? r.quests.lastPlayDayKey : '',
    },
    battlePass: {
      season: PASS_SEASON,
      seasonXp:
        r.battlePass?.season === PASS_SEASON
          ? clamp(Math.floor(num(r.battlePass?.seasonXp)), 0, PASS_TIERS * PASS_XP_PER_TIER)
          : 0,
      claimedTiers:
        r.battlePass?.season === PASS_SEASON && Array.isArray(r.battlePass?.claimedTiers)
          ? r.battlePass.claimedTiers.filter((t: unknown) => Number.isInteger(t) && (t as number) >= 1 && (t as number) <= PASS_TIERS)
          : [],
    },
    updatedAt: num(r.updatedAt, Date.now()),
  };
}

function rollDay(state: ProgressionState, day: string): ProgressionState {
  if (state.quests.dayKey === day) return state;
  return { ...state, quests: { ...state.quests, dayKey: day, daily: {}, dailyClaimed: [] } };
}

export interface AddXpResult {
  state: ProgressionState;
  levelBefore: number;
  levelAfter: number;
  rankBefore: RankTierId;
  rankAfter: RankTierId;
  coinsBonus: number;
  coinsLines: CoinBreakdownLine[];
  newUnlocks: string[];
}

export function addXp(state: ProgressionState, amount: number): AddXpResult {
  const gain = Math.max(0, Math.floor(amount));
  const levelBefore = state.level;
  const rankBefore = state.rankTier;
  const xp = state.xp + gain;
  const levelAfter = levelFromXp(xp);
  const rankAfter = rankForLevel(levelAfter).id;

  const coinsLines: CoinBreakdownLine[] = [];
  let levelCoins = 0;
  for (let l = levelBefore + 1; l <= levelAfter; l++) levelCoins += 20 + 2 * l;
  if (levelCoins > 0) {
    coinsLines.push({
      id: 'levelup',
      label: levelAfter > levelBefore + 1 ? `Level ${levelBefore + 1}–${levelAfter} rewards` : `Level ${levelAfter} reward`,
      amount: levelCoins,
    });
  }
  const ranksGained = rankIndex(rankAfter) - rankIndex(rankBefore);
  if (ranksGained > 0) coinsLines.push({ id: 'rankup', label: `${getRankTier(rankAfter).name} promotion`, amount: 250 * ranksGained });
  const coinsBonus = coinsLines.reduce((s, l) => s + l.amount, 0);

  const have = new Set(state.unlockedCosmetics);
  const newUnlocks = autoUnlockIds(levelAfter).filter((id) => !have.has(id));

  return {
    state: {
      ...state,
      xp,
      level: levelAfter,
      rankTier: rankAfter,
      unlockedCosmetics: [...state.unlockedCosmetics, ...newUnlocks],
      career: { ...state.career, xpEarned: state.career.xpEarned + gain },
      battlePass: {
        ...state.battlePass,
        seasonXp: Math.min(PASS_TIERS * PASS_XP_PER_TIER, state.battlePass.seasonXp + gain),
      },
      updatedAt: Date.now(),
    },
    levelBefore,
    levelAfter,
    rankBefore,
    rankAfter,
    coinsBonus,
    coinsLines,
    newUnlocks,
  };
}

const MODE_XP_MULT: Record<string, number> = {
  ffa: 1,
  tdm: 1.1,
  tdm_warzone: 1.2,
  br: 1.15,
  search_and_destroy: 1.25,
  training: 0.5,
};

export function computeMatchXp(
  input: MatchProgressInput,
  ctx: { firstOfDay: boolean; streakDays: number }
): { total: number; lines: XpBreakdownLine[] } {
  const kills = clamp(Math.floor(num(input.kills)), 0, 60);
  const assists = clamp(Math.floor(num(input.assists)), 0, 60);
  const score = clamp(Math.floor(num(input.score)), 0, 100000);
  const training = input.gameMode === 'training';
  const lines: XpBreakdownLine[] = [];
  const push = (id: string, label: string, yoruba: string | undefined, amount: number) => {
    if (amount > 0) lines.push({ id, label, yoruba, amount: Math.round(amount) });
  };

  push('participation', 'Deployment', 'Ìkópa', training ? 20 : 40);
  push('kills', `Eliminations ×${kills}`, 'Ọ̀tá Ṣubú', kills * 12);
  push('assists', `Assists ×${assists}`, 'Ìrànlọ́wọ́', assists * 6);
  if (!training) push('victory', 'Victory', 'Ìṣẹ́gun', input.isVictory ? 60 : 0);
  if (kills >= 3 && num(input.deaths) === 0) push('flawless', 'Flawless run', 'Aláìṣubú', 40);
  push('renown', 'Combat renown', 'Òkìkí', Math.min(80, Math.floor(score / 50)));
  if (ctx.firstOfDay) push('daily', 'First deployment of the day', 'Ẹ̀bùn Ojoojúmọ́', 50);
  push('streak', `${ctx.streakDays}-day streak`, 'Ọjọ́ Tẹ̀léra', Math.min(35, Math.max(0, ctx.streakDays - 1) * 5));

  const sub = lines.reduce((s, l) => s + l.amount, 0);
  const mult = MODE_XP_MULT[input.gameMode] ?? 1;
  if (mult > 1) push('mode', `${input.gameMode.toUpperCase()} bonus`, undefined, sub * (mult - 1));
  const total = lines.reduce((s, l) => s + l.amount, 0);
  return { total: training ? Math.round(total * mult) : total, lines };
}

export function computeMatchProgression(
  prev0: unknown,
  input: MatchProgressInput,
  now = Date.now()
): { state: ProgressionState; result: MatchProgressionSummary } {
  const day = dayKeyOf(now);
  const prev = rollDay(normalizeProgression(prev0), day);
  const firstOfDay = prev.quests.lastPlayDayKey !== day;
  const streakDays = firstOfDay
    ? prev.quests.lastPlayDayKey === dayKeyOf(now - DAY_MS)
      ? prev.quests.streakDays + 1
      : 1
    : Math.max(1, prev.quests.streakDays);

  const kills = clamp(Math.floor(num(input.kills)), 0, 500);
  const assists = clamp(Math.floor(num(input.assists)), 0, 500);
  const deaths = clamp(Math.floor(num(input.deaths)), 0, 500);
  const score = clamp(Math.floor(num(input.score)), 0, 100000);
  const win = Boolean(input.isVictory) && input.gameMode !== 'training';
  const mode = input.gameMode;

  const xpCalc = computeMatchXp({ ...input, kills, assists, deaths, score }, { firstOfDay, streakDays });

  const inc: Record<QuestMetric, number> = {
    kills,
    assists,
    wins: win ? 1 : 0,
    matches: 1,
    score,
    ffa_matches: mode === 'ffa' ? 1 : 0,
    tdm_matches: mode === 'tdm' ? 1 : 0,
    tdm_warzone_matches: mode === 'tdm_warzone' ? 1 : 0,
    br_matches: mode === 'br' ? 1 : 0,
    snd_matches: mode === 'search_and_destroy' ? 1 : 0,
    training_matches: mode === 'training' ? 1 : 0,
  };

  const career = { ...prev.career, deaths: prev.career.deaths + deaths };
  (Object.keys(inc) as QuestMetric[]).forEach((m) => {
    career[m] = prev.career[m] + inc[m];
  });

  const daily = { ...prev.quests.daily };
  const questsCompleted: string[] = [];
  for (const dq of getDailyQuests(day)) {
    const before = daily[dq.id] || 0;
    const after = Math.min(dq.target, before + inc[dq.metric]);
    daily[dq.id] = after;
    if (before < dq.target && after >= dq.target) questsCompleted.push(dq.id);
  }
  for (const cq of CAREER_QUESTS) {
    if (prev.career[cq.metric] < cq.target && career[cq.metric] >= cq.target && !prev.quests.careerClaimed.includes(cq.id)) {
      questsCompleted.push(cq.id);
    }
  }

  const staged: ProgressionState = {
    ...prev,
    career,
    quests: { ...prev.quests, daily, streakDays, lastPlayDayKey: day },
  };
  const added = addXp(staged, xpCalc.total);

  return {
    state: added.state,
    result: {
      xpEarned: xpCalc.total,
      xpBreakdown: xpCalc.lines,
      xpBefore: prev.xp,
      xpAfter: added.state.xp,
      levelBefore: added.levelBefore,
      levelAfter: added.levelAfter,
      rankBefore: added.rankBefore,
      rankAfter: added.rankAfter,
      leveledUp: added.levelAfter > added.levelBefore,
      rankedUp: added.rankAfter !== added.rankBefore,
      coinsBonus: added.coinsBonus,
      coinsBonusLines: added.coinsLines,
      questsCompleted,
      newUnlocks: added.newUnlocks,
    },
  };
}

export function questProgressValue(state: ProgressionState, quest: QuestDef): number {
  return quest.kind === 'daily'
    ? Math.min(quest.target, state.quests.daily[quest.id] || 0)
    : Math.min(quest.target, state.career[quest.metric]);
}

export type ClaimOutcome =
  | { ok: true; state: ProgressionState; grant: { xp: number; coins: number; cosmeticId?: string; levelUp: boolean; rankedUp: boolean } }
  | { ok: false; error: string };

export function claimReward(prev0: unknown, kind: QuestKind, id: string | number, now = Date.now()): ClaimOutcome {
  const prev = rollDay(normalizeProgression(prev0), dayKeyOf(now));
  let next = prev;
  let xp = 0;
  let coins = 0;
  let cosmeticId: string | undefined;

  if (kind === 'pass') {
    const tier = Number(id);
    if (!Number.isInteger(tier) || tier < 1 || tier > PASS_TIERS) return { ok: false, error: 'Unknown pass tier.' };
    if (prev.battlePass.claimedTiers.includes(tier)) return { ok: false, error: 'Already claimed.' };
    if (prev.battlePass.seasonXp < tier * PASS_XP_PER_TIER) return { ok: false, error: 'Tier not reached yet.' };
    const reward = getPassReward(tier);
    coins = reward.coins;
    cosmeticId = reward.cosmeticId;
    next = { ...prev, battlePass: { ...prev.battlePass, claimedTiers: [...prev.battlePass.claimedTiers, tier] } };
  } else {
    const quest = QUEST_MAP[String(id)];
    if (!quest || quest.kind !== kind) return { ok: false, error: 'Unknown mission.' };
    if (kind === 'daily') {
      if (!getDailyQuests(prev.quests.dayKey).some((d) => d.id === quest.id)) return { ok: false, error: 'Not an active daily.' };
      if (prev.quests.dailyClaimed.includes(quest.id)) return { ok: false, error: 'Already claimed.' };
      if ((prev.quests.daily[quest.id] || 0) < quest.target) return { ok: false, error: 'Mission not complete.' };
      next = { ...prev, quests: { ...prev.quests, dailyClaimed: [...prev.quests.dailyClaimed, quest.id] } };
    } else {
      if (prev.quests.careerClaimed.includes(quest.id)) return { ok: false, error: 'Already claimed.' };
      if (prev.career[quest.metric] < quest.target) return { ok: false, error: 'Mission not complete.' };
      next = { ...prev, quests: { ...prev.quests, careerClaimed: [...prev.quests.careerClaimed, quest.id] } };
    }
    xp = quest.rewardXp;
    coins = quest.rewardCoins;
    cosmeticId = quest.rewardCosmetic;
  }

  if (cosmeticId && !next.unlockedCosmetics.includes(cosmeticId)) {
    next = { ...next, unlockedCosmetics: [...next.unlockedCosmetics, cosmeticId] };
  }
  const added = addXp(next, xp);
  return {
    ok: true,
    state: added.state,
    grant: {
      xp,
      coins: coins + added.coinsBonus,
      cosmeticId,
      levelUp: added.levelAfter > added.levelBefore,
      rankedUp: added.rankAfter !== added.rankBefore,
    },
  };
}

export function cosmeticLockReason(state: ProgressionState, def: CosmeticDef): string {
  const u = def.unlock;
  if (state.unlockedCosmetics.includes(def.id)) return '';
  if (u.questId) return `Complete mission: ${QUEST_MAP[u.questId]?.title ?? u.questId}`;
  if (u.passTier) return `Season pass tier ${u.passTier}`;
  if (u.level && state.level < u.level) return `Reach level ${u.level}`;
  return '';
}

export function checkCosmeticUnlock(
  state: ProgressionState,
  id: string
): { ok: boolean; error?: string; cost: number } {
  const def = COSMETIC_MAP[id];
  if (!def) return { ok: false, error: 'Unknown cosmetic.', cost: 0 };
  if (state.unlockedCosmetics.includes(id)) return { ok: true, cost: 0 };
  const u = def.unlock;
  if (u.free) return { ok: true, cost: 0 };
  if (u.questId || u.passTier) return { ok: false, error: cosmeticLockReason(state, def), cost: 0 };
  if (u.level && state.level < u.level) return { ok: false, error: `Reach level ${u.level} first.`, cost: 0 };
  return { ok: true, cost: u.coins ?? 0 };
}

export function unlockCosmeticPure(
  state: ProgressionState,
  id: string
): { ok: true; state: ProgressionState; cost: number } | { ok: false; error: string } {
  const check = checkCosmeticUnlock(state, id);
  if (!check.ok) return { ok: false, error: check.error || 'Locked.' };
  if (state.unlockedCosmetics.includes(id)) return { ok: true, state, cost: 0 };
  return { ok: true, cost: check.cost, state: { ...state, unlockedCosmetics: [...state.unlockedCosmetics, id], updatedAt: Date.now() } };
}

export function equipCosmeticPure(
  state: ProgressionState,
  id: string
): { ok: true; state: ProgressionState } | { ok: false; error: string } {
  const def = COSMETIC_MAP[id];
  if (!def) return { ok: false, error: 'Unknown cosmetic.' };
  if (!state.unlockedCosmetics.includes(id)) return { ok: false, error: 'Not unlocked.' };
  return { ok: true, state: { ...state, equipped: { ...state.equipped, [SLOT_KEY[def.slot]]: id }, updatedAt: Date.now() } };
}

export function checkSkillUnlock(
  state: ProgressionState,
  id: string
): { ok: boolean; error?: string; cost: number } {
  const def = COMBAT_SKILL_MAP[id as CombatSkillId];
  if (!def) return { ok: false, error: 'Unknown combat skill.', cost: 0 };
  if (state.unlockedSkills.includes(def.id)) return { ok: true, cost: 0 };
  if (state.level < def.unlockLevel) {
    return { ok: false, error: `Reach Level ${def.unlockLevel} to unlock ${def.name}.`, cost: 0 };
  }
  return { ok: true, cost: def.unlockCost };
}

export function unlockSkillPure(
  state: ProgressionState,
  id: string
): { ok: true; state: ProgressionState; cost: number } | { ok: false; error: string } {
  const check = checkSkillUnlock(state, id);
  if (!check.ok) return { ok: false, error: check.error || 'Locked.' };
  const skillId = id as CombatSkillId;
  if (state.unlockedSkills.includes(skillId)) return { ok: true, state, cost: 0 };
  return {
    ok: true,
    cost: check.cost,
    state: {
      ...state,
      unlockedSkills: [...state.unlockedSkills, skillId],
      updatedAt: Date.now(),
    },
  };
}

export function setEquippedSkillsPure(
  state: ProgressionState,
  skills: CombatSkillId[]
): { ok: true; state: ProgressionState } | { ok: false; error: string } {
  const cleaned = [...new Set(skills)].filter(
    (id) => Boolean(COMBAT_SKILL_MAP[id]) && state.unlockedSkills.includes(id)
  );
  if (cleaned.length > MAX_EQUIPPED_SKILLS) {
    return { ok: false, error: `Maximum ${MAX_EQUIPPED_SKILLS} combat skills can be equipped.` };
  }
  return {
    ok: true,
    state: {
      ...state,
      equippedSkills: cleaned,
      updatedAt: Date.now(),
    },
  };
}

export function countClaimable(state: ProgressionState): number {
  let n = 0;
  for (const d of getDailyQuests(state.quests.dayKey)) {
    if (!state.quests.dailyClaimed.includes(d.id) && (state.quests.daily[d.id] || 0) >= d.target) n++;
  }
  for (const c of CAREER_QUESTS) {
    if (!state.quests.careerClaimed.includes(c.id) && state.career[c.metric] >= c.target) n++;
  }
  const tiersReached = Math.floor(state.battlePass.seasonXp / PASS_XP_PER_TIER);
  for (let t = 1; t <= Math.min(PASS_TIERS, tiersReached); t++) if (!state.battlePass.claimedTiers.includes(t)) n++;
  return n;
}

// ─────────────────────────────────────────────────────────────────────────────
// LOCAL (BROWSER) ECONOMY & STORAGE — safe to import on the server
// ─────────────────────────────────────────────────────────────────────────────

type KV = { getItem(k: string): string | null; setItem(k: string, v: string): void };
const store = (): KV | null => {
  try {
    return ((globalThis as any).localStorage as KV) || null;
  } catch {
    return null;
  }
};

const COINS_KEY = 'be_player_coins';
const UNLOCKED_WEAPONS_KEY = 'be_unlocked_weapons';
const UNLOCKED_EFFECTS_KEY = 'be_unlocked_effects';
const TURRETS_KEY = 'be_turret_inventory';
const EQUIPPED_LOADOUT_KEY = 'be_equipped_loadout';
const PROGRESSION_KEY = 'be_progression';
const PROGRESSION_EVENT = 'be-progression-changed';

export function getPlayerCoins(): number {
  try {
    const s = store();
    const saved = s?.getItem(COINS_KEY);
    if (saved === null || saved === undefined) {
      s?.setItem(COINS_KEY, '400'); // starting bonus so the shop is explorable immediately
      return 400;
    }
    return Math.max(0, parseInt(saved, 10) || 0);
  } catch {
    return 400;
  }
}

export function addPlayerCoins(amount: number): number {
  try {
    const updated = getPlayerCoins() + amount;
    store()?.setItem(COINS_KEY, updated.toString());
    return updated;
  } catch {
    return getPlayerCoins();
  }
}

export function spendPlayerCoins(amount: number): boolean {
  try {
    const current = getPlayerCoins();
    if (current < amount) return false;
    store()?.setItem(COINS_KEY, (current - amount).toString());
    return true;
  } catch {
    return false;
  }
}

export function getUnlockedWeapons(): WeaponId[] {
  try {
    const s = store();
    const saved = s?.getItem(UNLOCKED_WEAPONS_KEY);
    if (!saved) {
      const defaults: WeaponId[] = ['standard', 'ar15_elite'];
      s?.setItem(UNLOCKED_WEAPONS_KEY, JSON.stringify(defaults));
      return defaults;
    }
    const parsed = JSON.parse(saved) as WeaponId[];
    if (!parsed.includes('standard')) parsed.push('standard');
    return parsed;
  } catch {
    return ['standard', 'ar15_elite'];
  }
}

export function unlockWeapon(weaponId: WeaponId): boolean {
  try {
    const unlocked = getUnlockedWeapons();
    if (unlocked.includes(weaponId)) return true;
    const def = CUSTOM_WEAPONS[weaponId];
    if (!def) return false;
    if (spendPlayerCoins(def.cost)) {
      unlocked.push(weaponId);
      store()?.setItem(UNLOCKED_WEAPONS_KEY, JSON.stringify(unlocked));
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function getUnlockedEffects(): EffectId[] {
  try {
    const s = store();
    const saved = s?.getItem(UNLOCKED_EFFECTS_KEY);
    if (!saved) {
      const defaults: EffectId[] = ['neon_cyan'];
      s?.setItem(UNLOCKED_EFFECTS_KEY, JSON.stringify(defaults));
      return defaults;
    }
    const parsed = JSON.parse(saved) as EffectId[];
    if (!parsed.includes('neon_cyan')) parsed.push('neon_cyan');
    return parsed;
  } catch {
    return ['neon_cyan'];
  }
}

export function unlockEffect(effectId: EffectId): boolean {
  try {
    const unlocked = getUnlockedEffects();
    if (unlocked.includes(effectId)) return true;
    const def = SPECIAL_EFFECTS[effectId];
    if (!def) return false;
    if (spendPlayerCoins(def.cost)) {
      unlocked.push(effectId);
      store()?.setItem(UNLOCKED_EFFECTS_KEY, JSON.stringify(unlocked));
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function getTurretInventory(): number {
  try {
    const s = store();
    const saved = s?.getItem(TURRETS_KEY);
    if (saved === null || saved === undefined) {
      s?.setItem(TURRETS_KEY, '2');
      return 2;
    }
    return Math.max(0, parseInt(saved, 10) || 0);
  } catch {
    return 2;
  }
}

export function addTurretInventory(count: number): number {
  try {
    const updated = Math.min(TURRET_CONFIG.maxInventory, getTurretInventory() + count);
    store()?.setItem(TURRETS_KEY, updated.toString());
    return updated;
  } catch {
    return getTurretInventory();
  }
}

export function consumeTurretInventory(): boolean {
  try {
    const current = getTurretInventory();
    if (current <= 0) return false;
    store()?.setItem(TURRETS_KEY, (current - 1).toString());
    return true;
  } catch {
    return false;
  }
}

export function setTurretInventory(count: number): void {
  try {
    store()?.setItem(TURRETS_KEY, Math.max(0, Math.min(TURRET_CONFIG.maxInventory, count)).toString());
  } catch {
    // ignore
  }
}

export function getEquippedLoadout(): { weaponId: WeaponId; effectId: EffectId } {
  try {
    const saved = store()?.getItem(EQUIPPED_LOADOUT_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      return {
        weaponId: CUSTOM_WEAPONS[parsed.weaponId as WeaponId] ? parsed.weaponId : 'ar15_elite',
        effectId: SPECIAL_EFFECTS[parsed.effectId as EffectId] ? parsed.effectId : 'neon_cyan',
      };
    }
  } catch {
    // fallback
  }
  return { weaponId: 'ar15_elite', effectId: 'neon_cyan' };
}

export function saveEquippedLoadout(weaponId: WeaponId, effectId: EffectId) {
  try {
    store()?.setItem(EQUIPPED_LOADOUT_KEY, JSON.stringify({ weaponId, effectId }));
  } catch {
    // ignore
  }
}

// ── Progression (local / guest) ─────────────────────────────────────────────

export function getProgression(): ProgressionState {
  try {
    const raw = store()?.getItem(PROGRESSION_KEY);
    return normalizeProgression(raw ? JSON.parse(raw) : null);
  } catch {
    return defaultProgression();
  }
}

export function saveProgression(state: ProgressionState): void {
  try {
    store()?.setItem(PROGRESSION_KEY, JSON.stringify(state));
    const g = globalThis as any;
    if (typeof g.dispatchEvent === 'function' && typeof g.Event === 'function') g.dispatchEvent(new g.Event(PROGRESSION_EVENT));
  } catch {
    // ignore
  }
}

export function subscribeProgression(cb: () => void): () => void {
  const g = globalThis as any;
  if (typeof g.addEventListener !== 'function') return () => undefined;
  g.addEventListener(PROGRESSION_EVENT, cb);
  return () => g.removeEventListener(PROGRESSION_EVENT, cb);
}

/** Merge a server-canonical state into local storage (keeps any cosmetics only the local copy had). */
export function adoptServerProgression(server: unknown): ProgressionState {
  const s = normalizeProgression(server);
  const local = getProgression();
  const merged = normalizeProgression({
    ...s,
    unlockedCosmetics: [...new Set([...s.unlockedCosmetics, ...local.unlockedCosmetics])],
    unlockedSkills: [...new Set([...s.unlockedSkills, ...local.unlockedSkills])],
    equippedSkills: s.equippedSkills.length > 0 ? s.equippedSkills : local.equippedSkills,
  });
  saveProgression(merged);
  return merged;
}

export function applyLocalMatchProgression(input: MatchProgressInput) {
  const { state, result } = computeMatchProgression(getProgression(), input);
  saveProgression(state);
  if (result.coinsBonus > 0) addPlayerCoins(result.coinsBonus);
  return { state, result };
}

export function claimLocalReward(kind: QuestKind, id: string | number): ClaimOutcome {
  const res = claimReward(getProgression(), kind, id);
  if (res.ok) {
    saveProgression(res.state);
    if (res.grant.coins > 0) addPlayerCoins(res.grant.coins);
  }
  return res;
}

export function unlockCosmetic(id: string): { ok: boolean; error?: string } {
  const res = unlockCosmeticPure(getProgression(), id);
  if (!res.ok) return { ok: false, error: 'error' in res ? res.error : 'Locked.' };
  if (res.cost > 0 && !spendPlayerCoins(res.cost)) return { ok: false, error: 'Not enough coins.' };
  const equipped = equipCosmeticPure(res.state, id);
  saveProgression(equipped.ok ? equipped.state : res.state);
  return { ok: true };
}

export function equipCosmetic(id: string): { ok: boolean; error?: string } {
  const res = equipCosmeticPure(getProgression(), id);
  if (!res.ok) return { ok: false, error: 'error' in res ? res.error : 'Not unlocked.' };
  saveProgression(res.state);
  return { ok: true };
}

export const getEquippedCosmetics = (): EquippedCosmetics => getProgression().equipped;

export const getEquippedSkills = (): CombatSkillId[] => getProgression().equippedSkills;

export function unlockCombatSkill(id: CombatSkillId): { ok: boolean; error?: string; equippedSkills?: CombatSkillId[] } {
  const prev = getProgression();
  const res = unlockSkillPure(prev, id);
  if (!res.ok) return { ok: false, error: 'error' in res ? res.error : 'Locked.' };
  if (res.cost > 0 && !spendPlayerCoins(res.cost)) return { ok: false, error: 'Not enough coins.' };
  let nextState = res.state;
  if (nextState.equippedSkills.length < MAX_EQUIPPED_SKILLS && !nextState.equippedSkills.includes(id)) {
    const eq = setEquippedSkillsPure(nextState, [...nextState.equippedSkills, id]);
    if (eq.ok) nextState = eq.state;
  }
  saveProgression(nextState);
  return { ok: true, equippedSkills: nextState.equippedSkills };
}

export function setEquippedSkillsLocal(skills: CombatSkillId[]): { ok: boolean; error?: string; equippedSkills?: CombatSkillId[] } {
  const res = setEquippedSkillsPure(getProgression(), skills);
  if (!res.ok) return { ok: false, error: 'error' in res ? res.error : 'Unable to equip skills.' };
  saveProgression(res.state);
  return { ok: true, equippedSkills: res.state.equippedSkills };
}

export function hasSkill(
  playerOrSkills: { skills?: CombatSkillId[] } | CombatSkillId[] | undefined | null,
  id: CombatSkillId
): boolean {
  if (!playerOrSkills) return false;
  if (Array.isArray(playerOrSkills)) return playerOrSkills.includes(id);
  return Boolean(playerOrSkills.skills?.includes(id));
}