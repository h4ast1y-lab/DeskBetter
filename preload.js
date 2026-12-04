const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('vitral', {
  status: () => ipcRenderer.invoke('status'),
  themes: {
    list: () => ipcRenderer.invoke('themes:list'),
    defaults: () => ipcRenderer.invoke('themes:defaults'),
    save: (t) => ipcRenderer.invoke('themes:save', t),
    remove: (id) => ipcRenderer.invoke('themes:remove', id),
    apply: (id) => ipcRenderer.invoke('themes:apply', id),
  },
  wallpapers: () => ipcRenderer.invoke('wallpapers:list'),
  media: {
    now: () => ipcRenderer.invoke('media:now'),
    command: (c) => ipcRenderer.invoke('media:command', c),
    onChange: (fn) => ipcRenderer.on('media', (_e, np) => fn(np)),
  },
  pickFolder: () => ipcRenderer.invoke('pick:folder'),
  pickProgram: () => ipcRenderer.invoke('pick:program'),
  onApplied: (fn) => ipcRenderer.on('theme-applied', (_e, r) => fn(r)),
});
