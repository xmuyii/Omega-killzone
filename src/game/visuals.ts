import type { Bush, CaptureZone, CompanionUnit, HeroId, SearchDestroyState, TeamId, Wall } from '../types/game';
import { MAP_CONFIG } from './constants';
import { skinArchetypeForHero, type SkinArchetype } from './progression';

/**
 * Terrain themes and top-down operatives for Oyeku Killzone 0.
 * Pure canvas drawing, no state. canvasRenderer calls into this file.
 */

const TAU = Math.PI * 2;

// ---------------------------------------------------------------------------
// Themes
// ---------------------------------------------------------------------------

export type ThemeId = 'omj' | 'ibj' | 'ojo' | 'oyo';

/** mapData.ts prefixes every wall id with the arena code; read it off the first wall. */
export function detectTheme(walls: Wall[]): ThemeId {
  const prefix = walls.length ? walls[0].id.split('-')[0] : '';
  return prefix === 'ibj' || prefix === 'ojo' || prefix === 'oyo' ? prefix : 'omj';
}

interface Palette {
  floor: string;
  wall: string;
  wallTop: string;
  edge: string;
  accent: string;
}

const PALETTE: Record<ThemeId, Palette> = {
  omj: { floor: '#24160d', wall: '#5a3d2a', wallTop: '#8a6446', edge: '#2a1a10', accent: '#d9b26a' },
  ibj: { floor: '#0e1118', wall: '#2b303c', wallTop: '#505769', edge: '#0a0c12', accent: '#7aa2ff' },
  ojo: { floor: '#17101f', wall: '#3a2a22', wallTop: '#6b4e3d', edge: '#0d0810', accent: '#f59e0b' },
  oyo: { floor: '#4a2616', wall: '#8a5a3c', wallTop: '#c18a5a', edge: '#2b150c', accent: '#e8b36a' },
};

/** Cheap deterministic noise in [0,1). Keeps textures stable between frames. */
const hash = (x: number, y: number): number => {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
};

// ---------------------------------------------------------------------------
// Floors
// ---------------------------------------------------------------------------

export function drawThemedFloor(
  ctx: CanvasRenderingContext2D,
  theme: ThemeId,
  camX: number,
  camY: number,
  sw: number,
  sh: number
) {
  const W = MAP_CONFIG.width;
  const H = MAP_CONFIG.height;
  ctx.fillStyle = PALETTE[theme].floor;
  ctx.fillRect(camX - 10, camY - 10, sw + 20, sh + 20);

  const x0 = Math.max(0, camX);
  const x1 = Math.min(W, camX + sw);
  const y0 = Math.max(0, camY);
  const y1 = Math.min(H, camY + sh);
  if (x1 <= x0 || y1 <= y0) return;

  ctx.save();
  ctx.beginPath();
  ctx.rect(x0, y0, x1 - x0, y1 - y0);
  ctx.clip();
  if (theme === 'omj') floorWood(ctx, x0, y0, x1, y1);
  else if (theme === 'ibj') floorStone(ctx, x0, y0, x1, y1);
  else if (theme === 'ojo') floorMarket(ctx, x0, y0, x1, y1);
  else floorLaterite(ctx, x0, y0, x1, y1);
  ctx.restore();
}

/** Eight-bar Odu mark in divination dust. Oyeku Meji is every bar doubled: II II over four rows. */
function drawOduMark(ctx: CanvasRenderingContext2D, cx: number, cy: number, unit: number, color: string, alpha: number) {
  ctx.save();
  ctx.fillStyle = color;
  ctx.globalAlpha = alpha;
  for (const col of [-1, 1]) {
    for (let row = 0; row < 4; row++) {
      const x = cx + col * unit * 1.7;
      const y = cy + (row - 1.5) * unit * 1.6;
      ctx.fillRect(x - unit * 0.5, y - unit * 0.45, unit * 0.3, unit * 0.9);
      ctx.fillRect(x + unit * 0.2, y - unit * 0.45, unit * 0.3, unit * 0.9);
    }
  }
  ctx.restore();
}

function floorWood(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number) {
  const plank = 100;
  for (let y = Math.floor(y0 / plank) * plank; y < y1; y += plank) {
    const row = y / plank;
    ctx.fillStyle = hash(row, 1) > 0.5 ? `rgba(255,200,140,${0.025 + hash(row, 2) * 0.04})` : `rgba(0,0,0,${0.05 + hash(row, 3) * 0.08})`;
    ctx.fillRect(x0, y, x1 - x0, plank);

    ctx.strokeStyle = 'rgba(255,210,150,0.05)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let g = 1; g < 4; g++) {
      const gy = y + g * 22 + hash(row, g + 10) * 6;
      ctx.moveTo(x0, gy);
      ctx.lineTo(x1, gy);
    }
    ctx.stroke();

    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(x0, y, x1 - x0, 2);
    const off = hash(row, 9) * 400;
    for (let x = Math.floor((x0 - off) / 400) * 400 + off; x < x1; x += 400) {
      ctx.fillRect(x, y, 2, plank);
    }
  }

  const cx = MAP_CONFIG.width / 2;
  const cy = MAP_CONFIG.height / 2;
  if (cx > x0 - 300 && cx < x1 + 300 && cy > y0 - 300 && cy < y1 + 300) {
    ctx.strokeStyle = 'rgba(217,178,106,0.28)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy, 205, 0, TAU);
    ctx.stroke();
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(cx, cy, 190, 0, TAU);
    ctx.stroke();
    drawOduMark(ctx, cx, cy, 20, '#d9b26a', 0.16);
  }
}

function floorStone(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number) {
  const sw = 160;
  const sh = 100;
  ctx.strokeStyle = 'rgba(0,0,0,0.65)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let y = Math.floor(y0 / sh) * sh; y < y1; y += sh) {
    const off = (Math.round(y / sh) % 2) * (sw / 2);
    for (let x = Math.floor((x0 - off) / sw) * sw + off; x < x1; x += sw) {
      ctx.fillStyle = `rgba(160,180,255,${hash(x, y) * 0.035})`;
      ctx.fillRect(x + 1, y + 1, sw - 2, sh - 2);
      ctx.moveTo(x, y);
      ctx.lineTo(x, y + sh);
    }
    ctx.moveTo(x0, y);
    ctx.lineTo(x1, y);
  }
  ctx.stroke();

  const cx = MAP_CONFIG.width / 2;
  const cy = MAP_CONFIG.height / 2;
  if (cx > x0 - 300 && cx < x1 + 300 && cy > y0 - 300 && cy < y1 + 300) {
    ctx.strokeStyle = 'rgba(122,162,255,0.22)';
    ctx.lineWidth = 2;
    for (const r of [190, 110]) {
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, TAU);
      ctx.stroke();
    }
    drawOduMark(ctx, cx, cy, 12, '#7aa2ff', 0.14);
  }
}

function floorMarket(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number) {
  // Adire-style indigo cloth motifs stamped into the packed earth
  const cell = 220;
  ctx.lineWidth = 2;
  for (let y = Math.floor(y0 / cell) * cell; y < y1; y += cell) {
    for (let x = Math.floor(x0 / cell) * cell; x < x1; x += cell) {
      const h = hash(x, y);
      const mx = x + cell / 2;
      const my = y + cell / 2;
      ctx.strokeStyle = `rgba(129,140,248,${0.06 + h * 0.06})`;
      ctx.fillStyle = ctx.strokeStyle;
      if (h < 0.5) {
        for (const r of [34, 22, 10]) {
          ctx.beginPath();
          ctx.arc(mx, my, r, 0, TAU);
          ctx.stroke();
        }
        for (const [dx, dy] of [[52, 0], [-52, 0], [0, 52], [0, -52]]) {
          ctx.beginPath();
          ctx.arc(mx + dx, my + dy, 3.5, 0, TAU);
          ctx.fill();
        }
      } else {
        ctx.beginPath();
        ctx.moveTo(mx, my - 40);
        ctx.lineTo(mx + 40, my);
        ctx.lineTo(mx, my + 40);
        ctx.lineTo(mx - 40, my);
        ctx.closePath();
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(mx, my - 20);
        ctx.lineTo(mx + 20, my);
        ctx.lineTo(mx, my + 20);
        ctx.lineTo(mx - 20, my);
        ctx.closePath();
        ctx.stroke();
      }
    }
  }
  // Trampled-earth patches
  for (let y = Math.floor(y0 / 300) * 300; y < y1; y += 300) {
    for (let x = Math.floor(x0 / 300) * 300; x < x1; x += 300) {
      ctx.fillStyle = `rgba(0,0,0,${0.08 + hash(y, x) * 0.1})`;
      ctx.beginPath();
      ctx.ellipse(x + 150 + hash(x, 1) * 80 - 40, y + 150, 90, 55, hash(x, y) * 3, 0, TAU);
      ctx.fill();
    }
  }
}

function floorLaterite(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number) {
  for (let y = Math.floor(y0 / 300) * 300; y < y1; y += 300) {
    for (let x = Math.floor(x0 / 300) * 300; x < x1; x += 300) {
      ctx.fillStyle = hash(x, y) > 0.5 ? 'rgba(180,90,50,0.035)' : 'rgba(40,15,8,0.05)';
      ctx.beginPath();
      ctx.ellipse(x + 150, y + 150, 170, 120, hash(y, x) * 3, 0, TAU);
      ctx.fill();
    }
  }
  const cell = 48;
  for (let y = Math.floor(y0 / cell) * cell; y < y1; y += cell) {
    for (let x = Math.floor(x0 / cell) * cell; x < x1; x += cell) {
      const h = hash(x, y);
      if (h > 0.82) {
        ctx.fillStyle = 'rgba(255,190,130,0.09)';
        ctx.fillRect(x + h * 30, y + hash(y, x) * 30, 3, 3);
      } else if (h < 0.05) {
        ctx.strokeStyle = 'rgba(20,6,2,0.3)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(x, y + 20);
        ctx.lineTo(x + 14, y + 26);
        ctx.lineTo(x + 24, y + 18);
        ctx.lineTo(x + 40, y + 28);
        ctx.stroke();
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Walls, crates, pillars
// ---------------------------------------------------------------------------

export function drawThemedWall(ctx: CanvasRenderingContext2D, theme: ThemeId, w: Wall) {
  const { x, y, width, height } = w;

  // Ground shadow gives every prop some weight
  ctx.fillStyle = 'rgba(0,0,0,0.38)';
  if (w.type === 'pillar') {
    ctx.beginPath();
    ctx.ellipse(x + width / 2 + 4, y + height / 2 + 6, width / 2, height / 2, 0, 0, TAU);
    ctx.fill();
  } else {
    ctx.fillRect(x + 5, y + 7, width, height);
  }

  if (w.type === 'crate') drawCrate(ctx, theme, w);
  else if (w.type === 'pillar') drawPillar(ctx, theme, w);
  else drawSolidWall(ctx, theme, w);
}

function drawSolidWall(ctx: CanvasRenderingContext2D, theme: ThemeId, w: Wall) {
  const { x, y, width, height, id } = w;
  const pal = PALETTE[theme];
  const horizontal = width >= height;

  if (theme === 'ojo' && id.includes('stall')) return drawStall(ctx, w, horizontal);
  if (theme === 'omj' && id.includes('-odu-')) return drawOduBar(ctx, w);

  const g = horizontal ? ctx.createLinearGradient(0, y, 0, y + height) : ctx.createLinearGradient(x, 0, x + width, 0);
  g.addColorStop(0, pal.wallTop);
  g.addColorStop(0.3, pal.wall);
  g.addColorStop(1, pal.edge);
  ctx.fillStyle = g;
  ctx.fillRect(x, y, width, height);

  // Courses / seams along the long axis
  const step = theme === 'ibj' ? 44 : theme === 'ojo' ? 18 : 30;
  const len = horizontal ? width : height;
  ctx.strokeStyle = 'rgba(0,0,0,0.32)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  const stagger = hash(x, y) * step;
  for (let t = stagger; t < len; t += step) {
    if (horizontal) {
      ctx.moveTo(x + t, y + 3);
      ctx.lineTo(x + t, y + height - 1);
    } else {
      ctx.moveTo(x + 3, y + t);
      ctx.lineTo(x + width - 1, y + t);
    }
  }
  ctx.stroke();

  if (theme === 'ojo') {
    // Corrugated fence ribs
    ctx.strokeStyle = 'rgba(255,255,255,0.05)';
    ctx.beginPath();
    for (let t = 4; t < len; t += 9) {
      if (horizontal) {
        ctx.moveTo(x + t, y);
        ctx.lineTo(x + t, y + height);
      } else {
        ctx.moveTo(x, y + t);
        ctx.lineTo(x + width, y + t);
      }
    }
    ctx.stroke();
  } else if (theme === 'oyo') {
    // Crumbling top edge
    ctx.fillStyle = pal.floor;
    for (let t = 6; t < len - 6; t += 22) {
      if (hash(x + t, y) > 0.55) {
        const s = 4 + hash(y, x + t) * 7;
        if (horizontal) ctx.fillRect(x + t, y, s, 3 + s * 0.4);
        else ctx.fillRect(x, y + t, 3 + s * 0.4, s);
      }
    }
  } else if (theme === 'ibj') {
    ctx.strokeStyle = 'rgba(122,162,255,0.22)';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(x + 0.5, y + 0.5, width - 1, height - 1);
  }

  // Lit edge
  ctx.fillStyle = 'rgba(255,255,255,0.10)';
  if (horizontal) ctx.fillRect(x, y, width, 2.5);
  else ctx.fillRect(x, y, 2.5, height);
  ctx.strokeStyle = pal.edge;
  ctx.lineWidth = 1.5;
  ctx.strokeRect(x, y, width, height);
}

const STALL_STRIPES = ['#312e81', '#d97706', '#be123c', '#e7e5e4'];

function drawStall(ctx: CanvasRenderingContext2D, w: Wall, horizontal: boolean) {
  const { x, y, width, height } = w;
  ctx.fillStyle = '#2b1d16';
  ctx.fillRect(x, y, width, height);

  const step = 14;
  const len = horizontal ? width : height;
  const seed = Math.floor(hash(x, y) * 4);
  for (let i = 0; i * step < len; i++) {
    ctx.fillStyle = STALL_STRIPES[(i + seed) % 4];
    const size = Math.min(step, len - i * step);
    if (horizontal) ctx.fillRect(x + i * step, y, size, height);
    else ctx.fillRect(x, y + i * step, width, size);
  }

  const shade = horizontal ? ctx.createLinearGradient(0, y, 0, y + height) : ctx.createLinearGradient(x, 0, x + width, 0);
  shade.addColorStop(0, 'rgba(255,255,255,0.14)');
  shade.addColorStop(1, 'rgba(0,0,0,0.38)');
  ctx.fillStyle = shade;
  ctx.fillRect(x, y, width, height);

  const ends: [number, number][] = horizontal
    ? [[x + 8, y + height / 2], [x + width - 8, y + height / 2]]
    : [[x + width / 2, y + 8], [x + width / 2, y + height - 8]];
  for (const [lx, ly] of ends) {
    const glow = ctx.createRadialGradient(lx, ly, 1, lx, ly, 80);
    glow.addColorStop(0, 'rgba(251,191,36,0.34)');
    glow.addColorStop(1, 'rgba(251,191,36,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(lx, ly, 80, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#fde68a';
    ctx.beginPath();
    ctx.arc(lx, ly, 3, 0, TAU);
    ctx.fill();
  }
  ctx.strokeStyle = '#0d0810';
  ctx.lineWidth = 2;
  ctx.strokeRect(x, y, width, height);
}

function drawOduBar(ctx: CanvasRenderingContext2D, w: Wall) {
  const { x, y, width, height } = w;
  const g = ctx.createLinearGradient(x, 0, x + width, 0);
  g.addColorStop(0, '#2b1b11');
  g.addColorStop(0.5, '#150d08');
  g.addColorStop(1, '#0d0805');
  ctx.fillStyle = g;
  ctx.fillRect(x, y, width, height);

  // Divination dust packed into a carved groove
  ctx.fillStyle = 'rgba(217,178,106,0.85)';
  ctx.fillRect(x + width / 2 - 2, y + 16, 4, height - 32);
  ctx.fillStyle = 'rgba(217,178,106,0.35)';
  for (let t = 30; t < height - 24; t += 26) ctx.fillRect(x + width / 2 - 7, y + t, 14, 1.5);

  ctx.fillStyle = '#b8863b';
  ctx.fillRect(x, y, width, 8);
  ctx.fillRect(x, y + height - 8, width, 8);
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  ctx.fillRect(x, y, 2, height);
  ctx.strokeStyle = '#0a0603';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(x, y, width, height);
}

function drawCrate(ctx: CanvasRenderingContext2D, theme: ThemeId, w: Wall) {
  const { x, y, width, height, id } = w;
  const pal = PALETTE[theme];

  if (theme === 'oyo' && id.includes('throne')) {
    ctx.fillStyle = '#4a2a16';
    ctx.fillRect(x, y, width, height);
    ctx.fillStyle = '#a8702f';
    ctx.fillRect(x + 6, y + 6, width - 12, height - 12);
    ctx.fillStyle = '#9f1239';
    ctx.fillRect(x + 16, y + 14, width - 32, height - 28);
    ctx.strokeStyle = '#f2c46a';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x + 16, y + 14, width - 32, height - 28);
    ctx.strokeStyle = '#2b150c';
    ctx.lineWidth = 2;
    ctx.strokeRect(x, y, width, height);
    return;
  }

  if (theme === 'omj') {
    const g = ctx.createLinearGradient(x, y, x + width, y + height);
    g.addColorStop(0, '#6b4528');
    g.addColorStop(1, '#3b2415');
    ctx.fillStyle = g;
    ctx.fillRect(x, y, width, height);
    ctx.fillStyle = '#b8863b';
    const horizontal = width >= height;
    for (const f of [0.22, 0.78]) {
      if (horizontal) ctx.fillRect(x + width * f - 3, y, 6, height);
      else ctx.fillRect(x, y + height * f - 3, width, 6);
    }
    ctx.fillStyle = '#e7c27a';
    for (const f of [0.22, 0.78]) {
      for (const s of [0.2, 0.8]) {
        const sx = horizontal ? x + width * f : x + width * s;
        const sy = horizontal ? y + height * s : y + height * f;
        ctx.beginPath();
        ctx.arc(sx, sy, 1.6, 0, TAU);
        ctx.fill();
      }
    }
  } else if (theme === 'ibj') {
    ctx.fillStyle = '#3a4050';
    ctx.fillRect(x, y, width, height);
    ctx.fillStyle = '#4d556a';
    ctx.fillRect(x + 5, y + 5, width - 10, height - 10);
    ctx.strokeStyle = '#1a1d27';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x + 5, y + 5, width - 10, height - 10);
    const lx = width >= height ? x + width * 0.25 : x + width / 2;
    const ly = width >= height ? y + height / 2 : y + height * 0.25;
    const glow = ctx.createRadialGradient(lx, ly, 0, lx, ly, 12);
    glow.addColorStop(0, 'rgba(122,162,255,0.7)');
    glow.addColorStop(1, 'rgba(122,162,255,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(lx, ly, 12, 0, TAU);
    ctx.fill();
  } else if (theme === 'ojo') {
    const c = ['#4338ca', '#b45309', '#9f1239', '#0f766e'][Math.floor(hash(x, y) * 4)];
    ctx.fillStyle = c;
    ctx.fillRect(x, y, width, height);
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let t = 8; t < Math.max(width, height); t += 12) {
      ctx.moveTo(x + Math.min(t, width), y + Math.max(0, t - width));
      ctx.lineTo(x + Math.max(0, t - height), y + Math.min(t, height));
    }
    ctx.stroke();
    ctx.strokeStyle = 'rgba(30,15,5,0.7)';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(x + width * 0.3, y, 0.1, height);
    ctx.strokeRect(x, y + height * 0.5, width, 0.1);
  } else {
    ctx.fillStyle = '#a06f48';
    ctx.fillRect(x, y, width, height);
    ctx.strokeStyle = 'rgba(40,20,10,0.5)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(x + width * 0.2, y);
    ctx.lineTo(x + width * 0.35, y + height * 0.5);
    ctx.lineTo(x + width * 0.28, y + height);
    ctx.moveTo(x, y + height * 0.55);
    ctx.lineTo(x + width, y + height * 0.5);
    ctx.stroke();
  }

  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  ctx.fillRect(x, y, width, 2.5);
  ctx.strokeStyle = pal.edge;
  ctx.lineWidth = 2;
  ctx.strokeRect(x, y, width, height);
}

function drawPillar(ctx: CanvasRenderingContext2D, theme: ThemeId, w: Wall) {
  const { x, y, width, height, id } = w;
  const cx = x + width / 2;
  const cy = y + height / 2;
  const r = width / 2;

  if (theme === 'omj' && id.includes('esu')) {
    // Esu shrine: red and black halves, cowries around the rim
    ctx.fillStyle = '#b91c1c';
    ctx.beginPath();
    ctx.arc(cx, cy, r, Math.PI / 2, Math.PI * 1.5);
    ctx.fill();
    ctx.fillStyle = '#0f0f12';
    ctx.beginPath();
    ctx.arc(cx, cy, r, -Math.PI / 2, Math.PI / 2);
    ctx.fill();
    ctx.fillStyle = '#f5efe0';
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      ctx.beginPath();
      ctx.ellipse(cx + Math.cos(a) * r * 0.72, cy + Math.sin(a) * r * 0.72, 2.6, 1.6, a, 0, TAU);
      ctx.fill();
    }
    ctx.strokeStyle = '#2a1a10';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, TAU);
    ctx.stroke();
    return;
  }

  if (theme === 'omj') {
    const g = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.3, 2, cx, cy, r);
    g.addColorStop(0, '#7a5232');
    g.addColorStop(1, '#2f1d10');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.45)';
    ctx.lineWidth = 1.2;
    for (const k of [0.72, 0.48]) {
      ctx.beginPath();
      ctx.arc(cx, cy, r * k, 0, TAU);
      ctx.stroke();
    }
    ctx.strokeStyle = '#b8863b';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.92, 0, TAU);
    ctx.stroke();
    ctx.strokeStyle = '#1b1008';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, TAU);
    ctx.stroke();
    return;
  }

  if (theme === 'ibj') {
    const g = ctx.createLinearGradient(x, y, x + width, y + height);
    g.addColorStop(0, '#5a6278');
    g.addColorStop(1, '#232733');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.roundRect(x, y, width, height, 5);
    ctx.fill();
    ctx.strokeStyle = 'rgba(122,162,255,0.55)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(cx, cy - r * 0.6);
    ctx.lineTo(cx + r * 0.6, cy);
    ctx.lineTo(cx, cy + r * 0.6);
    ctx.lineTo(cx - r * 0.6, cy);
    ctx.closePath();
    ctx.stroke();
    const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, r * 0.5);
    glow.addColorStop(0, 'rgba(160,190,255,0.9)');
    glow.addColorStop(1, 'rgba(160,190,255,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.5, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = '#0a0c12';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(x, y, width, height, 5);
    ctx.stroke();
    return;
  }

  if (theme === 'ojo' && id.includes('iroko')) {
    // Buttress roots, trunk, white cloth wrap
    ctx.strokeStyle = '#2f2217';
    ctx.lineWidth = 9;
    ctx.lineCap = 'round';
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * TAU + 0.3;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r * 0.6, cy + Math.sin(a) * r * 0.6);
      ctx.lineTo(cx + Math.cos(a) * r * 1.3, cy + Math.sin(a) * r * 1.3);
      ctx.stroke();
    }
    ctx.lineCap = 'butt';
    const g = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.3, 3, cx, cy, r);
    g.addColorStop(0, '#5b4129');
    g.addColorStop(1, '#2a1c10');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = '#f1f5f9';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.62, 0, TAU);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(30,20,10,0.5)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.38, 0, TAU);
    ctx.stroke();
    return;
  }

  if (theme === 'ojo') {
    // Lamp post
    const glow = ctx.createRadialGradient(cx, cy, 2, cx, cy, 130);
    glow.addColorStop(0, 'rgba(251,191,36,0.32)');
    glow.addColorStop(1, 'rgba(251,191,36,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(cx, cy, 130, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#1c1410';
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#fde68a';
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.45, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = '#6b4e3d';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, TAU);
    ctx.stroke();
    return;
  }

  // Broken sandstone column (oyo)
  const g = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.3, 2, cx, cy, r);
  g.addColorStop(0, '#d2a06c');
  g.addColorStop(1, '#6e4529');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = 'rgba(60,30,15,0.45)';
  ctx.lineWidth = 1.2;
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * TAU;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r * 0.45, cy + Math.sin(a) * r * 0.45);
    ctx.lineTo(cx + Math.cos(a) * r * 0.95, cy + Math.sin(a) * r * 0.95);
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(40,20,10,0.35)';
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.arc(cx, cy, r * 0.95, 0.3, 1.4);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#2b150c';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, TAU);
  ctx.stroke();
}

// ---------------------------------------------------------------------------
// Concealment (bushes)
// ---------------------------------------------------------------------------

export function drawThemedBush(ctx: CanvasRenderingContext2D, theme: ThemeId, b: Bush, now: number) {
  const sway = Math.sin(now * 0.0016 + b.x * 0.01) * 2;

  if (theme === 'ibj') {
    // Drifting incense smoke
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU + now * 0.0003 * (i % 2 ? 1 : -1);
      const d = b.radius * 0.45;
      ctx.fillStyle = `rgba(150,170,210,${0.16 + (i % 3) * 0.04})`;
      ctx.beginPath();
      ctx.arc(b.x + Math.cos(a) * d, b.y + Math.sin(a) * d, b.radius * 0.62, 0, TAU);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(180,195,230,0.2)';
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.radius * 0.7, 0, TAU);
    ctx.fill();
    return;
  }

  if (theme === 'ojo') {
    // Adire cloth hung on lines: overlapping indigo sheets
    ctx.fillStyle = 'rgba(30,27,75,0.72)';
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.radius, 0, TAU);
    ctx.fill();
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * TAU + 0.4;
      const sx = b.x + Math.cos(a) * b.radius * 0.5;
      const sy = b.y + Math.sin(a) * b.radius * 0.5;
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(a + sway * 0.02);
      ctx.fillStyle = i % 2 ? 'rgba(67,56,202,0.85)' : 'rgba(224,231,255,0.78)';
      ctx.beginPath();
      ctx.roundRect(-b.radius * 0.38, -b.radius * 0.2, b.radius * 0.76, b.radius * 0.4, 3);
      ctx.fill();
      ctx.strokeStyle = i % 2 ? 'rgba(224,231,255,0.55)' : 'rgba(49,46,129,0.7)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(0, 0, b.radius * 0.1, 0, TAU);
      ctx.stroke();
      ctx.restore();
    }
    ctx.strokeStyle = 'rgba(165,180,252,0.35)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.radius, 0, TAU);
    ctx.stroke();
    return;
  }

  if (theme === 'oyo') {
    // Savanna grass: dense blades
    ctx.fillStyle = 'rgba(120,100,40,0.35)';
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.radius, 0, TAU);
    ctx.fill();
    ctx.lineCap = 'round';
    for (let i = 0; i < 46; i++) {
      const a = hash(b.x + i, b.y) * TAU;
      const d = Math.sqrt(hash(b.y, b.x + i)) * b.radius * 0.95;
      const bx = b.x + Math.cos(a) * d;
      const by = b.y + Math.sin(a) * d;
      ctx.strokeStyle = i % 3 === 0 ? '#8a7a35' : i % 3 === 1 ? '#b59a4a' : '#6b6a2c';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(bx, by + 6);
      ctx.lineTo(bx + sway + (hash(i, b.x) - 0.5) * 6, by - 8 - hash(b.x, i) * 7);
      ctx.stroke();
    }
    ctx.lineCap = 'butt';
    return;
  }

  // omj: ewe, a leaf thicket
  ctx.fillStyle = 'rgba(14,60,32,0.8)';
  ctx.beginPath();
  ctx.arc(b.x, b.y, b.radius, 0, TAU);
  ctx.fill();
  for (let i = 0; i < 16; i++) {
    const a = hash(b.x + i, b.y) * TAU;
    const d = Math.sqrt(hash(b.y, b.x + i)) * b.radius * 0.75;
    ctx.fillStyle = i % 3 === 0 ? '#1f6b3a' : i % 3 === 1 ? '#2f8a4a' : '#164f2b';
    ctx.beginPath();
    ctx.ellipse(b.x + Math.cos(a) * d + sway * 0.5, b.y + Math.sin(a) * d, b.radius * 0.3, b.radius * 0.15, a + sway * 0.03, 0, TAU);
    ctx.fill();
  }
  ctx.strokeStyle = 'rgba(74,222,128,0.28)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(b.x, b.y, b.radius, 0, TAU);
  ctx.stroke();
}

// ---------------------------------------------------------------------------
// Operatives (top-down characters)
// ---------------------------------------------------------------------------

export type Archetype = SkinArchetype;

export const OPERATIVE_INFO: Record<Archetype, { name: string; title: string; patron: string; weapon: string }> = {
  ode: { name: 'Oyeku Okanran', title: 'Shadow Hound Sniper', patron: 'Òyèkú', weapon: 'Oyeku Long-Rifle' },
  alagbede: { name: 'Jakiti Jagun', title: 'Obatala & Dark Spirit Warden', patron: 'Ọbàtálá', weapon: 'Ààrá Staff & Scatter 12G' },
  eso: { name: 'Sunday Dagboru', title: 'Royal Bead Commander', patron: 'Ògún', weapon: 'Dagboru AK-47 Rifle' },
  omooya: { name: 'Akanji Ekun', title: 'Leopard Pelt Marksman', patron: 'Ẹkùn', weapon: 'Ekun Precision MK-14' },
};

/** Maps every HeroId (including the legacy aliases) onto one of the four archetypes. */
export function resolveArchetype(heroId: HeroId | string): Archetype {
  return skinArchetypeForHero(heroId);
}

// ---------------------------------------------------------------------------
// Skins: palettes
// ---------------------------------------------------------------------------

/** Every colour role the operative drawers use. Not every archetype uses every role. */
export interface SkinPalette {
  skin: string; skinShade: string;
  legs: string; boots: string;
  cloth1: string; cloth2: string;
  mantle1: string; mantle2: string; mantle3: string;
  leather: string; leather2: string; wood: string;
  metal1: string; metal2: string; metal3: string;
  iron1: string; iron2: string; iron3: string;
  trim: string; trim2: string; bone: string; glow: string;
  head1: string; head2: string;
  accent: string; accent2: string;
  /** Optional soft glow drawn under the sprite (top-tier skins) */
  aura?: string;
}

const COMMON: SkinPalette = {
  skin: '#6b432a', skinShade: '#4a2d1b', legs: '#2a2320', boots: '#17110d',
  cloth1: '#444444', cloth2: '#222222', mantle1: '#2f5d3a', mantle2: '#3f7a47', mantle3: '#244a31',
  leather: '#5b3a22', leather2: '#3b2616', wood: '#6b4423',
  metal1: '#1f2933', metal2: '#111827', metal3: '#0f172a',
  iron1: '#8b8f99', iron2: '#3b3f48', iron3: '#6b7280',
  trim: '#c8923a', trim2: '#92560a', bone: '#f1e6c8', glow: '#34d399',
  head1: '#1f3d2b', head2: '#16301f', accent: '#38bdf8', accent2: '#be123c',
};

/** The default skin of each operative. These are the original colours. */
const BASE_PALETTES: Record<Archetype, SkinPalette> = {
  ode: {
    ...COMMON,
    skin: '#6b432a', skinShade: '#4a2d1b', legs: '#2c2a1e', boots: '#1a120b',
    cloth1: '#2f4d38', cloth2: '#16281d', head1: '#1f3d2b', head2: '#16301f',
  },
  alagbede: {
    ...COMMON,
    skin: '#4a2c1c', skinShade: '#2f1a10', legs: '#2a2320', boots: '#17110d',
    cloth1: '#4a3526', cloth2: '#241810', leather2: '#1a110b', metal1: '#27272a', metal3: '#1f2937',
    bone: '#d1d5db', accent: '#b91c1c', accent2: '#0f0f12',
  },
  eso: {
    ...COMMON,
    skin: '#7a4a30', skinShade: '#523020', legs: '#1b2440', boots: '#120d0a',
    cloth1: '#26407a', cloth2: '#121f45', head1: '#1e3a8a', head2: '#2d4fb0',
    bone: '#f1f5f9', trim: '#e7c27a', accent: '#38bdf8', accent2: '#be123c',
  },
  omooya: {
    ...COMMON,
    skin: '#8a5636', skinShade: '#5b3822', legs: '#3a1220', boots: '#1a0d0a',
    cloth1: '#6b1a2e', cloth2: '#33091a', head1: '#be185d', head2: '#581c87',
    trim: '#fbbf24', trim2: '#92560a', bone: '#f5e6c8', glow: '#f59e0b',
    accent: '#9f1239', accent2: '#7e22ce', leather2: '#2b1204',
  },
};

/**
 * Colourways. Each one only overrides cloth, headwear and trim roles, so the skin
 * tone, weapon and boots stay recognisable. Etu, Sanyan and Alaari are the three
 * classic aso-oke weaves; Imole is the top-tier light skin.
 */
const VARIANT_OVERRIDES: Record<string, Partial<SkinPalette>> = {
  default: {},
  etu: {
    cloth1: '#27357a', cloth2: '#0f1636', head1: '#27357a', head2: '#111a45',
    mantle1: '#2b3a85', mantle2: '#4150a8', mantle3: '#1b2559',
    trim: '#e5e7eb', accent: '#c7d2fe', accent2: '#e5e7eb', glow: '#a5b4fc',
  },
  sanyan: {
    cloth1: '#a47b4b', cloth2: '#5e4023', head1: '#8a6335', head2: '#5e4023',
    mantle1: '#8a6b3c', mantle2: '#a98650', mantle3: '#6b522c',
    trim: '#f1d9a3', trim2: '#a8702f', accent: '#d6a85b', accent2: '#5e4023', glow: '#fde68a',
  },
  alaari: {
    cloth1: '#9f1239', cloth2: '#4c0519', head1: '#be123c', head2: '#7f1d1d',
    mantle1: '#be123c', mantle2: '#e11d48', mantle3: '#881337',
    trim: '#fbbf24', trim2: '#b45309', accent: '#fbbf24', accent2: '#fde68a', glow: '#fcd34d',
  },
  imole: {
    cloth1: '#f4eed8', cloth2: '#b9a56b', head1: '#fffbeb', head2: '#e7d9b0',
    mantle1: '#fff7d6', mantle2: '#f2e3a0', mantle3: '#d9c26b',
    trim: '#facc15', trim2: '#ca8a04', accent: '#facc15', accent2: '#ffffff', glow: '#fde047',
    bone: '#fffdf2', aura: 'rgba(253,224,71,0.55)',
  },
};

const STORE_SKIN_TO_VARIANT: Record<string, string> = {
  standard_issue: 'default',
  adire_indigo: 'etu',
  egungun_shroud: 'sanyan',
  aso_oke: 'alaari',
  ogun_ironbound: 'sanyan',
  sango_thunder: 'alaari',
  oya_stormveil: 'etu',
  osun_brass: 'imole',
  ifaa_ivory: 'imole',
  oyeku_shade: 'etu',
  oduduwa_crown: 'imole',
};

const paletteCache = new Map<string, SkinPalette>();

/** Resolve a palette. Supports both `${arch}.${variant}` ids and store cosmetic ids. */
export function paletteFor(arch: Archetype, skinId?: string): SkinPalette {
  let variant = 'default';
  if (skinId) {
    if (skinId.startsWith(arch + '.')) {
      const v = skinId.slice(arch.length + 1);
      if (VARIANT_OVERRIDES[v]) variant = v;
    } else if (STORE_SKIN_TO_VARIANT[skinId]) {
      variant = STORE_SKIN_TO_VARIANT[skinId];
    }
  }
  const key = `${arch}.${variant}`;
  let p = paletteCache.get(key);
  if (!p) {
    p = { ...BASE_PALETTES[arch], ...VARIANT_OVERRIDES[variant] };
    paletteCache.set(key, p);
  }
  return p;
}

/** Three representative colours for UI chips (unlock cards, pickers). */
export function getSkinSwatch(skinId: string): string[] {
  const arch = skinId.split('.')[0] as Archetype;
  if (BASE_PALETTES[arch]) {
    const p = paletteFor(arch, skinId);
    return [p.cloth1, p.trim, p.head1];
  }
  const mapped = STORE_SKIN_TO_VARIANT[skinId];
  if (mapped && VARIANT_OVERRIDES[mapped]) {
    const p = paletteFor('eso', `eso.${mapped}`);
    return [p.cloth1, p.trim, p.head1];
  }
  return ['#64748b', '#94a3b8', '#cbd5e1'];
}

export interface OperativeOpts {
  rad: number;
  stride: number;
  recoil: number;
  now: number;
  isShooting: boolean;
  isDemonic?: boolean;
  /** e.g. 'eso.alaari'. Unknown or mismatched ids fall back to the default skin. */
  skinId?: string;
}

/**
 * Draw one operative. The context must already be translated to the player and
 * rotated so +x is the facing direction. Replaces everything from the legs to
 * the muzzle flash in the old drawPlayer.
 */
export function drawOperative(ctx: CanvasRenderingContext2D, heroId: HeroId | string, o: OperativeOpts) {
  const arch = resolveArchetype(heroId);
  const { rad, now } = o;

  // contact shadow
  ctx.fillStyle = 'rgba(0,0,0,0.38)';
  ctx.beginPath();
  ctx.ellipse(2, 3, rad * 1.15, rad * 1.0, 0, 0, TAU);
  ctx.fill();

  const K = paletteFor(arch, o.skinId);

  // Top-tier skins carry a soft aura under the sprite
  if (K.aura) {
    const pulse = 0.75 + Math.sin(now * 0.004) * 0.25;
    const aura = ctx.createRadialGradient(0, 0, rad * 0.4, 0, 0, rad * 2.1);
    aura.addColorStop(0, K.aura);
    aura.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.save();
    ctx.globalAlpha = 0.5 * pulse;
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, 0, rad * 2.1, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  let tip = rad * 1.9;
  if (arch === 'ode') tip = drawOde(ctx, o, K);
  else if (arch === 'alagbede') tip = drawAlagbede(ctx, o, K);
  else if (arch === 'eso') tip = drawEso(ctx, o, K);
  else tip = drawOmoOya(ctx, o, K);

  if (o.isShooting) {
    const flick = Math.floor(now / 40) % 2 ? 3 : 0;
    const halo = ctx.createRadialGradient(tip, 0, 1, tip, 0, 14 + flick);
    halo.addColorStop(0, 'rgba(254,240,138,0.95)');
    halo.addColorStop(0.5, 'rgba(245,158,11,0.55)');
    halo.addColorStop(1, 'rgba(245,158,11,0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(tip, 0, 14 + flick, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#fffbeb';
    ctx.beginPath();
    ctx.moveTo(tip + 9 + flick, 0);
    ctx.lineTo(tip + 1, -3.5);
    ctx.lineTo(tip + 1, 3.5);
    ctx.closePath();
    ctx.fill();
  }
}

// ---- shared body parts ----------------------------------------------------

function legs(ctx: CanvasRenderingContext2D, rad: number, stride: number, pants: string, boot: string) {
  for (const side of [-1, 1]) {
    const off = side * stride;
    ctx.fillStyle = pants;
    ctx.beginPath();
    ctx.roundRect(-rad * 0.55 + off, side * rad * 0.42 - 4.5, 17, 9, 4);
    ctx.fill();
    ctx.fillStyle = boot;
    ctx.beginPath();
    ctx.roundRect(-rad * 0.55 + off + 11, side * rad * 0.42 - 5, 9, 10, 3);
    ctx.fill();
  }
}

function torsoPath(ctx: CanvasRenderingContext2D, rx: number, ry: number) {
  ctx.beginPath();
  ctx.ellipse(-1, 0, rx, ry, 0, 0, TAU);
}

function torso(ctx: CanvasRenderingContext2D, rx: number, ry: number, c1: string, c2: string) {
  const g = ctx.createLinearGradient(-rx, -ry, rx, ry);
  g.addColorStop(0, c1);
  g.addColorStop(1, c2);
  ctx.fillStyle = g;
  torsoPath(ctx, rx, ry);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.5)';
  ctx.lineWidth = 1.3;
  ctx.stroke();
}

function arm(
  ctx: CanvasRenderingContext2D,
  sx: number, sy: number, hx: number, hy: number,
  sleeve: string, skin: string, width = 7
) {
  const mx = sx + (hx - sx) * 0.5;
  const my = sy + (hy - sy) * 0.5;
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(0,0,0,0.55)';
  ctx.lineWidth = width + 1.8;
  ctx.beginPath();
  ctx.moveTo(sx, sy);
  ctx.lineTo(mx, my);
  ctx.lineTo(hx, hy);
  ctx.stroke();
  ctx.strokeStyle = sleeve;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(sx, sy);
  ctx.lineTo(mx, my);
  ctx.stroke();
  ctx.strokeStyle = skin;
  ctx.lineWidth = width - 1.6;
  ctx.beginPath();
  ctx.moveTo(mx, my);
  ctx.lineTo(hx, hy);
  ctx.stroke();
  ctx.fillStyle = skin;
  ctx.beginPath();
  ctx.arc(hx, hy, 3.4, 0, TAU);
  ctx.fill();
  ctx.lineCap = 'butt';
}

/** Head seen from above: ears at the sides, nose pointing the way we face. */
function head(ctx: CanvasRenderingContext2D, r: number, skin: string, shade: string) {
  ctx.fillStyle = shade;
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(0, s * (r - 0.4), 2.3, 3.1, 0, 0, TAU);
    ctx.fill();
  }
  const g = ctx.createRadialGradient(-2, -2, 1, 0, 0, r + 1);
  g.addColorStop(0, skin);
  g.addColorStop(1, shade);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(1, 0, r, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.5)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = shade;
  ctx.beginPath();
  ctx.ellipse(r + 0.6, 0, 2.4, 1.9, 0, 0, TAU);
  ctx.fill();
}

function rect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, fill: string, r = 0) {
  ctx.fillStyle = fill;
  ctx.beginPath();
  if (r > 0) ctx.roundRect(x, y, w, h, r);
  else ctx.rect(x, y, w, h);
  ctx.fill();
}

// ---- Oyeku Okanran (sniper) ------------------------------------------------

function drawOde(ctx: CanvasRenderingContext2D, o: OperativeOpts, K: SkinPalette): number {
  const { rad, recoil, now } = o;
  const skin = K.skin;
  const shade = K.skinShade;
  legs(ctx, rad, o.stride, K.legs, K.boots);
  torso(ctx, rad * 0.62, rad * 0.98, '#17251d', '#0b1410');

  // Silent-step dark forest cloak & hunter hood trim
  const sway = Math.sin(now * 0.002) * 0.07;
  for (const side of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = i % 2 === 0 ? '#112219' : K.mantle3;
      ctx.beginPath();
      ctx.ellipse(-4 - i * 1.8, side * (rad * 0.6 + i * 1.7), 6.2, 2.6, side * (0.68 - i * 0.1) + sway, 0, TAU);
      ctx.fill();
    }
  }

  // Hunter bandolier with cowrie charms
  ctx.strokeStyle = K.leather;
  ctx.lineWidth = 3.6;
  ctx.beginPath();
  ctx.moveTo(-rad * 0.35, -rad * 0.82);
  ctx.lineTo(rad * 0.3, rad * 0.8);
  ctx.stroke();
  ctx.fillStyle = K.bone;
  for (let i = 0; i < 4; i++) {
    const t = 0.15 + i * 0.22;
    ctx.beginPath();
    ctx.ellipse(-rad * 0.35 + rad * 0.65 * t, -rad * 0.82 + rad * 1.62 * t, 1.6, 1.1, 1.1, 0, TAU);
    ctx.fill();
  }

  arm(ctx, 2, -rad * 0.86, rad * 1.32, -rad * 0.1, '#17251d', skin);
  arm(ctx, 2, rad * 0.86, rad * 0.5, rad * 0.12, '#17251d', skin);

  // Oyeku Long-Rifle: extended dark-steel sniper barrel + glowing emerald range optic
  rect(ctx, rad * 0.05 + recoil, -3.4, rad * 0.78, 6.8, K.wood, 2);
  rect(ctx, rad * 0.78 + recoil, -2.7, rad * 0.62, 5.4, K.metal1);
  rect(ctx, rad * 1.32 + recoil, -1.6, rad * 1.05, 3.2, K.metal2);
  rect(ctx, rad * 1.62 + recoil, -2.2, 2, 4.4, '#10b981');
  rect(ctx, rad * 2.02 + recoil, -2.2, 2, 4.4, '#10b981');
  rect(ctx, rad * 0.88 + recoil, -5.6, rad * 0.58, 2.8, K.metal3, 1);
  ctx.fillStyle = '#34d399';
  ctx.beginPath();
  ctx.arc(rad * 1.48 + recoil, -4.2, 1.7, 0, TAU);
  ctx.fill();

  head(ctx, 7.6, skin, shade);
  // Silent-step dark hood with subtle red hound-eye emblem
  ctx.fillStyle = '#0f2419';
  ctx.beginPath();
  ctx.ellipse(-1.4, 0, 8.6, 9.2, 0, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = '#10b981';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(-0.4, 0, 6.4, -1.2, 1.2);
  ctx.stroke();
  // Red twin-hound eye pips on hood brow
  ctx.fillStyle = '#ef4444';
  ctx.beginPath();
  ctx.arc(4.2, -2.2, 1.1, 0, TAU);
  ctx.arc(4.2, 2.2, 1.1, 0, TAU);
  ctx.fill();

  return rad * 2.38 + recoil;
}

// ---- Jakiti Jagun: Obatala White <-> Bluish-Black Demonic Armor ------------

function drawAlagbede(ctx: CanvasRenderingContext2D, o: OperativeOpts, K: SkinPalette): number {
  const { rad, recoil, now, isDemonic } = o;
  const skin = K.skin;
  const shade = K.skinShade;

  if (isDemonic) {
    // Bluish-black demonic spirit aura under sprite
    const pulse = 0.72 + Math.sin(now * 0.01) * 0.28;
    const aura = ctx.createRadialGradient(0, 0, rad * 0.3, 0, 0, rad * 1.85);
    aura.addColorStop(0, 'rgba(30, 58, 138, 0.55)');
    aura.addColorStop(0.65, 'rgba(15, 23, 42, 0.45)');
    aura.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.save();
    ctx.globalAlpha = pulse;
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, 0, rad * 1.85, 0, TAU);
    ctx.fill();
    ctx.restore();

    legs(ctx, rad, o.stride, '#0b1020', '#030712');
    torso(ctx, rad * 0.74, rad * 1.1, '#090d1a', '#172554');

    // Jagged bluish-black horned pauldrons
    for (const s of [-1, 1]) {
      const px = 1;
      const py = s * rad * 0.92;
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(px, py, 7.6, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      // Demonic shoulder horn
      ctx.fillStyle = '#e2e8f0';
      ctx.beginPath();
      ctx.moveTo(px + 2, py + s * 4);
      ctx.lineTo(px + 10, py + s * 9);
      ctx.lineTo(px - 2, py + s * 6);
      ctx.closePath();
      ctx.fill();
    }

    arm(ctx, 2, -rad * 0.95, rad * 1.0, -rad * 0.22, '#0f172a', '#1e293b', 8.5);
    arm(ctx, 2, rad * 0.95, rad * 0.45, rad * 0.2, '#0f172a', '#1e293b', 8.5);

    // Scatter 12G fused with dark spirit energy
    rect(ctx, rad * 0.0 + recoil, -4.2, rad * 0.6, 8.4, '#090d1a', 2);
    rect(ctx, rad * 0.55 + recoil, -3.6, rad * 0.45, 7.2, '#1e293b');
    rect(ctx, rad * 0.95 + recoil, -3.4, rad * 0.85, 2.8, '#0f172a');
    rect(ctx, rad * 0.95 + recoil, 0.6, rad * 0.85, 2.8, '#0f172a');
    rect(ctx, rad * 1.3 + recoil, -4.6, 2, 9.2, '#38bdf8');

    // Bluish-black demonic skull mask + curved white fangs
    ctx.fillStyle = '#070b14';
    ctx.beginPath();
    ctx.ellipse(1, 0, 8.8, 8.2, 0, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = '#1e3a8a';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Glowing icy-crimson eye slits
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.ellipse(4.4, -3.1, 2.1, 1.1, 0.3, 0, TAU);
    ctx.ellipse(4.4, 3.1, 2.1, 1.1, -0.3, 0, TAU);
    ctx.fill();

    // Twin protruding bone fangs
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.moveTo(6.8, -4.6);
    ctx.lineTo(11.6, -2.8);
    ctx.lineTo(7.4, -1.8);
    ctx.moveTo(6.8, 4.6);
    ctx.lineTo(11.6, 2.8);
    ctx.lineTo(7.4, 1.8);
    ctx.fill();

    return rad * 1.98 + recoil;
  }

  // Calm / Obatala White Robes + Sacred White Staff
  legs(ctx, rad, o.stride, '#e2e8f0', '#cbd5e1');
  torso(ctx, rad * 0.72, rad * 1.08, '#ffffff', '#cbd5e1');

  // Sacred Obatala white sash across robes
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.moveTo(-rad * 0.52, -rad * 0.45);
  ctx.lineTo(rad * 0.38, rad * 0.72);
  ctx.stroke();

  // White cowrie shoulder mantle
  for (const s of [-1, 1]) {
    ctx.fillStyle = '#f1f5f9';
    ctx.beginPath();
    ctx.arc(1, s * rad * 0.88, 7.0, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 1.4;
    ctx.stroke();
  }

  arm(ctx, 2, -rad * 0.94, rad * 1.0, -rad * 0.22, '#f8fafc', skin, 8.2);
  arm(ctx, 2, rad * 0.94, rad * 0.45, rad * 0.22, '#f8fafc', skin, 8.2);

  // Obatala White Staff carried at side + Scatter 12G
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.moveTo(-rad * 0.8, rad * 0.9);
  ctx.lineTo(rad * 1.45, rad * 0.55);
  ctx.stroke();
  ctx.fillStyle = '#fde68a';
  ctx.beginPath();
  ctx.arc(rad * 1.5, rad * 0.55, 3.2, 0, TAU);
  ctx.fill();

  // Ivory & Silver Scatter 12G
  rect(ctx, rad * 0.0 + recoil, -4.0, rad * 0.6, 8.0, '#e2e8f0', 2);
  rect(ctx, rad * 0.55 + recoil, -3.4, rad * 0.45, 6.8, '#94a3b8');
  rect(ctx, rad * 0.95 + recoil, -3.2, rad * 0.8, 2.6, '#475569');
  rect(ctx, rad * 0.95 + recoil, 0.6, rad * 0.8, 2.6, '#475569');
  rect(ctx, rad * 1.3 + recoil, -4.4, 2, 8.8, '#f8fafc');

  head(ctx, 8, skin, shade);
  // Crisp white Obatala headwrap / fila
  ctx.fillStyle = '#f8fafc';
  ctx.beginPath();
  ctx.arc(0.4, 0, 7.6, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 1.3;
  ctx.stroke();
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(0.4, 0, 4.8, 0, TAU);
  ctx.stroke();

  return rad * 1.95 + recoil;
}

// ---- Sunday Dagboru: Coral Beads & AK-47 Rifle -----------------------------

function drawEso(ctx: CanvasRenderingContext2D, o: OperativeOpts, K: SkinPalette): number {
  const { rad, recoil } = o;
  const skin = K.skin;
  const shade = K.skinShade;
  legs(ctx, rad, o.stride, K.legs, K.boots);
  torso(ctx, rad * 0.64, rad * 1.0, K.cloth1, K.cloth2);

  // Royal coral red bead necklace & shoulder strand (Iyun / Ileke)
  for (let i = -4; i <= 4; i++) {
    const t = i / 4;
    const bx = rad * 0.28 - Math.abs(t) * rad * 0.38;
    const by = t * rad * 0.86;
    ctx.fillStyle = i % 2 === 0 ? '#dc2626' : '#fb7185';
    ctx.beginPath();
    ctx.arc(bx, by, 2.3, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = '#7f1d1d';
    ctx.lineWidth = 0.6;
    ctx.stroke();
  }

  // Sheathed twin throwing swords across back
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(-rad * 0.72, -rad * 0.65);
  ctx.lineTo(-rad * 0.25, rad * 0.65);
  ctx.stroke();
  ctx.fillStyle = '#fbbf24';
  ctx.beginPath();
  ctx.arc(-rad * 0.72, -rad * 0.65, 2.1, 0, TAU);
  ctx.fill();

  arm(ctx, 2, -rad * 0.86, rad * 1.1, -rad * 0.14, K.cloth1, skin);
  arm(ctx, 2, rad * 0.86, rad * 0.5, rad * 0.14, K.cloth1, skin);

  // Dagboru AK-47 Rifle: warm wooden stock + handguard + curved steel magazine
  rect(ctx, rad * 0.02 + recoil, -3.3, rad * 0.58, 6.6, '#7c3f1d', 1.5);
  rect(ctx, rad * 0.56 + recoil, -3.1, rad * 0.64, 6.2, '#1f2937');
  // Curved AK banana magazine peeking slightly out
  ctx.fillStyle = '#374151';
  ctx.beginPath();
  ctx.arc(rad * 0.92 + recoil, 3.8, 3.6, 0.2, 1.8);
  ctx.lineTo(rad * 0.82 + recoil, 2.5);
  ctx.closePath();
  ctx.fill();
  rect(ctx, rad * 1.14 + recoil, -2.5, rad * 0.45, 5.0, '#9a4f25', 1);
  rect(ctx, rad * 1.56 + recoil, -1.5, rad * 0.42, 3.0, '#111827');

  head(ctx, 7.4, skin, shade);
  // Royal fila cap folded cleanly
  ctx.fillStyle = K.head1;
  ctx.beginPath();
  ctx.ellipse(-0.4, 1.4, 7.4, 8.4, 0.25, 0, TAU);
  ctx.fill();
  ctx.fillStyle = K.head2;
  ctx.beginPath();
  ctx.ellipse(-1.2, 4.6, 5.4, 4.2, 0.4, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = '#dc2626';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.ellipse(-0.4, 1.4, 5, 5.9, 0.25, 0, TAU);
  ctx.stroke();

  return rad * 1.98 + recoil;
}

// ---- Akanji Ekun: Leopard Pelt Cloak Marksman -----------------------------

function drawOmoOya(ctx: CanvasRenderingContext2D, o: OperativeOpts, K: SkinPalette): number {
  const { rad, recoil, now } = o;
  const skin = K.skin;
  const shade = K.skinShade;
  legs(ctx, rad, o.stride, '#3b2410', '#1a1008');
  torso(ctx, rad * 0.64, rad * 1.0, '#b45309', '#78350f');

  // Flowing spotted leopard pelt cloak over shoulders & trailing behind
  const sway = Math.sin(now * 0.008) * 1.8;
  ctx.fillStyle = '#f59e0b';
  ctx.beginPath();
  ctx.ellipse(-4, sway * 0.3, rad * 0.68, rad * 1.12, 0, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = '#451a03';
  ctx.lineWidth = 1.4;
  ctx.stroke();

  // Leopard rosette spots across cloak
  const spots: [number, number, number][] = [
    [-8, -11, 2.3],
    [-11, -3, 2.6],
    [-9, 6, 2.2],
    [-4, -14, 2.0],
    [-4, 13, 2.1],
    [-2, -6, 1.9],
    [-2, 5, 2.0],
    [-12, 11, 1.8],
  ];
  for (const [sx, sy, sr] of spots) {
    ctx.fillStyle = '#291509';
    ctx.beginPath();
    ctx.arc(sx, sy + sway * 0.2, sr, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#92400e';
    ctx.beginPath();
    ctx.arc(sx, sy + sway * 0.2, sr * 0.45, 0, TAU);
    ctx.fill();
  }

  arm(ctx, 2, -rad * 0.86, rad * 1.4, -rad * 0.08, '#d97706', skin);
  arm(ctx, 2, rad * 0.86, rad * 0.55, rad * 0.12, '#d97706', skin);

  // Ekun Precision MK-14 rifle
  rect(ctx, rad * 0.05 + recoil, -3.2, rad * 0.72, 6.4, '#78350f', 2);
  rect(ctx, rad * 0.72 + recoil, -2.5, rad * 0.64, 5.0, K.metal1);
  rect(ctx, rad * 1.3 + recoil, -1.5, rad * 0.84, 3.0, K.metal2);
  rect(ctx, rad * 1.0 + recoil, -5.2, rad * 0.6, 2.6, K.metal2, 1);
  ctx.fillStyle = '#fbbf24';
  ctx.beginPath();
  ctx.arc(rad * 1.56 + recoil, -3.9, 1.6, 0, TAU);
  ctx.fill();

  head(ctx, 7.5, skin, shade);
  // Leopard-trim headband with golden crest
  ctx.strokeStyle = '#f59e0b';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.arc(0.8, 0, 6.4, 0, TAU);
  ctx.stroke();
  ctx.fillStyle = '#291509';
  for (const a of [-1.4, -0.6, 0.6, 1.4]) {
    ctx.beginPath();
    ctx.arc(0.8 + Math.cos(a) * 6.4, Math.sin(a) * 6.4, 1.1, 0, TAU);
    ctx.fill();
  }

  return rad * 2.1 + recoil;
}

// ---------------------------------------------------------------------------
// Zones, Objectives & Character Companions (Swords, Dark Spirits, Hounds)
// ---------------------------------------------------------------------------

export function getTeamColorHex(team?: TeamId): string {
  switch (team) {
    case 'alpha':
      return '#38bdf8'; // Sky Blue
    case 'bravo':
      return '#f43f5e'; // Crimson Rose
    case 'charlie':
      return '#f59e0b'; // Amber Gold
    case 'delta':
      return '#10b981'; // Emerald
    default:
      return '#94a3b8';
  }
}

export function drawCaptureZone(
  ctx: CanvasRenderingContext2D,
  z: CaptureZone,
  now: number,
  worldClockNow: number
) {
  const ownerColor = getTeamColorHex(z.ownerTeam);
  const captureColor = z.capturingTeam ? getTeamColorHex(z.capturingTeam) : ownerColor;
  const lockEndsAt = z.neutralLockEndsAt || 0;
  const isNeutralLocked = lockEndsAt > worldClockNow;

  ctx.save();
  ctx.translate(z.x, z.y);

  // Outer territory glow
  ctx.fillStyle = z.ownerTeam ? `${ownerColor}1e` : 'rgba(148, 163, 184, 0.08)';
  ctx.beginPath();
  ctx.arc(0, 0, z.radius, 0, TAU);
  ctx.fill();

  // Base zone ring
  ctx.strokeStyle = isNeutralLocked ? '#fbbf24' : ownerColor;
  ctx.lineWidth = isNeutralLocked ? 3.5 : 2.5;
  ctx.setLineDash(isNeutralLocked ? [8, 6] : []);
  ctx.beginPath();
  ctx.arc(0, 0, z.radius, 0, TAU);
  ctx.stroke();
  ctx.setLineDash([]);

  // Progress arc when neutralizing or capturing
  if (z.progress > 0 && z.progress < 1) {
    ctx.strokeStyle = captureColor;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(0, 0, z.radius - 8, -Math.PI / 2, -Math.PI / 2 + z.progress * TAU);
    ctx.stroke();
  }

  // Center beacon badge
  ctx.fillStyle = 'rgba(2, 6, 23, 0.85)';
  ctx.strokeStyle = ownerColor;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, 22, 0, TAU);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 16px ui-monospace, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(z.label, 0, 0);

  if (isNeutralLocked) {
    const rem = Math.max(1, Math.ceil((lockEndsAt - worldClockNow) / 1000));
    ctx.fillStyle = '#fbbf24';
    ctx.font = 'bold 10px ui-monospace, monospace';
    ctx.fillText(`LOCKED ${rem}s`, 0, 32);
  } else if (z.ownerTeam) {
    ctx.fillStyle = ownerColor;
    ctx.font = 'bold 9px ui-monospace, monospace';
    ctx.fillText(z.ownerTeam.toUpperCase(), 0, 32);
  } else {
    const pulse = 0.6 + Math.sin(now * 0.005) * 0.35;
    ctx.fillStyle = `rgba(226, 232, 240, ${pulse})`;
    ctx.font = 'bold 9px ui-monospace, monospace';
    ctx.fillText('NEUTRAL', 0, 32);
  }

  ctx.restore();
}

export function drawSearchDestroyObjectives(
  ctx: CanvasRenderingContext2D,
  snd: SearchDestroyState,
  now: number,
  worldClockNow: number
) {
  const isPlantedHere = snd.roundPhase === 'planted';
  const pulse = 0.55 + Math.sin(now * 0.008) * 0.35;

  ctx.save();
  ctx.translate(snd.siteX, snd.siteY);

  ctx.fillStyle = isPlantedHere ? `rgba(239, 68, 68, ${pulse * 0.25})` : 'rgba(245, 158, 11, 0.1)';
  ctx.strokeStyle = isPlantedHere ? '#ef4444' : '#f59e0b';
  ctx.lineWidth = isPlantedHere ? 3.5 : 2;
  ctx.setLineDash([10, 6]);
  ctx.beginPath();
  ctx.arc(0, 0, snd.siteRadius, 0, TAU);
  ctx.fill();
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.fillStyle = 'rgba(2, 6, 23, 0.88)';
  ctx.beginPath();
  ctx.roundRect(-28, -14, 56, 28, 6);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = isPlantedHere ? '#fca5a5' : '#fde68a';
  ctx.font = 'bold 11px ui-monospace, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (isPlantedHere && snd.plantEndsAt) {
    const sec = Math.max(0, Math.ceil((snd.plantEndsAt - worldClockNow) / 1000));
    ctx.fillText(`SITE A • ${sec}s`, 0, 0);
  } else {
    ctx.fillText('SITE A', 0, 0);
  }

  ctx.restore();

  if (typeof snd.tokenX === 'number' && typeof snd.tokenY === 'number' && !snd.tokenCarrierId) {
    ctx.save();
    ctx.translate(snd.tokenX, snd.tokenY);
    ctx.fillStyle = '#fbbf24';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 10 + Math.sin(now * 0.008) * 2, 0, TAU);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}

export function drawCompanionUnit(
  ctx: CanvasRenderingContext2D,
  c: CompanionUnit,
  now: number
) {
  ctx.save();
  ctx.translate(c.x, c.y);

  if (c.kind === 'sword') {
    // Spinning throwing blade from Sunday Dagboru
    const spin = now * 0.025;
    ctx.rotate(spin);
    ctx.fillStyle = '#e2e8f0';
    ctx.strokeStyle = '#dc2626';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(14, 0);
    ctx.lineTo(-8, -3.5);
    ctx.lineTo(-12, 0);
    ctx.lineTo(-8, 3.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Royal coral hilt
    ctx.fillStyle = '#fbbf24';
    ctx.fillRect(-10, -5, 3, 10);
  } else if (c.kind === 'dark_spirit') {
    // Cloaked bluish-black Dark Spirit Ghost from Jakiti Jagun
    const floatY = Math.sin(now * 0.01 + c.x * 0.05) * 3;
    ctx.translate(0, floatY);
    ctx.rotate(c.angle);

    const aura = ctx.createRadialGradient(0, 0, 2, 0, 0, 22);
    aura.addColorStop(0, 'rgba(56, 189, 248, 0.55)');
    aura.addColorStop(0.55, 'rgba(15, 23, 42, 0.75)');
    aura.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, 0, 22, 0, TAU);
    ctx.fill();

    // Flowing dark cloak silhouette
    ctx.fillStyle = '#090d1a';
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(12, 0);
    ctx.quadraticCurveTo(0, -11, -14, -6);
    ctx.lineTo(-10, 0);
    ctx.lineTo(-14, 6);
    ctx.quadraticCurveTo(0, 11, 12, 0);
    ctx.fill();
    ctx.stroke();

    // Ghostly cyan-white eyes
    ctx.fillStyle = '#7dd3fc';
    ctx.beginPath();
    ctx.arc(5, -2.5, 1.5, 0, TAU);
    ctx.arc(5, 2.5, 1.5, 0, TAU);
    ctx.fill();
  } else if (c.kind === 'hound') {
    // Robotic metallic red-eyed Hunter Hound (Oyeku Okanran)
    ctx.rotate(c.angle);

    // Metallic grey shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.beginPath();
    ctx.ellipse(0, 2, 13, 8, 0, 0, TAU);
    ctx.fill();

    // Articulated paws
    const step = Math.sin(now * 0.025 + c.x * 0.1) * 3;
    ctx.fillStyle = '#475569';
    ctx.beginPath();
    ctx.arc(6 + step, -7, 2.2, 0, TAU);
    ctx.arc(6 - step, 7, 2.2, 0, TAU);
    ctx.arc(-7 - step, -6.5, 2.2, 0, TAU);
    ctx.arc(-7 + step, 6.5, 2.2, 0, TAU);
    ctx.fill();

    // Metallic armored torso
    const bodyGrad = ctx.createLinearGradient(-11, -6, 11, 6);
    bodyGrad.addColorStop(0, '#94a3b8');
    bodyGrad.addColorStop(1, '#334155');
    ctx.fillStyle = bodyGrad;
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.roundRect(-10, -5.5, 19, 11, 4);
    ctx.fill();
    ctx.stroke();

    // Angular robotic hound head + pointed metallic ears
    ctx.fillStyle = '#64748b';
    ctx.beginPath();
    ctx.moveTo(15, 0);
    ctx.lineTo(7, -5.2);
    ctx.lineTo(4, 0);
    ctx.lineTo(7, 5.2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Pointed metal ears
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.moveTo(6, -4);
    ctx.lineTo(2, -8.5);
    ctx.lineTo(8, -5.5);
    ctx.moveTo(6, 4);
    ctx.lineTo(2, 8.5);
    ctx.lineTo(8, 5.5);
    ctx.fill();

    // Twin glowing RED eyes
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.arc(10.5, -2.1, 1.5, 0, TAU);
    ctx.arc(10.5, 2.1, 1.5, 0, TAU);
    ctx.fill();
  }

  ctx.restore();

  if ((c.kind === 'hound' || c.kind === 'dark_spirit') && c.maxHp > 0 && (c.kind === 'hound' || c.hp < c.maxHp)) {
    const pct = Math.max(0, Math.min(1, c.hp / c.maxHp));
    const barW = 24;
    const barH = 3.5;
    const bx = c.x - barW / 2;
    const by = c.y - 21;

    ctx.save();
    if (c.kind === 'hound') {
      ctx.strokeStyle = 'rgba(239, 68, 68, 0.55)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(c.x, c.y, 16, 0, TAU);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(2, 6, 23, 0.85)';
    ctx.fillRect(bx - 1, by - 1, barW + 2, barH + 2);
    ctx.fillStyle = c.kind === 'hound' ? '#ef4444' : '#38bdf8';
    ctx.fillRect(bx, by, barW * pct, barH);
    ctx.restore();
  }
}

