'use strict';
// Windows integration: tray icon + menu, mini player window, taskbar thumbnail
// buttons and progress, lock-screen / microphone-in-use (calls) detection.
const { app, BrowserWindow, Tray, Menu, nativeImage, ipcMain, powerMonitor, screen } = require('electron');
const path = require('path');
const { execFile } = require('child_process');

const ROOT = path.join(__dirname, '..');
const icon = (name) => nativeImage.createFromPath(path.join(ROOT, 'assets', name));

let main = null;
let tray = null;
let mini = null;
let state = { hasBook: false, playing: false };
let settings = { closeToTray: true, pauseOnLock: true, pauseOnCall: true };
let strings = {};
const S = (k, fallback) => strings[k] || fallback;

function cmd(c, arg) {
  if (main && !main.isDestroyed()) main.webContents.send('player:cmd', c, arg);
}

function showMain() {
  if (!main || main.isDestroyed()) return;
  if (main.isMinimized()) main.restore();
  main.show();
  main.focus();
}

/* ---------- tray ---------- */

function buildTrayMenu() {
  if (!tray) return;
  const items = [];
  if (state.hasBook) {
    items.push({ label: truncate(state.title, 48), enabled: false });
    if (state.chapter) items.push({ label: truncate(state.chapter, 48), enabled: false });
    items.push({ type: 'separator' });
    items.push({ label: state.playing ? S('pause', 'Пауза') : S('play', 'Воспроизвести'), click: () => cmd('toggle') });
    items.push({ label: S('back', 'Назад'), click: () => cmd('back') });
    items.push({ label: S('fwd', 'Вперёд'), click: () => cmd('fwd') });
    items.push({ label: S('prevChapter', 'Предыдущая глава'), click: () => cmd('prev') });
    items.push({ label: S('nextChapter', 'Следующая глава'), click: () => cmd('next') });
    items.push({ type: 'separator' });
  }
  if (state.recent?.length) {
    items.push({
      label: S('recent', 'Недавние книги'),
      submenu: state.recent.map((b) => ({ label: truncate(b.title, 48), click: () => cmd('openBook', b.id) })),
    });
  }
  items.push({ label: S('miniPlayer', 'Мини-плеер'), type: 'checkbox', checked: !!(mini && mini.isVisible()), click: () => toggleMini() });
  items.push({ label: S('show', 'Показать Audiora'), click: showMain });
  items.push({ type: 'separator' });
  items.push({ label: S('quit', 'Выход'), click: () => { app.isQuitting = true; app.quit(); } });
  if (!POPUP) tray.setContextMenu(Menu.buildFromTemplate(items));
  tray.setToolTip(state.hasBook ? `Audiora — ${truncate(state.title, 60)}` : 'Audiora');
}

const truncate = (s, n) => (s && s.length > n ? s.slice(0, n - 1) + '…' : s || '');

function createTray() {
  tray = new Tray(icon('tray.png'));
  tray.on('click', () => { hideTrayPopup(); (main && main.isVisible() && main.isFocused() ? main.hide() : showMain()); });
  // Windows and macOS: our own themed popup on right-click; Linux trays only
  // support a native menu, so it keeps that.
  if (POPUP) tray.on('right-click', () => showTrayPopup());
  buildTrayMenu();
}

/* ---------- tray popup ---------- */

const POPUP = process.platform === 'win32' || process.platform === 'darwin';
const POPUP_W = 320;
let popup = null;
let popupH = 380;
let popupShownAt = 0;

function popupState() {
  return { ...state, miniVisible: !!(mini && !mini.isDestroyed() && mini.isVisible()), strings: { ...state.strings, ...strings } };
}
function sendPopupState() {
  if (popup && !popup.isDestroyed()) popup.webContents.send('tray:state', popupState());
}

function createPopup() {
  popup = new BrowserWindow({
    width: POPUP_W, height: popupH, show: false, frame: false, resizable: false, movable: false,
    alwaysOnTop: true, skipTaskbar: true, transparent: true, backgroundColor: '#00000000', hasShadow: true,
    maximizable: false, minimizable: false, fullscreenable: false,
    webPreferences: { preload: path.join(ROOT, 'preload-tray.js'), contextIsolation: true, sandbox: true },
  });
  popup.loadFile(path.join(ROOT, 'renderer', 'tray.html'));
  popup.webContents.on('did-finish-load', sendPopupState);
  popup.on('blur', () => { if (Date.now() - popupShownAt > 150) hideTrayPopup(); });
  popup.on('closed', () => { popup = null; });
}

function placePopup() {
  const b = tray.getBounds();
  const cursor = screen.getCursorScreenPoint();
  const anchor = b.width ? { x: b.x + b.width / 2, y: b.y + b.height / 2 } : cursor;
  const { workArea: wa } = screen.getDisplayNearestPoint(anchor);
  const m = 8;
  const clampX = (x) => Math.round(Math.min(Math.max(x, wa.x + m), wa.x + wa.width - POPUP_W - m));
  const clampY = (y) => Math.round(Math.min(Math.max(y, wa.y + m), wa.y + wa.height - popupH - m));
  let x, y;
  if (anchor.y >= wa.y + wa.height) { x = clampX(anchor.x - POPUP_W / 2); y = wa.y + wa.height - popupH - m; } // taskbar at the bottom
  else if (anchor.y <= wa.y) { x = clampX(anchor.x - POPUP_W / 2); y = wa.y + m; } // at the top
  else if (anchor.x <= wa.x) { x = wa.x + m; y = clampY(anchor.y - popupH / 2); } // on the left
  else if (anchor.x >= wa.x + wa.width) { x = wa.x + wa.width - POPUP_W - m; y = clampY(anchor.y - popupH / 2); } // on the right
  else { x = clampX(cursor.x - POPUP_W / 2); y = clampY(cursor.y - popupH - m); }
  popup.setBounds({ x, y: Math.round(y), width: POPUP_W, height: popupH });
}

function showTrayPopup() {
  if (!popup || popup.isDestroyed()) createPopup();
  if (popup.isVisible()) { hideTrayPopup(); return; }
  cmd('state'); // ask the player for a fresh position / chapter
  sendPopupState();
  placePopup();
  popupShownAt = Date.now();
  popup.show();
  popup.focus();
  popup.webContents.send('tray:show');
}
function hideTrayPopup() { if (popup && !popup.isDestroyed() && popup.isVisible()) popup.hide(); }

/* ---------- taskbar ---------- */

let lastThumb = '';
function updateTaskbar() {
  if (!main || main.isDestroyed()) return;
  if (process.platform === 'win32') {
    const key = `${state.hasBook}|${state.playing}`;
    if (key !== lastThumb) {
      lastThumb = key;
      main.setThumbarButtons(state.hasBook ? [
        { tooltip: S('prevChapter', 'Предыдущая глава'), icon: icon('thumb-prev.png'), click: () => cmd('prev') },
        { tooltip: S('back', 'Назад'), icon: icon('thumb-back.png'), click: () => cmd('back') },
        { tooltip: state.playing ? S('pause', 'Пауза') : S('play', 'Воспроизвести'), icon: icon(state.playing ? 'thumb-pause.png' : 'thumb-play.png'), click: () => cmd('toggle') },
        { tooltip: S('fwd', 'Вперёд'), icon: icon('thumb-fwd.png'), click: () => cmd('fwd') },
        { tooltip: S('nextChapter', 'Следующая глава'), icon: icon('thumb-next.png'), click: () => cmd('next') },
      ] : []);
    }
  }
  if (state.hasBook && state.progress > 0) main.setProgressBar(state.progress, { mode: state.playing ? 'normal' : 'paused' });
  else main.setProgressBar(-1);
}

/* ---------- mini player ---------- */

function createMini() {
  const { workArea } = screen.getPrimaryDisplay();
  mini = new BrowserWindow({
    width: 380, height: 104, x: workArea.x + workArea.width - 400, y: workArea.y + workArea.height - 124,
    frame: false, resizable: false, alwaysOnTop: true, skipTaskbar: true, show: false, transparent: false,
    backgroundColor: '#1a1c22', maximizable: false, minimizable: false, fullscreenable: false,
    webPreferences: { preload: path.join(ROOT, 'preload-mini.js'), contextIsolation: true, sandbox: true },
  });
  mini.loadFile(path.join(ROOT, 'renderer', 'mini.html'));
  mini.on('closed', () => { mini = null; buildTrayMenu(); sendPopupState(); });
  mini.webContents.on('did-finish-load', () => mini?.webContents.send('mini:state', state));
}

function toggleMini(force) {
  if (!mini) createMini();
  const show = force ?? !mini.isVisible();
  if (show) { mini.showInactive(); mini.webContents.send('mini:state', state); } else mini.hide();
  buildTrayMenu();
  sendPopupState();
}

/* ---------- calls (microphone used by another app) ---------- */

// Windows records microphone usage per app in the registry; an entry with
// LastUsedTimeStop = 0 means that app is using the microphone right now.
const MIC_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\CapabilityAccessManager\\ConsentStore\\microphone';
let callTimer = null;
let inCall = false;
function pollMicrophone() {
  execFile('reg', ['query', MIC_KEY, '/s', '/v', 'LastUsedTimeStop'], { windowsHide: true }, (err, out) => {
    if (err && !out) return;
    const self = path.basename(process.execPath).toLowerCase();
    let key = '';
    let active = false;
    for (const line of String(out).split(/\r?\n/)) {
      if (line.startsWith('HKEY_')) key = line.toLowerCase();
      else if (/LastUsedTimeStop\s+REG_QWORD\s+0x0\s*$/i.test(line) && !key.includes(self) && !key.includes('audiora')) active = true;
    }
    if (active !== inCall) {
      inCall = active;
      cmd('call', active);
    }
  });
}
function updateCallWatch() {
  const want = process.platform === 'win32' && settings.pauseOnCall && (state.playing || inCall);
  if (want && !callTimer) { pollMicrophone(); callTimer = setInterval(pollMicrophone, 2500); }
  if (!want && callTimer) { clearInterval(callTimer); callTimer = null; }
}

/* ---------- setup ---------- */

function init(mainWindow) {
  main = mainWindow;
  createTray();

  main.on('closed', () => {
    main = null;
    if (mini && !mini.isDestroyed()) mini.destroy();
    if (popup && !popup.isDestroyed()) popup.destroy();
    if (tray) { tray.destroy(); tray = null; }
    clearInterval(callTimer); callTimer = null;
    app.quit();
  });
  main.on('close', (e) => {
    if (!app.isQuitting && settings.closeToTray) {
      e.preventDefault();
      main.hide();
    }
  });

  ipcMain.on('player:state', (_e, s) => {
    const prev = state;
    state = s;
    if (prev.title !== s.title || prev.playing !== s.playing || prev.chapter !== s.chapter || prev.hasBook !== s.hasBook
      || JSON.stringify(prev.recent) !== JSON.stringify(s.recent)) buildTrayMenu();
    updateTaskbar();
    updateCallWatch();
    if (mini && mini.isVisible()) mini.webContents.send('mini:state', s);
    if (popup && !popup.isDestroyed() && popup.isVisible()) sendPopupState();
  });
  ipcMain.on('tray:cmd', (_e, c, arg) => {
    if (c === 'hide') { hideTrayPopup(); return; }
    if (c === 'show') { hideTrayPopup(); showMain(); return; }
    if (c === 'mini') { toggleMini(); return; }
    if (c === 'quit') { hideTrayPopup(); app.isQuitting = true; app.quit(); return; }
    if (c === 'openBook') hideTrayPopup();
    cmd(c, arg);
  });
  ipcMain.on('tray:size', (_e, h) => {
    const nh = Math.max(120, Math.min(640, Math.round(Number(h) || 0)));
    if (!popup || popup.isDestroyed() || nh === popupH) return;
    popupH = nh;
    if (popup.isVisible()) placePopup(); else popup.setSize(POPUP_W, popupH);
  });
  ipcMain.on('shell:settings', (_e, s) => { settings = { ...settings, ...s }; updateCallWatch(); });
  ipcMain.on('shell:strings', (_e, s) => { strings = s || {}; lastThumb = ''; buildTrayMenu(); updateTaskbar(); });
  ipcMain.on('mini:cmd', (_e, c, arg) => {
    if (c === 'expand') { showMain(); return; }
    if (c === 'close') { toggleMini(false); return; }
    cmd(c, arg);
  });
  ipcMain.on('mini:toggle', (_e, v) => toggleMini(v));
  ipcMain.handle('system:idle', () => powerMonitor.getSystemIdleTime());

  powerMonitor.on('lock-screen', () => { if (settings.pauseOnLock) cmd('lock'); });
}

module.exports = { init, showMain };
