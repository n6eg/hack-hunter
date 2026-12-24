import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Copy, ArrowRight, ShieldCheck, Link2, KeyRound, Clock } from 'lucide-react';
import { api } from '../api/client';
import type { Scan } from '../types';
import { useToast } from '../components/Toast';
import { formatDate } from '../components/ui';

export function CreateScanPage() {
  const toast = useToast();
  const [discordUsername, setDiscordUsername] = useState('');
  const [discordUserId, setDiscordUserId] = useState('');
  const [ttlMinutes, setTtlMinutes] = useState(120);
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState<Scan | null>(null);
  const [landingUrl, setLandingUrl] = useState('');

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await api.createScan({ discordUsername: discordUsername.trim(), discordUserId: discordUserId.trim(), ttlMinutes, notes: notes.trim() || undefined });
      setCreated(res.scan);
      const url = api.getLandingUrl(res.scan) || (res as any).download?.landingUrl || '';
      setLandingUrl(url);
      toast.push('success', 'تم إنشاء جلسة الفحص والرابط الخاص.');
    } catch (err: any) {
      toast.push('error', err.message || 'فشل إنشاء الجلسة');
    } finally {
      setBusy(false);
    }
  }

  function copy(text: string, label: string) {
    navigator.clipboard.writeText(text).then(() => toast.push('success', `تم نسخ ${label}`)).catch(() => toast.push('error', 'تعذر النسخ'));
  }

  return (
    <div>
      <div style={{ marginBottom: 16 }}>
        <Link to="/scans" className="btn btn-ghost btn-sm" style={{ paddingInlineStart: 0 }}><ArrowRight size={15} /> العودة لإدارة الفحوصات</Link>
      </div>
      <div className="page-header">
        <div>
          <h1 className="page-title">إنشاء جلسة فحص جديدة</h1>
          <p className="page-subtitle">أنشئ جلسة مستقلة لكل شخص: معرف جلسة، مفتاح ترخيص، ورابط تنزيل خاص.</p>
        </div>
      </div>

      <div className="grid-2" style={{ alignItems: 'start' }}>
        <div className="card">
          <div className="card-header"><div><div className="card-title">بيانات الجلسة</div><div className="card-subtitle">أدخل بيانات Discord وحدد مدة الصلاحية</div></div></div>
          <form onSubmit={onSubmit}>
            <div className="field">
              <label>اسم مستخدم Discord</label>
              <input value={discordUsername} onChange={(e) => setDiscordUsername(e.target.value)} placeholder="مثال: user_123" required />
            </div>
            <div className="field">
              <label>Discord User ID</label>
              <input value={discordUserId} onChange={(e) => setDiscordUserId(e.target.value)} placeholder="مثال: 123456789012345678" required />
              <div className="helper">المعرّف الرقمي لحساب Discord.</div>
            </div>
            <div className="field">
              <label>مدة الصلاحية (بالدقائق)</label>
              <input type="number" min={15} max={20160} value={ttlMinutes} onChange={(e) => setTtlMinutes(parseInt(e.target.value || '120', 10))} />
              <div className="helper">الافتراضي 120 دقيقة. الرابط والمفتاح ينتهيان تلقائياً.</div>
            </div>
            <div className="field">
              <label>ملاحظات داخلية (اختياري)</label>
              <textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="ملاحظة للإدارة فقط..." />
            </div>
            <button className="btn btn-primary" type="submit" disabled={busy} style={{ width: '100%', justifyContent: 'center' }}>
              {busy ? 'جارٍ الإنشاء...' : 'إنشاء الجلسة'}
            </button>
          </form>
        </div>

        <div className="card">
          <div className="card-header"><div><div className="card-title">مخرجات الجلسة</div><div className="card-subtitle">انسخ الرابط والمفتاح وأرسلهما للمستخدم</div></div></div>
          {!created ? (
            <div className="muted" style={{ padding: '20px 0' }}>بعد الإنشاء ستظهر هنا بيانات الجلسة والرابط الخاص.</div>
          ) : (
            <div className="stack" style={{ gap: 14 }}>
              <div className="notice info"><ShieldCheck size={16} style={{ flexShrink: 0, marginTop: 2 }} /><div>تم إنشاء جلسة مستقلة. يلزم إدخال مفتاح الترخيص في صفحة التحميل قبل تنزيل الملف.</div></div>
              <div>
                <div className="muted" style={{ fontSize: 11, marginBottom: 6 }}>معرّف الجلسة</div>
                <div className="row-between" style={{ gap: 8, padding: '10px 12px', background: 'var(--bg-elev-2)', border: '1px solid var(--border)', borderRadius: 10 }}>
                  <span className="mono" style={{ fontSize: 13 }}>{created.id}</span>
                  <button className="btn btn-ghost btn-sm" onClick={() => copy(created.id, 'معرّف الجلسة')}><Copy size={14} /></button>
                </div>
              </div>
              <div>
                <div className="muted" style={{ fontSize: 11, marginBottom: 6 }}><KeyRound size={12} style={{ verticalAlign: 'middle' }} /> مفتاح الترخيص (لمرة واحدة)</div>
                <div className="row-between" style={{ gap: 8, padding: '10px 12px', background: 'rgba(45,212,168,0.06)', border: '1px solid var(--red-border)', borderRadius: 10 }}>
                  <span className="mono" style={{ fontSize: 14, color: 'var(--red-strong)', fontWeight: 700 }}>{created.licenseKey}</span>
                  <button className="btn btn-ghost btn-sm" onClick={() => copy(created.licenseKey, 'مفتاح الترخيص')}><Copy size={14} /></button>
                </div>
              </div>
              <div>
                <div className="muted" style={{ fontSize: 11, marginBottom: 6 }}><Link2 size={12} style={{ verticalAlign: 'middle' }} /> رابط صفحة التحميل الخاصة</div>
                <div className="row-between" style={{ gap: 8, padding: '10px 12px', background: 'var(--bg-elev-2)', border: '1px solid var(--border)', borderRadius: 10 }}>
                  <a
                    href={landingUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="mono"
                    style={{ fontSize: 11.5, direction: 'ltr', color: '#38bdf8', textDecoration: 'underline', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1 }}
                    title="اضغط لفتح رابط التحميل"
                  >
                    {landingUrl}
                  </a>
                  <button className="btn btn-ghost btn-sm" onClick={() => copy(landingUrl, 'رابط التحميل')} title="نسخ الرابط"><Copy size={14} /></button>
                </div>
              </div>
              <div className="row" style={{ gap: 14, flexWrap: 'wrap', color: 'var(--text-muted)', fontSize: 12 }}>
                <span><Clock size={13} style={{ verticalAlign: 'middle' }} /> ينتهي: {formatDate(created.expiresAt)}</span>
              </div>
              <div className="notice warn" style={{ margin: 0 }}>
                أرسل الرابط والمفتاح للمستخدم. سيُطلب المفتاح في صفحة التحميل وأيضاً داخل برنامج الفحص قبل البدء.
              </div>
              <Link to={`/scans/${created.id}`} className="btn btn-secondary" style={{ justifyContent: 'center' }}>فتح صفحة الجلسة</Link>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
