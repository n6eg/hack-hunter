const express = require('express');
const bcrypt = require('bcryptjs');
const { z } = require('zod');
const db = require('../db');
const { requireAdmin, requireRole } = require('../middleware/auth');
const { audit } = require('../utils/audit');
const { uuid, nowIso } = require('../utils/crypto');

const router = express.Router();
router.use(requireAdmin);

router.get('/admins', requireRole('owner', 'admin'), async (req, res) => {
  const rows = await db.all(`SELECT id, email, name, role, active, created_at, last_login_at FROM admins ORDER BY created_at ASC`);
  res.json({ admins: rows });
});

const createAdminSchema = z.object({ email: z.string().email(), name: z.string().min(2).max(80), password: z.string().min(8).max(128), role: z.enum(['owner','admin','analyst']) });
router.post('/admins', requireRole('owner'), async (req, res) => {
  const parsed = createAdminSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid input', details: parsed.error.flatten() });
  const { email, name, password, role } = parsed.data;
  const exists = await db.get('SELECT id FROM admins WHERE email = ?', [email.toLowerCase()]);
  if (exists) return res.status(409).json({ error: 'البريد مستخدم بالفعل' });
  const id = uuid();
  await db.run(`INSERT INTO admins (id, email, name, password_hash, role, active, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [id, email.toLowerCase(), name, bcrypt.hashSync(password, 12), role, true, nowIso()]);
  await audit({ actorAdminId: req.admin.id, actorType: 'admin', action: 'admin.create', targetType: 'admin', targetId: id, ip: req.ip, details: { email, role } });
  const row = await db.get(`SELECT id, email, name, role, active, created_at, last_login_at FROM admins WHERE id = ?`, [id]);
  res.status(201).json({ admin: row });
});

const updateAdminSchema = z.object({ name: z.string().min(2).max(80).optional(), role: z.enum(['owner','admin','analyst']).optional(), active: z.boolean().optional(), password: z.string().min(8).max(128).optional() });
router.patch('/admins/:id', requireRole('owner'), async (req, res) => {
  const parsed = updateAdminSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid input', details: parsed.error.flatten() });
  const target = await db.get('SELECT * FROM admins WHERE id = ?', [req.params.id]);
  if (!target) return res.status(404).json({ error: 'Not found' });
  if (target.id === req.admin.id && parsed.data.active === false) return res.status(400).json({ error: 'لا يمكنك تعطيل حسابك.' });
  const next = {
    name: parsed.data.name ?? target.name,
    role: parsed.data.role ?? target.role,
    active: parsed.data.active === undefined ? !!target.active : !!parsed.data.active,
    password_hash: parsed.data.password ? bcrypt.hashSync(parsed.data.password, 12) : target.password_hash,
  };
  await db.run(`UPDATE admins SET name=?, role=?, active=?, password_hash=? WHERE id=?`, [next.name, next.role, next.active, next.password_hash, target.id]);
  await audit({ actorAdminId: req.admin.id, actorType: 'admin', action: 'admin.update', targetType: 'admin', targetId: target.id, ip: req.ip, details: { role: next.role, active: next.active } });
  const row = await db.get(`SELECT id, email, name, role, active, created_at, last_login_at FROM admins WHERE id = ?`, [target.id]);
  res.json({ admin: row });
});

router.get('/audit', requireRole('owner','admin'), async (req, res) => {
  const limit = Math.min(parseInt(req.query.limit || '100', 10) || 100, 500);
  const offset = parseInt(req.query.offset || '0', 10) || 0;
  const rows = (await db.all(`
    SELECT a.id, a.ts, a.actor_admin_id, a.actor_type, a.action, a.target_type, a.target_id, a.ip, a.details_json,
           ad.email as actor_email, ad.name as actor_name
    FROM audit_logs a LEFT JOIN admins ad ON ad.id = a.actor_admin_id
    ORDER BY a.id DESC LIMIT ? OFFSET ?`, [limit, offset])).map(r => ({ ...r, details: r.details_json ? (typeof r.details_json === 'string' ? JSON.parse(r.details_json) : r.details_json) : null, details_json: undefined }));
  const total = (await db.get('SELECT COUNT(*) as c FROM audit_logs')).c;
  res.json({ items: rows, total: Number(total), limit, offset });
});

router.get('/config', (req, res) => {
  const cfg = require('../config');
  res.json({ config: { nodeEnv: cfg.nodeEnv, port: cfg.port, defaultScanTtlMinutes: cfg.defaultScanTtlMinutes, licenseKeyPrefix: cfg.licenseKeyPrefix, corsOrigins: cfg.corsOrigins, jwtExpiresIn: cfg.jwtExpiresIn, database: db.getMode() } });
});

module.exports = router;
