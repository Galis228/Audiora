'use strict';
/* Free catalog: Internet Archive (incl. every LibriVox recording). */

const CLASSICS = {
  uk: [
    ['Тарас Шевченко', 'Шевченко OR Shevchenko'], ['Іван Франко', 'Франко OR Franko'], ['Леся Українка', 'Українка OR Ukrainka'],
    ['Михайло Коцюбинський', 'Коцюбинський OR Kotsiubynsky OR Kotsyubynsky'], ['Іван Нечуй-Левицький', 'Нечуй OR Nechui OR Nechuy'],
    ['Марко Вовчок', 'Вовчок OR Vovchok'], ['Ольга Кобилянська', 'Кобилянська OR Kobylianska'], ['Панас Мирний', 'Мирний OR Myrnyi OR Myrny'],
    ['Іван Котляревський', 'Котляревський OR Kotliarevsky'], ['Григорій Квітка-Основ\'яненко', 'Квітка OR Kvitka'],
    ['Василь Стефаник', 'Стефаник OR Stefanyk'], ['Пантелеймон Куліш', 'Куліш OR Kulish'],
    ['Леонід Глібов', 'Глібов OR Глiбов OR Glibov'], ['Олена Пчілка', 'Пчілка OR Pchilka'], ['Борис Грінченко', 'Грінченко OR Hrinchenko'],
    ['Іван Карпенко-Карий', 'Карпенко OR Karpenko'], ['Олександр Довженко', 'Довженко OR Dovzhenko'], ['Остап Вишня', '"Остап Вишня" OR Vyshnia'],
    ['Валер\'ян Підмогильний', 'Підмогильний OR Pidmohylnyi'], ['Микола Хвильовий', 'Хвильовий OR Khvylovy'],
    ['Володимир Винниченко', 'Винниченко OR Vynnychenko'], ['Іван Багряний', 'Багряний OR Bahrianyi'], ['Улас Самчук', 'Самчук OR Samchuk'],
    ['Михайло Стельмах', 'Стельмах OR Stelmakh'], ['Григір Тютюнник', 'Тютюнник OR Tiutiunnyk'], ['Олесь Гончар', '"Олесь Гончар" OR Honchar'],
    ['Павло Тичина', 'Тичина OR Tychyna'], ['Василь Стус', 'Стус OR Stus'], ['Ліна Костенко', 'Костенко OR Kostenko'],
    ['Всеволод Нестайко', 'Нестайко OR Nestaiko'], ['Українські народні казки', '"народні казки" OR "Ukrainian Folk Tales"'],
  ],
  ru: [
    ['Александр Пушкин', 'Пушкин OR Pushkin'], ['Николай Гоголь', 'Гоголь OR Gogol'], ['Лев Толстой', 'Толстой OR Tolstoy'],
    ['Фёдор Достоевский', 'Достоевский OR Dostoyevsky OR Dostoevsky'], ['Антон Чехов', 'Чехов OR Chekhov'], ['Иван Тургенев', 'Тургенев OR Turgenev'],
    ['Михаил Лермонтов', 'Лермонтов OR Lermontov'], ['Иван Гончаров', 'Гончаров OR Goncharov'], ['Николай Лесков', 'Лесков OR Leskov'],
    ['Иван Бунин', 'Бунин OR Bunin'], ['Александр Куприн', 'Куприн OR Kuprin'], ['Александр Грибоедов', 'Грибоедов OR Griboyedov'],
  ],
  en: [
    ['Jane Austen', 'Austen'], ['Charles Dickens', 'Dickens'], ['Mark Twain', 'Twain'], ['Arthur Conan Doyle', 'Doyle'],
    ['Oscar Wilde', 'Wilde'], ['Jules Verne', 'Verne'], ['H. G. Wells', 'Wells'], ['Lewis Carroll', 'Carroll'],
  ],
};

const cat = { query: '', lang: null, source: null, author: '', authorLabel: '', page: 1, items: [], total: 0, loading: false, inited: false, openGroups: new Set() };

function openCatalog() {
  if (!cat.inited) {
    cat.inited = true;
    cat.lang = S('catalogLang') === 'auto' ? LANG : S('catalogLang');
    cat.source = S('catalogSource');
    // LibriVox has only a handful of Ukrainian recordings; YouTube has thousands
    if (cat.lang === 'uk' && cat.source === 'librivox') cat.source = 'youtube';
    $('#catLang').value = cat.lang;
    $$('#catSource button').forEach((b) => b.classList.toggle('active', b.dataset.src === cat.source));
    renderPresets();
    catalogSearch();
  }
}
function renderPresets() {
  const groups = [['uk', 'Українська класика'], ['ru', 'Русская классика'], ['en', 'English classics']];
  const SHOWN = 12; // long lists fold behind an "N more" chip
  $('#catPresets').innerHTML = groups.map(([l, title]) => {
    const list = CLASSICS[l];
    const open = cat.openGroups.has(l) || list.slice(SHOWN).some(([, q]) => q === cat.author);
    const shown = open ? list : list.slice(0, SHOWN);
    const fold = list.length > SHOWN ? `<button class="chip more" data-fold="${l}">${esc(open ? t('Свернуть') : t('Ещё {n}', { n: list.length - SHOWN }))}</button>` : '';
    return `<div class="preset-group"><b>${esc(t(title))}</b>${shown.map(([name, q]) =>
      `<button class="chip ${cat.author === q ? 'on' : ''}" data-q="${esc(q)}" data-l="${l}" data-name="${esc(name)}">${esc(name)}</button>`).join('')}${fold}</div>`;
  }).join('');
}
$('#catPresets').addEventListener('click', (e) => {
  const f = e.target.closest('[data-fold]');
  if (f) {
    const l = f.dataset.fold;
    if (cat.openGroups.has(l)) cat.openGroups.delete(l); else cat.openGroups.add(l);
    renderPresets();
    return;
  }
  const b = e.target.closest('[data-q]');
  if (!b) return;
  if (cat.author === b.dataset.q) { cat.author = ''; cat.authorLabel = ''; } else {
    cat.author = b.dataset.q;
    cat.authorLabel = b.dataset.name;
    // many classics are outside LibriVox; Ukrainian ones are mostly on YouTube
    if (cat.source === 'librivox') cat.source = b.dataset.l === 'uk' ? 'youtube' : 'archive';
    $$('#catSource button').forEach((x) => x.classList.toggle('active', x.dataset.src === cat.source));
  }
  cat.query = '';
  $('#catSearch').value = '';
  renderPresets();
  catalogSearch();
});
$('#catSource').addEventListener('click', (e) => {
  const b = e.target.closest('[data-src]');
  if (!b) return;
  cat.source = b.dataset.src;
  $$('#catSource button').forEach((x) => x.classList.toggle('active', x === b));
  catalogSearch();
});
$('#catLang').addEventListener('change', (e) => {
  cat.lang = e.target.value;
  if (cat.lang === 'uk' && cat.source === 'librivox') {
    cat.source = 'youtube';
    $$('#catSource button').forEach((x) => x.classList.toggle('active', x.dataset.src === 'youtube'));
  }
  catalogSearch();
});
$('#catSearch').addEventListener('keydown', (e) => { if (e.key === 'Enter') catalogQuery(e.target.value.trim()); });
$('#catGo').addEventListener('click', () => catalogQuery($('#catSearch').value.trim()));
$('#catMore').addEventListener('click', () => { cat.page++; catalogSearch(true); });

function catalogQuery(q) {
  cat.inited || openCatalog();
  cat.query = q;
  cat.author = '';
  $('#catSearch').value = q;
  renderPresets();
  catalogSearch();
}

let catReq = 0;
async function catalogSearch(more = false) {
  if (!more) { cat.page = 1; cat.items = []; $('#catGrid').innerHTML = ''; }
  const req = ++catReq;
  cat.loading = true;
  $('#catStatus').innerHTML = `<span class="spinner"></span> ${esc(t('Поиск…'))}`;
  $('#catMore').hidden = true;
  const r = cat.source === 'youtube' ? await youtubeSearch()
    : await api.catalog.search({ query: cat.query, lang: cat.lang, source: cat.source, page: cat.page, author: cat.author });
  if (req !== catReq) return;
  cat.loading = false;
  if (!r || r.error) {
    const offline = /ERR_(INTERNET|NAME|TUNNEL|CONNECTION|ADDRESS|NETWORK|PROXY|TIMED_OUT)|ENOTFOUND|ECONN|ETIMEDOUT|fetch failed/i.test(r?.error || '');
    $('#catStatus').innerHTML = `<div class="empty-note"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M2 8.5a15 15 0 0 1 20 0M5.5 12a10 10 0 0 1 13 0M9 15.5a5 5 0 0 1 6 0"/><circle cx="12" cy="19" r="1" fill="currentColor"/>${offline ? '<path d="M3 3l18 18"/>' : ''}</svg>
      <b>${esc(offline ? t('Нет связи с каталогом') : t('Каталог не ответил'))}</b>
      <span>${esc(offline ? t('Проверьте подключение к интернету и попробуйте ещё раз. Книги из вашей библиотеки работают без сети.') : t('Сервер LibriVox или Internet Archive сейчас недоступен. Попробуйте чуть позже.'))}</span>
      <button class="btn sm" id="catRetry">${esc(t('Попробовать снова'))}</button><small>${esc(r?.error || '')}</small></div>`;
    $('#catRetry').onclick = () => catalogSearch(more);
    if (!more) $('#catGrid').innerHTML = '';
    return;
  }
  cat.items = cat.items.concat(r.items);
  cat.total = r.total;
  $('#catStatus').textContent = cat.items.length
    ? t('Найдено: {n}', { n: r.total.toLocaleString(LOCALE) }) + (cat.authorLabel && cat.author ? ' · ' + cat.authorLabel : '')
    : t('Ничего не найдено. Попробуйте другой язык, «Весь Internet Archive» или другое написание (например, латиницей).');
  $('#catMore').hidden = cat.items.length >= r.total;
  renderCatalog();
}

const YT_DEFAULT_QUERY = { uk: 'українська література', ru: 'классика', en: 'classic' };
async function youtubeSearch() {
  const query = cat.query || (cat.author && cat.authorLabel) || YT_DEFAULT_QUERY[cat.lang] || 'classic';
  const r = await api.yt.search({ query, lang: cat.lang });
  if (!r || r.error) return r;
  const items = r.map((v) => ({
    ...v, yt: true, cover: v.thumb,
    runtime: v.kind === 'playlist' ? (v.count ? pl(v.count, 'chapter') : '') : v.duration ? fmtLong(v.duration) : '',
  }));
  return { items, total: items.length };
}
const ytBookId = (it) => 'yt-' + hashId(it.kind + it.id);

function renderCatalog() {
  const grid = $('#catGrid');
  grid.innerHTML = cat.items.map((it, i) => {
    const inLib = lib.books.some((b) => (it.yt ? b.id === ytBookId(it) : b.catalogId === it.id));
    return `<button class="card" data-i="${i}"><div class="cover" data-cov="${i}"></div>
      ${inLib ? `<span class="badge done">✓ ${esc(t('В библиотеке'))}</span>` : it.runtime ? `<span class="badge">${esc(it.runtime)}</span>` : ''}
      <div class="t">${esc(it.title)}</div><div class="a">${esc(it.author || '')}</div></button>`;
  }).join('');
  grid.querySelectorAll('[data-cov]').forEach((el) => {
    const it = cat.items[+el.dataset.cov];
    paintCover(el, { title: it.title });
    covObserver.observe(el);
  });
}

/* Covers load lazily and fall back: archive.org's image service is slow or
   unreachable on some networks, so try it, then Google Books, and keep the
   generated cover if both fail. */
const covCache = new Map(); // key -> url | '' (none)
function loadImage(url, ms = 9000) {
  return new Promise((res) => {
    if (!url) return res(false);
    const img = new Image();
    const tm = setTimeout(() => { img.src = ''; res(false); }, ms);
    img.onload = () => { clearTimeout(tm); res(img.naturalWidth > 2); };
    img.onerror = () => { clearTimeout(tm); res(false); };
    img.src = url;
  });
}
async function findCover(it) {
  const key = (it.yt ? 'yt:' : 'ia:') + it.id;
  if (covCache.has(key)) return covCache.get(key);
  const p = (async () => {
    if (await loadImage(it.cover)) return it.cover;
    if (!it.yt && it.id) {
      const alt = `https://archive.org/download/${encodeURIComponent(it.id)}/__ia_thumb.jpg`;
      if (await loadImage(alt)) return alt;
    }
    if (it.title && !it.yt) {
      const r = await api.metaSearch({ title: it.title.replace(/\s*[([].*$/, ''), author: it.author || '' }).catch(() => null);
      const x = Array.isArray(r) && r.find((i) => i.thumb);
      if (x && await loadImage(x.thumb)) return x.thumb;
    }
    return '';
  })();
  covCache.set(key, p);
  const url = await p;
  covCache.set(key, url);
  return url;
}
const covObserver = new IntersectionObserver((entries) => {
  for (const e of entries) {
    if (!e.isIntersecting) continue;
    covObserver.unobserve(e.target);
    const it = cat.items[+e.target.dataset.cov];
    if (!it) continue;
    const el = e.target;
    findCover(it).then((url) => {
      if (url && el.isConnected && cat.items[+el.dataset.cov] === it) { it.cover = url; paintCover(el, { cover: url }); }
    });
  }
}, { rootMargin: '300px' });
$('#catGrid').addEventListener('click', (e) => {
  const c = e.target.closest('[data-i]');
  if (!c) return;
  const it = cat.items[+c.dataset.i];
  if (!it.yt) return openCatalogItem(it);
  const have = lib.books.find((b) => b.id === ytBookId(it));
  if (have) { openBook(have, true); showPlayer(); return; }
  // same flow as "Add by link": progress in the dialog, then the book is in the library
  $('#urlInput').value = it.url;
  $('#urlStatus').textContent = '';
  $('#urlChoice').hidden = true;
  openModal('urlDialog');
  addFromUrl(it.url, true);
});

let catItem = null;
async function openCatalogItem(it) {
  catItem = { ...it, tracks: null };
  paintCover($('#ciCover'), { title: it.title });
  findCover(it).then((url) => { if (url && catItem && catItem.id === it.id) paintCover($('#ciCover'), { cover: url }); });
  $('#ciTitle').textContent = it.title;
  $('#ciAuthor').textContent = [it.author, it.language].filter(Boolean).join(' · ');
  $('#ciDesc').textContent = it.description || '';
  $('#ciTracks').innerHTML = `<div class="list-empty"><span class="spinner"></span></div>`;
  $('#ciDownload').disabled = true;
  $('#ciStream').disabled = true;
  $('#ciLink').onclick = () => api.openExternal(`https://archive.org/details/${encodeURIComponent(it.id)}`);
  openModal('catItem');
  const r = await api.catalog.item(it.id);
  if (catItem?.id !== it.id) return;
  if (!r || r.error || !r.tracks.length) {
    $('#ciTracks').innerHTML = `<div class="list-empty">${esc(r?.error ? t('Ошибка: {x}', { x: r.error }) : t('В этой записи нет файлов MP3.'))}</div>`;
    return;
  }
  catItem = { ...it, ...r };
  if (r.description) $('#ciDesc').textContent = r.description;
  const total = r.tracks.reduce((s, x) => s + x.duration, 0);
  const size = r.tracks.reduce((s, x) => s + x.size, 0);
  $('#ciMeta').textContent = [pl(r.tracks.length, 'chapter'), total && fmtLong(total), size && `${(size / 1048576).toFixed(0)} MB`].filter(Boolean).join(' · ');
  $('#ciTracks').innerHTML = r.tracks.map((x, i) => `<li><span class="ln">${i + 1}</span><span class="lt">${esc(x.title)}</span><span class="ld">${x.duration ? fmt(x.duration) : ''}</span></li>`).join('');
  $('#ciDownload').disabled = false;
  $('#ciStream').disabled = false;
}
$('#ciClose').addEventListener('click', () => closeModal('catItem'));
$('#ciWish').addEventListener('click', () => { if (catItem) addToWishlist(catItem.title, catItem.author, 'archive.org/details/' + catItem.id); });
$('#ciStream').addEventListener('click', () => {
  const it = catItem;
  if (!it?.tracks) return;
  const id = 'ia-' + hashId(it.id);
  let b = lib.books.find((x) => x.id === id);
  if (!b) {
    b = normalizeBook({
      id, kind: 'online', catalogId: it.id, path: `https://archive.org/details/${it.id}`, title: it.title, author: it.author, description: it.description || '',
      cover: it.cover, tracks: it.tracks.map((x) => ({ remote: x.url, title: x.title, duration: x.duration })),
      duration: it.tracks.reduce((s, x) => s + x.duration, 0), position: { track: 0, time: 0 }, bookmarks: [], addedAt: Date.now(),
    });
    lib.books.push(b);
    localizeCover(b);
    stats().flags.catalog = true;
  }
  closeModal('catItem');
  openBook(b, true);
  showPlayer();
});

const downloads = new Map();
$('#ciDownload').addEventListener('click', async () => {
  const it = catItem;
  if (!it?.tracks || downloads.has(it.id)) return;
  closeModal('catItem');
  downloads.set(it.id, { title: it.title, done: 0, total: 1, file: 0, files: it.tracks.length });
  renderDownloads();
  const dir = await api.catalog.download({ id: it.id, title: it.title, author: it.author, tracks: it.tracks, cover: it.cover, libraryDir: S('libraryDir') });
  downloads.delete(it.id);
  renderDownloads();
  if (!dir || dir.error) {
    if (dir?.error !== 'cancelled') toast(t('Не удалось скачать «{x}»: {e}', { x: it.title, e: dir?.error || '' }));
    return;
  }
  stats().flags.catalog = true;
  const added = await addPaths([dir], { quiet: true });
  added.forEach((b) => { b.catalogId = it.id; if (!b.description && it.description) b.description = it.description; });
  persist();
  toast(t('Скачано: {x}', { x: it.title }), added[0] ? { label: t('Слушать'), run: () => { openBook(added[0], true); showPlayer(); } } : null);
  notify(t('Скачивание завершено'), it.title);
  if (view === 'catalog') renderCatalog();
});
api.catalog.onProgress((p) => {
  const d = downloads.get(p.id);
  if (!d) return;
  Object.assign(d, p);
  renderDownloads();
});
function renderDownloads() {
  const box = $('#downloads');
  box.hidden = !downloads.size;
  box.innerHTML = [...downloads].map(([id, d]) => `<div class="dl"><div class="dl-t">${esc(d.title)} <small>${d.file}/${d.files}</small></div>
    <div class="mini"><div style="width:${(d.done / Math.max(1, d.total)) * 100}%"></div></div>
    <button class="del" data-cancel="${esc(id)}" title="${esc(t('Отменить'))}">${ICON.x}</button></div>`).join('');
}
$('#downloads').addEventListener('click', (e) => {
  const c = e.target.closest('[data-cancel]');
  if (c) api.catalog.cancel(c.dataset.cancel);
});
