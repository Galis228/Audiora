'use strict';
/* Player view & everything around playback. */

/* ================= player view ================= */

function showPlayer() {
  if (!book) return;
  $('#player').hidden = false;
  document.body.classList.add('player-open');
  lastChapterIdx = -1;
  updateUI();
  startVisualizer();
  fitPlayer();
}

/* Everything in the player should fit the window without scrolling: when it
   does not, shrink the cover (the only element that can give up space). */
function fitPlayer() {
  const main = $('.player-main');
  if (!main || $('#player').hidden) return;
  main.style.removeProperty('--cover-w');
  const stage = $('.cover-stage');
  let w = stage.getBoundingClientRect().width;
  for (let i = 0; i < 4; i++) {
    const over = main.scrollHeight - main.clientHeight;
    if (over <= 0 || w <= 96) break;
    const h = $('#pCover').getBoundingClientRect().height || w;
    w = Math.max(96, w - (over + 2) * (w / h));
    main.style.setProperty('--cover-w', w + 'px');
  }
}
new ResizeObserver(() => fitPlayer()).observe($('#player'));
// mouse drags on sliders should not leave the keyboard focus ring behind
document.addEventListener('pointerdown', (e) => { if (e.target.matches?.('input[type="range"]')) e.target.classList.add('by-pointer'); }, true);
document.addEventListener('keydown', (e) => { if (e.target.matches?.('input[type="range"]')) e.target.classList.remove('by-pointer'); }, true);
function hidePlayer() {
  $('#player').hidden = true;
  document.body.classList.remove('player-open');
  closePops();
  stopVisualizer();
  if (bedtime) setBedtime(false);
}
$('#barOpen').addEventListener('click', showPlayer);
$('#playerClose').addEventListener('click', hidePlayer);
$('#revealBtn').addEventListener('click', () => book && api.reveal(book.tracks[book.position.track]?.path || book.path));
$('#finishBtn').addEventListener('click', () => book && setFinished(book, !book.finished));
$('#editBtn').addEventListener('click', () => book && openEditor(book));
$('#ytVideoBtn').addEventListener('click', () => api.yt.cmd('video'));
api.yt.onVideoVisible((v) => $('#ytVideoBtn').classList.toggle('on', v));

function updateFinishBtn() {
  if (book) $('#finishBtn').textContent = book.finished ? t('Снять отметку «прослушана»') : t('Отметить прослушанной');
}

/* ================= UI update ================= */

let lastChapterIdx = -1;
let lastUiAt = 0;
function updateUI(force) {
  if (!book) return;
  const now = performance.now();
  if (!force && now - lastUiAt < 200 && !seeking) return;
  lastUiAt = now;
  const tm = curTime();
  const ci = chapterIndexAt(tm);
  const ch = chapters[ci] || { start: 0, end: book.duration, title: '' };
  const rate = currentRate();
  const r = S('leftWithSpeed') ? rate : 1;
  const bookMode = S('seekMode') === 'book' || chapters.length <= 1;
  const segStart = bookMode ? 0 : ch.start;
  const segLen = Math.max(0.001, (bookMode ? book.duration : ch.end - ch.start));
  const inSeg = clamp(tm - segStart, 0, segLen);
  const long = segLen >= 3600;

  if (!seeking) {
    const seek = $('#seek');
    seek.value = Math.round((inSeg / segLen) * 1000);
    setRangeFill(seek);
    $('#tCur').textContent = fmt(inSeg, long);
    $('#tLeft').textContent = S('timeRight') === 'total' ? fmt(segLen, long) : '-' + fmt((segLen - inSeg) / r, long);
  }
  const p = book.duration ? tm / book.duration : 0;
  $('#barFill').style.width = p * 100 + '%';
  $('#bookFill').style.width = p * 100 + '%';
  // when the seek bar already spans the whole book, a second bar would only repeat it
  $('.book-progress').classList.toggle('same', bookMode && $('#abMark').hidden);
  const leftBook = (book.duration - tm) / rate;
  let prog = t('Прослушано {p}% · осталось {x}', { p: Math.floor(p * 100), x: fmtLong(leftBook) });
  if (rate !== 1) prog += ' ' + t('(при {x})', { x: fmtSpeed(rate) });
  $('#bookProgress').textContent = prog;

  // end times by the clock and forecast
  const ends = [];
  if (S('endClock') && !engine.paused) {
    const chLeft = (ch.end - tm) / rate;
    if (chapters.length > 1) ends.push(t('Глава закончится в {x}', { x: clock(new Date(Date.now() + chLeft * 1000)) }));
    const bEnd = new Date(Date.now() + leftBook * 1000);
    ends.push(t('Книга — {x}', { x: leftBook < 20 * 3600 ? t('в {x}', { x: clock(bEnd) }) : dateStr(bEnd) }));
  }
  if (S('forecast')) {
    const f = forecastFinish(book);
    if (f) ends.push(f);
  }
  $('#endTimes').textContent = ends.join(' · ');

  $('#barTime').textContent = `${fmt(tm, true)} / ${fmt(book.duration, true)}`;
  const chTitle = chapters.length > 1 ? `${ci + 1}/${chapters.length} · ${ch.title}` : (book.author || '');
  $('#barSub').textContent = chTitle;
  $('#pChapter').textContent = chapters.length > 1 ? t('Глава {a} из {b} · {c}', { a: ci + 1, b: chapters.length, c: ch.title }) : '';

  if (ci !== lastChapterIdx) {
    lastChapterIdx = ci;
    $$('#chapterList li').forEach((li, i) => { li.classList.toggle('active', i === ci); li.classList.toggle('past', i < ci); });
    const active = $('#chapterList li.active');
    if (active && !$('#player').hidden && !$('#chapterList').hidden) active.scrollIntoView({ block: 'nearest' });
    updateMediaSession();
    sendState(true);
  }
  if (!engine.paused) syncTextPanel(tm);
  sendState();
}

function renderPlayState() {
  const playing = book && !engine.paused;
  $$('.play-btn[data-act="toggle"]').forEach((b) => { if (b.dataset.state !== String(!!playing)) { b.dataset.state = String(!!playing); b.innerHTML = playing ? ICON.pause : ICON.play; } });
  const hero = $('.cont-card [data-hero-play]');
  if (hero) hero.innerHTML = book && $('.cont-card').dataset.id === book.id && playing ? ICON.pause : ICON.play;
  document.body.classList.toggle('playing', !!playing);
  if ('mediaSession' in navigator) navigator.mediaSession.playbackState = playing ? 'playing' : 'paused';
  if (playing) startVisualizer();
}

function renderSkipLabels() {
  $$('[data-skip="back"]').forEach((s) => (s.textContent = S('back') >= 60 ? S('back') / 60 + "'" : S('back')));
  $$('[data-skip="fwd"]').forEach((s) => (s.textContent = S('fwd') >= 60 ? S('fwd') / 60 + "'" : S('fwd')));
}

/* chapters list & book bar with chapter marks */
function renderChapters() {
  if (!book) return;
  const ul = $('#chapterList');
  ul.innerHTML = chapters.map((c, i) => `<li data-i="${i}"><span class="ln">${i + 1}</span><span class="lt">${esc(c.title)}</span><span class="ld">${fmt(c.end - c.start)}</span></li>`).join('');
  lastChapterIdx = -1;
  const marks = $('#bookMarks');
  marks.innerHTML = '';
  if (S('chapterMarks') && chapters.length > 1 && chapters.length < 400 && book.duration) {
    marks.innerHTML = chapters.slice(1).map((c) => `<i style="left:${(c.start / book.duration) * 100}%"></i>`).join('');
  }
  updateUI(true);
}
$('#chapterList').addEventListener('click', (e) => {
  const li = e.target.closest('li');
  if (li) gotoChapter(+li.dataset.i, true);
});
$('#bookBar').addEventListener('click', (e) => {
  if (!book) return;
  const r = e.currentTarget.getBoundingClientRect();
  seekBook(((e.clientX - r.left) / r.width) * book.duration);
});
$('#bookBar').addEventListener('mousemove', (e) => {
  if (!book) return;
  const r = e.currentTarget.getBoundingClientRect();
  const tm = ((e.clientX - r.left) / r.width) * book.duration;
  e.currentTarget.title = `${fmt(tm, true)} · ${chapters[chapterIndexAt(tm)]?.title || ''}`;
});

/* side tabs */
let sideTab = 'chapters';
function renderSideTabs() {
  const vis = S('sideTabs');
  const hasText = book && (book.kind === 'text' || book.textPath);
  $$('.side-tabs button').forEach((b) => {
    const k = b.dataset.side;
    b.hidden = vis[k] === false || (k === 'text' && !hasText);
  });
  if ($(`.side-tabs [data-side="${sideTab}"]`)?.hidden) sideTab = $$('.side-tabs button').find((b) => !b.hidden)?.dataset.side || 'chapters';
  $('#playerSide').hidden = $$('.side-tabs button').every((b) => b.hidden);
  $('#ytVideoBtn').hidden = book?.kind !== 'yt';
  $('#revealBtn').hidden = !book || ['yt', 'podcast', 'online'].includes(book.kind);
  setSideTab(sideTab);
}
function setSideTab(k) {
  sideTab = k;
  $$('.side-tabs button').forEach((x) => x.classList.toggle('active', x.dataset.side === k));
  $$('.side-pane').forEach((p) => (p.hidden = p.dataset.pane !== k));
  if (k === 'text') syncTextPanel(curTime(), true);
  if (k === 'chapters') { lastChapterIdx = -1; updateUI(true); }
}
$('.side-tabs').addEventListener('click', (e) => { const b = e.target.closest('[data-side]'); if (b) setSideTab(b.dataset.side); });

/* seek bar */
const seekEl = $('#seek');
function seekSegment() {
  const ch = chapters[chapterIndexAt(curTime())] || { start: 0, end: book.duration };
  return S('seekMode') === 'book' || chapters.length <= 1 ? { start: 0, len: book.duration } : { start: ch.start, len: ch.end - ch.start };
}
seekEl.addEventListener('input', () => {
  if (!book) return;
  seeking = true;
  setRangeFill(seekEl);
  const { len } = seekSegment();
  const v = (seekEl.value / 1000) * len;
  $('#tCur').textContent = fmt(v, len >= 3600);
  $('#tLeft').textContent = '-' + fmt((len - v) / currentRate(), len >= 3600);
});
seekEl.addEventListener('change', () => {
  if (!book) return;
  const { start, len } = seekSegment();
  seeking = false;
  seekBook(start + (seekEl.value / 1000) * len);
});
seekEl.addEventListener('wheel', (e) => {
  if (!S('wheelSeek') || !book) return;
  e.preventDefault();
  skip(e.deltaY < 0 ? 10 : -10);
}, { passive: false });

/* ================= buttons (incl. hold-to-scrub) ================= */

function doAct(a, btn) {
  if (a === 'toggle') toggle();
  if (a === 'back') skip(-S('back'));
  if (a === 'fwd') skip(S('fwd'));
  if (a === 'prev') prevChapter();
  if (a === 'next') nextChapter();
  if (a === 'speed') openPop($('#speedPop'), btn);
  if (a === 'sleep') openPop($('#sleepPop'), btn);
  if (a === 'ambient') { renderAmbient(); openPop($('#ambientPop'), btn); }
  if (a === 'whatWas') whatWas(btn);
  if (a === 'replay') replayPhrase();
  if (a === 'ab') abClick();
  if (a === 'bookmark') addBookmarkDialog();
  if (a === 'bedtime') setBedtime(!bedtime);
  if (a === 'fullscreen') api.setFullScreen();
  if (a === 'prevPhrase') prevPhrase();
  if (a === 'nextPhrase') nextPhrase();
}
let holdTimer = null;
let holdRepeat = null;
let held = false;
document.addEventListener('pointerdown', (e) => {
  const btn = e.target.closest('[data-act="back"], [data-act="fwd"]');
  if (!btn || e.button !== 0 || !S('holdScrub')) return;
  held = false;
  const dir = btn.dataset.act === 'fwd' ? 1 : -1;
  let step = 5;
  holdTimer = setTimeout(() => {
    held = true;
    holdRepeat = setInterval(() => { skip(dir * step); step = Math.min(60, step * 1.15); }, 140);
  }, 380);
});
const endHold = () => { clearTimeout(holdTimer); clearInterval(holdRepeat); holdTimer = holdRepeat = null; };
document.addEventListener('pointerup', endHold);
document.addEventListener('pointercancel', endHold);
window.addEventListener('blur', endHold);
document.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-act]');
  if (!btn) return;
  if (held && (btn.dataset.act === 'back' || btn.dataset.act === 'fwd')) { held = false; return; }
  doAct(btn.dataset.act, btn);
});

/* volume */
const volEl = $('#volume');
volEl.addEventListener('input', () => setVolume(volEl.value / 100));
$('#volIcon').addEventListener('click', toggleMute);
$('.tool.vol').addEventListener('wheel', (e) => {
  if (!S('wheelVolume')) return;
  e.preventDefault();
  setVolume(volume + (e.deltaY < 0 ? 1 : -1) * S('volumeStep') / 100);
}, { passive: false });

/* ================= speed ================= */

const SPEED_PRESETS = [0.75, 1, 1.15, 1.25, 1.5, 1.75, 2, 2.5];
function renderSpeed(r) {
  const s = fmtSpeed(r);
  $$('.speed-v').forEach((el) => (el.textContent = s));
  $('#speedBig').textContent = s;
  $('#speedRange').value = Math.round(r * 100);
  setRangeFill($('#speedRange'));
  $$('#speedPresets button').forEach((b) => b.classList.toggle('active', +b.dataset.v === r));
  const key = book && (book.narrator || book.author);
  const nb = $('#narratorSpeed');
  nb.hidden = !key;
  if (key) {
    const saved = S('narratorSpeeds')[key];
    nb.textContent = saved === r ? t('Сохранено для «{x}»', { x: key }) : t('Запомнить для «{x}»', { x: key });
    nb.classList.toggle('on', saved === r);
  }
}
$('#speedPresets').innerHTML = SPEED_PRESETS.map((v) => `<button data-v="${v}">${v}×</button>`).join('');
$('#speedPresets').addEventListener('click', (e) => { if (e.target.dataset.v) applyRate(+e.target.dataset.v); });
$('#speedRange').addEventListener('input', (e) => applyRate(e.target.value / 100));
$('#speedMinus').addEventListener('click', () => applyRate(userRate() - S('speedStep')));
$('#speedPlus').addEventListener('click', () => applyRate(userRate() + S('speedStep')));
$('#narratorSpeed').addEventListener('click', () => {
  const key = book && (book.narrator || book.author);
  if (!key) return;
  const ns = { ...S('narratorSpeeds') };
  if (ns[key] === userRate()) delete ns[key]; else ns[key] = userRate();
  setS('narratorSpeeds', ns);
  renderSpeed(userRate());
});
document.addEventListener('wheel', (e) => {
  const b = e.target.closest('[data-act="speed"]');
  if (!b || !S('wheelSpeed') || !book) return;
  e.preventDefault();
  applyRate(userRate() + (e.deltaY < 0 ? 1 : -1) * S('speedStep'));
}, { passive: false });

/* popovers */
function openPop(pop, anchor) {
  const wasOpen = !pop.hidden;
  closePops();
  if (wasOpen) return;
  pop.hidden = false;
  const a = anchor.getBoundingClientRect(), r = pop.getBoundingClientRect();
  pop.style.left = clamp(a.left + a.width / 2 - r.width / 2, 8, innerWidth - r.width - 8) + 'px';
  pop.style.top = (a.top - r.height - 10 > 8 ? a.top - r.height - 10 : a.bottom + 10) + 'px';
}
function closePops() { $$('.popover').forEach((p) => (p.hidden = true)); }

/* ================= background ambience ================= */

const AMBIENT_ICONS = { off: '∅', rain: '🌧', fire: '🔥', train: '🚆', sea: '🌊', forest: '🌲' };
function renderAmbient() {
  const cur = S('ambient');
  $('#ambientOpts').innerHTML = AMBIENTS.map(([k, l]) => `<button data-amb="${k}" class="${k === cur ? 'active' : ''}"><span>${AMBIENT_ICONS[k]}</span>${esc(t(l))}</button>`).join('');
  const vol = $('#ambientVol');
  vol.value = S('ambientVolume');
  setRangeFill(vol);
  $('#ambientVolRow').hidden = cur === 'off';
  $('#ambientBtn').classList.toggle('on', cur !== 'off');
  $('#ambientV').textContent = cur === 'off' ? t('Фон') : t(AMBIENTS.find(([k]) => k === cur)?.[1] || '');
}
$('#ambientOpts').addEventListener('click', (e) => {
  const b = e.target.closest('[data-amb]');
  if (b) setS('ambient', b.dataset.amb);
});
$('#ambientVol').addEventListener('input', (e) => { setRangeFill(e.target); setS('ambientVolume', +e.target.value); });

/* ================= sleep timer ================= */

let sleep = null;           // {until, minutes} | {chapter: true, end}
let sleepFading = false;
let sleepChimed = false;
const SLEEP_OPTS = [[5, '5 мин'], [10, '10 мин'], [15, '15 мин'], [20, '20 мин'], [30, '30 мин'], [45, '45 мин'], [60, '1 час'], [90, '1,5 часа'], ['chapter', 'Конец главы'], [0, 'Выкл']];
$('#sleepOpts').innerHTML = SLEEP_OPTS.map(([v, l]) => `<button data-v="${v}">${esc(t(l))}</button>`).join('');
$('#sleepOpts').addEventListener('click', (e) => {
  const v = e.target.dataset.v;
  if (v === undefined) return;
  setSleep(v === 'chapter' ? 'chapter' : +v);
  closePops();
});

function setSleep(v, quiet) {
  if (sleepFading) cancelSleepFade();
  sleepChimed = false;
  if (!v) sleep = null;
  else if (v === 'chapter') sleep = { chapter: true, end: chapters[chapterIndexAt(curTime())]?.end ?? book.duration };
  else sleep = { until: Date.now() + v * 60000, minutes: v };
  $$('#sleepOpts button').forEach((b) => b.classList.toggle('active', String(b.dataset.v) === String(v || 0)));
  renderSleep();
  if (v && !quiet) toast(v === 'chapter' ? t('Остановлю в конце главы') : t('Таймер сна: {x}', { x: fmtLong(v * 60) }));
}
function renderSleep() {
  const el = $('#sleepV');
  $('#sleepBtn').classList.toggle('on', !!sleep);
  $('#bedSleep').textContent = sleep ? (sleep.chapter ? t('до конца главы') : fmt((sleep.until - Date.now()) / 1000)) : '';
  if (!sleep) { el.textContent = t('Выкл'); return; }
  if (sleep.chapter) { el.textContent = t('Глава'); return; }
  el.textContent = fmt((sleep.until - Date.now()) / 1000);
}
function sleepLeft() {
  if (!sleep) return Infinity;
  return sleep.chapter ? (sleep.end - curTime()) / currentRate() : (sleep.until - Date.now()) / 1000;
}
async function checkSleep() {
  if (!sleep || sleepFading || engine.paused) return;
  const left = sleepLeft();
  if (left <= 62 && left > 50 && !sleepChimed) {
    sleepChimed = true;
    if (S('sleepChime')) FX.chime();
  }
  const fade = S('sleepFade');
  if (left <= Math.max(0.3, fade)) {
    // still awake? (mouse/keyboard used in the last minute anywhere in Windows)
    if (S('sleepExtend') && !sleep.chapter) {
      const idle = await api.systemIdle();
      if (idle < 50) { setSleep(sleep.minutes, true); toast(t('Таймер сна продлён на {x}', { x: fmtLong(sleep.minutes * 60) })); return; }
    }
    sleepFading = true;
    if (Ambient.src) Ambient.fadeTo(0, fade);
    const fadeStart = Date.now();
    const v0 = volume;
    if (engine === Local) FX.fadeTo(0, fade); else sleepFadeTimer = setInterval(() => {
      const k = 1 - (Date.now() - fadeStart) / 1000 / Math.max(0.1, fade);
      engine.setVolume(Math.max(0, v0 * k));
    }, 250);
    sleepStopTimer = setTimeout(() => {
      clearInterval(sleepFadeTimer);
      sleepFading = false;
      pause();
      if (S('sleepBookmark') && book) {
        book.bookmarks = book.bookmarks.filter((b) => b.auto !== 'sleep');
        book.bookmarks.push({ t: curTime(), note: t('Где я уснул'), auto: 'sleep', created: Date.now() });
        book.bookmarks.sort((a, b) => a.t - b.t);
        renderBookmarks();
      }
      sleep = null;
      if (engine === Local) FX.fadeTo(1, 0.05);
      applyVolume();
      renderSleep();
      $$('#sleepOpts button').forEach((b) => b.classList.toggle('active', b.dataset.v === '0'));
      if (bedtime) setBedtime(false);
      persist();
    }, Math.max(300, fade * 1000));
  }
}
let sleepFadeTimer = null;
let sleepStopTimer = null;
function cancelSleepFade() {
  clearInterval(sleepFadeTimer);
  clearTimeout(sleepStopTimer);
  sleepFading = false;
  if (engine === Local) FX.fadeTo(1, 0.3);
  applyVolume();
  Ambient.sync();
}
// any interaction during the fade cancels it and extends the timer
['pointerdown', 'keydown'].forEach((ev) => document.addEventListener(ev, () => {
  if (sleepFading && sleep && !sleep.chapter) { setSleep(sleep.minutes, true); toast(t('Таймер сна продлён')); }
}, true));
setInterval(() => { if (sleep) { renderSleep(); if (!engine.paused) checkSleep(); } }, 1000);

function inTimeRange(from, to) {
  const now = new Date();
  const m = now.getHours() * 60 + now.getMinutes();
  const [fh, fm] = from.split(':').map(Number);
  const [th, tmm] = to.split(':').map(Number);
  const a = fh * 60 + fm, b = th * 60 + tmm;
  return a <= b ? m >= a && m < b : m >= a || m < b;
}
function maybeAutoSleep() {
  if (sleep || !S('sleepAuto')) return;
  if (inTimeRange(S('sleepAutoFrom'), S('sleepAutoTo'))) setSleep(S('sleepAutoMin'));
}

/* ================= bedtime mode ================= */

let bedtime = false;
function setBedtime(on) {
  bedtime = on;
  document.body.classList.toggle('bedtime', on);
  $('#bedtimeBtn').classList.toggle('on', on);
  $('#bedOverlay').hidden = !on;
  $('#bedOverlay').style.setProperty('--dim', S('bedDim') / 100);
  const user = userRate();
  bedtimeRateDelta = on ? S('bedSpeed') : 0;
  applyRate(user, false);
  applyVolume();
  if (on && !sleep && S('bedTimer')) setSleep(S('bedTimer'));
  if (on) { paintCover($('#bedCover'), book); $('#bedTitle').textContent = book?.title || ''; }
  renderSleep();
  Ambient.sync();
}
$('#bedOverlay').addEventListener('click', (e) => {
  if (e.target.closest('[data-bed="exit"]')) setBedtime(false);
  else if (e.target.closest('[data-bed="toggle"]')) toggle();
  else if (e.target.closest('[data-bed="back"]')) skip(-S('back'));
});

/* ================= bookmarks & quotes ================= */

function addBookmarkDialog(quote = '') {
  if (!book) return;
  const tm = curTime();
  $('#bmDialog').dataset.t = tm;
  $('#bmDialog').dataset.edit = '';
  $('#bmWhere').textContent = `${chapters[chapterIndexAt(tm)]?.title || ''} · ${fmt(tm, book.duration >= 3600)}`;
  $('#bmNote').value = '';
  $('#bmQuote').value = quote;
  $('#bmTitle').textContent = quote ? t('Новая цитата') : t('Новая закладка');
  resetVoice(null);
  openModal('bmDialog');
}

/* ---------- voice notes on bookmarks ---------- */
const VOICE_MAX = 60;
const voice = { rec: null, stream: null, chunks: [], blob: null, file: null, started: 0, timer: 0, ctx: null, resume: false, dropOld: false };
function resetVoice(file) {
  stopVoice(true);
  voice.blob = null;
  voice.file = file || null;
  voice.dropOld = false;
  renderVoice();
}
function renderVoice() {
  const has = !!(voice.blob || (voice.file && !voice.dropOld));
  const on = !!voice.rec;
  $('#voiceRec').classList.toggle('on', on);
  $('#voiceBtnText').textContent = on ? t('Остановить') : has ? t('Перезаписать') : t('Записать голосом');
  $('#voicePlay').hidden = on || !has;
  $('#voiceDrop').hidden = on || !has;
  if (!on) $('#voiceTime').textContent = has && voice.blob ? fmt(voice.len || 0) : '';
}
async function startVoice() {
  if (voice.rec) return;
  try {
    voice.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
  } catch (e) {
    toast(t('Нет доступа к микрофону. Разрешите его в параметрах Windows → Конфиденциальность → Микрофон.'));
    return;
  }
  if ($('#bmDialog').hidden) { stopVoice(true); return; }
  voice.resume = !engine.paused;
  if (voice.resume) engine.pause();
  const mime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus') ? 'audio/webm;codecs=opus' : 'audio/webm';
  const rec = new MediaRecorder(voice.stream, { mimeType: mime, audioBitsPerSecond: 48000 });
  voice.rec = rec;
  voice.chunks = [];
  rec.ondataavailable = (e) => { if (e.data.size) voice.chunks.push(e.data); };
  voice.done = new Promise((r) => rec.addEventListener('stop', () => setTimeout(r, 0)));
  rec.onstop = () => {
    if (!rec.discard && voice.chunks.length) { voice.blob = new Blob(voice.chunks, { type: 'audio/webm' }); voice.len = (performance.now() - voice.started) / 1000; }
    voice.chunks = [];
    renderVoice();
  };
  // live input level
  try {
    voice.ctx = new AudioContext();
    const an = voice.ctx.createAnalyser();
    an.fftSize = 512;
    voice.ctx.createMediaStreamSource(voice.stream).connect(an);
    const buf = new Uint8Array(an.fftSize);
    voice.meter = () => {
      an.getByteTimeDomainData(buf);
      let peak = 0;
      for (const v of buf) peak = Math.max(peak, Math.abs(v - 128));
      $('#voiceLevel').style.width = Math.min(100, (peak / 128) * 160) + '%';
    };
  } catch { voice.meter = null; }
  voice.started = performance.now();
  rec.start(250);
  voice.timer = setInterval(() => {
    const s = (performance.now() - voice.started) / 1000;
    $('#voiceTime').textContent = `${fmt(s)} / ${fmt(VOICE_MAX)}`;
    voice.meter?.();
    if (s >= VOICE_MAX) stopVoice();
  }, 100);
  renderVoice();
}
function stopVoice(discard = false) {
  clearInterval(voice.timer);
  if (voice.rec) {
    voice.rec.discard = discard;
    if (voice.rec.state !== 'inactive') voice.rec.stop();
    voice.rec = null;
  }
  voice.stream?.getTracks().forEach((tr) => tr.stop());
  voice.stream = null;
  voice.ctx?.close().catch(() => {});
  voice.ctx = null;
  voice.meter = null;
  $('#voiceLevel').style.width = '0';
  if (voice.resume) { voice.resume = false; if (book) engine.play(); }
  renderVoice();
}
// Esc or any other way of closing the dialog must not leave the mic on
$('#bmDialog').addEventListener('modal-close', () => { if (voice.rec) stopVoice(true); });
// drop recordings that no bookmark references any more (removed books, edited bookmarks)
setTimeout(() => lib.books.length && api.voiceGc(lib.books.flatMap((b) => (b.bookmarks || []).map((x) => x.voice).filter(Boolean))).catch(() => {}), 8000);
$('#voiceBtn').addEventListener('click', () => (voice.rec ? stopVoice() : startVoice()));
$('#voiceDrop').addEventListener('click', () => { voice.blob = null; if (voice.file) voice.dropOld = true; renderVoice(); });
$('#voicePlay').addEventListener('click', () => {
  if (voice.blob) playVoiceUrl(URL.createObjectURL(voice.blob), true);
  else if (voice.file) playVoiceUrl(mediaUrl({ path: voice.file }));
});
let voicePlayer = null;
let voiceResumeBook = false;
function playVoiceUrl(url, revoke) {
  const carried = !!voicePlayer && voiceResumeBook;
  stopVoicePlayback();
  const a = new Audio(url);
  voicePlayer = a;
  a.dataset.url = url;
  if (S('device') && a.setSinkId) a.setSinkId(S('device')).catch(() => {});
  const wasPlaying = carried || (book && !engine.paused);
  voiceResumeBook = !!wasPlaying;
  if (wasPlaying) engine.pause();
  const done = () => {
    if (revoke) URL.revokeObjectURL(url);
    if (voicePlayer === a) { voicePlayer = null; $$('.bm-voice.playing').forEach((x) => x.classList.remove('playing')); if (wasPlaying && book) engine.play(); }
  };
  a.onended = done;
  a.onerror = () => { done(); toast(t('Запись не найдена')); };
  a.play().catch(done);
  return a;
}
function stopVoicePlayback() {
  if (!voicePlayer) return;
  const a = voicePlayer;
  voicePlayer = null;
  a.pause();
  a.onended?.();
  $$('.bm-voice.playing').forEach((x) => x.classList.remove('playing'));
}
async function commitVoice(bm) {
  if (voice.rec) { const p = voice.done; stopVoice(); await p; }
  if (voice.blob) {
    try {
      const file = await api.voiceSave(await voice.blob.arrayBuffer());
      if (bm.voice) api.voiceDelete(bm.voice);
      bm.voice = file;
    } catch (e) { toast(t('Не удалось сохранить запись: {x}', { x: e.message })); }
  } else if (voice.dropOld && bm.voice) {
    api.voiceDelete(bm.voice);
    delete bm.voice;
  }
  voice.blob = null;
  voice.dropOld = false;
}
let savingBookmark = false;
async function saveBookmark() {
  if (savingBookmark) return;
  savingBookmark = true;
  try { await saveBookmarkNow(); } finally { savingBookmark = false; }
}
async function saveBookmarkNow() {
  const d = $('#bmDialog');
  const note = $('#bmNote').value.trim();
  const quote = $('#bmQuote').value.trim();
  const b = book;
  if (!b) return;
  let bm;
  if (d.dataset.edit !== '') {
    bm = b.bookmarks[+d.dataset.edit];
    if (bm) { bm.note = note; bm.quote = quote; }
  } else {
    bm = { t: +d.dataset.t, note, quote, created: Date.now() };
    b.bookmarks.push(bm);
    b.bookmarks.sort((x, y) => x.t - y.t);
  }
  if (bm) await commitVoice(bm);
  closeModal('bmDialog');
  if (d.dataset.edit === '') toast(bm?.voice ? t('Голосовая закладка сохранена') : quote ? t('Цитата сохранена') : t('Закладка добавлена'));
  persist();
  if (book === b) renderBookmarks();
}
$('#bmSave').addEventListener('click', saveBookmark);
$('#bmCancel').addEventListener('click', () => { stopVoice(true); voice.blob = null; closeModal('bmDialog'); });
$('#bmNote').addEventListener('keydown', (e) => { if (e.key === 'Enter') saveBookmark(); });

function renderBookmarks() {
  const ul = $('#bookmarkList');
  if (!book) return;
  $('#bmCount').textContent = book.bookmarks.length ? `(${book.bookmarks.length})` : '';
  $('#bmExport').hidden = !book.bookmarks.length;
  if (!book.bookmarks.length) {
    ul.innerHTML = `<div class="list-empty">${esc(t('Закладок пока нет.'))}<br>${esc(t('Нажмите «Закладка» или клавишу B, чтобы отметить важное место. В тексте книги можно выделить фрагмент и сохранить его как цитату.'))}</div>`;
    return;
  }
  const long = book.duration >= 3600;
  ul.innerHTML = book.bookmarks.map((b, i) => `<li data-i="${i}" class="${b.auto ? 'auto' : ''}">
      <div class="bm"><div class="bmt">${fmt(b.t, long)} · ${esc(chapters[chapterIndexAt(b.t)]?.title || '')}</div>
      ${b.quote ? `<blockquote>${esc(b.quote)}</blockquote>` : ''}${b.note ? `<div class="bmn">${esc(b.note)}</div>` : ''}
      ${b.voice ? `<button class="bm-voice" data-voice="${i}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>${esc(t('Голосовая заметка'))}</button>` : ''}</div>
      <button class="del" data-edit="${i}" title="${esc(t('Изменить'))}"><svg viewBox="0 0 24 24"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg></button>
      <button class="del" data-del="${i}" title="${esc(t('Удалить'))}">${ICON.x}</button></li>`).join('');
}
$('#bookmarkList').addEventListener('click', (e) => {
  const vb = e.target.closest('[data-voice]');
  if (vb) {
    const bm = book.bookmarks[+vb.dataset.voice];
    if (vb.classList.contains('playing')) { stopVoicePlayback(); return; }
    if (bm?.voice) { playVoiceUrl(mediaUrl({ path: bm.voice })); vb.classList.add('playing'); }
    return;
  }
  const del = e.target.closest('[data-del]');
  if (del) { const [gone] = book.bookmarks.splice(+del.dataset.del, 1); if (gone?.voice) api.voiceDelete(gone.voice); persist(); renderBookmarks(); return; }
  const ed = e.target.closest('[data-edit]');
  if (ed) {
    const bm = book.bookmarks[+ed.dataset.edit];
    $('#bmDialog').dataset.edit = ed.dataset.edit;
    $('#bmWhere').textContent = fmt(bm.t, true);
    $('#bmNote').value = bm.note || '';
    $('#bmQuote').value = bm.quote || '';
    $('#bmTitle').textContent = t('Закладка');
    resetVoice(bm.voice);
    openModal('bmDialog');
    return;
  }
  const li = e.target.closest('li');
  if (li) { seekBook(book.bookmarks[+li.dataset.i].t); play(); }
});
$('#bmExport').addEventListener('click', () => book && exportBookmarks(book));

async function exportBookmarks(b) {
  const ch = buildChapters(b);
  const at = (tm) => ch.findLast?.((c) => tm + 0.25 >= c.start)?.title || '';
  let md = `# ${b.title}\n\n`;
  if (b.author) md += `*${b.author}*\n\n`;
  for (const bm of b.bookmarks) {
    md += `## ${fmt(bm.t, true)} — ${at(bm.t)}\n\n`;
    if (bm.quote) md += bm.quote.split('\n').map((l) => `> ${l}`).join('\n') + '\n\n';
    if (bm.note) md += `${bm.note}\n\n`;
  }
  const quotes = b.bookmarks.filter((x) => x.quote).length;
  const file = await api.saveText({
    title: t('Экспорт закладок'), defaultName: `${b.title} — ${quotes ? t('цитаты и закладки') : t('закладки')}.md`, content: md,
    filters: [{ name: 'Markdown', extensions: ['md'] }, { name: t('Текст'), extensions: ['txt'] }],
  });
  if (file) toast(t('Сохранено: {x}', { x: file }));
}

/* ================= «What was that?», history, phrases, A–B ================= */

function whatWas(btn) {
  if (!book) return;
  if (jumpHistory.length && btn) {
    // open the jump history; the first item rewinds
    renderHistory();
    openPop($('#historyPop'), btn);
    return;
  }
  skip(-S('whatWasSec'));
}
function renderHistory() {
  const list = jumpHistory.slice(-8).reverse();
  $('#historyList').innerHTML = `<button data-h="rewind" class="hist main">↺ ${esc(t('Отмотать на {x}', { x: fmtLong(S('whatWasSec')).replace(/^1 /, '') + (S('whatWasSec') < 60 ? '' : '') }))}</button>`
    + list.map((h, i) => `<button data-h="${jumpHistory.length - 1 - i}" class="hist"><b>${fmt(h.from, true)}</b>
      <span>${esc(chapters[chapterIndexAt(h.from)]?.title || '')}</span><small>${esc(t('до перехода к {x}', { x: fmt(h.to, true) }))}</small></button>`).join('');
}
$('#historyList').addEventListener('click', (e) => {
  const h = e.target.closest('[data-h]')?.dataset.h;
  if (h === undefined) return;
  closePops();
  if (h === 'rewind') { skip(-S('whatWasSec')); return; }
  const item = jumpHistory[+h];
  if (item) seekBook(item.from);
});
function hideAbAndHistory() { jumpHistory.length = 0; ab = null; renderAb(); replay = null; }

function prevPhraseTime(tm) {
  if (engine === TTS) return null;
  const local = tm - offsets[book.position.track];
  const b = Local.boundaries.filter((x) => x < local - 0.6);
  return b.length ? offsets[book.position.track] + b[b.length - 1] - 0.15 : tm - 5;
}
function prevPhrase() {
  if (!book) return;
  if (engine === TTS) { TTS.prevUnit(); return; }
  seekBook(Math.max(0, prevPhraseTime(curTime())), { record: false });
}
let phraseSeek = null;
function nextPhrase() {
  if (!book) return;
  if (engine === TTS) { TTS.nextUnit(); return; }
  if (engine !== Local || engine.paused) { skip(5); return; }
  // fast-forward muted until the next pause in speech (max 20 s)
  phraseSeek = { until: curTime() + 20, seen: Local.boundaries.length };
  FX.fadeTo(0, 0.05);
  audioEl.playbackRate = 4;
}
let replay = null;
function replayPhrase() {
  if (!book) return;
  const now = curTime();
  if (engine === TTS) { TTS.prevUnit(); return; }
  const from = Math.max(0, (prevPhraseTime(now) ?? now - 5) - 0.3);
  replay = { until: now, rate: userRate() };
  applyRate(Math.min(userRate(), S('replayRate') * userRate()), false);
  seekBook(from, { record: false });
  if (engine.paused) play();
}
function checkReplay() {
  if (phraseSeek) {
    if (Local.boundaries.length > phraseSeek.seen || curTime() >= phraseSeek.until) {
      phraseSeek = null;
      audioEl.playbackRate = Local.rate;
      FX.fadeTo(1, 0.15);
    }
  }
  if (replay && curTime() >= replay.until) {
    applyRate(replay.rate, false);
    replay = null;
  }
}

let ab = null; // {a, b}
function abClick() {
  if (!book) return;
  const tm = curTime();
  if (!ab) ab = { a: tm, b: null };
  else if (ab.b === null) {
    if (tm <= ab.a + 0.5) { ab = null; } else { ab.b = tm; seekBook(ab.a, { record: false }); }
  } else ab = null;
  renderAb();
  toast(!ab ? t('Повтор A–B выключен') : ab.b === null ? t('Точка A: {x}. Нажмите ещё раз в точке B', { x: fmt(ab.a, true) }) : t('Повтор {a} — {b}', { a: fmt(ab.a, true), b: fmt(ab.b, true) }));
}
function renderAb() {
  const el = $('#abBtn');
  el.classList.toggle('on', !!ab);
  $('#abV').textContent = !ab ? 'A–B' : ab.b === null ? 'A…' : 'A↔B';
  const mark = $('#abMark');
  if (ab && ab.b !== null && book?.duration) {
    mark.hidden = false;
    mark.style.left = (ab.a / book.duration) * 100 + '%';
    mark.style.width = ((ab.b - ab.a) / book.duration) * 100 + '%';
  } else mark.hidden = true;
}
function checkAb() { if (ab && ab.b !== null && curTime() >= ab.b) seekBook(ab.a, { record: false }); }

/* ================= autopause ================= */

let autoPaused = null; // 'call' | 'voice' | 'unplug' | 'lock'
function autoPause(reason) {
  if (!book || engine.paused) return;
  autoPaused = reason;
  pause();
  toast({ call: t('Пауза: идёт звонок'), voice: t('Пауза: рядом говорят'), unplug: t('Пауза: наушники отключены'), lock: t('Пауза: компьютер заблокирован') }[reason]);
}
function autoResume(reason) {
  if (autoPaused !== reason || !book) return;
  autoPaused = null;
  play();
}

api.onPlayerCmd((c, arg) => {
  if (c === 'toggle') toggle();
  if (c === 'back') skip(-S('back'));
  if (c === 'fwd') skip(S('fwd'));
  if (c === 'prev') prevChapter();
  if (c === 'next') nextChapter();
  if (c === 'state') sendState(true);
  if (c === 'openBook') { const b = lib.books.find((x) => x.id === arg); if (b) openBook(b, true); }
  if (c === 'lock') autoPause('lock');
  if (c === 'call') {
    if (arg && S('pauseOnCall')) autoPause('call');
    if (!arg && S('resumeAfterCall')) autoResume('call');
  }
});

// headphones unplugged: an output device disappeared while playing
let outputs = null;
async function listOutputs() {
  try { return (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audiooutput'); } catch { return []; }
}
listOutputs().then((d) => (outputs = d));
navigator.mediaDevices?.addEventListener('devicechange', async () => {
  const now = await listOutputs();
  const gone = outputs && outputs.filter((d) => d.deviceId !== 'default' && d.deviceId !== 'communications' && !now.some((n) => n.deviceId === d.deviceId));
  outputs = now;
  if (gone?.length && S('pauseOnUnplug')) autoPause('unplug');
  if (S('device') && !now.some((d) => d.deviceId === S('device'))) FX.setSink('');
  else if (S('device')) FX.setSink(S('device'));
  refreshDeviceSelect?.();
});

// someone talking nearby (microphone level), only while playing
const voiceWatch = { stream: null, ctx: null, an: null, timer: null, loud: 0, quiet: 0 };
async function updateVoiceWatch() {
  const want = S('pauseOnVoice') && book && (!engine.paused || autoPaused === 'voice');
  if (want && !voiceWatch.stream) {
    try {
      voiceWatch.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: false } });
      voiceWatch.ctx = new AudioContext();
      voiceWatch.an = voiceWatch.ctx.createAnalyser();
      voiceWatch.an.fftSize = 1024;
      voiceWatch.ctx.createMediaStreamSource(voiceWatch.stream).connect(voiceWatch.an);
      const buf = new Float32Array(1024);
      voiceWatch.timer = setInterval(() => {
        voiceWatch.an.getFloatTimeDomainData(buf);
        let s = 0;
        for (let i = 0; i < buf.length; i++) s += buf[i] * buf[i];
        const db = 20 * Math.log10(Math.sqrt(s / buf.length) + 1e-9);
        const thr = -20 - (S('voiceSensitivity') / 100) * 30;
        if (db > thr) { voiceWatch.loud += 0.1; voiceWatch.quiet = 0; } else { voiceWatch.quiet += 0.1; voiceWatch.loud = Math.max(0, voiceWatch.loud - 0.05); }
        if (voiceWatch.loud > 0.7 && !engine.paused) { voiceWatch.loud = 0; autoPause('voice'); }
        if (autoPaused === 'voice' && voiceWatch.quiet > 3 && S('resumeAfterVoice')) { voiceWatch.quiet = 0; autoResume('voice'); }
        if (autoPaused === 'voice' && voiceWatch.quiet > 120) updateVoiceWatch();
      }, 100);
    } catch { toast(t('Нет доступа к микрофону')); setS('pauseOnVoice', false); }
  } else if (!want && voiceWatch.stream) {
    clearInterval(voiceWatch.timer);
    voiceWatch.stream.getTracks().forEach((tr) => tr.stop());
    voiceWatch.ctx.close();
    Object.assign(voiceWatch, { stream: null, ctx: null, an: null, timer: null, loud: 0, quiet: 0 });
  }
}
onMedia('play', () => { if (autoPaused && autoPaused !== 'voice') autoPaused = null; updateVoiceWatch(); });
onMedia('pause', () => setTimeout(updateVoiceWatch, 50));

/* ================= keyboard ================= */

function keyName(e) {
  const k = e.key === ' ' ? 'Space' : e.key.length === 1 ? (/[a-zа-яёіїєґ]/i.test(e.key) ? codeLetter(e) : e.key) : e.key;
  return [e.ctrlKey && 'Ctrl', e.altKey && 'Alt', e.shiftKey && e.key.length > 1 && 'Shift', k].filter(Boolean).join('+');
}
// letters by physical key, so shortcuts work in any keyboard layout
function codeLetter(e) { return /^Key[A-Z]$/.test(e.code) ? e.code.slice(3) : e.key.toUpperCase(); }

const KEY_HANDLERS = {
  toggle, back: () => skip(-S('back')), fwd: () => skip(S('fwd')), prevChapter, nextChapter, prevPhrase, nextPhrase, replayPhrase,
  whatWas: () => skip(-S('whatWasSec')),
  speedDown: () => applyRate(userRate() - S('speedStep')), speedUp: () => applyRate(userRate() + S('speedStep')), speedReset: () => applyRate(1),
  volDown: () => setVolume(volume - S('volumeStep') / 100), volUp: () => setVolume(volume + S('volumeStep') / 100), mute: toggleMute,
  bookmark: () => addBookmarkDialog(), voiceBookmark: () => { addBookmarkDialog(); startVoice(); }, ab: abClick, sleep: () => setSleep(sleep ? 0 : S('sleepDefault')), bedtime: () => setBedtime(!bedtime),
  player: () => ($('#player').hidden ? showPlayer() : hidePlayer()), fullscreen: () => api.setFullScreen(), mini: () => api.toggleMini(),
  palette: () => openPalette(), search: () => { hidePlayer(); setView('library'); $('#search').focus(); }, random: randomBook,
  zoomIn: () => setS('zoom', clamp(S('zoom') + 10, 70, 160)), zoomOut: () => setS('zoom', clamp(S('zoom') - 10, 70, 160)), zoomReset: () => setS('zoom', 100),
  settings: () => openSettings(),
};
const PLAYBACK_KEYS = new Set(['toggle', 'back', 'fwd', 'prevChapter', 'nextChapter', 'prevPhrase', 'nextPhrase', 'replayPhrase', 'whatWas', 'speedDown', 'speedUp', 'speedReset', 'volDown', 'volUp', 'mute', 'bookmark', 'voiceBookmark', 'ab', 'sleep', 'bedtime']);

document.addEventListener('keydown', (e) => {
  if (capturingKey) return;
  const typing = e.target.matches('input[type=text], input[type=search], input:not([type]), textarea, select, [contenteditable]');
  if (e.key === 'Escape') {
    if (!$('#palette').hidden) { closeModal('palette'); return; }
    if (anyModalOpen()) { $$('.modal').forEach((m) => { if (!m.hidden && !m.dataset.sticky) closeModal(m.id); }); return; }
    if (typing) { e.target.blur(); return; }
    if (!$$('.popover').every((p) => p.hidden)) { closePops(); return; }
    if (bedtime) { setBedtime(false); return; }
    hidePlayer();
    return;
  }
  const name = keyName(e);
  const map = S('keymap');
  const action = Object.keys(map).find((a) => map[a] === name);
  if (!action) return;
  if (typing && !e.ctrlKey && !/^F\d+$/.test(e.key)) return;
  if (anyModalOpen() && action !== 'palette') return;
  if (PLAYBACK_KEYS.has(action) && !book) return;
  e.preventDefault();
  KEY_HANDLERS[action]?.();
});

/* ================= command palette (Ctrl+K) ================= */

function paletteItems() {
  const items = [];
  const act = (label, run, hint = '') => items.push({ label, run, hint, kind: 'act' });
  if (book) {
    act(engine.paused ? t('Воспроизвести') : t('Пауза'), toggle, 'Space');
    act(t('Следующая глава'), nextChapter); act(t('Предыдущая глава'), prevChapter);
    act(t('Закладка'), () => addBookmarkDialog()); act(t('Таймер сна'), () => setSleep(S('sleepDefault')));
    act(t('Режим «Перед сном»'), () => { showPlayer(); setBedtime(true); });
    act(t('Повтор A–B'), abClick); act(t('Переслушать фразу'), replayPhrase);
    act(t('Изменить книгу…'), () => openEditor(book)); act(t('Открыть плеер'), showPlayer);
    chapters.forEach((c, i) => items.push({ label: c.title, hint: t('Глава {n}', { n: i + 1 }), kind: 'ch', run: () => gotoChapter(i, true) }));
  }
  act(t('Библиотека'), () => setView('library')); act(t('Каталог бесплатных книг'), () => setView('catalog'));
  act(t('Статистика'), () => setView('stats')); act(t('Хочу послушать'), () => setView('wish')); act(t('Полки и серии'), () => setView('shelves'));
  act(t('Настройки'), () => openSettings()); act(t('Гид по возможностям'), openGuide); act(t('«Что послушать?»'), randomBook); act(t('Мини-плеер'), () => api.toggleMini());
  act(t('Добавить по ссылке (YouTube, подкаст)…'), openAddUrl); act(t('Поиск дубликатов'), openDuplicates);
  act(t('Полный экран'), () => api.setFullScreen());
  for (const b of lib.books) items.push({ label: b.title, hint: b.author || '', kind: 'book', run: () => { openBook(b, true); showPlayer(); } });
  return items;
}
let palItems = [];
let palSel = 0;
function openPalette() {
  $('#palInput').value = '';
  renderPalette();
  openModal('palette');
}
function renderPalette() {
  const q = $('#palInput').value.trim().toLowerCase();
  const all = paletteItems();
  palItems = (q ? all.filter((i) => (i.label + ' ' + i.hint).toLowerCase().includes(q)) : all.filter((i) => i.kind !== 'ch')).slice(0, 60);
  palSel = 0;
  $('#palList').innerHTML = palItems.map((i, n) => `<li data-n="${n}" class="${n === 0 ? 'sel' : ''}"><span class="pk ${i.kind}"></span><span class="pl">${esc(i.label)}</span><span class="ph">${esc(i.hint)}</span></li>`).join('')
    || `<div class="list-empty">${esc(t('Ничего не найдено'))}</div>`;
}
$('#palInput').addEventListener('input', renderPalette);
$('#palInput').addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    palSel = clamp(palSel + (e.key === 'ArrowDown' ? 1 : -1), 0, palItems.length - 1);
    $$('#palList li').forEach((li, n) => li.classList.toggle('sel', n === palSel));
    $('#palList li.sel')?.scrollIntoView({ block: 'nearest' });
  }
  if (e.key === 'Enter' && palItems[palSel]) { closeModal('palette'); palItems[palSel].run(); }
});
$('#palList').addEventListener('click', (e) => {
  const li = e.target.closest('li');
  if (li) { closeModal('palette'); palItems[+li.dataset.n]?.run(); }
});
$('#palette').addEventListener('mousedown', (e) => { if (e.target.id === 'palette') closeModal('palette'); });

/* ================= visualizer ================= */

let vizRaf = 0;
const vizCanvas = $('#viz');
const vizCtx = vizCanvas.getContext('2d');
let vizData = null;
function startVisualizer() {
  if (vizRaf || S('visualizer') === 'off' || $('#player').hidden) return;
  vizRaf = requestAnimationFrame(drawViz);
}
function stopVisualizer() {
  cancelAnimationFrame(vizRaf);
  vizRaf = 0;
  vizCtx.clearRect(0, 0, vizCanvas.width, vizCanvas.height);
  $('#pCover').style.boxShadow = '';
}
let vizLast = 0;
let vizAccent = '';
let vizAccentAt = -1e9;
function drawViz(ts) {
  vizRaf = 0;
  if ($('#player').hidden || S('visualizer') === 'off' || !book) { stopVisualizer(); return; }
  if (engine.paused) { vizCtx.clearRect(0, 0, vizCanvas.width, vizCanvas.height); return; }
  vizRaf = requestAnimationFrame(drawViz);
  if (ts - vizLast < 33) return; // ~30 fps
  vizLast = ts;
  const w = vizCanvas.clientWidth, h = vizCanvas.clientHeight;
  if (vizCanvas.width !== w * devicePixelRatio) { vizCanvas.width = w * devicePixelRatio; vizCanvas.height = h * devicePixelRatio; }
  const ctx = vizCtx;
  ctx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
  ctx.clearRect(0, 0, w, h);
  if (ts - vizAccentAt > 1000) {
    vizAccentAt = ts;
    const cs = getComputedStyle(document.body);
    vizAccent = cs.getPropertyValue('--book-accent').trim() || cs.getPropertyValue('--accent').trim();
  }
  const accent = vizAccent;
  let levels;
  if (engine === Local && FX.ctx) {
    const an = FX.nodes.anOut;
    vizData = vizData && vizData.length === an.frequencyBinCount ? vizData : new Uint8Array(an.frequencyBinCount);
    an.getByteFrequencyData(vizData);
    // 16 log-spaced bands (speech lives low), mirrored around the centre
    const half = Array.from({ length: 16 }, (_, i) => {
      const a = Math.floor(1 + Math.pow(i / 16, 1.7) * 72), b = Math.max(a + 1, Math.floor(1 + Math.pow((i + 1) / 16, 1.7) * 72));
      let m = 0;
      for (let k = a; k < b; k++) m = Math.max(m, vizData[k]);
      return Math.pow(m / 255, 1.4);
    });
    levels = [...half.slice().reverse(), ...half];
  } else {
    // YouTube / speech: gentle synthetic motion
    levels = Array.from({ length: 32 }, (_, i) => 0.25 + 0.2 * Math.sin(ts / 260 + i * 0.6) * Math.sin(ts / 410 + i));
  }
  const mode = S('visualizer');
  if (mode === 'glow') {
    const avg = levels.reduce((a, b) => a + b, 0) / levels.length;
    $('#pCover').style.boxShadow = `0 24px 60px #000a, 0 0 ${20 + avg * 90}px ${accent}66`;
    return;
  }
  ctx.fillStyle = accent;
  ctx.strokeStyle = accent;
  if (mode === 'wave') {
    ctx.lineWidth = 2;
    ctx.beginPath();
    levels.forEach((v, i) => { const x = (i / (levels.length - 1)) * w; const y = h / 2 - v * h * 0.45 * (i % 2 ? 1 : -1); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
    ctx.globalAlpha = 0.8;
    ctx.stroke();
    ctx.globalAlpha = 1;
    return;
  }
  const bw = w / levels.length;
  levels.forEach((v, i) => {
    const bh = Math.max(2, v * h);
    ctx.globalAlpha = 0.35 + v * 0.65;
    ctx.fillRect(i * bw + 1, (h - bh) / 2, bw - 2, bh);
  });
  ctx.globalAlpha = 1;
}
onMedia('play', startVisualizer);

/* ================= cover colour ================= */

const coverColors = new Map();
async function applyCoverColor(b) {
  document.body.style.removeProperty('--book-accent');
  if (!S('accentFromCover') || !b.cover) return;
  let c = coverColors.get(b.cover);
  if (!c) {
    const data = await api.coverData(b.cover);
    if (!data || book !== b) return;
    c = await dominantColor(data);
    coverColors.set(b.cover, c);
  }
  if (c && book === b) document.body.style.setProperty('--book-accent', c);
  sendState(true);
}
function dominantColor(src) {
  return new Promise((res) => {
    const img = new Image();
    img.onload = () => {
      const cv = document.createElement('canvas');
      cv.width = cv.height = 40;
      const cx = cv.getContext('2d');
      cx.drawImage(img, 0, 0, 40, 40);
      const d = cx.getImageData(0, 0, 40, 40).data;
      let best = null, bestScore = -1;
      const buckets = new Map();
      for (let i = 0; i < d.length; i += 4) {
        const [r, g, b] = [d[i], d[i + 1], d[i + 2]];
        const max = Math.max(r, g, b), min = Math.min(r, g, b);
        const sat = max ? (max - min) / max : 0;
        if (max < 60 || sat < 0.25) continue;
        const key = `${r >> 5},${g >> 5},${b >> 5}`;
        const e = buckets.get(key) || { n: 0, r: 0, g: 0, b: 0, sat: 0 };
        e.n++; e.r += r; e.g += g; e.b += b; e.sat += sat;
        buckets.set(key, e);
      }
      for (const e of buckets.values()) {
        const score = e.n * (e.sat / e.n);
        if (score > bestScore) { bestScore = score; best = e; }
      }
      if (!best) { res(null); return; }
      let [r, g, b] = [best.r / best.n, best.g / best.n, best.b / best.n];
      // keep it readable: lift dark colours
      const l = (Math.max(r, g, b) + Math.min(r, g, b)) / 2 / 255;
      if (l < 0.5) { const k = 0.55 / Math.max(0.1, l); r = Math.min(255, r * k); g = Math.min(255, g * k); b = Math.min(255, b * k); }
      res(`rgb(${r | 0}, ${g | 0}, ${b | 0})`);
    };
    img.onerror = () => res(null);
    img.src = src;
  });
}

/* ================= media session, tray, mini player, taskbar ================= */

const artCache = new Map();
async function updateMediaSession() {
  if (!('mediaSession' in navigator) || !book) return;
  const b = book;
  if (b.cover && !artCache.has(b.cover)) {
    artCache.set(b.cover, await api.coverData(b.cover));
    if (artCache.size > 20) artCache.delete(artCache.keys().next().value);
  }
  if (book !== b) return;
  const art = b.cover && artCache.get(b.cover);
  const ci = chapterIndexAt(curTime());
  navigator.mediaSession.metadata = new MediaMetadata({
    title: chapters.length > 1 ? chapters[ci]?.title || b.title : b.title,
    artist: b.author || '',
    album: b.title,
    artwork: art ? [{ src: art, sizes: '512x512' }] : [],
  });
}
if ('mediaSession' in navigator) {
  const ms = navigator.mediaSession;
  ms.setActionHandler('play', play);
  ms.setActionHandler('pause', pause);
  ms.setActionHandler('seekbackward', () => skip(-S('back')));
  ms.setActionHandler('seekforward', () => skip(S('fwd')));
  ms.setActionHandler('previoustrack', prevChapter);
  ms.setActionHandler('nexttrack', nextChapter);
}

let lastStateSent = 0;
let stateTimer = null;
function sendState(force) {
  const now = Date.now();
  if (!force && now - lastStateSent < 1000) {
    if (!stateTimer) stateTimer = setTimeout(() => { stateTimer = null; sendState(true); }, 1000);
    return;
  }
  lastStateSent = now;
  const tm = book ? curTime() : 0;
  const ci = book ? chapterIndexAt(tm) : 0;
  const ch = chapters[ci];
  const recent = lib.books.filter((b) => b.lastPlayed && b !== book).sort((a, b) => b.lastPlayed - a.lastPlayed).slice(0, 6).map((b) => ({ id: b.id, title: b.title, author: b.author || '' }));
  api.sendState({
    hasBook: !!book,
    playing: !!book && !engine.paused,
    title: book?.title || '',
    author: book?.author || '',
    chapter: chapters.length > 1 && ch ? ch.title : '',
    progress: book && book.duration ? tm / book.duration : 0,
    chapterProgress: ch && ch.end > ch.start ? (tm - ch.start) / (ch.end - ch.start) : 0,
    coverData: book?.cover ? artCache.get(book.cover) || null : null,
    accent: getComputedStyle(document.body).getPropertyValue('--book-accent').trim() || getComputedStyle(document.body).getPropertyValue('--accent').trim(),
    theme: document.body.dataset.theme === 'light' || document.body.dataset.theme === 'sepia' ? 'light' : 'dark',
    recent,
    strings: { back: t('Назад'), fwd: t('Вперёд'), toggle: t('Пауза / воспроизведение'), expand: t('Открыть Audiora'), close: t('Закрыть'), empty: t('Ничего не играет') },
  });
}

/* ================= text panel (text next to audio, TTS highlight, quotes) ================= */

let textData = null;
let textFor = null;
let textUnit = null;
async function loadTextPanel() {
  textData = null;
  textFor = null;
  const pane = $('#textPane');
  pane.innerHTML = '';
  if (!book || !(book.kind === 'text' || book.textPath)) return;
  const b = book;
  const file = b.kind === 'text' ? b.path : b.textPath;
  pane.innerHTML = `<div class="list-empty">${esc(t('Загрузка текста…'))}</div>`;
  const data = await api.text(b.kind === 'text' ? b.id : b.id + '-t', file);
  if (book !== b) return;
  if (!data || data.error) { pane.innerHTML = `<div class="list-empty">${esc(t('Не удалось открыть текст: {x}', { x: data?.error || '' }))}</div>`; return; }
  textData = data;
  textFor = b.id;
  const frag = document.createDocumentFragment();
  data.chapters.forEach((c, ci) => {
    const h = document.createElement('h4');
    h.textContent = chapterTitle(c.title, ci);
    h.dataset.ch = ci;
    frag.appendChild(h);
    c.paras.forEach((p, pi) => {
      const el = document.createElement('p');
      el.textContent = p;
      el.dataset.ch = ci;
      el.dataset.p = pi;
      frag.appendChild(el);
    });
  });
  pane.innerHTML = '';
  pane.appendChild(frag);
  if (b.kind === 'text' && !b.cover && data.cover) { b.cover = data.cover; paintCover($('#pCover'), b); renderAll(); }
  syncTextPanel(curTime(), true);
}
onMedia('unit', (e) => {
  if (!textData || book?.kind !== 'text') return;
  highlightPara(e.detail.ch, e.detail.para);
});
function highlightPara(ch, p, scroll = true) {
  const key = `${ch}:${p}`;
  if (textUnit === key) return;
  textUnit = key;
  $('#textPane .cur')?.classList.remove('cur');
  const el = p < 0 ? $(`#textPane h4[data-ch="${ch}"]`) : $(`#textPane p[data-ch="${ch}"][data-p="${p}"]`);
  if (!el) return;
  el.classList.add('cur');
  if (scroll && !$('#textPane').hidden && !textSelecting) el.scrollIntoView({ block: 'center', behavior: S('animations') ? 'smooth' : 'auto' });
}
// for audio books: approximate position in the text
function syncTextPanel(tm, force) {
  if (!textData || !book || book.kind === 'text' || textFor !== book.id || $('#textPane').hidden) return;
  if (!force && Math.random() > 0.2) return; // cheap throttling
  const ci = chapterIndexAt(tm);
  const ch = chapters[ci];
  let tci, frac;
  if (textData.chapters.length === chapters.length && ch) {
    tci = ci;
    frac = (tm - ch.start) / Math.max(1, ch.end - ch.start);
  } else {
    const total = textData.chapters.reduce((s, c) => s + c.paras.reduce((a, p) => a + p.length, 0), 0);
    let target = (tm / Math.max(1, book.duration)) * total;
    tci = 0;
    for (; tci < textData.chapters.length; tci++) {
      const len = textData.chapters[tci].paras.reduce((a, p) => a + p.length, 0);
      if (target <= len) { frac = target / Math.max(1, len); break; }
      target -= len;
    }
    tci = Math.min(tci, textData.chapters.length - 1);
  }
  const paras = textData.chapters[tci]?.paras || [];
  const totalC = paras.reduce((a, p) => a + p.length, 0);
  let acc = 0, pi = 0;
  for (; pi < paras.length; pi++) { acc += paras[pi].length; if (acc / Math.max(1, totalC) >= (frac || 0)) break; }
  highlightPara(tci, Math.min(pi, paras.length - 1));
}
// click on a paragraph: jump there (text books exactly, audio books approximately)
$('#textPane').addEventListener('dblclick', (e) => {
  const p = e.target.closest('p, h4');
  if (!p || !book || !textData) return;
  const ci = +p.dataset.ch, pi = p.dataset.p === undefined ? -1 : +p.dataset.p;
  if (book.kind === 'text') {
    const u = TTS.units.findIndex((x) => x.ch === ci && x.para >= pi);
    if (u >= 0) { seekBook(TTS.units[u].start); play(); }
  } else {
    const paras = textData.chapters[ci].paras;
    const before = paras.slice(0, Math.max(0, pi)).reduce((a, x) => a + x.length, 0);
    const frac = before / Math.max(1, paras.reduce((a, x) => a + x.length, 0));
    if (textData.chapters.length === chapters.length) seekBook(chapters[ci].start + frac * (chapters[ci].end - chapters[ci].start));
    else {
      const total = textData.chapters.reduce((s, c) => s + c.paras.reduce((a, x) => a + x.length, 0), 0);
      const pos = textData.chapters.slice(0, ci).reduce((s, c) => s + c.paras.reduce((a, x) => a + x.length, 0), 0) + before;
      seekBook((pos / Math.max(1, total)) * book.duration);
    }
    play();
  }
});
// select text → "save quote"
let textSelecting = false;
$('#textPane').addEventListener('mousedown', () => { textSelecting = true; });
document.addEventListener('mouseup', () => {
  if (!textSelecting) return;
  textSelecting = false;
  const sel = window.getSelection();
  const txt = sel && sel.toString().trim();
  const btn = $('#quoteBtn');
  if (!txt || !$('#textPane').contains(sel.anchorNode)) { btn.hidden = true; return; }
  const r = sel.getRangeAt(0).getBoundingClientRect();
  btn.hidden = false;
  btn.style.left = clamp(r.left + r.width / 2 - 70, 8, innerWidth - 150) + 'px';
  btn.style.top = Math.max(8, r.top - 40) + 'px';
  btn.dataset.text = txt.slice(0, 2000);
});
$('#quoteBtn').addEventListener('mousedown', (e) => e.preventDefault());
$('#quoteBtn').addEventListener('click', () => {
  $('#quoteBtn').hidden = true;
  addBookmarkDialog($('#quoteBtn').dataset.text);
  window.getSelection()?.removeAllRanges();
});
$('#textPane').addEventListener('scroll', () => { $('#quoteBtn').hidden = true; });

/* ================= queue & about ================= */

function toggleQueue(b) {
  if (lib.queue.includes(b.id)) lib.queue = lib.queue.filter((id) => id !== b.id);
  else { lib.queue.push(b.id); toast(t('Добавлено в очередь: {x}', { x: b.title })); }
  persist();
  renderQueue();
}
function renderQueue() {
  lib.queue = lib.queue.filter((id) => lib.books.some((b) => b.id === id));
  const ul = $('#queueList');
  $('#qCount').textContent = lib.queue.length ? `(${lib.queue.length})` : '';
  if (!lib.queue.length) {
    ul.innerHTML = `<div class="list-empty">${esc(t('Очередь пуста.'))}<br>${esc(t('Добавляйте книги через правый клик → «Добавить в очередь». Когда текущая книга закончится, включится следующая.'))}</div>`;
    return;
  }
  ul.innerHTML = lib.queue.map((id, i) => {
    const b = lib.books.find((x) => x.id === id);
    return `<li data-i="${i}"><div class="cover xs"></div><div class="bm"><div class="bmt">${esc(b.title)}</div><div class="bmn">${esc(b.author || '')} · ${fmtLong(b.duration - bookPos(b))}</div></div>
      <button class="del" data-up="${i}" title="${esc(t('Выше'))}">${ICON.up}</button><button class="del" data-down="${i}" title="${esc(t('Ниже'))}">${ICON.down}</button>
      <button class="del" data-rm="${i}" title="${esc(t('Убрать'))}">${ICON.x}</button></li>`;
  }).join('');
  $$('#queueList .cover').forEach((c, i) => paintCover(c, lib.books.find((x) => x.id === lib.queue[i])));
}
$('#queueList').addEventListener('click', (e) => {
  const q = lib.queue;
  const up = e.target.closest('[data-up]'), down = e.target.closest('[data-down]'), rm = e.target.closest('[data-rm]');
  if (up) { const i = +up.dataset.up; if (i > 0) [q[i - 1], q[i]] = [q[i], q[i - 1]]; }
  else if (down) { const i = +down.dataset.down; if (i < q.length - 1) [q[i + 1], q[i]] = [q[i], q[i + 1]]; }
  else if (rm) q.splice(+rm.dataset.rm, 1);
  else { const li = e.target.closest('li'); const b = li && lib.books.find((x) => x.id === q[+li.dataset.i]); if (b) { q.splice(+li.dataset.i, 1); openBook(b, true); } }
  persist();
  renderQueue();
});

function renderAbout() {
  if (!book) return;
  const b = book;
  const rows = [
    [t('Автор'), b.author], [t('Чтец'), b.narrator], [t('Серия'), b.series && `${b.series}${b.seriesIndex ? ' #' + b.seriesIndex : ''}`],
    [t('Год'), b.year], [t('Длительность'), b.duration && fmtLong(b.duration)], [t('Полки'), (b.tags || []).join(', ')],
    [t('Добавлена'), b.addedAt && dateStr(new Date(b.addedAt), { day: 'numeric', month: 'long', year: 'numeric' })],
    [t('Прослушана'), b.finishedAt && dateStr(new Date(b.finishedAt), { day: 'numeric', month: 'long', year: 'numeric' })],
    [t('Источник'), b.feedUrl || (b.ytSource && 'YouTube') || b.path],
  ].filter(([, v]) => v);
  $('#aboutPane').innerHTML = `<dl>${rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>
    ${b.description ? `<p class="desc">${esc(b.description)}</p>` : `<p class="muted">${esc(t('Описания нет. Его можно найти в интернете в окне «Изменить книгу».'))}</p>`}
    <button class="btn sm" id="aboutEdit">${esc(t('Изменить…'))}</button>`;
  $('#aboutEdit').onclick = () => openEditor(b);
}

/* ================= forecast ================= */

let paceCache = { key: '', perDay: 0 };
function forecastFinish(b) {
  if (!lib.stats || b.finished) return '';
  if (paceCache.key !== dayKey()) {
    const days = Object.entries(lib.stats.days || {}).filter(([k]) => Date.now() - new Date(k).getTime() < 14 * 864e5);
    paceCache = { key: dayKey(), perDay: days.reduce((s, [, d]) => s + (d.content || d.sec || 0), 0) / 14 };
  }
  const perDay = paceCache.perDay;
  if (perDay < 300) return '';
  const left = b.duration - curTime();
  const n = Math.ceil(left / perDay);
  if (n <= 1) return '';
  return t('при вашем темпе — к {x}', { x: dateStr(new Date(Date.now() + n * 864e5)) });
}

/* ================= init ================= */

function initPlayerUI() {
  renderSleep();
  renderAmbient();
  renderAb();
  renderQueue();
  applyToolVisibility();
}
function applyToolVisibility() {
  const vis = S('playerTools');
  $$('.tools [data-tool]').forEach((el) => (el.hidden = vis[el.dataset.tool] === false));
  $('#barSpeed').hidden = !S('barSpeed');
  $('#barTime').hidden = !S('barTime');
  renderSideTabs();
}
