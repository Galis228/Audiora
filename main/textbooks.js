'use strict';
// Text books (EPUB, FB2, TXT): parsing into chapters/paragraphs for
// text-to-speech playback and for the "text next to audio" panel.
const path = require('path');
const fsp = require('fs/promises');
const yauzl = require('yauzl');
const { XMLParser } = require('fast-xml-parser');

const TEXT_EXT = new Set(['.epub', '.fb2', '.txt']);

/* ---------- helpers ---------- */

function decode(buf) {
  // BOMs
  if (buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) return buf.subarray(3).toString('utf8');
  if (buf[0] === 0xff && buf[1] === 0xfe) return new TextDecoder('utf-16le').decode(buf.subarray(2));
  if (buf[0] === 0xfe && buf[1] === 0xff) return new TextDecoder('utf-16be').decode(buf.subarray(2));
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { /* not utf-8 */ }
  return new TextDecoder('windows-1251').decode(buf);
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', mdash: '—', ndash: '–', hellip: '…', laquo: '«', raquo: '»', bdquo: '„', ldquo: '“', rdquo: '”', lsquo: '‘', rsquo: '’', shy: '' };
function unescape(s) {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
    if (e[0] === '#') {
      const code = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      try { return String.fromCodePoint(code); } catch { return ''; }
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

const clean = (s) => unescape(s.replace(/<[^>]+>/g, '')).replace(/[ \t \r\n]+/g, ' ').trim();

// HTML → paragraphs, keeping headings as chapter titles.
function htmlBlocks(html) {
  const body = (/<body[^>]*>([\s\S]*)<\/body>/i.exec(html) || [, html])[1]
    .replace(/<(script|style|head)[\s\S]*?<\/\1>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n');
  const blocks = [];
  const re = /<(h[1-6]|p|div|li|blockquote|pre|dd|dt|td)\b[^>]*>([\s\S]*?)<\/\1>/gi;
  let m;
  let any = false;
  while ((m = re.exec(body))) {
    any = true;
    const inner = m[2];
    if (/<(p|div|h[1-6])\b/i.test(inner)) { // nested blocks – parse inner separately
      blocks.push(...htmlBlocks(inner));
      continue;
    }
    const t = clean(inner);
    if (t) blocks.push({ heading: /^h/i.test(m[1]), text: t });
  }
  if (!any) {
    for (const line of clean(body.replace(/\n/g, ' ')).split(' ')) if (line.trim()) blocks.push({ text: line.trim() });
  }
  return blocks;
}

/* ---------- zip ---------- */

function openZip(file) {
  return new Promise((res, rej) => yauzl.open(file, { lazyEntries: true, autoClose: false }, (e, z) => (e ? rej(e) : res(z))));
}
async function zipEntries(zip) {
  const entries = new Map();
  await new Promise((res, rej) => {
    zip.on('entry', (e) => { entries.set(e.fileName, e); zip.readEntry(); });
    zip.on('end', res);
    zip.on('error', rej);
    zip.readEntry();
  });
  return entries;
}
function readEntry(zip, entry, limit = 64 * 1024 * 1024) {
  return new Promise((res, rej) => {
    if (entry.uncompressedSize > limit) { rej(new Error('entry too large')); return; }
    zip.openReadStream(entry, (e, s) => {
      if (e) { rej(e); return; }
      const chunks = [];
      s.on('data', (c) => chunks.push(c));
      s.on('end', () => res(Buffer.concat(chunks)));
      s.on('error', rej);
    });
  });
}

/* ---------- EPUB ---------- */

const xml = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@', removeNSPrefix: true, textNodeName: '#text', parseTagValue: false });
const arr = (v) => (v == null ? [] : Array.isArray(v) ? v : [v]);
const txt = (v) => (v == null ? '' : typeof v === 'object' ? String(v['#text'] ?? '') : String(v)).trim();

async function parseEpub(file) {
  const zip = await openZip(file);
  try {
    const entries = await zipEntries(zip);
    const get = async (name) => {
      const e = entries.get(name) || entries.get(decodeURIComponent(name));
      return e ? readEntry(zip, e) : null;
    };
    const container = xml.parse((await get('META-INF/container.xml'))?.toString('utf8') || '');
    const opfPath = arr(container.container?.rootfiles?.rootfile)[0]?.['@full-path'];
    if (!opfPath) throw new Error('invalid epub');
    const base = path.posix.dirname(opfPath);
    const resolve = (href) => path.posix.normalize(path.posix.join(base === '.' ? '' : base, href.split('#')[0]));
    const opf = xml.parse((await get(opfPath)).toString('utf8')).package;
    const meta = opf.metadata || {};
    const manifest = new Map(arr(opf.manifest?.item).map((i) => [i['@id'], i]));
    const spine = arr(opf.spine?.itemref).map((r) => manifest.get(r['@idref'])).filter(Boolean);

    // chapter titles from the table of contents (nav.xhtml or toc.ncx)
    const tocTitles = new Map();
    const navItem = [...manifest.values()].find((i) => /\bnav\b/.test(i['@properties'] || ''));
    const ncxItem = manifest.get(opf.spine?.['@toc']) || [...manifest.values()].find((i) => /ncx/.test(i['@media-type'] || ''));
    if (ncxItem) {
      try {
        const ncx = xml.parse((await get(resolve(ncxItem['@href']))).toString('utf8'));
        const walk = (points) => arr(points).forEach((p) => {
          const href = resolve(p.content?.['@src'] || '');
          if (!tocTitles.has(href)) tocTitles.set(href, txt(p.navLabel?.text));
          walk(p.navPoint);
        });
        walk(ncx.ncx?.navMap?.navPoint);
      } catch { /* ignore */ }
    } else if (navItem) {
      try {
        const html = (await get(resolve(navItem['@href']))).toString('utf8');
        const re = /<a[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
        let m;
        while ((m = re.exec(html))) {
          const href = resolve(path.posix.join(path.posix.dirname(navItem['@href']), m[1]));
          if (!tocTitles.has(href)) tocTitles.set(href, clean(m[2]));
        }
      } catch { /* ignore */ }
    }

    const chapters = [];
    for (const item of spine) {
      if (!/html|xml/.test(item['@media-type'] || '')) continue;
      const href = resolve(item['@href']);
      const buf = await get(href);
      if (!buf) continue;
      const blocks = htmlBlocks(decode(buf));
      const heading = blocks.find((b) => b.heading)?.text;
      const paras = blocks.filter((b) => !(b.heading && b.text === heading)).map((b) => b.text).filter((t) => t.length > 0);
      if (!paras.length) continue;
      const title = tocTitles.get(href) || heading || '';
      // very short spine items (title pages, separators) are merged into the next chapter
      if (paras.join(' ').length < 120 && chapters.length && !tocTitles.has(href)) {
        chapters[chapters.length - 1].paras.push(...paras);
        continue;
      }
      chapters.push({ title, paras });
    }

    let cover = null;
    const coverItem = [...manifest.values()].find((i) => /cover-image/.test(i['@properties'] || ''))
      || manifest.get(arr(meta.meta).find((m) => m['@name'] === 'cover')?.['@content'])
      || [...manifest.values()].find((i) => /image/.test(i['@media-type'] || '') && /cover/i.test(i['@id'] + i['@href']));
    if (coverItem) { try { cover = await get(resolve(coverItem['@href'])); } catch { /* ignore */ } }

    return {
      title: txt(arr(meta.title)[0]) || path.parse(file).name,
      author: arr(meta.creator).map(txt).filter(Boolean).join(', '),
      language: txt(arr(meta.language)[0]),
      description: clean(txt(arr(meta.description)[0])),
      chapters,
      cover,
    };
  } finally {
    zip.close();
  }
}

/* ---------- FB2 ---------- */

async function parseFb2(file, bufIn) {
  let raw = bufIn || await fsp.readFile(file);
  let src = raw.toString('latin1');
  const enc = /encoding="([^"]+)"/i.exec(src.slice(0, 200));
  src = enc && /1251/.test(enc[1]) ? new TextDecoder('windows-1251').decode(raw) : decode(raw);
  raw = null;
  const info = /<title-info>([\s\S]*?)<\/title-info>/i.exec(src)?.[1] || '';
  const title = clean(/<book-title>([\s\S]*?)<\/book-title>/i.exec(info)?.[1] || '') || path.parse(file).name;
  const authors = [...info.matchAll(/<author>([\s\S]*?)<\/author>/gi)].map((m) => {
    const f = (t) => clean(new RegExp(`<${t}>([\\s\\S]*?)</${t}>`, 'i').exec(m[1])?.[1] || '');
    return [f('first-name'), f('middle-name'), f('last-name')].filter(Boolean).join(' ') || f('nickname');
  }).filter(Boolean);
  const annotation = clean(/<annotation>([\s\S]*?)<\/annotation>/i.exec(info)?.[1] || '');
  const lang = clean(/<lang>([\s\S]*?)<\/lang>/i.exec(info)?.[1] || '');

  // body (skip notes bodies)
  const bodies = [...src.matchAll(/<body(\s[^>]*)?>([\s\S]*?)<\/body>/gi)].filter((m) => !/name="notes"|name="comments"/i.test(m[1] || ''));
  const chapters = [];
  for (const b of bodies) {
    const content = b[2];
    // split on top-level-ish sections that carry a title
    const parts = content.split(/<section[^>]*>/i);
    let cur = null;
    for (const part of parts) {
      const t = /<title>([\s\S]*?)<\/title>/i.exec(part);
      const paras = [...part.replace(/<title>[\s\S]*?<\/title>/i, '').matchAll(/<(p|v|subtitle|text-author)>([\s\S]*?)<\/\1>/gi)].map((m) => clean(m[2])).filter(Boolean);
      if (t) {
        cur = { title: clean(t[1].replace(/<\/p>\s*<p>/gi, '. ')), paras };
        chapters.push(cur);
      } else if (paras.length) {
        if (!cur) { cur = { title: '', paras: [] }; chapters.push(cur); }
        cur.paras.push(...paras);
      }
    }
  }
  const filtered = chapters.filter((c) => c.paras.length);

  let cover = null;
  const coverHref = /<coverpage>[\s\S]*?href="#([^"]+)"/i.exec(info)?.[1];
  if (coverHref) {
    const bin = new RegExp(`<binary[^>]*id="${coverHref.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"[^>]*>([\\s\\S]*?)</binary>`, 'i').exec(src);
    if (bin) cover = Buffer.from(bin[1].replace(/\s+/g, ''), 'base64');
  }
  return { title, author: authors.join(', '), language: lang, description: annotation, chapters: filtered, cover };
}

/* ---------- TXT ---------- */

const CHAPTER_RE = /^\s*(глава|розділ|часть|частина|chapter|part|книга|пролог|эпилог|епілог|prologue|epilogue)(?=[\s.:,]|$).{0,80}$|^\s*([IVXLC]+|\d{1,3})\.?\s*$/iu;

async function parseTxt(file) {
  const text = decode(await fsp.readFile(file)).replace(/\r\n?/g, '\n');
  const lines = text.split('\n');
  // paragraphs: blank-line separated, or one per line for "one paragraph per line" files
  const blankRatio = lines.filter((l) => !l.trim()).length / Math.max(1, lines.length);
  const paras = [];
  if (blankRatio > 0.2) {
    let buf = [];
    for (const l of lines) {
      if (!l.trim()) { if (buf.length) { paras.push(buf.join(' ').replace(/\s+/g, ' ').trim()); buf = []; } } else buf.push(l.trim());
    }
    if (buf.length) paras.push(buf.join(' ').replace(/\s+/g, ' ').trim());
  } else {
    for (const l of lines) if (l.trim()) paras.push(l.trim());
  }
  const chapters = [];
  let cur = { title: '', paras: [] };
  for (const p of paras) {
    if (p.length < 90 && CHAPTER_RE.test(p)) {
      if (cur.paras.length || cur.title) chapters.push(cur);
      cur = { title: p, paras: [] };
    } else cur.paras.push(p);
  }
  if (cur.paras.length) chapters.push(cur);
  // huge chapterless texts: split into parts of ~4000 words so navigation stays useful
  const out = [];
  for (const c of chapters.filter((x) => x.paras.length)) {
    const words = c.paras.join(' ').split(/\s+/).length;
    if (words < 12000) { out.push(c); continue; }
    let part = { title: c.title, paras: [] };
    let w = 0;
    let n = 1;
    for (const p of c.paras) {
      part.paras.push(p);
      w += p.split(/\s+/).length;
      if (w > 4000) { out.push(part); n++; part = { title: `${c.title ? c.title + ' — ' : ''}#${n}`, paras: [] }; w = 0; }
    }
    if (part.paras.length) out.push(part);
  }
  const name = path.parse(file).name;
  const m = name.match(/^(.+?)\s+[-–—]\s+(.+)$/);
  return { title: m ? m[2] : name, author: m ? m[1] : '', language: '', description: '', chapters: out, cover: null };
}

/* ---------- public ---------- */

async function parseTextBook(file) {
  const ext = path.extname(file).toLowerCase();
  let book;
  if (ext === '.epub') book = await parseEpub(file);
  else if (ext === '.fb2') book = await parseFb2(file);
  else if (ext === '.txt') book = await parseTxt(file);
  else if (ext === '.zip') { // .fb2.zip
    const zip = await openZip(file);
    try {
      const entries = await zipEntries(zip);
      const fb2 = [...entries.values()].find((e) => /\.fb2$/i.test(e.fileName));
      if (!fb2) throw new Error('no fb2 in zip');
      book = await parseFb2(file, await readEntry(zip, fb2));
    } finally { zip.close(); }
  } else throw new Error('unsupported');
  book.chapters.forEach((c, i) => { if (!c.title) c.title = `${i + 1}`; });
  return book;
}

module.exports = { parseTextBook, TEXT_EXT, openZip, zipEntries, readEntry };
