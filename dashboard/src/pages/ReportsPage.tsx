import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { FileText, Download, FileJson, RefreshCw, Search, ExternalLink } from 'lucide-react';
import { api, downloadWithAuth } from '../api/client';
import type { Scan } from '../types';
import { RiskBadge, formatDate, formatDuration, EmptyState } from '../components/ui';
import { useToast } from '../components/Toast';

export function ReportsPage() {
  const toast = useToast();
  const [items, setItems] = useState<Scan[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');

  async function load() {
    setLoading(true);
    try {
      const res = await api.listScans({ status: 'completed', q: q || undefined, limit: 200 });
      setItems(res.items);
    } catch (e: any) {
      toast.push('error', e.message || 'فشل تحميل التقارير');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, []); // eslint-disable-line

  async function downloadPdf(id: string) {
    try { await downloadWithAuth(api.getReportPdfUrl(id), `hack-hunter-${id}.pdf`); }
    catch (e: any) { toast.push('error', e.message || 'فشل تحميل PDF'); }
  }
  async function downloadJson(id: string) {
    try { await downloadWithAuth(api.getReportJsonUrl(id), `hack-hunter-${id}.json`); }
    catch (e: any) { toast.push('error', e.message || 'فشل تحميل JSON'); }
  }

  const filtered = items.filter((s) => {
    if (!q.trim()) return true;
    const hay = `${s.id} ${s.discordUsername} ${s.discordUserId}`.toLowerCase();
    return hay.includes(q.toLowerCase());
  });

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">التقارير</h1>
          <p className="page-subtitle">تقارير الفحوصات المكتملة جاهزة للتحميل.</p>
        </div>
        <button className="btn btn-secondary" onClick={load}><RefreshCw size={15} /> تحديث</button>
      </div>

      <div className="card" style={{ marginBottom: 16 }}>
        <div className="row" style={{ gap: 12, alignItems: 'flex-end', flexWrap: 'wrap' }}>
          <div style={{ flex: '1 1 260px' }}>
            <label>بحث في التقارير</label>
            <div style={{ position: 'relative' }}>
              <Search size={15} style={{ position: 'absolute', right: 12, top: 12, color: '#6f8293' }} />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="رقم الفحص أو اسم ديسكورد..." style={{ paddingRight: 36 }} />
            </div>
          </div>
          <div style={{ color: 'var(--text-muted)', fontSize: 13, paddingBottom: 10 }}>
            {filtered.length} تقرير
          </div>
        </div>
      </div>

      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <div className="table-wrap" style={{ border: 'none', borderRadius: 0 }}>
          <table>
            <thead>
              <tr>
                <th>رقم الفحص</th>
                <th>مستخدم ديسكورد</th>
                <th>الخطورة</th>
                <th>تاريخ الاكتمال</th>
                <th>المدة</th>
                <th style={{ textAlign: 'right' }}>تصدير</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={6} className="table-empty">جاري التحميل...</td></tr>
              ) : filtered.length === 0 ? (
                <tr><td colSpan={6}>
                  <EmptyState icon={<FileText size={40} />} title="لا توجد تقارير بعد" text="عند اكتمال أي فحص سيظهر التقرير هنا." />
                </td></tr>
              ) : filtered.map((s) => {
                const duration = s.activatedAt && s.completedAt
                  ? Math.round((new Date(s.completedAt).getTime() - new Date(s.activatedAt).getTime()) / 1000)
                  : null;
                return (
                  <tr key={s.id}>
                    <td>
                      <Link to={`/scans/${encodeURIComponent(s.id)}`} className="mono" style={{ color: '#eef5f4', fontWeight: 600, fontSize: 12 }}>{s.id}</Link>
                    </td>
                    <td>
                      <div style={{ color: '#eef5f4', fontSize: 13 }}>{s.discordUsername}</div>
                      <div className="mono" style={{ color: '#6f8293', fontSize: 11, marginTop: 2 }}>{s.discordUserId}</div>
                    </td>
                    <td><RiskBadge level={s.riskLevel} /></td>
                    <td style={{ fontSize: 12, color: '#dbe6ee' }}>{formatDate(s.completedAt)}</td>
                    <td style={{ fontSize: 12, color: '#dbe6ee' }}>{formatDuration(duration)}</td>
                    <td>
                      <div className="row" style={{ justifyContent: 'flex-end', gap: 6 }}>
                        <Link to={`/scans/${encodeURIComponent(s.id)}`} className="btn btn-ghost btn-sm" title="فتح"><ExternalLink size={13} /></Link>
                        <button className="btn btn-secondary btn-sm" onClick={() => downloadJson(s.id)}><FileJson size={13} /> JSON</button>
                        <button className="btn btn-primary btn-sm" onClick={() => downloadPdf(s.id)}><Download size={13} /> PDF</button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <div style={{ marginTop: 16, padding: 16, background: '#11161b', border: '1px solid var(--border)', borderRadius: 10, fontSize: 12, color: '#95a7b5', lineHeight: 1.7 }}>
        <strong style={{ color: '#dbe6ee' }}>ملاحظة:</strong> التقرير يعرض مؤشرات ومعلومات تم جمعها بموافقة المستخدم. مؤشر واحد لا يكفي للحكم، ويتم احتساب مستوى الخطورة بشكل محافظ.
      </div>
    </div>
  );
}
