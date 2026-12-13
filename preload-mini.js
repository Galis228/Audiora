'use strict';
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('mini', {
  onState: (cb) => ipcRenderer.on('mini:state', (_e, s) => cb(s)),
  cmd: (c, arg) => ipcRenderer.send('mini:cmd', c, arg),
});
