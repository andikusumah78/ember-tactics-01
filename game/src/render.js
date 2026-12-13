// render.js — all canvas drawing for Emberfall Tactics: the ash-grey board
// and its terrain (charwood, high ground, the ember ford, ruins, cinder
// vents), and ten unit silhouettes distinct enough to read at a glance —
// shield and plume, bow, pointed hat, sun-staff, twin daggers, horns, ghost.
// Everything is drawn from shapes; there are no image assets.

import { COLS, ROWS, CLASSES } from './world.js';

export const BX = 24, BY = 88, TILE = 72;
export const tileCX = (x) => BX + x * TILE + TILE / 2;
export const tileCY = (y) => BY + y * TILE + TILE / 2;

// Stable per-tile speckle so the board texture never shimmers between frames.
const hash = (x, y, n) => {
  let h = (x * 374761393 + y * 668265263 + n * 974634211) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

export function drawBoard(ctx, map, t) {
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
    const px = BX + x * TILE, py = BY + y * TILE, g = map.rows[y][x];
    const base = g === '~' ? '#274b5c' : g === 'F' ? '#33402c' : g === 'H' ? '#5c4c38'
      : g === '#' ? '#4a423c' : g === 'E' ? '#4c2c20' : ((x + y) % 2 ? '#565049' : '#5f584e');
    ctx.fillStyle = base;
    ctx.fillRect(px, py, TILE, TILE);
    // Ash speckle and a soft top-light on every tile.
    ctx.fillStyle = 'rgba(255,240,214,0.05)';
    ctx.fillRect(px, py, TILE, 10);
    for (let i = 0; i < 5; i++) {
      ctx.fillStyle = hash(x, y, i) > 0.5 ? 'rgba(0,0,0,0.14)' : 'rgba(255,244,220,0.07)';
      ctx.beginPath();
      ctx.arc(px + 8 + hash(x, y, i + 9) * 56, py + 8 + hash(x, y, i + 20) * 56, 1.6 + hash(x, y, i + 30) * 2.4, 0, 7);
      ctx.fill();
    }
    if (g === 'F') drawCharwood(ctx, px, py, x, y);
    else if (g === 'H') drawHill(ctx, px, py);
    else if (g === '~') drawFord(ctx, px, py, x, y, t);
    else if (g === '#') drawRuin(ctx, px, py, x, y);
    else if (g === 'E') drawVent(ctx, px, py, x, y, t);
    ctx.strokeStyle = 'rgba(20,14,8,0.45)';
    ctx.lineWidth = 1;
    ctx.strokeRect(px + 0.5, py + 0.5, TILE - 1, TILE - 1);
  }
  ctx.strokeStyle = '#c9a45c';
  ctx.lineWidth = 3;
  ctx.strokeRect(BX - 2, BY - 2, COLS * TILE + 4, ROWS * TILE + 4);
}

function drawCharwood(ctx, px, py, x, y) {
  for (let i = 0; i < 3; i++) {
    const tx = px + 16 + hash(x, y, i + 40) * 40, ty = py + 44 + hash(x, y, i + 50) * 18;
    ctx.strokeStyle = '#241a12'; ctx.lineWidth = 4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(tx + 2, ty - 24); ctx.stroke();
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(tx + 2, ty - 18); ctx.lineTo(tx - 9, ty - 30);
    ctx.moveTo(tx + 2, ty - 21); ctx.lineTo(tx + 12, ty - 33);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,122,60,0.85)';
    ctx.beginPath(); ctx.arc(tx + 2, ty - 26, 2.2, 0, 7); ctx.fill();
  }
}

function drawHill(ctx, px, py) {
  ctx.fillStyle = '#6d5a40';
  ctx.beginPath();
  ctx.moveTo(px + 6, py + 60); ctx.lineTo(px + 36, py + 18); ctx.lineTo(px + 66, py + 60);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#83704f';
  ctx.beginPath();
  ctx.moveTo(px + 36, py + 18); ctx.lineTo(px + 66, py + 60); ctx.lineTo(px + 36, py + 60);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(255,230,180,0.5)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(px + 28, py + 30); ctx.lineTo(px + 36, py + 20); ctx.lineTo(px + 44, py + 30); ctx.stroke();
}

function drawFord(ctx, px, py, x, y, t) {
  ctx.strokeStyle = 'rgba(160,220,235,0.55)'; ctx.lineWidth = 2.5; ctx.lineCap = 'round';
  for (let i = 0; i < 3; i++) {
    const wy = py + 16 + i * 20, off = Math.sin(t / 700 + x * 1.3 + i * 2.1) * 5;
    ctx.beginPath();
    ctx.moveTo(px + 8 + off, wy);
    ctx.quadraticCurveTo(px + 26 + off, wy - 6, px + 44 + off, wy);
    ctx.quadraticCurveTo(px + 56 + off, wy + 4, px + 64 + off, wy);
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(255,150,70,0.20)';
  ctx.fillRect(px, py + TILE - 12, TILE, 12);
}

function drawRuin(ctx, px, py, x, y) {
  ctx.fillStyle = '#6a6058';
  ctx.fillRect(px + 10, py + 22, 20, 40);
  ctx.fillRect(px + 42, py + 34, 16, 28);
  ctx.fillStyle = '#7d7268';
  ctx.fillRect(px + 8, py + 16, 24, 8);
  ctx.fillRect(px + 40, py + 28, 20, 7);
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.fillRect(px + 18, py + 30 + hash(x, y, 3) * 12, 4, 14);
  ctx.fillStyle = '#59504a';
  ctx.beginPath(); ctx.arc(px + 34, py + 62, 7, 0, 7); ctx.fill();
}

function drawVent(ctx, px, py, x, y, t) {
  const glow = 0.55 + Math.sin(t / 380 + x * 2 + y) * 0.25;
  const grad = ctx.createRadialGradient(px + 36, py + 40, 4, px + 36, py + 40, 34);
  grad.addColorStop(0, `rgba(255,170,60,${glow})`);
  grad.addColorStop(0.5, 'rgba(230,80,30,0.45)');
  grad.addColorStop(1, 'rgba(120,30,10,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(px, py, TILE, TILE);
  ctx.strokeStyle = 'rgba(255,190,90,0.8)'; ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(px + 14, py + 52); ctx.lineTo(px + 30, py + 40); ctx.lineTo(px + 42, py + 48); ctx.lineTo(px + 58, py + 34);
  ctx.stroke();
}

// A translucent tile wash (move range, weapon range, danger, splash).
export function wash(ctx, x, y, fill, stroke) {
  const px = BX + x * TILE, py = BY + y * TILE;
  ctx.fillStyle = fill;
  ctx.fillRect(px + 2, py + 2, TILE - 4, TILE - 4);
  if (stroke) {
    ctx.strokeStyle = stroke; ctx.lineWidth = 2;
    ctx.strokeRect(px + 3, py + 3, TILE - 6, TILE - 6);
  }
}

export function cursorBox(ctx, x, y, colour, t) {
  const px = BX + x * TILE, py = BY + y * TILE, c = 14 + Math.sin(t / 220) * 2;
  ctx.strokeStyle = colour; ctx.lineWidth = 3.5; ctx.lineCap = 'round';
  for (const [cx, cy, dx, dy] of [[px + 3, py + 3, 1, 1], [px + TILE - 3, py + 3, -1, 1],
    [px + 3, py + TILE - 3, 1, -1], [px + TILE - 3, py + TILE - 3, -1, -1]]) {
    ctx.beginPath();
    ctx.moveTo(cx + dx * c, cy); ctx.lineTo(cx, cy); ctx.lineTo(cx, cy + dy * c);
    ctx.stroke();
  }
}

// One unit, drawn at pixel centre (cx, cy) so movement animation is free.
// `opts`: dim (already acted), flash (just hit), selected ring.
export function drawUnit(ctx, unit, cx, cy, t, opts = {}) {
  const cls = CLASSES[unit.cls];
  const foe = unit.side === 'foe';
  const big = unit.cls === 'brute' || unit.cls === 'warden';
  const s = big ? 1.22 : 1;
  const bob = Math.sin(t / 420 + unit.id * 1.7) * 1.6;
  const flip = unit.facing === 'W' ? -1 : 1;
  ctx.save();
  ctx.translate(cx, cy + bob);
  if (opts.dim) ctx.globalAlpha = 0.55;
  // Ground shadow and side ring: gold for the Banner, ember-red for foes.
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath(); ctx.ellipse(0, 27, 20 * s, 6, 0, 0, 7); ctx.fill();
  ctx.strokeStyle = opts.selected ? '#ffe9a8' : foe ? 'rgba(255,90,60,0.75)' : 'rgba(255,205,110,0.75)';
  ctx.lineWidth = opts.selected ? 3.5 : 2;
  ctx.beginPath(); ctx.ellipse(0, 27, 21 * s, 7, 0, 0, 7); ctx.stroke();
  ctx.scale(flip * s, s);

  const cloak = foe ? '#4a2430' : '#2c3a5c';
  const trim = cls.hue;
  if (unit.cls === 'wraith') ctx.globalAlpha *= 0.88;
  // Cloak body.
  ctx.fillStyle = opts.flash ? '#ffffff' : cloak;
  ctx.beginPath();
  ctx.moveTo(-13, 26); ctx.quadraticCurveTo(-15, -6, -7, -14);
  ctx.lineTo(7, -14); ctx.quadraticCurveTo(15, -6, 13, 26);
  ctx.quadraticCurveTo(0, 20, -13, 26);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = trim;
  ctx.fillRect(-2.5, -13, 5, 34);
  // Head.
  ctx.fillStyle = opts.flash ? '#fff' : unit.cls === 'wraith' ? '#cfc4e8' : '#e8c39a';
  ctx.beginPath(); ctx.arc(0, -20, 8.5, 0, 7); ctx.fill();
  ctx.fillStyle = '#241a12';
  ctx.beginPath(); ctx.arc(3, -20, 1.6, 0, 7); ctx.fill();

  ctx.lineCap = 'round';
  if (unit.cls === 'knight') {
    ctx.fillStyle = '#b9c2cc';
    ctx.beginPath(); ctx.arc(0, -22, 9.5, Math.PI, 0); ctx.fill();
    ctx.fillRect(-9.5, -22, 19, 4);
    ctx.strokeStyle = '#e8b34b'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(-2, -31); ctx.quadraticCurveTo(-12, -34, -14, -24); ctx.stroke();
    ctx.fillStyle = '#8a97a5'; // shield
    ctx.beginPath(); ctx.moveTo(10, -10); ctx.lineTo(22, -7); ctx.lineTo(21, 12); ctx.lineTo(15, 20); ctx.lineTo(10, 12);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#e8b34b'; ctx.fillRect(14.5, -6, 3, 18);
    ctx.strokeStyle = '#dfe6ee'; ctx.lineWidth = 3.5; // sword
    ctx.beginPath(); ctx.moveTo(-12, 2); ctx.lineTo(-22, -14); ctx.stroke();
  } else if (unit.cls === 'archer' || unit.cls === 'asharcher') {
    ctx.fillStyle = foe ? '#5c2c28' : '#3c5c34';
    ctx.beginPath(); ctx.arc(0, -21, 10, Math.PI * 0.95, Math.PI * 2.05); ctx.lineTo(9, -12); ctx.lineTo(-9, -12);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#8a5c34'; ctx.lineWidth = 3.5; // bow
    ctx.beginPath(); ctx.arc(14, -2, 17, -1.25, 1.25); ctx.stroke();
    ctx.strokeStyle = 'rgba(240,240,230,0.85)'; ctx.lineWidth = 1.4;
    const bx = 14 + Math.cos(1.25) * 17, by = Math.sin(1.25) * 17;
    ctx.beginPath(); ctx.moveTo(bx, -2 - by); ctx.lineTo(bx - 5, -2); ctx.lineTo(bx, -2 + by); ctx.stroke();
    ctx.strokeStyle = '#dfe6ee'; ctx.lineWidth = 2; // nocked arrow
    ctx.beginPath(); ctx.moveTo(bx - 5, -2); ctx.lineTo(28, -2); ctx.stroke();
  } else if (unit.cls === 'mage' || unit.cls === 'acolyte') {
    ctx.fillStyle = foe ? '#5c2438' : '#7a3c14';
    ctx.beginPath(); ctx.moveTo(-11, -24); ctx.lineTo(3, -46); ctx.lineTo(11, -24); ctx.closePath(); ctx.fill();
    ctx.fillRect(-13, -26, 26, 4);
    ctx.strokeStyle = '#6a4a2c'; ctx.lineWidth = 3.5; // staff
    ctx.beginPath(); ctx.moveTo(15, 24); ctx.lineTo(18, -22); ctx.stroke();
    const glow = 0.7 + Math.sin(t / 300 + unit.id) * 0.3;
    ctx.fillStyle = foe ? `rgba(255,90,120,${glow})` : `rgba(255,150,60,${glow})`;
    ctx.beginPath(); ctx.arc(18, -27, 6, 0, 7); ctx.fill();
    ctx.fillStyle = '#fff2d8';
    ctx.beginPath(); ctx.arc(18, -27, 2.4, 0, 7); ctx.fill();
  } else if (unit.cls === 'cleric') {
    ctx.fillStyle = '#e8dcc0';
    ctx.beginPath(); ctx.arc(0, -21, 10.5, Math.PI * 0.9, Math.PI * 2.1); ctx.lineTo(10, -10); ctx.lineTo(-10, -10);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#8a6a3c'; ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.moveTo(15, 24); ctx.lineTo(15, -18); ctx.stroke();
    ctx.strokeStyle = '#f2c94c'; ctx.lineWidth = 3; // sun disc
    ctx.beginPath(); ctx.arc(15, -25, 6.5, 0, 7); ctx.stroke();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(15 + Math.cos(a) * 8, -25 + Math.sin(a) * 8);
      ctx.lineTo(15 + Math.cos(a) * 11, -25 + Math.sin(a) * 11);
      ctx.stroke();
    }
  } else if (unit.cls === 'rogue') {
    ctx.fillStyle = '#3c2c54';
    ctx.beginPath(); ctx.arc(0, -21, 10, Math.PI * 0.9, Math.PI * 2.1); ctx.lineTo(10, -11); ctx.lineTo(-10, -11);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#241a12'; ctx.fillRect(-6, -17, 13, 4); // mask
    ctx.strokeStyle = '#dfe6ee'; ctx.lineWidth = 3; // twin daggers
    ctx.beginPath(); ctx.moveTo(12, 4); ctx.lineTo(23, -6); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-12, 6); ctx.lineTo(-21, -2); ctx.stroke();
  } else if (unit.cls === 'brute') {
    ctx.strokeStyle = '#d8cbb2'; ctx.lineWidth = 4.5; // horns
    ctx.beginPath(); ctx.moveTo(-7, -26); ctx.quadraticCurveTo(-17, -30, -18, -20); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(7, -26); ctx.quadraticCurveTo(17, -30, 18, -20); ctx.stroke();
    ctx.fillStyle = '#6a3a34'; ctx.fillRect(-14, -14, 28, 10); // bare chest plate
    ctx.strokeStyle = '#5c4a3a'; ctx.lineWidth = 5; // maul
    ctx.beginPath(); ctx.moveTo(14, 14); ctx.lineTo(24, -12); ctx.stroke();
    ctx.fillStyle = '#8a7a68'; ctx.fillRect(17, -22, 15, 12);
  } else if (unit.cls === 'wraith') {
    ctx.fillStyle = 'rgba(160,140,210,0.5)';
    ctx.beginPath();
    ctx.moveTo(-12, 26); ctx.quadraticCurveTo(-6, 14, -2, 26); ctx.quadraticCurveTo(3, 14, 8, 26);
    ctx.quadraticCurveTo(12, 16, 12, 4); ctx.lineTo(-12, 4); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#2c1c44';
    ctx.beginPath(); ctx.arc(-3, -20, 2, 0, 7); ctx.arc(4, -20, 2, 0, 7); ctx.fill();
    ctx.strokeStyle = 'rgba(200,180,255,0.9)'; ctx.lineWidth = 3; // spectral claws
    ctx.beginPath(); ctx.moveTo(12, 0); ctx.lineTo(23, -8); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(12, 6); ctx.lineTo(24, 2); ctx.stroke();
  } else if (unit.cls === 'warden') {
    ctx.fillStyle = '#5c1c14'; // great cape
    ctx.beginPath(); ctx.moveTo(-8, -16); ctx.lineTo(-24, 28); ctx.lineTo(2, 24); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#2c2c34'; ctx.lineWidth = 5; // crown horns
    ctx.beginPath(); ctx.moveTo(-6, -27); ctx.quadraticCurveTo(-16, -42, -8, -48); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(6, -27); ctx.quadraticCurveTo(16, -42, 8, -48); ctx.stroke();
    ctx.fillStyle = `rgba(255,${120 + Math.sin(t / 260) * 40 | 0},50,0.95)`; // ember heart
    ctx.beginPath(); ctx.arc(0, -4, 5.5, 0, 7); ctx.fill();
    ctx.strokeStyle = '#3c3c46'; ctx.lineWidth = 5; // greatsword
    ctx.beginPath(); ctx.moveTo(13, 16); ctx.lineTo(27, -20); ctx.stroke();
    ctx.strokeStyle = '#ff7a3c'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(15, 10); ctx.lineTo(26, -17); ctx.stroke();
  }
  ctx.restore();

  // HP bar with numbers, readable at screenshot size.
  const w = 46, frac = Math.max(0, unit.hp / unit.maxhp);
  ctx.fillStyle = 'rgba(12,8,6,0.8)';
  ctx.fillRect(cx - w / 2 - 1, cy + 33, w + 2, 9);
  ctx.fillStyle = foe ? '#e05240' : '#7fc46a';
  if (frac < 0.35) ctx.fillStyle = '#f2c94c';
  ctx.fillRect(cx - w / 2, cy + 34, w * frac, 7);
  ctx.fillStyle = '#fff6e0';
  ctx.font = 'bold 10px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText(`${Math.max(0, unit.hp)}`, cx, cy + 41.5);
  if (unit.buffDef > 0) {
    ctx.fillStyle = '#a8d8f0';
    ctx.font = 'bold 11px Georgia, serif';
    ctx.fillText('🛡', cx + 26, cy - 26);
  }
}
