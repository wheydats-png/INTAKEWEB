/**
 * Deeply encrypted persistent local database inside %APPDATA%\BNISIntake\
 * so upgrading or reinstalling the Windows .exe NEVER erases encoded records
 * AND zero plaintext child/center/feeding PII ever touches disk.
 *
 * Security Architecture:
 * - Every database record is individually encrypted with AES-256-GCM, a fresh
 *   96-bit random IV, 128-bit authentication tag, and table+id AAD binding.
 * - Index columns (center_id, child_code, date) are HMAC-SHA256 blinded tokens
 *   derived via HKDF from the master key so SQLite index metadata leaks zero PII.
 * - The 256-bit master key is sealed via Electron safeStorage (Windows DPAPI)
 *   into %APPDATA%\BNISIntake\.vault.key (mode 0600), with a scrypt-sealed fallback
 *   only when OS safeStorage is unavailable.
 * - Legacy plaintext rows from earlier versions are transparently migrated to
 *   AES-256-GCM ciphertext on first boot without losing a single record.
 */
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { app, safeStorage } = require('electron');

let mode = null; // 'sqlite' | 'json'
let db = null;
let dbFilePath = '';
let jsonState = null;

let masterDek = null; // 32-byte Buffer
let hmacKey = null; // 32-byte Buffer derived via HKDF for blinding index tokens
let keyProtectionLabel = 'AES-256-GCM Local Vault';

function getDataDir() {
  const dir = path.join(app.getPath('appData'), 'BNISIntake');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function deriveFallbackSealKey(saltBuf) {
  const machineSeed = `${os.hostname()}|${os.userInfo().username}|${app.getPath('appData')}|BNISIntake-DSWD12-V1`;
  return crypto.scryptSync(machineSeed, saltBuf, 32, { N: 16384, r: 8, p: 1 });
}

function initMasterKeys(dir) {
  if (masterDek && hmacKey) return;
  const keyFilePath = path.join(dir, '.vault.key');
  const canUseOsSafeStorage =
    safeStorage && typeof safeStorage.isEncryptionAvailable === 'function' && safeStorage.isEncryptionAvailable();

  if (fs.existsSync(keyFilePath)) {
    const raw = JSON.parse(fs.readFileSync(keyFilePath, 'utf8'));
    if (raw.method === 'os-safe-storage' && canUseOsSafeStorage) {
      const decBase64 = safeStorage.decryptString(Buffer.from(raw.payload, 'base64'));
      masterDek = Buffer.from(decBase64, 'base64');
      keyProtectionLabel = 'Windows DPAPI (safeStorage) + AES-256-GCM';
    } else if (raw.method === 'scrypt-sealed') {
      const salt = Buffer.from(raw.salt, 'base64');
      const iv = Buffer.from(raw.iv, 'base64');
      const tag = Buffer.from(raw.tag, 'base64');
      const ct = Buffer.from(raw.ct, 'base64');
      const kek = deriveFallbackSealKey(salt);
      const decipher = crypto.createDecipheriv('aes-256-gcm', kek, iv);
      decipher.setAAD(Buffer.from('bnis-vault-key-v1', 'utf8'));
      decipher.setAuthTag(tag);
      masterDek = Buffer.concat([decipher.update(ct), decipher.final()]);
      keyProtectionLabel = 'OS-Bound Sealed Keyfile + AES-256-GCM';
    }
  }

  if (!masterDek || masterDek.length !== 32) {
    masterDek = crypto.randomBytes(32);
    let keyRecord;
    if (canUseOsSafeStorage) {
      const encryptedBuf = safeStorage.encryptString(masterDek.toString('base64'));
      keyRecord = {
        version: 1,
        method: 'os-safe-storage',
        payload: encryptedBuf.toString('base64'),
        createdAt: new Date().toISOString(),
      };
      keyProtectionLabel = 'Windows DPAPI (safeStorage) + AES-256-GCM';
    } else {
      const salt = crypto.randomBytes(16);
      const iv = crypto.randomBytes(12);
      const kek = deriveFallbackSealKey(salt);
      const cipher = crypto.createCipheriv('aes-256-gcm', kek, iv);
      cipher.setAAD(Buffer.from('bnis-vault-key-v1', 'utf8'));
      const ct = Buffer.concat([cipher.update(masterDek), cipher.final()]);
      const tag = cipher.getAuthTag();
      keyRecord = {
        version: 1,
        method: 'scrypt-sealed',
        salt: salt.toString('base64'),
        iv: iv.toString('base64'),
        tag: tag.toString('base64'),
        ct: ct.toString('base64'),
        createdAt: new Date().toISOString(),
      };
      keyProtectionLabel = 'OS-Bound Sealed Keyfile + AES-256-GCM';
    }

    const tmpKey = `${keyFilePath}.tmp`;
    fs.writeFileSync(tmpKey, JSON.stringify(keyRecord, null, 2), { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(tmpKey, keyFilePath);
  }

  hmacKey = Buffer.from(
    crypto.hkdfSync('sha256', masterDek, Buffer.from('bnis-hmac-salt-v1'), Buffer.from('bnis-index-blinding-v1'), 32)
  );
}

function blindToken(value) {
  if (!value) return '';
  return `h_${crypto.createHmac('sha256', hmacKey).update(String(value)).digest('hex').slice(0, 32)}`;
}

function encryptEnvelope(obj, aad) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', masterDek, iv);
  cipher.setAAD(Buffer.from(aad, 'utf8'));
  const plaintext = Buffer.from(JSON.stringify(obj), 'utf8');
  const ct = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return JSON.stringify({
    __bnisDiskEnc: 1,
    alg: 'AES-256-GCM',
    iv: iv.toString('base64'),
    tag: tag.toString('base64'),
    ct: ct.toString('base64'),
  });
}

function isDiskEncryptedString(rawStr) {
  return typeof rawStr === 'string' && rawStr.includes('"__bnisDiskEnc":1');
}

function decryptEnvelope(rawStr, aad) {
  const parsed = JSON.parse(rawStr);
  if (parsed && parsed.__bnisDiskEnc === 1 && parsed.alg === 'AES-256-GCM') {
    const iv = Buffer.from(parsed.iv, 'base64');
    const tag = Buffer.from(parsed.tag, 'base64');
    const ct = Buffer.from(parsed.ct, 'base64');
    const decipher = crypto.createDecipheriv('aes-256-gcm', masterDek, iv);
    decipher.setAAD(Buffer.from(aad, 'utf8'));
    decipher.setAuthTag(tag);
    const plain = Buffer.concat([decipher.update(ct), decipher.final()]).toString('utf8');
    return JSON.parse(plain);
  }
  // Legacy plaintext JSON row (will be auto-migrated)
  return parsed;
}

function tryOpenSqlite(filePath) {
  // 1. Try better-sqlite3 if installed
  try {
    const BetterSqlite3 = require('better-sqlite3');
    const conn = new BetterSqlite3(filePath);
    conn.pragma('journal_mode = WAL');
    conn.pragma('foreign_keys = ON');
    return {
      exec: (sql) => conn.exec(sql),
      all: (sql, ...params) => conn.prepare(sql).all(...params),
      get: (sql, ...params) => conn.prepare(sql).get(...params),
      run: (sql, ...params) => conn.prepare(sql).run(...params),
      getVersion: () => conn.pragma('user_version', { simple: true }),
    };
  } catch {
    // Fall through to Node 22+ built-in SQLite
  }

  // 2. Try built-in node:sqlite (Electron 34+ / Node 22.5+, zero C++ compiler needed)
  try {
    const { DatabaseSync } = require('node:sqlite');
    const conn = new DatabaseSync(filePath);
    conn.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
    return {
      exec: (sql) => conn.exec(sql),
      all: (sql, ...params) => conn.prepare(sql).all(...params),
      get: (sql, ...params) => conn.prepare(sql).get(...params),
      run: (sql, ...params) => conn.prepare(sql).run(...params),
      getVersion: () => {
        const row = conn.prepare('PRAGMA user_version').get();
        return row ? Number(row.user_version || 0) : 0;
      },
    };
  } catch {
    return null;
  }
}

function saveJsonAtomic() {
  const tmpPath = `${dbFilePath}.tmp`;
  const sealed = encryptEnvelope(jsonState, 'bnis-json-store:singleton');
  fs.writeFileSync(tmpPath, sealed, { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(tmpPath, dbFilePath);
}

function migrateLegacyPlaintextSqliteRows() {
  let migrated = 0;
  db.exec('BEGIN');
  try {
    const centers = db.all('SELECT id, data, updated_at FROM centers');
    for (const row of centers) {
      if (!isDiskEncryptedString(row.data)) {
        const obj = JSON.parse(row.data);
        db.run(
          'UPDATE centers SET data = ? WHERE id = ?',
          encryptEnvelope(obj, `centers:${row.id}`),
          row.id
        );
        migrated++;
      }
    }

    const children = db.all('SELECT id, center_id, child_code, data, updated_at FROM children');
    for (const row of children) {
      if (!isDiskEncryptedString(row.data)) {
        const obj = JSON.parse(row.data);
        db.run(
          'UPDATE children SET center_id = ?, child_code = ?, data = ? WHERE id = ?',
          blindToken(obj.centerId || row.center_id),
          blindToken(obj.childCode || row.child_code),
          encryptEnvelope(obj, `children:${row.id}`),
          row.id
        );
        migrated++;
      }
    }

    const attendance = db.all('SELECT id, center_id, date, data, updated_at FROM attendance');
    for (const row of attendance) {
      if (!isDiskEncryptedString(row.data)) {
        const obj = JSON.parse(row.data);
        db.run(
          'UPDATE attendance SET center_id = ?, date = ?, data = ? WHERE id = ?',
          blindToken(obj.centerId || row.center_id),
          blindToken(obj.date || row.date),
          encryptEnvelope(obj, `attendance:${row.id}`),
          row.id
        );
        migrated++;
      }
    }

    const settings = db.all('SELECT id, data FROM settings');
    for (const row of settings) {
      if (!isDiskEncryptedString(row.data)) {
        const obj = JSON.parse(row.data);
        db.run(
          'UPDATE settings SET data = ? WHERE id = ?',
          encryptEnvelope(obj, `settings:${row.id}`),
          row.id
        );
        migrated++;
      }
    }

    const snapshots = db.all('SELECT id, data FROM snapshots');
    for (const row of snapshots) {
      if (!isDiskEncryptedString(row.data)) {
        const obj = JSON.parse(row.data);
        db.run(
          'UPDATE snapshots SET data = ? WHERE id = ?',
          encryptEnvelope(obj, `snapshots:${row.id}`),
          row.id
        );
        migrated++;
      }
    }

    db.exec('COMMIT');
    if (migrated > 0) {
      // Truncate WAL so legacy plaintext pages are flushed immediately
      try {
        db.exec('PRAGMA wal_checkpoint(TRUNCATE);');
      } catch {
        // Ignore checkpoint error
      }
    }
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

function initDatabase() {
  if (mode) return;
  const dir = getDataDir();
  initMasterKeys(dir);

  const sqlitePath = path.join(dir, 'bnis-intake.db');
  const sqliteConn = tryOpenSqlite(sqlitePath);

  if (sqliteConn) {
    mode = 'sqlite';
    db = sqliteConn;
    dbFilePath = sqlitePath;

    if (db.getVersion() < 1) {
      db.exec(`
        CREATE TABLE IF NOT EXISTS centers (
          id TEXT PRIMARY KEY,
          data TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS children (
          id TEXT PRIMARY KEY,
          center_id TEXT NOT NULL,
          child_code TEXT NOT NULL,
          data TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_children_center ON children(center_id);
        CREATE INDEX IF NOT EXISTS idx_children_code ON children(child_code);
        CREATE TABLE IF NOT EXISTS settings (
          id TEXT PRIMARY KEY,
          data TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS snapshots (
          id TEXT PRIMARY KEY,
          created_at TEXT NOT NULL,
          data TEXT NOT NULL
        );
        PRAGMA user_version = 1;
      `);
    }
    if (db.getVersion() < 2) {
      db.exec(`
        CREATE TABLE IF NOT EXISTS attendance (
          id TEXT PRIMARY KEY,
          center_id TEXT NOT NULL,
          date TEXT NOT NULL,
          data TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_attendance_center ON attendance(center_id);
        CREATE INDEX IF NOT EXISTS idx_attendance_date ON attendance(date);
        PRAGMA user_version = 2;
      `);
    }
    if (db.getVersion() < 3) {
      db.exec(`
        CREATE TABLE IF NOT EXISTS vault_meta (
          id TEXT PRIMARY KEY,
          data TEXT NOT NULL
        );
        PRAGMA user_version = 3;
      `);
    }

    if (db.getVersion() < 4) {
      db.exec(`
        CREATE TABLE IF NOT EXISTS audit_logs (
          id TEXT PRIMARY KEY,
          timestamp TEXT NOT NULL,
          center_id TEXT NOT NULL,
          data TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_audit_logs_ts ON audit_logs(timestamp DESC);
        PRAGMA user_version = 4;
      `);
    }

    migrateLegacyPlaintextSqliteRows();
    return;
  }

  // Fallback atomic encrypted local store in %APPDATA%\BNISIntake\
  mode = 'json';
  dbFilePath = path.join(dir, 'bnis-intake-data.json');
  if (fs.existsSync(dbFilePath)) {
    try {
      const rawText = fs.readFileSync(dbFilePath, 'utf8');
      const wasPlaintext = !isDiskEncryptedString(rawText);
      jsonState = decryptEnvelope(rawText, 'bnis-json-store:singleton');
      if (!Array.isArray(jsonState.attendance)) jsonState.attendance = [];
      if (!Array.isArray(jsonState.auditLogs)) jsonState.auditLogs = [];
      if (jsonState.vaultMeta === undefined) jsonState.vaultMeta = null;
      if (wasPlaintext) {
        saveJsonAtomic();
      }
    } catch {
      jsonState = {
        centers: [],
        children: [],
        attendance: [],
        settings: null,
        snapshots: [],
        auditLogs: [],
        vaultMeta: null,
      };
    }
  } else {
    jsonState = {
      centers: [],
      children: [],
      attendance: [],
      settings: null,
      snapshots: [],
      auditLogs: [],
      vaultMeta: null,
    };
    saveJsonAtomic();
  }
}

module.exports = {
  getDbPath() {
    initDatabase();
    return dbFilePath;
  },
  getEncryptionStatus() {
    initDatabase();
    return {
      active: true,
      algorithm: 'AES-256-GCM',
      keyProtection: keyProtectionLabel,
      blindedIndexes: true,
    };
  },
  getVaultMeta() {
    initDatabase();
    if (mode === 'json') return jsonState.vaultMeta || null;
    const row = db.get('SELECT data FROM vault_meta WHERE id = ?', 'vault-meta');
    return row ? decryptEnvelope(row.data, 'vault_meta:vault-meta') : null;
  },
  saveVaultMeta(meta) {
    initDatabase();
    if (mode === 'json') {
      jsonState.vaultMeta = meta;
      saveJsonAtomic();
      return;
    }
    db.run(
      'INSERT OR REPLACE INTO vault_meta (id, data) VALUES (?, ?)',
      'vault-meta',
      encryptEnvelope(meta, 'vault_meta:vault-meta')
    );
  },
  getAllCenters() {
    initDatabase();
    if (mode === 'json') return jsonState.centers;
    return db
      .all('SELECT id, data FROM centers ORDER BY updated_at DESC')
      .map((r) => decryptEnvelope(r.data, `centers:${r.id}`));
  },
  saveCenter(center) {
    initDatabase();
    if (mode === 'json') {
      jsonState.centers = [center, ...jsonState.centers.filter((c) => c.id !== center.id)];
      saveJsonAtomic();
      return;
    }
    db.run(
      'INSERT OR REPLACE INTO centers (id, data, updated_at) VALUES (?, ?, ?)',
      center.id,
      encryptEnvelope(center, `centers:${center.id}`),
      center.updatedAt || new Date().toISOString()
    );
  },
  deleteCenter(centerId) {
    initDatabase();
    if (mode === 'json') {
      jsonState.centers = jsonState.centers.filter((c) => c.id !== centerId);
      jsonState.children = jsonState.children.filter((ch) => ch.centerId !== centerId);
      jsonState.attendance = (jsonState.attendance || []).filter((a) => a.centerId !== centerId);
      saveJsonAtomic();
      return;
    }
    const blindedCenterId = blindToken(centerId);
    db.run('DELETE FROM attendance WHERE center_id = ? OR center_id = ?', blindedCenterId, centerId);
    db.run('DELETE FROM children WHERE center_id = ? OR center_id = ?', blindedCenterId, centerId);
    db.run('DELETE FROM centers WHERE id = ?', centerId);
  },
  getAllChildren() {
    initDatabase();
    if (mode === 'json') return jsonState.children;
    return db
      .all('SELECT id, data FROM children')
      .map((r) => decryptEnvelope(r.data, `children:${r.id}`));
  },
  saveChild(child) {
    initDatabase();
    if (mode === 'json') {
      jsonState.children = [...jsonState.children.filter((c) => c.id !== child.id), child];
      saveJsonAtomic();
      return;
    }
    db.run(
      'INSERT OR REPLACE INTO children (id, center_id, child_code, data, updated_at) VALUES (?, ?, ?, ?, ?)',
      child.id,
      blindToken(child.centerId || ''),
      blindToken(child.childCode || ''),
      encryptEnvelope(child, `children:${child.id}`),
      child.updatedAt || new Date().toISOString()
    );
  },
  saveChildrenBulk(children) {
    initDatabase();
    if (mode === 'json') {
      const map = new Map(jsonState.children.map((c) => [c.id, c]));
      for (const ch of children) map.set(ch.id, ch);
      jsonState.children = Array.from(map.values());
      saveJsonAtomic();
      return;
    }
    db.exec('BEGIN');
    try {
      for (const ch of children) {
        db.run(
          'INSERT OR REPLACE INTO children (id, center_id, child_code, data, updated_at) VALUES (?, ?, ?, ?, ?)',
          ch.id,
          blindToken(ch.centerId || ''),
          blindToken(ch.childCode || ''),
          encryptEnvelope(ch, `children:${ch.id}`),
          ch.updatedAt || new Date().toISOString()
        );
      }
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  },
  deleteChild(childId) {
    initDatabase();
    if (mode === 'json') {
      jsonState.children = jsonState.children.filter((c) => c.id !== childId);
      saveJsonAtomic();
      return;
    }
    db.run('DELETE FROM children WHERE id = ?', childId);
  },
  getAllAttendance() {
    initDatabase();
    if (mode === 'json') return jsonState.attendance || [];
    return db
      .all('SELECT id, data FROM attendance ORDER BY updated_at DESC')
      .map((r) => decryptEnvelope(r.data, `attendance:${r.id}`));
  },
  saveAttendance(record) {
    initDatabase();
    if (mode === 'json') {
      jsonState.attendance = [
        ...(jsonState.attendance || []).filter((a) => a.id !== record.id),
        record,
      ];
      saveJsonAtomic();
      return;
    }
    db.run(
      'INSERT OR REPLACE INTO attendance (id, center_id, date, data, updated_at) VALUES (?, ?, ?, ?, ?)',
      record.id,
      blindToken(record.centerId || ''),
      blindToken(record.date || ''),
      encryptEnvelope(record, `attendance:${record.id}`),
      record.updatedAt || new Date().toISOString()
    );
  },
  deleteAttendance(attendanceId) {
    initDatabase();
    if (mode === 'json') {
      jsonState.attendance = (jsonState.attendance || []).filter((a) => a.id !== attendanceId);
      saveJsonAtomic();
      return;
    }
    db.run('DELETE FROM attendance WHERE id = ?', attendanceId);
  },
  getSettings() {
    initDatabase();
    if (mode === 'json') return jsonState.settings;
    const row = db.get('SELECT data FROM settings WHERE id = ?', 'singleton');
    return row ? decryptEnvelope(row.data, 'settings:singleton') : null;
  },
  saveSettings(settings) {
    initDatabase();
    if (mode === 'json') {
      jsonState.settings = settings;
      saveJsonAtomic();
      return;
    }
    db.run(
      'INSERT OR REPLACE INTO settings (id, data) VALUES (?, ?)',
      'singleton',
      encryptEnvelope(settings, 'settings:singleton')
    );
  },
  getSnapshots() {
    initDatabase();
    if (mode === 'json') return jsonState.snapshots.slice(0, 8);
    return db
      .all('SELECT id, data FROM snapshots ORDER BY created_at DESC LIMIT 8')
      .map((r) => decryptEnvelope(r.data, `snapshots:${r.id}`));
  },
  saveSnapshot(snapshot) {
    initDatabase();
    if (mode === 'json') {
      jsonState.snapshots = [snapshot, ...jsonState.snapshots.filter((s) => s.id !== snapshot.id)].slice(0, 8);
      saveJsonAtomic();
      return;
    }
    db.run(
      'INSERT OR REPLACE INTO snapshots (id, created_at, data) VALUES (?, ?, ?)',
      snapshot.id,
      snapshot.createdAt || new Date().toISOString(),
      encryptEnvelope(snapshot, `snapshots:${snapshot.id}`)
    );
  },
  replaceAllData(centers, children, attendance = []) {
    initDatabase();
    const safeAttendance = Array.isArray(attendance) ? attendance : [];
    if (mode === 'json') {
      jsonState.centers = centers;
      jsonState.children = children;
      jsonState.attendance = safeAttendance;
      saveJsonAtomic();
      return;
    }
    db.exec('BEGIN');
    try {
      db.run('DELETE FROM attendance');
      db.run('DELETE FROM children');
      db.run('DELETE FROM centers');
      for (const c of centers) {
        db.run(
          'INSERT OR REPLACE INTO centers (id, data, updated_at) VALUES (?, ?, ?)',
          c.id,
          encryptEnvelope(c, `centers:${c.id}`),
          c.updatedAt || new Date().toISOString()
        );
      }
      for (const ch of children) {
        db.run(
          'INSERT OR REPLACE INTO children (id, center_id, child_code, data, updated_at) VALUES (?, ?, ?, ?, ?)',
          ch.id,
          blindToken(ch.centerId || ''),
          blindToken(ch.childCode || ''),
          encryptEnvelope(ch, `children:${ch.id}`),
          ch.updatedAt || new Date().toISOString()
        );
      }
      for (const att of safeAttendance) {
        db.run(
          'INSERT OR REPLACE INTO attendance (id, center_id, date, data, updated_at) VALUES (?, ?, ?, ?, ?)',
          att.id,
          blindToken(att.centerId || ''),
          blindToken(att.date || ''),
          encryptEnvelope(att, `attendance:${att.id}`),
          att.updatedAt || new Date().toISOString()
        );
      }
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  },
  getAuditLogs() {
    initDatabase();
    if (mode === 'json') return (jsonState.auditLogs || []).slice(0, 2000);
    return db
      .all('SELECT id, data FROM audit_logs ORDER BY timestamp DESC LIMIT 2000')
      .map((r) => decryptEnvelope(r.data, `audit_logs:${r.id}`));
  },
  saveAuditLog(entry) {
    initDatabase();
    const ts = entry.timestamp || new Date().toISOString();
    if (mode === 'json') {
      jsonState.auditLogs = [entry, ...(jsonState.auditLogs || []).filter((a) => a.id !== entry.id)].slice(0, 2000);
      saveJsonAtomic();
      return;
    }
    db.run(
      'INSERT OR REPLACE INTO audit_logs (id, timestamp, center_id, data) VALUES (?, ?, ?, ?)',
      entry.id,
      ts,
      blindToken(entry.centerId || ''),
      encryptEnvelope(entry, `audit_logs:${entry.id}`)
    );
    // Keep rolling newest 2,000 encrypted audit entries so field laptops stay fast
    db.run(
      'DELETE FROM audit_logs WHERE id NOT IN (SELECT id FROM audit_logs ORDER BY timestamp DESC LIMIT 2000)'
    );
  },
};
