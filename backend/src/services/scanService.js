const db = require('../db');
const config = require('../config');
const { uuid, nowIso, generateLicenseKey, generateScanId } = require('../utils/crypto');
const { audit } = require('../utils/audit');
const hub = require('../ws/hub');
const { computeRisk } = require('./risk');

const MODULES = [
  { key: 'system_info', label: 'معلومات النظام' },
  { key: 'processes', label: 'تحليل العمليات' },
  { key: 'startup', label: 'تحليل التشغيل التلقائي' },
  { key: 'services', label: 'تحليل الخدمات' },
  { key: 'scheduled_tasks', label: 'المهام المجدولة' },
  { key: 'file_integrity', label: 'سلامة الملفات' },
  { key: 'fivem_forensics', label: 'تحليل FiveM' },
  { key: 'recent_activity', label: 'النشاط الحديث' },
  { key: 'usb_history', label: 'سجل USB' },
];

function getModules() { return MODULES; }

function safeParse(value, fallback = null) {
  if (value === null || value === undefined) return fallback;
  if (typeof value !== 'string') return value;
  try { return JSON.parse(value); } catch { return fallback; }
}

function publicScan(row) {
  if (!row) return null;
  return {
    id: row.id,
    licenseKey: row.license_key,
    downloadToken: row.download_token || null,
    discordUsername: row.discord_username,
    discordUserId: row.discord_user_id,
    status: row.status,
    riskLevel: row.risk_level,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
    activatedAt: row.activated_at,
    completedAt: row.completed_at,
    createdBy: row.created_by,
    deviceSessionId: row.device_session_id,
    deviceInfo: safeParse(row.device_info_json, null),
    consentAt: row.consent_at,
    notes: row.notes,
    reviewNotes: row.review_notes || null,
  };
}

async function getScan(id) { return await db.get('SELECT * FROM scans WHERE id = ?', [id]); }
async function getScanByLicense(licenseKey) { return await db.get('SELECT * FROM scans WHERE license_key = ?', [licenseKey]); }

async function createScan({ discordUsername, discordUserId, ttlMinutes, createdBy, notes }) {
  const id = generateScanId();
  const licenseKey = generateLicenseKey(config.licenseKeyPrefix);
  const downloadToken = require('crypto').randomBytes(24).toString('hex');
  const createdAt = nowIso();
  const expiresAt = new Date(Date.now() + (ttlMinutes || config.defaultScanTtlMinutes) * 60 * 1000).toISOString();

  await db.run(
    `INSERT INTO scans (id, license_key, download_token, discord_username, discord_user_id, status, created_at, expires_at, created_by, notes)
     VALUES (?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?)`,
    [id, licenseKey, downloadToken, discordUsername, discordUserId, createdAt, expiresAt, createdBy, notes || null]
  );
  for (const m of MODULES) {
    await db.run(`INSERT INTO scan_modules (scan_id, module_key, status) VALUES (?, ?, 'pending')`, [id, m.key]);
  }
  await addEvent(id, 'info', 'system', 'تم إنشاء جلسة فحص جديدة.', { discordUsername, discordUserId });
  audit({ actorAdminId: createdBy, actorType: 'admin', action: 'scan.create', targetType: 'scan', targetId: id, details: { discordUsername, discordUserId, expiresAt } });
  const scan = await getScan(id);
  hub.broadcast('scan.created', { scan: publicScan(scan) });
  return scan;
}

async function listScans({ status, q, limit = 50, offset = 0 } = {}) {
  const where = [];
  const params = [];
  if (status) { where.push('status = ?'); params.push(status); }
  if (q) {
    where.push('(id LIKE ? OR discord_username LIKE ? OR discord_user_id LIKE ? OR license_key LIKE ?)');
    const like = `%${q}%`;
    params.push(like, like, like, like);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const items = await db.all(`SELECT * FROM scans ${whereSql} ORDER BY created_at DESC LIMIT ? OFFSET ?`, [...params, limit, offset]);
  const totalRow = await db.get(`SELECT COUNT(*) as c FROM scans ${whereSql}`, params);
  return { items, total: Number(totalRow?.c || 0), limit, offset };
}

async function expireIfNeeded(scanRow) {
  if (!scanRow) return scanRow;
  if (['pending'].includes(scanRow.status) && new Date(scanRow.expires_at).getTime() < Date.now()) {
    await db.run(`UPDATE scans SET status = 'expired' WHERE id = ?`, [scanRow.id]);
    await addEvent(scanRow.id, 'warn', 'system', 'انتهت صلاحية جلسة الفحص قبل التفعيل.');
    audit({ actorType: 'system', action: 'scan.expired', targetType: 'scan', targetId: scanRow.id });
    const updated = await getScan(scanRow.id);
    hub.broadcast('scan.updated', { scan: publicScan(updated) });
    return updated;
  }
  return scanRow;
}

async function activateScan({ licenseKey, deviceSessionId, consent, deviceInfo }) {
  const scan = await getScanByLicense(licenseKey);
  if (!scan) return { error: 'مفتاح الترخيص غير صالح.' };
  const fresh = await expireIfNeeded(scan);
  if (fresh.status === 'revoked') return { error: 'تم إلغاء هذه الجلسة.' };
  if (fresh.status === 'expired') return { error: 'انتهت صلاحية هذه الجلسة.' };
  if (fresh.status === 'completed') return { error: 'تم اكتمال هذا الفحص مسبقاً.' };
  if (fresh.status === 'failed') return { error: 'هذه الجلسة في حالة فشل ولا يمكن تفعيلها.' };
  if (!consent) return { error: 'مطلوب موافقة صريحة قبل بدء الفحص.' };

  if (fresh.device_session_id && fresh.device_session_id !== deviceSessionId) {
    return { error: 'هذا المفتاح مرتبط بالفعل بجهاز/جلسة أخرى.' };
  }
  if (fresh.status === 'in_progress' && fresh.device_session_id === deviceSessionId) {
    return { scan: fresh, resumed: true };
  }
  if (fresh.status !== 'pending') {
    return { error: `لا يمكن تفعيل الجلسة من الحالة: ${fresh.status}` };
  }

  await db.run(
    `UPDATE scans SET status = 'in_progress', activated_at = ?, device_session_id = ?, device_info_json = ?, consent_at = ? WHERE id = ?`,
    [nowIso(), deviceSessionId, deviceInfo ? JSON.stringify(deviceInfo) : null, nowIso(), fresh.id]
  );
  await addEvent(fresh.id, 'info', 'system', 'تم تفعيل الفحص وربط الجلسة بالجهاز بعد الموافقة.', { deviceSessionId });
  audit({ actorType: 'agent', action: 'scan.activated', targetType: 'scan', targetId: fresh.id, details: { deviceSessionId } });
  const updated = await getScan(fresh.id);
  hub.broadcast('scan.updated', { scan: publicScan(updated) });
  return { scan: updated, resumed: false };
}

async function validateLicenseForDownload({ scanId, downloadToken, licenseKey }) {
  const scan = await getScan(scanId);
  if (!scan || !scan.download_token || scan.download_token !== downloadToken) {
    return { ok: false, error: 'رابط التحميل غير صالح.' };
  }
  const fresh = await expireIfNeeded(scan);
  if (fresh.status === 'revoked') return { ok: false, error: 'تم إلغاء هذه الجلسة.' };
  if (fresh.status === 'expired') return { ok: false, error: 'انتهت صلاحية هذه الجلسة.' };
  if (fresh.license_key !== String(licenseKey || '').trim().toUpperCase()) {
    return { ok: false, error: 'مفتاح الترخيص غير صحيح.' };
  }
  return { ok: true, scan: publicScan(fresh) };
}

async function addEvent(scanId, level, category, message, data) {
  const ts = nowIso();
  await db.run(
    `INSERT INTO scan_events (scan_id, ts, level, category, message, data_json) VALUES (?, ?, ?, ?, ?, ?)`,
    [scanId, ts, level, category, message, data ? JSON.stringify(data) : null]
  );
  hub.broadcast('scan.event', { scanId, event: { ts, level, category, message, data: data || null } });
}

async function listEvents(scanId, { limit = 200, offset = 0 } = {}) {
  const rows = await db.all('SELECT * FROM scan_events WHERE scan_id = ? ORDER BY id DESC LIMIT ? OFFSET ?', [scanId, limit, offset]);
  return rows.map((r) => ({ id: r.id, ts: r.ts, level: r.level, category: r.category, message: r.message, data: safeParse(r.data_json, null) }));
}

async function updateModule(scanId, moduleKey, patch) {
  const current = await db.get('SELECT * FROM scan_modules WHERE scan_id = ? AND module_key = ?', [scanId, moduleKey]);
  if (!current) return null;
  const next = {
    status: patch.status ?? current.status,
    started_at: patch.startedAt ?? current.started_at,
    finished_at: patch.finishedAt ?? current.finished_at,
    summary_json: patch.summary ? JSON.stringify(patch.summary) : current.summary_json,
    findings_count: typeof patch.findingsCount === 'number' ? patch.findingsCount : current.findings_count,
  };
  await db.run(
    `UPDATE scan_modules SET status=?, started_at=?, finished_at=?, summary_json=?, findings_count=? WHERE scan_id=? AND module_key=?`,
    [next.status, next.started_at, next.finished_at, next.summary_json, next.findings_count, scanId, moduleKey]
  );
  const updated = await db.get('SELECT * FROM scan_modules WHERE scan_id = ? AND module_key = ?', [scanId, moduleKey]);
  const out = { ...updated, summary: safeParse(updated.summary_json, null) };
  hub.broadcast('scan.module', { scanId, module: out });
  return out;
}

async function listModules(scanId) {
  const rows = await db.all('SELECT * FROM scan_modules WHERE scan_id = ? ORDER BY id ASC', [scanId]);
  return rows.map((r) => ({
    key: r.module_key, status: r.status, startedAt: r.started_at, finishedAt: r.finished_at,
    summary: safeParse(r.summary_json, null), findingsCount: r.findings_count,
  }));
}

async function addFindings(scanId, moduleKey, findings) {
  const created = [];
  for (const f of findings) {
    const createdAt = nowIso();
    await db.run(
      `INSERT INTO findings (scan_id, module_key, severity, code, title, description, evidence_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [scanId, moduleKey, f.severity || 'informational', f.code || 'GENERIC', f.title, f.description || '', f.evidence ? JSON.stringify(f.evidence) : null, createdAt]
    );
    created.push({ scanId, moduleKey, ...f, createdAt });
  }
  if (created.length) {
    await addEvent(scanId, 'alert', moduleKey, `تم تسجيل ${created.length} مؤشر/ملاحظة.`, { count: created.length });
    hub.broadcast('scan.findings', { scanId, count: created.length, moduleKey });
  }
  return created;
}

async function listFindings(scanId) {
  const rows = await db.all('SELECT * FROM findings WHERE scan_id = ? ORDER BY id ASC', [scanId]);
  return rows.map((r) => ({
    id: r.id, scanId: r.scan_id, moduleKey: r.module_key, severity: r.severity, code: r.code,
    title: r.title, description: r.description, evidence: safeParse(r.evidence_json, null), reviewStatus: r.review_status || 'pending', createdAt: r.created_at,
  }));
}

async function computeProgress(scanId) {
  const mods = await listModules(scanId);
  const total = mods.length || MODULES.length;
  const done = mods.filter((m) => ['done', 'error', 'skipped'].includes(m.status)).length;
  const running = mods.find((m) => m.status === 'running');
  return { total, done, percent: Math.round((done / total) * 100), currentModule: running ? running.key : null };
}

async function completeScan(scanId) {
  const scan = await getScan(scanId);
  if (!scan) return { error: 'Not found' };
  if (scan.status === 'completed') return { scan, already: true };
  const findings = await listFindings(scanId);
  const risk = computeRisk(findings);
  await db.run(`UPDATE scans SET status = 'completed', completed_at = ?, risk_level = ? WHERE id = ?`, [nowIso(), risk.level, scanId]);
  await addEvent(scanId, 'info', 'system', `اكتمل الفحص. مستوى الخطورة: ${risk.level}.`, { risk });
  audit({ actorType: 'agent', action: 'scan.completed', targetType: 'scan', targetId: scanId, details: { riskLevel: risk.level, score: risk.score } });
  const updated = await getScan(scanId);
  hub.broadcast('scan.updated', { scan: publicScan(updated) });
  return { scan: updated, risk };
}

async function failScan(scanId, reason) {
  await db.run(`UPDATE scans SET status = 'failed' WHERE id = ?`, [scanId]);
  await addEvent(scanId, 'warn', 'system', `فشل الفحص: ${reason || 'سبب غير معروف'}`);
  audit({ actorType: 'agent', action: 'scan.failed', targetType: 'scan', targetId: scanId, details: { reason } });
  const updated = await getScan(scanId);
  hub.broadcast('scan.updated', { scan: publicScan(updated) });
  return updated;
}

async function revokeScan(scanId, adminId) {
  const scan = await getScan(scanId);
  if (!scan) return { error: 'Not found' };
  if (scan.status === 'completed') return { error: 'لا يمكن إلغاء فحص مكتمل.' };
  await db.run(`UPDATE scans SET status = 'revoked' WHERE id = ?`, [scanId]);
  await addEvent(scanId, 'warn', 'system', 'تم إلغاء الجلسة من لوحة التحكم.');
  audit({ actorAdminId: adminId, actorType: 'admin', action: 'scan.revoke', targetType: 'scan', targetId: scanId });
  const updated = await getScan(scanId);
  hub.broadcast('scan.updated', { scan: publicScan(updated) });
  return { scan: updated };
}

async function setReviewNotes(scanId, notes, adminId) {
  await db.run(`UPDATE scans SET review_notes = ? WHERE id = ?`, [notes || null, scanId]);
  audit({ actorAdminId: adminId, actorType: 'admin', action: 'scan.review_notes', targetType: 'scan', targetId: scanId });
  const updated = await getScan(scanId);
  hub.broadcast('scan.updated', { scan: publicScan(updated) });
  return updated;
}

async function stats() {
  const totals = await db.get(`
    SELECT
      COUNT(*) as total,
      SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) as completed,
      SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) as pending,
      SUM(CASE WHEN status = 'in_progress' THEN 1 ELSE 0 END) as in_progress,
      SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) as failed,
      SUM(CASE WHEN status = 'expired' THEN 1 ELSE 0 END) as expired,
      SUM(CASE WHEN status = 'revoked' THEN 1 ELSE 0 END) as revoked,
      SUM(CASE WHEN risk_level IN ('high','critical') THEN 1 ELSE 0 END) as flagged
    FROM scans`);
  const recent = (await db.all(`SELECT * FROM scans ORDER BY created_at DESC LIMIT 8`)).map(publicScan);
  const activeRows = await db.all(`SELECT * FROM scans WHERE status = 'in_progress' ORDER BY activated_at DESC LIMIT 10`);
  const active = [];
  for (const s of activeRows) { const scan = publicScan(s); scan.progress = await computeProgress(s.id); active.push(scan); }
  let daily;
  if (db.getMode() === 'pg') {
    daily = await db.all(`SELECT to_char(created_at::date, 'YYYY-MM-DD') as day, COUNT(*)::int as count FROM scans WHERE created_at >= ? GROUP BY created_at::date ORDER BY created_at::date ASC`, [new Date(Date.now()-14*86400000).toISOString()]);
  } else {
    daily = await db.all(`SELECT substr(created_at, 1, 10) as day, COUNT(*) as count FROM scans WHERE created_at >= ? GROUP BY day ORDER BY day ASC`, [new Date(Date.now()-14*86400000).toISOString()]);
  }
  const riskBreakdown = await db.all(`SELECT risk_level as level, COUNT(*) as count FROM scans WHERE risk_level IS NOT NULL GROUP BY risk_level`);
  return { totals: { total:0,completed:0,pending:0,in_progress:0,failed:0,expired:0,revoked:0,flagged:0, ...(totals||{}) }, recent, active, daily, riskBreakdown };
}

async function getFullScan(scanId) {
  const scan = await getScan(scanId);
  if (!scan) return null;
  return {
    ...publicScan(scan),
    modules: await listModules(scanId),
    findings: await listFindings(scanId),
    events: await listEvents(scanId, { limit: 500 }),
    progress: await computeProgress(scanId),
  };
}

module.exports = {
  MODULES, getModules, createScan, getScan, getScanByLicense, listScans, publicScan, expireIfNeeded,
  activateScan, validateLicenseForDownload, addEvent, listEvents, updateModule, listModules, addFindings, listFindings,
  computeProgress, completeScan, failScan, revokeScan, setReviewNotes, stats, getFullScan,
};
