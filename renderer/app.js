'use strict';
/* Core: library state, persistence, library view, player core. Loaded after util/i18n/settings-schema/engine. */

let lib = { version: 2, books: [], settings: {}, currentId: null, queue: [], wishlist: [], stats: null, achievements: {} };
let book = null;          // current book (reference into lib.books)
let offsets = [0];        // cumulative start time of each track
let chapters = [];        // [{title, start, end}] in book time
let view = 'library';
let filter = 'all';
let shelfFilter = null;   // {type: 'tag'|'series', name}
let pausedAt = 0;
let seeking = false;
let volume = 1;
let muted = false;

const S = (k) => (lib.settings[k] !== undefined ? lib.settings[k] : DEFAULTS[k]);
function setS(k, v, { silent } = {}) {
  lib.settings[k] = v;
  persist();
  if (!silent) onSettingChanged(k, v);
}

/* ================= persistence ================= */

function persist(sync = false) {
  if (sync) api.saveLibrarySync(lib); else api.saveLibrary(lib);
}
const persistSoon = debounce(() => persist(), 1500);

/* ================= book model helpers ================= */

function computeOffsets(b) {
  const o = [0];
  for (let i = 0; i < b.tracks.length; i++) o.push(o[i] + (b.tracks[i].duration || 0));
  return o;
}
function bookPos(b) {
  if (b === book) return curTime();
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
    return ch.map((c, i) => ({ title: chapterTitle(c.title, i), start: c.start, end: i + 1 < ch.length ? ch[i + 1].start : o[1] }));
  }
  return b.tracks.map((tr, i) => ({ title: chapterTitle(tr.title, i), start: o[i], end: o[i + 1] }));
}
const chapterTitle = (title, i) => (!title || /^\d+$/.test(title) ? t('Глава {n}', { n: title || i + 1 }) : title);
const kindIcon = (b) => (b.kind === 'podcast' ? ICON.podcast : b.kind === 'yt' ? ICON.yt : b.kind === 'text' ? ICON.text : '');

/* ================= library rendering ================= */

function libraryBooks() {
  const q = $('#search').value.trim().toLowerCase();
  let list = lib.books.filter((b) => !q || b.title.toLowerCase().includes(q) || (b.author || '').toLowerCase().includes(q)
    || (b.narrator || '').toLowerCase().includes(q) || (b.series || '').toLowerCase().includes(q) || (b.tags || []).some((x) => x.toLowerCase().includes(q)));
  if (filter === 'progress') list = list.filter((b) => !b.finished && b.lastPlayed);
  if (filter === 'new') list = list.filter((b) => !b.finished && !b.lastPlayed);
  if (filter === 'done') list = list.filter((b) => b.finished);
  if (S('hideFinished') && filter !== 'done') list = list.filter((b) => !b.finished);
  const len = $('#lenFilter').value;
  if (len === 'short') list = list.filter((b) => b.duration < 3 * 3600);
  if (len === 'mid') list = list.filter((b) => b.duration >= 3 * 3600 && b.duration <= 10 * 3600);
  if (len === 'long') list = list.filter((b) => b.duration > 10 * 3600);
  const kind = $('#kindFilter').value;
  if (kind) list = list.filter((b) => (b.kind || 'audio') === kind);
  if (shelfFilter?.type === 'tag') list = list.filter((b) => (b.tags || []).includes(shelfFilter.name));
  if (shelfFilter?.type === 'series') list = list.filter((b) => b.series === shelfFilter.name);
  if (shelfFilter?.type === 'mood') { const ids = new Set(moodBooks(shelfFilter.name).map((b) => b.id)); list = list.filter((b) => ids.has(b.id)); }
  if (shelfFilter?.type === 'author') list = list.filter((b) => (b.author || '') === shelfFilter.name);
  const coll = new Intl.Collator(LOCALE, { numeric: true });
  const by = S('sort');
  list.sort((a, b) => {
    if (shelfFilter?.type === 'series') return (a.seriesIndex || 999) - (b.seriesIndex || 999) || coll.compare(a.title, b.title);
    if (by === 'title') return coll.compare(a.title, b.title);
    if (by === 'author') return coll.compare(a.author || '￿', b.author || '￿') || (a.series === b.series ? (a.seriesIndex || 0) - (b.seriesIndex || 0) : 0) || coll.compare(a.title, b.title);
    if (by === 'added') return b.addedAt - a.addedAt;
    if (by === 'progress') return bookProgress(b) - bookProgress(a);
    if (by === 'length') return a.duration - b.duration;
    if (by === 'left') return (a.duration - bookPos(a)) - (b.duration - bookPos(b));
    return (b.lastPlayed || 0) - (a.lastPlayed || 0) || b.addedAt - a.addedAt;
  });
  return list;
}

function badgeFor(b, p) {
  if (!S('showBadges')) return '';
  if (b.missing) return `<span class="badge warn">${esc(t('Нет файлов'))}</span>`;
  if (b.finished) return `<span class="badge done">✓ ${esc(t('Прослушана'))}</span>`;
  if (p > 0) return `<span class="badge">${Math.round(p * 100)}%</span>`;
  if (b.kind === 'podcast' || b.kind === 'yt') return `<span class="badge">${esc(pl(b.tracks.length, 'episode'))}</span>`;
  return b.duration ? `<span class="badge">${fmtLong(b.duration)}</span>` : '';
}

function renderLibrary() {
  if (view !== 'library') return;
  const grid = $('#grid');
  const list = libraryBooks();
  $('#empty').hidden = lib.books.length > 0;
  $('#libToolbar').hidden = lib.books.length === 0;
  const listMode = S('defaultView') === 'list';
  grid.className = listMode ? 'table' : 'grid';
  $('#viewToggle').classList.toggle('on', listMode);
  $$('#tabs button').forEach((x) => x.classList.toggle('active', x.dataset.filter === filter));

  // active shelf / series filter chip
  const chip = $('#shelfChip');
  chip.hidden = !shelfFilter;
  if (shelfFilter) chip.innerHTML = `${esc(shelfFilter.type === 'series' ? t('Серия') : shelfFilter.type === 'author' ? t('Автор') : shelfFilter.type === 'mood' ? t('Подборка') : t('Полка'))}: <b>${esc(shelfFilter.type === 'mood' ? t(MOODS.find((m) => m[0] === shelfFilter.name)?.[2] || '') : shelfFilter.name)}</b> <button title="${esc(t('Сбросить'))}">${ICON.x}</button>`;

  renderHero();

  grid.innerHTML = '';
  if (!list.length && lib.books.length) {
    grid.innerHTML = `<div class="list-empty" style="grid-column:1/-1">${esc(t('Ничего не найдено'))}</div>`;
    return;
  }
  const frag = document.createDocumentFragment();
  if (listMode) {
    const head = document.createElement('div');
    head.className = 'row head';
    head.innerHTML = `<span></span><span>${esc(t('Название'))}</span><span>${esc(t('Автор'))}</span><span>${esc(t('Длительность'))}</span><span>${esc(t('Прогресс'))}</span><span>${esc(t('Осталось'))}</span>`;
    frag.appendChild(head);
  }
  for (const b of list) {
    const p = bookProgress(b);
    const el = document.createElement('button');
    el.dataset.id = b.id;
    el.className = (listMode ? 'row' : 'card') + (book === b ? ' playing' : '') + (b.missing ? ' missing' : '');
    if (listMode) {
      el.innerHTML = `<div class="cover xs"></div>
        <span class="t">${kindIcon(b)}${esc(b.title)}${b.series ? `<small>${esc(b.series)}${b.seriesIndex ? ' #' + b.seriesIndex : ''}</small>` : ''}</span>
        <span class="a">${esc(b.author || '')}</span>
        <span class="d">${b.duration ? fmtLong(b.duration) : '—'}</span>
        <span class="p"><span class="mini"><span style="width:${p * 100}%"></span></span>${b.finished ? '✓' : Math.round(p * 100) + '%'}</span>
        <span class="d">${b.finished ? '—' : fmtLong(b.duration - bookPos(b))}</span>`;
    } else {
      el.innerHTML = `<div class="cover"></div>${badgeFor(b, p)}${kindIcon(b) ? `<span class="kind">${kindIcon(b)}</span>` : ''}
        <div class="t">${esc(b.title)}</div>
        ${S('showAuthor') ? `<div class="a">${esc(b.author || t('Автор неизвестен'))}${b.series ? ` · ${esc(b.series)}${b.seriesIndex ? ' #' + b.seriesIndex : ''}` : ''}</div>` : ''}
        ${S('showCardProgress') && p > 0 && !b.finished ? `<div class="mini"><div style="width:${p * 100}%"></div></div>` : ''}`;
    }
    paintCover(el.querySelector('.cover'), b);
    frag.appendChild(el);
  }
  grid.appendChild(frag);
}

function renderHero() {
  const cont = $('#continue');
  const last = lib.books.filter((b) => b.lastPlayed && !b.finished).sort((a, b) => b.lastPlayed - a.lastPlayed)[0];
  const show = S('showHero') && last && filter === 'all' && !$('#search').value && !shelfFilter;
  cont.hidden = !show;
  if (!show) return;
  const p = bookProgress(last);
  const playing = book === last && !engine.paused;
  cont.innerHTML = `<h3 class="section-title">${esc(t('Продолжить'))}</h3>
    <div class="cont-card" data-id="${last.id}" tabindex="0">
      <div class="cover"></div>
      <div class="cont-info">
        <div class="t">${esc(last.title)}</div>
        <div class="a">${esc(last.author || t('Автор неизвестен'))}</div>
        <div class="mini"><div style="width:${p * 100}%"></div></div>
        <div class="meta">${Math.round(p * 100)}% · ${esc(t('осталось {x}', { x: fmtLong(last.duration - bookPos(last)) }))}</div>
      </div>
      <button class="play-btn" data-hero-play>${playing ? ICON.pause : ICON.play}</button>
    </div>`;
  paintCover(cont.querySelector('.cover'), last);
}

// delegated library clicks
$('#grid').addEventListener('click', (e) => {
  const el = e.target.closest('[data-id]');
  if (!el) return;
  const b = lib.books.find((x) => x.id === el.dataset.id);
  if (!b) return;
  if (book !== b) openBook(b, true);
  showPlayer();
});
$('#grid').addEventListener('contextmenu', (e) => {
  const el = e.target.closest('[data-id]');
  const b = el && lib.books.find((x) => x.id === el.dataset.id);
  if (b) showCtx(e, b);
});
$('#continue').addEventListener('click', (e) => {
  const card = e.target.closest('.cont-card');
  const b = card && lib.books.find((x) => x.id === card.dataset.id);
  if (!b) return;
  if (e.target.closest('[data-hero-play]')) { if (book === b) toggle(); else openBook(b, true); return; }
  if (book !== b) openBook(b, false);
  showPlayer();
});
$('#continue').addEventListener('contextmenu', (e) => {
  const card = e.target.closest('.cont-card');
  const b = card && lib.books.find((x) => x.id === card.dataset.id);
  if (b) showCtx(e, b);
});
$('#shelfChip').addEventListener('click', (e) => { if (e.target.closest('button')) { shelfFilter = null; renderLibrary(); } });

/* ================= context menu ================= */

function showCtx(e, b) {
  e.preventDefault();
  const ctx = $('#ctx');
  const inQueue = lib.queue.includes(b.id);
  const audioFiles = (b.kind || 'audio') === 'audio' && b.tracks.length > 1;
  ctx.innerHTML = `
    <button data-a="play">${esc(book === b && !engine.paused ? t('Пауза') : t('Слушать'))}</button>
    <button data-a="queue">${esc(inQueue ? t('Убрать из очереди') : t('Добавить в очередь'))}</button>
    <button data-a="finish">${esc(b.finished ? t('Отметить непрослушанной') : t('Отметить прослушанной'))}</button>
    <button data-a="restart">${esc(t('Начать сначала'))}</button>
    <hr>
    <button data-a="edit">${esc(t('Изменить…'))}</button>
    ${b.kind === 'podcast' || b.kind === 'yt' ? `<button data-a="refresh">${esc(t('Проверить новые выпуски'))}</button>` : `<button data-a="rescan">${esc(t('Обновить из файлов'))}</button>`}
    ${!b.finished && b.duration ? `<button data-a="plan">${esc(b.deadline ? t('Срок: {d}…', { d: dateStr(new Date(b.deadline + 'T12:00')) }) : t('Дослушать к сроку…'))}</button>` : ''}
    ${(b.kind || 'audio') === 'audio' && b.tracks.length === 1 && !(b.tracks[0].chapters?.length > 1 && !b.edited?.chapters) ? `<button data-a="pauses">${esc(t('Найти главы по паузам…'))}</button>` : ''}
    ${audioFiles ? `<button data-a="m4b">${esc(t('Склеить в M4B…'))}</button>` : ''}
    ${b.kind !== 'podcast' && b.kind !== 'yt' ? `<button data-a="reveal">${esc(t('Показать в проводнике'))}</button>` : ''}
    ${b.bookmarks?.length ? `<button data-a="export">${esc(t('Экспорт закладок…'))}</button>` : ''}
    <hr><button data-a="remove" class="danger">${esc(t('Удалить из библиотеки'))}</button>`;
  ctx.hidden = false;
  const r = ctx.getBoundingClientRect();
  ctx.style.left = Math.max(8, Math.min(e.clientX, innerWidth - r.width - 8)) + 'px';
  ctx.style.top = Math.max(8, Math.min(e.clientY, innerHeight - r.height - 8)) + 'px';
  ctx.onclick = async (ev) => {
    const a = ev.target.closest('[data-a]')?.dataset.a;
    if (!a) return;
    ctx.hidden = true;
    if (a === 'play') { if (book === b) toggle(); else openBook(b, true); }
    if (a === 'queue') toggleQueue(b);
    if (a === 'finish') setFinished(b, !b.finished);
    if (a === 'restart') restartBook(b);
    if (a === 'edit') openEditor(b);
    if (a === 'rescan') rescan(b);
    if (a === 'refresh') refreshFeed(b, true);
    if (a === 'm4b') convertToM4b(b);
    if (a === 'pauses') chaptersByPauses(b);
    if (a === 'plan') openPlan(b);
    if (a === 'reveal') api.reveal(b.tracks[0]?.path || b.path);
    if (a === 'export') exportBookmarks(b);
    if (a === 'remove') removeBook(b);
  };
}
document.addEventListener('mousedown', (e) => {
  if (!e.target.closest('#ctx')) $('#ctx').hidden = true;
  if (!e.target.closest('#addMenu') && !e.target.closest('#addBtn')) $('#addMenu').hidden = true;
  if (!e.target.closest('.popover') && !e.target.closest('[data-pop]')) closePops();
});
window.addEventListener('blur', () => { $('#ctx').hidden = true; });

async function removeBook(b) {
  if (S('confirmRemove') && !(await askConfirm(t('Удалить «{x}» из библиотеки?', { x: b.title }), t('Файлы на диске останутся на месте, будут удалены только прогресс и закладки.'), t('Удалить'), t('Отмена'), { danger: true }))) return;
  if (book === b) closeBook();
  lib.books = lib.books.filter((x) => x !== b);
  lib.queue = lib.queue.filter((id) => id !== b.id);
  persist();
  renderAll();
}

function restartBook(b) {
  b.position = { track: 0, time: 0 };
  b.finished = false;
  if (book === b) seekBook(0);
  persist();
  renderAll();
}

function setFinished(b, v) {
  b.finished = v;
  if (v) {
    b.finishedAt = Date.now();
    statsBookFinished(b);
    b.position = { track: Math.max(0, b.tracks.length - 1), time: Math.max(0, (b.tracks.at(-1)?.duration || 1) - 1) };
    if (book === b) engine.pause();
  } else if (bookProgress(b) >= 0.999) {
    b.position = { track: 0, time: 0 };
  }
  if (book === b) { updateFinishBtn(); if (!v) seekBook(bookPos(b)); }
  persist();
  renderAll();
  toast(v ? t('Отмечено как прослушанная') : t('Отметка снята'));
}

/* ================= adding books ================= */

let scanning = 0;
async function addPaths(paths, { open = false, quiet = false } = {}) {
  if (!paths.length) return [];
  scanning++;
  showScan(t('Сканирование…'));
  const added = [];
  try {
    const libDir = S('libraryDir') || (await api.defaultLibraryDir());
    const toScan = [];
    for (const p of paths) {
      if (/\.zip$/i.test(p) && !/\.fb2\.zip$/i.test(p)) {
        showScan(t('Распаковка архива…'));
        const r = await api.zipImport(p, libDir);
        if (r?.error) { toast(t('Не удалось распаковать: {x}', { x: r.error })); continue; }
        toScan.push(r.dir || r.textFile);
      } else toScan.push(p);
    }
    const found = await api.scan(toScan);
    let updated = 0;
    for (const nb of found) {
      const old = lib.books.find((b) => b.id === nb.id);
      if (old) { mergeBook(old, nb); updated++; added.push(old); } else {
        normalizeBook(nb);
        lib.books.push(nb);
        added.push(nb);
        if (S('autoCovers') && !nb.cover) autoCover(nb);
      }
    }
    // remember folders for watching
    const dirs = paths.filter((p) => !/\.[a-z0-9]{2,5}$/i.test(p));
    if (dirs.length) {
      const wf = new Set(S('watchFolders'));
      dirs.forEach((d) => wf.add(d));
      setS('watchFolders', [...wf]);
    }
    persist();
    renderAll();
    if (!quiet) {
      if (!found.length) toast(t('Книги не найдены'));
      else toast(t('Добавлено книг: {a}, обновлено: {u}', { a: found.length - updated, u: updated }));
    }
    if (open && added[0]) { openBook(added[0], true); showPlayer(); }
  } catch (e) {
    toast(t('Ошибка: {x}', { x: e.message }));
  } finally {
    scanning--;
    if (!scanning) hideScan();
  }
  return added;
}
function normalizeBook(b) {
  b.kind ||= 'audio';
  b.tags ||= [];
  b.bookmarks ||= [];
  b.position ||= { track: 0, time: 0 };
  b.addedAt ||= Date.now();
  return b;
}
/* cover, title and colours of the book shown in the player and the bottom bar */
function paintNowPlaying(b) {
  paintCover($('#barCover'), b);
  paintCover($('#pCover'), b);
  $('#playerBg').style.backgroundImage = b.cover ? cssUrl(b.cover) : '';
  $('#pTitle').textContent = $('#barTitle').textContent = b.title;
  $('#pTitle').title = b.title;
  if (typeof fitPlayer === 'function') requestAnimationFrame(fitPlayer);
  $('#pAuthor').textContent = [b.author, b.narrator && t('читает {x}', { x: b.narrator })].filter(Boolean).join(' · ');
  applyCoverColor(b);
}

function mergeBook(old, nb) {
  const curPath = old.tracks[old.position.track]?.path;
  const keep = {
    position: old.position, bookmarks: old.bookmarks, speed: old.speed, addedAt: old.addedAt, lastPlayed: old.lastPlayed,
    finished: old.finished, finishedAt: old.finishedAt, tags: old.tags, series: old.series, seriesIndex: old.seriesIndex,
  };
  // user edits win over file tags
  for (const k of ['title', 'author', 'narrator', 'description', 'cover', 'year', 'textPath']) if (old.edited?.[k]) keep[k] = old[k];
  keep.edited = old.edited;
  const pauseChapters = old.edited?.chapters && old.tracks.length === 1 ? old.tracks[0].chapters : null;
  Object.assign(old, nb, keep);
  if (pauseChapters && old.tracks.length === 1 && !(old.tracks[0].chapters?.length > 1)) old.tracks[0].chapters = pauseChapters;
  const idx = old.tracks.findIndex((tr) => tr.path === curPath);
  if (idx >= 0) old.position.track = idx; else if (old.position.track >= old.tracks.length) old.position = { track: 0, time: 0 };
  delete old.missing;
  normalizeBook(old);
  if (book === old) { offsets = computeOffsets(old); chapters = buildChapters(old); renderChapters(); }
}
async function rescan(b) {
  const found = await api.scan([b.path]);
  const nb = found.find((x) => x.id === b.id);
  if (!nb) { b.missing = true; renderAll(); toast(t('Файлы книги не найдены')); return; }
  mergeBook(b, nb);
  persist();
  renderAll();
  toast(t('Книга обновлена'));
}

function showScan(text) { $('#scan').hidden = false; $('#scanText').textContent = text; }
function hideScan() { $('#scan').hidden = true; }
api.onScanProgress(({ done, total, name }) => {
  if (scanning) showScan(done < total ? t('Сканирование {a} из {b}: {c}', { a: done + 1, b: total, c: name }) : t('Готово'));
});
api.onZipProgress(({ file, done, total }) => showScan(t('Распаковка {x}… {p}%', { x: file, p: Math.round((done / Math.max(1, total)) * 100) })));

// folder watching
api.onWatchChanged(async (root) => {
  if (!S('watch')) return;
  const found = await api.scan([root]);
  let added = 0;
  for (const nb of found) {
    if (!lib.books.some((b) => b.id === nb.id)) { lib.books.push(normalizeBook(nb)); added++; }
  }
  const prefix = root.toLowerCase();
  for (const b of lib.books) {
    if ((b.kind || 'audio') !== 'audio' && b.kind !== 'text') continue;
    if (!b.path.toLowerCase().startsWith(prefix)) continue;
    const missing = !(await api.exists(b.tracks[0]?.path || b.path));
    if (missing !== !!b.missing) { b.missing = missing; added++; }
  }
  if (added) { persist(); renderAll(); }
  if (found.length && added) toast(t('Библиотека обновлена'));
});
function syncWatchers() { api.setWatched(S('watch') ? S('watchFolders') : []); }

/* drag & drop: folders/files add books; an image dropped on a book becomes its cover */
let dragDepth = 0;
window.addEventListener('dragenter', (e) => { e.preventDefault(); dragDepth++; if (!e.target.closest?.('[data-id]')) $('#drop').hidden = false; });
window.addEventListener('dragleave', () => { if (--dragDepth <= 0) { dragDepth = 0; $('#drop').hidden = true; } });
window.addEventListener('dragover', (e) => {
  e.preventDefault();
  const card = e.target.closest?.('#grid [data-id], .cont-card');
  $$('.drop-target').forEach((x) => x !== card && x.classList.remove('drop-target'));
  if (card) { card.classList.add('drop-target'); $('#drop').hidden = true; } else $('#drop').hidden = false;
});
window.addEventListener('drop', async (e) => {
  e.preventDefault();
  dragDepth = 0;
  $('#drop').hidden = true;
  $$('.drop-target').forEach((x) => x.classList.remove('drop-target'));
  const files = [...e.dataTransfer.files];
  const paths = files.map((f) => api.pathForFile(f)).filter(Boolean);
  const card = e.target.closest?.('#grid [data-id], .cont-card');
  const img = paths.find((p) => /\.(jpe?g|png|webp)$/i.test(p));
  if (card && img) {
    const b = lib.books.find((x) => x.id === card.dataset.id);
    if (b) { await setCoverFrom(b, () => api.cover.fromFile(b.id, img)); return; }
  }
  if (!paths.length) {
    const url = e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text/plain');
    if (url) addFromUrl(url.trim());
    return;
  }
  addPaths(paths.filter((p) => !/\.(jpe?g|png|webp)$/i.test(p)));
});

/* ================= player core ================= */

function curTime() {
  if (!book) return 0;
  return (offsets[book.position.track] || 0) + (engine.time || 0);
}
function chapterIndexAt(tm) {
  let lo = 0, hi = chapters.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (tm + 0.25 >= chapters[mid].start) lo = mid; else hi = mid - 1;
  }
  return Math.max(0, lo);
}

function openBook(b, autoplay) {
  if (book && book !== b) savePosition();
  hideAbAndHistory();
  book = b;
  lib.currentId = b.id;
  offsets = computeOffsets(b);
  chapters = buildChapters(b);
  useEngine(engineFor(b));
  applyRate(rateFor(b), false);
  engine.setVolume(muted ? 0 : volume);
  if (b.finished && autoplay) { b.finished = false; b.position = { track: 0, time: 0 }; }
  if (b.position.track >= b.tracks.length) b.position = { track: 0, time: 0 };
  loadTrack(b.position.track, b.position.time, autoplay);
  $('#bar').hidden = false;
  document.body.classList.add('has-book');
  document.body.dataset.kind = b.kind || 'audio';
  paintNowPlaying(b);
  renderChapters();
  renderBookmarks();
  renderSideTabs();
  renderAbout();
  loadTextPanel();
  updateFinishBtn();
  updateMediaSession();
  renderAll();
  updateUI();
  persist();
  if ((b.kind || 'audio') === 'audio' || b.kind === 'text') {
    api.exists(b.tracks[b.position.track]?.path || b.path).then((ok) => {
      if (!ok && book === b) { b.missing = true; toast(t('Файлы книги не найдены. Возможно, папка перемещена.')); renderAll(); }
    });
  }
}

function closeBook() {
  engine.stop();
  book = null;
  lib.currentId = null;
  $('#bar').hidden = true;
  document.body.classList.remove('has-book');
  hidePlayer();
  sendState();
}

function trackForEngine(i) {
  const tr = book.tracks[i];
  return tr;
}
function loadTrack(i, time, autoplay) {
  i = clamp(i, 0, book.tracks.length - 1);
  book.position = { track: i, time: time || 0 };
  if (engine === TTS) {
    if (TTS.units.length && TTS.loadingId === book.id) { TTS.seekTo(time || 0); if (autoplay) TTS.play(); } else TTS.load(trackForEngine(i), time, autoplay, book);
    return;
  }
  engine.load(trackForEngine(i), time || 0, autoplay);
}

onMedia('loaded', (e) => {
  if (!book) return;
  const { duration, chapters: ch } = e.detail || {};
  const tr = book.tracks[book.position.track];
  let changed = false;
  if (duration && isFinite(duration) && Math.abs((tr.duration || 0) - duration) > 1) { tr.duration = duration; changed = true; }
  if (ch && book.kind === 'text') { tr.chapters = ch; changed = true; }
  if (changed) {
    book.duration = book.tracks.reduce((s, x) => s + (x.duration || 0), 0);
    offsets = computeOffsets(book);
    chapters = buildChapters(book);
    renderChapters();
    persistSoon();
  }
  updateUI();
});
onMedia('error', (e) => {
  if (!book) return;
  const m = e.detail?.message || '';
  if (/interrupted|aborted|cancel/i.test(m)) return;
  toast(book.kind === 'yt' ? t('YouTube: {x}', { x: m }) : t('Не удаётся воспроизвести: {x}', { x: m }));
});

function play() {
  if (!book) return;
  if (book.finished || (bookProgress(book) >= 0.999 && engine.paused)) { book.finished = false; seekBook(0); }
  const pauseLen = pausedAt ? Date.now() - pausedAt : 0;
  const rw = pauseLen > 3600e3 ? S('rewindAfterLong') : pauseLen > 3000 ? S('rewindAfterPause') : 0;
  if (rw) seekBook(Math.max(0, curTime() - rw));
  maybeAutoSleep();
  engine.play();
}
function pause() { engine.pause(); }
function toggle() { if (!book) return; if (engine.paused) play(); else pause(); }

const jumpHistory = [];
function seekBook(tm, { record = true } = {}) {
  if (!book) return;
  tm = clamp(tm, 0, Math.max(0, book.duration - 0.5));
  const from = curTime();
  if (record && Math.abs(tm - from) > 20) {
    jumpHistory.push({ from, to: tm, at: Date.now() });
    if (jumpHistory.length > 30) jumpHistory.shift();
  }
  let i = 0;
  while (i < book.tracks.length - 1 && tm >= offsets[i + 1]) i++;
  const local = tm - offsets[i];
  if (i !== book.position.track) loadTrack(i, local, !engine.paused);
  else { engine.time = local; book.position.time = local; }
  statsSeeked();
  updateUI();
}
const skip = (d) => seekBook(curTime() + d, { record: false });

function gotoChapter(i, autoplay = null) {
  if (!book) return;
  i = clamp(i, 0, chapters.length - 1);
  const wasPlaying = !engine.paused;
  seekBook(chapters[i].start + 0.01);
  if (autoplay ?? wasPlaying) play();
}
function prevChapter() {
  const tm = curTime();
  const i = chapterIndexAt(tm);
  gotoChapter(tm - chapters[i].start > S('prevThreshold') ? i : i - 1);
}
function nextChapter() {
  const i = chapterIndexAt(curTime());
  if (i < chapters.length - 1) gotoChapter(i + 1);
}

onMedia('ended', () => {
  if (!book) return;
  if (book.position.track < book.tracks.length - 1) {
    loadTrack(book.position.track + 1, 0, true);
    return;
  }
  finishCurrentBook();
});

function finishCurrentBook() {
  const b = book;
  if (!b.finished) {
    b.finished = true;
    b.finishedAt = Date.now();
    statsBookFinished(b);
    notify(t('Книга дослушана'), b.title);
    celebrate(t('Книга дослушана: {x} 🎉', { x: b.title }), $('#player').hidden ? $('#bar .play-btn') : $('#pCover'));
  }
  persist();
  renderAll();
  updateFinishBtn();
  if (sleep) setSleep(0);
  const next = nextBookAfter(b);
  const mode = S('onFinish');
  if (next && (mode === 'queueSeries' || (mode === 'queue' && next.fromQueue))) {
    lib.queue = lib.queue.filter((id) => id !== next.book.id);
    toast(t('Книга прослушана. Дальше: {x}', { x: next.book.title }));
    openBook(next.book, true);
  } else if (next && mode !== 'stop') {
    toast(t('Книга прослушана 🎉'), { label: t('Слушать «{x}»', { x: next.book.title }), run: () => { lib.queue = lib.queue.filter((id) => id !== next.book.id); openBook(next.book, true); } });
  } else toast(t('Книга прослушана 🎉'));
}

function nextBookAfter(b) {
  const q = lib.queue.map((id) => lib.books.find((x) => x.id === id)).find((x) => x && x !== b && !x.finished);
  if (q) return { book: q, fromQueue: true };
  if (b.series) {
    const s = lib.books.filter((x) => x.series === b.series && x !== b && !x.finished && (x.seriesIndex || 0) > (b.seriesIndex || 0))
      .sort((x, y) => (x.seriesIndex || 0) - (y.seriesIndex || 0))[0];
    if (s) return { book: s, fromQueue: false };
  }
  return null;
}

onMedia('play', () => {
  pausedAt = 0;
  if (book) book.lastPlayed = Date.now();
  statsPlayStarted();
  renderPlayState();
  updateMediaSession();
  sendState();
});
onMedia('pause', () => {
  pausedAt = Date.now();
  savePosition();
  statsPlayStopped();
  renderPlayState();
  sendState();
});

let lastSave = 0;
onMedia('time', () => {
  if (!book) return;
  book.position.time = engine.time;
  if (Date.now() - lastSave > 5000) { lastSave = Date.now(); if (!engine.paused) book.lastPlayed = Date.now(); persist(); }
  checkAb();
  checkReplay();
  checkSleep();
  statsTick();
  // auto-finish threshold (e.g. 98%)
  if (!book.finished && S('finishedAt') < 100 && bookProgress(book) * 100 >= S('finishedAt') && !engine.paused) {
    book.finished = true; book.finishedAt = Date.now(); statsBookFinished(book); renderAll(); updateFinishBtn();
    celebrate(t('Книга дослушана: {x} 🎉', { x: book.title }), $('#player').hidden ? $('#bar .play-btn') : $('#pCover'));
  }
  updateUI();
});

function savePosition() {
  if (!book) return;
  book.position.time = engine.time || book.position.time;
  persist();
}
window.addEventListener('beforeunload', () => {
  savePosition();
  statsPlayStopped();
  persist(true);
  try { api.yt.cmd('stop'); } catch { /* ignore */ }
  try { speechSynthesis.cancel(); } catch { /* ignore */ }
});

/* ================= speed & volume ================= */

function rateFor(b) {
  if (S('speedPerBook') && b.speed) return b.speed;
  const key = b.narrator || b.author;
  const ns = S('narratorSpeeds');
  if (key && ns[key]) return ns[key];
  return S('defaultSpeed');
}
let bedtimeRateDelta = 0;
function currentRate() { return engine.rate || 1; }
function applyRate(r, save = true) {
  r = Math.round(clamp(r, 0.5, 3.5) * 100) / 100;
  if (book && save && S('speedPerBook')) { book.speed = r; persistSoon(); }
  engine.setRate(Math.max(0.5, r - bedtimeRateDelta));
  renderSpeed(r);
  updateUI();
}
function userRate() { return Math.round((currentRate() + bedtimeRateDelta) * 100) / 100; }

function setVolume(v) {
  volume = clamp(v, 0, 1);
  muted = false;
  lib.settings.volume = volume;
  persistSoon();
  applyVolume();
}
function applyVolume() {
  const bed = bedtime ? S('bedVolume') / 100 : 1;
  engine.setVolume(muted ? 0 : volume * bed);
  const el = $('#volume');
  el.value = Math.round(volume * 100);
  setRangeFill(el);
  $('#volIcon').classList.toggle('muted', muted || volume === 0);
}
function toggleMute() { muted = !muted; applyVolume(); }

/* ================= views ================= */

function setView(v) {
  if (v !== 'library' && S('navTabs')[v] === false) v = 'library';
  view = v;
  $$('.view').forEach((el) => (el.hidden = el.dataset.view !== v));
  $$('#nav button').forEach((b) => b.classList.toggle('active', b.dataset.view === v));
  $('#libControls').hidden = v !== 'library';
  if (v === 'library') renderLibrary();
  if (v === 'shelves') renderShelves();
  if (v === 'stats') renderStats();
  if (v === 'catalog') openCatalog();
  if (v === 'wish') renderWishlist();
  hidePlayer();
}
$('#nav').addEventListener('click', (e) => { const b = e.target.closest('[data-view]'); if (b) setView(b.dataset.view); });

function renderAll() {
  if (view === 'library') renderLibrary();
  if (view === 'shelves') renderShelves();
  if (view === 'stats') renderStats();
  renderQueue();
  sendState();
}

/* ================= library controls ================= */

$('#tabs').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-filter]');
  if (!b) return;
  filter = b.dataset.filter;
  renderLibrary();
});
$('#search').addEventListener('input', debounce(() => { if (view !== 'library') setView('library'); renderLibrary(); }, 120));
$('#sort').addEventListener('change', () => { setS('sort', $('#sort').value); renderLibrary(); });
$('#lenFilter').addEventListener('change', renderLibrary);
$('#kindFilter').addEventListener('change', renderLibrary);
$('#hideDone').addEventListener('change', () => setS('hideFinished', $('#hideDone').checked));
$('#viewToggle').addEventListener('click', () => setS('defaultView', S('defaultView') === 'list' ? 'grid' : 'list'));
$('#randomBtn').addEventListener('click', randomBook);

function randomBook() {
  const pool = lib.books.filter((b) => !b.finished && !b.missing && b !== book);
  const fresh = pool.filter((b) => !b.lastPlayed);
  const list = fresh.length ? fresh : pool;
  if (!list.length) { toast(t('Нет непрослушанных книг')); return; }
  const b = list[Math.floor(Math.random() * list.length)];
  openBook(b, false);
  showPlayer();
  toast(t('Как насчёт «{x}»?', { x: b.title }));
}

$('#addBtn').addEventListener('click', () => ($('#addMenu').hidden = !$('#addMenu').hidden));
$('#addMenu').addEventListener('click', async (e) => {
  const a = e.target.closest('[data-add]')?.dataset.add;
  if (!a) return;
  $('#addMenu').hidden = true;
  if (a === 'folder') addPaths(await api.pickFolders(t('Выберите папку с аудиокнигами')));
  if (a === 'files') addPaths(await api.pickFiles(t('Выберите файлы'), t('Аудио, тексты и архивы')));
  if (a === 'url') openAddUrl();
  if (a === 'catalog') setView('catalog');
});
$('#emptyAdd').addEventListener('click', async () => addPaths(await api.pickFolders(t('Выберите папку с аудиокнигами'))));
$('#emptyCatalog').addEventListener('click', () => setView('catalog'));
$('#emptyUrl').addEventListener('click', () => openAddUrl());

api.onOpenPaths((paths) => addPaths(paths, { open: true }));

/* ================= init ================= */

async function init() {
  const data = await api.loadLibrary();
  if (data && Array.isArray(data.books)) {
    lib = { ...lib, ...data };
    lib.books.forEach(normalizeBook);
    // v1 → v2 settings names
    if (data.settings?.autoUpdate === undefined && data.version === 1) lib.settings.autoUpdate = true;
  }
  lib.version = 2;
  lib.queue ||= [];
  lib.wishlist ||= [];
  lib.achievements ||= {};
  lib.settings ||= {};
  setLang(S('lang') === 'auto' ? detectLang(await api.locale()) : S('lang'));
  applyI18n(document.body);
  if (!S('libraryDir')) lib.settings.libraryDir = await api.defaultLibraryDir();
  volume = lib.settings.volume ?? 1;
  applyAppearance();
  initSettingsUI();
  initPlayerUI();
  initStats();
  initGuide();
  initMotion();
  syncWatchers();
  $('#sort').value = S('sort');
  $('#hideDone').checked = S('hideFinished');
  applyVolume();
  renderSkipLabels();
  renderPlayState();
  renderSpeed(S('defaultSpeed'));
  $('#appVersion').textContent = t('версия {v}', { v: await api.version() });
  renderUpdate(await api.update.state());
  api.shellStrings(shellStrings());
  api.shellSettings({ closeToTray: S('closeToTray'), pauseOnLock: S('pauseOnLock'), pauseOnCall: S('pauseOnCall'), startMini: S('startMini') });

  const cur = lib.books.find((b) => b.id === lib.currentId);
  if (cur) openBook(cur, false);
  setView(S('startView') === 'player' ? 'library' : S('startView'));
  if (S('startView') === 'player' && cur) showPlayer();
  const autoCheck = () => { if (S('autoUpdate')) api.update.check(); };
  setTimeout(autoCheck, 6000);
  setInterval(autoCheck, 4 * 3600e3);
  setTimeout(refreshAllFeeds, 15000);
  document.body.classList.add('ready');
}
