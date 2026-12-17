import { HeroDefinition, HeroId } from '../types/game';

export const MAP_CONFIG = {
  width: 2600,
  height: 2600,
  playerRadius: 22,
  fogResolution: 360,
  flashlightDistance: 560,
  flashlightAngle: Math.PI * 0.42, // ~75 degrees default flashlight
  peripheralVisionDistance: 95,    // Immediate circle around player
  echoSoundRadius: 650,           // Distance where footsteps/gunfire echoes are heard
  maxBots: 5,
};

export const DEFAULT_PISTOL_STATS = {
  weaponName: 'B-9 Tactical Sidearm',
  fireRange: 330,
  fireAngle: (38 * Math.PI) / 180,
  bulletDamage: 34,
  bulletSpeed: 900,
  fireRate: 4.2,
  bulletSpread: 0.04,
  maxAmmo: 15,
  reloadTime: 1.0,
  color: '#94a3b8',
};

const OYEKU_DEF: HeroDefinition = {
  id: 'sniper',
  name: 'Oyeku Okanran',
  title: 'Shadow Hound Sniper',
  role: 'Sniper',
  description:
    'Silent-step sniper with an extended wide-cone scope, zero footstep sound signatures, 2x Shadow Warp Jumps per life, and twin metallic red-eyed Hunter Hounds that chase down targets.',
  color: '#10b981', // Emerald
  accentColor: '#047857',
  maxHp: 800,
  maxArmor: 320,
  speed: 205,
  weaponName: 'Oyeku Long-Rifle',
  fireRange: 740,
  fireAngle: (34 * Math.PI) / 180, // Wide sniper FOV cone
  bulletDamage: 270,
  bulletSpeed: 1500,
  fireRate: 1.25,
  burstCount: 1,
  burstDelay: 0,
  bulletSpread: 0.01,
  pellets: 1,
  maxAmmo: 6,
  reloadTime: 2.0,
  abilityName: 'Shadow Warp & Iron Hounds',
  abilityIcon: 'Zap',
  abilityDescription:
    'Executes a Warp Jump forward (2 per life) and unleashes 2 robotic red-eyed hound dogs that hunt and bite the nearest foes.',
  abilityCooldown: 9,
  abilityDuration: 4.5,
};

const JAKITI_DEF: HeroDefinition = {
  id: 'shotgun',
  name: 'Jakiti Jagun',
  title: 'Obatala & Dark Spirit Warden',
  role: 'Shotgun',
  description:
    'Clad in sacred white Obatala robes and staff; shifts into bluish-black demonic skull armor with damage resistance when enemies enter range, and unleashes Dark Spirit Ghosts that paralyze targets.',
  color: '#ef4444', // Crimson
  accentColor: '#1e1b4b',
  maxHp: 980,
  maxArmor: 400,
  speed: 202,
  weaponName: 'Ààrá Staff &Scatter 12G',
  fireRange: 270,
  fireAngle: (56 * Math.PI) / 180,
  bulletDamage: 38,
  bulletSpeed: 760,
  fireRate: 1.9,
  burstCount: 1,
  burstDelay: 0,
  bulletSpread: 0.19,
  pellets: 8,
  maxAmmo: 7,
  reloadTime: 1.75,
  abilityName: 'Dark Spirit Procession',
  abilityIcon: 'Ghost',
  abilityDescription:
    'Sends cloaked Dark Spirit Ghosts along your line of sight to slow and paralyze struck enemies. Resistant to gunfire; vulnerable to blast damage.',
  abilityCooldown: 11,
  abilityDuration: 3.5,
};

const SUNDAY_DEF: HeroDefinition = {
  id: 'assault',
  name: 'Sunday Dagboru',
  title: 'Royal Bead Commander',
  role: 'Assault',
  description:
    'Crowned in royal coral beads with a heavy AK-47 assault rifle, heightened acoustic intuition for footsteps, and 2 lethal throwing swords per life.',
  color: '#38bdf8', // Sky Blue
  accentColor: '#dc2626',
  maxHp: 940,
  maxArmor: 430,
  speed: 198,
  weaponName: 'Dagboru AK-47 Rifle',
  fireRange: 445,
  fireAngle: (38 * Math.PI) / 180,
  bulletDamage: 54,
  bulletSpeed: 1000,
  fireRate: 7.4,
  burstCount: 1,
  burstDelay: 0,
  bulletSpread: 0.03,
  pellets: 1,
  maxAmmo: 32,
  reloadTime: 1.55,
  abilityName: 'Royal Throwing Swords',
  abilityIcon: 'Swords',
  abilityDescription:
    'Hurls a spinning royal blade (2 per life) for heavy piercing damage while surging movement speed and acoustic perception.',
  abilityCooldown: 8,
  abilityDuration: 4.5,
};

const AKANJI_DEF: HeroDefinition = {
  id: 'marksman',
  name: 'Akanji Ekun',
  title: 'Leopard Pelt Marksman',
  role: 'Recon',
  description:
    'Draped in a flowing leopard pelt cloak, Akanji Ekun combines high-velocity designated marksman fire with agile leopard sprint bursts and ballistic shielding.',
  color: '#f59e0b', // Amber Gold
  accentColor: '#b45309',
  maxHp: 880,
  maxArmor: 460,
  speed: 194,
  weaponName: 'Ekun Precision MK-14',
  fireRange: 535,
  fireAngle: (28 * Math.PI) / 180,
  bulletDamage: 95,
  bulletSpeed: 1280,
  fireRate: 3.7,
  burstCount: 1,
  burstDelay: 0,
  bulletSpread: 0.015,
  pellets: 1,
  maxAmmo: 16,
  reloadTime: 1.65,
  abilityName: 'Leopard Shield & Surge',
  abilityIcon: 'ShieldAlert',
  abilityDescription:
    'Raises a forward kinetic shield blocking 75% incoming fire while granting leopard-cloak sprint speed for 5.0 seconds.',
  abilityCooldown: 12,
  abilityDuration: 5.0,
};

export const HERO_DEFINITIONS: Record<HeroId, HeroDefinition> = {
  sniper: OYEKU_DEF,
  shotgun: JAKITI_DEF,
  assault: SUNDAY_DEF,
  marksman: AKANJI_DEF,

  // Backwards compatibility aliases mapped cleanly to the 4 default Warriors
  titan: { ...AKANJI_DEF, id: 'titan' },
  stalker: { ...SUNDAY_DEF, id: 'stalker' },
  valkyrie: { ...OYEKU_DEF, id: 'valkyrie' },
  bastion: { ...AKANJI_DEF, id: 'bastion' },
  mirage: { ...OYEKU_DEF, id: 'mirage' },
  sparkle: { ...JAKITI_DEF, id: 'sparkle' },
  firefly: { ...SUNDAY_DEF, id: 'firefly' },
  raven: { ...OYEKU_DEF, id: 'raven' },
};

export const FIXED_CHARACTERS: {
  id: string;
  heroId: HeroId;
  name: string;
  role: string;
  weapon: string;
  description: string;
}[] = [
  {
    id: 'vanguard',
    heroId: 'assault',
    name: 'Sunday Dagboru',
    role: 'Assault',
    weapon: 'Dagboru AK-47 Rifle',
    description:
      'Royal coral-beaded commander armed with an AK-47 rifle, heightened acoustic intuition, and 2 lethal throwing swords per life.',
  },
  {
    id: 'breacher',
    heroId: 'shotgun',
    name: 'Jakiti Jagun',
    role: 'Shotgun',
    weapon: 'Ààrá Staff & Scatter 12G',
    description:
      'Transforms from white Obatala robes into bluish-black demonic skull armor in close quarters; summons paralyzing Dark Spirit Ghosts.',
  },
  {
    id: 'ghost',
    heroId: 'sniper',
    name: 'Oyeku Okanran',
    role: 'Sniper',
    weapon: 'Oyeku Long-Rifle',
    description:
      'Silent-step sniper with wider cone vision, extended rifle range, 2x Shadow Warp Jumps per life, and twin red-eyed Hunter Hounds.',
  },
  {
    id: 'deadeye',
    heroId: 'marksman',
    name: 'Akanji Ekun',
    role: 'Marksman',
    weapon: 'Ekun Precision MK-14',
    description:
      'Leopard-pelt marksman with high-velocity semi-auto rounds, kinetic ballistic shield, and agile combat stride.',
  },
];
