'use strict';
/*
  Playback engines behind one interface:
    local – files and podcast streams through <audio> + Web Audio effects
    yt    – YouTube embedded player in a hidden window (main process)
    tts   – text books read aloud by Windows voices (speechSynthesis)
  Events on `bus`: play, pause, time, ended, loaded {duration, chapters?}, error {message}, unit {ch, para}
*/

const bus = new EventTarget();
const emit = (type, detail) => bus.dispatchEvent(new CustomEvent(type, { detail }));
const onMedia = (type, fn) => bus.addEventListener(type, fn);

const EQ_FREQS = [80, 300, 1000, 3000, 9000];
const EQ_PRESETS = {
  off: [0, 0, 0, 0, 0], voice: [-4, -1, 2, 3, 1], clarity: [-2, 0, 1, 4, 3], warm: [3, 2, 0, -1, -2],
  bass: [6, 3, 0, 0, 0], treble: [0, 0, 0, 3, 6], night: [-6, -2, 0, -1, -4],
};

/* ================= Web Audio effects (local engine) ================= */

const FX = {
  ctx: null,
  nodes: null,
  agcDb: 0,
  roomKind: null,
  init(audioEl) {
    if (this.ctx) return;
    const ctx = new AudioContext({ latencyHint: 'playback' });
    const src = ctx.createMediaElementSource(audioEl);
    const eq = EQ_FREQS.map((f, i) => {
      const b = ctx.createBiquadFilter();
      b.type = i === 0 ? 'lowshelf' : i === EQ_FREQS.length - 1 ? 'highshelf' : 'peaking';
      b.frequency.value = f;
      b.Q.value = 0.9;
      return b;
    });
    const comp = ctx.createDynamicsCompressor();
    const makeup = ctx.createGain();
    const agc = ctx.createGain();
    const mono = ctx.createGain();
    const pan = ctx.createStereoPanner();
    const fade = ctx.createGain();
    const master = ctx.createGain();
    const anIn = ctx.createAnalyser();
    const anAgc = ctx.createAnalyser();
    const anOut = ctx.createAnalyser();
    anIn.fftSize = 1024; anAgc.fftSize = 2048; anOut.fftSize = 256; anOut.smoothingTimeConstant = 0.75;
    let n = src;
    for (const b of eq) { n.connect(b); n = b; }
    n.connect(comp); comp.connect(makeup); makeup.connect(agc); agc.connect(mono); mono.connect(pan);
    fade.connect(master); master.connect(anOut); anOut.connect(ctx.destination);
    src.connect(anIn);
    makeup.connect(anAgc);
    // "voice in the room": headphone crossfeed (each ear hears a delayed, darker copy of the other) + optional small room
    const dry = ctx.createGain();
    const split = ctx.createChannelSplitter(2);
    const merge = ctx.createChannelMerger(2);
    const xfOut = ctx.createGain();
    const cross = [0, 1].map((ch) => {
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 750;
      const dl = ctx.createDelay(0.01); dl.delayTime.value = 0.00028;
      const g = ctx.createGain(); g.gain.value = 0;
      split.connect(merge, ch, ch);                 // direct
      split.connect(lp, ch); lp.connect(dl); dl.connect(g); g.connect(merge, 0, 1 - ch); // crossed
      return g;
    });
    const room = ctx.createConvolver();
    const roomGain = ctx.createGain();
    pan.connect(dry); dry.connect(fade);
    pan.connect(split); merge.connect(xfOut); xfOut.connect(fade);
    pan.connect(room); room.connect(roomGain); roomGain.connect(fade);
    this.ctx = ctx;
    this.nodes = { src, eq, comp, makeup, agc, mono, pan, fade, master, anIn, anAgc, anOut, dry, xfOut, cross, room, roomGain };
    this.buf = new Float32Array(2048);
    this.apply();
    this.setSink(S('device'));
  },
  apply() {
    if (!this.ctx) return;
    const { eq, comp, makeup, mono, pan } = this.nodes;
    const preset = S('eqPreset');
    const gains = preset === 'custom' ? S('eqBands') : (EQ_PRESETS[preset] || EQ_PRESETS.off);
    eq.forEach((b, i) => b.gain.setTargetAtTime(gains[i] || 0, this.ctx.currentTime, 0.05));
    if (S('voiceBoost')) {
      const a = S('voiceBoostAmount') / 100;
      comp.threshold.value = -18 - a * 22;
      comp.ratio.value = 2 + a * 6;
      comp.knee.value = 18;
      comp.attack.value = 0.004;
      comp.release.value = 0.22;
      makeup.gain.value = 1 + a * 1.1;
    } else {
      comp.threshold.value = 0; comp.ratio.value = 1; comp.knee.value = 0; makeup.gain.value = 1;
    }
    if (!S('normalize')) { this.agcDb = 0; this.nodes.agc.gain.value = 1; }
    mono.channelCount = S('mono') ? 1 : 2;
    mono.channelCountMode = S('mono') ? 'explicit' : 'max';
    mono.channelInterpretation = 'speakers';
    pan.pan.value = clamp(S('balance') / 100, -1, 1);
    this.applySpatial();
  },
  applySpatial() {
    const { dry, xfOut, cross, room, roomGain } = this.nodes;
    const mode = S('spatial');
    const amt = clamp(S('spatialAmount') / 100, 0, 1);
    const on = mode !== 'off';
    dry.gain.value = on ? 0 : 1;
    xfOut.gain.value = on ? 1 / (1 + 0.45 * amt) : 0; // keep loudness roughly equal
    cross.forEach((g) => (g.gain.value = on ? 0.45 * amt : 0));
    const want = mode === 'room' ? 'room' : mode === 'hall' ? 'hall' : '';
    if (want !== this.roomKind) {
      this.roomKind = want;
      room.buffer = want ? this.impulse(want === 'hall' ? 1.6 : 0.45, want === 'hall' ? 2.6 : 3.4) : null;
    }
    roomGain.gain.value = want ? (want === 'hall' ? 0.22 : 0.16) * (0.5 + amt) : 0;
  },
  // synthetic stereo impulse response: decaying noise with early reflections
  impulse(seconds, decay) {
    const rate = this.ctx.sampleRate;
    const len = Math.floor(rate * seconds);
    const buf = this.ctx.createBuffer(2, len, rate);
    for (let c = 0; c < 2; c++) {
      const d = buf.getChannelData(c);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
      for (const ms of [7, 13, 19, 29]) { const k = Math.floor((ms + c * 2.3) * rate / 1000); if (k < len) d[k] += 0.5; }
    }
    return buf;
  },
  rms(an) {
    const buf = this.buf.length >= an.fftSize ? this.buf.subarray(0, an.fftSize) : (this.buf = new Float32Array(an.fftSize));
    an.getFloatTimeDomainData(buf);
    let s = 0;
    for (let i = 0; i < buf.length; i++) s += buf[i] * buf[i];
    return 20 * Math.log10(Math.sqrt(s / buf.length) + 1e-9);
  },
  setVolume(v) {
    if (!this.ctx) return;
    this.nodes.master.gain.setTargetAtTime(v * (S('maxVolume') / 100), this.ctx.currentTime, 0.02);
  },
  fadeIn() {
    if (!this.ctx) return;
    const g = this.nodes.fade.gain;
    const now = this.ctx.currentTime;
    g.cancelScheduledValues(now);
    if (S('fadeIn')) { g.setValueAtTime(0.0001, now); g.linearRampToValueAtTime(1, now + S('fadeInSec')); } else g.setValueAtTime(1, now);
  },
  fadeTo(value, sec) {
    if (!this.ctx) return;
    const g = this.nodes.fade.gain;
    const now = this.ctx.currentTime;
    g.cancelScheduledValues(now);
    g.setValueAtTime(g.value, now);
    g.linearRampToValueAtTime(value, now + Math.max(0.01, sec));
  },
  async setSink(id) {
    if (!this.ctx || !this.ctx.setSinkId) return;
    try { await this.ctx.setSinkId(id || ''); } catch { try { await this.ctx.setSinkId(''); } catch { /* ignore */ } }
  },
  chime() {
    // soft two-tone bell, also used by the sleep timer for YouTube/text books
    const ctx = this.ctx || (this.chimeCtx ||= new AudioContext());
    const now = ctx.currentTime;
    for (const [f, d] of [[660, 0], [880, 0.22]]) {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'sine';
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, now + d);
      g.gain.exponentialRampToValueAtTime(0.12, now + d + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, now + d + 1.2);
      o.connect(g); g.connect(ctx.destination);
      o.start(now + d); o.stop(now + d + 1.3);
    }
  },
};

/* ================= local engine ================= */

const audioEl = document.getElementById('audio');
audioEl.crossOrigin = 'anonymous';
audioEl.preservesPitch = true;

const mediaUrl = (track) => track.remote
  ? `media://remote/${encodeURIComponent(track.remote)}`
  : `media://local/${encodeURIComponent(track.path)}`;

const Local = {
  kind: 'local',
  rate: 1,
  volume: 1,
  pending: null,
  skipping: false,
  silentFor: 0,
  boundaries: [],
  timer: null,
  load(track, time, autoplay) {
    FX.init(audioEl);
    const url = mediaUrl(track);
    this.pending = { time: time || 0, autoplay };
    this.boundaries = [];
    if (audioEl.getAttribute('src') !== url) {
      audioEl.src = url;
      audioEl.load();
    } else this.applyPending();
  },
  applyPending() {
    if (!this.pending) return;
    const { time, autoplay } = this.pending;
    this.pending = null;
    try { audioEl.currentTime = time; } catch { /* ignore */ }
    audioEl.playbackRate = this.rate;
    if (autoplay) this.play();
  },
  play() {
    FX.init(audioEl);
    if (this.pending) this.pending.autoplay = true;
    if (FX.ctx.state === 'suspended') FX.ctx.resume();
    FX.fadeIn();
    return audioEl.play().catch((e) => emit('error', { message: e.message }));
  },
  // While the next file is still loading, the element reports "paused" even
  // when playback is about to start: answer with the intent instead, so a
  // second seek during the load keeps playing (and a pause cancels autoplay).
  pause() { if (this.pending) this.pending.autoplay = false; audioEl.pause(); },
  get paused() { return this.pending ? !this.pending.autoplay : audioEl.paused; },
  get time() { return this.pending ? this.pending.time : audioEl.currentTime || 0; },
  set time(v) { if (this.pending) this.pending.time = v; else audioEl.currentTime = Math.max(0, v); },
  get duration() { return isFinite(audioEl.duration) ? audioEl.duration : 0; },
  setRate(r) { this.rate = r; if (!this.skipping) audioEl.playbackRate = r; },
  setVolume(v) { this.volume = v; FX.setVolume(v); audioEl.volume = 1; },
  stop() {
    audioEl.pause();
    audioEl.removeAttribute('src');
    audioEl.load();
    this.pending = null;
  },
  // runs while playing: silence skipping, phrase boundaries, loudness normalisation
  tick(dt) {
    if (!FX.ctx || audioEl.paused) return;
    const inDb = FX.rms(FX.nodes.anIn);
    const thr = -62 + (S('silenceThreshold') / 100) * 30;
    if (inDb < thr) this.silentFor += dt; else {
      if (this.silentFor >= 0.22) {
        this.boundaries.push(audioEl.currentTime);
        if (this.boundaries.length > 400) this.boundaries.shift();
      }
      this.silentFor = 0;
    }
    const wantSkip = S('skipSilence') && this.silentFor >= S('silenceMin');
    if (wantSkip !== this.skipping) {
      this.skipping = wantSkip;
      audioEl.playbackRate = wantSkip ? Math.min(4, Math.max(2.5, this.rate * 2.2)) : this.rate;
    }
    if (S('normalize')) {
      const db = FX.rms(FX.nodes.anAgc);
      if (db > -48) { // only adapt on speech, not on pauses
        const want = clamp(-19 - db, -6, 12);
        FX.agcDb += clamp(want - FX.agcDb, -0.6, 0.25) * (dt / 0.5) * 0.15;
        FX.agcDb = clamp(FX.agcDb, -6, 12);
        FX.nodes.agc.gain.setTargetAtTime(Math.pow(10, FX.agcDb / 20), FX.ctx.currentTime, 0.3);
      }
    }
  },
};

audioEl.addEventListener('loadedmetadata', () => {
  if (engine !== Local) return;
  emit('loaded', { duration: Local.duration });
  Local.applyPending();
});
audioEl.addEventListener('play', () => engine === Local && emit('play'));
audioEl.addEventListener('pause', () => engine === Local && emit('pause'));
audioEl.addEventListener('timeupdate', () => engine === Local && !Local.pending && emit('time'));
audioEl.addEventListener('ended', () => engine === Local && emit('ended'));
audioEl.addEventListener('error', () => {
  if (engine !== Local || !audioEl.getAttribute('src')) return;
  emit('error', { message: audioEl.error ? `code ${audioEl.error.code}` : 'error' });
});

/* ================= YouTube engine ================= */

const YT = {
  kind: 'yt',
  rate: 1,
  volume: 1,
  st: { t: 0, d: 0, paused: true },
  at: 0,
  id: null,
  loadedFor: null,
  autoVideoFor: null,
  load(track, time, autoplay) {
    this.id = track.yt;
    this.loadedFor = null;
    this.st = { t: time || 0, d: track.duration || 0, paused: !autoplay };
    this.at = performance.now();
    api.yt.cmd('lowData', S('ytLowData'));
    api.yt.cmd('load', { id: track.yt, start: time || 0, autoplay: !!autoplay, rate: this.rate, volume: this.volume });
    // show the video window once per book: later loads (next part, a seek into
    // another video) must not reopen a window the listener has closed
    const bookId = typeof book !== 'undefined' && book ? book.id : null;
    if (S('ytVideo') && this.autoVideoFor !== bookId) api.yt.cmd('video', true);
    this.autoVideoFor = bookId;
  },
  onState(s) {
    if (engine !== YT || !s) return;
    if (s.error) { emit('error', { message: s.error }); return; }
    if (!s.ready || s.ad) return;
    const wasPaused = this.st.paused;
    const wasEnded = this.st.ended;
    this.st = s;
    this.at = performance.now();
    if (s.d && this.loadedFor !== this.id) { this.loadedFor = this.id; emit('loaded', { duration: s.d }); }
    if (wasPaused !== s.paused) emit(s.paused ? 'pause' : 'play');
    if (s.ended && !wasEnded) emit('ended');
    emit('time');
  },
  play() { api.yt.cmd('play'); },
  pause() { api.yt.cmd('pause'); },
  get paused() { return !!this.st.paused; },
  get time() {
    const s = this.st;
    return s.paused ? s.t || 0 : (s.t || 0) + ((performance.now() - this.at) / 1000) * (s.rate || this.rate);
  },
  set time(v) { this.st = { ...this.st, t: v }; this.at = performance.now(); api.yt.cmd('seek', v); },
  get duration() { return this.st.d || 0; },
  setRate(r) { this.rate = r; api.yt.cmd('rate', r); },
  setVolume(v) { this.volume = v; api.yt.cmd('volume', Math.min(1, v)); },
  stop() { api.yt.cmd('stop'); this.st = { t: 0, d: 0, paused: true }; this.id = null; },
  tick() {},
};
api.yt.onState((s) => YT.onState(s));

/* ================= text-to-speech engine ================= */

const CPS = 14; // characters per second at 1× (must match main/scan.js)
const synth = window.speechSynthesis;

function splitSentences(text) {
  const out = [];
  const re = /[^.!?…]+(?:[.!?…]+["»”)\]]*|$)\s*/g;
  let m;
  while ((m = re.exec(text)) && m[0]) {
    let s = m[0];
    while (s.length > 280) { // very long sentences: cut at a comma or space
      let cut = s.lastIndexOf(', ', 260);
      if (cut < 80) cut = s.lastIndexOf(' ', 260);
      if (cut < 80) cut = 260;
      out.push(s.slice(0, cut + 1));
      s = s.slice(cut + 1);
    }
    if (s.trim()) out.push(s);
  }
  return out;
}

function pickVoice(lang) {
  const voices = synth.getVoices();
  const l = (lang || '').slice(0, 2).toLowerCase();
  const key = ['uk', 'ru', 'en'].includes(l) ? 'ttsVoice_' + l : 'ttsVoice_other';
  const wanted = S(key);
  return voices.find((v) => v.voiceURI === wanted || v.name === wanted)
    || (l && voices.find((v) => v.lang.toLowerCase().startsWith(l) && /natural|online|neural/i.test(v.name)))
    || (l && voices.find((v) => v.lang.toLowerCase().startsWith(l)))
    || voices.find((v) => v.default) || voices[0] || null;
}

const TTS = {
  kind: 'tts',
  rate: 1,
  volume: 1,
  units: [],
  idx: 0,
  chars: 0,       // spoken characters inside the current unit
  charsAt: 0,
  playing: false,
  token: 0,
  lang: '',
  data: null,
  loadingId: null,
  total: 0,
  pendingTime: 0,
  async load(track, time, autoplay, book) {
    this.stopSpeech();
    this.playing = false;
    this.loadingId = book.id;
    const data = await api.text(book.id, book.path);
    if (this.loadingId !== book.id || engine !== TTS) return;
    if (!data || data.error) { emit('error', { message: data?.error || 'text' }); return; }
    this.data = data;
    this.lang = data.language || book.language || '';
    if (!this.lang) this.lang = /[іїєґ]/i.test(data.chapters[0]?.paras.slice(0, 5).join(' ') || '') ? 'uk' : /[а-яё]/i.test(data.chapters[0]?.paras[0] || '') ? 'ru' : 'en';
    const units = [];
    let pos = 0;
    const chapters = [];
    data.chapters.forEach((c, ci) => {
      chapters.push({ title: c.title, start: pos / CPS });
      if (S('ttsTitles') && c.title && !/^\d+$/.test(c.title)) {
        units.push({ text: c.title + '.', start: pos / CPS, ch: ci, para: -1, title: true });
        pos += c.title.length + 1;
      }
      c.paras.forEach((p, pi) => {
        for (const s of splitSentences(p)) {
          units.push({ text: s, start: pos / CPS, ch: ci, para: pi });
          pos += s.length;
        }
        pos += 1;
      });
    });
    this.units = units;
    this.total = pos / CPS;
    emit('loaded', { duration: this.total, chapters });
    this.seekTo(time || 0);
    if (autoplay) this.play();
  },
  findUnit(t) {
    let lo = 0, hi = this.units.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (this.units[mid].start <= t) lo = mid; else hi = mid - 1;
    }
    return Math.max(0, lo);
  },
  seekTo(t) {
    if (!this.units.length) { this.pendingTime = t; return; }
    const i = this.findUnit(t);
    const u = this.units[i];
    let off = Math.round((t - u.start) * CPS);
    off = clamp(off, 0, u.text.length - 1);
    const sp = u.text.lastIndexOf(' ', off); // restart at a word boundary
    off = sp > 0 ? sp + 1 : 0;
    this.idx = i;
    this.chars = off;
    this.charsAt = performance.now();
    emit('unit', { ch: u.ch, para: u.para });
    if (this.playing) this.speak();
  },
  stopSpeech() { this.token++; try { synth.cancel(); } catch { /* ignore */ } },
  speak() {
    this.stopSpeech();
    const token = this.token;
    const u = this.units[this.idx];
    if (!u) { this.playing = false; emit('pause'); emit('ended'); return; }
    const text = u.text.slice(this.chars);
    const ut = new SpeechSynthesisUtterance(text || ' ');
    const voice = pickVoice(this.lang);
    if (voice) { ut.voice = voice; ut.lang = voice.lang; } else ut.lang = this.lang;
    ut.rate = clamp(this.rate, 0.1, 10);
    ut.pitch = S('ttsPitch');
    ut.volume = clamp(this.volume, 0, 1);
    const base = this.chars;
    ut.onboundary = (e) => { if (token === this.token) { this.chars = base + e.charIndex; this.charsAt = performance.now(); } };
    ut.onend = () => {
      if (token !== this.token || !this.playing) return;
      const next = this.units[this.idx + 1];
      const gap = next && (next.para !== u.para || next.ch !== u.ch) ? S('ttsParaPause') / this.rate : 0;
      this.idx++;
      this.chars = 0;
      this.charsAt = performance.now();
      if (!next) { this.playing = false; emit('pause'); emit('ended'); return; }
      emit('unit', { ch: next.ch, para: next.para });
      if (gap) setTimeout(() => { if (token === this.token && this.playing) this.speak(); }, gap); else this.speak();
    };
    ut.onerror = (e) => {
      if (token !== this.token || e.error === 'interrupted' || e.error === 'canceled') return;
      emit('error', { message: e.error });
    };
    this.charsAt = performance.now();
    synth.speak(ut);
  },
  play() {
    if (!this.units.length) return;
    if (this.playing) return;
    this.playing = true;
    emit('play');
    this.speak();
  },
  pause() {
    if (!this.playing) return;
    this.playing = false;
    this.stopSpeech();
    emit('pause');
  },
  get paused() { return !this.playing; },
  get time() {
    const u = this.units[this.idx];
    if (!u) return this.total;
    let c = this.chars;
    if (this.playing) c = Math.min(u.text.length, c + ((performance.now() - this.charsAt) / 1000) * CPS * this.rate * 0.6);
    return u.start + c / CPS;
  },
  set time(v) { this.seekTo(v); },
  get duration() { return this.total; },
  setRate(r) { this.rate = r; if (this.playing) this.speak(); },
  setVolume(v) { this.volume = v; if (this.playing) this.speak(); },
  restartSpeech() { if (this.playing) this.speak(); },
  stop() { this.playing = false; this.stopSpeech(); this.units = []; this.data = null; this.loadingId = null; },
  tick() { if (this.playing) emit('time'); },
  prevUnit() { this.seekTo(this.units[Math.max(0, this.idx - (this.chars > 15 ? 0 : 1))]?.start || 0); },
  nextUnit() { const u = this.units[this.idx + 1]; if (u) this.seekTo(u.start); },
};
if (synth) synth.addEventListener?.('voiceschanged', () => emit('voices'));

/* ================= switching ================= */

let engine = Local;
function engineFor(book) {
  if (book.kind === 'text') return TTS;
  if (book.kind === 'yt') return YT;
  return Local;
}
function useEngine(next) {
  if (engine === next) return;
  engine.stop();
  engine = next;
}

let lastTick = performance.now();
setInterval(() => {
  const now = performance.now();
  const dt = Math.min(0.5, (now - lastTick) / 1000);
  lastTick = now;
  engine.tick(dt);
}, 100);
