'use strict';
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('trayApi', {
  onState: (cb) => ipcRenderer.on('tray:state', (_e, s) => cb(s)),
  onShow: (cb) => ipcRenderer.on('tray:show', () => cb()),
  cmd: (c, arg) => ipcRenderer.send('tray:cmd', c, arg),
  size: (h) => ipcRenderer.send('tray:size', h),
});
