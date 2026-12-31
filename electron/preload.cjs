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
  getAllAttendance: () => ipcRenderer.invoke('bnis:getAllAttendance'),
  saveAttendance: (record) => ipcRenderer.invoke('bnis:saveAttendance', record),
  deleteAttendance: (attendanceId) => ipcRenderer.invoke('bnis:deleteAttendance', attendanceId),
  getSettings: () => ipcRenderer.invoke('bnis:getSettings'),
  saveSettings: (settings) => ipcRenderer.invoke('bnis:saveSettings', settings),
  getSnapshots: () => ipcRenderer.invoke('bnis:getSnapshots'),
  saveSnapshot: (snapshot) => ipcRenderer.invoke('bnis:saveSnapshot', snapshot),
  replaceAllData: (centers, children, attendance) =>
    ipcRenderer.invoke('bnis:replaceAllData', centers, children, attendance),
  getEncryptionStatus: () => ipcRenderer.invoke('bnis:getEncryptionStatus'),
  getVaultMeta: () => ipcRenderer.invoke('bnis:getVaultMeta'),
  saveVaultMeta: (meta) => ipcRenderer.invoke('bnis:saveVaultMeta', meta),
  checkForUpdates: (feedUrl) => ipcRenderer.invoke('bnis:checkForUpdates', feedUrl),
  downloadAndInstallUpdate: (downloadUrl) => ipcRenderer.invoke('bnis:downloadAndInstallUpdate', downloadUrl),
  onUpdateDownloadProgress: (callback) => {
    const handler = (_event, payload) => {
      if (typeof callback === 'function') callback(payload);
    };
    ipcRenderer.on('bnis:updateDownloadProgress', handler);
    return () => ipcRenderer.removeListener('bnis:updateDownloadProgress', handler);
  },
  openOfficialReleasePage: (url) => ipcRenderer.invoke('bnis:openOfficialReleasePage', url),
  getPackageInfo: () => ipcRenderer.invoke('bnis:getPackageInfo'),
  openSystemLocation: (target) => ipcRenderer.invoke('bnis:openSystemLocation', target),
  readLicenseDocument: (docId) => ipcRenderer.invoke('bnis:readLicenseDocument', docId),
  launchUninstaller: () => ipcRenderer.invoke('bnis:launchUninstaller'),
  getAuditLogs: () => ipcRenderer.invoke('bnis:getAuditLogs'),
  saveAuditLog: (entry) => ipcRenderer.invoke('bnis:saveAuditLog', entry),
  chooseUsbBackupDirectory: () => ipcRenderer.invoke('bnis:chooseUsbBackupDirectory'),
  checkUsbBackupDirectory: (dirPath) => ipcRenderer.invoke('bnis:checkUsbBackupDirectory', dirPath),
  writeUsbEncryptedBackup: (dirPath, filename, encryptedJson) =>
    ipcRenderer.invoke('bnis:writeUsbEncryptedBackup', dirPath, filename, encryptedJson),
});
