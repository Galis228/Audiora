'use strict';
const { app, BrowserWindow, ipcMain, dialog, shell, Menu, nativeImage } = require('electron');
const path = require('path');
const fs = require('fs');
const fsp = require('fs/promises');
const crypto = require('crypto');
const { pathToFileURL } = require('url');
const { autoUpdater } = require('electron-updater');

const AUDIO_EXT = new Set(['.mp3', '.m4a', '.m4b', '.aac', '.ogg', '.oga', '.opus', '.flac', '.wav', '.wma', '.webm', '.mka']);
const IMAGE_NAMES = ['cover', 'folder', 'front', 'album', 'artwork'];
const IMAGE_EXT = ['.jpg', '.jpeg', '.png', '.webp'];
const collator = new Intl.Collator('ru', { numeric: true, sensitivity: 'base' });

let win;
let mm; // music-metadata (ESM)
const dataDir = () => app.getPath('userData');
const libFile = () => path.join(dataDir(), 'library.json');
const coversDir = () => path.join(dataDir(), 'covers');

async function getMM() {
  if (!mm) mm = await import('music-metadata');
  return mm;
}

const idFor = (p) => crypto.createHash('sha1').update(path.resolve(p).toLowerCase()).digest('hex').slice(0, 16);
const fileUrl = (p) => pathToFileURL(p).href;
const isAudio = (name) => AUDIO_EXT.has(path.extname(name).toLowerCase());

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
      out.push({ kind: 'dir', path: root, files: audio.concat(extra) });
    }
    return out;
  }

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

async function buildBook(entry) {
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
      url: fileUrl(f),
      title: (meta && files.length > 1 && meta.common.title) || path.parse(f).name,
      duration: duration || 0,
    };
    if (files.length === 1 && meta && meta.common.chapters && meta.common.chapters.length > 1) {
      t.chapters = meta.common.chapters.map((c, n) => ({
        title: c.title || `Глава ${n + 1}`,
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
  }
  const books = [];
  for (let i = 0; i < entries.length; i++) {
    win?.webContents.send('scan-progress', { done: i, total: entries.length, name: path.basename(entries[i].path) });
    try { books.push(await buildBook(entries[i])); } catch (e) { console.error('scan failed', entries[i].path, e); }
  }
  win?.webContents.send('scan-progress', { done: entries.length, total: entries.length });
  return books;
}

/* ---------- storage ---------- */

let saveTimer = null;
let pendingData = null;
function writeLibraryNow() {
  if (!pendingData) return;
  const tmp = libFile() + '.tmp';
  fs.mkdirSync(dataDir(), { recursive: true });
  fs.writeFileSync(tmp, JSON.stringify(pendingData));
  fs.renameSync(tmp, libFile());
  pendingData = null;
}

/* ---------- auto update (GitHub Releases) ---------- */

let updateState = { status: 'idle' };
function setUpdate(state) {
  updateState = state;
  win?.webContents.send('update:state', state);
}

function initUpdater() {
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.on('checking-for-update', () => setUpdate({ status: 'checking' }));
  autoUpdater.on('update-available', (i) => setUpdate({ status: 'downloading', version: i.version, percent: 0 }));
  autoUpdater.on('update-not-available', () => setUpdate({ status: 'latest', version: app.getVersion() }));
  autoUpdater.on('download-progress', (p) => setUpdate({ ...updateState, status: 'downloading', percent: Math.round(p.percent) }));
  autoUpdater.on('update-downloaded', (i) => setUpdate({ status: 'ready', version: i.version }));
  autoUpdater.on('error', (e) => setUpdate({ status: 'error', message: String(e && e.message || e).split('\n')[0] }));

  const check = () => {
    if (!app.isPackaged) { setUpdate({ status: 'dev' }); return; }
    autoUpdater.checkForUpdates().catch(() => { /* reported via 'error' */ });
  };
  ipcMain.handle('update:check', () => check());
  ipcMain.handle('update:state', () => updateState);
  ipcMain.handle('update:install', () => {
    try { writeLibraryNow(); } catch { /* ignore */ }
    autoUpdater.quitAndInstall(false, true);
  });
  ipcMain.handle('app:version', () => app.getVersion());
}

/* ---------- app ---------- */

function createWindow() {
  win = new BrowserWindow({
    width: 1200,
    height: 780,
    minWidth: 820,
    minHeight: 560,
    backgroundColor: '#14161b',
    title: 'Аудиокниги',
    icon: path.join(__dirname, 'build', 'icon.png'),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
    },
  });
  Menu.setApplicationMenu(null);
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type === 'keyDown' && input.key === 'F12' && !app.isPackaged) win.webContents.toggleDevTools();
  });
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (win) { if (win.isMinimized()) win.restore(); win.focus(); }
  });

  app.whenReady().then(() => {
    ipcMain.handle('library:load', async () => {
      try { return JSON.parse(await fsp.readFile(libFile(), 'utf8')); } catch { return null; }
    });
    ipcMain.on('library:save', (_e, data) => {
      pendingData = data;
      clearTimeout(saveTimer);
      saveTimer = setTimeout(writeLibraryNow, 400);
    });
    ipcMain.on('library:save-sync', (e, data) => {
      pendingData = data;
      try { writeLibraryNow(); } catch (err) { console.error(err); }
      e.returnValue = true;
    });
    ipcMain.handle('dialog:folders', async () => {
      const r = await dialog.showOpenDialog(win, { title: 'Выберите папку с аудиокнигами', properties: ['openDirectory', 'multiSelections'] });
      return r.canceled ? [] : r.filePaths;
    });
    ipcMain.handle('dialog:files', async () => {
      const r = await dialog.showOpenDialog(win, {
        title: 'Выберите файлы аудиокниг',
        properties: ['openFile', 'multiSelections'],
        filters: [{ name: 'Аудио', extensions: [...AUDIO_EXT].map((e) => e.slice(1)) }],
      });
      return r.canceled ? [] : r.filePaths;
    });
    ipcMain.handle('cover:data', (_e, url) => {
      try {
        const img = nativeImage.createFromPath(require('url').fileURLToPath(url));
        return img.isEmpty() ? null : img.resize({ width: 512 }).toDataURL();
      } catch { return null; }
    });
    ipcMain.handle('scan', (_e, paths) => scanPaths(paths));
    ipcMain.handle('exists', async (_e, p) => { try { await fsp.access(p); return true; } catch { return false; } });
    ipcMain.handle('reveal', (_e, p) => shell.showItemInFolder(p));
    ipcMain.handle('confirm', async (_e, message, detail) => {
      const r = await dialog.showMessageBox(win, { type: 'question', buttons: ['Да', 'Отмена'], defaultId: 0, cancelId: 1, message, detail });
      return r.response === 0;
    });

    createWindow();
    initUpdater();
  });

  app.on('before-quit', () => { try { writeLibraryNow(); } catch { /* ignore */ } });
  app.on('window-all-closed', () => app.quit());
}
