const { contextBridge, ipcRenderer } = require('electron');

const media = {
  now: () => ipcRenderer.invoke('media:now'),
  command: (c) => ipcRenderer.invoke('media:command', c),
  onChange: (fn) => ipcRenderer.on('media', (_e, np) => fn(np)),
};

if (location.protocol === 'vitral:') {
  // Anfitrião dos cartões da área de trabalho.
  contextBridge.exposeInMainWorld('vitral', {
    desktop: {
      getLayout: () => ipcRenderer.invoke('desktop:getLayout'),
      onTheme: (fn) => ipcRenderer.on('desktop:theme', (_e, payload) => fn(payload)),
      setCard: (name, spec) => ipcRenderer.invoke('desktop:setCard', name, spec),
      openUrl: (url) => ipcRenderer.invoke('desktop:openUrl', url),
      siteIcon: (url) => ipcRenderer.invoke('desktop:siteIcon', url),
      gallery: () => ipcRenderer.invoke('desktop:gallery'),
      openGallery: () => ipcRenderer.invoke('desktop:openGallery'),
    },
    media,
  });
} else {
  // Editor de temas.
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
    media,
    pickFolder: () => ipcRenderer.invoke('pick:folder'),
    pickProgram: () => ipcRenderer.invoke('pick:program'),
    onApplied: (fn) => ipcRenderer.on('theme-applied', (_e, r) => fn(r)),
  });
}
