'use strict';
/* global api */

const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const audio = $('#audio');

const ICON_PLAY = '<svg viewBox="0 0 24 24"><path d="M7 4.5v15a1 1 0 0 0 1.5.86l12.5-7.5a1 1 0 0 0 0-1.72L8.5 3.64A1 1 0 0 0 7 4.5z"/></svg>';
const ICON_PAUSE = '<svg viewBox="0 0 24 24"><rect x="5.5" y="4" width="4.5" height="16" rx="1.2"/><rect x="14" y="4" width="4.5" height="16" rx="1.2"/></svg>';
const ICON_X = '<svg viewBox="0 0 24 24"><path d="M18 6 6 18M6 6l12 12"/></svg>';
const SPEEDS = [0.75, 1, 1.15, 1.25, 1.5, 1.75, 2, 2.5];
const SLEEP = [[5, '5 мин'], [10, '10 мин'], [15, '15 мин'], [30, '30 мин'], [45, '45 мин'], [60, '1 час'], [90, '1,5 часа'], ['chapter', 'Конец главы'], [0, 'Выкл']];

const DEFAULT_SETTINGS = { back: 15, fwd: 30, rewindAfterPause: 2, defaultSpeed: 1, volume: 1, autoUpdate: true };
let lib = { version: 1, books: [], settings: { ...DEFAULT_SETTINGS }, currentId: null };
let book = null;          // current book object (reference into lib.books)
let offsets = [0];        // cumulative start time of each track
let chapters = [];        // [{title, start, end}] in book time
let filter = 'all';
let pausedAt = 0;
let seeking = false;
let sleep = null;         // {until:number} | {chapter:true, end:number}
let pendingSeek = null;

/* ================= utils ================= */

function fmt(sec, forceHours = false) {
  sec = Math.max(0, Math.floor(sec || 0));
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  const ss = String(s).padStart(2, '0');
  return h || forceHours ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}
function fmtLong(sec) {
  sec = Math.max(0, Math.round(sec || 0));
  const h = Math.floor(sec / 3600), m = Math.round((sec % 3600) / 60);
  if (h && m) return `${h} ч ${m} мин`;
  if (h) return `${h} ч`;
  return `${Math.max(m, sec > 0 ? 1 : 0)} мин`;
}
const fmtSpeed = (r) => (Number.isInteger(r * 10) ? r.toFixed(1) : String(+r.toFixed(2))).replace('.', ',') + '×';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

function hue(str) {
  let h = 0;
  for (const c of String(str)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h % 360;
}
function paintCover(el, b) {
  if (b.cover) {
    el.style.backgroundImage = `url("${b.cover.replace(/"/g, '%22')}")`;
    el.classList.remove('gen');
    el.textContent = '';
  } else {
    const h = hue(b.title);
    el.style.backgroundImage = `linear-gradient(140deg, hsl(${h} 45% 34%), hsl(${(h + 50) % 360} 50% 18%))`;
    el.classList.add('gen');
    el.textContent = b.title.split(/\s+/).filter((w) => /^[\p{L}\p{N}]/u.test(w)).slice(0, 2).map((w) => w[0].toUpperCase()).join('');
  }
}

let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.hidden = true), 2600);
}

function setRangeFill(r) {
  const p = ((r.value - r.min) / (r.max - r.min)) * 100;
  r.style.setProperty('--p', p + '%');
}

/* ================= persistence ================= */

function persist(sync = false) {
  if (sync) api.saveLibrarySync(lib); else api.saveLibrary(lib);
}

function computeOffsets(b) {
  const o = [0];
  for (let i = 0; i < b.tracks.length; i++) o.push(o[i] + (b.tracks[i].duration || 0));
  return o;
}
function bookPos(b) {
  const o = computeOffsets(b);
  return (o[b.position.track] || 0) + (b.position.time || 0);
}
function bookProgress(b) {
  if (b.finished) return 1;
  return b.duration ? clamp(bookPos(b) / b.duration, 0, 1) : 0;
}
function buildChapters(b) {
  const o = computeOffsets(b);
  if (b.tracks.length === 1 && b.tracks[0].chapters?.length) {
    const ch = b.tracks[0].chapters;
    return ch.map((c, i) => ({ title: c.title, start: c.start, end: i + 1 < ch.length ? ch[i + 1].start : o[1] }));
  }
  return b.tracks.map((t, i) => ({ title: t.title, start: o[i], end: o[i + 1] }));
}

/* ================= library rendering ================= */

function sortedBooks() {
  const q = $('#search').value.trim().toLowerCase();
  let list = lib.books.filter((b) => !q || b.title.toLowerCase().includes(q) || (b.author || '').toLowerCase().includes(q));
  if (filter === 'progress') list = list.filter((b) => !b.finished && b.lastPlayed);
  if (filter === 'new') list = list.filter((b) => !b.finished && !b.lastPlayed);
  if (filter === 'done') list = list.filter((b) => b.finished);
  const coll = new Intl.Collator('ru', { numeric: true });
  const by = $('#sort').value;
  list.sort((a, b) => {
    if (by === 'title') return coll.compare(a.title, b.title);
    if (by === 'author') return coll.compare(a.author || '￿', b.author || '￿') || coll.compare(a.title, b.title);
    if (by === 'added') return b.addedAt - a.addedAt;
    return (b.lastPlayed || 0) - (a.lastPlayed || 0) || b.addedAt - a.addedAt;
  });
  return list;
}

function renderLibrary() {
  const grid = $('#grid');
  grid.innerHTML = '';
  const list = sortedBooks();
  $('#empty').hidden = lib.books.length > 0;

  // "Continue listening" hero
  const cont = $('#continue');
  const last = lib.books.filter((b) => b.lastPlayed && !b.finished).sort((a, b) => b.lastPlayed - a.lastPlayed)[0];
  const showHero = last && filter === 'all' && !$('#search').value;
  cont.hidden = !showHero;
  if (showHero) {
    const p = bookProgress(last);
    cont.innerHTML = `<h3 class="section-title">Продолжить</h3>
      <button class="cont-card" data-id="${last.id}">
        <div class="cover"></div>
        <div class="cont-info">
          <div class="t">${esc(last.title)}</div>
          <div class="a">${esc(last.author || 'Автор неизвестен')}</div>
          <div class="card"><div class="mini"><div style="width:${p * 100}%"></div></div></div>
          <div class="meta">${Math.round(p * 100)}% · осталось ${fmtLong(last.duration - bookPos(last))}</div>
        </div>
        <span class="play-btn">${book === last && !audio.paused ? ICON_PAUSE : ICON_PLAY}</span>
      </button>`;
    paintCover(cont.querySelector('.cover'), last);
    const card = cont.querySelector('.cont-card');
    card.onclick = (e) => {
      if (e.target.closest('.play-btn')) { if (book === last) toggle(); else openBook(last, true); return; }
      openBook(last, false);
      showPlayer();
    };
    card.oncontextmenu = (e) => showCtx(e, last);
  }

  if (!list.length && lib.books.length) {
    grid.innerHTML = '<div class="list-empty" style="grid-column:1/-1">Ничего не найдено</div>';
    return;
  }
  const frag = document.createDocumentFragment();
  for (const b of list) {
    const p = bookProgress(b);
    const el = document.createElement('button');
    el.className = 'card' + (book === b ? ' playing' : '') + (b.missing ? ' missing' : '');
    el.dataset.id = b.id;
    el.innerHTML = `<div class="cover"></div>
      ${b.finished ? '<span class="badge done">✓ Прослушана</span>' : p > 0 ? `<span class="badge">${Math.round(p * 100)}%</span>` : `<span class="badge">${fmtLong(b.duration)}</span>`}
      <div class="t">${esc(b.title)}</div>
      <div class="a">${esc(b.author || 'Автор неизвестен')}</div>
      ${p > 0 && !b.finished ? `<div class="mini"><div style="width:${p * 100}%"></div></div>` : ''}`;
    paintCover(el.querySelector('.cover'), b);
    el.onclick = () => {
      if (book !== b) openBook(b, true);
      showPlayer();
    };
    el.oncontextmenu = (e) => showCtx(e, b);
    frag.appendChild(el);
  }
  grid.appendChild(frag);
}

/* ================= context menu ================= */

function showCtx(e, b) {
  e.preventDefault();
  const ctx = $('#ctx');
  ctx.innerHTML = `
    <button data-a="play">${book === b && !audio.paused ? 'Пауза' : 'Слушать'}</button>
    <button data-a="finish">${b.finished ? 'Отметить непрослушанной' : 'Отметить прослушанной'}</button>
    <button data-a="restart">Начать сначала</button>
    <button data-a="rescan">Обновить из файлов</button>
    <button data-a="reveal">Показать в проводнике</button>
    <hr><button data-a="remove" class="danger">Удалить из библиотеки</button>`;
  ctx.hidden = false;
  const r = ctx.getBoundingClientRect();
  ctx.style.left = Math.min(e.clientX, innerWidth - r.width - 8) + 'px';
  ctx.style.top = Math.min(e.clientY, innerHeight - r.height - 8) + 'px';
  ctx.onclick = async (ev) => {
    const a = ev.target.dataset.a;
    if (!a) return;
    ctx.hidden = true;
    if (a === 'play') { if (book === b) toggle(); else openBook(b, true); }
    if (a === 'finish') setFinished(b, !b.finished);
    if (a === 'restart') {
      b.position = { track: 0, time: 0 };
      b.finished = false;
      if (book === b) seekBook(0);
      persist(); renderLibrary();
    }
    if (a === 'rescan') rescan(b);
    if (a === 'reveal') api.reveal(b.tracks[0]?.path || b.path);
    if (a === 'remove') {
      if (!(await api.confirm(`Удалить «${b.title}» из библиотеки?`, 'Файлы на диске останутся на месте, будут удалены только прогресс и закладки.'))) return;
      if (book === b) closeBook();
      lib.books = lib.books.filter((x) => x !== b);
      persist(); renderLibrary();
    }
  };
}
document.addEventListener('mousedown', (e) => {
  if (!e.target.closest('#ctx')) $('#ctx').hidden = true;
  if (!e.target.closest('#addMenu') && !e.target.closest('#addBtn')) $('#addMenu').hidden = true;
  if (!e.target.closest('.popover') && !e.target.closest('[data-act="speed"]') && !e.target.closest('#sleepBtn')) closePops();
});

function setFinished(b, v) {
  b.finished = v;
  if (v) {
    b.position = { track: Math.max(0, b.tracks.length - 1), time: 0 };
    if (book === b) { audio.pause(); }
  } else if (bookProgress(b) >= 0.999) {
    b.position = { track: 0, time: 0 };
  }
  if (book === b) { updateFinishBtn(); if (!v) seekBook(bookPos(b)); }
  persist(); renderLibrary();
  toast(v ? 'Отмечено как прослушанная' : 'Отметка снята');
}

/* ================= adding books ================= */

let scanning = false;
async function addPaths(paths) {
  if (!paths.length || scanning) return;
  scanning = true;
  $('#scan').hidden = false;
  $('#scanText').textContent = 'Сканирование…';
  try {
    const found = await api.scan(paths);
    let added = 0, updated = 0;
    for (const nb of found) {
      const old = lib.books.find((b) => b.id === nb.id);
      if (old) { mergeBook(old, nb); updated++; } else { lib.books.push(nb); added++; }
    }
    persist(); renderLibrary();
    if (!found.length) toast('Аудиофайлы не найдены');
    else toast(`Добавлено книг: ${added}` + (updated ? `, обновлено: ${updated}` : ''));
  } catch (e) {
    toast('Ошибка сканирования: ' + e.message);
  } finally {
    scanning = false;
    $('#scan').hidden = true;
  }
}
function mergeBook(old, nb) {
  const curPath = old.tracks[old.position.track]?.path;
  const keep = { position: old.position, bookmarks: old.bookmarks, speed: old.speed, addedAt: old.addedAt, lastPlayed: old.lastPlayed, finished: old.finished };
  Object.assign(old, nb, keep);
  const idx = old.tracks.findIndex((t) => t.path === curPath);
  if (idx >= 0) old.position.track = idx;
  else old.position = { track: 0, time: 0 };
  delete old.missing;
  if (book === old) { offsets = computeOffsets(old); chapters = buildChapters(old); renderChapters(); }
}
async function rescan(b) {
  const found = await api.scan([b.path]);
  const nb = found.find((x) => x.id === b.id);
  if (!nb) { toast('Файлы книги не найдены'); return; }
  mergeBook(b, nb);
  persist(); renderLibrary();
  toast('Книга обновлена');
}
api.onScanProgress(({ done, total, name }) => {
  $('#scanText').textContent = done < total ? `Сканирование ${done + 1} из ${total}: ${name}` : 'Готово';
});

$('#addBtn').onclick = () => ($('#addMenu').hidden = !$('#addMenu').hidden);
$('#addFolder').onclick = async () => { $('#addMenu').hidden = true; addPaths(await api.pickFolders()); };
$('#addFiles').onclick = async () => { $('#addMenu').hidden = true; addPaths(await api.pickFiles()); };
$('#emptyAdd').onclick = async () => addPaths(await api.pickFolders());

// drag & drop
let dragDepth = 0;
window.addEventListener('dragenter', (e) => { e.preventDefault(); dragDepth++; $('#drop').hidden = false; });
window.addEventListener('dragleave', () => { if (--dragDepth <= 0) { dragDepth = 0; $('#drop').hidden = true; } });
window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', (e) => {
  e.preventDefault();
  dragDepth = 0;
  $('#drop').hidden = true;
  const paths = [...e.dataTransfer.files].map((f) => api.pathForFile(f)).filter(Boolean);
  addPaths(paths);
});

/* ================= playback ================= */

function curTime() {
  return book ? (offsets[book.position.track] || 0) + (audio.currentTime || 0) : 0;
}
function chapterIndexAt(t) {
  let i = 0;
  for (let k = 0; k < chapters.length; k++) if (t + 0.25 >= chapters[k].start) i = k;
  return i;
}

async function openBook(b, autoplay) {
  if (book && book !== b) savePosition();
  book = b;
  lib.currentId = b.id;
  offsets = computeOffsets(b);
  chapters = buildChapters(b);
  const rate = b.speed || lib.settings.defaultSpeed;
  applySpeed(rate, false);
  if (b.finished && autoplay) { b.finished = false; b.position = { track: 0, time: 0 }; }
  loadTrack(b.position.track, b.position.time, autoplay);
  $('#bar').hidden = false;
  paintCover($('#barCover'), b);
  paintCover($('#pCover'), b);
  $('#playerBg').style.backgroundImage = b.cover ? `url("${b.cover}")` : '';
  $('#pTitle').textContent = b.title;
  $('#pAuthor').textContent = [b.author, b.narrator && `читает ${b.narrator}`].filter(Boolean).join(' · ');
  $('#barTitle').textContent = b.title;
  renderChapters();
  renderBookmarks();
  updateFinishBtn();
  updateMediaSession();
  renderLibrary();
  updateUI();
  persist();

  const ok = await api.exists(b.tracks[b.position.track]?.path || b.path);
  if (!ok) { b.missing = true; toast('Файлы книги не найдены. Возможно, папка перемещена.'); renderLibrary(); }
}

function closeBook() {
  audio.pause();
  audio.removeAttribute('src');
  audio.load();
  book = null;
  lib.currentId = null;
  $('#bar').hidden = true;
  hidePlayer();
}

function loadTrack(i, time, play) {
  i = clamp(i, 0, book.tracks.length - 1);
  book.position = { track: i, time: time || 0 };
  const t = book.tracks[i];
  pendingSeek = { time: time || 0, play };
  if (audio.src !== t.url) {
    audio.src = t.url;
    audio.load();
  } else {
    applyPendingSeek();
  }
}
function applyPendingSeek() {
  if (!pendingSeek) return;
  const { time, play } = pendingSeek;
  pendingSeek = null;
  try { audio.currentTime = time; } catch { /* ignore */ }
  audio.playbackRate = audio.defaultPlaybackRate;
  if (play) audio.play().catch((e) => toast('Не удаётся воспроизвести файл: ' + e.message));
}

audio.addEventListener('loadedmetadata', () => {
  if (!book) return;
  const t = book.tracks[book.position.track];
  if (isFinite(audio.duration) && Math.abs((t.duration || 0) - audio.duration) > 1) {
    t.duration = audio.duration;
    book.duration = book.tracks.reduce((s, x) => s + (x.duration || 0), 0);
    offsets = computeOffsets(book);
    chapters = buildChapters(book);
    renderChapters();
  }
  applyPendingSeek();
});
audio.addEventListener('error', () => {
  if (!book || !audio.getAttribute('src')) return;
  toast('Ошибка воспроизведения: файл не найден или формат не поддерживается');
});

function play() {
  if (!book) return;
  if (bookProgress(book) >= 0.999 && audio.ended) seekBook(0);
  if (pausedAt && lib.settings.rewindAfterPause && Date.now() - pausedAt > 3000) {
    seekBook(Math.max(0, curTime() - lib.settings.rewindAfterPause), true);
  }
  audio.play().catch((e) => toast('Не удаётся воспроизвести: ' + e.message));
}
function pause() { audio.pause(); }
function toggle() { if (!book) return; audio.paused ? play() : pause(); }

function seekBook(t, keepState = true) {
  if (!book) return;
  t = clamp(t, 0, Math.max(0, book.duration - 0.5));
  let i = 0;
  while (i < book.tracks.length - 1 && t >= offsets[i + 1]) i++;
  const local = t - offsets[i];
  const wasPlaying = !audio.paused;
  if (i !== book.position.track) loadTrack(i, local, keepState && wasPlaying);
  else { audio.currentTime = local; book.position.time = local; }
  updateUI();
}
const skip = (d) => seekBook(curTime() + d);

function gotoChapter(i, autoplay = null) {
  if (!book) return;
  i = clamp(i, 0, chapters.length - 1);
  const wasPlaying = !audio.paused;
  seekBook(chapters[i].start + 0.01);
  if (autoplay ?? wasPlaying) play();
}
function prevChapter() {
  const t = curTime();
  const i = chapterIndexAt(t);
  gotoChapter(t - chapters[i].start > 3 ? i : i - 1);
}
const nextChapter = () => { if (chapterIndexAt(curTime()) < chapters.length - 1) gotoChapter(chapterIndexAt(curTime()) + 1); };

audio.addEventListener('ended', () => {
  if (!book) return;
  if (book.position.track < book.tracks.length - 1) {
    loadTrack(book.position.track + 1, 0, true);
  } else {
    book.finished = true;
    persist(); renderLibrary(); updateFinishBtn();
    toast('Книга прослушана 🎉');
    if (sleep) setSleep(0);
  }
});

audio.addEventListener('play', () => { pausedAt = 0; book && (book.lastPlayed = Date.now()); updateUI(); updateMediaSession(); renderPlayState(); });
audio.addEventListener('pause', () => { pausedAt = Date.now(); savePosition(); renderPlayState(); });

let lastSave = 0;
audio.addEventListener('timeupdate', () => {
  if (!book || pendingSeek) return;
  book.position.time = audio.currentTime;
  if (Date.now() - lastSave > 5000) { lastSave = Date.now(); book.lastPlayed = Date.now(); persist(); }
  checkSleep();
  updateUI();
});

function savePosition() {
  if (!book) return;
  if (!pendingSeek && audio.getAttribute('src')) book.position.time = audio.currentTime || book.position.time;
  persist();
}
window.addEventListener('beforeunload', () => { savePosition(); persist(true); });

/* ================= speed ================= */

function applySpeed(r, save = true) {
  r = Math.round(clamp(r, 0.5, 3.5) * 100) / 100;
  audio.defaultPlaybackRate = r;
  audio.playbackRate = r;
  if (book && save) { book.speed = r; persist(); }
  const s = fmtSpeed(r);
  $('#speedV').textContent = s;
  $('#barSpeed').textContent = s;
  $('#speedBig').textContent = s;
  $('#speedRange').value = Math.round(r * 100);
  setRangeFill($('#speedRange'));
  $$('#speedPresets button').forEach((b) => b.classList.toggle('active', +b.dataset.v === r));
  updateUI();
}
$('#speedPresets').innerHTML = SPEEDS.map((v) => `<button data-v="${v}">${fmtSpeed(v)}</button>`).join('');
$('#speedPresets').onclick = (e) => { if (e.target.dataset.v) applySpeed(+e.target.dataset.v); };
$('#speedRange').oninput = (e) => applySpeed(e.target.value / 100);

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

/* ================= sleep timer ================= */

let fadeTimer = null;
function setSleep(v) {
  clearInterval(fadeTimer);
  audio.volume = lib.settings.volume;
  if (!v) sleep = null;
  else if (v === 'chapter') sleep = { chapter: true, end: chapters[chapterIndexAt(curTime())]?.end ?? book.duration };
  else sleep = { until: Date.now() + v * 60000 };
  $$('#sleepOpts button').forEach((b) => b.classList.toggle('active', String(b.dataset.v) === String(v || 0)));
  renderSleep();
  if (v) toast(v === 'chapter' ? 'Остановлю в конце главы' : `Таймер сна: ${v} мин`);
}
function renderSleep() {
  const el = $('#sleepV');
  $('#sleepBtn').classList.toggle('on', !!sleep);
  if (!sleep) { el.textContent = 'Выкл'; return; }
  if (sleep.chapter) { el.textContent = 'Глава'; return; }
  el.textContent = fmt((sleep.until - Date.now()) / 1000);
}
function checkSleep() {
  if (!sleep || fadeTimer) return;
  const left = sleep.chapter ? (sleep.end - curTime()) / audio.playbackRate : (sleep.until - Date.now()) / 1000;
  if (left <= 0.3) {
    // fade out over 4 seconds, then pause
    const v0 = audio.volume;
    let n = 0;
    fadeTimer = setInterval(() => {
      n++;
      audio.volume = Math.max(0, v0 * (1 - n / 20));
      if (n >= 20) {
        clearInterval(fadeTimer); fadeTimer = null;
        pause();
        sleep = null;
        audio.volume = lib.settings.volume;
        renderSleep();
        $$('#sleepOpts button').forEach((b) => b.classList.toggle('active', b.dataset.v === '0'));
      }
    }, 200);
  }
}
setInterval(() => { if (sleep && !sleep.chapter) { renderSleep(); if (!audio.paused) checkSleep(); } }, 1000);
$('#sleepOpts').innerHTML = SLEEP.map(([v, l]) => `<button data-v="${v}">${l}</button>`).join('');
$('#sleepOpts').onclick = (e) => {
  const v = e.target.dataset.v;
  if (v === undefined) return;
  setSleep(v === 'chapter' ? 'chapter' : +v);
  closePops();
};
$('#sleepBtn').onclick = (e) => openPop($('#sleepPop'), e.currentTarget);

/* ================= bookmarks ================= */

function addBookmarkDialog() {
  if (!book) return;
  const t = curTime();
  $('#bmDialog').hidden = false;
  $('#bmDialog').dataset.t = t;
  $('#bmWhere').textContent = `${chapters[chapterIndexAt(t)]?.title || ''} · ${fmt(t, book.duration >= 3600)}`;
  $('#bmNote').value = '';
  setTimeout(() => $('#bmNote').focus(), 30);
}
function saveBookmark() {
  const t = +$('#bmDialog').dataset.t;
  book.bookmarks.push({ t, note: $('#bmNote').value.trim(), created: Date.now() });
  book.bookmarks.sort((a, b) => a.t - b.t);
  $('#bmDialog').hidden = true;
  persist(); renderBookmarks();
  toast('Закладка добавлена');
}
$('#bookmarkBtn').onclick = addBookmarkDialog;
$('#bmSave').onclick = saveBookmark;
$('#bmCancel').onclick = () => ($('#bmDialog').hidden = true);
$('#bmNote').onkeydown = (e) => { if (e.key === 'Enter') saveBookmark(); if (e.key === 'Escape') $('#bmDialog').hidden = true; };

function renderBookmarks() {
  const ul = $('#bookmarkList');
  if (!book) return;
  $('#bmCount').textContent = book.bookmarks.length ? `(${book.bookmarks.length})` : '';
  if (!book.bookmarks.length) {
    ul.innerHTML = '<div class="list-empty">Закладок пока нет.<br>Нажмите «Закладка» или клавишу B, чтобы отметить важное место.</div>';
    return;
  }
  const long = book.duration >= 3600;
  ul.innerHTML = book.bookmarks.map((b, i) => `<li data-i="${i}">
      <div class="bm"><div class="bmt">${fmt(b.t, long)} · ${esc(chapters[chapterIndexAt(b.t)]?.title || '')}</div>${b.note ? `<div class="bmn">${esc(b.note)}</div>` : ''}</div>
      <button class="del" data-del="${i}" title="Удалить">${ICON_X}</button></li>`).join('');
}
$('#bookmarkList').onclick = (e) => {
  const del = e.target.closest('[data-del]');
  if (del) { book.bookmarks.splice(+del.dataset.del, 1); persist(); renderBookmarks(); return; }
  const li = e.target.closest('li');
  if (li) { seekBook(book.bookmarks[+li.dataset.i].t); play(); }
};

/* ================= chapters list ================= */

function renderChapters() {
  if (!book) return;
  const ul = $('#chapterList');
  ul.innerHTML = chapters.map((c, i) => `<li data-i="${i}"><span class="ln">${i + 1}</span><span class="lt">${esc(c.title)}</span><span class="ld">${fmt(c.end - c.start)}</span></li>`).join('');
  lastChapterIdx = -1;
}
$('#chapterList').onclick = (e) => {
  const li = e.target.closest('li');
  if (li) gotoChapter(+li.dataset.i, true);
};

$$('.side-tabs button').forEach((b) => (b.onclick = () => {
  $$('.side-tabs button').forEach((x) => x.classList.toggle('active', x === b));
  $('#chapterList').hidden = b.dataset.side !== 'chapters';
  $('#bookmarkList').hidden = b.dataset.side !== 'bookmarks';
}));

/* ================= UI update ================= */

let lastChapterIdx = -1;
function updateUI() {
  if (!book) return;
  const t = curTime();
  const ci = chapterIndexAt(t);
  const ch = chapters[ci] || { start: 0, end: book.duration, title: '' };
  const rate = audio.playbackRate || 1;
  const chLen = Math.max(0.001, ch.end - ch.start);
  const inCh = clamp(t - ch.start, 0, chLen);

  if (!seeking) {
    const seek = $('#seek');
    seek.value = Math.round((inCh / chLen) * 1000);
    setRangeFill(seek);
    $('#tCur').textContent = fmt(inCh, chLen >= 3600);
    $('#tLeft').textContent = '-' + fmt((chLen - inCh) / rate, chLen >= 3600);
  }
  const p = book.duration ? t / book.duration : 0;
  $('#barFill').style.width = p * 100 + '%';
  const leftBook = (book.duration - t) / rate;
  $('#bookProgress').textContent = `Прослушано ${Math.round(p * 100)}% · осталось ${fmtLong(leftBook)}${rate !== 1 ? ` (при ${fmtSpeed(rate)})` : ''}`;
  $('#barTime').textContent = `${fmt(t, true)} / ${fmt(book.duration, true)}`;
  $('#barSub').textContent = chapters.length > 1 ? `${ci + 1}/${chapters.length} · ${ch.title}` : (book.author || '');
  $('#pChapter').textContent = chapters.length > 1 ? `Глава ${ci + 1} из ${chapters.length} · ${ch.title}` : '';

  if (ci !== lastChapterIdx) {
    lastChapterIdx = ci;
    $$('#chapterList li').forEach((li, i) => { li.classList.toggle('active', i === ci); li.classList.toggle('past', i < ci); });
    const active = $('#chapterList li.active');
    if (active && !$('#player').hidden) active.scrollIntoView({ block: 'nearest' });
    if (sleep?.chapter === false) renderSleep();
    updateMediaSession();
  }
}

function renderPlayState() {
  const playing = !audio.paused;
  $$('.play-btn[data-act="toggle"]').forEach((b) => (b.innerHTML = playing ? ICON_PAUSE : ICON_PLAY));
  const hero = $('.cont-card .play-btn');
  if (hero) hero.innerHTML = book && $('.cont-card').dataset.id === book.id && playing ? ICON_PAUSE : ICON_PLAY;
  if ('mediaSession' in navigator) navigator.mediaSession.playbackState = playing ? 'playing' : 'paused';
}

function updateFinishBtn() {
  if (book) $('#finishBtn').textContent = book.finished ? 'Снять отметку «прослушана»' : 'Отметить прослушанной';
}

function renderSkipLabels() {
  $$('[data-skip="back"]').forEach((s) => (s.textContent = lib.settings.back));
  $$('[data-skip="fwd"]').forEach((s) => (s.textContent = lib.settings.fwd));
}

/* seek bar */
const seekEl = $('#seek');
seekEl.addEventListener('input', () => {
  seeking = true;
  setRangeFill(seekEl);
  const ch = chapters[chapterIndexAt(curTime())];
  const len = ch.end - ch.start;
  const v = (seekEl.value / 1000) * len;
  $('#tCur').textContent = fmt(v, len >= 3600);
  $('#tLeft').textContent = '-' + fmt((len - v) / audio.playbackRate, len >= 3600);
});
seekEl.addEventListener('change', () => {
  const ch = chapters[chapterIndexAt(curTime())];
  seeking = false;
  seekBook(ch.start + (seekEl.value / 1000) * (ch.end - ch.start));
});

/* volume */
const volEl = $('#volume');
volEl.oninput = () => {
  lib.settings.volume = volEl.value / 100;
  audio.volume = lib.settings.volume;
  setRangeFill(volEl);
  persist();
};

/* action buttons */
document.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-act]');
  if (!btn) return;
  const a = btn.dataset.act;
  if (a === 'toggle') toggle();
  if (a === 'back') skip(-lib.settings.back);
  if (a === 'fwd') skip(lib.settings.fwd);
  if (a === 'prev') prevChapter();
  if (a === 'next') nextChapter();
  if (a === 'speed') openPop($('#speedPop'), btn);
});

/* player view */
function showPlayer() {
  if (!book) return;
  $('#player').hidden = false;
  lastChapterIdx = -1;
  updateUI();
}
function hidePlayer() { $('#player').hidden = true; closePops(); }
$('#barOpen').onclick = showPlayer;
$('#playerClose').onclick = hidePlayer;
$('#revealBtn').onclick = () => book && api.reveal(book.tracks[book.position.track]?.path || book.path);
$('#finishBtn').onclick = () => book && setFinished(book, !book.finished);

/* keyboard */
document.addEventListener('keydown', (e) => {
  if (e.target.matches('input[type=text], input[type=search], select')) {
    if (e.key === 'Escape') e.target.blur();
    return;
  }
  if (!$('#bmDialog').hidden || !$('#settings').hidden) {
    if (e.key === 'Escape') { $('#bmDialog').hidden = true; $('#settings').hidden = true; }
    return;
  }
  const k = e.key;
  if (k === ' ' || k === 'MediaPlayPause') { e.preventDefault(); toggle(); }
  else if (k === 'ArrowLeft' && e.ctrlKey) prevChapter();
  else if (k === 'ArrowRight' && e.ctrlKey) nextChapter();
  else if (k === 'ArrowLeft') skip(-lib.settings.back);
  else if (k === 'ArrowRight') skip(lib.settings.fwd);
  else if (k === '[' || k === 'х' || k === 'Х') applySpeed(audio.playbackRate - 0.05);
  else if (k === ']' || k === 'ъ' || k === 'Ъ') applySpeed(audio.playbackRate + 0.05);
  else if (k === 'b' || k === 'B' || k === 'и' || k === 'И') addBookmarkDialog();
  else if (k === 'Escape') { if (!$$('.popover').every((p) => p.hidden)) closePops(); else hidePlayer(); }
  else if ((k === 'f' || k === 'F' || k === 'а' || k === 'А') && e.ctrlKey) { e.preventDefault(); hidePlayer(); $('#search').focus(); }
});

/* media session (Windows media overlay / keyboard media keys) */
const artCache = new Map();
async function updateMediaSession() {
  if (!('mediaSession' in navigator) || !book) return;
  const b = book;
  if (b.cover && !artCache.has(b.cover)) artCache.set(b.cover, await api.coverData(b.cover));
  if (book !== b) return;
  const art = b.cover && artCache.get(b.cover);
  const ci = chapterIndexAt(curTime());
  navigator.mediaSession.metadata = new MediaMetadata({
    title: chapters.length > 1 ? chapters[ci]?.title || book.title : book.title,
    artist: book.author || '',
    album: book.title,
    artwork: art ? [{ src: art, sizes: '512x512' }] : [],
  });
}
if ('mediaSession' in navigator) {
  const ms = navigator.mediaSession;
  ms.setActionHandler('play', play);
  ms.setActionHandler('pause', pause);
  ms.setActionHandler('seekbackward', () => skip(-lib.settings.back));
  ms.setActionHandler('seekforward', () => skip(lib.settings.fwd));
  ms.setActionHandler('previoustrack', prevChapter);
  ms.setActionHandler('nexttrack', nextChapter);
}

/* ================= settings & updates ================= */

function openSettings() {
  const s = lib.settings;
  $('#setBack').value = String(s.back);
  $('#setFwd').value = String(s.fwd);
  $('#setRewind').value = String(s.rewindAfterPause);
  $('#setSpeed').innerHTML = SPEEDS.map((v) => `<option value="${v}">${fmtSpeed(v)}</option>`).join('');
  $('#setSpeed').value = String(s.defaultSpeed);
  $('#setAutoUpdate').checked = s.autoUpdate;
  $('#settings').hidden = false;
}
$('#settingsBtn').onclick = openSettings;
$('#settingsClose').onclick = () => ($('#settings').hidden = true);
$('#settings').onclick = (e) => { if (e.target.id === 'settings') $('#settings').hidden = true; };
$('#setBack').onchange = (e) => { lib.settings.back = +e.target.value; renderSkipLabels(); persist(); };
$('#setFwd').onchange = (e) => { lib.settings.fwd = +e.target.value; renderSkipLabels(); persist(); };
$('#setRewind').onchange = (e) => { lib.settings.rewindAfterPause = +e.target.value; persist(); };
$('#setSpeed').onchange = (e) => { lib.settings.defaultSpeed = +e.target.value; persist(); };
$('#setAutoUpdate').onchange = (e) => { lib.settings.autoUpdate = e.target.checked; persist(); };
$('#checkUpdate').onclick = () => api.update.check();

function renderUpdate(s) {
  const text = {
    idle: '—',
    dev: 'Обновления недоступны в режиме разработки',
    checking: 'Проверка обновлений…',
    latest: 'Установлена последняя версия',
    downloading: `Загрузка версии ${s.version || ''}… ${s.percent || 0}%`,
    ready: `Версия ${s.version} готова к установке`,
    error: 'Не удалось проверить обновления',
  }[s.status] || '—';
  $('#updateText').textContent = text;
  $('#updateText').title = s.message || '';
  const banner = $('#updateBanner');
  if (s.status === 'ready') {
    banner.hidden = false;
    banner.innerHTML = `<span>Доступна новая версия <b>${esc(s.version)}</b>. Она установится при закрытии программы.</span><button class="btn primary" id="installNow">Перезапустить сейчас</button>`;
    $('#installNow').onclick = () => { savePosition(); persist(true); api.update.install(); };
  } else banner.hidden = true;
}
api.update.onState(renderUpdate);

/* ================= tabs / search / sort ================= */

$('#tabs').onclick = (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  filter = b.dataset.filter;
  $$('#tabs button').forEach((x) => x.classList.toggle('active', x === b));
  renderLibrary();
};
$('#search').oninput = renderLibrary;
$('#sort').onchange = () => { lib.settings.sort = $('#sort').value; persist(); renderLibrary(); };

/* ================= init ================= */

(async function init() {
  const data = await api.loadLibrary();
  if (data && Array.isArray(data.books)) {
    lib = data;
    lib.settings = { ...DEFAULT_SETTINGS, ...(data.settings || {}) };
  }
  if (lib.settings.sort) $('#sort').value = lib.settings.sort;
  audio.volume = lib.settings.volume;
  volEl.value = Math.round(lib.settings.volume * 100);
  setRangeFill(volEl);
  renderSkipLabels();
  renderPlayState();
  applySpeed(lib.settings.defaultSpeed, false);
  $('#appVersion').textContent = 'версия ' + (await api.version());
  renderUpdate(await api.update.state());

  const autoCheck = () => { if (lib.settings.autoUpdate) api.update.check(); };
  setTimeout(autoCheck, 5000);
  setInterval(autoCheck, 4 * 60 * 60 * 1000);

  const cur = lib.books.find((b) => b.id === lib.currentId);
  if (cur) openBook(cur, false);
  else renderLibrary();
})();
