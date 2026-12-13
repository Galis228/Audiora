'use strict';
const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('api', {
  loadLibrary: () => ipcRenderer.invoke('library:load'),
  saveLibrary: (data) => ipcRenderer.send('library:save', data),
  saveLibrarySync: (data) => ipcRenderer.sendSync('library:save-sync', data),
  pickFolders: () => ipcRenderer.invoke('dialog:folders'),
  pickFiles: () => ipcRenderer.invoke('dialog:files'),
  scan: (paths) => ipcRenderer.invoke('scan', paths),
  coverData: (url) => ipcRenderer.invoke('cover:data', url),
  exists: (p) => ipcRenderer.invoke('exists', p),
  reveal: (p) => ipcRenderer.invoke('reveal', p),
  confirm: (msg, detail) => ipcRenderer.invoke('confirm', msg, detail),
  pathForFile: (file) => webUtils.getPathForFile(file),
  onScanProgress: (cb) => ipcRenderer.on('scan-progress', (_e, d) => cb(d)),
  version: () => ipcRenderer.invoke('app:version'),
  update: {
    check: () => ipcRenderer.invoke('update:check'),
    state: () => ipcRenderer.invoke('update:state'),
    install: () => ipcRenderer.invoke('update:install'),
    onState: (cb) => ipcRenderer.on('update:state', (_e, s) => cb(s)),
  },
});
