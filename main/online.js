'use strict';
// Network features: free catalog (Internet Archive incl. all LibriVox recordings),
// podcasts (RSS), covers & descriptions (Google Books), downloads.
const { net } = require('electron');
const path = require('path');
const fs = require('fs');
const fsp = require('fs/promises');
const crypto = require('crypto');
const { Readable } = require('stream');
const { pipeline } = require('stream/promises');
const { XMLParser } = require('fast-xml-parser');

const UA = 'Audiora (audiobook player; +https://github.com/Galis228/Audiora)';

async function getText(url, opts = {}) {
  const r = await net.fetch(url, { headers: { 'User-Agent': UA, ...(opts.headers || {}) } });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.text();
}
async function getJSON(url) {
  return JSON.parse(await getText(url, { headers: { Accept: 'application/json' } }));
}

const safeName = (s) => String(s || 'Book').replace(/[<>:"/\\|?*\x00-\x1f]/g, '').replace(/\s+/g, ' ').trim().slice(0, 120) || 'Book';
const hash = (s) => crypto.createHash('sha1').update(String(s)).digest('hex').slice(0, 16);
const asArray = (v) => (v == null ? [] : Array.isArray(v) ? v : [v]);
const text = (v) => (v == null ? '' : typeof v === 'object' ? String(v['#text'] ?? '') : String(v)).trim();

/* ---------- Internet Archive / LibriVox catalog ---------- */

// Many Ukrainian recordings on the Archive have no language tag at all: the
// Ukrainian spelling "аудіокнига" (Russian: "аудиокнига") or "українською" in
// the title, subjects or description marks them reliably.
const UK_MARKERS = 'title:(аудіокнига OR аудіокниги OR аудіоказка OR українською) OR subject:(аудіокнига OR аудіокниги OR українською OR "українська література")'
  + ' OR description:(аудіокнига OR аудіокниги OR "українською мовою" OR "слухаємо українське")';
const LANG_QUERY = {
  uk: `(language:(Ukrainian OR ukr OR uk OR українська OR Українська) OR ${UK_MARKERS})`,
  ru: 'language:(Russian OR rus OR "русский")',
  en: 'language:(English OR eng)',
};
const AUDIOBOOK_QUERY = '(collection:(librivoxaudio OR audio_bookspoetry OR audioboo_ru OR hifidelity_audiobooks)'
  + ' OR subject:(audiobook OR audiobooks OR аудиокнига OR аудиокниги OR аудіокнига OR аудіокниги OR оповідання OR казки OR поезія OR вірші OR роман)'
  + ' OR title:(audiobook OR аудиокнига OR аудіокнига OR аудіокниги))';

function catalogQuery({ query = '', lang = '', source = 'librivox', author = '' }) {
  const parts = ['mediatype:audio'];
  parts.push(source === 'librivox' ? 'collection:librivoxaudio' : AUDIOBOOK_QUERY);
  if (query.trim()) {
    const q = query.trim().replace(/[()"]/g, ' ');
    parts.push(`(title:(${q}) OR creator:(${q}))`);
  }
  // authors are often only in the title ("Олександр Довженко. Зачарована Десна")
  if (author) parts.push(`(creator:(${author}) OR title:(${author}))`);
  if (LANG_QUERY[lang]) parts.push(LANG_QUERY[lang]);
  return parts.join(' AND ');
}

async function catalogSearch({ query = '', lang = '', source = 'librivox', page = 1, author = '' }) {
  const q = catalogQuery({ query, lang, source, author });
  const params = new URLSearchParams({ q, rows: '40', page: String(page), output: 'json', 'sort[]': 'downloads desc' });
  for (const f of ['identifier', 'title', 'creator', 'language', 'downloads', 'runtime', 'description']) params.append('fl[]', f);
  const data = await getJSON('https://archive.org/advancedsearch.php?' + params);
  const docs = data.response?.docs || [];
  return {
    total: data.response?.numFound || 0,
    items: docs.map((d) => ({
      id: d.identifier,
      title: asArray(d.title)[0] || d.identifier,
      author: asArray(d.creator).join(', '),
      language: asArray(d.language).join(', '),
      downloads: d.downloads || 0,
      runtime: asArray(d.runtime)[0] || '',
      description: String(asArray(d.description)[0] || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 400),
      cover: `https://archive.org/services/img/${encodeURIComponent(d.identifier)}`,
    })),
  };
}

function parseLength(v) {
  if (!v) return 0;
  if (/^\d+(\.\d+)?$/.test(v)) return parseFloat(v);
  return String(v).split(':').reduce((s, x) => s * 60 + parseFloat(x || 0), 0);
}

async function catalogItem(id) {
  const meta = await getJSON(`https://archive.org/metadata/${encodeURIComponent(id)}`);
  const files = (meta.files || []).filter((f) => /\.mp3$/i.test(f.name));
  // prefer the higher-quality set (VBR / 128) when both 64kb and regular copies exist
  const hq = files.filter((f) => !/_64kb\.mp3$/i.test(f.name));
  const chosen = (hq.length ? hq : files).slice();
  const coll = new Intl.Collator('en', { numeric: true });
  chosen.sort((a, b) => (parseInt(a.track, 10) || 0) - (parseInt(b.track, 10) || 0) || coll.compare(a.name, b.name));
  const unique = [];
  const seen = new Set();
  for (const f of chosen) {
    const key = f.name.replace(/_64kb(?=\.mp3$)/i, '');
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(f);
  }
  const m = meta.metadata || {};
  return {
    id,
    title: asArray(m.title)[0] || id,
    author: asArray(m.creator).join(', '),
    description: String(asArray(m.description)[0] || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(),
    language: asArray(m.language).join(', '),
    cover: `https://archive.org/services/img/${encodeURIComponent(id)}`,
    tracks: unique.map((f) => ({
      title: f.title || path.parse(f.name).name,
      url: `https://archive.org/download/${encodeURIComponent(id)}/${f.name.split('/').map(encodeURIComponent).join('/')}`,
      name: path.basename(f.name),
      duration: parseLength(f.length),
      size: parseInt(f.size, 10) || 0,
    })),
  };
}

/* ---------- downloads ---------- */

const downloads = new Map(); // id -> {cancel}

async function downloadFile(url, dest, onBytes, signal) {
  const r = await net.fetch(url, { headers: { 'User-Agent': UA } });
  if (!r.ok || !r.body) throw new Error(`HTTP ${r.status}`);
  const tmp = dest + '.part';
  const body = Readable.fromWeb(r.body);
  body.on('data', (c) => onBytes(c.length));
  if (signal) signal.addEventListener('abort', () => body.destroy(new Error('cancelled')));
  await pipeline(body, fs.createWriteStream(tmp));
  await fsp.rename(tmp, dest);
}

async function downloadBook({ id, title, author, tracks, cover, libraryDir }, send) {
  const folderName = safeName(author ? `${author.split(',')[0]} - ${title}` : title);
  const dir = path.join(libraryDir, folderName);
  await fsp.mkdir(dir, { recursive: true });
  const ac = new AbortController();
  downloads.set(id, ac);
  const total = tracks.reduce((s, t) => s + (t.size || 0), 0);
  let done = 0;
  try {
    if (cover) {
      try { await downloadFile(cover, path.join(dir, 'cover.jpg'), () => {}, ac.signal); } catch { /* optional */ }
    }
    const pad = String(tracks.length).length;
    for (let i = 0; i < tracks.length; i++) {
      const t = tracks[i];
      const ext = path.extname(t.name || '') || '.mp3';
      const dest = path.join(dir, `${String(i + 1).padStart(Math.max(2, pad), '0')} ${safeName(t.title).slice(0, 80)}${ext}`);
      if (fs.existsSync(dest)) { done += t.size || 0; continue; }
      send('download:progress', { id, file: i + 1, files: tracks.length, done, total });
      let last = 0;
      await downloadFile(t.url, dest, (n) => {
        done += n;
        if (Date.now() - last > 300) { last = Date.now(); send('download:progress', { id, file: i + 1, files: tracks.length, done, total }); }
      }, ac.signal);
    }
    send('download:progress', { id, file: tracks.length, files: tracks.length, done: total, total, finished: true });
    return dir;
  } finally {
    downloads.delete(id);
  }
}
function cancelDownload(id) { downloads.get(id)?.abort(); }

/* ---------- podcasts (RSS) ---------- */

const xml = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@', textNodeName: '#text', parseTagValue: false });

async function fetchFeed(url) {
  const doc = xml.parse(await getText(url));
  const ch = doc.rss?.channel || doc.feed;
  if (!ch) throw new Error('not a podcast feed');
  const items = asArray(ch.item || ch.entry);
  const episodes = items.map((it) => {
    const enc = asArray(it.enclosure)[0] || asArray(it.link).find((l) => l?.['@rel'] === 'enclosure');
    const u = enc?.['@url'] || enc?.['@href'];
    if (!u) return null;
    return {
      title: text(it.title) || 'Episode',
      url: u,
      duration: parseLength(text(it['itunes:duration'])),
      date: Date.parse(text(it.pubDate || it.published || it.updated)) || 0,
      guid: text(it.guid) || u,
      description: text(it['itunes:summary'] || it.description).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 500),
    };
  }).filter(Boolean);
  episodes.sort((a, b) => a.date - b.date);
  const img = ch['itunes:image']?.['@href'] || text(ch.image?.url) || ch.image?.['@href'] || '';
  return {
    id: 'pod-' + hash(url),
    feedUrl: url,
    title: text(ch.title) || url,
    author: text(ch['itunes:author'] || ch.author?.name || ch.managingEditor),
    description: text(ch.description || ch.subtitle).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(),
    cover: img,
    episodes,
  };
}

/* ---------- covers & descriptions (Google Books) ---------- */

async function searchMeta({ title, author }) {
  const q = [title && `intitle:${title}`, author && `inauthor:${author.split(',')[0]}`].filter(Boolean).join('+');
  const data = await getJSON(`https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(q)}&maxResults=16&printType=books`);
  let items = data.items || [];
  if (!items.length && author) {
    const d2 = await getJSON(`https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(title)}&maxResults=16&printType=books`);
    items = d2.items || [];
  }
  return items.map((v) => {
    const i = v.volumeInfo || {};
    const thumb = i.imageLinks?.thumbnail || i.imageLinks?.smallThumbnail || '';
    return {
      title: i.title || '',
      author: (i.authors || []).join(', '),
      year: (i.publishedDate || '').slice(0, 4),
      description: (i.description || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(),
      thumb: thumb.replace(/^http:/, 'https:'),
      cover: thumb ? thumb.replace(/^http:/, 'https:').replace(/&edge=curl/, '').replace(/zoom=\d/, 'zoom=0') : '',
      language: i.language || '',
    };
  });
}

async function fetchBuffer(url) {
  const r = await net.fetch(url, { headers: { 'User-Agent': UA } });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return Buffer.from(await r.arrayBuffer());
}

module.exports = { catalogQuery, getText, getJSON, catalogSearch, catalogItem, downloadBook, cancelDownload, fetchFeed, searchMeta, fetchBuffer, safeName, hash };

