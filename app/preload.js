const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('overlay', {
  getBuilds: () => ipcRenderer.invoke('get-builds'),
  openBuilds: () => ipcRenderer.invoke('open-builds'),
  resetBuilds: () => ipcRenderer.invoke('reset-builds'),
  importRunes: (page) => ipcRenderer.invoke('import-runes', page),
  setSpells: (a, b) => ipcRenderer.invoke('set-spells', a, b),
  installUpdate: () => ipcRenderer.invoke('install-update'),
  appVersion: () => ipcRenderer.invoke('app-version'),
  onUpdate: (cb) => ipcRenderer.on('update', (_e, d) => cb(d)),
  onBuildsUpdated: (cb) => ipcRenderer.on('builds-updated', (_e, d) => cb(d)),
  setMode: (m) => ipcRenderer.send('set-mode', m),
  setClickThrough: (on) => ipcRenderer.send('set-clickthrough', on),
  openUrl: (u) => ipcRenderer.send('open-url', u),
  quit: () => ipcRenderer.send('quit'),
  hide: () => ipcRenderer.send('minimize'),
  onGame: (cb) => ipcRenderer.on('game', (_e, d) => cb(d)),
  onMode: (cb) => ipcRenderer.on('mode', (_e, d) => cb(d)),
  onNav: (cb) => ipcRenderer.on('nav', (_e, d) => cb(d)),
  onClickThrough: (cb) => ipcRenderer.on('clickthrough', (_e, d) => cb(d)),
  onToggleMode: (cb) => ipcRenderer.on('toggle-mode', () => cb())
});
