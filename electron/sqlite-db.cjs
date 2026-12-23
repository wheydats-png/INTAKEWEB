/**
 * Persistent local database inside %APPDATA%\BNISIntake\
 * so upgrading or reinstalling the Windows .exe NEVER erases encoded records.
 *
 * Uses SQLite automatically (preferring better-sqlite3 if installed, then Node's
 * built-in node:sqlite in Electron 34+, with an atomic local file fallback so
 * Windows .exe packaging never fails if C++ build tools are absent).
 */
const fs = require('fs');
const path = require('path');
const { app } = require('electron');

let mode = null; // 'sqlite' | 'json'
let db = null;
let dbFilePath = '';
let jsonState = null;

function getDataDir() {
  const dir = path.join(app.getPath('appData'), 'BNISIntake');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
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
  fs.writeFileSync(tmpPath, JSON.stringify(jsonState, null, 2), 'utf8');
  fs.renameSync(tmpPath, dbFilePath);
}

function initDatabase() {
  if (mode) return;
  const dir = getDataDir();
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
    return;
  }

  // Fallback atomic local store in %APPDATA%\BNISIntake\
  mode = 'json';
  dbFilePath = path.join(dir, 'bnis-intake-data.json');
  if (fs.existsSync(dbFilePath)) {
    try {
      jsonState = JSON.parse(fs.readFileSync(dbFilePath, 'utf8'));
      if (!Array.isArray(jsonState.attendance)) jsonState.attendance = [];
    } catch {
      jsonState = { centers: [], children: [], attendance: [], settings: null, snapshots: [] };
    }
  } else {
    jsonState = { centers: [], children: [], attendance: [], settings: null, snapshots: [] };
    saveJsonAtomic();
  }
}

module.exports = {
  getDbPath() {
    initDatabase();
    return dbFilePath;
  },
  getAllCenters() {
    initDatabase();
    if (mode === 'json') return jsonState.centers;
    return db
      .all('SELECT data FROM centers ORDER BY updated_at DESC')
      .map((r) => JSON.parse(r.data));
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
      JSON.stringify(center),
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
    db.run('DELETE FROM attendance WHERE center_id = ?', centerId);
    db.run('DELETE FROM children WHERE center_id = ?', centerId);
    db.run('DELETE FROM centers WHERE id = ?', centerId);
  },
  getAllChildren() {
    initDatabase();
    if (mode === 'json') return jsonState.children;
    return db.all('SELECT data FROM children').map((r) => JSON.parse(r.data));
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
      child.centerId,
      child.childCode,
      JSON.stringify(child),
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
          ch.centerId,
          ch.childCode,
          JSON.stringify(ch),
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
    return db.all('SELECT data FROM attendance ORDER BY date DESC').map((r) => JSON.parse(r.data));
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
      record.centerId,
      record.date,
      JSON.stringify(record),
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
    return row ? JSON.parse(row.data) : null;
  },
  saveSettings(settings) {
    initDatabase();
    if (mode === 'json') {
      jsonState.settings = settings;
      saveJsonAtomic();
      return;
    }
    db.run('INSERT OR REPLACE INTO settings (id, data) VALUES (?, ?)', 'singleton', JSON.stringify(settings));
  },
  getSnapshots() {
    initDatabase();
    if (mode === 'json') return jsonState.snapshots.slice(0, 8);
    return db
      .all('SELECT data FROM snapshots ORDER BY created_at DESC LIMIT 8')
      .map((r) => JSON.parse(r.data));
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
      snapshot.createdAt,
      JSON.stringify(snapshot)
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
          JSON.stringify(c),
          c.updatedAt || new Date().toISOString()
        );
      }
      for (const ch of children) {
        db.run(
          'INSERT OR REPLACE INTO children (id, center_id, child_code, data, updated_at) VALUES (?, ?, ?, ?, ?)',
          ch.id,
          ch.centerId,
          ch.childCode,
          JSON.stringify(ch),
          ch.updatedAt || new Date().toISOString()
        );
      }
      for (const att of safeAttendance) {
        db.run(
          'INSERT OR REPLACE INTO attendance (id, center_id, date, data, updated_at) VALUES (?, ?, ?, ?, ?)',
          att.id,
          att.centerId,
          att.date,
          JSON.stringify(att),
          att.updatedAt || new Date().toISOString()
        );
      }
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  },
};
