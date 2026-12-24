const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const scanService = require('./scanService');
const { computeRisk } = require('./risk');
const { nowIso } = require('../utils/crypto');

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

const SEV_LABEL = { critical: 'حرج', high: 'مرتفع', medium: 'متوسط', low: 'منخفض', informational: 'معلوماتي' };
const STATUS_LABEL = { pending: 'قيد الانتظار', in_progress: 'قيد الفحص', completed: 'مكتمل', failed: 'فشل', expired: 'منتهي', revoked: 'ملغي' };

async function buildReport(scanRow) {
  const full = await scanService.getFullScan(scanRow.id);
  if (!full) throw new Error('لم يتم العثور على الفحص');
  const risk = computeRisk(full.findings || []);
  const summary = {
    scanId: full.id,
    discordUsername: full.discordUsername,
    discordUserId: full.discordUserId,
    status: full.status,
    riskLevel: full.riskLevel || risk.level,
    risk,
    createdAt: full.createdAt,
    activatedAt: full.activatedAt,
    completedAt: full.completedAt,
    durationSeconds: full.activatedAt && full.completedAt
      ? Math.round((new Date(full.completedAt) - new Date(full.activatedAt)) / 1000)
      : null,
    deviceInfo: full.deviceInfo,
    modules: (full.modules || []).map((m) => ({
      key: m.key, status: m.status, findingsCount: m.findingsCount,
      startedAt: m.startedAt, finishedAt: m.finishedAt,
    })),
    findingsCount: (full.findings || []).length,
    findingsBySeverity: risk.counts,
  };
  return {
    meta: {
      generatedAt: nowIso(),
      reportVersion: '2.0',
      generator: 'Hack Hunter Platform',
      disclaimer: 'هذا التقرير ملخص فني مبني على جمع بيانات بموافقة صريحة. المؤشرات إشارات سياقية تحتاج مراجعة بشرية من مسؤول مؤهل. لا يكفي مؤشر واحد للحكم النهائي على أي شخص.',
    },
    scan: summary,
    modules: full.modules || [],
    findings: full.findings || [],
    events: (full.events || []).filter((e) => e.level !== 'debug'),
    reviewNotes: full.reviewNotes || '',
  };
}

function renderHtml(report) {
  const s = report.scan;
  const di = s.deviceInfo || {};
  const modLabel = (key) => (scanService.MODULES.find((m) => m.key === key) || {}).label || key;
  const rows = (pairs) => pairs.map(([k, v]) => `<div class="kv"><span>${esc(k)}</span><strong>${esc(v ?? '—')}</strong></div>`).join('');
  const findings = report.findings.map((f) => {
    const ev = f.evidence && typeof f.evidence === 'object'
      ? Object.entries(f.evidence).filter(([, v]) => v !== null && v !== undefined && typeof v !== 'object')
          .map(([k, v]) => `${k}: ${String(v).slice(0, 260)}`).join(' | ')
      : '';
    return `<div class="finding">
      <div class="finding-head"><span class="sev sev-${esc(f.severity)}">${esc(SEV_LABEL[f.severity] || f.severity)}</span><strong>${esc(f.title)}</strong></div>
      <div class="muted">الوحدة: ${esc(modLabel(f.moduleKey))} · الرمز: <span class="mono">${esc(f.code)}</span> · حالة المراجعة: ${esc(f.reviewStatus === 'reviewed' ? 'تمت المراجعة' : 'بانتظار المراجعة')}</div>
      <p>${esc(f.description || '')}</p>
      ${ev ? `<div class="ev mono">${esc(ev)}</div>` : ''}
    </div>`;
  }).join('') || '<div class="muted">لم يتم تسجيل مؤشرات في هذا الفحص.</div>';
  const modules = report.modules.map((m) => `<div class="mod"><strong>${esc(modLabel(m.key))}</strong><span>${esc(m.status)} · ${m.findingsCount || 0} مؤشر</span></div>`).join('');

  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<title>Hack Hunter — ${esc(s.scanId)}</title>
<style>
  @page { size: A4; margin: 14mm; }
  * { box-sizing: border-box; }
  body { font-family: "IBM Plex Sans Arabic", "Cairo", "Segoe UI", Tahoma, Arial, sans-serif; color:#eef5f4; background:#0a0d10; margin:0; font-size:12px; line-height:1.8; }
  .hdr { display:flex; justify-content:space-between; align-items:center; border-bottom:2px solid #2dd4a8; padding-bottom:14px; margin-bottom:20px; }
  .brand { font-size:26px; font-weight:800; letter-spacing:.3px; }
  .brand span { color:#2dd4a8; }
  .sub { color:#95a7b5; font-size:11px; }
  h2 { font-size:15px; color:#5ee7c2; margin:22px 0 10px; border-bottom:1px solid #243140; padding-bottom:6px; }
  .grid { display:grid; grid-template-columns:1fr 1fr; gap:10px 22px; background:#11161b; border:1px solid #243140; border-radius:12px; padding:16px; }
  .kv { display:flex; justify-content:space-between; gap:12px; border-bottom:1px dashed #243140; padding:4px 0; }
  .kv span { color:#95a7b5; } .kv strong { color:#eef5f4; font-weight:700; text-align:left; word-break:break-word; }
  .mono { font-family:Consolas,"Courier New",monospace; direction:ltr; unicode-bidi:embed; }
  .badge { display:inline-block; padding:4px 12px; border-radius:8px; background:rgba(45,212,168,.12); color:#5ee7c2; font-weight:800; }
  .notice { background:#11161b; border:1px solid #243140; border-right:3px solid #2dd4a8; border-radius:10px; padding:12px 16px; color:#b9c9d6; }
  .mod { display:flex; justify-content:space-between; padding:6px 10px; border-bottom:1px solid #1b242d; }
  .mod span { color:#95a7b5; }
  .finding { background:#11161b; border:1px solid #243140; border-radius:10px; padding:12px 14px; margin-bottom:9px; }
  .finding-head { display:flex; gap:10px; align-items:center; }
  .sev { font-size:10px; padding:2px 9px; border-radius:6px; font-weight:800; }
  .sev-critical,.sev-high { background:rgba(240,82,82,.15); color:#ff8b8b; }
  .sev-medium { background:rgba(245,184,75,.15); color:#f5b84b; }
  .sev-low,.sev-informational { background:rgba(45,212,168,.12); color:#5ee7c2; }
  .muted { color:#95a7b5; font-size:10.5px; }
  .finding p { margin:6px 0; color:#dbe6ee; }
  .ev { color:#95a7b5; font-size:10px; background:#0a0d10; padding:7px 10px; border-radius:6px; white-space:pre-wrap; word-break:break-word; }
  .foot { margin-top:24px; border-top:1px solid #243140; padding-top:10px; color:#6f8293; font-size:10px; }
</style></head><body>
  <div class="hdr"><div><div class="brand">Hack <span>Hunter</span></div><div class="sub">تقرير فحص جنائي تقني بموافقة المستخدم</div></div>
  <div style="text-align:left"><div class="badge">${esc(STATUS_LABEL[s.status] || s.status)}</div><div class="sub">${esc(report.meta.generatedAt)}</div></div></div>
  <h2>ملخص الجلسة</h2>
  <div class="grid">
    ${rows([
      ['رقم الجلسة', s.scanId],
      ['مستخدم Discord', `${s.discordUsername} (${s.discordUserId})`],
      ['مستوى الخطورة', SEV_LABEL[s.riskLevel] || s.riskLevel || '—'],
      ['عدد المؤشرات', String(s.findingsCount)],
      ['تاريخ الإنشاء', s.createdAt],
      ['تاريخ التفعيل', s.activatedAt || '—'],
      ['تاريخ الاكتمال', s.completedAt || '—'],
      ['المدة (ثانية)', s.durationSeconds ?? '—'],
      ['اسم الجهاز', di.hostname],
      ['نظام التشغيل', di.osVersion],
      ['المستخدم المحلي', di.username],
      ['البنية', di.architecture],
    ])}
  </div>
  <h2>الوحدات</h2><div class="grid" style="display:block">${modules}</div>
  <h2>المؤشرات المكتشفة</h2>${findings}
  ${report.reviewNotes ? `<h2>ملاحظات المراجعة</h2><div class="notice">${esc(report.reviewNotes)}</div>` : ''}
  <h2>إخلاء مسؤولية</h2><div class="notice">${esc(report.meta.disclaimer)}</div>
  <div class="foot">لم يتم جمع كلمات مرور أو بيانات متصفح أو مستندات شخصية، ولم يتم تعديل أو حذف أي ملفات. جميع المعرّفات والتجزئات تظهر بصيغتها التقنية الأصلية.</div>
</body></html>`;
}

function findEdge() {
  const candidates = [
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  ];
  return candidates.find((p) => fs.existsSync(p)) || null;
}

async function getOrGeneratePdf(scanRow) {
  const report = await buildReport(scanRow);
  const outDir = path.resolve(__dirname, '..', '..', 'data', 'reports');
  fs.mkdirSync(outDir, { recursive: true });
  const filename = `hack-hunter-${scanRow.id}.pdf`;
  const filepath = path.join(outDir, filename);
  const htmlPath = path.join(outDir, `${scanRow.id}.html`);
  fs.writeFileSync(htmlPath, renderHtml(report), 'utf8');

  const edge = findEdge();
  if (edge) {
    await new Promise((resolve, reject) => {
      execFile(edge, [
        '--headless', '--disable-gpu', '--no-first-run', '--no-sandbox',
        '--disable-extensions', '--no-pdf-header-footer',
        `--print-to-pdf=${filepath}`,
        'file:///' + htmlPath.replace(/\\/g, '/'),
      ], { timeout: 45000 }, (err) => {
        if (err) return reject(err);
        resolve();
      });
    });
    try { fs.unlinkSync(htmlPath); } catch (_) {}
    if (fs.existsSync(filepath) && fs.statSync(filepath).size > 1000) {
      return { filepath, filename, report };
    }
  }
  throw new Error('تعذر إنشاء ملف PDF. تأكد من توفر Microsoft Edge أو تصدير JSON.');
}

module.exports = { buildReport, getOrGeneratePdf };
