// world.js — the static data of Emberfall Tactics: terrain, unit classes and
// the three campaign maps. No state lives here; engine.js reads these tables
// to move and fight, render.js reads them to draw, main.js owns the battle.

export const COLS = 12;
export const ROWS = 8;

// Terrain keyed by the map glyph. cost is movement points to enter (Infinity
// blocks), def is flat damage soaked, evade is hit-chance shaved off attacks
// against a unit standing there, atk is a bonus for a unit attacking from it.
export const TERRAIN = {
  '.': { name: 'Ashen plain', cost: 1, def: 0, evade: 0, atk: 0 },
  F: { name: 'Charwood', cost: 2, def: 1, evade: 15, atk: 0 },
  H: { name: 'High ground', cost: 2, def: 1, evade: 5, atk: 2 },
  '~': { name: 'Ember ford', cost: Infinity, def: 0, evade: 0, atk: 0 },
  '#': { name: 'Fallen ruin', cost: Infinity, def: 0, evade: 0, atk: 0 },
  E: { name: 'Cinder vent', cost: 1, def: 0, evade: 0, atk: 2, burns: 3 },
};

// Unit classes. range is [min, max] in Manhattan tiles; ability is the one
// special move each class carries, with its cooldown in rounds.
export const CLASSES = {
  knight: { label: 'Knight', hp: 30, atk: 10, def: 5, skl: 6, move: 4, range: [1, 1],
    ability: 'Shieldwall', abilityDesc: '+5 DEF until your next turn', cooldown: 3, hue: '#e8b34b' },
  archer: { label: 'Archer', hp: 20, atk: 9, def: 2, skl: 9, move: 5, range: [2, 4],
    ability: 'Volley', abilityDesc: 'Splash shot: target + neighbours', cooldown: 3, hue: '#7fc46a' },
  mage: { label: 'Ember Mage', hp: 18, atk: 12, def: 1, skl: 7, move: 4, range: [2, 3],
    ability: 'Ember Nova', abilityDesc: 'Fire burst, ignores terrain DEF', cooldown: 3, hue: '#ff7a3c' },
  cleric: { label: 'Cleric', hp: 21, atk: 6, def: 3, skl: 6, move: 5, range: [1, 2],
    ability: 'Mend', abilityDesc: 'Heal an ally for 13 HP (range 3)', cooldown: 2, hue: '#f2e3b3' },
  rogue: { label: 'Rogue', hp: 22, atk: 9, def: 2, skl: 10, move: 6, range: [1, 1],
    ability: 'Shadowstep', abilityDesc: 'Move again, +3 tiles, then strike', cooldown: 3, hue: '#9a7fd4' },
  brute: { label: 'Husk Brute', hp: 34, atk: 11, def: 4, skl: 4, move: 4, range: [1, 1],
    ability: '—', abilityDesc: '', cooldown: 99, hue: '#b0483e' },
  asharcher: { label: 'Ash Archer', hp: 19, atk: 9, def: 1, skl: 8, move: 5, range: [2, 4],
    ability: '—', abilityDesc: '', cooldown: 99, hue: '#c46a5a' },
  wraith: { label: 'Cinder Wraith', hp: 17, atk: 11, def: 1, skl: 9, move: 6, range: [1, 2],
    ability: '—', abilityDesc: '', cooldown: 99, hue: '#7a5aa0' },
  acolyte: { label: 'Ash Acolyte', hp: 20, atk: 8, def: 2, skl: 6, move: 5, range: [2, 3],
    ability: 'Mend', abilityDesc: 'Heals its wounded allies', cooldown: 2, hue: '#a03c50' },
  warden: { label: 'Cinder Warden', hp: 52, atk: 14, def: 6, skl: 7, move: 4, range: [1, 2],
    ability: 'Ember Nova', abilityDesc: 'Fire burst when you cluster', cooldown: 3, hue: '#ff4a2c' },
};

// The player's squad: the last five of the Ninth Banner, same five every map.
export const SQUAD = [
  { cls: 'knight', name: 'Ser Kael' },
  { cls: 'archer', name: 'Wren' },
  { cls: 'mage', name: 'Mira' },
  { cls: 'cleric', name: 'Sana' },
  { cls: 'rogue', name: 'Tamsin' },
];

// Three maps that end: rout the enemy force on each. Rows are 12 glyphs of
// TERRAIN; spawns are [x, y] per squad member, foes are [class, name, x, y].
export const MAPS = [
  {
    name: 'I. The Ember Ford',
    objective: 'Rout the husk warband holding the ford',
    rows: [
      '....FF..H...',
      '.FF.....~~..',
      '....##..~~.F',
      '..H.##..~~..',
      '.....E.....H',
      '.F......~~..',
      '....FF..~~F.',
      '..H.....~~..',
    ],
    spawns: [[1, 3], [0, 2], [0, 5], [1, 5], [2, 4]],
    foes: [
      ['brute', 'Husk Brute', 10, 3],
      ['brute', 'Husk Brute', 10, 5],
      ['asharcher', 'Ash Archer', 10, 2],
      ['asharcher', 'Ash Archer', 10, 6],
      ['wraith', 'Cinder Wraith', 7, 1],
      ['acolyte', 'Ash Acolyte', 11, 4],
    ],
  },
  {
    name: 'II. The Sunken Chapel',
    objective: 'Break the acolytes in the drowned chapel',
    rows: [
      '.FF..##...F.',
      '.....##..H..',
      '..H......##.',
      '....FF......',
      '.##....E..F.',
      '.##..FF.....',
      '....~~...H..',
      '.F..~~....F.',
    ],
    spawns: [[0, 3], [1, 2], [0, 5], [1, 6], [3, 4]],
    foes: [
      ['brute', 'Husk Brute', 10, 3],
      ['brute', 'Husk Brute', 10, 5],
      ['wraith', 'Cinder Wraith', 7, 1],
      ['wraith', 'Cinder Wraith', 10, 6],
      ['asharcher', 'Ash Archer', 11, 2],
      ['acolyte', 'Ash Acolyte', 10, 4],
      ['acolyte', 'Ash Acolyte', 9, 0],
    ],
  },
  {
    name: 'III. The Cinder Throne',
    objective: 'Fell the Cinder Warden and end the ashfall',
    rows: [
      '...F....F...',
      '.H...EE...H.',
      '.....##.....',
      '..F..##..F..',
      '....E..E....',
      '.##......##.',
      '....FFFF....',
      '..H......H..',
    ],
    spawns: [[5, 7], [3, 7], [7, 7], [4, 6], [8, 6]],
    foes: [
      ['warden', 'The Cinder Warden', 5, 0],
      ['brute', 'Husk Brute', 4, 3],
      ['brute', 'Husk Brute', 7, 3],
      ['wraith', 'Cinder Wraith', 2, 2],
      ['wraith', 'Cinder Wraith', 9, 2],
      ['asharcher', 'Ash Archer', 1, 0],
      ['asharcher', 'Ash Archer', 10, 0],
      ['acolyte', 'Ash Acolyte', 7, 0],
    ],
  },
];
