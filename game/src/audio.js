// audio.js — every sound synthesized with WebAudio: sword, bow, fire, mend,
// the turn bell and a low war-drum under the title. No assets, no network.
// Sounds only start after the player's first click or key (browser rules).

let ctx = null;
let muted = false;

export function toggleMute() { muted = !muted; return muted; }

function ac() {
  if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function tone(freq, dur, type = 'sine', gain = 0.12, slideTo = null, delay = 0) {
  if (muted) return;
  try {
    const c = ac(), t = c.currentTime + delay;
    const o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t + dur);
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(c.destination);
    o.start(t); o.stop(t + dur + 0.02);
  } catch { /* audio is garnish; never break the battle for it */ }
}

function noise(dur, gain = 0.1, delay = 0, low = 400) {
  if (muted) return;
  try {
    const c = ac(), t = c.currentTime + delay;
    const buf = c.createBuffer(1, c.sampleRate * dur, c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
    const src = c.createBufferSource(); src.buffer = buf;
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = low;
    const g = c.createGain(); g.gain.value = gain;
    src.connect(f).connect(g).connect(c.destination);
    src.start(t);
  } catch { /* see tone() */ }
}

export const sfx = {
  select: () => tone(660, 0.07, 'triangle', 0.06),
  move: () => noise(0.12, 0.04, 0, 700),
  sword: () => { noise(0.16, 0.14, 0, 3200); tone(190, 0.14, 'square', 0.05, 70); },
  bow: () => { tone(900, 0.16, 'sawtooth', 0.04, 240); noise(0.1, 0.05, 0.05, 2400); },
  fire: () => { noise(0.4, 0.16, 0, 900); tone(140, 0.35, 'sawtooth', 0.07, 50); },
  heal: () => { tone(523, 0.18, 'sine', 0.08); tone(784, 0.24, 'sine', 0.08, null, 0.1); },
  miss: () => tone(320, 0.14, 'triangle', 0.06, 180),
  crit: () => { tone(1180, 0.2, 'square', 0.07, 1560); noise(0.2, 0.12, 0, 3800); },
  death: () => tone(220, 0.5, 'triangle', 0.1, 55),
  bell: () => { tone(880, 0.5, 'sine', 0.09); tone(1320, 0.35, 'sine', 0.04); },
  drum: () => { tone(72, 0.3, 'sine', 0.22, 44); noise(0.1, 0.05, 0, 300); },
  win: () => [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.32, 'triangle', 0.1, null, i * 0.14)),
  lose: () => [392, 330, 262, 196].forEach((f, i) => tone(f, 0.4, 'triangle', 0.1, null, i * 0.18)),
};
