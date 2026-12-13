'use strict';
/* Background ambience under the narrator: rain, fireplace, train, sea, forest.
   Sounds are synthesised once into seamless loops (no files), played in their own AudioContext
   so they work with every engine (files, YouTube, text-to-speech). */

const AMBIENTS = [
  ['off', 'Без фона'], ['rain', 'Дождь'], ['fire', 'Камин'], ['train', 'Поезд'], ['sea', 'Море'], ['forest', 'Лес'],
];

const Ambient = {
  ctx: null,
  gain: null,
  src: null,
  kind: 'off',
  cache: new Map(),
  playing: false,

  ensure() {
    if (this.ctx) return;
    this.ctx = new AudioContext({ latencyHint: 'playback' });
    this.gain = this.ctx.createGain();
    this.gain.gain.value = 0;
    this.gain.connect(this.ctx.destination);
    if (S('device') && this.ctx.setSinkId) this.ctx.setSinkId(S('device')).catch(() => {});
  },

  // state follows the book: plays only while the narrator plays (unless "always")
  sync() {
    const kind = S('ambient');
    const bookPlaying = typeof engine !== 'undefined' && book && !engine.paused;
    const want = kind !== 'off' && (bookPlaying || !S('ambientWithBook'));
    if (!want) { this.fadeOut(); return; }
    this.ensure();
    if (this.ctx.state === 'suspended') this.ctx.resume();
    if (kind !== this.kind || !this.src) this.start(kind);
    this.fadeTo(this.level(), 1.2);
  },
  level() {
    const bed = typeof bedtime !== 'undefined' && bedtime ? 0.7 : 1;
    return Math.pow(S('ambientVolume') / 100, 1.6) * 0.6 * bed * (this.sleepFactor ?? 1);
  },
  start(kind) {
    const old = this.src;
    if (old) { try { old.stop(this.ctx.currentTime + 0.8); } catch { /* already stopped */ } }
    this.kind = kind;
    const src = this.ctx.createBufferSource();
    src.buffer = this.buffer(kind);
    src.loop = true;
    src.connect(this.gain);
    src.start();
    this.src = src;
  },
  fadeTo(v, sec) {
    if (!this.ctx) return;
    const g = this.gain.gain;
    const now = this.ctx.currentTime;
    g.cancelScheduledValues(now);
    g.setValueAtTime(g.value, now);
    g.linearRampToValueAtTime(v, now + sec);
  },
  fadeOut() {
    if (!this.ctx || !this.src) return;
    this.fadeTo(0, 1.2);
    clearTimeout(this.stopTimer);
    this.stopTimer = setTimeout(() => {
      if (this.gain.gain.value > 0.001 && S('ambient') !== 'off' && (!S('ambientWithBook') || (book && !engine.paused))) return;
      try { this.src?.stop(); } catch { /* ignore */ }
      this.src = null;
      this.ctx.suspend();
    }, 1500);
  },
  // sleep timer fade: 1 → 0 together with the narrator
  setSleepFactor(f) {
    this.sleepFactor = f;
    if (this.src) this.fadeTo(this.level(), 0.3);
  },

  buffer(kind) {
    if (this.cache.has(kind)) return this.cache.get(kind);
    const gen = { rain: genRain, fire: genFire, train: genTrain, sea: genSea, forest: genForest }[kind] || genRain;
    const rate = this.ctx.sampleRate;
    const { seconds, fill } = gen;
    const len = Math.floor(rate * seconds);
    const buf = this.ctx.createBuffer(2, len, rate);
    const L = buf.getChannelData(0), R = buf.getChannelData(1);
    fill(L, R, rate);
    seamless(L, rate); seamless(R, rate);
    normalizeTo(L, R, 0.5);
    if (this.cache.size > 2) this.cache.delete(this.cache.keys().next().value); // keep memory small
    this.cache.set(kind, buf);
    return buf;
  },
};

/* ---------- synthesis helpers ---------- */

function seamless(d, rate) { // crossfade the tail into the head so the loop has no click
  const n = Math.floor(rate * 0.8);
  for (let i = 0; i < n; i++) {
    const a = i / n;
    d[i] = d[i] * a + d[d.length - n + i] * (1 - a);
  }
  for (let i = 0; i < n; i++) d[d.length - n + i] = d[i];
}
function normalizeTo(L, R, peak) {
  let m = 1e-6;
  for (let i = 0; i < L.length; i++) m = Math.max(m, Math.abs(L[i]), Math.abs(R[i]));
  const k = peak / m;
  for (let i = 0; i < L.length; i++) { L[i] *= k; R[i] *= k; }
}
// one-pole filters
const lowpass = (cut, rate) => { const a = Math.exp(-2 * Math.PI * cut / rate); let y = 0; return (x) => (y = (1 - a) * x + a * y); };
const highpass = (cut, rate) => { const lp = lowpass(cut, rate); return (x) => x - lp(x); };
const white = () => Math.random() * 2 - 1;
function brown() { let y = 0; return () => (y = (y + 0.02 * white()) / 1.02) * 3.5; }

const genRain = {
  seconds: 14,
  fill(L, R, rate) {
    const hpL = highpass(500, rate), hpR = highpass(500, rate), lpL = lowpass(6000, rate), lpR = lowpass(6000, rate);
    for (let i = 0; i < L.length; i++) { L[i] = lpL(hpL(white())) * 0.35; R[i] = lpR(hpR(white())) * 0.35; }
    // individual drops: short bright ticks, random stereo position
    const drops = Math.floor(L.length / rate * 40);
    for (let k = 0; k < drops; k++) {
      const at = Math.floor(Math.random() * (L.length - 2000));
      const pan = Math.random(), amp = 0.15 + Math.random() * 0.5, dec = 0.0012 + Math.random() * 0.002;
      const f = 1800 + Math.random() * 3500;
      for (let j = 0; j < 1500; j++) {
        const v = Math.sin(2 * Math.PI * f * j / rate) * Math.exp(-j / (dec * rate)) * amp;
        L[at + j] += v * (1 - pan); R[at + j] += v * pan;
      }
    }
  },
};

const genFire = {
  seconds: 15,
  fill(L, R, rate) {
    const b1 = brown(), b2 = brown(), lp1 = lowpass(500, rate), lp2 = lowpass(500, rate);
    for (let i = 0; i < L.length; i++) {
      const breath = 0.75 + 0.25 * Math.sin(i / rate * 0.9) * Math.sin(i / rate * 0.37);
      L[i] = lp1(b1()) * breath; R[i] = lp2(b2()) * breath;
    }
    // crackles and pops
    const n = Math.floor(L.length / rate * 22);
    for (let k = 0; k < n; k++) {
      const at = Math.floor(Math.random() * (L.length - 3000));
      const big = Math.random() < 0.15;
      const amp = big ? 0.9 : 0.25 + Math.random() * 0.35, dec = big ? 0.006 : 0.0015, pan = 0.25 + Math.random() * 0.5;
      const hp = highpass(1200, rate);
      for (let j = 0; j < 2500; j++) {
        const v = hp(white()) * Math.exp(-j / (dec * rate)) * amp;
        L[at + j] += v * (1 - pan); R[at + j] += v * pan;
      }
    }
  },
};

const genTrain = {
  seconds: 16,
  fill(L, R, rate) {
    const b1 = brown(), b2 = brown(), lp1 = lowpass(220, rate), lp2 = lowpass(240, rate);
    for (let i = 0; i < L.length; i++) {
      const t = i / rate;
      const sway = 1 + 0.08 * Math.sin(t * 2 * Math.PI * 0.25);
      L[i] = lp1(b1()) * 1.3 * sway; R[i] = lp2(b2()) * 1.3 * sway;
    }
    // "ta-dam ta-dam": wheel pairs over rail joints every 2 s
    const clack = (at, amp) => {
      const lp = lowpass(900, rate);
      for (let j = 0; j < rate * 0.09 && at + j < L.length; j++) {
        const v = lp(white()) * Math.exp(-j / (0.018 * rate)) * amp + Math.sin(2 * Math.PI * 70 * j / rate) * Math.exp(-j / (0.03 * rate)) * amp * 0.6;
        L[at + j] += v; R[at + j] += v * 0.9;
      }
    };
    for (let t = 0.3; t < L.length / rate - 0.5; t += 2) {
      clack(Math.floor(t * rate), 0.9); clack(Math.floor((t + 0.16) * rate), 0.75);
      clack(Math.floor((t + 1.0) * rate), 0.55); clack(Math.floor((t + 1.16) * rate), 0.45);
    }
  },
};

const genSea = {
  seconds: 24,
  fill(L, R, rate) {
    const lp1 = lowpass(900, rate), lp2 = lowpass(900, rate), hp1 = highpass(120, rate), hp2 = highpass(120, rate);
    for (let i = 0; i < L.length; i++) {
      const t = i / rate;
      // waves every ~8 s, slightly offset between ears
      const w = (x) => Math.pow(Math.max(0, Math.sin(2 * Math.PI * x / 8)), 3);
      const sl = 0.12 + w(t), sr = 0.12 + w(t + 0.6);
      L[i] = hp1(lp1(white())) * sl; R[i] = hp2(lp2(white())) * sr;
    }
  },
};

const genForest = {
  seconds: 22,
  fill(L, R, rate) {
    const lp1 = lowpass(700, rate), lp2 = lowpass(700, rate), hp1 = highpass(150, rate), hp2 = highpass(150, rate);
    for (let i = 0; i < L.length; i++) {
      const t = i / rate;
      const gust = 0.35 + 0.3 * Math.sin(t * 0.55) * Math.sin(t * 0.21 + 1);
      L[i] = hp1(lp1(white())) * gust * 0.5; R[i] = hp2(lp2(white())) * gust * 0.5;
    }
    // birds: short chirps (frequency sweeps) far away
    const n = Math.floor(L.length / rate * 0.7);
    for (let k = 0; k < n; k++) {
      const at = Math.floor(Math.random() * (L.length - rate));
      const notes = 2 + Math.floor(Math.random() * 4), f0 = 2600 + Math.random() * 1800, pan = Math.random(), amp = 0.05 + Math.random() * 0.07;
      let pos = at;
      for (let q = 0; q < notes; q++) {
        const dur = Math.floor(rate * (0.05 + Math.random() * 0.07));
        let ph = 0;
        for (let j = 0; j < dur && pos + j < L.length; j++) {
          const f = f0 * (1 + 0.35 * Math.sin(Math.PI * j / dur)) * (q % 2 ? 1.12 : 1);
          ph += 2 * Math.PI * f / rate;
          const v = Math.sin(ph) * Math.sin(Math.PI * j / dur) * amp;
          L[pos + j] += v * (1 - pan); R[pos + j] += v * pan;
        }
        pos += dur + Math.floor(rate * 0.04);
      }
    }
  },
};

/* ---------- wiring ---------- */

onMedia('play', () => Ambient.sync());
onMedia('pause', () => Ambient.sync());
onMedia('ended', () => Ambient.sync());
