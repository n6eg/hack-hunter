import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, RefreshCw, Copy, Download, Ban, ShieldAlert, Clock, User, Hash, FileJson, KeyRound, Link2, Save } from 'lucide-react';
import { api, downloadWithAuth } from '../api/client';
import type { Scan } from '../types';
import { StatusBadge, RiskBadge, formatDate, formatRelative, formatDuration, moduleLabel, EmptyState } from '../components/ui';
import { useToast } from '../components/Toast';
import { useLive } from '../hooks/useLive';

export function ScanDetailPage() {
  const { id = '' } = useParams();
  const toast = useToast();
  const [scan, setScan] = useState<Scan | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<'modules' | 'findings' | 'events' | 'device'>('modules');
  const [reviewNotes, setReviewNotes] = useState('');
  const [savingNotes, setSavingNotes] = useState(false);

  const load = useCallback(async () => {
    if (!id) return;
    try {
      setError(null);
      const res = await api.getScan(id);
      setScan(res.scan);
      setReviewNotes(res.scan.reviewNotes || '');
    } catch (e: any) {
      setError(e.message || 'فشل تحميل الفحص');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => { load(); }, [load]);

  useLive((msg) => {
    const p = msg.payload;
    if (!p) return;
    if ((msg.type === 'scan.updated' || msg.type === 'scan.module' || msg.type === 'scan.findings' || msg.type === 'scan.event' || msg.type === 'scan.created') && (p.scanId === id || p.scan?.id === id)) {
      api.getScan(id).then((r) => setScan(r.scan)).catch(() => {});
    }
  });

  function copy(text: string, label: string) {
    navigator.clipboard.writeText(text).then(() => toast.push('success', `تم نسخ ${label}`)).catch(() => toast.push('error', 'فشل النسخ'));
  }

  async function revoke() {
    if (!scan) return;
    if (!confirm(`إلغاء الفحص ${scan.id}؟`)) return;
    try {
      await api.revokeScan(scan.id);
      toast.push('success', 'تم إلغاء الفحص');
      load();
    } catch (e: any) {
      toast.push('error', e.message || 'فشل الإلغاء');
    }
  }

  async function saveNotes() {
    if (!scan) return;
    setSavingNotes(true);
    try {
      const res = await api.saveReviewNotes(scan.id, reviewNotes);
      setScan((prev) => prev ? { ...prev, reviewNotes: res.scan.reviewNotes } : prev);
      toast.push('success', 'تم حفظ ملاحظات المراجعة');
    } catch (e: any) { toast.push('error', e.message || 'تعذر حفظ الملاحظات'); }
    finally { setSavingNotes(false); }
  }

  async function downloadPdf() {
    if (!scan) return;
    try { await downloadWithAuth(api.getReportPdfUrl(scan.id), `hack-hunter-${scan.id}.pdf`); }
    catch (e: any) { toast.push('error', e.message || 'فشل تحميل PDF'); }
  }
  async function downloadJson() {
    if (!scan) return;
    try { await downloadWithAuth(api.getReportJsonUrl(scan.id), `hack-hunter-${scan.id}.json`); }
    catch (e: any) { toast.push('error', e.message || 'فشل تحميل JSON'); }
  }

  const durationSeconds = useMemo(() => {
    if (!scan?.activatedAt || !scan?.completedAt) return null;
    return Math.round((new Date(scan.completedAt).getTime() - new Date(scan.activatedAt).getTime()) / 1000);
  }, [scan]);

  if (loading) return <div className="card"><div className="muted">جاري التحميل...</div></div>;
  if (error || !scan) {
    return (
      <div className="card">
        <div style={{ color: '#ff8b8b', marginBottom: 12 }}>{error || 'الفحص غير موجود'}</div>
        <Link to="/scans" className="btn btn-secondary">رجوع للفحوصات</Link>
      </div>
    );
  }

  const p = scan.progress;
  const percent = p?.percent ?? 0;

  return (
    <div>
      <div style={{ marginBottom: 16 }}>
        <Link to="/scans" className="btn btn-ghost btn-sm" style={{ paddingInlineStart: 0 }}><ArrowLeft size={15} style={{ transform: 'scaleX(-1)' }} /> رجوع للفحوصات</Link>
      </div>

      <div className="page-header" style={{ alignItems: 'flex-start' }}>
        <div>
          <div className="row" style={{ gap: 12, flexWrap: 'wrap' }}>
            <h1 className="page-title" style={{ fontSize: 24 }}>{scan.discordUsername}</h1>
            <StatusBadge status={scan.status} />
            <RiskBadge level={scan.riskLevel} />
          </div>
          <p className="page-subtitle">
            <span className="mono">{scan.id}</span> · معرف ديسكورد <span className="mono">{scan.discordUserId}</span>
          </p>
        </div>
        <div className="row" style={{ flexWrap: 'wrap' }}>
          <button className="btn btn-secondary" onClick={load}><RefreshCw size={15} /> تحديث</button>
          {scan.status === 'completed' && (
            <>
              <button className="btn btn-secondary" onClick={downloadJson}><FileJson size={15} /> JSON</button>
              <button className="btn btn-primary" onClick={downloadPdf}><Download size={15} /> تحميل PDF</button>
            </>
          )}
          {(scan.status === 'pending' || scan.status === 'in_progress') && scan.downloadToken && (
            <a className="btn btn-primary" href={api.getLandingUrl(scan)} target="_blank" rel="noreferrer"><Link2 size={15} /> صفحة التحميل الخاصة</a>
          )}
          {(scan.status === 'pending' || scan.status === 'in_progress') && (
            <button className="btn btn-danger" onClick={revoke}><Ban size={15} /> إلغاء</button>
          )}
        </div>
      </div>

      <div className="grid-4" style={{ marginBottom: 20 }}>
        <div className="card stat-card">
          <div className="stat-label">التقدم</div>
          <div className="stat-value" style={{ color: scan.status === 'completed' ? '#34d399' : '#38bdf8' }}>{percent}%</div>
          <div className="stat-meta">{p?.done ?? 0} من {p?.total ?? 9} وحدات</div>
        </div>
        <div className="card stat-card">
          <div className="stat-label">المؤشرات</div>
          <div className="stat-value">{scan.findings?.length ?? 0}</div>
          <div className="stat-meta">عدد المؤشرات المسجلة</div>
        </div>
        <div className="card stat-card">
          <div className="stat-label">المدة</div>
          <div className="stat-value" style={{ fontSize: 24 }}>{formatDuration(durationSeconds)}</div>
          <div className="stat-meta">{scan.activatedAt ? `بدأ ${formatRelative(scan.activatedAt)}` : 'لم يبدأ'}</div>
        </div>
        <div className="card stat-card">
          <div className="stat-label">الانتهاء</div>
          <div className="stat-value" style={{ fontSize: 20 }}>{formatDate(scan.expiresAt).split(',')[0]}</div>
          <div className="stat-meta">{formatDate(scan.expiresAt)}</div>
        </div>
      </div>

      {scan.status === 'in_progress' && (
        <div className="card" style={{ marginBottom: 20, padding: 18 }}>
          <div className="row-between" style={{ marginBottom: 10 }}>
            <div>
              <div style={{ fontSize: 14, fontWeight: 700, color: '#fff' }}>الفحص قيد التنفيذ</div>
              <div style={{ fontSize: 12, color: '#95a7b5', marginTop: 4 }}>
                الوحدة الحالية: <span style={{ color: '#dbe6ee' }}>{p?.currentModule ? moduleLabel(p.currentModule) : 'جاري البدء...'}</span>
              </div>
            </div>
            <div style={{ fontSize: 13, color: '#38bdf8', fontWeight: 700 }}>{percent}%</div>
          </div>
          <div className="progress-track" style={{ height: 10 }}>
            <div className="progress-fill blue" style={{ width: `${percent}%` }} />
          </div>
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 20, alignItems: 'start' }}>
        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          <div style={{ display: 'flex', gap: 0, borderBottom: '1px solid var(--border)', padding: '0 16px', overflowX: 'auto' }}>
            {([
              ['modules', `الوحدات (${scan.modules?.length || 0})`],
              ['findings', `المؤشرات (${scan.findings?.length || 0})`],
              ['events', `الأحداث (${scan.events?.length || 0})`],
              ['device', 'معلومات الجهاز'],
            ] as const).map(([k, label]) => (
              <button key={k} onClick={() => setTab(k)}
                style={{ padding: '14px 14px', fontSize: 13, fontWeight: 600, color: tab === k ? '#fff' : '#95a7b5', borderBottom: `2px solid ${tab === k ? 'var(--red)' : 'transparent'}`, marginBottom: -1, whiteSpace: 'nowrap' }}>
                {label}
              </button>
            ))}
          </div>
          <div style={{ padding: 18 }}>
            {tab === 'modules' && <ModulesTab scan={scan} />}
            {tab === 'findings' && <FindingsTab scan={scan} />}
            {tab === 'events' && <EventsTab scan={scan} />}
            {tab === 'device' && <DeviceTab scan={scan} />}
          </div>
        </div>

        <div className="stack" style={{ gap: 16 }}>
          <div className="card">
            <div className="card-header">
              <div>
                <div className="card-title">بيانات الفحص</div>
                <div className="card-subtitle">المعرفات والتوقيت</div>
              </div>
            </div>
            <MetaRow icon={<Hash size={14} />} label="رقم الفحص" value={scan.id} mono onCopy={() => copy(scan.id, 'رقم الفحص')} />
            <MetaRow icon={<KeyRound size={14} />} label="مفتاح الترخيص" value={scan.licenseKey} mono onCopy={() => copy(scan.licenseKey, 'مفتاح الترخيص')} />
            {scan.downloadToken && (
              <div style={{ padding: '10px 0', borderBottom: '1px solid var(--border)' }}>
                <div className="row" style={{ gap: 6, color: 'var(--text-muted)', fontSize: 12, marginBottom: 4 }}><Link2 size={14} /> رابط صفحة التحميل</div>
                <div className="row-between" style={{ gap: 8 }}>
                  <a
                    href={api.getLandingUrl(scan)}
                    target="_blank"
                    rel="noreferrer"
                    className="mono"
                    style={{ fontSize: 11.5, direction: 'ltr', color: '#38bdf8', textDecoration: 'underline', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1 }}
                    title="اضغط لفتح رابط التحميل"
                  >
                    {api.getLandingUrl(scan)}
                  </a>
                  <button className="btn btn-ghost btn-sm" onClick={() => copy(api.getLandingUrl(scan), 'رابط التحميل')} title="نسخ الرابط"><Copy size={14} /></button>
                </div>
              </div>
            )}
            <MetaRow icon={<User size={14} />} label="مستخدم ديسكورد" value={scan.discordUsername} sub={scan.discordUserId} />
            <MetaRow icon={<Clock size={14} />} label="تاريخ الإنشاء" value={formatDate(scan.createdAt)} />
            <MetaRow icon={<Clock size={14} />} label="وقت البدء" value={formatDate(scan.activatedAt)} />
            <MetaRow icon={<Clock size={14} />} label="وقت الاكتمال" value={formatDate(scan.completedAt)} />
            <MetaRow icon={<Clock size={14} />} label="ينتهي في" value={formatDate(scan.expiresAt)} />
            {scan.consentAt && <MetaRow icon={<ShieldAlert size={14} />} label="تم تسجيل الموافقة" value={formatDate(scan.consentAt)} />}
          </div>

          {scan.notes && (
            <div className="card">
              <div className="card-title" style={{ marginBottom: 10 }}>ملاحظات</div>
              <div style={{ fontSize: 13, color: '#dbe6ee', whiteSpace: 'pre-wrap', lineHeight: 1.7 }}>{scan.notes}</div>
            </div>
          )}

          <div className="card">
            <div className="card-title" style={{ marginBottom: 10 }}>ملاحظات المراجعة</div>
            <textarea value={reviewNotes} onChange={(e) => setReviewNotes(e.target.value)} placeholder="أضف ملاحظات المراجعة البشرية هنا..." style={{ minHeight: 90, width: '100%' }} />
            <button className="btn btn-secondary" style={{ marginTop: 10 }} onClick={saveNotes} disabled={savingNotes}><Save size={14} /> {savingNotes ? 'جارٍ الحفظ...' : 'حفظ الملاحظات'}</button>
          </div>

          <div className="card">
            <div className="card-title" style={{ marginBottom: 10 }}>ملخص الخطورة</div>
            {scan.riskLevel ? (
              <div>
                <div style={{ marginBottom: 10 }}><RiskBadge level={scan.riskLevel} /></div>
                <p style={{ margin: 0, fontSize: 12, color: '#95a7b5', lineHeight: 1.7 }}>
                  يتم حساب الخطورة بناءً على مجموع المؤشرات. مؤشر واحد لا يكفي للحكم.
                </p>
              </div>
            ) : (
              <p style={{ margin: 0, fontSize: 12, color: '#95a7b5', lineHeight: 1.7 }}>
                سيتم تحديد مستوى الخطورة بعد اكتمال الفحص.
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function MetaRow({ icon, label, value, sub, mono, onCopy }: { icon: React.ReactNode; label: string; value: string; sub?: string; mono?: boolean; onCopy?: () => void }) {
  return (
    <div style={{ display: 'flex', gap: 10, padding: '10px 0', borderBottom: '1px solid #243140' }}>
      <div style={{ color: '#6f8293', marginTop: 2 }}>{icon}</div>
      <div style={{ minWidth: 0, flex: 1 }}>
        <div style={{ fontSize: 11, color: '#95a7b5', marginBottom: 3 }}>{label}</div>
        <div className={mono ? 'mono' : ''} style={{ fontSize: 13, color: '#eef5f4', wordBreak: 'break-word' }}>{value || '—'}</div>
        {sub && <div className="mono" style={{ fontSize: 11, color: '#6f8293', marginTop: 2 }}>{sub}</div>}
      </div>
      {onCopy && (
        <button className="btn btn-ghost btn-icon" onClick={onCopy} title="نسخ" style={{ alignSelf: 'flex-start' }}><Copy size={13} /></button>
      )}
    </div>
  );
}

function ModulesTab({ scan }: { scan: Scan }) {
  const modules = scan.modules || [];
  if (modules.length === 0) return <EmptyState title="لا توجد بيانات" text="ستظهر حالة الوحدات بعد بدء الفحص." />;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {modules.map((m) => {
        const statusColor = m.status === 'done' ? '#34d399' : m.status === 'running' ? '#38bdf8' : m.status === 'error' ? '#fb7185' : m.status === 'skipped' ? '#94a3b8' : '#64748b';
        const statusLabel: Record<string, string> = { done: 'مكتمل', running: 'يعمل', error: 'خطأ', skipped: 'تم التخطي', pending: 'انتظار' };
        return (
          <div key={m.key} style={{ padding: '14px 14px', background: '#11161b', border: '1px solid #243140', borderRadius: 8 }}>
            <div className="row-between" style={{ gap: 12 }}>
              <div className="row" style={{ gap: 10 }}>
                <span style={{ width: 9, height: 9, borderRadius: '50%', background: statusColor, boxShadow: m.status === 'running' ? '0 0 0 4px rgba(45,212,168,0.16)' : 'none' }} />
                <div>
                  <div style={{ fontSize: 14, fontWeight: 600, color: '#eef5f4' }}>{moduleLabel(m.key)}</div>
                  <div style={{ fontSize: 11, color: '#6f8293', marginTop: 3 }}>
                    {m.startedAt ? `بدأ ${formatDate(m.startedAt)}` : 'لم يبدأ'}
                    {m.finishedAt ? ` · انتهى ${formatDate(m.finishedAt)}` : ''}
                  </div>
                </div>
              </div>
              <div className="row" style={{ gap: 10 }}>
                {m.findingsCount > 0 && <span className="badge badge-risk-medium" style={{ textTransform: 'none' }}>{m.findingsCount} مؤشر</span>}
                <span style={{ fontSize: 11, fontWeight: 700, color: statusColor }}>{statusLabel[m.status] || m.status}</span>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function FindingsTab({ scan }: { scan: Scan }) {
  const findings = scan.findings || [];
  if (findings.length === 0) return <EmptyState title="لا توجد مؤشرات" text="لم يتم تسجيل مؤشرات لهذا الفحص." />;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {findings.map((f) => (
        <div key={f.id} style={{ padding: 14, background: '#11161b', border: '1px solid #243140', borderRadius: 8, borderLeft: `3px solid ${sevColor(f.severity)}` }}>
          <div className="row-between" style={{ gap: 10, marginBottom: 6, alignItems: 'flex-start' }}>
            <div>
              <div style={{ fontSize: 14, fontWeight: 700, color: '#eef5f4' }}>{f.title}</div>
              <div style={{ fontSize: 11, color: '#6f8293', marginTop: 4 }}>
                {moduleLabel(f.moduleKey)} · <span className="mono">{f.code}</span> · {formatDate(f.createdAt)}
              </div>
            </div>
            <RiskBadge level={f.severity} />
          </div>
          <p style={{ margin: '8px 0 0', fontSize: 13, color: '#dbe6ee', lineHeight: 1.7 }}>{f.description}</p>
          {f.evidence && Object.keys(f.evidence).length > 0 && (
            <details style={{ marginTop: 10 }}>
              <summary style={{ cursor: 'pointer', fontSize: 12, color: '#95a7b5', userSelect: 'none' }}>تفاصيل الدليل</summary>
              <pre style={{ margin: '8px 0 0', padding: 12, background: '#0a0d10', border: '1px solid #222228', borderRadius: 6, overflow: 'auto', fontSize: 11, color: '#b8b8c0', lineHeight: 1.6 }}>
                {JSON.stringify(f.evidence, null, 2)}
              </pre>
            </details>
          )}
        </div>
      ))}
    </div>
  );
}

function sevColor(sev: string): string {
  return ({ informational: '#607d8b', low: '#3dd68c', medium: '#f5c451', high: '#f5b84b', critical: '#ff4d5e' } as Record<string, string>)[sev] || '#666';
}

function EventsTab({ scan }: { scan: Scan }) {
  const events = [...(scan.events || [])].reverse();
  if (events.length === 0) return <EmptyState title="لا توجد أحداث" text="ستظهر الأحداث هنا أثناء الفحص." />;
  return (
    <div style={{ maxHeight: 620, overflow: 'auto', paddingLeft: 4 }}>
      {events.map((e, i) => (
        <div key={e.id ?? i} style={{ display: 'flex', gap: 12, padding: '10px 0', borderBottom: '1px solid #243140' }}>
          <div style={{ width: 8, paddingTop: 6, flexShrink: 0 }}>
            <span style={{ display: 'block', width: 8, height: 8, borderRadius: '50%', background: e.level === 'alert' ? '#ff4d5e' : e.level === 'warn' ? '#f5c451' : '#4f8fe6' }} />
          </div>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={{ fontSize: 13, color: '#eef5f4', lineHeight: 1.6 }}>{e.message}</div>
            <div style={{ fontSize: 11, color: '#72727c', marginTop: 4 }}>
              {formatDate(e.ts)} · <span className="mono">{e.category}</span> · {e.level}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

function DeviceTab({ scan }: { scan: Scan }) {
  const d = scan.deviceInfo;
  if (!d) return <EmptyState title="لا توجد معلومات جهاز" text="ستظهر معلومات الجهاز بعد موافقة المستخدم وبدء الفحص." />;
  const rows: [string, string | number | undefined][] = [
    ['اسم الجهاز', d.hostname],
    ['المستخدم', d.username],
    ['نظام التشغيل', d.osVersion],
    ['البناء', d.osBuild],
    ['المعمارية', d.architecture],
    ['المعالج', d.cpu],
    ['الرام (GB)', d.ramGb],
    ['كرت الشاشة', d.gpu],
    ['IP محلي', d.ipLocal],
    ['إصدار البرنامج', d.agentVersion],
  ];
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 12 }}>
      {rows.map(([label, value]) => (
        <div key={label} style={{ padding: '12px 14px', background: '#11161b', border: '1px solid #243140', borderRadius: 8 }}>
          <div style={{ fontSize: 11, color: '#95a7b5', marginBottom: 4, fontWeight: 700 }}>{label}</div>
          <div style={{ fontSize: 13, color: '#eef5f4', wordBreak: 'break-word' }}>{value ?? '—'}</div>
        </div>
      ))}
    </div>
  );
}


