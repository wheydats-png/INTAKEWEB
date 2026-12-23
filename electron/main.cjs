const path = require('path');
const { app, BrowserWindow, ipcMain } = require('electron');
const db = require('./sqlite-db.cjs');

let mainWindow = null;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1024,
    minHeight: 680,
    title: 'BNIS Intake — DSWD Region XII SFP CY 2026',
    backgroundColor: '#F2F5FA',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  if (process.env.VITE_DEV_SERVER_URL) {
    mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL);
  } else {
    mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }
}

app.whenReady().then(() => {
  ipcMain.handle('bnis:getDbPath', () => db.getDbPath());
  ipcMain.handle('bnis:getAllCenters', () => db.getAllCenters());
  ipcMain.handle('bnis:saveCenter', (_e, center) => db.saveCenter(center));
  ipcMain.handle('bnis:deleteCenter', (_e, centerId) => db.deleteCenter(centerId));
  ipcMain.handle('bnis:getAllChildren', () => db.getAllChildren());
  ipcMain.handle('bnis:saveChild', (_e, child) => db.saveChild(child));
  ipcMain.handle('bnis:saveChildrenBulk', (_e, children) => db.saveChildrenBulk(children));
  ipcMain.handle('bnis:deleteChild', (_e, childId) => db.deleteChild(childId));
  ipcMain.handle('bnis:getSettings', () => db.getSettings());
  ipcMain.handle('bnis:saveSettings', (_e, settings) => db.saveSettings(settings));
  ipcMain.handle('bnis:getSnapshots', () => db.getSnapshots());
  ipcMain.handle('bnis:saveSnapshot', (_e, snapshot) => db.saveSnapshot(snapshot));
  ipcMain.handle('bnis:replaceAllData', (_e, centers, children) => db.replaceAllData(centers, children));

  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
