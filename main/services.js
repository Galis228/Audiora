'use strict';
const { app, ipcMain, dialog, nativeImage } = require('electron');
const path = require('path');
const fs = require('fs');
const fsp = require('fs/promises');

const online = require('./online');
const youtube = require('./youtube');
const converter = require('./converter');
const textbooks = require('./textbooks');
const scan = require('./scan');

let win = null;
const send = (ch, data) => { if (win && !win.isDestroyed()) win.webContents.send(ch, data); };
const err = (e) => ({ error: String((e && e.message) || e) });
const safe = (fn) => async (_e, ...args) => { try { return await fn(...args); } catch (e) { return err(e); } };

/* ---------- covers ---------- */

async function saveCoverBuffer(id, buf) {
  const img = nativeImage.createFromBuffer(Buffer.from(buf));
  if (img.isEmpty()) throw new Error('not an image');
  const size = img.getSize();
  const out = size.width > 1000 ? img.resize({ width: 1000 }) : img;
  await fsp.mkdir(scan.coversDir(), { recursive: true });
  const file = path.join(scan.coversDir(), `${id}-${Date.now().toString(36)}.jpg`);
  await fsp.writeFile(file, out.toJPEG(90));
  // remove older custom covers of this book
  for (const f of await fsp.readdir(scan.coversDir())) {
    if (f.startsWith(id + '-') && path.join(scan.coversDir(), f) !== file) await fsp.rm(path.join(scan.coversDir(), f), { force: true });
  }
  return scan.fileUrl(file);
}

/* ---------- ZIP import ---------- */

async function importZip(zipPath, libraryDir) {
  const zip = await textbooks.openZip(zipPath);
  let entries;
  try { entries = await textbooks.zipEntries(zip); } catch (e) { zip.close(); throw e; }
  const list = [...entries.values()].filter((e) => !/\/$/.test(e.fileName));
  const hasAudio = list.some((e) => scan.isAudio(e.fileName));
  if (!hasAudio) {
    zip.close();
    if (list.some((e) => /\.(fb2|epub|txt)$/i.test(e.fileName))) return { textFile: zipPath };
    throw new Error('no audio in archive');
  }
  const dest = path.join(libraryDir, online.safeName(path.parse(zipPath).name));
  await fsp.mkdir(dest, { recursive: true });
  const total = list.reduce((s, e) => s + e.uncompressedSize, 0);
  let done = 0;
  try {
    for (const e of list) {
      // zip-slip protection: never write outside the destination folder
      const name = e.fileName.replace(/\\/g, '/');
      const target = path.resolve(dest, name);
      if (!target.startsWith(path.resolve(dest) + path.sep)) continue;
      if (!scan.isAudio(name) && !/\.(jpe?g|png|webp|epub|fb2|txt|cue|nfo)$/i.test(name)) continue;
      await fsp.mkdir(path.dirname(target), { recursive: true });
      await new Promise((res, rej) => zip.openReadStream(e, (er, s) => {
        if (er) { rej(er); return; }
        const out = fs.createWriteStream(target);
        s.on('data', (c) => { done += c.length; });
        s.on('error', rej);
        out.on('error', rej);
        out.on('finish', res);
        s.pipe(out);
      }));
      send('zip:progress', { file: path.basename(zipPath), done, total });
    }
  } finally {
    zip.close();
  }
  return { dir: dest };
}

/* ---------- folder watching ---------- */

const WATCH_EXT = new Set([...scan.AUDIO_EXT, '.epub', '.fb2', '.txt', '.jpg', '.jpeg', '.png']);
const watchers = new Map();
const watchTimers = new Map();
function setWatched(roots) {
  const want = new Set(roots.filter((r) => { try { return fs.statSync(r).isDirectory(); } catch { return false; } }));
  for (const [root, w] of watchers) {
    if (!want.has(root)) { w.close(); watchers.delete(root); }
  }
  for (const root of want) {
    if (watchers.has(root)) continue;
    try {
      const w = fs.watch(root, { recursive: true }, (_ev, file) => {
        const ext = path.extname(file || '').toLowerCase();
        if (ext && !WATCH_EXT.has(ext)) return;
        clearTimeout(watchTimers.get(root));
        watchTimers.set(root, setTimeout(() => { watchTimers.delete(root); send('watch:changed', root); }, 4000));
      });
      w.on('error', () => { w.close(); watchers.delete(root); });
      watchers.set(root, w);
    } catch { /* not supported or no access */ }
  }
}

/* ---------- text books ---------- */

const textCache = new Map(); // id -> data (small LRU)
const textsDir = () => path.join(app.getPath('userData'), 'texts');
async function getText(id, file) {
  if (textCache.has(id)) return textCache.get(id);
  const cacheFile = path.join(textsDir(), id + '.json');
  const st = await fsp.stat(file);
  let data = null;
  try {
    const cached = JSON.parse(await fsp.readFile(cacheFile, 'utf8'));
    if (cached.mtime === st.mtimeMs) data = cached;
  } catch { /* no cache */ }
  if (!data) {
    const b = await textbooks.parseTextBook(file);
    data = { mtime: st.mtimeMs, title: b.title, author: b.author, language: b.language, description: b.description, chapters: b.chapters };
    await fsp.mkdir(textsDir(), { recursive: true });
    await fsp.writeFile(cacheFile, JSON.stringify(data));
    if (b.cover) { try { data.cover = await saveCoverBuffer(id, b.cover); } catch { /* ignore */ } }
  }
  textCache.set(id, data);
  while (textCache.size > 3) textCache.delete(textCache.keys().next().value);
  return data;
}

/* ---------- init ---------- */

function init(mainWindow) {
  win = mainWindow;
  app.setAppUserModelId('io.github.galis228.audiora');
  youtube.init((ch, d) => send(ch, d));

  ipcMain.handle('catalog:search', safe((q) => online.catalogSearch(q)));
  ipcMain.handle('catalog:item', safe((id) => online.catalogItem(id)));
  ipcMain.handle('catalog:download', safe((item) => online.downloadBook(item, send)));
  ipcMain.handle('catalog:cancel', (_e, id) => online.cancelDownload(id));
  ipcMain.handle('feed:fetch', safe((url) => online.fetchFeed(url)));
  ipcMain.handle('meta:search', safe((q) => online.searchMeta(q)));

  ipcMain.handle('cover:from-url', safe(async (id, url) => saveCoverBuffer(id, await online.fetchBuffer(url))));
  ipcMain.handle('cover:from-file', safe(async (id, file) => saveCoverBuffer(id, await fsp.readFile(file))));
  ipcMain.handle('cover:from-buffer', safe((id, buf) => saveCoverBuffer(id, buf)));

  ipcMain.handle('yt:info', safe((url) => youtube.info(url)));
  ipcMain.handle('yt:account', safe((fresh) => youtube.account(fresh)));
  ipcMain.handle('yt:signIn', safe(() => youtube.signIn()));
  ipcMain.handle('yt:signOut', safe(() => youtube.signOut()));
  ipcMain.handle('yt:search', safe((q) => youtube.search(q)));
  ipcMain.handle('yt:parse', (_e, url) => youtube.parseUrl(url));
  ipcMain.on('yt:cmd', (_e, op, val) => { youtube.command(op, val); });

  ipcMain.handle('text:get', safe((id, file) => getText(id, file)));
  ipcMain.handle('text:pick', async () => {
    const r = await dialog.showOpenDialog(win, { properties: ['openFile'], filters: [{ name: 'EPUB, FB2, TXT', extensions: ['epub', 'fb2', 'txt', 'zip'] }] });
    return r.canceled ? null : r.filePaths[0];
  });

  ipcMain.handle('zip:import', safe((zipPath, dir) => importZip(zipPath, dir)));
  ipcMain.on('watch:set', (_e, roots) => setWatched(roots || []));
  ipcMain.handle('dialog:folder', async (_e, title, defaultPath) => {
    const r = await dialog.showOpenDialog(win, { title, defaultPath, properties: ['openDirectory', 'createDirectory'] });
    return r.canceled ? null : r.filePaths[0];
  });

  ipcMain.handle('convert:m4b', safe(async (job) => {
    const r = await dialog.showSaveDialog(win, {
      title: job.dialogTitle,
      defaultPath: path.join(job.defaultDir || app.getPath('music'), online.safeName(job.title) + '.m4b'),
      filters: [{ name: 'M4B', extensions: ['m4b'] }],
    });
    if (r.canceled || !r.filePath) return null;
    if (job.tracks.some((t) => path.resolve(t.path) === path.resolve(r.filePath))) throw new Error('output equals input');
    let cover = null;
    if (job.cover && job.cover.startsWith('file:')) cover = require('url').fileURLToPath(job.cover);
    return converter.toM4b({ ...job, cover, output: r.filePath }, (p) => send('convert:progress', p));
  }));
  ipcMain.handle('convert:cancel', () => converter.cancel());
  ipcMain.handle('silences:cancel', () => converter.cancelSilences());
  ipcMain.handle('silences:detect', safe((file, duration) => converter.detectSilences(file, duration, (p) => send('silences:progress', p))));

  app.on('before-quit', () => {
    youtube.shutdown();
    converter.cancel();
    converter.cancelSilences();
    for (const w of watchers.values()) w.close();
    watchers.clear();
  });
}

module.exports = { init };
