import {
  AppSettings,
  AttendanceRecord,
  AuditLogEntry,
  BackupPayload,
  Center,
  ChildRecord,
  LocalSnapshot,
} from '../types/bnis';
import {
  EncryptedRecordEnvelope,
  VaultEncryptionMode,
  VaultMetaRecord,
  VaultStatusInfo,
  createPassphraseVault,
  decryptRecordWithKey,
  encryptRecordWithKey,
  generateNonExtractableDeviceKey,
  isEncryptedEnvelope,
  isWebCryptoAvailable,
  unlockPassphraseVault,
} from '../utils/cryptoVault';
import { generateId } from '../utils/formatters';
import { DEFAULT_UPDATE_FEED_URL } from '../utils/updater';

const DB_NAME = 'BNISIntakeDB';
const DB_VERSION = 4; // Forward-only v4 adds encrypted audit_logs store
const STORE_CENTERS = 'centers';
const STORE_CHILDREN = 'children';
const STORE_ATTENDANCE = 'attendance';
const STORE_SETTINGS = 'settings';
const STORE_SNAPSHOTS = 'snapshots';
const STORE_AUDIT_LOGS = 'audit_logs';
const STORE_VAULT_KEYS = '_vault_keys';

const DEVICE_KEY_RECORD_ID = 'device-aes256-key';
const VAULT_META_RECORD_ID = 'vault-meta';

interface DeviceKeyEntry {
  id: typeof DEVICE_KEY_RECORD_ID;
  key: CryptoKey;
  createdAt: string;
}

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
  usbBackupDirPath: null,
  lastUsbBackupAt: null,
  autoDailySnapshotEnabled: true,
  lastAutoSnapshotDate: null,
  helpLanguage: 'en',
  privacyAgreementAccepted: false,
  privacyAgreementVersion: null,
  privacyAcceptedAt: null,
  privacyAcceptedBy: null,
  schemaVersion: DB_VERSION,
};

let dbPromise: Promise<IDBDatabase> | null = null;
let activeVaultKey: CryptoKey | null = null;
let activeVaultMode: VaultEncryptionMode = 'device-key';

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
      if (!db.objectStoreNames.contains(STORE_AUDIT_LOGS)) {
        const auditStore = db.createObjectStore(STORE_AUDIT_LOGS, { keyPath: 'id' });
        auditStore.createIndex('by_timestamp', 'timestamp', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_VAULT_KEYS)) {
        db.createObjectStore(STORE_VAULT_KEYS, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

async function idbGetOne<T>(storeName: string, key: string): Promise<T | null> {
  const db = await openIndexedDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).get(key);
    req.onsuccess = () => resolve((req.result as T) ?? null);
    req.onerror = () => reject(req.error);
  });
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

async function readVaultMeta(): Promise<VaultMetaRecord | null> {
  if (typeof window !== 'undefined' && window.bnisDesktop?.isElectron && window.bnisDesktop.getVaultMeta) {
    const raw = await window.bnisDesktop.getVaultMeta();
    if (raw && typeof raw === 'object' && (raw as VaultMetaRecord).id === VAULT_META_RECORD_ID) {
      return raw as VaultMetaRecord;
    }
    return null;
  }
  return idbGetOne<VaultMetaRecord>(STORE_VAULT_KEYS, VAULT_META_RECORD_ID);
}

async function writeVaultMeta(meta: VaultMetaRecord): Promise<void> {
  if (typeof window !== 'undefined' && window.bnisDesktop?.isElectron && window.bnisDesktop.saveVaultMeta) {
    await window.bnisDesktop.saveVaultMeta(meta);
    return;
  }
  await idbPut(STORE_VAULT_KEYS, meta);
}

async function getOrCreateDeviceKey(): Promise<CryptoKey> {
  const existing = await idbGetOne<DeviceKeyEntry>(STORE_VAULT_KEYS, DEVICE_KEY_RECORD_ID);
  if (existing?.key) {
    return existing.key;
  }
  const key = await generateNonExtractableDeviceKey();
  await idbPut<DeviceKeyEntry>(STORE_VAULT_KEYS, {
    id: DEVICE_KEY_RECORD_ID,
    key,
    createdAt: new Date().toISOString(),
  });
  return key;
}

async function ensureBrowserVaultKey(): Promise<CryptoKey | null> {
  if (!isWebCryptoAvailable()) return null;
  if (activeVaultKey) return activeVaultKey;
  const meta = await readVaultMeta();
  if (meta?.passphraseEnabled) {
    // Passphrase vault is locked — caller must unlock via unlockVault(passphrase)
    return null;
  }
  const deviceKey = await getOrCreateDeviceKey();
  activeVaultKey = deviceKey;
  activeVaultMode = 'device-key';
  return deviceKey;
}

async function decryptMaybeEncrypted<T extends { id: string }>(
  raw: T | EncryptedRecordEnvelope,
  storeName: string,
  key: CryptoKey | null
): Promise<{ item: T; wasPlaintext: boolean } | null> {
  if (isEncryptedEnvelope(raw)) {
    if (!key) return null;
    try {
      const item = await decryptRecordWithKey<T>(raw, key, storeName);
      return { item, wasPlaintext: false };
    } catch {
      return null;
    }
  }
  return { item: raw as T, wasPlaintext: true };
}

async function encryptForBrowserStore<T extends { id: string }>(
  record: T,
  storeName: string
): Promise<T | EncryptedRecordEnvelope> {
  if (activeVaultMode === 'passphrase-vault' && !activeVaultKey) {
    throw new Error('Encrypted vault is locked. Unlock before writing data.');
  }
  const key = await ensureBrowserVaultKey();
  if (!key) {
    throw new Error('Encryption key unavailable. Unlock the vault before writing data.');
  }
  return encryptRecordWithKey(record, key, activeVaultMode, storeName);
}

/**
 * In Electron Desktop mode, sqlite-db.cjs ALWAYS encrypts every row on disk with AES-256-GCM + Windows DPAPI.
 * When the user additionally enables a Zero-Knowledge Master Passphrase, we ALSO encrypt records in the
 * renderer with the passphrase-derived DEK before sending over IPC (double-layer encryption).
 */
async function wrapForElectronIfPassphrase<T extends { id: string }>(
  record: T,
  storeName: string,
  routingFields?: Record<string, string>
): Promise<T> {
  if (activeVaultMode === 'passphrase-vault') {
    if (!activeVaultKey) {
      throw new Error('Encrypted vault is locked. Unlock before writing data.');
    }
    const env = await encryptRecordWithKey(record, activeVaultKey, 'passphrase-vault', storeName);
    return { ...env, ...(routingFields || {}) } as unknown as T;
  }
  return record;
}

async function unwrapList<T extends { id: string }>(
  rawList: (T | EncryptedRecordEnvelope)[],
  storeName: string,
  key: CryptoKey | null
): Promise<{ items: T[]; plaintextItems: T[] }> {
  const items: T[] = [];
  const plaintextItems: T[] = [];
  for (const raw of rawList) {
    const decoded = await decryptMaybeEncrypted<T>(raw, storeName, key);
    if (!decoded) continue;
    items.push(decoded.item);
    if (decoded.wasPlaintext) {
      plaintextItems.push(decoded.item);
    }
  }
  return { items, plaintextItems };
}

export const storageAdapter = {
  isElectronDesktop(): boolean {
    return typeof window !== 'undefined' && Boolean(window.bnisDesktop?.isElectron);
  },

  async initVault(): Promise<VaultStatusInfo> {
    const isElectron = this.isElectronDesktop();
    const meta = await readVaultMeta();

    if (meta?.passphraseEnabled) {
      activeVaultMode = 'passphrase-vault';
      if (!activeVaultKey) {
        return {
          encryptedAtRest: true,
          algorithm: 'AES-256-GCM',
          mode: 'passphrase-vault',
          passphraseEnabled: true,
          locked: true,
          keyProtection: isElectron
            ? 'Double-Layer: Master Passphrase (PBKDF2 310k) + Windows DPAPI'
            : 'Zero-Knowledge Master Passphrase (PBKDF2 310k + AES-256-GCM)',
          blindedIndexes: true,
        };
      }
      return {
        encryptedAtRest: true,
        algorithm: 'AES-256-GCM',
        mode: 'passphrase-vault',
        passphraseEnabled: true,
        locked: false,
        keyProtection: isElectron
          ? 'Double-Layer: Master Passphrase (PBKDF2 310k) + Windows DPAPI'
          : 'Zero-Knowledge Master Passphrase (PBKDF2 310k + AES-256-GCM)',
        blindedIndexes: true,
      };
    }

    activeVaultMode = 'device-key';
    if (!isElectron && isWebCryptoAvailable()) {
      activeVaultKey = await getOrCreateDeviceKey();
      return {
        encryptedAtRest: true,
        algorithm: 'AES-256-GCM',
        mode: 'device-key',
        passphraseEnabled: false,
        locked: false,
        keyProtection: 'Non-Extractable Device CryptoKey (AES-256-GCM)',
        blindedIndexes: true,
      };
    }

    if (isElectron && window.bnisDesktop?.getEncryptionStatus) {
      const desktopStatus = await window.bnisDesktop.getEncryptionStatus();
      return {
        encryptedAtRest: desktopStatus.active,
        algorithm: desktopStatus.algorithm,
        mode: 'device-key',
        passphraseEnabled: false,
        locked: false,
        keyProtection: desktopStatus.keyProtection,
        blindedIndexes: desktopStatus.blindedIndexes,
      };
    }

    return {
      encryptedAtRest: true,
      algorithm: 'AES-256-GCM',
      mode: 'device-key',
      passphraseEnabled: false,
      locked: false,
      keyProtection: 'Local AES-256-GCM Vault',
      blindedIndexes: true,
    };
  },

  async getVaultStatus(): Promise<VaultStatusInfo> {
    return this.initVault();
  },

  async unlockVault(passphrase: string): Promise<boolean> {
    const meta = await readVaultMeta();
    if (!meta?.passphraseEnabled) return true;
    const key = await unlockPassphraseVault(passphrase, meta);
    if (!key) return false;
    activeVaultKey = key;
    activeVaultMode = 'passphrase-vault';
    return true;
  },

  lockVault(): void {
    if (activeVaultMode === 'passphrase-vault') {
      activeVaultKey = null;
    }
  },

  async enablePassphraseVault(passphrase: string): Promise<{ ok: boolean; error?: string }> {
    if (!isWebCryptoAvailable()) {
      return { ok: false, error: 'Web Crypto API is unavailable in this browser.' };
    }
    if (passphrase.length < 8) {
      return { ok: false, error: 'Master Vault Passphrase must be at least 8 characters long.' };
    }

    // 1. Load all currently decrypted data before switching keys
    const snapshot = await this.loadAll();

    // 2. Create new 256-bit DEK wrapped by PBKDF2-SHA256 (310k iterations)
    const { dekKey, meta } = await createPassphraseVault(passphrase);

    // 3. Activate new key & persist vault metadata
    activeVaultKey = dekKey;
    activeVaultMode = 'passphrase-vault';
    await writeVaultMeta(meta);

    // 4. Re-encrypt EVERY single record across all stores under the new passphrase-protected Vault DEK
    await this.reencryptAllStores(snapshot);
    return { ok: true };
  },

  async changePassphraseVault(
    currentPassphrase: string,
    newPassphrase: string
  ): Promise<{ ok: boolean; error?: string }> {
    if (newPassphrase.length < 8) {
      return { ok: false, error: 'New Master Vault Passphrase must be at least 8 characters long.' };
    }
    const meta = await readVaultMeta();
    if (!meta?.passphraseEnabled) {
      return { ok: false, error: 'Master Vault Passphrase is not currently enabled.' };
    }
    const verifiedKey = await unlockPassphraseVault(currentPassphrase, meta);
    if (!verifiedKey) {
      return { ok: false, error: 'Current Master Vault Passphrase is incorrect.' };
    }

    // Load all decrypted data using verified key, rotate DEK + salt, and re-encrypt everything
    activeVaultKey = verifiedKey;
    activeVaultMode = 'passphrase-vault';
    const snapshot = await this.loadAll();

    const { dekKey: nextDekKey, meta: nextMeta } = await createPassphraseVault(newPassphrase);
    activeVaultKey = nextDekKey;
    activeVaultMode = 'passphrase-vault';
    await writeVaultMeta(nextMeta);
    await this.reencryptAllStores(snapshot);
    return { ok: true };
  },

  async disablePassphraseVault(currentPassphrase: string): Promise<{ ok: boolean; error?: string }> {
    const meta = await readVaultMeta();
    if (!meta?.passphraseEnabled) {
      return { ok: true };
    }
    const verifiedKey = await unlockPassphraseVault(currentPassphrase, meta);
    if (!verifiedKey) {
      return { ok: false, error: 'Current Master Vault Passphrase is incorrect.' };
    }

    // Load all decrypted data before switching back to automatic Device-Key AES-256-GCM
    activeVaultKey = verifiedKey;
    activeVaultMode = 'passphrase-vault';
    const snapshot = await this.loadAll();

    activeVaultMode = 'device-key';
    activeVaultKey = this.isElectronDesktop() ? null : await getOrCreateDeviceKey();

    await writeVaultMeta({
      id: VAULT_META_RECORD_ID,
      mode: 'device-key',
      passphraseEnabled: false,
      updatedAt: new Date().toISOString(),
    });

    await this.reencryptAllStores(snapshot);
    return { ok: true };
  },

  async reencryptAllStores(data: {
    centers: Center[];
    children: ChildRecord[];
    attendance: AttendanceRecord[];
    settings: AppSettings;
    snapshots: LocalSnapshot[];
    auditLogs?: AuditLogEntry[];
  }): Promise<void> {
    const auditLogs = data.auditLogs || [];
    if (this.isElectronDesktop()) {
      const encCenters = await Promise.all(
        data.centers.map((c) => wrapForElectronIfPassphrase(c, STORE_CENTERS))
      );
      const encChildren = await Promise.all(
        data.children.map((ch) =>
          wrapForElectronIfPassphrase(ch, STORE_CHILDREN, {
            centerId: ch.centerId,
            childCode: 'VAULT',
          })
        )
      );
      const encAttendance = await Promise.all(
        data.attendance.map((a) =>
          wrapForElectronIfPassphrase(a, STORE_ATTENDANCE, {
            centerId: a.centerId,
            date: 'VAULT',
          })
        )
      );
      await window.bnisDesktop!.replaceAllData(encCenters, encChildren, encAttendance);
      const encSettings = await wrapForElectronIfPassphrase(data.settings, STORE_SETTINGS);
      await window.bnisDesktop!.saveSettings(encSettings);
      for (const snap of data.snapshots) {
        const encSnap = await wrapForElectronIfPassphrase(snap, STORE_SNAPSHOTS, {
          createdAt: snap.createdAt,
        });
        await window.bnisDesktop!.saveSnapshot(encSnap);
      }
      if (window.bnisDesktop!.saveAuditLog) {
        for (const log of auditLogs) {
          const encLog = await wrapForElectronIfPassphrase(log, STORE_AUDIT_LOGS, {
            timestamp: log.timestamp,
            centerId: log.centerId || '',
          });
          await window.bnisDesktop!.saveAuditLog(encLog);
        }
      }
      return;
    }

    const [encCenters, encChildren, encAttendance, encSettings, encSnapshots, encAuditLogs] =
      await Promise.all([
        Promise.all(data.centers.map((c) => encryptForBrowserStore(c, STORE_CENTERS))),
        Promise.all(data.children.map((ch) => encryptForBrowserStore(ch, STORE_CHILDREN))),
        Promise.all(data.attendance.map((a) => encryptForBrowserStore(a, STORE_ATTENDANCE))),
        encryptForBrowserStore(data.settings, STORE_SETTINGS),
        Promise.all(data.snapshots.map((s) => encryptForBrowserStore(s, STORE_SNAPSHOTS))),
        Promise.all(auditLogs.map((l) => encryptForBrowserStore(l, STORE_AUDIT_LOGS))),
      ]);

    await Promise.all([
      idbReplaceStore(STORE_CENTERS, encCenters),
      idbReplaceStore(STORE_CHILDREN, encChildren),
      idbReplaceStore(STORE_ATTENDANCE, encAttendance),
      idbPut(STORE_SETTINGS, encSettings),
      idbReplaceStore(STORE_SNAPSHOTS, encSnapshots),
      idbReplaceStore(STORE_AUDIT_LOGS, encAuditLogs),
    ]);
  },

  async getStorageInfo(): Promise<{ mode: 'SQLite (Windows Desktop)' | 'IndexedDB (Offline PWA)'; location: string }> {
    if (this.isElectronDesktop()) {
      const dbPath = await window.bnisDesktop!.getDbPath();
      return { mode: 'SQLite (Windows Desktop)', location: dbPath };
    }
    return { mode: 'IndexedDB (Offline PWA)', location: 'Encrypted Local IndexedDB (AES-256-GCM · v4)' };
  },

  async loadAll(): Promise<{
    centers: Center[];
    children: ChildRecord[];
    attendance: AttendanceRecord[];
    settings: AppSettings;
    snapshots: LocalSnapshot[];
    auditLogs: AuditLogEntry[];
  }> {
    if (this.isElectronDesktop()) {
      const [rawCenters, rawChildren, rawAttendance, rawSettings, rawSnapshots, rawAuditLogs] = await Promise.all([
        window.bnisDesktop!.getAllCenters(),
        window.bnisDesktop!.getAllChildren(),
        window.bnisDesktop!.getAllAttendance ? window.bnisDesktop!.getAllAttendance() : Promise.resolve([]),
        window.bnisDesktop!.getSettings(),
        window.bnisDesktop!.getSnapshots(),
        window.bnisDesktop!.getAuditLogs ? window.bnisDesktop!.getAuditLogs() : Promise.resolve([]),
      ]);

      const key = activeVaultMode === 'passphrase-vault' ? activeVaultKey : null;
      const centersRes = await unwrapList<Center>(rawCenters as (Center | EncryptedRecordEnvelope)[], STORE_CENTERS, key);
      const childrenRes = await unwrapList<ChildRecord>(rawChildren as (ChildRecord | EncryptedRecordEnvelope)[], STORE_CHILDREN, key);
      const attendanceRes = await unwrapList<AttendanceRecord>(
        (rawAttendance || []) as (AttendanceRecord | EncryptedRecordEnvelope)[],
        STORE_ATTENDANCE,
        key
      );
      const snapshotsRes = await unwrapList<LocalSnapshot>(
        (rawSnapshots || []) as (LocalSnapshot | EncryptedRecordEnvelope)[],
        STORE_SNAPSHOTS,
        key
      );
      const auditLogsRes = await unwrapList<AuditLogEntry>(
        (rawAuditLogs || []) as (AuditLogEntry | EncryptedRecordEnvelope)[],
        STORE_AUDIT_LOGS,
        key
      );

      let decodedSettings: AppSettings | null = null;
      if (rawSettings) {
        const sDec = await decryptMaybeEncrypted<AppSettings>(
          rawSettings as AppSettings | EncryptedRecordEnvelope,
          STORE_SETTINGS,
          key
        );
        decodedSettings = sDec?.item || null;
      }

      const mergedElectronSettings: AppSettings = {
        ...DEFAULT_SETTINGS,
        ...(decodedSettings || {}),
        schemaVersion: DB_VERSION,
      };
      if (!mergedElectronSettings.updateFeedUrl?.trim()) {
        mergedElectronSettings.updateFeedUrl = DEFAULT_UPDATE_FEED_URL;
      }

      return {
        centers: centersRes.items,
        children: childrenRes.items,
        attendance: attendanceRes.items,
        settings: mergedElectronSettings,
        snapshots: snapshotsRes.items.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
        auditLogs: auditLogsRes.items.sort((a, b) => b.timestamp.localeCompare(a.timestamp)),
      };
    }

    const key = await ensureBrowserVaultKey();
    const [rawCenters, rawChildren, rawAttendance, rawSettingsList, rawSnapshots, rawAuditLogs] =
      await Promise.all([
        idbGetAll<Center | EncryptedRecordEnvelope>(STORE_CENTERS),
        idbGetAll<ChildRecord | EncryptedRecordEnvelope>(STORE_CHILDREN),
        idbGetAll<AttendanceRecord | EncryptedRecordEnvelope>(STORE_ATTENDANCE),
        idbGetAll<AppSettings | EncryptedRecordEnvelope>(STORE_SETTINGS),
        idbGetAll<LocalSnapshot | EncryptedRecordEnvelope>(STORE_SNAPSHOTS),
        idbGetAll<AuditLogEntry | EncryptedRecordEnvelope>(STORE_AUDIT_LOGS),
      ]);

    const [centersRes, childrenRes, attendanceRes, settingsRes, snapshotsRes, auditLogsRes] =
      await Promise.all([
        unwrapList<Center>(rawCenters, STORE_CENTERS, key),
        unwrapList<ChildRecord>(rawChildren, STORE_CHILDREN, key),
        unwrapList<AttendanceRecord>(rawAttendance, STORE_ATTENDANCE, key),
        unwrapList<AppSettings>(rawSettingsList, STORE_SETTINGS, key),
        unwrapList<LocalSnapshot>(rawSnapshots, STORE_SNAPSHOTS, key),
        unwrapList<AuditLogEntry>(rawAuditLogs, STORE_AUDIT_LOGS, key),
      ]);

    // Seamless automatic migration: encrypt any legacy plaintext rows found in IndexedDB immediately
    if (key) {
      const migrateTasks: Promise<void>[] = [];
      if (centersRes.plaintextItems.length > 0) {
        migrateTasks.push(
          Promise.all(centersRes.plaintextItems.map((c) => encryptForBrowserStore(c, STORE_CENTERS))).then((enc) =>
            idbPutBulk(STORE_CENTERS, enc)
          )
        );
      }
      if (childrenRes.plaintextItems.length > 0) {
        migrateTasks.push(
          Promise.all(childrenRes.plaintextItems.map((c) => encryptForBrowserStore(c, STORE_CHILDREN))).then((enc) =>
            idbPutBulk(STORE_CHILDREN, enc)
          )
        );
      }
      if (attendanceRes.plaintextItems.length > 0) {
        migrateTasks.push(
          Promise.all(attendanceRes.plaintextItems.map((a) => encryptForBrowserStore(a, STORE_ATTENDANCE))).then((enc) =>
            idbPutBulk(STORE_ATTENDANCE, enc)
          )
        );
      }
      if (settingsRes.plaintextItems.length > 0) {
        migrateTasks.push(
          encryptForBrowserStore(settingsRes.plaintextItems[0], STORE_SETTINGS).then((enc) =>
            idbPut(STORE_SETTINGS, enc)
          )
        );
      }
      if (snapshotsRes.plaintextItems.length > 0) {
        migrateTasks.push(
          Promise.all(snapshotsRes.plaintextItems.map((s) => encryptForBrowserStore(s, STORE_SNAPSHOTS))).then((enc) =>
            idbPutBulk(STORE_SNAPSHOTS, enc)
          )
        );
      }
      if (auditLogsRes.plaintextItems.length > 0) {
        migrateTasks.push(
          Promise.all(auditLogsRes.plaintextItems.map((l) => encryptForBrowserStore(l, STORE_AUDIT_LOGS))).then((enc) =>
            idbPutBulk(STORE_AUDIT_LOGS, enc)
          )
        );
      }
      if (migrateTasks.length > 0) {
        await Promise.all(migrateTasks);
      }
    }

    const settings: AppSettings = {
      ...DEFAULT_SETTINGS,
      ...(settingsRes.items[0] || {}),
      schemaVersion: DB_VERSION,
    };
    if (!settings.updateFeedUrl?.trim()) {
      settings.updateFeedUrl = DEFAULT_UPDATE_FEED_URL;
    }

    return {
      centers: centersRes.items,
      children: childrenRes.items,
      attendance: attendanceRes.items,
      settings,
      snapshots: snapshotsRes.items.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      auditLogs: auditLogsRes.items.sort((a, b) => b.timestamp.localeCompare(a.timestamp)),
    };
  },

  async saveCenter(center: Center): Promise<void> {
    if (this.isElectronDesktop()) {
      const payload = await wrapForElectronIfPassphrase(center, STORE_CENTERS);
      await window.bnisDesktop!.saveCenter(payload);
      return;
    }
    const encrypted = await encryptForBrowserStore(center, STORE_CENTERS);
    await idbPut(STORE_CENTERS, encrypted);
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
      const payload = await wrapForElectronIfPassphrase(child, STORE_CHILDREN, {
        centerId: child.centerId,
        childCode: 'VAULT',
      });
      await window.bnisDesktop!.saveChild(payload);
      return;
    }
    const encrypted = await encryptForBrowserStore(child, STORE_CHILDREN);
    await idbPut(STORE_CHILDREN, encrypted);
  },

  async saveChildrenBulk(children: ChildRecord[]): Promise<void> {
    if (this.isElectronDesktop()) {
      const payloads = await Promise.all(
        children.map((ch) =>
          wrapForElectronIfPassphrase(ch, STORE_CHILDREN, {
            centerId: ch.centerId,
            childCode: 'VAULT',
          })
        )
      );
      await window.bnisDesktop!.saveChildrenBulk(payloads);
      return;
    }
    const encrypted = await Promise.all(children.map((ch) => encryptForBrowserStore(ch, STORE_CHILDREN)));
    await idbPutBulk(STORE_CHILDREN, encrypted);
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
        const payload = await wrapForElectronIfPassphrase(record, STORE_ATTENDANCE, {
          centerId: record.centerId,
          date: 'VAULT',
        });
        await window.bnisDesktop!.saveAttendance(payload);
      }
      return;
    }
    const encrypted = await encryptForBrowserStore(record, STORE_ATTENDANCE);
    await idbPut(STORE_ATTENDANCE, encrypted);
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
      const payload = await wrapForElectronIfPassphrase(settings, STORE_SETTINGS);
      await window.bnisDesktop!.saveSettings(payload);
      return;
    }
    const encrypted = await encryptForBrowserStore(settings, STORE_SETTINGS);
    await idbPut(STORE_SETTINGS, encrypted);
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
      const payload = await wrapForElectronIfPassphrase(snapshot, STORE_SNAPSHOTS, {
        createdAt: snapshot.createdAt,
      });
      await window.bnisDesktop!.saveSnapshot(payload);
      return snapshot;
    }

    const encrypted = await encryptForBrowserStore(snapshot, STORE_SNAPSHOTS);
    await idbPut(STORE_SNAPSHOTS, encrypted);
    // Keep last 8 rolling encrypted snapshots to preserve storage space
    const key = await ensureBrowserVaultKey();
    const rawAll = await idbGetAll<LocalSnapshot | EncryptedRecordEnvelope>(STORE_SNAPSHOTS);
    const { items: all } = await unwrapList<LocalSnapshot>(rawAll, STORE_SNAPSHOTS, key);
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
      const encCenters = await Promise.all(
        nextCenters.map((c) => wrapForElectronIfPassphrase(c, STORE_CENTERS))
      );
      const encChildren = await Promise.all(
        nextChildren.map((ch) =>
          wrapForElectronIfPassphrase(ch, STORE_CHILDREN, {
            centerId: ch.centerId,
            childCode: 'VAULT',
          })
        )
      );
      const encAttendance = await Promise.all(
        nextAttendance.map((a) =>
          wrapForElectronIfPassphrase(a, STORE_ATTENDANCE, {
            centerId: a.centerId,
            date: 'VAULT',
          })
        )
      );
      await window.bnisDesktop!.replaceAllData(encCenters, encChildren, encAttendance);
    } else {
      const [encCenters, encChildren, encAttendance] = await Promise.all([
        Promise.all(nextCenters.map((c) => encryptForBrowserStore(c, STORE_CENTERS))),
        Promise.all(nextChildren.map((ch) => encryptForBrowserStore(ch, STORE_CHILDREN))),
        Promise.all(nextAttendance.map((a) => encryptForBrowserStore(a, STORE_ATTENDANCE))),
      ]);
      await idbReplaceStore(STORE_CENTERS, encCenters);
      await idbReplaceStore(STORE_CHILDREN, encChildren);
      await idbReplaceStore(STORE_ATTENDANCE, encAttendance);
    }

    return { centers: nextCenters, children: nextChildren, attendance: nextAttendance };
  },

  async appendAuditLog(entry: AuditLogEntry): Promise<AuditLogEntry> {
    if (this.isElectronDesktop()) {
      if (window.bnisDesktop!.saveAuditLog) {
        const payload = await wrapForElectronIfPassphrase(entry, STORE_AUDIT_LOGS, {
          timestamp: entry.timestamp,
          centerId: entry.centerId || '',
        });
        await window.bnisDesktop!.saveAuditLog(payload);
      }
      return entry;
    }

    const encrypted = await encryptForBrowserStore(entry, STORE_AUDIT_LOGS);
    await idbPut(STORE_AUDIT_LOGS, encrypted);
    // Keep rolling newest 2,000 encrypted audit records
    const key = await ensureBrowserVaultKey();
    const rawAll = await idbGetAll<AuditLogEntry | EncryptedRecordEnvelope>(STORE_AUDIT_LOGS);
    if (rawAll.length > 2050) {
      const { items: all } = await unwrapList<AuditLogEntry>(rawAll, STORE_AUDIT_LOGS, key);
      const sorted = all.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
      for (const old of sorted.slice(2000)) {
        await idbDelete(STORE_AUDIT_LOGS, old.id);
      }
    }
    return entry;
  },
};
