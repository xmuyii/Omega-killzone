/**
 * Rival Business Crew & Leaderboard Eligibility Utility.
 * Enforces the rule: Leaderboards only display verified human players.
 * Non-human combatants appear in arenas strictly as Nigerian local businesses.
 */

export const NIGERIAN_BUSINESS_NAMES = [
  'Queen F Kitchen',
  "Anancy's Delight",
  "Mimi's Cakes",
  "Farida's Wigs",
  'Mummy Ukewe Oils',
  'Iya Basira Amala',
  'Baba Tunde Vulcanizer',
  'Mama Put Express',
  'Alhaji Musa Suya',
  'Sisi Eko Fabrics',
  'Toluwani POS Hub',
  'Chidi Spare Parts',
  'Bola Pure Water',
  'Kemi Shawarma Spot',
  'Chief Ojo Plumbing',
  'Oluwaferanmi Tailors',
  'Aunty Ngozi Bukka',
  'Emeka Phone Repair',
  'Yemi Pepper Soup',
  'Kunle Cold Room',
  'Mama Cash Provisions',
  'Sadiq Footwears',
  'Folake Braiding Lounge',
  'Ibrahim Shawarma Grill',
  'Blessing Hair Studio',
  'Dele Auto Mechanics',
  'Kolawole Bakery',
  'Nneka Fresh Produce',
  'Opeyemi Prints',
  'Garba Charcoal Depot',
  'Titi Akara Corner',
  'Uche Electronics',
  'Femi Barbing Saloon',
  'Rukayat Spices & Herbs',
  'Segun Welding Works',
  'Amaka Catfish Grill',
  'Damilola Laundry Co',
  'Hassan Frozen Foods',
  'Toyin Chin Chin Hub',
  'Wale Car Wash',
  'Zainab Abaya Couture',
  'Gbenga Solar Tech',
  'Chinyere Palm Oil',
  'Olamide Fruit Mart',
  'Abiola Keke Spares',
];

// Exported under legacy identifier for seamless engine imports
export const BOT_NAMES_YORUBA = NIGERIAN_BUSINESS_NAMES;

export function pickBusinessNames(count: number, exclude: Set<string> = new Set()): string[] {
  const pool = NIGERIAN_BUSINESS_NAMES.filter((name) => !exclude.has(name));
  const result: string[] = [];
  const shuffled = [...pool].sort(() => Math.random() - 0.5);
  for (let i = 0; i < count; i++) {
    if (shuffled[i]) {
      result.push(shuffled[i]);
    } else {
      const fallback = NIGERIAN_BUSINESS_NAMES[i % NIGERIAN_BUSINESS_NAMES.length];
      result.push(`${fallback} #${i + 1}`);
    }
  }
  return result;
}

const stripDiacritics = (value: string) =>
  value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

const LEGACY_YORUBA_AI = [
  'taiwo', 'kehinde', 'idowu', 'alaba', 'adebayo', 'oluwatoyin', 'funmilola',
  'babatunde', 'olufemi', 'alabi', 'akanni', 'ogundipe', 'sangoyemi', 'osunbunmi',
  'olajide', 'ajayi', 'oyekunle', 'olasunkanmi', 'olaniyi', 'adewale',
];

// All server-spawned rival business crew names + legacy excluded names
export const SIMULATED_BOT_NAMES = new Set([
  ...NIGERIAN_BUSINESS_NAMES.map((name) => stripDiacritics(name)),
  ...LEGACY_YORUBA_AI,
  'viper_99', 'ghostsniper', 'kodiak_ops', 'shadow_x', 'zerotrace',
  'deadshot_pro', 'havoc_elite', 'cyberwolf', 'talon_actual', 'grimreaper_7',
  'silentecho', 'pulsefire', 'frostbite', 'novastrike', 'ironclad_9',
  'voidrunner', 'apexhunter', 'titanslayer', 'phantom_recon', 'rogueleader',
  'bulletproof', 'nightshade', 'blitzkrieg', 'crosshair', 'stormsurge',
  'alpha_one', 'echo_four', 'deltasniper', 'bravosix', 'omegaprime',
  'spectre_ops', 'neonviper', 'hawkeye_99', 'razoredge', 'darkmatter',
  'viper', 'spectre', 'phantom', 'reaper', 'nexus', 'ares', 'cortex',
  'sentinel', 'zero', 'titan', 'valkyrie', 'bastion', 'mirage', 'blitz', 'warden',
  'apex_predator', 'cyber_viper', 'bullet_storm', 'dead_eye_z', 'ghost_protocol',
  'iron_clad', 'hellhound', 'phantom_9', 'red_devil', 'shadow_reaper',
  'valkyrie_one', 'war_machine', 'kinetic_boy', 'dreadnought', 'vox_overlord',
  'red_line', 'raven_sight', 'terminal_shot', 'viper_fang', 'heavy_impact',
  'blackout', 'iron_sights', 'ghost_reaper', 'vanguard_8', 'iron_citadel',
  'cyber_valkyrie', 'omega_raven',
]);

/**
 * Checks if a given participant belongs to a rival business crew rather than a verified human account.
 * Only verified human players appear on public leaderboards.
 */
export function isBotPlayer(name?: string | null, isBotFlag?: boolean): boolean {
  if (isBotFlag) return true;
  if (!name || typeof name !== 'string') return true;

  const clean = stripDiacritics(name.trim());
  if (!clean) return true;

  if (
    clean.startsWith('bot-') ||
    clean.startsWith('bot_') ||
    clean.startsWith('[bot]') ||
    clean.startsWith('bot ') ||
    clean.startsWith('bot#') ||
    clean.startsWith('operative_')
  ) {
    return true;
  }

  if (SIMULATED_BOT_NAMES.has(clean)) {
    return true;
  }

  // Match suffixed business crew names like "Queen F Kitchen #2"
  const baseClean = clean.replace(/\s+#\d+$/, '');
  if (SIMULATED_BOT_NAMES.has(baseClean)) {
    return true;
  }

  return false;
}
