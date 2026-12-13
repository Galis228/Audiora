'use strict';
/* Library extras: editor, covers, shelves & series, duplicates, podcasts/YouTube, wishlist, converter. */

/* ================= book editor ================= */

let editing = null;
let editCover = undefined; // undefined = unchanged, null = removed, string = new url

function openEditor(b) {
  editing = b;
  editCover = undefined;
  $('#edTitle').value = b.title || '';
  $('#edAuthor').value = b.author || '';
  $('#edNarrator').value = b.narrator || '';
  $('#edSeries').value = b.series || '';
  $('#edIndex').value = b.seriesIndex || '';
  $('#edYear').value = b.year || '';
  $('#edTags').value = (b.tags || []).join(', ');
  $('#edDesc').value = b.description || '';
  $('#edText').textContent = b.textPath ? b.textPath.split(/[\\/]/).pop() : t('не привязан');
  $('#edTextRow').hidden = b.kind === 'text' || b.kind === 'yt' || b.kind === 'podcast';
  $('#edResults').innerHTML = '';
  $('#edResults').hidden = true;
  fillDatalist('#seriesList', [...new Set(lib.books.map((x) => x.series).filter(Boolean))]);
  fillDatalist('#tagsList', allTags());
  fillDatalist('#authorList', [...new Set(lib.books.map((x) => x.author).filter(Boolean))]);
  paintCover($('#edCover'), b);
  openModal('editor');
}
function fillDatalist(sel, values) {
  $(sel).innerHTML = values.slice(0, 300).map((v) => `<option value="${esc(v)}">`).join('');
}
const allTags = () => [...new Set(lib.books.flatMap((b) => b.tags || []))].sort(new Intl.Collator(LOCALE).compare);

$('#edSave').addEventListener('click', () => {
  const b = editing;
  if (!b) return;
  const edited = (b.edited ||= {});
  const set = (k, v) => { if ((b[k] || '') !== (v || '')) { b[k] = v; edited[k] = true; } };
  set('title', $('#edTitle').value.trim() || b.title);
  set('author', $('#edAuthor').value.trim());
  set('narrator', $('#edNarrator').value.trim());
  set('description', $('#edDesc').value.trim());
  set('year', $('#edYear').value.trim());
  b.series = $('#edSeries').value.trim();
  b.seriesIndex = parseFloat($('#edIndex').value) || null;
  b.tags = [...new Set($('#edTags').value.split(',').map((x) => x.trim()).filter(Boolean))];
  if (editCover !== undefined) { b.cover = editCover; edited.cover = true; }
  closeModal('editor');
  persist();
  if (book === b) {
    paintCover($('#pCover'), b); paintCover($('#barCover'), b);
    $('#pTitle').textContent = b.title; $('#barTitle').textContent = b.title;
    $('#pAuthor').textContent = [b.author, b.narrator && t('читает {x}', { x: b.narrator })].filter(Boolean).join(' · ');
    $('#playerBg').style.backgroundImage = b.cover ? cssUrl(b.cover) : '';
    applyCoverColor(b);
    renderAbout();
    updateMediaSession();
  }
  renderAll();
  toast(t('Сохранено'));
});
$('#edCancel').addEventListener('click', () => closeModal('editor'));

async function setCoverFrom(b, fn, { inEditor = false } = {}) {
  const r = await fn();
  if (!r || r.error) { toast(t('Не удалось загрузить обложку')); return; }
  if (inEditor) { editCover = r; paintCover($('#edCover'), { ...b, cover: r }); return; }
  b.cover = r;
  (b.edited ||= {}).cover = true;
  persist();
  if (book === b) { paintCover($('#pCover'), b); paintCover($('#barCover'), b); $('#playerBg').style.backgroundImage = cssUrl(r); applyCoverColor(b); }
  renderAll();
  toast(t('Обложка обновлена'));
}
$('#edCoverFile').addEventListener('click', async () => {
  const f = await api.pickImage(t('Выберите картинку'));
  if (f) setCoverFrom(editing, () => api.cover.fromFile(editing.id, f), { inEditor: true });
});
$('#edCoverPaste').addEventListener('click', async () => {
  const png = await api.cover.fromClipboard();
  if (!png) { toast(t('В буфере обмена нет картинки')); return; }
  setCoverFrom(editing, () => api.cover.fromBuffer(editing.id, png), { inEditor: true });
});
$('#edCoverRemove').addEventListener('click', () => { editCover = null; paintCover($('#edCover'), { ...editing, cover: null }); });
$('#edText').addEventListener('click', async () => {
  const f = await api.pickText();
  if (!f) return;
  editing.textPath = f;
  (editing.edited ||= {}).textPath = true;
  $('#edText').textContent = f.split(/[\\/]/).pop();
  if (book === editing) { renderSideTabs(); loadTextPanel(); }
});

// online search: covers + descriptions (Google Books)
$('#edSearch').addEventListener('click', async () => {
  const box = $('#edResults');
  box.hidden = false;
  box.innerHTML = `<div class="list-empty"><div class="spinner"></div></div>`;
  const r = await api.metaSearch({ title: $('#edTitle').value.trim(), author: $('#edAuthor').value.trim() });
  if (!r || r.error || !r.length) { box.innerHTML = `<div class="list-empty">${esc(r?.error ? t('Нет соединения с интернетом') : t('Ничего не найдено'))}</div>`; return; }
  box.innerHTML = r.map((x, i) => `<div class="res" data-i="${i}">
      <div class="cover" style="${x.thumb ? `background-image:${cssUrl(x.thumb)}` : ''}"></div>
      <div class="ri"><b>${esc(x.title)}</b><span>${esc(x.author)}${x.year ? ' · ' + x.year : ''}</span>
      <p>${esc(x.description.slice(0, 180))}${x.description.length > 180 ? '…' : ''}</p>
      <div class="ra">${x.cover ? `<button class="chip" data-use="cover">${esc(t('Обложка'))}</button>` : ''}${x.description ? `<button class="chip" data-use="desc">${esc(t('Описание'))}</button>` : ''}<button class="chip" data-use="all">${esc(t('Всё'))}</button></div></div></div>`).join('');
  box.onclick = (e) => {
    const use = e.target.closest('[data-use]')?.dataset.use;
    const x = r[+e.target.closest('.res')?.dataset.i];
    if (!use || !x) return;
    if ((use === 'cover' || use === 'all') && x.cover) setCoverFrom(editing, () => api.cover.fromUrl(editing.id, x.cover), { inEditor: true });
    if ((use === 'desc' || use === 'all') && x.description) $('#edDesc').value = x.description;
    if (use === 'all') { if (x.year && !$('#edYear').value) $('#edYear').value = x.year; if (x.author && !$('#edAuthor').value) $('#edAuthor').value = x.author; }
  };
});

async function autoCover(b) {
  const r = await api.metaSearch({ title: b.title, author: b.author });
  const x = Array.isArray(r) && r.find((i) => i.cover);
  if (!x) return;
  const url = await api.cover.fromUrl(b.id, x.cover);
  if (url && !url.error) {
    b.cover = url;
    if (!b.description && x.description) b.description = x.description;
    persist();
    renderAll();
  }
}

/* ================= shelves & series ================= */

/* mood shelves: collections that fill themselves */
const leftHours = (b) => Math.max(0, (b.duration || 0) - bookPos(b)) / (rateFor(b) || 1) / 3600;
const MOODS = [
  ['evening', '🌙', 'На один вечер', 'Осталось меньше трёх часов', (b) => !b.finished && b.duration && leftHours(b) <= 3],
  ['almost', '🏁', 'Почти дослушано', 'Пройдено больше 80%', (b) => !b.finished && bookProgress(b) >= 0.8],
  ['weekend', '☕', 'На выходные', 'От трёх до десяти часов', (b) => !b.finished && b.duration && leftHours(b) > 3 && leftHours(b) <= 10],
  ['journey', '🚆', 'Для долгой дороги', 'Больше пятнадцати часов', (b) => !b.finished && b.duration >= 15 * 3600],
  ['abandoned', '🕸', 'Начато и забыто', 'Не открывали больше месяца', (b) => !b.finished && b.lastPlayed && Date.now() - b.lastPlayed > 30 * 864e5 && bookProgress(b) > 0.02],
  ['fresh', '✨', 'Новые в библиотеке', 'Добавлены за две недели и ещё не начаты', (b) => !b.lastPlayed && b.addedAt && Date.now() - b.addedAt < 14 * 864e5],
  ['classic', '📜', 'Классика', 'Шевченко, Франко, Толстой, Чехов и другие', (b) => CLASSIC_RE.test(b.author || '')],
  ['voice', '🗣', 'Читает компьютер', 'Тексты, которые озвучивает голос системы', (b) => b.kind === 'text'],
  ['loved', '❤', 'Переслушиваю', 'Дослушаны и открыты снова', (b) => b.finished && b.lastPlayed && b.finishedAt && b.lastPlayed - b.finishedAt > 864e5],
];
const moodBooks = (id) => { const m = MOODS.find((x) => x[0] === id); return m ? lib.books.filter(m[4]) : []; };

function renderShelves() {
  const box = $('#shelvesGrid');
  const series = new Map();
  const tags = new Map();
  const authors = new Map();
  for (const b of lib.books) {
    if (b.series) series.set(b.series, [...(series.get(b.series) || []), b]);
    for (const tg of b.tags || []) tags.set(tg, [...(tags.get(tg) || []), b]);
    if (b.author) authors.set(b.author, [...(authors.get(b.author) || []), b]);
  }
  const coll = new Intl.Collator(LOCALE, { numeric: true });
  const section = (title, map, type, hint) => {
    const entries = [...map].filter(([, l]) => type !== 'author' || l.length > 1).sort((a, b) => coll.compare(a[0], b[0]));
    if (!entries.length) return `<h3 class="section-title">${esc(title)}</h3><p class="muted">${esc(hint)}</p>`;
    return `<h3 class="section-title">${esc(title)}</h3><div class="grid shelves">${entries.map(([name, list]) => {
      const done = list.filter((b) => b.finished).length;
      return `<button class="card shelf" data-type="${type}" data-name="${esc(name)}"><div class="cover-collage"></div>
        <div class="t">${esc(name)}</div><div class="a">${esc(pl(list.length, 'book'))}${done ? ' · ' + esc(t('прослушано {n}', { n: done })) : ''}</div></button>`;
    }).join('')}</div>`;
  };
  const moods = MOODS.map((m) => [m, moodBooks(m[0])]).filter(([, l]) => l.length);
  box.innerHTML = (moods.length ? `<h3 class="section-title">${esc(t('Подборки по настроению'))}</h3><div class="moods">${moods.map(([[id, icon, title, hint], l]) =>
    `<button class="mood" data-type="mood" data-name="${id}"><span class="mi">${icon}</span><b>${esc(t(title))}</b><small>${esc(t(hint))}</small><span class="mc">${l.length}</span></button>`).join('')}</div>` : '')
    + section(t('Серии'), series, 'series', t('Укажите серию в окне «Изменить книгу», и книги соберутся здесь по порядку.'))
    + section(t('Полки'), tags, 'tag', t('Добавьте книгам полки (теги), например «Фантастика» или «Для поездок».'))
    + section(t('Авторы'), authors, 'author', '');
  $$('#shelvesGrid .card.shelf').forEach((el) => {
    const map = el.dataset.type === 'series' ? series : el.dataset.type === 'tag' ? tags : authors;
    const list = map.get(el.dataset.name).slice().sort((a, b) => (a.seriesIndex || 0) - (b.seriesIndex || 0));
    paintCollage(el.querySelector('.cover-collage'), list);
  });
}
$('#shelvesGrid').addEventListener('click', (e) => {
  const el = e.target.closest('.shelf, .mood');
  if (!el) return;
  shelfFilter = { type: el.dataset.type, name: el.dataset.name };
  filter = 'all';
  setView('library');
});

/* ================= duplicates ================= */

const normTitle = (s) => String(s || '').toLowerCase().replace(/[\p{P}\p{S}]/gu, ' ').replace(/\b(аудиокнига|аудіокнига|audiobook|unabridged|часть|part)\b/g, '').replace(/\s+/g, ' ').trim();
function findDuplicates() {
  const groups = new Map();
  for (const b of lib.books) {
    const key = normTitle(b.title) + '|' + normTitle(b.author).split(' ')[0];
    groups.set(key, [...(groups.get(key) || []), b]);
  }
  // same length (±0.5%) and same number of files → probably the same recording
  const byLen = new Map();
  for (const b of lib.books) {
    if (!b.duration || b.duration < 600) continue;
    const key = `${b.tracks.length}|${Math.round(b.duration / (b.duration * 0.005 + 1))}`;
    byLen.set(key, [...(byLen.get(key) || []), b]);
  }
  const out = [];
  const seen = new Set();
  for (const list of [...groups.values(), ...byLen.values()]) {
    if (list.length < 2) continue;
    const ids = list.map((b) => b.id).sort().join();
    if (seen.has(ids)) continue;
    seen.add(ids);
    out.push(list);
  }
  return out;
}
function openDuplicates() {
  const groups = findDuplicates();
  const box = $('#dupList');
  if (!groups.length) box.innerHTML = `<div class="list-empty">${esc(t('Дубликатов не найдено 👍'))}</div>`;
  else box.innerHTML = groups.map((g, gi) => `<div class="dup-group">${g.map((b) => `<div class="dup" data-id="${b.id}">
      <div class="cover xs"></div><div class="bm"><div class="bmt">${esc(b.title)}</div>
      <div class="bmn">${esc(b.author || '')} · ${fmtLong(b.duration)} · ${esc(pl(b.tracks.length, 'chapter'))} · ${Math.round(bookProgress(b) * 100)}%</div>
      <div class="bmn path">${esc(b.path)}</div></div>
      <button class="btn sm danger" data-rm="${b.id}">${esc(t('Удалить из библиотеки'))}</button></div>`).join('')}</div>${gi < groups.length - 1 ? '' : ''}`).join('');
  $$('#dupList .dup').forEach((el) => paintCover(el.querySelector('.cover'), lib.books.find((b) => b.id === el.dataset.id)));
  openModal('dupDialog');
}
$('#dupList').addEventListener('click', async (e) => {
  const rm = e.target.closest('[data-rm]');
  if (!rm) return;
  const b = lib.books.find((x) => x.id === rm.dataset.rm);
  if (!b) return;
  if (book === b) closeBook();
  lib.books = lib.books.filter((x) => x !== b);
  persist();
  renderAll();
  openDuplicates();
});
$('#dupClose').addEventListener('click', () => closeModal('dupDialog'));

/* ================= add by link: podcasts & YouTube ================= */

function openAddUrl() {
  $('#urlInput').value = '';
  $('#urlStatus').textContent = '';
  $('#urlChoice').hidden = true;
  openModal('urlDialog');
}
$('#urlCancel').addEventListener('click', () => closeModal('urlDialog'));
$('#urlAdd').addEventListener('click', () => addFromUrl($('#urlInput').value.trim()));
$('#urlInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') addFromUrl($('#urlInput').value.trim()); });
$('#urlChoice').addEventListener('click', (e) => {
  const c = e.target.closest('[data-c]')?.dataset.c;
  if (!c) return;
  const url = $('#urlInput').value.trim();
  const u = new URL(url);
  if (c === 'list') addFromUrl(`https://www.youtube.com/playlist?list=${u.searchParams.get('list')}`, true);
  else { u.searchParams.delete('list'); addFromUrl(u.toString(), true); }
});

let addingUrl = false;
async function addFromUrl(url, skipChoice) {
  if (!url || addingUrl) return;
  if (!/^https?:\/\//i.test(url) && !/^(www\.)?(youtube\.com|youtu\.be)/i.test(url)) url = 'https://' + url;
  const status = $('#urlStatus');
  const yt = await api.yt.parse(url);
  if (yt && yt.type === 'video' && yt.list && !skipChoice) {
    $('#urlChoice').hidden = false;
    status.textContent = t('Ссылка содержит и видео, и плейлист. Что добавить?');
    if ($('#urlDialog').hidden) { $('#urlInput').value = url; openModal('urlDialog'); }
    return;
  }
  addingUrl = true;
  $('#urlChoice').hidden = true;
  status.innerHTML = `<span class="spinner"></span> ${esc(yt ? (yt.type === 'channel' ? t('Загружаю список видео канала… Это может занять минуту.') : t('Получаю данные с YouTube…')) : t('Загружаю ленту подкаста…'))}`;
  try {
    const b = yt ? await bookFromYouTube(url) : await bookFromFeed(url);
    const old = lib.books.find((x) => x.id === b.id);
    if (old) { mergeFeed(old, b); toast(t('Обновлено: {x}', { x: old.title })); } else {
      lib.books.push(normalizeBook(b));
      toast(t('Добавлено: {x}', { x: b.title }));
      localizeCover(b);
    }
    persist();
    closeModal('urlDialog');
    renderAll();
    if (view !== 'library') setView('library');
  } catch (e) {
    status.textContent = t('Не получилось: {x}', { x: e.message });
  } finally {
    addingUrl = false;
  }
}

// remote covers are saved locally (offline, Windows media overlay, colours)
async function localizeCover(b) {
  if (!b.cover || !/^https?:/.test(b.cover)) return;
  const r = await api.cover.fromUrl(b.id, b.cover);
  if (r && !r.error) { b.cover = r; persist(); renderAll(); if (book === b) { paintCover($('#pCover'), b); paintCover($('#barCover'), b); applyCoverColor(b); } }
}

function hashId(s) {
  let h = 2166136261;
  for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  return h.toString(16).padStart(8, '0');
}

async function bookFromFeed(url) {
  const f = await api.feed(url);
  if (!f || f.error) throw new Error(f?.error === 'not a podcast feed' ? t('по ссылке нет RSS-ленты подкаста') : (f?.error || t('ошибка сети')));
  if (!f.episodes.length) throw new Error(t('в ленте нет выпусков'));
  return {
    id: f.id, kind: 'podcast', feedUrl: url, path: url, title: f.title, author: f.author, description: f.description,
    cover: f.cover || null,
    tracks: f.episodes.map((e) => ({ remote: e.url, title: e.title, duration: e.duration, date: e.date, guid: e.guid })),
    duration: f.episodes.reduce((s, e) => s + (e.duration || 0), 0),
    position: { track: 0, time: 0 }, bookmarks: [], addedAt: Date.now(), lastPlayed: 0, finished: false, lastRefresh: Date.now(),
  };
}

async function bookFromYouTube(url) {
  const r = await api.yt.info(url);
  if (!r || r.error) throw new Error(r?.error || 'YouTube');
  const src = r.type === 'video' ? { type: 'video', id: r.videos[0].id } : { type: r.type, id: r.type === 'channel' ? r.channelId : r.listId, url };
  const videos = r.videos;
  const tracks = videos.map((v) => ({ yt: v.id, title: v.title, duration: v.duration || 0 }));
  // single video: chapters from timestamps in the description
  if (r.type === 'video') {
    const ch = parseTimestamps(r.description, videos[0].duration);
    if (ch.length > 1) tracks[0].chapters = ch;
  }
  return {
    id: 'yt-' + hashId(src.type + src.id), kind: 'yt', ytSource: src, path: url, title: r.title, author: r.author || '', description: r.description || '',
    cover: r.cover || null, tracks, duration: tracks.reduce((s, x) => s + (x.duration || 0), 0),
    position: { track: 0, time: 0 }, bookmarks: [], addedAt: Date.now(), lastPlayed: 0, finished: false, lastRefresh: Date.now(),
  };
}

function parseTimestamps(desc, total) {
  const out = [];
  for (const line of String(desc || '').split('\n')) {
    const m = /(?:^|\s|\()((?:\d{1,2}:)?\d{1,2}:\d{2})(?:\)|\s|$)/.exec(line);
    if (!m) continue;
    const secs = m[1].split(':').reduce((a, x) => a * 60 + +x, 0);
    const title = line.replace(m[0], ' ').replace(/^[\s\-–—:|.)]+|[\s\-–—:|]+$/g, '').trim();
    if (secs < (total || Infinity)) out.push({ title: title || fmt(secs, true), start: secs });
  }
  out.sort((a, b) => a.start - b.start);
  if (out.length && out[0].start > 0) out.unshift({ title: t('Начало'), start: 0 });
  return out.filter((c, i) => i === 0 || c.start > out[i - 1].start);
}

function mergeFeed(old, nb) {
  const cur = old.tracks[old.position.track];
  const known = new Set(old.tracks.map((x) => x.guid || x.remote || x.yt));
  const added = nb.tracks.filter((x) => !known.has(x.guid || x.remote || x.yt));
  // keep durations already learned during playback
  const byKey = new Map(old.tracks.map((x) => [x.guid || x.remote || x.yt, x]));
  old.tracks = nb.tracks.map((x) => { const o = byKey.get(x.guid || x.remote || x.yt); return o ? { ...x, duration: o.duration || x.duration, chapters: o.chapters || x.chapters } : x; });
  const idx = cur ? old.tracks.findIndex((x) => (x.guid || x.remote || x.yt) === (cur.guid || cur.remote || cur.yt)) : 0;
  old.position.track = Math.max(0, idx);
  old.duration = old.tracks.reduce((s, x) => s + (x.duration || 0), 0);
  if (!old.edited?.cover && nb.cover && (!old.cover || /^https?:/.test(old.cover))) { old.cover = nb.cover; localizeCover(old); }
  if (!old.edited?.description && nb.description) old.description = nb.description;
  old.lastRefresh = Date.now();
  if (added.length) old.finished = false;
  if (book === old) { offsets = computeOffsets(old); chapters = buildChapters(old); renderChapters(); }
  return added.length;
}

async function refreshFeed(b, manual) {
  try {
    const nb = b.kind === 'podcast' ? await bookFromFeed(b.feedUrl) : b.ytSource?.type !== 'video' ? await bookFromYouTube(b.ytSource.url || b.path) : null;
    if (!nb) return;
    const n = mergeFeed(b, nb);
    persist();
    renderAll();
    if (n) { toast(t('{x}: новых выпусков — {n}', { x: b.title, n })); notify(b.title, t('Новых выпусков: {n}', { n })); } else if (manual) toast(t('Новых выпусков нет'));
  } catch (e) {
    if (manual) toast(t('Не удалось обновить: {x}', { x: e.message }));
  }
}
async function refreshAllFeeds() {
  const every = S('feedRefresh');
  if (every) {
    for (const b of lib.books) {
      if ((b.kind === 'podcast' || (b.kind === 'yt' && b.ytSource?.type !== 'video')) && Date.now() - (b.lastRefresh || 0) > every * 60e3) {
        await refreshFeed(b, false);
      }
    }
  }
  setTimeout(refreshAllFeeds, 30 * 60e3);
}

/* ================= wishlist ================= */

function renderWishlist() {
  const ul = $('#wishList');
  const list = lib.wishlist.slice().sort((a, b) => (a.done ? 1 : 0) - (b.done ? 1 : 0) || b.addedAt - a.addedAt);
  if (!list.length) {
    ul.innerHTML = `<div class="list-empty">${esc(t('Список пуст. Записывайте сюда книги, которые вам посоветовали, — с пометкой, кто именно.'))}</div>`;
    return;
  }
  ul.innerHTML = list.map((w) => {
    const inLib = lib.books.find((b) => normTitle(b.title) === normTitle(w.title));
    return `<li data-id="${w.id}" class="${w.done ? 'done' : ''}">
      <button class="check" data-w="done" title="${esc(t('Отметить'))}">${w.done ? ICON.check : ''}</button>
      <div class="bm"><div class="bmt">${esc(w.title)}${w.author ? ` <span class="muted">— ${esc(w.author)}</span>` : ''}</div>
      ${w.from ? `<div class="bmn">${esc(t('Посоветовал(а): {x}', { x: w.from }))}</div>` : ''}${w.note ? `<div class="bmn">${esc(w.note)}</div>` : ''}</div>
      ${inLib ? `<button class="chip" data-w="open">${esc(t('В библиотеке'))}</button>` : `<button class="chip" data-w="find">${esc(t('Найти в каталоге'))}</button>`}
      <button class="del" data-w="del" title="${esc(t('Удалить'))}">${ICON.x}</button></li>`;
  }).join('');
}
$('#wishForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const title = $('#wTitle').value.trim();
  if (!title) return;
  lib.wishlist.push({ id: uid(), title, author: $('#wAuthor').value.trim(), from: $('#wFrom').value.trim(), note: $('#wNote').value.trim(), addedAt: Date.now() });
  e.target.reset();
  persist();
  renderWishlist();
  $('#wTitle').focus();
});
$('#wishList').addEventListener('click', (e) => {
  const li = e.target.closest('li');
  const w = li && lib.wishlist.find((x) => x.id === li.dataset.id);
  const a = e.target.closest('[data-w]')?.dataset.w;
  if (!w || !a) return;
  if (a === 'done') w.done = !w.done;
  if (a === 'del') lib.wishlist = lib.wishlist.filter((x) => x !== w);
  if (a === 'find') { setView('catalog'); catalogQuery(`${w.title} ${w.author || ''}`.trim()); }
  if (a === 'open') { const b = lib.books.find((x) => normTitle(x.title) === normTitle(w.title)); if (b) { openBook(b, false); showPlayer(); } }
  persist();
  renderWishlist();
});
function addToWishlist(title, author, note) {
  if (lib.wishlist.some((w) => normTitle(w.title) === normTitle(title))) { toast(t('Уже в списке «Хочу послушать»')); return; }
  lib.wishlist.push({ id: uid(), title, author: author || '', from: '', note: note || '', addedAt: Date.now() });
  persist();
  toast(t('Добавлено в «Хочу послушать»'));
}

/* ================= converter (M4B) ================= */

let converting = false;
async function convertToM4b(b) {
  if (converting) { toast(t('Конвертация уже идёт')); return; }
  converting = true;
  $('#convTitle').textContent = b.title;
  $('#convFill').style.width = '0%';
  $('#convPct').textContent = '0%';
  const unsub = api.onConvertProgress((p) => {
    $('#convFill').style.width = p * 100 + '%';
    $('#convPct').textContent = Math.round(p * 100) + '%';
  });
  const ch = buildChapters(b);
  const job = {
    dialogTitle: t('Сохранить как M4B'),
    tracks: b.tracks.map((x) => ({ path: x.path, duration: x.duration })),
    chapters: ch.map((c) => ({ title: c.title, start: c.start })),
    title: b.title, author: b.author, narrator: b.narrator, year: b.year, cover: b.cover,
    defaultDir: b.path.replace(/[\\/][^\\/]+$/, ''),
  };
  $('#convDialog').dataset.sticky = '1';
  const shown = setTimeout(() => openModal('convDialog'), 400);
  try {
    const out = await api.convert(job);
    clearTimeout(shown);
    closeModal('convDialog');
    if (out && out.error) toast(t('Ошибка конвертации: {x}', { x: out.error }));
    else if (out) {
      toast(t('Готово: {x}', { x: out }), { label: t('Добавить в библиотеку'), run: () => addPaths([out]) });
      notify(t('Конвертация завершена'), b.title);
    }
  } finally {
    unsub();
    converting = false;
    clearTimeout(shown);
    closeModal('convDialog');
  }
}
$('#convCancel').addEventListener('click', () => api.convertCancel());

/* ================= chapters by pauses (single-file books) ================= */

function splitByPauses(sil, dur, minPause, minChapter) {
  const cuts = [0];
  for (const s of sil) {
    if (s.end - s.start < minPause) continue;
    const c = Math.max(0, s.end - Math.min(0.4, (s.end - s.start) / 2));
    if (c - cuts.at(-1) >= minChapter && dur - c >= minChapter / 2) cuts.push(c);
  }
  return cuts;
}

let pauseJob = 0;
async function chaptersByPauses(b) {
  const tr = b.tracks[0];
  if (!tr?.path) return;
  const job = ++pauseJob;
  const dur = tr.duration || b.duration || 0;
  $('#pauseTitle').textContent = b.title;
  $('#pauseScan').hidden = false;
  $('#pauseSetup').hidden = true;
  $('#pauseApply').disabled = true;
  $('#pauseFill').style.width = '0%';
  $('#pausePct').textContent = '0%';
  $('#pauseDialog').dataset.sticky = '1';
  openModal('pauseDialog');
  const unsub = api.onSilencesProgress((p) => {
    if (job !== pauseJob) return;
    $('#pauseFill').style.width = p * 100 + '%';
    $('#pausePct').textContent = Math.round(p * 100) + '%';
  });
  let sil;
  try { sil = await api.detectSilences(tr.path, dur); } finally { unsub(); }
  if (job !== pauseJob) return;
  if (!sil || sil.error) {
    closeModal('pauseDialog');
    if (sil?.error && sil.error !== 'cancelled') toast(t('Не удалось найти паузы: {x}', { x: sil.error }));
    return;
  }
  const pmin = $('#pauseMin'), pch = $('#pauseChap');
  /* pick defaults that give a sane chapter length (~10–40 min) */
  pch.value = Math.min(40, Math.max(3, Math.round(dur / 60 / 30)));
  let cuts = [];
  const render = () => {
    $('#pauseMinV').textContent = t('{x} с', { x: (+pmin.value).toLocaleString(LOCALE, { maximumFractionDigits: 1 }) });
    $('#pauseChapV').textContent = t('{x} мин', { x: pch.value });
    cuts = splitByPauses(sil, dur, +pmin.value, +pch.value * 60);
    $('#pauseSum').innerHTML = `<b>${cuts.length}</b> ${esc(plural(cuts.length, PLURALS.chapter[LANG]))} · ${esc(t('пауз найдено: {n}', { n: sil.length }))}`;
    const long = dur >= 3600;
    $('#pauseList').innerHTML = cuts.slice(0, 300).map((c, i) => `<li><span>${fmt(c, long)}</span>${fmt((cuts[i + 1] ?? dur) - c, long)}</li>`).join('');
    $('#pauseApply').disabled = cuts.length < 2;
  };
  pmin.oninput = pch.oninput = render;
  render();
  $('#pauseScan').hidden = true;
  $('#pauseSetup').hidden = false;
  $('#pauseApply').onclick = () => {
    tr.chapters = cuts.map((start, i) => ({ title: t('Глава {n}', { n: i + 1 }), start }));
    b.edited = { ...(b.edited || {}), chapters: true };
    persist();
    if (book === b) { offsets = computeOffsets(b); chapters = buildChapters(b); lastChapterIdx = -1; renderChapters(); updateUI(true); }
    closeModal('pauseDialog');
    toast(t('Глав создано: {n}', { n: cuts.length }));
  };
}
$('#pauseCancel').addEventListener('click', () => { pauseJob++; api.cancelSilences(); closeModal('pauseDialog'); });
