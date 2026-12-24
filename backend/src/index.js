const http = require('http');
const path = require('path');
const fs = require('fs');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const rateLimit = require('express-rate-limit');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

const config = require('./config');
const db = require('./db');
const hub = require('./ws/hub');
const { uuid, nowIso } = require('./utils/crypto');
const { audit } = require('./utils/audit');

const authRoutes = require('./routes/auth');
const scanRoutes = require('./routes/scans');
const adminRoutes = require('./routes/admin');
const agentRoutes = require('./routes/agent');
const scanService = require('./services/scanService');

async function bootstrapAdmin() {
  const row = await db.get('SELECT COUNT(*) as c FROM admins');
  const count = Number(row?.c || 0);
  if (count > 0) return;
  const email = config.bootstrapAdminEmail.toLowerCase();
  const password = config.bootstrapAdminPassword;
  const id = uuid();
  const hash = bcrypt.hashSync(password, 12);
  await db.run(
    `INSERT INTO admins (id, email, name, password_hash, role, active, created_at)
     VALUES (?, ?, ?, ?, 'owner', ?, ?)`,
    [id, email, 'Owner', hash, true, nowIso()]
  );
  console.log(`[bootstrap] Created initial owner admin: ${email}`);
  console.log('[bootstrap] IMPORTANT: change the bootstrap password after first login.');
  await audit({ actorType: 'system', action: 'system.bootstrap_admin', targetType: 'admin', targetId: id, details: { email } });
}

function signDownloadTicket(scanId) {
  return jwt.sign({ type: 'download', scanId }, config.jwtSecret, { expiresIn: '10m' });
}
function verifyDownloadTicket(token, scanId) {
  const payload = jwt.verify(token, config.jwtSecret);
  if (payload.type !== 'download' || payload.scanId !== scanId) throw new Error('invalid');
  return payload;
}

function buildScannerPayload(baseExePath, scan, serverUrl) {
  const cfg = {
    serverUrl,
    licenseKey: scan.license_key,
    scanId: scan.id,
    discordUsername: scan.discord_username,
    discordUserId: scan.discord_user_id,
    expiresAt: scan.expires_at,
    generatedAt: new Date().toISOString(),
  };
  return Buffer.concat([
    fs.readFileSync(baseExePath),
    Buffer.from('HHCFG1:' + Buffer.from(JSON.stringify(cfg), 'utf8').toString('base64'), 'utf8'),
  ]);
}

async function main() {
  await db.init();
  await bootstrapAdmin();

  const app = express();
  app.set('trust proxy', 1);
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.use(cors({
    origin: (origin, cb) => {
      if (!origin) return cb(null, true);
      if (config.corsOrigins.includes(origin)) return cb(null, true);
      return cb(null, true); // local/dev; tighten in production
    },
    credentials: true,
  }));
  app.use(express.json({ limit: '2mb' }));
  app.use(morgan('dev'));

  const apiLimiter = rateLimit({ windowMs: 60 * 1000, max: 300, standardHeaders: true, legacyHeaders: false });
  app.use('/api', apiLimiter);
  const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 40, standardHeaders: true, legacyHeaders: false, message: { error: 'محاولات كثيرة، حاول لاحقاً.' } });
  app.use('/api/auth/login', authLimiter);
  app.use('/api/agent/activate', authLimiter);
  app.use('/api/public', authLimiter);

  app.get('/api/health', async (req, res) => {
    res.json({ ok: true, name: 'hack-hunter-backend', db: db.getMode(), ts: new Date().toISOString() });
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/scans', scanRoutes);
  app.use('/api/admin', adminRoutes);
  app.use('/api/agent', agentRoutes);

  // PUBLIC: landing page data (no secrets except scan reference)
  app.get('/api/public/scan/:scanId/:token', async (req, res) => {
    const scan = await db.get('SELECT id, download_token, discord_username, status, expires_at, created_at FROM scans WHERE id = ?', [req.params.scanId]);
    if (!scan || !scan.download_token || scan.download_token !== req.params.token) {
      return res.status(404).json({ error: 'رابط الفحص غير صالح.' });
    }
    const fresh = await scanService.expireIfNeeded(scan);
    res.json({
      scan: {
        id: fresh.id,
        discordUsername: fresh.discord_username,
        status: fresh.status,
        expiresAt: fresh.expires_at,
        createdAt: fresh.created_at,
      }
    });
  });

  // PUBLIC: validate license key for a private link and issue a short-lived download ticket
  app.post('/api/public/scan/:scanId/:token/validate', async (req, res) => {
    const { licenseKey } = req.body || {};
    const result = await scanService.validateLicenseForDownload({
      scanId: req.params.scanId,
      downloadToken: req.params.token,
      licenseKey,
    });
    if (!result.ok) return res.status(400).json({ error: result.error });
    const downloadTicket = signDownloadTicket(req.params.scanId);
    await audit({ actorType: 'system', action: 'scan.download_validated', targetType: 'scan', targetId: req.params.scanId, ip: req.ip });
    res.json({ ok: true, downloadTicket, scan: { id: result.scan.id, status: result.scan.status, expiresAt: result.scan.expiresAt } });
  });

  // Generic EXE download (no embedded key) - still requires license in app
  app.get('/api/download/scanner', (req, res) => {
    const candidates = [
      path.resolve(__dirname, '..', 'assets', 'HackHunter-Scanner.exe'),
      path.resolve(__dirname, '..', 'data', 'downloads', 'HackHunter-Scanner.exe'),
    ];
    const file = candidates.find((p) => fs.existsSync(p));
    if (!file) return res.status(404).json({ error: 'ملف الفاحص غير موجود.' });
    res.download(file, 'HackHunter-Scanner.exe');
  });

  app.get('/api/download/scanner/zip', (req, res) => {
    const file = path.resolve(__dirname, '..', 'data', 'downloads', 'HackHunter-Scanner-Windows.zip');
    if (!fs.existsSync(file)) return res.status(404).json({ error: 'الحزمة الاحتياطية غير موجودة.' });
    res.download(file, 'HackHunter-Scanner-Windows.zip');
  });

  // Private per-scan download: requires a valid short-lived ticket obtained after server-side license validation.
  app.get('/api/download/scanner/:scanId/:token', async (req, res) => {
    const ticket = String(req.query.ticket || '');
    if (!ticket) return res.status(401).json({ error: 'مطلوب التحقق من مفتاح الترخيص قبل التحميل.' });
    try { verifyDownloadTicket(ticket, req.params.scanId); } catch { return res.status(401).json({ error: 'صلاحية التحقق انتهت. أعد إدخال المفتاح.' }); }

    const scan = await db.get('SELECT * FROM scans WHERE id = ?', [req.params.scanId]);
    if (!scan || !scan.download_token || scan.download_token !== req.params.token) {
      return res.status(404).json({ error: 'رابط التحميل غير صالح.' });
    }
    const fresh = await scanService.expireIfNeeded(scan);
    if (fresh.status === 'revoked') return res.status(400).json({ error: 'تم إلغاء هذه الجلسة.' });
    if (fresh.status === 'expired') return res.status(400).json({ error: 'انتهت صلاحية هذه الجلسة.' });

    const candidates = [
      path.resolve(__dirname, '..', 'assets', 'HackHunter-Scanner.exe'),
      path.resolve(__dirname, '..', 'data', 'downloads', 'HackHunter-Scanner.exe'),
    ];
    const baseExe = candidates.find((p) => fs.existsSync(p));
    if (!baseExe) return res.status(404).json({ error: 'ملف الفاحص غير موجود.' });

    const serverUrl = `${req.protocol}://${req.get('host')}`;
    const payload = buildScannerPayload(baseExe, fresh, serverUrl);

    await audit({ actorType: 'system', action: 'scanner.download', targetType: 'scan', targetId: fresh.id, ip: req.ip, details: { via: 'private-link' } });
    res.setHeader('Content-Type', 'application/vnd.microsoft.portable-executable');
    res.setHeader('Content-Disposition', `attachment; filename="HackHunter-Scanner-${fresh.id}.exe"`);
    res.setHeader('Content-Length', String(payload.length));
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).send(payload);
  });

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    console.error('[error]', err);
    res.status(500).json({ error: 'خطأ داخلي في الخادم' });
  });

  const server = http.createServer(app);
  hub.attach(server);
  server.listen(config.port, () => {
    console.log(`Hack Hunter backend listening on http://localhost:${config.port}`);
    console.log(`Environment: ${config.nodeEnv} | DB: ${db.getMode()}`);
  });
}

main().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
