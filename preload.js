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
      getBoxes: () => ipcRenderer.invoke('boxes:get'),
      onBoxes: (fn) => ipcRenderer.on('boxes:state', (_e, data) => fn(data)),
      updateBoxes: (op) => ipcRenderer.invoke('boxes:update', op),
      itemIcon: (id) => ipcRenderer.invoke('boxes:icon', id),
      openItem: (id) => ipcRenderer.invoke('boxes:open', id),
      itemMenu: (id) => ipcRenderer.invoke('boxes:itemMenu', id),
      boxMenu: (id) => ipcRenderer.invoke('boxes:boxMenu', id),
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
    boxes: {
      get: () => ipcRenderer.invoke('boxes:get'),
      update: (op) => ipcRenderer.invoke('boxes:update', op),
    },
    onOpenTab: (fn) => ipcRenderer.on('open-tab', (_e, r) => fn(r)),
    onApplied: (fn) => ipcRenderer.on('theme-applied', (_e, r) => fn(r)),
  });
}
