'use strict';
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fsp = require('fs/promises');
const crypto = require('crypto');
const { pathToFileURL } = require('url');

const AUDIO_EXT = new Set(['.mp3', '.m4a', '.m4b', '.aac', '.ogg', '.oga', '.opus', '.flac', '.wav', '.wma', '.webm', '.mka']);
const IMAGE_NAMES = ['cover', 'folder', 'front', 'album', 'artwork'];
const IMAGE_EXT = ['.jpg', '.jpeg', '.png', '.webp'];
const collator = new Intl.Collator('ru', { numeric: true, sensitivity: 'base' });

let mm; // music-metadata (ESM)
const dataDir = () => app.getPath('userData');
const coversDir = () => path.join(dataDir(), 'covers');
async function getMM() {
  if (!mm) mm = await import('music-metadata');
  return mm;
}
const idFor = (p) => crypto.createHash('sha1').update(path.resolve(p).toLowerCase()).digest('hex').slice(0, 16);
const fileUrl = (p) => pathToFileURL(p).href;
const isAudio = (name) => AUDIO_EXT.has(path.extname(name).toLowerCase());
const TEXT_EXT = new Set(['.epub', '.fb2', '.txt']);
const isText = (name) => TEXT_EXT.has(path.extname(name).toLowerCase()) || /\.fb2\.zip$/i.test(name);
// Speech rate used to estimate durations of text books at 1× (characters per second).
const CHARS_PER_SEC = 14;
const send = (ch, d) => BrowserWindow.getAllWindows().forEach((w) => w.webContents.send(ch, d));

/* ---------- scanning ---------- */

async function listDir(dir) {
  try { return await fsp.readdir(dir, { withFileTypes: true }); } catch { return []; }
}

// Finds folders that directly contain audio files (recursive).
async function findBookDirs(root, out = [], depth = 0) {
  if (depth > 8) return out;
  const entries = await listDir(root);
  const audio = entries.filter((e) => e.isFile() && isAudio(e.name)).map((e) => path.join(root, e.name));
  const subdirs = entries.filter((e) => e.isDirectory() && !e.name.startsWith('.')).map((e) => path.join(root, e.name));
  const texts = entries.filter((e) => e.isFile() && isText(e.name) && !/^(readme|license|info|описание|опис)/i.test(e.name)).map((e) => path.join(root, e.name)).sort(collator.compare);

  if (audio.length) {
    audio.sort(collator.compare);
    const allM4b = audio.length > 1 && audio.every((f) => path.extname(f).toLowerCase() === '.m4b');
    if (allM4b) audio.forEach((f) => out.push({ kind: 'file', path: f }));
    else {
      // Typical layout: Book/CD1, Book/CD2 – merge audio-only subfolders into the book.
      const extra = [];
      for (const sd of subdirs) {
        const sub = await listDir(sd);
        const subAudio = sub.filter((e) => e.isFile() && isAudio(e.name)).map((e) => path.join(sd, e.name));
        if (subAudio.length && !sub.some((e) => e.isDirectory())) extra.push(...subAudio.sort(collator.compare));
        else await findBookDirs(sd, out, depth + 1);
      }
      out.push({ kind: 'dir', path: root, files: audio.concat(extra), textPath: texts.find((t) => !/\.txt$/i.test(t)) || null });
    }
    return out;
  }
  texts.filter((t) => !/\.txt$/i.test(t) || texts.length === 1 || subdirs.length === 0).forEach((t) => out.push({ kind: 'text', path: t }));

  // No audio here: check if all subfolders are "discs" of one book.
  const discs = [];
  let onlyDiscs = subdirs.length > 0;
  for (const sd of subdirs) {
    const sub = await listDir(sd);
    const subAudio = sub.filter((e) => e.isFile() && isAudio(e.name));
    if (subAudio.length && /^(cd|disc|disk|диск|часть|part)\s*\d+/i.test(path.basename(sd)) && !sub.some((e) => e.isDirectory())) {
      discs.push(...subAudio.map((e) => path.join(sd, e.name)).sort(collator.compare));
    } else onlyDiscs = false;
  }
  if (onlyDiscs && discs.length) {
    out.push({ kind: 'dir', path: root, files: discs });
    return out;
  }
  for (const sd of subdirs) await findBookDirs(sd, out, depth + 1);
  return out;
}

async function findFolderImage(dir) {
  const entries = await listDir(dir);
  const imgs = entries.filter((e) => e.isFile() && IMAGE_EXT.includes(path.extname(e.name).toLowerCase()));
  if (!imgs.length) return null;
  const preferred = imgs.find((e) => IMAGE_NAMES.includes(path.parse(e.name).name.toLowerCase()));
  return path.join(dir, (preferred || imgs[0]).name);
}

async function saveCover(id, picture) {
  await fsp.mkdir(coversDir(), { recursive: true });
  const ext = /png/i.test(picture.format) ? '.png' : '.jpg';
  const p = path.join(coversDir(), id + ext);
  await fsp.writeFile(p, picture.data);
  return p;
}

const tag = (common, ...keys) => {
  for (const k of keys) {
    const v = common[k];
    if (Array.isArray(v) ? v.length : v) return Array.isArray(v) ? v.join(', ') : String(v);
  }
  return '';
};

async function buildTextBook(entry) {
  const { parseTextBook } = require('./textbooks');
  const id = idFor(entry.path);
  const b = await parseTextBook(entry.path);
  let start = 0;
  const chapters = b.chapters.map((c) => {
    const chars = c.paras.reduce((n, p) => n + p.length + 1, 0);
    const ch = { title: c.title, start };
    start += chars / CHARS_PER_SEC;
    return ch;
  });
  let cover = null;
  if (b.cover) { try { cover = await saveCover(id, { data: b.cover, format: 'image/jpeg' }); } catch { /* ignore */ } }
  return {
    id,
    kind: 'text',
    path: entry.path,
    title: b.title,
    author: b.author,
    narrator: '',
    description: b.description || '',
    language: b.language || '',
    year: null,
    cover: cover ? fileUrl(cover) : null,
    tracks: [{ path: entry.path, title: b.title, duration: start, chapters }],
    duration: start,
    position: { track: 0, time: 0 },
    bookmarks: [],
    speed: null,
    addedAt: Date.now(),
    lastPlayed: 0,
    finished: false,
  };
}

async function buildBook(entry) {
  if (entry.kind === 'text') return buildTextBook(entry);
  const { parseFile } = await getMM();
  const id = idFor(entry.path);
  const files = entry.kind === 'file' ? [entry.path] : entry.files;
  const tracks = [];
  let common = {};
  let picture = null;

  for (let i = 0; i < files.length; i++) {
    const f = files[i];
    let meta = null;
    try {
      meta = await parseFile(f, { duration: false, skipCovers: i > 0, includeChapters: files.length === 1 });
    } catch { /* unreadable tags – still keep the file */ }
    if (i === 0 && meta) {
      common = meta.common;
      if (meta.common.picture && meta.common.picture.length) picture = meta.common.picture[0];
    }
    let duration = meta && meta.format.duration;
    if (!duration) {
      try { duration = (await parseFile(f, { duration: true, skipCovers: true })).format.duration; } catch { /* ignore */ }
    }
    const t = {
      path: f,
      title: (meta && files.length > 1 && meta.common.title) || path.parse(f).name,
      duration: duration || 0,
    };
    if (files.length === 1 && meta && meta.common.chapters && meta.common.chapters.length > 1) {
      t.chapters = meta.common.chapters.map((c, n) => ({
        title: c.title || `${n + 1}`,
        start: c.start / (c.timeScale || 1),
      }));
    }
    tracks.push(t);
  }

  const baseName = entry.kind === 'file' ? path.parse(entry.path).name : path.basename(entry.path);
  let cover = await findFolderImage(entry.kind === 'file' ? path.dirname(entry.path) : entry.path);
  if (entry.kind === 'file' && picture) cover = null; // a single m4b should prefer its own embedded art
  if (!cover && picture) { try { cover = await saveCover(id, picture); } catch { /* ignore */ } }

  // Folder names like "Автор - Название" give author/title when tags are missing.
  const m = baseName.match(/^(.+?)\s+[-–—]\s+(.+)$/);
  let title = tag(common, 'album') || (entry.kind === 'file' && tag(common, 'title')) || (m ? m[2] : baseName);
  // Avoid nonsense album tags like "Unknown"
  if (/^(unknown|неизвестн)/i.test(title)) title = m ? m[2] : baseName;
  const author = tag(common, 'albumartist', 'artist') || (m ? m[1] : '') || tag(common, 'composer');

  return {
    id,
    path: entry.path,
    title,
    author,
    narrator: tag(common, 'composer') !== author ? tag(common, 'composer') : '',
    year: common.year || null,
    cover: cover ? fileUrl(cover) : null,
    textPath: entry.textPath || null,
    tracks,
    duration: tracks.reduce((s, t) => s + (t.duration || 0), 0),
    position: { track: 0, time: 0 },
    bookmarks: [],
    speed: null,
    addedAt: Date.now(),
    lastPlayed: 0,
    finished: false,
  };
}

async function scanPaths(paths) {
  const entries = [];
  for (const p of paths) {
    let st;
    try { st = await fsp.stat(p); } catch { continue; }
    if (st.isDirectory()) await findBookDirs(p, entries);
    else if (isAudio(p)) entries.push({ kind: 'file', path: p });
    else if (isText(p) || /\.zip$/i.test(p)) entries.push({ kind: 'text', path: p });
  }
  const books = [];
  for (let i = 0; i < entries.length; i++) {
    send('scan-progress', { done: i, total: entries.length, name: path.basename(entries[i].path) });
    try { books.push(await buildBook(entries[i])); } catch (e) { console.error('scan failed', entries[i].path, e); }
  }
  send('scan-progress', { done: entries.length, total: entries.length });
  return books;
}


module.exports = { scanPaths, buildBook, isText, CHARS_PER_SEC, findBookDirs, saveCover, idFor, fileUrl, isAudio, AUDIO_EXT, coversDir, getMM, collator };
