'use strict';
const { contextBridge, ipcRenderer, webUtils, webFrame } = require('electron');

const on = (ch) => (cb) => {
  const fn = (_e, ...a) => cb(...a);
  ipcRenderer.on(ch, fn);
  return () => ipcRenderer.removeListener(ch, fn);
};

contextBridge.exposeInMainWorld('api', {
  loadLibrary: () => ipcRenderer.invoke('library:load'),
  saveLibrary: (data) => ipcRenderer.send('library:save', data),
  saveLibrarySync: (data) => ipcRenderer.sendSync('library:save-sync', data),
  pickFolders: (title) => ipcRenderer.invoke('dialog:folders', title),
  pickFolder: (title, def) => ipcRenderer.invoke('dialog:folder', title, def),
  pickFiles: (title, filterName) => ipcRenderer.invoke('dialog:files', title, filterName),
  pickImage: (title) => ipcRenderer.invoke('dialog:image', title),
  pickText: () => ipcRenderer.invoke('text:pick'),
  scan: (paths) => ipcRenderer.invoke('scan', paths),
  coverData: (url) => ipcRenderer.invoke('cover:data', url),
  exists: (p) => ipcRenderer.invoke('exists', p),
  reveal: (p) => ipcRenderer.invoke('reveal', p),
  openExternal: (url) => ipcRenderer.invoke('open-external', url),
  confirm: (msg, detail, yes, no) => ipcRenderer.invoke('confirm', msg, detail, yes, no),
  saveText: (opts) => ipcRenderer.invoke('save-text', opts),
  openText: (opts) => ipcRenderer.invoke('open-text', opts),
  saveImage: (opts) => ipcRenderer.invoke('save-image', opts),
  pathForFile: (file) => webUtils.getPathForFile(file),
  locale: () => ipcRenderer.invoke('app:locale'),
  defaultLibraryDir: () => ipcRenderer.invoke('app:default-library-dir'),
  version: () => ipcRenderer.invoke('app:version'),
  reload: () => ipcRenderer.invoke('app:reload'),
  voiceSave: (buf) => ipcRenderer.invoke('voice:save', buf),
  voiceDelete: (file) => ipcRenderer.invoke('voice:delete', file),
  voiceGc: (keep) => ipcRenderer.invoke('voice:gc', keep),
  setZoom: (f) => webFrame.setZoomFactor(f),
  getZoom: () => webFrame.getZoomFactor(),
  systemIdle: () => ipcRenderer.invoke('system:idle'),
  setFullScreen: (v) => ipcRenderer.send('win:fullscreen', v),
  setTitleBar: (o) => ipcRenderer.send('win:titlebar', o),

  onScanProgress: on('scan-progress'),
  onOpenPaths: on('open-paths'),
  onPlayerCmd: on('player:cmd'),
  sendState: (s) => ipcRenderer.send('player:state', s),
  shellSettings: (s) => ipcRenderer.send('shell:settings', s),
  shellStrings: (s) => ipcRenderer.send('shell:strings', s),
  toggleMini: (v) => ipcRenderer.send('mini:toggle', v),

  cover: {
    fromUrl: (id, url) => ipcRenderer.invoke('cover:from-url', id, url),
    fromFile: (id, file) => ipcRenderer.invoke('cover:from-file', id, file),
    fromBuffer: (id, buf) => ipcRenderer.invoke('cover:from-buffer', id, buf),
    fromClipboard: () => ipcRenderer.invoke('clipboard:image'),
  },
  catalog: {
    search: (q) => ipcRenderer.invoke('catalog:search', q),
    item: (id) => ipcRenderer.invoke('catalog:item', id),
    download: (item) => ipcRenderer.invoke('catalog:download', item),
    cancel: (id) => ipcRenderer.invoke('catalog:cancel', id),
    onProgress: on('download:progress'),
  },
  feed: (url) => ipcRenderer.invoke('feed:fetch', url),
  metaSearch: (q) => ipcRenderer.invoke('meta:search', q),
  yt: {
    info: (url) => ipcRenderer.invoke('yt:info', url),
    parse: (url) => ipcRenderer.invoke('yt:parse', url),
    search: (q) => ipcRenderer.invoke('yt:search', q),
    account: (fresh) => ipcRenderer.invoke('yt:account', fresh),
    signIn: () => ipcRenderer.invoke('yt:signIn'),
    signOut: () => ipcRenderer.invoke('yt:signOut'),
    cmd: (op, val) => ipcRenderer.send('yt:cmd', op, val),
    onState: on('yt:state'),
    onVideoVisible: on('yt:video-visible'),
  },
  text: (id, file) => ipcRenderer.invoke('text:get', id, file),
  zipImport: (zip, dir) => ipcRenderer.invoke('zip:import', zip, dir),
  onZipProgress: on('zip:progress'),
  setWatched: (roots) => ipcRenderer.send('watch:set', roots),
  onWatchChanged: on('watch:changed'),
  convert: (job) => ipcRenderer.invoke('convert:m4b', job),
  convertCancel: () => ipcRenderer.invoke('convert:cancel'),
  onConvertProgress: on('convert:progress'),
  detectSilences: (file, duration) => ipcRenderer.invoke('silences:detect', file, duration),
  cancelSilences: () => ipcRenderer.invoke('silences:cancel'),
  onSilencesProgress: on('silences:progress'),

  update: {
    check: () => ipcRenderer.invoke('update:check'),
    state: () => ipcRenderer.invoke('update:state'),
    install: () => ipcRenderer.invoke('update:install'),
    onState: on('update:state'),
  },
});
