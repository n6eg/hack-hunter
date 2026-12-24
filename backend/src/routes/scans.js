const express = require('express');
const { z } = require('zod');
const { requireAdmin, requireRole } = require('../middleware/auth');
const scanService = require('../services/scanService');
const reportService = require('../services/reportService');
const { audit } = require('../utils/audit');
const db = require('../db');

const router = express.Router();
router.use(requireAdmin);

router.get('/stats', async (req, res) => { res.json(await scanService.stats()); });
router.get('/modules', (req, res) => { res.json({ modules: scanService.getModules() }); });

router.get('/', async (req, res) => {
  const { status, q, limit, offset } = req.query;
  const result = await scanService.listScans({
    status: status || undefined, q: q || undefined,
    limit: Math.min(parseInt(limit || '50', 10) || 50, 200),
    offset: parseInt(offset || '0', 10) || 0,
  });
  res.json({ ...result, items: result.items.map(scanService.publicScan) });
});

const createSchema = z.object({
  discordUsername: z.string().min(2).max(64),
  discordUserId: z.string().min(3).max(64).regex(/^[0-9]{3,32}$/, 'Discord User ID must be a numeric ID'),
  ttlMinutes: z.number().int().min(15).max(60 * 24 * 14).optional(),
  notes: z.string().max(500).optional(),
});

router.post('/', requireRole('owner','admin','analyst'), async (req, res) => {
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid input', details: parsed.error.flatten() });
  const scan = await scanService.createScan({ ...parsed.data, createdBy: req.admin.id });
  const base = process.env.PUBLIC_APP_URL || `${req.protocol}://${req.get('host')}`;
  res.status(201).json({ scan: scanService.publicScan(scan), download: { landingUrl: `${base}/d/${scan.id}/${scan.download_token}` } });
});

router.get('/:id', async (req, res) => {
  const scan = await scanService.getFullScan(req.params.id);
  if (!scan) return res.status(404).json({ error: 'لم يتم العثور على الفحص' });
  res.json({ scan });
});

router.post('/:id/revoke', requireRole('owner','admin'), async (req, res) => {
  const result = await scanService.revokeScan(req.params.id, req.admin.id);
  if (result.error) return res.status(400).json({ error: result.error });
  res.json({ scan: scanService.publicScan(result.scan) });
});

router.post('/:id/notes', requireRole('owner','admin','analyst'), async (req, res) => {
  const notes = String((req.body && req.body.notes) || '').slice(0, 4000);
  const scan = await scanService.setReviewNotes(req.params.id, notes, req.admin.id);
  if (!scan) return res.status(404).json({ error: 'Not found' });
  res.json({ scan: scanService.publicScan(scan) });
});

router.get('/:id/report', async (req, res) => {
  const scan = await db.get('SELECT * FROM scans WHERE id = ?', [req.params.id]);
  if (!scan) return res.status(404).json({ error: 'Not found' });
  if (scan.status !== 'completed') return res.status(400).json({ error: 'الفحص لم يكتمل بعد' });
  const report = await reportService.buildReport(scan);
  res.json({ report });
});

router.get('/:id/report.pdf', async (req, res) => {
  const scan = await db.get('SELECT * FROM scans WHERE id = ?', [req.params.id]);
  if (!scan) return res.status(404).json({ error: 'Not found' });
  if (scan.status !== 'completed') return res.status(400).json({ error: 'الفحص لم يكتمل بعد' });
  const { filepath, filename } = await reportService.getOrGeneratePdf(scan);
  await audit({ actorAdminId: req.admin.id, actorType: 'admin', action: 'report.download_pdf', targetType: 'scan', targetId: scan.id, ip: req.ip });
  res.download(filepath, filename);
});

router.get('/:id/export.json', async (req, res) => {
  const scan = await db.get('SELECT * FROM scans WHERE id = ?', [req.params.id]);
  if (!scan) return res.status(404).json({ error: 'Not found' });
  if (scan.status !== 'completed') return res.status(400).json({ error: 'الفحص لم يكتمل بعد' });
  const report = await reportService.buildReport(scan);
  await audit({ actorAdminId: req.admin.id, actorType: 'admin', action: 'report.download_json', targetType: 'scan', targetId: scan.id, ip: req.ip });
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="hack-hunter-${scan.id}.json"`);
  res.send(JSON.stringify(report, null, 2));
});

module.exports = router;
