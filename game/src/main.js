// main.js — Emberfall Tactics: Ashes of the Ninth Banner. A complete
// turn-based tactics campaign in three maps that end. Owns the battle state,
// mouse and keyboard input, the player/enemy phase flow, combat animation,
// the side panel (unit card, damage forecast, battle log, buttons) and the
// title / map-clear / victory / defeat screens. Rules live in engine.js,
// data in world.js, drawing in render.js, sound in audio.js.
//
// Play: click a blue-banner unit, click a blue tile to move, click a red
// enemy in range to attack (the panel forecasts damage, hit, crit and the
// counterattack first). Q or the Ability button uses the class ability,
// E ends the turn, Tab cycles units, D shows the enemy danger zone,
// arrows + Enter play by keyboard, H help, M mute, R restart the map.

import { COLS, ROWS, MAPS, SQUAD, CLASSES, TERRAIN } from './world.js';
import { makeRng, key, dist, inBoard, terrainAt, unitAt, reachable, rangeTiles, inRange, forecast, planEnemy } from './engine.js';
import { BX, BY, TILE, tileCX, tileCY, drawBoard, wash, cursorBox, drawUnit } from './render.js';
import { sfx, toggleMute } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const PX = 908, PW = 348; // side panel
const params = new URLSearchParams(location.search);
const SHOT = params.get('shot');

const G = {
  screen: 'title', help: false, mapIdx: 0, map: MAPS[0], units: [],
  round: 1, phase: 'player', selected: null, mode: 'move', reach: null,
  cursor: { x: 1, y: 3 }, hover: null, log: [], floaters: [], particles: [],
  banner: null, busy: false, undo: null, danger: false, muted: false,
  rng: makeRng(Number(params.get('seed')) || 20261213),
  stats: { kills: 0, falls: 0, rounds: 0 }, buttons: [], squadHp: null,
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const alive = (side) => G.units.filter((u) => u.hp > 0 && (!side || u.side === side));
const cls = (u) => CLASSES[u.cls];

function log(text, colour = '#d8cbb2') {
  G.log.push({ text, colour });
  if (G.log.length > 40) G.log.shift();
}

function banner(text, sub = '', ms = 1500) {
  G.banner = { text, sub, until: performance.now() + ms };
}

function floater(x, y, text, colour, big = false) {
  G.floaters.push({ x: tileCX(x), y: tileCY(y) - 34, text, colour, big, t0: performance.now() });
}

function burst(x, y, colour, n = 14) {
  for (let i = 0; i < n; i++) {
    const a = G.rng() * Math.PI * 2, v = 30 + G.rng() * 90;
    G.particles.push({ x: tileCX(x), y: tileCY(y), vx: Math.cos(a) * v, vy: Math.sin(a) * v - 40,
      colour, size: 2 + G.rng() * 3, t0: performance.now(), life: 550 + G.rng() * 350 });
  }
}

// ---------- battle setup ----------

let nextId = 1;
function makeUnit(side, clsName, name, x, y, hp) {
  const c = CLASSES[clsName];
  return { id: nextId++, side, cls: clsName, name, x, y, hp: hp ?? c.hp, maxhp: c.hp,
    acted: false, moved: false, cd: 0, buffDef: 0, moveBonus: 0,
    facing: side === 'foe' ? 'W' : 'E', px: tileCX(x), py: tileCY(y), flashUntil: 0, lunge: null };
}

function startMap(idx) {
  G.mapIdx = idx;
  G.map = MAPS[idx];
  G.round = 1;
  G.phase = 'player';
  G.selected = null; G.undo = null; G.busy = false; G.danger = false;
  G.floaters = []; G.particles = [];
  G.units = [
    ...SQUAD.map((s, i) => makeUnit('player', s.cls, s.name, ...G.map.spawns[i],
      G.squadHp ? G.squadHp[i] : undefined)),
    ...G.map.foes.map(([c, name, x, y]) => makeUnit('foe', c, name, x, y)),
  ];
  G.screen = 'battle';
  log(`— ${G.map.name} —`, '#f2c94c');
  log(G.map.objective + '.', '#a8b8d8');
  banner(G.map.name, G.map.objective, 1900);
  const first = alive('player')[0];
  if (first) selectUnit(first, true);
}

function startCampaign() {
  G.stats = { kills: 0, falls: 0, rounds: 0 };
  G.squadHp = null;
  G.log = [];
  startMap(0);
}

// ---------- selection & player actions ----------

function selectUnit(u, quiet = false) {
  if (!u || u.hp <= 0 || u.acted || u.side !== 'player') return;
  G.selected = u;
  G.cursor = { x: u.x, y: u.y };
  G.mode = u.moved ? 'act' : 'move';
  G.reach = u.moved ? null : reachable(G.map, G.units, u, u.moveBonus);
  if (!quiet) sfx.select();
}

function deselect() { G.selected = null; G.reach = null; G.mode = 'move'; }

function targetsInRange(u) {
  return alive('foe').filter((f) => inRange(u, f));
}

function abilityReady(u) { return u.cd <= 0; }
function abilityRange(u) {
  return u.cls === 'cleric' ? [0, 3] : CLASSES[u.cls].range;
}
function abilityTargets(u) {
  const [lo, hi] = abilityRange(u);
  const pool = u.cls === 'cleric' ? alive('player').filter((a) => a.hp < a.maxhp) : alive('foe');
  return pool.filter((t) => { const d = dist(u, t); return d >= lo && d <= hi; });
}

async function animateMove(u, path) {
  for (const step of path) {
    u.facing = step.x > u.x ? 'E' : step.x < u.x ? 'W' : step.y > u.y ? 'S' : 'N';
    const fromX = u.px, fromY = u.py, toX = tileCX(step.x), toY = tileCY(step.y);
    const t0 = performance.now();
    await new Promise((done) => {
      const frame = () => {
        const k = Math.min(1, (performance.now() - t0) / 105);
        u.px = fromX + (toX - fromX) * k;
        u.py = fromY + (toY - fromY) * k;
        if (k < 1) requestAnimationFrame(frame); else done();
      };
      frame();
    });
    u.x = step.x; u.y = step.y;
  }
  u.px = tileCX(u.x); u.py = tileCY(u.y);
}

async function moveSelectedTo(node) {
  const u = G.selected;
  G.busy = true;
  G.undo = { unit: u, x: u.x, y: u.y };
  sfx.move();
  await animateMove(u, node.path);
  u.moved = true;
  u.moveBonus = 0;
  G.mode = 'act';
  G.reach = null;
  G.busy = false;
  maybeAutoWait(u);
}

function maybeAutoWait(u) {
  if (G.selected !== u || u.acted) return;
  const canFight = targetsInRange(u).length > 0;
  const canAbility = abilityReady(u) && !['knight', 'rogue'].includes(u.cls) && abilityTargets(u).length > 0;
  if (!canFight && !canAbility) finishUnit(u, 'waits');
}

function finishUnit(u, verb = 'waits') {
  if (u.acted) return;
  u.acted = true;
  if (verb) log(`${u.name} ${verb}.`);
  if (G.selected === u) deselect();
  G.undo = null;
  if (checkEnd()) return;
  if (alive('player').every((p) => p.acted)) {
    setTimeout(() => { if (G.phase === 'player' && G.screen === 'battle') endPlayerPhase(); }, 450);
  } else {
    const next = alive('player').find((p) => !p.acted);
    if (next) selectUnit(next, true);
  }
}

// One strike, with the forecast's own numbers. Returns true if defender fell.
async function strike(att, def, opts = {}) {
  const f = forecast(G.map, att, def, opts);
  att.facing = def.x > att.x ? 'E' : def.x < att.x ? 'W' : def.y > att.y ? 'S' : 'N';
  att.lunge = { dx: Math.sign(def.x - att.x) * 14, dy: Math.sign(def.y - att.y) * 10, t0: performance.now() };
  ({ knight: sfx.sword, brute: sfx.sword, rogue: sfx.sword, wraith: sfx.sword, warden: sfx.sword,
     archer: sfx.bow, asharcher: sfx.bow, mage: sfx.fire, acolyte: sfx.fire, cleric: sfx.bow }[att.cls] || sfx.sword)();
  await sleep(210);
  const roll = G.rng() * 100;
  if (roll > f.hit) {
    floater(def.x, def.y, 'MISS', '#b8c4d8');
    log(`${att.name} misses ${def.name} (${f.hit}%${f.terrainNote ? ', ' + f.terrainNote : ''}).`, '#b8c4d8');
    sfx.miss();
    return false;
  }
  const crit = G.rng() * 100 < f.crit;
  const dmg = Math.round(f.dmg * (crit ? 1.6 : 1) * (opts.scale || 1));
  def.hp -= dmg;
  def.flashUntil = performance.now() + 180;
  floater(def.x, def.y, crit ? `${dmg} CRIT!` : `−${dmg}`, crit ? '#ffd24c' : '#ff8a6a', crit);
  burst(def.x, def.y, att.cls === 'mage' || att.cls === 'warden' ? '#ff9a4c' : '#e8dcc0', crit ? 22 : 12);
  if (crit) sfx.crit();
  log(`${att.name} hits ${def.name} for ${dmg}${crit ? ' — a critical blow' : ''}${f.flank ? ' from behind' : ''}.`,
    att.side === 'player' ? '#cfe8b8' : '#f0b8a8');
  await sleep(320);
  if (def.hp <= 0) {
    def.hp = 0;
    burst(def.x, def.y, '#ffb060', 30);
    floater(def.x, def.y, 'FALLEN', '#ffd24c', true);
    sfx.death();
    log(`${def.name} falls.`, '#ffd24c');
    if (def.side === 'foe') G.stats.kills++; else G.stats.falls++;
    await sleep(300);
    return true;
  }
  return false;
}

async function attackWith(u, target) {
  G.busy = true;
  const fell = await strike(u, target);
  if (!fell && target.hp > 0 && inRange(target, u)) {
    log(`${target.name} counterattacks!`, '#f0b8a8');
    await strike(target, u, { noCounter: true });
  }
  G.busy = false;
  finishUnit(u, null);
}

async function useAbility(u, target) {
  G.busy = true;
  u.cd = cls(u).cooldown;
  if (u.cls === 'knight') {
    u.buffDef = 5;
    floater(u.x, u.y, 'SHIELDWALL +5 DEF', '#a8d8f0', true);
    burst(u.x, u.y, '#a8d8f0', 16);
    log(`${u.name} raises Shieldwall (+5 DEF).`, '#a8d8f0');
    sfx.bell();
    await sleep(420);
    G.busy = false;
    finishUnit(u, null);
  } else if (u.cls === 'rogue') {
    u.moved = false;
    u.moveBonus = 3;
    floater(u.x, u.y, 'SHADOWSTEP', '#c4a8f0', true);
    burst(u.x, u.y, '#9a7fd4', 18);
    log(`${u.name} shadowsteps — move again, then strike.`, '#c4a8f0');
    sfx.move();
    G.busy = false;
    G.mode = 'move';
    G.reach = reachable(G.map, G.units, u, u.moveBonus);
  } else if (u.cls === 'cleric') {
    const healed = Math.min(13, target.maxhp - target.hp);
    target.hp += healed;
    floater(target.x, target.y, `+${healed} HP`, '#9fe8a8', true);
    burst(target.x, target.y, '#9fe8a8', 18);
    log(`${u.name} mends ${target.name} for ${healed} HP.`, '#9fe8a8');
    sfx.heal();
    await sleep(450);
    G.busy = false;
    finishUnit(u, null);
  } else { // archer Volley / mage Ember Nova: splash around the target
    const nova = u.cls === 'mage';
    log(`${u.name} unleashes ${cls(u).ability} on ${target.name}!`, '#ffb060');
    sfx.fire();
    burst(target.x, target.y, '#ff9a4c', 34);
    const splashed = alive('foe').filter((f) => f !== target && dist(f, target) <= 1);
    await strike(u, target, { ignoreTerrain: nova, noCounter: true });
    for (const f of splashed) {
      if (f.hp > 0) await strike(u, f, { ignoreTerrain: nova, noCounter: true, scale: 0.6, hitBonus: 10 });
    }
    G.busy = false;
    finishUnit(u, null);
  }
}

function tryAbility() {
  const u = G.selected;
  if (!u || u.acted || G.busy || G.phase !== 'player') return;
  if (!abilityReady(u)) { log(`${cls(u).ability} ready in ${u.cd} round${u.cd > 1 ? 's' : ''}.`, '#b8c4d8'); return; }
  if (u.cls === 'knight' || u.cls === 'rogue') { useAbility(u, u); return; }
  G.mode = 'ability';
  sfx.select();
  log(`${u.name}: choose a target for ${cls(u).ability}.`, '#ffb060');
}

// ---------- phases ----------

function burnOnVents(side) {
  for (const u of alive(side)) {
    const t = terrainAt(G.map, u.x, u.y);
    if (t.burns) {
      u.hp -= t.burns;
      floater(u.x, u.y, `−${t.burns} cinder`, '#ff9a4c');
      log(`${u.name} stands on a cinder vent (−${t.burns} HP).`, '#ff9a4c');
      if (u.hp <= 0) {
        u.hp = 0;
        log(`${u.name} falls to the cinders.`, '#ffd24c');
        if (u.side === 'foe') G.stats.kills++; else G.stats.falls++;
      }
    }
  }
}

async function endPlayerPhase() {
  if (G.phase !== 'player' || G.busy || G.screen !== 'battle') return;
  deselect();
  G.phase = 'enemy';
  G.busy = true;
  banner('Enemy phase', 'The ash moves against you', 1100);
  sfx.drum();
  await sleep(950);
  for (const foe of alive('foe')) foe.cd = Math.max(0, foe.cd - 1);
  burnOnVents('foe');
  if (checkEnd()) { G.busy = false; return; }
  for (const foe of [...alive('foe')]) {
    if (foe.hp <= 0 || G.screen !== 'battle') continue;
    if (alive('player').length === 0) break;
    const plan = planEnemy(G.map, G.units, foe, G.rng);
    if (plan.moveTo && plan.moveTo.path.length) {
      sfx.move();
      await animateMove(foe, plan.moveTo.path);
    }
    if (plan.heal) {
      foe.cd = cls(foe).cooldown;
      const healed = Math.min(13, plan.heal.maxhp - plan.heal.hp);
      plan.heal.hp += healed;
      floater(plan.heal.x, plan.heal.y, `+${healed} HP`, '#f0a8b8', true);
      log(`${foe.name} mends ${plan.heal.name} for ${healed} HP.`, '#f0a8b8');
      sfx.heal();
      await sleep(500);
    } else if (plan.nova) {
      foe.cd = cls(foe).cooldown;
      log(`${foe.name} unleashes Ember Nova!`, '#ff8a6a');
      sfx.fire();
      burst(plan.nova.x, plan.nova.y, '#ff9a4c', 34);
      const splashed = alive('player').filter((p) => p !== plan.nova && dist(p, plan.nova) <= 1);
      await strike(foe, plan.nova, { ignoreTerrain: true, noCounter: true });
      for (const p of splashed) if (p.hp > 0) await strike(foe, p, { ignoreTerrain: true, noCounter: true, scale: 0.6, hitBonus: 10 });
    } else if (plan.target && plan.target.hp > 0 && inRange(foe, plan.target)) {
      const fell = await strike(foe, plan.target);
      if (!fell && plan.target.hp > 0 && inRange(plan.target, foe)) {
        log(`${plan.target.name} counterattacks!`, '#cfe8b8');
        await strike(plan.target, foe, { noCounter: true });
      }
    }
    await sleep(240);
    if (checkEnd()) { G.busy = false; return; }
  }
  G.stats.rounds++;
  G.round++;
  G.phase = 'player';
  for (const p of alive('player')) {
    p.acted = false; p.moved = false; p.buffDef = 0; p.moveBonus = 0;
    p.cd = Math.max(0, p.cd - 1);
  }
  burnOnVents('player');
  G.busy = false;
  if (checkEnd()) return;
  banner(`Round ${G.round}`, 'Your move, Banner-keeper', 1100);
  sfx.bell();
  const first = alive('player')[0];
  if (first) selectUnit(first, true);
}

function checkEnd() {
  if (G.screen !== 'battle') return true;
  if (alive('player').length === 0) {
    G.screen = 'defeat';
    sfx.lose();
    return true;
  }
  if (alive('foe').length === 0) {
    // The squad carries its wounds on, mended halfway between maps;
    // the fallen are carried back and rise at half strength.
    G.squadHp = SQUAD.map((s, i) => {
      const u = G.units.find((x) => x.side === 'player' && x.cls === s.cls);
      const max = CLASSES[s.cls].hp;
      return u && u.hp > 0 ? Math.min(max, u.hp + Math.ceil(max / 2)) : Math.ceil(max / 2);
    });
    G.screen = G.mapIdx >= MAPS.length - 1 ? 'victory' : 'clear';
    sfx.win();
    return true;
  }
  return false;
}

// ---------- input ----------

function clickTile(x, y) {
  if (G.screen !== 'battle' || G.phase !== 'player' || G.busy || G.help) return;
  G.cursor = { x, y };
  const clicked = unitAt(G.units, x, y);
  const u = G.selected;
  if (u && G.mode === 'ability') {
    if (clicked && abilityTargets(u).includes(clicked)) { useAbility(u, clicked); return; }
    G.mode = u.moved ? 'act' : 'move';
    if (!u.moved) G.reach = reachable(G.map, G.units, u, u.moveBonus);
    return;
  }
  if (u && clicked && clicked.side === 'foe' && inRange(u, clicked)) { attackWith(u, clicked); return; }
  if (clicked && clicked.side === 'player' && !clicked.acted && clicked !== u) { selectUnit(clicked); return; }
  if (u && clicked === u && !u.moved) { // stay in place
    u.moved = true; G.mode = 'act'; G.reach = null;
    G.undo = { unit: u, x: u.x, y: u.y };
    maybeAutoWait(u);
    return;
  }
  if (u && G.mode === 'move' && G.reach && G.reach.has(key(x, y))) {
    const node = G.reach.get(key(x, y));
    if (node.path.length) moveSelectedTo(node);
    return;
  }
  if (clicked && clicked.side === 'player' && clicked.acted) log(`${clicked.name} has already acted this round.`, '#b8c4d8');
}

function undoMove() {
  const u = G.selected;
  if (!u || !G.undo || G.undo.unit !== u || u.acted || G.busy) return;
  u.x = G.undo.x; u.y = G.undo.y;
  u.px = tileCX(u.x); u.py = tileCY(u.y);
  u.moved = false;
  G.undo = null;
  G.mode = 'move';
  G.reach = reachable(G.map, G.units, u, u.moveBonus);
  sfx.select();
}

canvas.addEventListener('mousemove', (e) => {
  const r = canvas.getBoundingClientRect();
  const mx = (e.clientX - r.left) * (1280 / r.width);
  const my = (e.clientY - r.top) * (720 / r.height);
  const tx = Math.floor((mx - BX) / TILE), ty = Math.floor((my - BY) / TILE);
  G.hover = inBoard(tx, ty) ? { x: tx, y: ty } : null;
  if (G.hover) G.cursor = G.hover;
});

canvas.addEventListener('click', (e) => {
  const r = canvas.getBoundingClientRect();
  const mx = (e.clientX - r.left) * (1280 / r.width);
  const my = (e.clientY - r.top) * (720 / r.height);
  for (const b of G.buttons) {
    if (!b.disabled && mx >= b.x && mx <= b.x + b.w && my >= b.y && my <= b.y + b.h) { b.action(); return; }
  }
  const tx = Math.floor((mx - BX) / TILE), ty = Math.floor((my - BY) / TILE);
  if (inBoard(tx, ty)) clickTile(tx, ty);
});

canvas.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  if (G.mode === 'ability' && G.selected) { G.mode = G.selected.moved ? 'act' : 'move'; }
  else undoMove();
});

window.addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (G.screen === 'title') { if (k === 'enter' || k === ' ') startCampaign(); return; }
  if (G.screen === 'clear') { if (k === 'enter' || k === ' ') startMap(G.mapIdx + 1); return; }
  if (G.screen === 'victory' || G.screen === 'defeat') { if (k === 'enter' || k === 'r') startCampaign(); return; }
  if (k === 'h') { G.help = !G.help; return; }
  if (k === 'm') { G.muted = toggleMute(); return; }
  if (G.help || G.busy) return;
  const moves = { arrowleft: [-1, 0], a: [-1, 0], arrowright: [1, 0], d: null, arrowup: [0, -1], w: [0, -1], arrowdown: [0, 1], s: [0, 1] };
  if (k === 'd') { G.danger = !G.danger; sfx.select(); return; }
  if (moves[k]) {
    G.cursor = { x: Math.max(0, Math.min(COLS - 1, G.cursor.x + moves[k][0])),
                 y: Math.max(0, Math.min(ROWS - 1, G.cursor.y + moves[k][1])) };
    G.hover = G.cursor;
    e.preventDefault();
    return;
  }
  if (k === 'enter' || k === ' ') { clickTile(G.cursor.x, G.cursor.y); e.preventDefault(); }
  else if (k === 'tab') {
    e.preventDefault();
    const ready = alive('player').filter((p) => !p.acted);
    const i = ready.indexOf(G.selected);
    if (ready.length) selectUnit(ready[(i + 1) % ready.length]);
  }
  else if (k === 'e') endPlayerPhase();
  else if (k === 'q') tryAbility();
  else if (k === 'escape') { if (G.mode === 'ability') G.mode = 'act'; else undoMove(); }
  else if (k === 'r') { G.squadHp = G.mapIdx === 0 ? null : G.squadHp; startMap(G.mapIdx); }
  else if (['1', '2', '3', '4', '5'].includes(k)) {
    const u = alive('player')[Number(k) - 1];
    if (u) selectUnit(u);
  }
});

// ---------- drawing ----------

function panel(x, y, w, h, fill = 'rgba(26,20,16,0.92)') {
  ctx.fillStyle = fill;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 10); ctx.fill();
  ctx.strokeStyle = 'rgba(201,164,92,0.55)'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 10); ctx.stroke();
}

function text(str, x, y, size = 15, colour = '#e8dcc0', align = 'left', bold = false) {
  ctx.fillStyle = colour;
  ctx.font = `${bold ? 'bold ' : ''}${size}px Georgia, serif`;
  ctx.textAlign = align;
  ctx.fillText(str, x, y);
}

function button(x, y, w, h, label, action, opts = {}) {
  G.buttons.push({ x, y, w, h, action, disabled: opts.disabled });
  ctx.fillStyle = opts.disabled ? 'rgba(70,60,50,0.7)' : opts.primary ? '#8a4a1c' : 'rgba(60,46,32,0.95)';
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 8); ctx.fill();
  ctx.strokeStyle = opts.primary ? '#f2c94c' : 'rgba(201,164,92,0.7)';
  ctx.lineWidth = opts.primary ? 2 : 1.2;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 8); ctx.stroke();
  text(label, x + w / 2, y + h / 2 + 5, opts.size || 15, opts.disabled ? '#9a8c74' : '#ffe9b8', 'center', true);
}

function dangerTiles() {
  const set = new Set();
  for (const foe of alive('foe')) {
    const reach = reachable(G.map, G.units, foe);
    const [lo, hi] = cls(foe).range;
    for (const t of reach.values()) {
      for (let x = 0; x < COLS; x++) for (let y = 0; y < ROWS; y++) {
        const d = Math.abs(x - t.x) + Math.abs(y - t.y);
        if (d >= lo && d <= hi) set.add(key(x, y));
      }
    }
  }
  return set;
}

function drawBattle(t) {
  // Backdrop and header.
  const grad = ctx.createLinearGradient(0, 0, 0, 720);
  grad.addColorStop(0, '#241a14'); grad.addColorStop(1, '#14100d');
  ctx.fillStyle = grad; ctx.fillRect(0, 0, 1280, 720);
  text('EMBERFALL TACTICS', BX, 38, 27, '#f2c94c', 'left', true);
  text('Ashes of the Ninth Banner', BX + 2, 62, 15, '#c4a87a');
  text(`${G.map.name}  ·  Round ${G.round}  ·  ${G.phase === 'player' ? 'YOUR MOVE' : 'ENEMY PHASE'}`,
    BX + COLS * TILE, 38, 18, G.phase === 'player' ? '#9fe8a8' : '#ff9a7a', 'right', true);
  text(`Foes left: ${alive('foe').length}   ·   Banner standing: ${alive('player').length}/5`,
    BX + COLS * TILE, 62, 15, '#d8cbb2', 'right');

  drawBoard(ctx, G.map, t);

  if (G.danger) for (const k of dangerTiles()) {
    const [x, y] = k.split(',').map(Number);
    wash(ctx, x, y, 'rgba(220,60,40,0.20)');
  }
  const u = G.selected;
  if (u && G.phase === 'player' && G.screen === 'battle') {
    if (G.mode === 'move' && G.reach) {
      for (const node of G.reach.values()) {
        if (node.path.length) wash(ctx, node.x, node.y, 'rgba(90,160,255,0.34)', 'rgba(160,205,255,0.65)');
      }
    }
    // Weapon range ring: red on foes that can be struck right now.
    for (const foe of targetsInRange(u)) {
      wash(ctx, foe.x, foe.y, 'rgba(255,70,50,0.30)', '#ff6a50');
    }
    if (G.mode === 'ability') {
      for (const target of abilityTargets(u)) wash(ctx, target.x, target.y, 'rgba(255,170,60,0.38)', '#ffb060');
      const hov = G.hover && unitAt(G.units, G.hover.x, G.hover.y);
      if (hov && abilityTargets(u).includes(hov) && u.cls !== 'cleric') {
        for (const f of alive('foe')) if (dist(f, hov) <= 1) wash(ctx, f.x, f.y, 'rgba(255,120,40,0.45)', '#ff8a3c');
      }
    }
  }
  if (G.screen === 'battle') cursorBox(ctx, G.cursor.x, G.cursor.y, '#ffe9a8', t);

  const sorted = [...G.units].filter((x) => x.hp > 0).sort((a, b) => a.py - b.py);
  for (const unit of sorted) {
    let cx = unit.px, cy = unit.py;
    if (unit.lunge) {
      const k = (t - unit.lunge.t0) / 260;
      if (k >= 1) unit.lunge = null;
      else { const s = Math.sin(k * Math.PI); cx += unit.lunge.dx * s; cy += unit.lunge.dy * s; }
    }
    drawUnit(ctx, unit, cx, cy, t, {
      dim: unit.side === 'player' && unit.acted && G.phase === 'player',
      flash: t < unit.flashUntil,
      selected: unit === G.selected,
    });
    if (unit.side === 'player' && !unit.acted && G.phase === 'player' && G.screen === 'battle') {
      ctx.fillStyle = '#ffe9a8';
      ctx.beginPath();
      ctx.moveTo(cx - 6, cy - 58 + Math.sin(t / 240 + unit.id) * 2.5);
      ctx.lineTo(cx + 6, cy - 58 + Math.sin(t / 240 + unit.id) * 2.5);
      ctx.lineTo(cx, cy - 49 + Math.sin(t / 240 + unit.id) * 2.5);
      ctx.closePath(); ctx.fill();
    }
  }

  // Particles and floating combat text.
  G.particles = G.particles.filter((p) => t - p.t0 < p.life);
  for (const p of G.particles) {
    const k = (t - p.t0) / 1000;
    ctx.globalAlpha = 1 - (t - p.t0) / p.life;
    ctx.fillStyle = p.colour;
    ctx.beginPath(); ctx.arc(p.x + p.vx * k, p.y + p.vy * k + 130 * k * k, p.size, 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;
  G.floaters = G.floaters.filter((f) => t - f.t0 < 1250);
  for (const f of G.floaters) {
    const k = (t - f.t0) / 1250;
    ctx.globalAlpha = 1 - k * k;
    ctx.font = `bold ${f.big ? 24 : 19}px Georgia, serif`;
    ctx.textAlign = 'center';
    ctx.strokeStyle = 'rgba(10,6,4,0.85)'; ctx.lineWidth = 4;
    ctx.strokeText(f.text, f.x, f.y - k * 42);
    ctx.fillStyle = f.colour;
    ctx.fillText(f.text, f.x, f.y - k * 42);
  }
  ctx.globalAlpha = 1;

  drawPanel(t);

  if (G.banner && t < G.banner.until) {
    const k = Math.min(1, (G.banner.until - t) / 350, (t - (G.banner.until - 1500)) / 250 + 1);
    ctx.globalAlpha = Math.max(0, Math.min(1, k));
    panel(BX + 140, 300, COLS * TILE - 280, 104, 'rgba(20,14,10,0.88)');
    text(G.banner.text, BX + COLS * TILE / 2, 348, 34, '#f2c94c', 'center', true);
    if (G.banner.sub) text(G.banner.sub, BX + COLS * TILE / 2, 380, 17, '#e8dcc0', 'center');
    ctx.globalAlpha = 1;
  }
}

function unitCard(u, x, y, w) {
  const c = cls(u);
  text(`${u.name}`, x, y, 19, u.side === 'foe' ? '#ff9a7a' : '#ffe9b8', 'left', true);
  text(c.label, x + w, y, 14, '#c4a87a', 'right');
  // HP bar
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.beginPath(); ctx.roundRect(x, y + 8, w, 13, 4); ctx.fill();
  ctx.fillStyle = u.hp / u.maxhp < 0.35 ? '#f2c94c' : u.side === 'foe' ? '#e05240' : '#7fc46a';
  ctx.beginPath(); ctx.roundRect(x, y + 8, w * Math.max(0, u.hp / u.maxhp), 13, 4); ctx.fill();
  text(`HP ${Math.max(0, u.hp)}/${u.maxhp}`, x + w / 2, y + 19, 12, '#fff6e0', 'center', true);
  const terr = terrainAt(G.map, u.x, u.y);
  text(`ATK ${c.atk}   DEF ${c.def + (u.buffDef || 0)}   MOV ${c.move}   RNG ${c.range[0]}–${c.range[1]}`,
    x, y + 42, 14.5, '#e8dcc0');
  text(`On ${terr.name}${terr.def ? ` (+${terr.def} DEF` : ''}${terr.evade ? `, −${terr.evade}% to be hit` : ''}${terr.def || terr.evade ? ')' : ''}${terr.burns ? ` — burns ${terr.burns}/round` : ''}`,
    x, y + 62, 13.5, '#a8b8d8');
  if (c.ability !== '—') {
    text(`${c.ability}${u.cd > 0 ? ` (ready in ${u.cd})` : ' — ready'}: ${c.abilityDesc}`,
      x, y + 82, 13.5, u.cd > 0 ? '#9a8c74' : '#ffb060');
  }
  return y + 106;
}

function drawPanel(t) {
  panel(PX, 16, PW, 688);
  const x = PX + 18, w = PW - 36;
  let y = 48;
  text(G.map.objective, x, y, 14.5, '#a8b8d8');
  y += 14;
  ctx.strokeStyle = 'rgba(201,164,92,0.4)';
  ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + w, y); ctx.stroke();
  y += 30;

  const hovUnit = G.hover && unitAt(G.units, G.hover.x, G.hover.y);
  const focus = (hovUnit && hovUnit !== G.selected) ? hovUnit : G.selected;
  if (focus) y = unitCard(focus, x, y, w);
  else { text('Select a unit of the Banner.', x, y, 15, '#c4a87a'); y += 30; }

  // Damage forecast: the heart of tactics — shown before you commit.
  const u = G.selected;
  const foe = hovUnit && hovUnit.side === 'foe' ? hovUnit : null;
  if (u && foe && G.phase === 'player' && G.screen === 'battle') {
    y += 6;
    panel(x - 6, y - 20, w + 12, 104, 'rgba(64,32,20,0.85)');
    if (G.mode === 'ability' && abilityTargets(u).includes(foe)) {
      const f = forecast(G.map, u, foe, { ignoreTerrain: u.cls === 'mage', noCounter: true });
      text(`${cls(u).ability} forecast`, x, y, 16, '#ffb060', 'left', true);
      text(`${u.name} → ${foe.name}:  ${f.dmg} dmg · ${f.hit}% hit · ${f.crit}% crit`, x, y + 24, 14.5, '#ffe9b8');
      const splash = alive('foe').filter((s) => s !== foe && dist(s, foe) <= 1);
      text(splash.length ? `Splash: ${splash.map((s) => s.name).join(', ')} at 60%` : 'No splash targets beside it.',
        x, y + 46, 13.5, '#f0b8a8');
      text('No counterattack. Click to unleash.', x, y + 68, 13.5, '#9fe8a8');
    } else if (inRange(u, foe)) {
      const f = forecast(G.map, u, foe);
      text('Combat forecast', x, y, 16, '#ffb060', 'left', true);
      text(`${u.name} → ${foe.name}:  ${f.dmg} dmg · ${f.hit}% hit · ${f.crit}% crit${f.flank ? ' (behind!)' : ''}`,
        x, y + 24, 14.5, '#ffe9b8');
      if (f.terrainNote) text(f.terrainNote, x, y + 44, 13, '#a8b8d8');
      text(f.dmg >= foe.hp ? 'A killing blow — no counterattack.'
        : f.counter ? `Counter: ${f.counter.dmg} dmg · ${f.counter.hit}% hit`
        : 'No counterattack (out of its range).', x, y + 66, 13.5, f.counter ? '#ff9a7a' : '#9fe8a8');
    } else {
      text('Out of range', x, y, 16, '#ffb060', 'left', true);
      text(`${u.name} strikes at range ${cls(u).range[0]}–${cls(u).range[1]}; ${foe.name} is ${dist(u, foe)} tiles away.`,
        x, y + 24, 13.5, '#ffe9b8');
      text(u.moved ? 'Already moved — Wait, or undo (right-click).' : 'Move into the blue tiles first.',
        x, y + 46, 13.5, '#a8b8d8');
    }
    y += 100;
  } else if (u && G.phase === 'player' && G.screen === 'battle') {
    y += 6;
    const hint = G.mode === 'ability' ? `Choose a target for ${cls(u).ability} (orange).`
      : G.mode === 'move' ? `${u.name}: click a blue tile to move (forest/hills cost 2).`
      : targetsInRange(u).length ? `${u.name}: click a red enemy to attack — forecast on hover.`
      : `${u.name} has no target in range.`;
    text(hint, x, y, 13.5, '#cfe8b8');
    y += 26;
  }

  // Battle log.
  y += 8;
  text('Battle log', x, y, 14, '#c4a87a', 'left', true);
  y += 8;
  const lines = G.log.slice(-6);
  for (const line of lines) {
    y += 19;
    text(line.text.length > 46 ? line.text.slice(0, 45) + '…' : line.text, x, y, 13, line.colour);
  }

  // Buttons, pinned to the panel foot.
  const by = 560;
  const canAct = u && G.phase === 'player' && !G.busy && G.screen === 'battle';
  button(x, by, 152, 40, u ? `${cls(u).ability}${u.cd > 0 ? ` (${u.cd})` : ''} [Q]` : 'Ability [Q]',
    tryAbility, { disabled: !canAct || !abilityReady(u), size: 13.5 });
  button(x + 160, by, 152, 40, 'Wait', () => { if (u) finishUnit(u); }, { disabled: !canAct });
  button(x, by + 48, 152, 40, 'Undo move', undoMove, { disabled: !canAct || !G.undo });
  button(x + 160, by + 48, 152, 40, 'End turn [E]', endPlayerPhase,
    { disabled: G.phase !== 'player' || G.busy || G.screen !== 'battle', primary: true });
  text('Tab next unit · D danger zone · H help · M mute', x + w / 2, by + 112, 12.5, '#9a8c74', 'center');
  text('Arrows + Enter also play · R restart map', x + w / 2, by + 130, 12.5, '#9a8c74', 'center');
}

function drawTitle(t) {
  const grad = ctx.createLinearGradient(0, 0, 0, 720);
  grad.addColorStop(0, '#1c1420'); grad.addColorStop(0.55, '#3c2118'); grad.addColorStop(1, '#14100d');
  ctx.fillStyle = grad; ctx.fillRect(0, 0, 1280, 720);
  // Ashfall.
  for (let i = 0; i < 90; i++) {
    const ax = (i * 173 + t / 28 * (1 + (i % 5) / 4)) % 1300 - 10;
    const ay = (i * 97 + t / 16 * (1 + (i % 3) / 3)) % 740 - 10;
    ctx.fillStyle = i % 7 === 0 ? 'rgba(255,150,70,0.8)' : 'rgba(230,220,200,0.35)';
    ctx.beginPath(); ctx.arc(ax, ay, i % 7 === 0 ? 2.2 : 1.5, 0, 7); ctx.fill();
  }
  // The hill and the Ninth Banner.
  ctx.fillStyle = '#241a12';
  ctx.beginPath();
  ctx.moveTo(0, 720); ctx.quadraticCurveTo(340, 470, 640, 560);
  ctx.quadraticCurveTo(940, 640, 1280, 540); ctx.lineTo(1280, 720); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#0f0a08'; ctx.lineWidth = 7; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(640, 560); ctx.lineTo(640, 330); ctx.stroke();
  const wave = Math.sin(t / 300) * 8;
  ctx.fillStyle = '#8a2c1c';
  ctx.beginPath();
  ctx.moveTo(640, 336);
  ctx.quadraticCurveTo(720, 322 + wave, 792, 344 + wave);
  ctx.quadraticCurveTo(720, 372 + wave, 640, 392);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#f2c94c';
  ctx.font = 'bold 30px Georgia, serif'; ctx.textAlign = 'center';
  ctx.fillText('IX', 688, 372 + wave / 2);
  // Five silhouettes on the hill.
  SQUAD.forEach((s, i) => {
    const fake = { id: i + 1, side: 'player', cls: s.cls, name: s.name, hp: CLASSES[s.cls].hp,
      maxhp: CLASSES[s.cls].hp, facing: 'E', buffDef: 0 };
    drawUnit(ctx, fake, 470 + i * 86, 596 - Math.abs(i - 2) * -8, t, {});
  });

  text('EMBERFALL TACTICS', 640, 128, 64, '#f2c94c', 'center', true);
  text('Ashes of the Ninth Banner', 640, 168, 26, '#e8dcc0', 'center');
  text('Five of the Banner remain. Three maps of ash stand between them and the Cinder Warden.',
    640, 206, 17, '#c4a87a', 'center');
  text('Grid tactics: move, read the forecast, strike — terrain, abilities and counters decide who falls.',
    640, 232, 16, '#a8b8d8', 'center');
  button(490, 262, 300, 54, 'Raise the Banner  [Enter]', startCampaign, { primary: true, size: 19 });
  text('Click a unit → blue tile to move → red enemy to attack · Q ability · E end turn · D danger · H help',
    640, 700, 14.5, '#9a8c74', 'center');
}

function drawOverlay(t) {
  ctx.fillStyle = 'rgba(10,7,5,0.62)';
  ctx.fillRect(0, 0, 1280, 720);
  panel(340, 170, 600, 380, 'rgba(26,20,16,0.97)');
  const cx = 640;
  if (G.screen === 'clear') {
    text(`${G.map.name} — WON`, cx, 248, 36, '#f2c94c', 'center', true);
    text('The ford is yours. The Banner mends halfway and marches on.', cx, 288, 17, '#e8dcc0', 'center');
    text(`Rounds so far: ${G.stats.rounds + G.round}   ·   Foes felled: ${G.stats.kills}   ·   Banner fallen: ${G.stats.falls}`,
      cx, 336, 16, '#a8b8d8', 'center');
    text(`Next: ${MAPS[G.mapIdx + 1].name} — ${MAPS[G.mapIdx + 1].objective}`, cx, 374, 15.5, '#c4a87a', 'center');
    button(cx - 150, 420, 300, 54, 'March on  [Enter]', () => startMap(G.mapIdx + 1), { primary: true, size: 18 });
  } else if (G.screen === 'victory') {
    const rounds = G.stats.rounds + G.round;
    const grade = G.stats.falls === 0 && rounds <= 16 ? 'S — the Banner unbroken'
      : G.stats.falls <= 2 ? 'A — ash on every boot' : G.stats.falls <= 5 ? 'B — a hard road home' : 'C — the ash nearly won';
    text('THE ASHFALL ENDS', cx, 248, 40, '#f2c94c', 'center', true);
    text('The Cinder Warden is fallen. The Ninth Banner still flies.', cx, 290, 17, '#e8dcc0', 'center');
    text(`Campaign: ${rounds} rounds · ${G.stats.kills} foes felled · ${G.stats.falls} of the Banner fell`,
      cx, 340, 16.5, '#a8b8d8', 'center');
    text(`Grade: ${grade}`, cx, 380, 20, '#9fe8a8', 'center', true);
    button(cx - 150, 420, 300, 54, 'Play again  [Enter]', startCampaign, { primary: true, size: 18 });
  } else if (G.screen === 'defeat') {
    text('THE BANNER FALLS', cx, 248, 40, '#ff9a7a', 'center', true);
    text(`On ${G.map.name}, in round ${G.round}, the last of the five went down.`, cx, 290, 17, '#e8dcc0', 'center');
    text('Use the charwood. Mind the counterattack. Press D before you commit.', cx, 330, 15.5, '#a8b8d8', 'center');
    button(cx - 150, 420, 300, 54, 'Raise it again  [Enter]', startCampaign, { primary: true, size: 18 });
  }
}

function drawHelp() {
  ctx.fillStyle = 'rgba(10,7,5,0.7)';
  ctx.fillRect(0, 0, 1280, 720);
  panel(290, 90, 700, 540, 'rgba(26,20,16,0.98)');
  const x = 340;
  let y = 150;
  text('How to command the Banner', x, y, 30, '#f2c94c', 'left', true); y += 44;
  const lines = [
    'Each round: move and act with all five of the Banner, then the enemy moves.',
    'Click a unit (gold arrow = ready), click a blue tile to move, click a red',
    'enemy in range to attack. Hover any enemy first: the panel forecasts',
    'damage, hit %, crit % and the counterattack — and why a shot might miss.',
    '',
    'Terrain matters: charwood +1 DEF and −15% to be hit, high ground +2 ATK,',
    'cinder vents +2 ATK but burn 3 HP a round, ruins and the ford block movement.',
    'Forest and hills cost 2 movement. Archers cannot shoot adjacent foes.',
    '',
    'Abilities [Q]: Shieldwall, Volley and Ember Nova (splash), Mend (heal),',
    'Shadowstep (move again, strike from behind for +35% crit).',
    '',
    'Keys: Tab next unit · E end turn · D enemy danger zone · arrows + Enter',
    'to play by keyboard · right-click / Esc undo a move · R restart · M mute.',
    'Rout every foe on all three maps. Wounds mend halfway between maps;',
    'the fallen rise at half strength. Fell the Cinder Warden to end the ashfall.',
  ];
  for (const line of lines) { text(line, x, y, 16.5, '#e8dcc0'); y += 27; }
  button(540, 560, 200, 46, 'Back  [H]', () => { G.help = false; }, { primary: true });
}

// ---------- screenshot scenes (?shot=…) ----------
// Deterministic mid-battle poses of the real game, for screenshots/.

function place(name, x, y, hp) {
  const u = G.units.find((v) => v.name === name);
  if (u) { u.x = x; u.y = y; u.px = tileCX(x); u.py = tileCY(y); if (hp) u.hp = hp; }
  return u;
}

function applyShot(name) {
  G.log = [];
  if (name === 'cover') {
    startMap(0);
    G.round = 2; G.stats.rounds = 1;
    place('Ser Kael', 7, 4, 24); place('Wren', 7, 3, 20); place('Mira', 4, 4, 18);
    place('Sana', 3, 5, 21); place('Tamsin', 6, 4, 19);
    const brute = place('Husk Brute', 10, 3, 21);
    G.units.filter((u) => u.name === 'Husk Brute')[1].hp = 30;
    G.units.find((u) => u.cls === 'wraith').hp = 12;
    log('Round 2 — the warband holds the far bank.', '#f2c94c');
    log('Tamsin hits Cinder Wraith for 9 — a critical blow.', '#cfe8b8');
    log('Ser Kael raises Shieldwall (+5 DEF).', '#a8d8f0');
    log('Wren: click a blue tile to move, or strike the brute.', '#cfe8b8');
    G.banner = null;
    selectUnit(G.units.find((u) => u.name === 'Wren'), true);
    G.hover = { x: brute.x, y: brute.y }; G.cursor = G.hover;
  } else if (name === 'nova') {
    startMap(1);
    G.round = 3;
    place('Ser Kael', 6, 4, 22); place('Wren', 6, 5, 17); place('Mira', 8, 4, 18);
    place('Sana', 5, 4, 21); place('Tamsin', 8, 5, 22);
    const brutes = G.units.filter((u) => u.name === 'Husk Brute');
    brutes[0].x = 9; brutes[0].y = 4; brutes[0].px = tileCX(9); brutes[0].py = tileCY(4); brutes[0].hp = 19;
    const acolytes = G.units.filter((u) => u.name === 'Ash Acolyte');
    const target = acolytes[0]; target.hp = 14;
    const wraiths = G.units.filter((u) => u.name === 'Cinder Wraith');
    wraiths[1].x = 10; wraiths[1].y = 5; wraiths[1].px = tileCX(10); wraiths[1].py = tileCY(5); wraiths[1].hp = 11;
    log('The acolytes cluster in the chapel doorway.', '#f2c94c');
    log('Mira: choose a target for Ember Nova.', '#ffb060');
    G.banner = null;
    selectUnit(G.units.find((u) => u.name === 'Mira'), true);
    G.mode = 'ability';
    G.hover = { x: target.x, y: target.y }; G.cursor = G.hover;
  } else if (name === 'boss') {
    startMap(2);
    G.round = 4;
    place('Ser Kael', 4, 2, 26); place('Wren', 3, 4, 20); place('Mira', 5, 4, 15);
    place('Sana', 6, 5, 21); place('Tamsin', 7, 2, 22);
    G.units.find((u) => u.cls === 'warden').hp = 38;
    const brutes = G.units.filter((u) => u.name === 'Husk Brute');
    brutes[0].hp = 18;
    G.units.filter((u) => u.name === 'Cinder Wraith')[0].hp = 9;
    log('The Cinder Warden watches from the throne.', '#ff9a7a');
    log('Wren hits Husk Brute for 8.', '#cfe8b8');
    log('Ser Kael: click a blue tile to move, or strike.', '#cfe8b8');
    G.banner = null;
    selectUnit(G.units.find((u) => u.name === 'Ser Kael'), true);
    G.hover = { x: brutes[0].x, y: brutes[0].y }; G.cursor = G.hover;
  } else if (name === 'victory') {
    startMap(2);
    G.round = 6; G.stats = { kills: 21, falls: 1, rounds: 11 };
    for (const foe of alive('foe')) foe.hp = 0;
    G.banner = null;
    checkEnd();
  }
}

// ---------- main loop ----------

function frame(t) {
  G.buttons = [];
  if (G.screen === 'title') drawTitle(t);
  else {
    drawBattle(t);
    if (G.screen !== 'battle') drawOverlay(t);
  }
  if (G.help) drawHelp();
  requestAnimationFrame(frame);
}

if (SHOT) applyShot(SHOT);
requestAnimationFrame(frame);
