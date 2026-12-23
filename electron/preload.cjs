const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('bnisDesktop', {
  isElectron: true,
  getAppVersion: () => ipcRenderer.invoke('bnis:getAppVersion'),
  getDbPath: () => ipcRenderer.invoke('bnis:getDbPath'),
  getAllCenters: () => ipcRenderer.invoke('bnis:getAllCenters'),
  saveCenter: (center) => ipcRenderer.invoke('bnis:saveCenter', center),
  deleteCenter: (centerId) => ipcRenderer.invoke('bnis:deleteCenter', centerId),
  getAllChildren: () => ipcRenderer.invoke('bnis:getAllChildren'),
  saveChild: (child) => ipcRenderer.invoke('bnis:saveChild', child),
  saveChildrenBulk: (children) => ipcRenderer.invoke('bnis:saveChildrenBulk', children),
  deleteChild: (childId) => ipcRenderer.invoke('bnis:deleteChild', childId),
  getSettings: () => ipcRenderer.invoke('bnis:getSettings'),
  saveSettings: (settings) => ipcRenderer.invoke('bnis:saveSettings', settings),
  getSnapshots: () => ipcRenderer.invoke('bnis:getSnapshots'),
  saveSnapshot: (snapshot) => ipcRenderer.invoke('bnis:saveSnapshot', snapshot),
  replaceAllData: (centers, children) => ipcRenderer.invoke('bnis:replaceAllData', centers, children),
  checkForUpdates: (feedUrl) => ipcRenderer.invoke('bnis:checkForUpdates', feedUrl),
  downloadAndInstallUpdate: (downloadUrl) => ipcRenderer.invoke('bnis:downloadAndInstallUpdate', downloadUrl),
});
