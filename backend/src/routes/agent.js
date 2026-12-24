const express = require('express');
const { z } = require('zod');
const { requireScanToken, signScanToken } = require('../middleware/auth');
const scanService = require('../services/scanService');
const reportService = require('../services/reportService');
const { audit } = require('../utils/audit');

const router = express.Router();

const activateSchema = z.object({
  licenseKey: z.string().min(8).max(64),
  deviceSessionId: z.string().min(8).max(128),
  consent: z.boolean(),
  consentTextVersion: z.string().max(32).optional(),
  deviceInfo: z.object({
    hostname: z.string().max(128).optional(),
    username: z.string().max(128).optional(),
    osVersion: z.string().max(128).optional(),
    osBuild: z.string().max(128).optional(),
    architecture: z.string().max(32).optional(),
    cpu: z.string().max(128).optional(),
    ramGb: z.number().optional(),
    gpu: z.string().max(128).optional(),
    ipLocal: z.string().max(64).optional(),
    agentVersion: z.string().max(32).optional(),
  }).optional(),
});

router.post('/activate', async (req, res) => {
  const parsed = activateSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'بيانات غير صالحة', details: parsed.error.flatten() });
  const { licenseKey, deviceSessionId, consent, deviceInfo } = parsed.data;
  const result = await scanService.activateScan({ licenseKey: licenseKey.trim().toUpperCase(), deviceSessionId, consent, deviceInfo });
  if (result.error) return res.status(400).json({ error: result.error });
  const token = signScanToken(result.scan);
  const scan = scanService.publicScan(result.scan);
  res.json({ token, scan, resumed: !!result.resumed, modules: scanService.getModules() });
});

router.get('/me', requireScanToken, async (req, res) => {
  const scan = await scanService.getFullScan(req.scan.id);
  res.json({ scan, modules: scanService.getModules() });
});

const eventSchema = z.object({
  level: z.enum(['info','warn','alert']).default('info'),
  category: z.string().min(1).max(64).default('agent'),
  message: z.string().min(1).max(1000),
  data: z.any().optional(),
});
router.post('/events', requireScanToken, async (req, res) => {
  const scan = await scanService.expireIfNeeded(req.scan);
  if (!['in_progress'].includes(scan.status)) return res.status(400).json({ error: 'الجلسة ليست نشطة.' });
  const parsed = eventSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid input', details: parsed.error.flatten() });
  await scanService.addEvent(scan.id, parsed.data.level, parsed.data.category, parsed.data.message, parsed.data.data);
  res.json({ ok: true });
});

const moduleStartSchema = z.object({ moduleKey: z.string().min(1).max(64) });
router.post('/modules/start', requireScanToken, async (req, res) => {
  const scan = await scanService.expireIfNeeded(req.scan);
  if (scan.status !== 'in_progress') return res.status(400).json({ error: 'الجلسة ليست نشطة.' });
  const parsed = moduleStartSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid input', details: parsed.error.flatten() });
  const mod = await scanService.updateModule(scan.id, parsed.data.moduleKey, { status: 'running', startedAt: new Date().toISOString() });
  if (!mod) return res.status(404).json({ error: 'الوحدة غير موجودة' });
  await scanService.addEvent(scan.id, 'info', parsed.data.moduleKey, `بدأت الوحدة: ${parsed.data.moduleKey}`);
  res.json({ ok: true, module: mod });
});

const moduleCompleteSchema = z.object({
  moduleKey: z.string().min(1).max(64),
  status: z.enum(['done','error','skipped']).default('done'),
  summary: z.any().optional(),
  findings: z.array(z.object({
    severity: z.enum(['informational','low','medium','high','critical']).default('informational'),
    code: z.string().max(64).default('GENERIC'),
    title: z.string().min(1).max(200),
    description: z.string().max(2000).default(''),
    evidence: z.any().optional(),
  })).optional(),
});
router.post('/modules/complete', requireScanToken, async (req, res) => {
  const scan = await scanService.expireIfNeeded(req.scan);
  if (scan.status !== 'in_progress') return res.status(400).json({ error: 'الجلسة ليست نشطة.' });
  const parsed = moduleCompleteSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid input', details: parsed.error.flatten() });
  const { moduleKey, status, summary, findings } = parsed.data;
  if (Array.isArray(findings) && findings.length > 0) {
    await scanService.addFindings(scan.id, moduleKey, findings);
  }
  const mod = await scanService.updateModule(scan.id, moduleKey, {
    status, finishedAt: new Date().toISOString(), summary: summary || null,
    findingsCount: Array.isArray(findings) ? findings.length : undefined,
  });
  if (!mod) return res.status(404).json({ error: 'الوحدة غير موجودة' });
  await scanService.addEvent(scan.id, status === 'error' ? 'warn' : 'info', moduleKey, `انتهت الوحدة: ${moduleKey} (${status})`, { findings: Array.isArray(findings) ? findings.length : 0 });
  res.json({ ok: true, module: mod, progress: await scanService.computeProgress(scan.id) });
});

const completeSchema = z.object({ deviceInfo: z.any().optional() });
router.post('/complete', requireScanToken, async (req, res) => {
  const scan = await scanService.expireIfNeeded(req.scan);
  if (!['in_progress'].includes(scan.status)) return res.status(400).json({ error: 'الجلسة ليست نشطة.' });
  completeSchema.safeParse(req.body);
  const result = await scanService.completeScan(scan.id);
  if (result.error) return res.status(400).json({ error: result.error });
  const report = await reportService.buildReport(result.scan);
  res.json({ ok: true, scan: scanService.publicScan(result.scan), risk: result.risk, reportSummary: { scanId: report.scanId, risk: report.risk, counts: report.counts } });
});

const failSchema = z.object({ reason: z.string().max(500).optional() });
router.post('/fail', requireScanToken, async (req, res) => {
  const parsed = failSchema.safeParse(req.body || {});
  const reason = parsed.success ? parsed.data.reason : 'unknown';
  const updated = await scanService.failScan(req.scan.id, reason);
  res.json({ ok: true, scan: scanService.publicScan(updated) });
});

module.exports = router;
