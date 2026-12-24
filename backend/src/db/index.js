const fs = require('fs');
const path = require('path');
const config = require('../config');

const usePg = !!(process.env.DATABASE_URL || process.env.PGHOST || process.env.PGDATABASE);
let mode = 'sqlite';
let db; // sqlite db
let pool; // pg pool

function pgPlaceholders(sql) {
  let i = 0;
  let out = '';
  let inS = false;
  for (let k = 0; k < sql.length; k++) {
    const c = sql[k];
    if (c === "'") { inS = !inS; out += c; continue; }
    if (c === '?' && !inS) { i++; out += '$' + i; continue; }
    out += c;
  }
  return out;
}

async function init() {
  if (usePg) {
    const { Pool } = require('pg');
    pool = new Pool(process.env.DATABASE_URL
      ? { connectionString: process.env.DATABASE_URL }
      : {
          host: process.env.PGHOST,
          port: parseInt(process.env.PGPORT || '5432', 10),
          user: process.env.PGUSER,
          password: process.env.PGPASSWORD,
          database: process.env.PGDATABASE,
        });
    await pool.query('SELECT 1');
    mode = 'pg';
    console.log('[db] Using PostgreSQL');
  } else {
    fs.mkdirSync(path.dirname(config.dbPath), { recursive: true });
    try {
      const Database = require('better-sqlite3');
      db = new Database(config.dbPath);
      db.pragma('journal_mode = WAL');
      db.pragma('foreign_keys = ON');
      mode = 'sqlite';
      console.log('[db] Using SQLite (better-sqlite3) at', config.dbPath);
    } catch (err) {
      const { DatabaseSync } = require('node:sqlite');
      db = new DatabaseSync(config.dbPath);
      db.exec('PRAGMA journal_mode = WAL');
      db.exec('PRAGMA foreign_keys = ON');
      db.pragma = (str) => db.exec(`PRAGMA ${str}`);
      mode = 'sqlite';
      console.log('[db] Using SQLite (node:sqlite built-in) at', config.dbPath);
    }
  }
  await migrate();
}

async function migrate() {
  if (mode === 'pg') {
    await pool.query(`
    CREATE TABLE IF NOT EXISTS admins (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'admin',
      active BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMPTZ NOT NULL,
      last_login_at TIMESTAMPTZ
    );
    CREATE TABLE IF NOT EXISTS scans (
      id TEXT PRIMARY KEY,
      license_key TEXT NOT NULL UNIQUE,
      download_token TEXT NOT NULL UNIQUE,
      discord_username TEXT NOT NULL,
      discord_user_id TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      risk_level TEXT,
      created_at TIMESTAMPTZ NOT NULL,
      expires_at TIMESTAMPTZ NOT NULL,
      activated_at TIMESTAMPTZ,
      completed_at TIMESTAMPTZ,
      created_by TEXT NOT NULL REFERENCES admins(id),
      device_session_id TEXT,
      device_info_json JSONB,
      consent_at TIMESTAMPTZ,
      notes TEXT,
      review_notes TEXT
    );
    CREATE TABLE IF NOT EXISTS scan_modules (
      id BIGSERIAL PRIMARY KEY,
      scan_id TEXT NOT NULL REFERENCES scans(id) ON DELETE CASCADE,
      module_key TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      started_at TIMESTAMPTZ,
      finished_at TIMESTAMPTZ,
      summary_json JSONB,
      findings_count INTEGER NOT NULL DEFAULT 0,
      UNIQUE(scan_id, module_key)
    );
    CREATE TABLE IF NOT EXISTS findings (
      id BIGSERIAL PRIMARY KEY,
      scan_id TEXT NOT NULL REFERENCES scans(id) ON DELETE CASCADE,
      module_key TEXT NOT NULL,
      severity TEXT NOT NULL DEFAULT 'informational',
      code TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      evidence_json JSONB,
      review_status TEXT NOT NULL DEFAULT 'pending',
      created_at TIMESTAMPTZ NOT NULL
    );
    CREATE TABLE IF NOT EXISTS scan_events (
      id BIGSERIAL PRIMARY KEY,
      scan_id TEXT NOT NULL REFERENCES scans(id) ON DELETE CASCADE,
      ts TIMESTAMPTZ NOT NULL,
      level TEXT NOT NULL,
      category TEXT NOT NULL,
      message TEXT NOT NULL,
      data_json JSONB
    );
    CREATE TABLE IF NOT EXISTS audit_logs (
      id BIGSERIAL PRIMARY KEY,
      ts TIMESTAMPTZ NOT NULL,
      actor_admin_id TEXT REFERENCES admins(id) ON DELETE SET NULL,
      actor_type TEXT NOT NULL,
      action TEXT NOT NULL,
      target_type TEXT,
      target_id TEXT,
      ip TEXT,
      details_json JSONB
    );
    CREATE INDEX IF NOT EXISTS idx_scans_status ON scans(status);
    CREATE INDEX IF NOT EXISTS idx_scans_created_at ON scans(created_at);
    CREATE INDEX IF NOT EXISTS idx_scans_license_key ON scans(license_key);
    CREATE INDEX IF NOT EXISTS idx_scans_download_token ON scans(download_token);
    CREATE INDEX IF NOT EXISTS idx_findings_scan_id ON findings(scan_id);
    CREATE INDEX IF NOT EXISTS idx_events_scan_id ON scan_events(scan_id);
    CREATE INDEX IF NOT EXISTS idx_audit_ts ON audit_logs(ts);
    `);
    await pool.query(`ALTER TABLE scans ADD COLUMN IF NOT EXISTS download_token TEXT`);
    await pool.query(`ALTER TABLE scans ADD COLUMN IF NOT EXISTS review_notes TEXT`);
    await pool.query(`ALTER TABLE findings ADD COLUMN IF NOT EXISTS review_status TEXT NOT NULL DEFAULT 'pending'`);
  } else {
    db.exec(`
    CREATE TABLE IF NOT EXISTS admins (
      id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT NOT NULL, password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'admin', active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL, last_login_at TEXT
    );
    CREATE TABLE IF NOT EXISTS scans (
      id TEXT PRIMARY KEY, license_key TEXT NOT NULL UNIQUE, download_token TEXT, discord_username TEXT NOT NULL,
      discord_user_id TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending', risk_level TEXT,
      created_at TEXT NOT NULL, expires_at TEXT NOT NULL, activated_at TEXT, completed_at TEXT,
      created_by TEXT NOT NULL, device_session_id TEXT, device_info_json TEXT, consent_at TEXT, notes TEXT, review_notes TEXT,
      FOREIGN KEY (created_by) REFERENCES admins(id)
    );
    CREATE TABLE IF NOT EXISTS scan_modules (
      id INTEGER PRIMARY KEY AUTOINCREMENT, scan_id TEXT NOT NULL, module_key TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending',
      started_at TEXT, finished_at TEXT, summary_json TEXT, findings_count INTEGER NOT NULL DEFAULT 0,
      UNIQUE(scan_id, module_key), FOREIGN KEY (scan_id) REFERENCES scans(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS findings (
      id INTEGER PRIMARY KEY AUTOINCREMENT, scan_id TEXT NOT NULL, module_key TEXT NOT NULL, severity TEXT NOT NULL DEFAULT 'informational',
      code TEXT NOT NULL, title TEXT NOT NULL, description TEXT NOT NULL, evidence_json TEXT, review_status TEXT NOT NULL DEFAULT 'pending', created_at TEXT NOT NULL,
      FOREIGN KEY (scan_id) REFERENCES scans(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS scan_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT, scan_id TEXT NOT NULL, ts TEXT NOT NULL, level TEXT NOT NULL, category TEXT NOT NULL,
      message TEXT NOT NULL, data_json TEXT, FOREIGN KEY (scan_id) REFERENCES scans(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT, ts TEXT NOT NULL, actor_admin_id TEXT, actor_type TEXT NOT NULL, action TEXT NOT NULL,
      target_type TEXT, target_id TEXT, ip TEXT, details_json TEXT, FOREIGN KEY (actor_admin_id) REFERENCES admins(id) ON DELETE SET NULL
    );
    CREATE INDEX IF NOT EXISTS idx_scans_status ON scans(status);
    CREATE INDEX IF NOT EXISTS idx_scans_created_at ON scans(created_at);
    CREATE INDEX IF NOT EXISTS idx_scans_license_key ON scans(license_key);
    CREATE INDEX IF NOT EXISTS idx_findings_scan_id ON findings(scan_id);
    CREATE INDEX IF NOT EXISTS idx_events_scan_id ON scan_events(scan_id);
    CREATE INDEX IF NOT EXISTS idx_audit_ts ON audit_logs(ts);
    `);
    const cols = db.prepare("PRAGMA table_info(scans)").all().map(r => r.name);
    if (!cols.includes('download_token')) db.prepare("ALTER TABLE scans ADD COLUMN download_token TEXT").run();
    if (!cols.includes('review_notes')) db.prepare("ALTER TABLE scans ADD COLUMN review_notes TEXT").run();
    const fcols = db.prepare("PRAGMA table_info(findings)").all().map(r => r.name);
    if (!fcols.includes('review_status')) db.prepare("ALTER TABLE findings ADD COLUMN review_status TEXT NOT NULL DEFAULT 'pending'").run();
    const rows = db.prepare("SELECT id FROM scans WHERE download_token IS NULL OR download_token = ''").all();
    const upd = db.prepare('UPDATE scans SET download_token = ? WHERE id = ?');
    const crypto = require('crypto');
    for (const r of rows) upd.run(crypto.randomBytes(24).toString('hex'), r.id);
    try { db.prepare('CREATE UNIQUE INDEX IF NOT EXISTS idx_scans_download_token ON scans(download_token)').run(); } catch (_) {}
  }
}

function normalizeParams(params) {
  if (params === undefined) return [];
  const arr = Array.isArray(params) ? params : [params];
  return arr.map((v) => (v === undefined ? null : v));
}

async function get(sql, params = []) {
  const p = normalizeParams(params);
  if (mode === 'pg') {
    const res = await pool.query(pgPlaceholders(sql), p);
    return res.rows[0] || null;
  }
  return db.prepare(sql).get(...p) || null;
}

async function all(sql, params = []) {
  const p = normalizeParams(params);
  if (mode === 'pg') {
    const res = await pool.query(pgPlaceholders(sql), p);
    return res.rows;
  }
  return db.prepare(sql).all(...p);
}

async function run(sql, params = []) {
  const p = normalizeParams(params);
  if (mode === 'pg') {
    const res = await pool.query(pgPlaceholders(sql), p);
    return { rowCount: res.rowCount, rows: res.rows };
  }
  const info = db.prepare(sql).run(...p);
  return { rowCount: info.changes, changes: info.changes, lastID: info.lastInsertRowid };
}

function getMode() { return mode; }
function getPool() { return pool; }
function getSqlite() { return db; }

module.exports = { init, migrate, get, all, run, getMode, getPool, getSqlite, usePg };
