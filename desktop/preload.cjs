'use strict'
const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('Yejian', {
  isDesktop: true,
  keyboard: () => {},
  autoUpdate: (local) => ipcRenderer.send('yejian:autoUpdate', Number(local || 0)),
  refreshPack: (local) => ipcRenderer.send('yejian:refreshPack', Number(local || 0)),
  updates: () => ipcRenderer.send('yejian:updates'),
  installUpdate: () => ipcRenderer.send('yejian:installUpdate'),
  hasMediaPermission: () => true,
  requestMediaPermission: () => ipcRenderer.send('yejian:requestMediaPermission'),
  listMedia: (bucket, query) => ipcRenderer.sendSync('yejian:listMedia', String(bucket || 'all'), String(query || '')),
  hasStoragePermission: () => true,
  requestStoragePermission: () => ipcRenderer.send('yejian:requestStoragePermission'),
  listLocalDir: (relPath, mode, query) =>
    ipcRenderer.sendSync('yejian:listLocalDir', String(relPath || ''), String(mode || 'image'), String(query || '')),
  readLocalText: (relPath) => ipcRenderer.sendSync('yejian:readLocalText', String(relPath || '')),
  paired: () => Boolean(ipcRenderer.sendSync('yejian:paired')),
  draft: (action, input) => ipcRenderer.send('yejian:draft', String(action || ''), String(input || '')),
  prepare: (json) => ipcRenderer.send('yejian:prepare', String(json || '')),
})
