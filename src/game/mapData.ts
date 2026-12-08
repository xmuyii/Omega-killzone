import { Wall, Bush, Pickup, MapId } from '../types/game';
import { MAP_CONFIG } from './constants';

/**
 * Oyeku Killzone 0 — arenas.
 *
 * MapId values are unchanged (they're part of the shared network types), so each
 * existing id now hosts a redesigned arena. Use MAP_DISPLAY_NAMES in the UI.
 *
 * Wall ids are prefixed per arena ('omj', 'ibj', 'ojo', 'oyo'). visuals.ts reads
 * that prefix from the boundary wall to pick the terrain theme, so the renderer
 * needs no extra plumbing. Keep the prefixes if you edit the layouts.
 *
 * Every arena is built from one base quadrant (or one base arm) that is mirrored
 * or rotated, so all four sides of the map are fair by construction.
 */

type MapBundle = {
  walls: Wall[];
  bushes: Bush[];
  pickups: Pickup[];
  spawnPoints: { x: number; y: number }[];
};

export const MAP_DISPLAY_NAMES: Record<MapId, { name: string; meaning: string; blurb: string }> = {
  'cyber-complex': {
    name: 'Oyeku Meji',
    meaning: 'The Odu of night, doubled',
    blurb:
      "Ifá's divination tray laid out as a battlefield. Two columns of paired bars frame a shrine sanctum, with mud-walled compounds in the corners.",
  },
  'bunker-9': {
    name: 'Ibojì Ọba',
    meaning: "The King's Tomb",
    blurb:
      'A cross of pillared halls around a burial chamber, with four sealed vaults. Tight lanes, hard corners, drifting incense smoke.',
  },
  'neon-slums': {
    name: 'Ọjà Òkùnkùn',
    meaning: 'The Dark Market',
    blurb:
      'A night market of striped stalls and lantern light around a white-wrapped iroko tree. Adire cloth lines hide anyone who wants to disappear.',
  },
  'desert-outpost': {
    name: 'Òyó-Ilé',
    meaning: 'Old Oyo, the ruined capital',
    blurb:
      'Broken city walls and a colonnaded palace court on red laterite. Long sightlines, little cover, and savanna grass between the ruins.',
  },
};

// ---------------------------------------------------------------------------
// Geometry helpers
// ---------------------------------------------------------------------------

const W = MAP_CONFIG.width;
const H = MAP_CONFIG.height;
const CX = W / 2;
const CY = H / 2;
const THICK = 40;

interface Rect {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  type?: Wall['type'];
}

interface Spot {
  id: string;
  x: number;
  y: number;
}

const flipRect = (r: Rect, fx: boolean, fy: boolean, tag: string): Rect => ({
  ...r,
  id: `${r.id}-${tag}`,
  x: fx ? W - r.x - r.w : r.x,
  y: fy ? H - r.y - r.h : r.y,
});

/** Mirror a north-west quadrant into all four corners. */
const quadRects = (rs: Rect[]): Rect[] =>
  rs.flatMap((r) => [
    flipRect(r, false, false, 'nw'),
    flipRect(r, true, false, 'ne'),
    flipRect(r, false, true, 'sw'),
    flipRect(r, true, true, 'se'),
  ]);

/** Rotate a rectangle 90 degrees clockwise around the map centre. */
const rot90Rect = (r: Rect): Rect => {
  const dx = r.x + r.w / 2 - CX;
  const dy = r.y + r.h / 2 - CY;
  const ncx = CX - dy;
  const ncy = CY + dx;
  return { ...r, x: ncx - r.h / 2, y: ncy - r.w / 2, w: r.h, h: r.w };
};

/** Repeat one arm (e.g. the north hall) four times around the centre. */
const radialRects = (rs: Rect[]): Rect[] =>
  rs.flatMap((r) => {
    const out: Rect[] = [];
    let cur = r;
    for (let i = 0; i < 4; i++) {
      out.push({ ...cur, id: `${r.id}-${i}` });
      cur = rot90Rect(cur);
    }
    return out;
  });

const quadSpots = <T extends Spot>(items: T[]): T[] =>
  items.flatMap((o) => [
    { ...o, id: `${o.id}-nw` },
    { ...o, id: `${o.id}-ne`, x: W - o.x },
    { ...o, id: `${o.id}-sw`, y: H - o.y },
    { ...o, id: `${o.id}-se`, x: W - o.x, y: H - o.y },
  ]);

const radialSpots = <T extends Spot>(items: T[]): T[] =>
  items.flatMap((o) => {
    const out: T[] = [];
    let x = o.x;
    let y = o.y;
    for (let i = 0; i < 4; i++) {
      out.push({ ...o, id: `${o.id}-${i}`, x, y });
      const nx = CX - (y - CY);
      const ny = CY + (x - CX);
      x = nx;
      y = ny;
    }
    return out;
  });

const frame = (p: string): Wall[] => [
  { id: `${p}-b-top`, x: 0, y: 0, width: W, height: THICK, type: 'wall' },
  { id: `${p}-b-bottom`, x: 0, y: H - THICK, width: W, height: THICK, type: 'wall' },
  { id: `${p}-b-left`, x: 0, y: 0, width: THICK, height: H, type: 'wall' },
  { id: `${p}-b-right`, x: W - THICK, y: 0, width: THICK, height: H, type: 'wall' },
];

const toWalls = (p: string, rs: Rect[]): Wall[] => [
  ...frame(p),
  ...rs.map(
    (r): Wall => ({
      id: `${p}-${r.id}`,
      x: Math.round(r.x),
      y: Math.round(r.y),
      width: Math.round(r.w),
      height: Math.round(r.h),
      type: r.type ?? 'wall',
    })
  ),
];

const bush = (id: string, x: number, y: number, radius: number): Bush => ({ id, x, y, radius });
const pickup = (id: string, type: Pickup['type'], x: number, y: number, amount: number): Pickup => ({
  id,
  type,
  x,
  y,
  amount,
});

/** A walled courtyard in the north-west corner. Doors face east and south; quadRects mirrors it. */
const compoundNW = (id: string, x0: number, y0: number, s: number, door = 130): Rect[] => {
  const seg = (s - door) / 2;
  const t = 32;
  return [
    { id: `${id}-t`, x: x0, y: y0, w: s, h: t },
    { id: `${id}-l`, x: x0, y: y0, w: t, h: s },
    { id: `${id}-r1`, x: x0 + s - t, y: y0, w: t, h: seg },
    { id: `${id}-r2`, x: x0 + s - t, y: y0 + s - seg, w: t, h: seg },
    { id: `${id}-b1`, x: x0, y: y0 + s - t, w: seg, h: t },
    { id: `${id}-b2`, x: x0 + s - seg, y: y0 + s - t, w: seg, h: t },
  ];
};

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

export function generateMap(mapId: MapId = 'cyber-complex'): MapBundle {
  switch (mapId) {
    case 'bunker-9':
      return generateIbojiObaMap();
    case 'neon-slums':
      return generateOjaOkunkunMap();
    case 'desert-outpost':
      return generateOyoIleMap();
    case 'cyber-complex':
    default:
      return generateDefaultMap();
  }
}

// ---------------------------------------------------------------------------
// 1. OYEKU MEJI (cyber-complex) — the divination tray
//    Two columns of four "II" marks (the Oyeku Meji signature) flank a sanctum
//    ring of eight posts. Esu shrines guard the four lane mouths.
// ---------------------------------------------------------------------------
export function generateDefaultMap(): MapBundle {
  const p = 'omj';
  const rects: Rect[] = [];

  // Ile Ifa sanctum: eight carved posts, gates open to N/E/S/W
  for (let i = 0; i < 8; i++) {
    const a = Math.PI / 8 + (i * Math.PI) / 4;
    rects.push({
      id: `post-${i}`,
      x: CX + Math.cos(a) * 250 - 27,
      y: CY + Math.sin(a) * 250 - 27,
      w: 54,
      h: 54,
      type: 'pillar',
    });
  }
  rects.push({ id: 'altar-a', x: CX - 130, y: CY - 30, w: 60, h: 60, type: 'crate' });
  rects.push({ id: 'altar-b', x: CX + 70, y: CY - 30, w: 60, h: 60, type: 'crate' });

  // The Odu: 2 columns x 4 rows of paired bars, with a 80px slot between each pair
  const barW = 34;
  const barH = 200;
  const slot = 80;
  const rows = [-540, -180, 180, 540];
  ([-640, 640] as const).forEach((xs) => {
    const side = xs < 0 ? 'l' : 'r';
    rows.forEach((dy, r) => {
      const left = CX + xs - (barW * 2 + slot) / 2;
      const top = CY + dy - barH / 2;
      rects.push({ id: `odu-${side}${r}a`, x: left, y: top, w: barW, h: barH });
      rects.push({ id: `odu-${side}${r}b`, x: left + barW + slot, y: top, w: barW, h: barH });
    });
  });

  // Mud-walled compounds in each corner
  rects.push(...quadRects(compoundNW('cmp', 200, 200, 380)));
  rects.push(...quadRects([
    { id: 'pot-a', x: 260, y: 260, w: 64, h: 64, type: 'crate' },
    { id: 'pot-b', x: 260, y: 334, w: 50, h: 50, type: 'crate' },
  ]));

  // Esu shrines at the four lane mouths
  rects.push(...radialRects([{ id: 'esu', x: CX - 25, y: 500, w: 50, h: 50, type: 'pillar' }]));

  const bushes: Bush[] = [
    bush('ewe-l', CX - 640, CY, 70),
    bush('ewe-r', CX + 640, CY, 70),
    bush('ewe-n', CX, CY - 640, 65),
    bush('ewe-s', CX, CY + 640, 65),
    bush('ewe-nw', CX - 380, CY - 380, 65),
    bush('ewe-ne', CX + 380, CY - 380, 65),
    bush('ewe-sw', CX - 380, CY + 380, 65),
    bush('ewe-se', CX + 380, CY + 380, 65),
  ];

  const pickups: Pickup[] = [
    pickup('p-core', 'damage_boost', CX, CY, 1),
    pickup('p-sanct-n', 'ammo', CX, CY - 150, 50),
    pickup('p-sanct-s', 'ammo', CX, CY + 150, 50),
    pickup('p-turret', 'turret', CX - 175, CY, 1),
    pickup('p-grenade', 'grenade', CX + 175, CY, 2),
    pickup('p-odu-l', 'speed_boost', CX - 640, CY, 1),
    pickup('p-odu-r', 'speed_boost', CX + 640, CY, 1),
    ...quadSpots([pickup('p-hp', 'health', 440, 440, 400)]),
    ...radialSpots([pickup('p-armor', 'armor', CX, 760, 350)]),
    ...quadSpots([pickup('p-ammo', 'ammo', 500, 690, 40)]),
  ];

  const spawnPoints = [
    { x: 140, y: 140 },
    { x: W - 140, y: 140 },
    { x: 140, y: H - 140 },
    { x: W - 140, y: H - 140 },
    { x: CX, y: 180 },
    { x: CX, y: H - 180 },
    { x: 180, y: CY },
    { x: W - 180, y: CY },
  ];

  return { walls: toWalls(p, rects), bushes, pickups, spawnPoints };
}

// ---------------------------------------------------------------------------
// 2. IBOJI OBA (bunker-9) — the king's tomb
//    A cross of colonnaded halls around a burial chamber. Four vaults sit in the
//    corners, each opening onto a hall through a doorway.
// ---------------------------------------------------------------------------
function generateIbojiObaMap(): MapBundle {
  const p = 'ibj';
  const rects: Rect[] = [];

  // Burial chamber: 560 square, 170 door on each side (north pair, rotated 4x)
  rects.push(
    ...radialRects([
      { id: 'cham-a', x: CX - 280, y: CY - 280, w: 195, h: 32 },
      { id: 'cham-b', x: CX + 85, y: CY - 280, w: 195, h: 32 },
    ])
  );
  // Four sarcophagus pillars inside the chamber
  rects.push({ id: 'cham-p1', x: CX - 132, y: CY - 132, w: 44, h: 44, type: 'pillar' });
  rects.push({ id: 'cham-p2', x: CX + 88, y: CY - 132, w: 44, h: 44, type: 'pillar' });
  rects.push({ id: 'cham-p3', x: CX - 132, y: CY + 88, w: 44, h: 44, type: 'pillar' });
  rects.push({ id: 'cham-p4', x: CX + 88, y: CY + 88, w: 44, h: 44, type: 'pillar' });

  // Hall walls (north arm). Each side has a doorway at y 590..740 into the vaults.
  rects.push(
    ...radialRects([
      { id: 'hall-la', x: CX - 226, y: 360, w: 36, h: 230 },
      { id: 'hall-lb', x: CX - 226, y: 740, w: 36, h: 260 },
      { id: 'hall-ra', x: CX + 190, y: 360, w: 36, h: 230 },
      { id: 'hall-rb', x: CX + 190, y: 740, w: 36, h: 260 },
    ])
  );
  // Hall colonnade, staggered, with a 124px lane down the middle
  rects.push(
    ...radialRects([
      { id: 'col-a', x: CX - 112, y: 420, w: 50, h: 50, type: 'pillar' },
      { id: 'col-b', x: CX + 62, y: 520, w: 50, h: 50, type: 'pillar' },
      { id: 'col-c', x: CX - 112, y: 620, w: 50, h: 50, type: 'pillar' },
      { id: 'col-d', x: CX + 62, y: 720, w: 50, h: 50, type: 'pillar' },
      { id: 'col-e', x: CX - 112, y: 820, w: 50, h: 50, type: 'pillar' },
    ])
  );

  // Vaults (north-west base, rotated into the other three corners)
  rects.push(
    ...radialRects([
      { id: 'vault-t', x: 300, y: 340, w: 620, h: 32 },
      { id: 'vault-l', x: 300, y: 340, w: 32, h: 520 },
      { id: 'vault-b', x: 300, y: 828, w: 620, h: 32 },
      { id: 'vault-r1', x: 888, y: 340, w: 32, h: 250 },
      { id: 'vault-r2', x: 888, y: 740, w: 32, h: 120 },
      { id: 'sarc-a', x: 380, y: 420, w: 110, h: 60, type: 'crate' },
      { id: 'sarc-b', x: 380, y: 740, w: 110, h: 60, type: 'crate' },
      { id: 'vault-p', x: 580, y: 570, w: 50, h: 50, type: 'pillar' },
    ])
  );

  const bushes: Bush[] = [
    bush('smoke-nw', CX - 330, CY - 330, 65),
    bush('smoke-ne', CX + 330, CY - 330, 65),
    bush('smoke-sw', CX - 330, CY + 330, 65),
    bush('smoke-se', CX + 330, CY + 330, 65),
    ...radialSpots([bush('smoke-vault', 440, 590, 55)]),
  ];

  const pickups: Pickup[] = [
    pickup('p-core', 'damage_boost', CX, CY, 1),
    pickup('p-cham-n', 'ammo', CX, CY - 190, 50),
    pickup('p-cham-s', 'ammo', CX, CY + 190, 50),
    pickup('p-turret', 'turret', CX - 190, CY, 1),
    pickup('p-grenade', 'grenade', CX + 190, CY, 2),
    ...radialSpots([pickup('p-vault-armor', 'armor', 700, 600, 400)]),
    ...radialSpots([pickup('p-hall-hp', 'health', CX, 600, 450)]),
    ...radialSpots([pickup('p-vault-ammo', 'ammo', 780, 450, 50)]),
  ];

  const spawnPoints = [
    { x: 220, y: 220 },
    { x: W - 220, y: 220 },
    { x: 220, y: H - 220 },
    { x: W - 220, y: H - 220 },
    { x: CX, y: 220 },
    { x: CX, y: H - 220 },
    { x: 220, y: CY },
    { x: W - 220, y: CY },
  ];

  return { walls: toWalls(p, rects), bushes, pickups, spawnPoints };
}

// ---------------------------------------------------------------------------
// 3. OJA OKUNKUN (neon-slums) — the dark market
//    Stalls in clustered rows, two wide avenues crossing at a plaza, and a big
//    iroko tree in the middle. Lamp posts mark the intersections.
// ---------------------------------------------------------------------------
function generateOjaOkunkunMap(): MapBundle {
  const p = 'ojo';
  const rects: Rect[] = [];

  rects.push(
    ...quadRects([
      { id: 'stall-1', x: 340, y: 340, w: 150, h: 84 },
      { id: 'stall-2', x: 560, y: 340, w: 150, h: 84 },
      { id: 'stall-3', x: 340, y: 560, w: 84, h: 150 },
      { id: 'stall-4', x: 780, y: 420, w: 84, h: 180 },
      { id: 'stall-5', x: 560, y: 560, w: 150, h: 84 },
      { id: 'stall-6', x: 760, y: 720, w: 150, h: 84 },
      { id: 'stall-7', x: 360, y: 840, w: 150, h: 84 },
      { id: 'stall-ave-ns', x: CX - 240, y: 420, w: 84, h: 260 },
      { id: 'stall-ave-ew', x: 420, y: CY - 240, w: 260, h: 84 },
      { id: 'bale-1', x: 640, y: 440, w: 70, h: 70, type: 'crate' },
      { id: 'bale-2', x: 920, y: 520, w: 64, h: 64, type: 'crate' },
      { id: 'bale-3', x: 960, y: 1000, w: 70, h: 70, type: 'crate' },
      { id: 'bale-plaza', x: CX - 210, y: CY - 210, w: 60, h: 60, type: 'crate' },
      { id: 'lamp', x: 838, y: 838, w: 44, h: 44, type: 'pillar' },
    ])
  );
  // The iroko, wrapped in white cloth, at the heart of the plaza
  rects.push({ id: 'iroko', x: CX - 48, y: CY - 48, w: 96, h: 96, type: 'pillar' });

  const bushes: Bush[] = [
    ...quadSpots([bush('adire-a', 480, 490, 60), bush('adire-b', 960, 700, 70)]),
    bush('adire-n', CX, CY - 330, 65),
    bush('adire-s', CX, CY + 330, 65),
  ];

  const pickups: Pickup[] = [
    pickup('p-speed', 'speed_boost', CX, CY - 110, 1),
    pickup('p-core', 'damage_boost', CX, CY + 110, 1),
    pickup('p-turret', 'turret', CX - 110, CY, 1),
    pickup('p-grenade', 'grenade', CX + 110, CY, 2),
    ...quadSpots([pickup('p-hp', 'health', 470, 650, 350)]),
    ...quadSpots([pickup('p-ammo', 'ammo', 745, 650, 40)]),
    ...quadSpots([pickup('p-armor', 'armor', 980, 900, 300)]),
  ];

  const spawnPoints = [
    { x: 240, y: 240 },
    { x: W - 240, y: 240 },
    { x: 240, y: H - 240 },
    { x: W - 240, y: H - 240 },
    { x: CX, y: 200 },
    { x: CX, y: H - 200 },
    { x: 200, y: CY },
    { x: W - 200, y: CY },
  ];

  return { walls: toWalls(p, rects), bushes, pickups, spawnPoints };
}

// ---------------------------------------------------------------------------
// 4. OYO-ILE (desert-outpost) — old Oyo
//    A broken square of city wall with gates at the four compass points, a
//    colonnaded palace court and throne dais in the middle, ruined granaries
//    in the diagonals. Wide open ground outside the wall for long shots.
// ---------------------------------------------------------------------------
function generateOyoIleMap(): MapBundle {
  const p = 'oyo';
  const rects: Rect[] = [];

  // City wall: north side is two segments with a 260px gate; rotated for the other three
  rects.push(
    ...radialRects([
      { id: 'cwall-a', x: CX - 680, y: CY - 880, w: 550, h: 36 },
      { id: 'cwall-b', x: CX + 130, y: CY - 880, w: 550, h: 36 },
    ])
  );

  // Palace court colonnade (12 columns) and throne dais
  const cols = [
    [-200, -200], [-70, -200], [70, -200], [200, -200],
    [-200, 200], [-70, 200], [70, 200], [200, 200],
    [-200, -70], [-200, 70], [200, -70], [200, 70],
  ];
  cols.forEach(([dx, dy], i) => {
    rects.push({ id: `col-${i}`, x: CX + dx - 22, y: CY + dy - 22, w: 44, h: 44, type: 'pillar' });
  });
  rects.push({ id: 'throne', x: CX - 70, y: CY - 170, w: 140, h: 60, type: 'crate' });

  // Ruined granaries in the diagonals (north-west base, rotated)
  rects.push(
    ...radialRects([
      { id: 'ruin-a', x: 560, y: 720, w: 200, h: 36 },
      { id: 'ruin-b', x: 560, y: 720, w: 36, h: 160 },
      { id: 'granary', x: 700, y: 800, w: 70, h: 70, type: 'crate' },
      { id: 'stump', x: 850, y: 640, w: 50, h: 50, type: 'pillar' },
    ])
  );
  // Lone cover outside each gate
  rects.push(...radialRects([{ id: 'gate-block', x: CX - 60, y: 232, w: 120, h: 56, type: 'crate' }]));

  const bushes: Bush[] = [
    bush('grass-w', 370, CY, 85),
    bush('grass-e', W - 370, CY, 85),
    bush('grass-n', CX, 370, 85),
    bush('grass-s', CX, H - 370, 85),
    bush('grass-nw', CX - 350, CY - 350, 65),
    bush('grass-ne', CX + 350, CY - 350, 65),
    bush('grass-sw', CX - 350, CY + 350, 65),
    bush('grass-se', CX + 350, CY + 350, 65),
  ];

  const pickups: Pickup[] = [
    pickup('p-core', 'damage_boost', CX, CY, 1),
    ...quadSpots([pickup('p-hp', 'health', 350, 350, 400)]),
    pickup('p-ammo-w', 'ammo', CX - 450, CY, 45),
    pickup('p-ammo-e', 'ammo', CX + 450, CY, 45),
    pickup('p-armor-n', 'armor', CX, CY - 400, 350),
    pickup('p-armor-s', 'armor', CX, CY + 400, 350),
    pickup('p-turret', 'turret', CX - 120, CY - 120, 1),
    pickup('p-grenade', 'grenade', CX + 120, CY + 120, 2),
  ];

  const spawnPoints = [
    { x: 220, y: 220 },
    { x: W - 220, y: 220 },
    { x: 220, y: H - 220 },
    { x: W - 220, y: H - 220 },
    { x: CX, y: 200 },
    { x: CX, y: H - 200 },
    { x: 200, y: CY },
    { x: W - 200, y: CY },
  ];

  return { walls: toWalls(p, rects), bushes, pickups, spawnPoints };
}