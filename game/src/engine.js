// engine.js — the rules of Emberfall Tactics with no drawing in them:
// seeded randomness, Dijkstra movement over terrain costs, the combat
// forecast both sides fight by, and the enemy AI that plans a whole turn
// (where to stand, whom to hit, when to heal) before main.js animates it.

import { COLS, ROWS, TERRAIN, CLASSES } from './world.js';

// Deterministic RNG (mulberry32) so a ?seed= battle replays identically.
export function makeRng(seed) {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const key = (x, y) => x + ',' + y;
export const dist = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
export const inBoard = (x, y) => x >= 0 && y >= 0 && x < COLS && y < ROWS;
export const terrainAt = (map, x, y) => TERRAIN[map.rows[y][x]];
export const unitAt = (units, x, y) => units.find((u) => u.hp > 0 && u.x === x && u.y === y);

// Every tile `unit` can end its move on, with the path to each: Dijkstra
// over terrain costs. Enemies block the way entirely; allies may be passed
// through but not stopped on. The start tile is included at cost 0.
export function reachable(map, units, unit, bonus = 0) {
  const budget = CLASSES[unit.cls].move + bonus;
  const best = new Map([[key(unit.x, unit.y), { x: unit.x, y: unit.y, cost: 0, path: [] }]]);
  const queue = [{ x: unit.x, y: unit.y, cost: 0, path: [] }];
  while (queue.length) {
    queue.sort((a, b) => a.cost - b.cost);
    const cur = queue.shift();
    if (cur.cost > best.get(key(cur.x, cur.y)).cost) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = cur.x + dx, y = cur.y + dy;
      if (!inBoard(x, y)) continue;
      const step = terrainAt(map, x, y).cost;
      if (!isFinite(step)) continue;
      const occ = unitAt(units, x, y);
      if (occ && occ.side !== unit.side) continue;
      const cost = cur.cost + step;
      if (cost > budget) continue;
      const k = key(x, y);
      if (best.has(k) && best.get(k).cost <= cost) continue;
      const node = { x, y, cost, path: [...cur.path, { x, y }] };
      best.set(k, node);
      queue.push(node);
    }
  }
  // Cannot stop on an ally's tile (the start tile is the unit's own).
  for (const [k, node] of best) {
    const occ = unitAt(units, node.x, node.y);
    if (occ && occ !== unit) best.delete(k);
  }
  return best;
}

// Tiles a unit could strike from where it stands (its weapon range ring).
export function rangeTiles(unit) {
  const [lo, hi] = CLASSES[unit.cls].range;
  const out = [];
  for (let x = 0; x < COLS; x++) for (let y = 0; y < ROWS; y++) {
    const d = Math.abs(x - unit.x) + Math.abs(y - unit.y);
    if (d >= lo && d <= hi) out.push({ x, y });
  }
  return out;
}

export const inRange = (att, def) => {
  const [lo, hi] = CLASSES[att.cls].range;
  const d = dist(att, def);
  return d >= lo && d <= hi;
};

// The combat forecast: exactly what the panel shows and the dice then roll.
// Terrain speaks in it — high ground adds ATK, charwood soaks damage and
// shaves hit chance — and a rogue striking from behind a foe's facing
// (west of an east-facing enemy, and so on) crits far more often.
export function forecast(map, att, def, opts = {}) {
  const A = CLASSES[att.cls], D = CLASSES[def.cls];
  const tA = terrainAt(map, att.x, att.y), tD = terrainAt(map, def.x, def.y);
  const flank = att.cls === 'rogue' && def.facing &&
    ((def.facing === 'E' && att.x < def.x) || (def.facing === 'W' && att.x > def.x) ||
     (def.facing === 'S' && att.y < def.y) || (def.facing === 'N' && att.y > def.y));
  const dmg = Math.max(1, A.atk + tA.atk - D.def - (def.buffDef || 0) - (opts.ignoreTerrain ? 0 : tD.def));
  const hit = Math.max(45, Math.min(98, 82 + (A.skl - D.skl) * 3 - tD.evade + (opts.hitBonus || 0)));
  const crit = Math.min(60, 8 + Math.max(0, A.skl - D.skl) * 2 + (flank ? 35 : 0));
  let counter = null;
  if (!opts.noCounter && def.hp > dmg && inRange(def, att)) {
    const c = forecast(map, def, att, { noCounter: true });
    counter = { dmg: c.dmg, hit: c.hit, crit: c.crit };
  }
  return { dmg, hit, crit, flank, counter, terrainNote: tD.evade ? `${tD.name} −${tD.evade}% hit` : tA.atk ? `${tA.name} +${tA.atk} ATK` : '' };
}

// Expected value of one attack, the AI's yardstick (and a fair one: it is
// the same forecast the player sees, never hidden numbers).
const expected = (f) => (f.hit / 100) * f.dmg * (1 + f.crit / 100);

// Plan one enemy's whole activation: the best (tile, target) pair by expected
// damage, a kill bonus, a wounded-target bonus, a terrain bonus for where it
// ends up standing, and a penalty for the counterattack it invites. Healers
// mend instead when an ally is badly hurt; the Warden novas a cluster.
// With nobody in reach it advances on the nearest foe, preferring cover.
export function planEnemy(map, units, unit, rng) {
  const foes = units.filter((u) => u.hp > 0 && u.side !== unit.side);
  const reach = reachable(map, units, unit);
  const tiles = [...reach.values()];

  if (unit.cls === 'acolyte' && unit.cd <= 0) {
    const hurt = units.filter((u) => u.hp > 0 && u.side === unit.side && u !== unit && u.hp <= u.maxhp * 0.55)
      .sort((a, b) => a.hp / a.maxhp - b.hp / b.maxhp)[0];
    if (hurt) {
      const spot = tiles.filter((t) => Math.abs(t.x - hurt.x) + Math.abs(t.y - hurt.y) <= 3)
        .sort((a, b) => a.cost - b.cost)[0];
      if (spot) return { moveTo: spot, heal: hurt };
    }
  }
  if (unit.cls === 'warden' && unit.cd <= 0) {
    for (const t of tiles) {
      const ghost = { ...unit, x: t.x, y: t.y };
      const cluster = foes.filter((f) => dist(ghost, f) >= 1 && dist(ghost, f) <= 2);
      const splashed = foes.filter((f) => cluster.some((c) => dist(c, f) <= 1));
      if (cluster.length && splashed.length >= 2) return { moveTo: t, nova: cluster[0] };
    }
  }

  let best = null;
  for (const t of tiles) {
    const ghost = { ...unit, x: t.x, y: t.y };
    const ground = terrainAt(map, t.x, t.y);
    for (const foe of foes) {
      if (!inRange(ghost, foe)) continue;
      const f = forecast(map, ghost, foe);
      let score = expected(f) * 2 + ground.def * 1.5 + ground.evade / 10 - (ground.burns || 0) * 2;
      if (f.dmg >= foe.hp) score += 14;                    // finish them
      score += (1 - foe.hp / foe.maxhp) * 6;               // focus the wounded
      if (foe.cls === 'cleric' || foe.cls === 'mage') score += 3; // hunt the soft
      if (f.counter) score -= expected(f.counter) * 1.2;   // fear the reply
      score += rng() * 0.6;                                // break ties, not plans
      if (!best || score > best.score) best = { moveTo: t, target: foe, score };
    }
  }
  if (best) return best;

  // Nobody in reach: close the distance, ending on the safest ground near
  // the nearest foe (archers keep a respectful two tiles of it).
  const nearest = foes.sort((a, b) => dist(unit, a) - dist(unit, b))[0];
  if (!nearest) return { moveTo: reach.get(key(unit.x, unit.y)) };
  const want = CLASSES[unit.cls].range[0] > 1 ? 3 : 1;
  const spot = tiles.sort((a, b) => {
    const da = Math.abs(Math.abs(a.x - nearest.x) + Math.abs(a.y - nearest.y) - want);
    const db = Math.abs(Math.abs(b.x - nearest.x) + Math.abs(b.y - nearest.y) - want);
    return (da + (terrainAt(map, a.x, a.y).burns || 0)) - (db + (terrainAt(map, b.x, b.y).burns || 0))
      || terrainAt(map, b.x, b.y).def - terrainAt(map, a.x, a.y).def;
  })[0];
  return { moveTo: spot };
}
