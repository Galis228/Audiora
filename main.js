'use strict';
const { app, BrowserWindow, ipcMain, dialog, shell, Menu, nativeImage, session, clipboard } = require('electron');
const path = require('path');
const fs = require('fs');
const fsp = require('fs/promises');
const { fileURLToPath } = require('url');
const { autoUpdater } = require('electron-updater');

const mediaProtocol = require('./main/media-protocol');
const shellIntegration = require('./main/shell-integration');
const { scanPaths, AUDIO_EXT } = require('./main/scan');
const services = require('./main/services');

mediaProtocol.registerSchemes();

let win;
const dataDir = () => app.getPath('userData');
const libFile = () => path.join(dataDir(), 'library.json');

/* ---------- storage ---------- */

let saveTimer = null;
let pendingData = null;
function writeLibraryNow() {
  if (!pendingData) return;
  const tmp = libFile() + '.tmp';
  fs.mkdirSync(dataDir(), { recursive: true });
  fs.writeFileSync(tmp, JSON.stringify(pendingData));
  // keep one previous copy in case something goes wrong
  try { fs.renameSync(libFile(), libFile() + '.bak'); } catch { /* first save */ }
  fs.renameSync(tmp, libFile());
  pendingData = null;
}

/* ---------- auto update (GitHub Releases) ---------- */

let updateState = { status: 'idle' };
function setUpdate(state) {
  updateState = state;
  if (win && !win.isDestroyed()) win.webContents.send('update:state', state);
}

function initUpdater() {
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.on('checking-for-update', () => setUpdate({ status: 'checking' }));
  autoUpdater.on('update-available', (i) => setUpdate({ status: 'downloading', version: i.version, percent: 0 }));
  autoUpdater.on('update-not-available', () => setUpdate({ status: 'latest', version: app.getVersion() }));
  autoUpdater.on('download-progress', (p) => setUpdate({ ...updateState, status: 'downloading', percent: Math.round(p.percent) }));
  autoUpdater.on('update-downloaded', (i) => setUpdate({ status: 'ready', version: i.version }));
  autoUpdater.on('error', (e) => setUpdate({ status: 'error', message: String((e && e.message) || e).split('\n')[0] }));

  const check = () => {
    if (!app.isPackaged) { setUpdate({ status: 'dev' }); return; }
    autoUpdater.checkForUpdates().catch(() => { /* reported via 'error' */ });
  };
  ipcMain.handle('update:check', () => check());
  ipcMain.handle('update:state', () => updateState);
  ipcMain.handle('update:install', () => {
    try { writeLibraryNow(); } catch { /* ignore */ }
    app.isQuitting = true;
    autoUpdater.quitAndInstall(false, true);
  });
  ipcMain.handle('app:version', () => app.getVersion());
}

/* ---------- files opened from Explorer ---------- */

const OPENABLE = new Set([...AUDIO_EXT, '.epub', '.fb2', '.txt', '.zip']);
function pathsFromArgv(argv) {
  return argv.slice(1).filter((a) => !a.startsWith('-') && OPENABLE.has(path.extname(a).toLowerCase()) && fs.existsSync(a));
}
let pendingOpen = pathsFromArgv(process.argv);
function openPaths(paths) {
  if (!paths.length) return;
  if (win && win.webContents && !win.webContents.isLoading()) win.webContents.send('open-paths', paths);
  else pendingOpen.push(...paths);
}

/* ---------- app ---------- */

function createWindow() {
  win = new BrowserWindow({
    width: 1240,
    height: 800,
    minWidth: 860,
    minHeight: 580,
    show: false,
    backgroundColor: '#121317',
    title: 'Audiora',
    icon: path.join(__dirname, 'build', 'icon.png'),
    autoHideMenuBar: true,
    // the app's own top bar is the title bar; Windows keeps its native
    // minimize / maximize / close buttons, painted in the theme's colours
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#121317', symbolColor: '#a4a8b4', height: 56 },
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
      autoplayPolicy: 'no-user-gesture-required',
    },
  });
  Menu.setApplicationMenu(null);
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.once('ready-to-show', () => { if (!process.argv.includes('--hidden')) win.show(); });
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type === 'keyDown' && input.key === 'F12' && (!app.isPackaged || input.control)) win.webContents.toggleDevTools();
  });
  win.webContents.on('did-finish-load', () => {
    if (pendingOpen.length) { win.webContents.send('open-paths', pendingOpen); pendingOpen = []; }
  });
  shellIntegration.init(win);
  services.init(win);
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', (_e, argv) => {
    shellIntegration.showMain();
    openPaths(pathsFromArgv(argv));
  });

  app.whenReady().then(() => {
    mediaProtocol.handleProtocol();

    // microphone (optional "pause when someone talks") and output device list
    const allowed = new Set(['media', 'speaker-selection', 'notifications', 'clipboard-read', 'clipboard-sanitized-write']);
    session.defaultSession.setPermissionRequestHandler((_wc, perm, cb) => cb(allowed.has(perm)));
    session.defaultSession.setPermissionCheckHandler((_wc, perm) => allowed.has(perm));

    ipcMain.handle('library:load', async () => {
      for (const f of [libFile(), libFile() + '.bak']) {
        try { return JSON.parse(await fsp.readFile(f, 'utf8')); } catch { /* try next */ }
      }
      return null;
    });
    ipcMain.on('library:save', (_e, data) => {
      pendingData = data;
      clearTimeout(saveTimer);
      saveTimer = setTimeout(() => { try { writeLibraryNow(); } catch (err) { console.error(err); } }, 400);
    });
    ipcMain.on('library:save-sync', (e, data) => {
      pendingData = data;
      try { writeLibraryNow(); } catch (err) { console.error(err); }
      e.returnValue = true;
    });
    ipcMain.handle('dialog:folders', async (_e, title) => {
      const r = await dialog.showOpenDialog(win, { title, properties: ['openDirectory', 'multiSelections'] });
      return r.canceled ? [] : r.filePaths;
    });
    ipcMain.handle('dialog:files', async (_e, title, filterName) => {
      const r = await dialog.showOpenDialog(win, {
        title,
        properties: ['openFile', 'multiSelections'],
        filters: [
          { name: filterName, extensions: [...OPENABLE].map((e) => e.slice(1)) },
        ],
      });
      return r.canceled ? [] : r.filePaths;
    });
    ipcMain.handle('dialog:image', async (_e, title) => {
      const r = await dialog.showOpenDialog(win, { title, properties: ['openFile'], filters: [{ name: 'Images', extensions: ['jpg', 'jpeg', 'png', 'webp'] }] });
      return r.canceled ? null : r.filePaths[0];
    });
    ipcMain.handle('cover:data', (_e, url) => {
      try {
        const img = nativeImage.createFromPath(url.startsWith('file:') ? fileURLToPath(url) : url);
        return img.isEmpty() ? null : img.resize({ width: 512 }).toDataURL();
      } catch { return null; }
    });
    ipcMain.handle('clipboard:image', () => {
      const img = clipboard.readImage();
      return img.isEmpty() ? null : img.toPNG();
    });
    ipcMain.handle('scan', (_e, paths) => scanPaths(paths));
    ipcMain.handle('exists', async (_e, p) => { try { await fsp.access(p); return true; } catch { return false; } });
    ipcMain.handle('reveal', (_e, p) => shell.showItemInFolder(p));
    ipcMain.handle('open-external', (_e, url) => { if (/^https?:\/\//.test(url) || /^ms-settings:[a-z-]+$/.test(url)) shell.openExternal(url); });
    ipcMain.handle('confirm', async (_e, message, detail, yes, no) => {
      const r = await dialog.showMessageBox(win, { type: 'question', buttons: [yes || 'OK', no || 'Cancel'], defaultId: 0, cancelId: 1, message, detail });
      return r.response === 0;
    });
    ipcMain.handle('save-text', async (_e, { title, defaultName, content, filters }) => {
      const r = await dialog.showSaveDialog(win, { title, defaultPath: path.join(app.getPath('documents'), defaultName), filters });
      if (r.canceled || !r.filePath) return null;
      await fsp.writeFile(r.filePath, content, 'utf8');
      return r.filePath;
    });
    ipcMain.handle('open-text', async (_e, { title, filters }) => {
      const r = await dialog.showOpenDialog(win, { title, properties: ['openFile'], filters });
      if (r.canceled || !r.filePaths[0]) return null;
      const st = await fsp.stat(r.filePaths[0]);
      if (st.size > 20 * 1024 * 1024) throw new Error('File is too large');
      return fsp.readFile(r.filePaths[0], 'utf8');
    });
    /* voice bookmarks live in userData/voice; the renderer can only touch files there */
    const voiceDir = path.join(app.getPath('userData'), 'voice');
    const inVoiceDir = (f) => typeof f === 'string' && path.dirname(path.resolve(f)) === voiceDir && /^[\w-]+\.webm$/.test(path.basename(f));
    ipcMain.handle('voice:save', async (_e, buf) => {
      if (!(buf instanceof ArrayBuffer || ArrayBuffer.isView(buf)) || buf.byteLength > 8 * 1024 * 1024) throw new Error('Bad recording');
      await fsp.mkdir(voiceDir, { recursive: true });
      const file = path.join(voiceDir, `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}.webm`);
      await fsp.writeFile(file, Buffer.from(buf));
      return file;
    });
    ipcMain.handle('voice:delete', async (_e, file) => { if (inVoiceDir(file)) await fsp.rm(file, { force: true }); });
    ipcMain.handle('voice:gc', async (_e, keep) => {
      // remove recordings no bookmark points to any more
      const set = new Set((Array.isArray(keep) ? keep : []).map((f) => path.resolve(String(f))));
      const names = await fsp.readdir(voiceDir).catch(() => []);
      for (const n of names) { const f = path.join(voiceDir, n); if (inVoiceDir(f) && !set.has(f)) await fsp.rm(f, { force: true }); }
    });
    ipcMain.handle('save-image', async (_e, { title, defaultName, rect }) => {
      const img = await win.webContents.capturePage(rect);
      const r = await dialog.showSaveDialog(win, { title, defaultPath: path.join(app.getPath('pictures'), defaultName), filters: [{ name: 'PNG', extensions: ['png'] }] });
      if (r.canceled || !r.filePath) return null;
      await fsp.writeFile(r.filePath, img.toPNG());
      return r.filePath;
    });
    ipcMain.on('win:titlebar', (_e, o) => {
      const hex = (c) => (typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c) ? c : undefined);
      const height = Math.round(Number(o?.height));
      if (!win || win.isDestroyed() || !win.setTitleBarOverlay) return;
      try {
        win.setTitleBarOverlay({ color: hex(o?.color), symbolColor: hex(o?.symbol), height: height >= 28 && height <= 160 ? height : undefined });
      } catch { /* not supported on this platform */ }
    });
    ipcMain.on('win:fullscreen', (_e, v) => { if (win) win.setFullScreen(v === undefined ? !win.isFullScreen() : !!v); });
    ipcMain.handle('app:reload', () => { if (win && !win.isDestroyed()) win.webContents.reloadIgnoringCache(); });
    ipcMain.handle('app:locale', () => app.getPreferredSystemLanguages?.()[0] || app.getLocale());
    ipcMain.handle('app:default-library-dir', () => path.join(app.getPath('music'), 'Audiora'));

    createWindow();
    initUpdater();
  });

  app.on('before-quit', () => {
    app.isQuitting = true;
    try { writeLibraryNow(); } catch { /* ignore */ }
  });
  app.on('window-all-closed', () => app.quit());
}

