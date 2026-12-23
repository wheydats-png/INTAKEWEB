import { AppSettings, AttendanceRecord, BackupPayload, Center, ChildRecord, LocalSnapshot } from '../types/bnis';
import { generateId } from '../utils/formatters';
import { DEFAULT_UPDATE_FEED_URL } from '../utils/updater';

const DB_NAME = 'BNISIntakeDB';
const DB_VERSION = 2;
const STORE_CENTERS = 'centers';
const STORE_CHILDREN = 'children';
const STORE_ATTENDANCE = 'attendance';
const STORE_SETTINGS = 'settings';
const STORE_SNAPSHOTS = 'snapshots';

export const DEFAULT_SETTINGS: AppSettings = {
  id: 'singleton',
  theme: 'light',
  defaultPaperSize: 'legal',
  customLogoDataUrl: null,
  lguLogoDataUrl: null,
  bagongPilipinasLogoDataUrl: null,
  updateFeedUrl: DEFAULT_UPDATE_FEED_URL,
  lastUpdateCheckAt: null,
  pinEnabled: false,
  pinHash: null,
  pinSalt: null,
  lastBackupAt: null,
  backupReminderDismissedAt: null,
  helpLanguage: 'en',
  schemaVersion: DB_VERSION,
};

let dbPromise: Promise<IDBDatabase> | null = null;

function openIndexedDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (event) => {
      const db = (event.target as IDBOpenDBRequest).result;
      // Forward-only, update-safe migrations: NEVER drop or clear existing stores!
      if (!db.objectStoreNames.contains(STORE_CENTERS)) {
        db.createObjectStore(STORE_CENTERS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_CHILDREN)) {
        const childStore = db.createObjectStore(STORE_CHILDREN, { keyPath: 'id' });
        childStore.createIndex('by_centerId', 'centerId', { unique: false });
        childStore.createIndex('by_childCode', 'childCode', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_ATTENDANCE)) {
        const attendanceStore = db.createObjectStore(STORE_ATTENDANCE, { keyPath: 'id' });
        attendanceStore.createIndex('by_centerId', 'centerId', { unique: false });
        attendanceStore.createIndex('by_date', 'date', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_SETTINGS)) {
        db.createObjectStore(STORE_SETTINGS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_SNAPSHOTS)) {
        db.createObjectStore(STORE_SNAPSHOTS, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

async function idbGetAll<T>(storeName: string): Promise<T[]> {
  const db = await openIndexedDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).getAll();
    req.onsuccess = () => resolve(req.result as T[]);
    req.onerror = () => reject(req.error);
  });
}

async function idbPut<T>(storeName: string, item: T): Promise<void> {
  const db = await openIndexedDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).put(item);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function idbPutBulk<T>(storeName: string, items: T[]): Promise<void> {
  const db = await openIndexedDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    for (const item of items) {
      store.put(item);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function idbDelete(storeName: string, key: string): Promise<void> {
  const db = await openIndexedDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function idbReplaceStore<T>(storeName: string, items: T[]): Promise<void> {
  const db = await openIndexedDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    store.clear();
    for (const item of items) {
      store.put(item);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export const storageAdapter = {
  isElectronDesktop(): boolean {
    return typeof window !== 'undefined' && Boolean(window.bnisDesktop?.isElectron);
  },

  async getStorageInfo(): Promise<{ mode: 'SQLite (Windows Desktop)' | 'IndexedDB (Offline PWA)'; location: string }> {
    if (this.isElectronDesktop()) {
      const dbPath = await window.bnisDesktop!.getDbPath();
      return { mode: 'SQLite (Windows Desktop)', location: dbPath };
    }
    return { mode: 'IndexedDB (Offline PWA)', location: 'Browser Local IndexedDB (BNISIntakeDB v2)' };
  },

  async loadAll(): Promise<{
    centers: Center[];
    children: ChildRecord[];
    attendance: AttendanceRecord[];
    settings: AppSettings;
    snapshots: LocalSnapshot[];
  }> {
    if (this.isElectronDesktop()) {
      const [centers, children, attendance, rawSettings, snapshots] = await Promise.all([
        window.bnisDesktop!.getAllCenters(),
        window.bnisDesktop!.getAllChildren(),
        window.bnisDesktop!.getAllAttendance ? window.bnisDesktop!.getAllAttendance() : Promise.resolve([]),
        window.bnisDesktop!.getSettings(),
        window.bnisDesktop!.getSnapshots(),
      ]);
      const mergedElectronSettings: AppSettings = {
        ...DEFAULT_SETTINGS,
        ...(rawSettings || {}),
        schemaVersion: DB_VERSION,
      };
      if (!mergedElectronSettings.updateFeedUrl?.trim()) {
        mergedElectronSettings.updateFeedUrl = DEFAULT_UPDATE_FEED_URL;
      }
      return {
        centers,
        children,
        attendance: attendance || [],
        settings: mergedElectronSettings,
        snapshots: snapshots.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      };
    }

    const [centers, children, attendance, settingsList, snapshots] = await Promise.all([
      idbGetAll<Center>(STORE_CENTERS),
      idbGetAll<ChildRecord>(STORE_CHILDREN),
      idbGetAll<AttendanceRecord>(STORE_ATTENDANCE),
      idbGetAll<AppSettings>(STORE_SETTINGS),
      idbGetAll<LocalSnapshot>(STORE_SNAPSHOTS),
    ]);

    const settings: AppSettings = {
      ...DEFAULT_SETTINGS,
      ...(settingsList[0] || {}),
      schemaVersion: DB_VERSION,
    };
    if (!settings.updateFeedUrl?.trim()) {
      settings.updateFeedUrl = DEFAULT_UPDATE_FEED_URL;
    }
    return {
      centers,
      children,
      attendance: attendance || [],
      settings,
      snapshots: snapshots.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    };
  },

  async saveCenter(center: Center): Promise<void> {
    if (this.isElectronDesktop()) {
      await window.bnisDesktop!.saveCenter(center);
      return;
    }
    await idbPut(STORE_CENTERS, center);
  },

  async deleteCenter(centerId: string, childIds: string[], attendanceIds: string[] = []): Promise<void> {
    if (this.isElectronDesktop()) {
      await window.bnisDesktop!.deleteCenter(centerId);
      return;
    }
    await idbDelete(STORE_CENTERS, centerId);
    for (const cid of childIds) {
      await idbDelete(STORE_CHILDREN, cid);
    }
    for (const aid of attendanceIds) {
      await idbDelete(STORE_ATTENDANCE, aid);
    }
  },

  async saveChild(child: ChildRecord): Promise<void> {
    if (this.isElectronDesktop()) {
      await window.bnisDesktop!.saveChild(child);
      return;
    }
    await idbPut(STORE_CHILDREN, child);
  },

  async saveChildrenBulk(children: ChildRecord[]): Promise<void> {
    if (this.isElectronDesktop()) {
      await window.bnisDesktop!.saveChildrenBulk(children);
      return;
    }
    await idbPutBulk(STORE_CHILDREN, children);
  },

  async deleteChild(childId: string): Promise<void> {
    if (this.isElectronDesktop()) {
      await window.bnisDesktop!.deleteChild(childId);
      return;
    }
    await idbDelete(STORE_CHILDREN, childId);
  },

  async saveAttendance(record: AttendanceRecord): Promise<void> {
    if (this.isElectronDesktop()) {
      if (window.bnisDesktop!.saveAttendance) {
        await window.bnisDesktop!.saveAttendance(record);
      }
      return;
    }
    await idbPut(STORE_ATTENDANCE, record);
  },

  async deleteAttendance(attendanceId: string): Promise<void> {
    if (this.isElectronDesktop()) {
      if (window.bnisDesktop!.deleteAttendance) {
        await window.bnisDesktop!.deleteAttendance(attendanceId);
      }
      return;
    }
    await idbDelete(STORE_ATTENDANCE, attendanceId);
  },

  async saveSettings(settings: AppSettings): Promise<void> {
    if (this.isElectronDesktop()) {
      await window.bnisDesktop!.saveSettings(settings);
      return;
    }
    await idbPut(STORE_SETTINGS, settings);
  },

  async createSnapshot(
    reason: string,
    centers: Center[],
    children: ChildRecord[],
    attendance: AttendanceRecord[] = []
  ): Promise<LocalSnapshot> {
    const snapshot: LocalSnapshot = {
      id: generateId('snap'),
      createdAt: new Date().toISOString(),
      reason,
      centerCount: centers.length,
      childCount: children.length,
      payload: {
        app: 'BNIS Intake DSWD XII',
        schemaVersion: DB_VERSION,
        exportedAt: new Date().toISOString(),
        centers,
        children,
        attendance,
      },
    };

    if (this.isElectronDesktop()) {
      await window.bnisDesktop!.saveSnapshot(snapshot);
      return snapshot;
    }

    await idbPut(STORE_SNAPSHOTS, snapshot);
    // Keep last 8 rolling snapshots to preserve storage space
    const all = await idbGetAll<LocalSnapshot>(STORE_SNAPSHOTS);
    if (all.length > 8) {
      const sorted = all.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      for (const old of sorted.slice(8)) {
        await idbDelete(STORE_SNAPSHOTS, old.id);
      }
    }
    return snapshot;
  },

  async importBackup(
    payload: BackupPayload,
    mode: 'merge' | 'replace',
    currentCenters: Center[],
    currentChildren: ChildRecord[],
    currentAttendance: AttendanceRecord[] = []
  ): Promise<{ centers: Center[]; children: ChildRecord[]; attendance: AttendanceRecord[] }> {
    // Create automatic safety snapshot before any restore/merge
    if (currentCenters.length > 0 || currentChildren.length > 0) {
      await this.createSnapshot(`Pre-${mode} safety snapshot`, currentCenters, currentChildren, currentAttendance);
    }

    const incomingAttendance = payload.attendance || [];
    let nextCenters: Center[];
    let nextChildren: ChildRecord[];
    let nextAttendance: AttendanceRecord[];

    if (mode === 'replace') {
      nextCenters = payload.centers;
      nextChildren = payload.children;
      nextAttendance = incomingAttendance;
    } else {
      const centerMap = new Map(currentCenters.map((c) => [c.id, c]));
      for (const inc of payload.centers) {
        centerMap.set(inc.id, inc);
      }
      const childMap = new Map(currentChildren.map((ch) => [ch.id, ch]));
      for (const inc of payload.children) {
        childMap.set(inc.id, inc);
      }
      const attMap = new Map(currentAttendance.map((a) => [a.id, a]));
      for (const inc of incomingAttendance) {
        attMap.set(inc.id, inc);
      }
      nextCenters = Array.from(centerMap.values());
      nextChildren = Array.from(childMap.values());
      nextAttendance = Array.from(attMap.values());
    }

    if (this.isElectronDesktop()) {
      await window.bnisDesktop!.replaceAllData(nextCenters, nextChildren, nextAttendance);
    } else {
      await idbReplaceStore(STORE_CENTERS, nextCenters);
      await idbReplaceStore(STORE_CHILDREN, nextChildren);
      await idbReplaceStore(STORE_ATTENDANCE, nextAttendance);
    }

    return { centers: nextCenters, children: nextChildren, attendance: nextAttendance };
  },
};
