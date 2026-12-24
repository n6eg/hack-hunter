import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Search, RefreshCw, Eye, Ban, Link2, KeyRound } from 'lucide-react';
import { api } from '../api/client';
import type { Scan } from '../types';
import { StatusBadge, RiskBadge, EmptyState, formatDate, formatRelative } from '../components/ui';
import { useToast } from '../components/Toast';
import { useLive } from '../hooks/useLive';

export function ScansPage() {
  const toast = useToast();
  const [items, setItems] = useState<Scan[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.listScans({ q: q || undefined, status: status || undefined, limit: 100 });
      setItems(res.items);
      setTotal(res.total);
    } catch (e: any) {
      toast.push('error', e.message || 'تعذر تحميل الفحوصات');
    } finally {
      setLoading(false);
    }
  }, [q, status]); // eslint-disable-line

  useEffect(() => { load(); }, [status]); // eslint-disable-line

  useLive((msg) => {
    if (['scan.created', 'scan.updated', 'scan.module', 'scan.completed'].includes(msg.type)) {
      api.listScans({ q: q || undefined, status: status || undefined, limit: 100 }).then((res) => { setItems(res.items); setTotal(res.total); }).catch(() => {});
    }
  });

  async function onRevoke(id: string) {
    if (!confirm(`إلغاء الجلسة ${id}؟ لن يمكن استخدامها بعد ذلك.`)) return;
    try { await api.revokeScan(id); toast.push('success', 'تم إلغاء الجلسة'); load(); } catch (e: any) { toast.push('error', e.message || 'فشل الإلغاء'); }
  }

  function copy(text: string, label: string) {
    navigator.clipboard.writeText(text).then(() => toast.push('success', `تم نسخ ${label}`)).catch(() => toast.push('error', 'تعذر النسخ'));
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">إدارة الفحوصات</h1>
          <p className="page-subtitle">أنشئ جلسة لكل شخص، ثم أرسل رابط الصفحة الخاصة ومفتاح الترخيص.</p>
        </div>
        <div className="row" style={{ flexWrap: 'wrap' }}>
          <button className="btn btn-secondary" onClick={load}><RefreshCw size={15} /> تحديث</button>
          <Link className="btn btn-primary" to="/scans/new"><Plus size={16} /> إنشاء فحص جديد</Link>
        </div>
      </div>

      <div className="card" style={{ marginBottom: 16, padding: 16 }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
          <div style={{ padding: 14, background: 'var(--bg-elev)', border: '1px solid var(--border)', borderRadius: 'var(--radius-sm)' }}>
            <div style={{ fontSize: 12, color: 'var(--red-strong)', fontWeight: 700, marginBottom: 6 }}>1. أنشئ الجلسة</div>
            <div style={{ fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.7 }}>أدخل اسم/ID ديسكورد وحدد مدة الصلاحية.</div>
          </div>
          <div style={{ padding: 14, background: 'var(--bg-elev)', border: '1px solid var(--border)', borderRadius: 'var(--radius-sm)' }}>
            <div style={{ fontSize: 12, color: 'var(--red-strong)', fontWeight: 700, marginBottom: 6 }}>2. أرسل الرابط والمفتاح</div>
            <div style={{ fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.7 }}>المستخدم يفتح صفحة التحميل ويدخل المفتاح للتحقق.</div>
          </div>
          <div style={{ padding: 14, background: 'var(--bg-elev)', border: '1px solid var(--border)', borderRadius: 'var(--radius-sm)' }}>
            <div style={{ fontSize: 12, color: 'var(--red-strong)', fontWeight: 700, marginBottom: 6 }}>3. تابع النتائج هنا</div>
            <div style={{ fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.7 }}>المراقبة المباشرة والتقرير النهائي يظهران داخل الموقع.</div>
          </div>
        </div>
      </div>

      <div className="card" style={{ marginBottom: 16 }}>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <div style={{ flex: '1 1 260px' }}>
            <label>بحث</label>
            <div style={{ position: 'relative' }}>
              <Search size={15} style={{ position: 'absolute', right: 12, top: 12, color: '#6f8293' }} />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="رقم الجلسة، اسم ديسكورد..." style={{ paddingRight: 36 }} onKeyDown={(e) => { if (e.key === 'Enter') load(); }} />
            </div>
          </div>
          <div style={{ width: 220 }}>
            <label>الحالة</label>
            <select value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">كل الحالات</option>
              <option value="pending">قيد الانتظار</option>
              <option value="in_progress">قيد الفحص</option>
              <option value="completed">مكتمل</option>
              <option value="failed">فشل</option>
              <option value="expired">منتهي</option>
              <option value="revoked">ملغي</option>
            </select>
          </div>
          <button className="btn btn-secondary" onClick={load}>تطبيق</button>
        </div>
      </div>

      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <div className="table-wrap">
          <table style={{ minWidth: 980 }}>
            <thead>
              <tr>
                <th>رقم الجلسة</th>
                <th>مستخدم Discord</th>
                <th>الحالة</th>
                <th>الخطورة</th>
                <th>الإنشاء</th>
                <th>الانتهاء</th>
                <th>إجراءات</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={7} style={{ padding: 30, textAlign: 'center', color: 'var(--text-muted)' }}>جارٍ التحميل...</td></tr>
              ) : items.length === 0 ? (
                <tr><td colSpan={7}><EmptyState title="لا توجد جلسات" text="أنشئ جلسة فحص جديدة للبدء." /></td></tr>
              ) : items.map((s) => (
                <tr key={s.id}>
                  <td><span className="mono" style={{ fontSize: 12 }}>{s.id}</span></td>
                  <td>
                    <div style={{ fontWeight: 600, color: 'var(--text)' }}>{s.discordUsername}</div>
                    <div className="muted" style={{ fontSize: 11 }}><span className="mono">{s.discordUserId}</span></div>
                  </td>
                  <td><StatusBadge status={s.status} /></td>
                  <td><RiskBadge level={s.riskLevel} /></td>
                  <td><div style={{ fontSize: 12 }}>{formatDate(s.createdAt)}</div><div className="muted" style={{ fontSize: 11 }}>{formatRelative(s.createdAt)}</div></td>
                  <td><div style={{ fontSize: 12 }}>{formatDate(s.expiresAt)}</div></td>
                  <td>
                    <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                      <Link className="btn btn-ghost btn-sm" to={`/scans/${s.id}`} title="عرض"><Eye size={14} /> عرض</Link>
                      <button className="btn btn-ghost btn-sm" onClick={() => copy(api.getLandingUrl(s), 'رابط الصفحة')} title="نسخ رابط التحميل"><Link2 size={14} /></button>
                      <button className="btn btn-ghost btn-sm" onClick={() => copy(s.licenseKey, 'المفتاح')} title="نسخ المفتاح"><KeyRound size={14} /></button>
                      {s.status !== 'completed' && s.status !== 'revoked' && (
                        <button className="btn btn-ghost btn-sm danger" onClick={() => onRevoke(s.id)} title="إلغاء"><Ban size={14} /></button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div style={{ padding: '12px 16px', borderTop: '1px solid var(--border)', color: 'var(--text-muted)', fontSize: 12 }}>
          الإجمالي: {total}
        </div>
      </div>
    </div>
  );
}
