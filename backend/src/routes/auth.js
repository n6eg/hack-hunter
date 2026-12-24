const express = require('express');
const bcrypt = require('bcryptjs');
const { z } = require('zod');
const db = require('../db');
const { signAdmin, requireAdmin } = require('../middleware/auth');
const { audit } = require('../utils/audit');
const { nowIso } = require('../utils/crypto');

const router = express.Router();
const loginSchema = z.object({ email: z.string().email(), password: z.string().min(1) });

router.post('/login', async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid input', details: parsed.error.flatten() });
  const { email, password } = parsed.data;
  const admin = await db.get('SELECT * FROM admins WHERE email = ?', [email.toLowerCase()]);
  if (!admin || !admin.active) {
    await audit({ actorType: 'system', action: 'auth.login_failed', details: { email }, ip: req.ip });
    return res.status(401).json({ error: 'بيانات الدخول غير صحيحة' });
  }
  const ok = bcrypt.compareSync(password, admin.password_hash);
  if (!ok) {
    await audit({ actorAdminId: admin.id, actorType: 'admin', action: 'auth.login_failed', ip: req.ip });
    return res.status(401).json({ error: 'بيانات الدخول غير صحيحة' });
  }
  await db.run('UPDATE admins SET last_login_at = ? WHERE id = ?', [nowIso(), admin.id]);
  await audit({ actorAdminId: admin.id, actorType: 'admin', action: 'auth.login', ip: req.ip });
  const token = signAdmin(admin);
  res.json({ token, admin: { id: admin.id, email: admin.email, name: admin.name, role: admin.role } });
});

router.get('/me', requireAdmin, (req, res) => { res.json({ admin: req.admin }); });

const changePwSchema = z.object({ currentPassword: z.string().min(1), newPassword: z.string().min(8).max(128) });
router.post('/change-password', requireAdmin, async (req, res) => {
  const parsed = changePwSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid input', details: parsed.error.flatten() });
  const admin = await db.get('SELECT * FROM admins WHERE id = ?', [req.admin.id]);
  if (!bcrypt.compareSync(parsed.data.currentPassword, admin.password_hash)) {
    return res.status(400).json({ error: 'كلمة المرور الحالية غير صحيحة' });
  }
  const hash = bcrypt.hashSync(parsed.data.newPassword, 12);
  await db.run('UPDATE admins SET password_hash = ? WHERE id = ?', [hash, admin.id]);
  await audit({ actorAdminId: admin.id, actorType: 'admin', action: 'auth.password_changed', ip: req.ip });
  res.json({ ok: true });
});

module.exports = router;
