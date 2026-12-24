import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ScanSearch, CheckCircle2, Clock, AlertTriangle, Activity, ArrowRight, RefreshCw } from 'lucide-react';
import { AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, PieChart, Pie, Cell } from 'recharts';
import { api } from '../api/client';
import type { Stats, Scan } from '../types';
import { StatusBadge, RiskBadge, formatRelative, moduleLabel } from '../components/ui';
import { useLive } from '../hooks/useLive';

const RISK_COLORS: Record<string, string> = {
  informational: '#95a7b5',
  low: '#3dd68c',
  medium: '#f5c451',
  high: '#f5b84b',
  critical: '#ff4d5e',
};

export function OverviewPage() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setError(null);
      const data = await api.stats();
      setStats(data);
    } catch (e: any) {
      setError(e.message || 'فشل تحميل الإحصائيات');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  useLive((msg) => {
    if (msg.type?.startsWith('scan.')) {
      load();
    }
  });

  const totals = stats?.totals;
  const cards = [
    { label: 'إجمالي الفحوصات', value: totals?.total ?? 0, icon: <ScanSearch size={18} />, tone: 'red', meta: 'كل الوقت' },
    { label: 'مكتملة', value: totals?.completed ?? 0, icon: <CheckCircle2 size={18} />, tone: 'green', meta: 'تقارير جاهزة' },
    { label: 'قيد الانتظار', value: (totals?.pending ?? 0) + (totals?.in_progress ?? 0), icon: <Clock size={18} />, tone: 'blue', meta: `${totals?.in_progress ?? 0} جاري الآن` },
    { label: 'مشبوهة', value: totals?.flagged ?? 0, icon: <AlertTriangle size={18} />, tone: 'yellow', meta: 'خطورة عالية / حرجة' },
  ];

  const daily = (stats?.daily || []).map((d) => ({
    day: d.day.slice(5),
    scans: d.count,
  }));

  const riskData = (stats?.riskBreakdown || [])
    .filter((r) => r.level)
    .map((r) => ({ name: r.level, value: r.count, color: RISK_COLORS[r.level] || '#888' }));

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">نظرة عامة</h1>
          <p className="page-subtitle">ملخص سريع لحالة الفحوصات والنشاط في المنصة.</p>
        </div>
        <button className="btn btn-secondary" onClick={load} disabled={loading}>
          <RefreshCw size={15} /> تحديث
        </button>
      </div>

      {error && <div className="card" style={{ marginBottom: 16, borderColor: 'rgba(229,57,53,0.35)', color: '#ff8b8b' }}>{error}</div>}

      <div className="grid-4" style={{ marginBottom: 20 }}>
        {cards.map((c) => (
          <div className="card stat-card" key={c.label}>
            <div className="row-between">
              <div className="stat-label">{c.label}</div>
              <div className={`stat-icon ${c.tone === 'red' ? '' : c.tone}`}>{c.icon}</div>
            </div>
            <div className="stat-value">{loading ? '—' : c.value}</div>
            <div className="stat-meta">{c.meta}</div>
          </div>
        ))}
      </div>

      <div className="grid-2" style={{ marginBottom: 20 }}>
        <div className="card" style={{ minHeight: 340 }}>
          <div className="card-header">
            <div>
              <div className="card-title">نشاط الفحوصات</div>
              <div className="card-subtitle">عدد الفحوصات خلال آخر 14 يوم</div>
            </div>
          </div>
          <div style={{ width: '100%', height: 260 }}>
            {daily.length === 0 ? (
              <div className="empty-state" style={{ paddingTop: 60 }}>
                <div className="empty-text">لا يوجد نشاط بعد. أنشئ فحصاً لعرض الإحصائيات هنا.</div>
              </div>
            ) : (
              <ResponsiveContainer>
                <AreaChart data={daily} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                  <defs>
                    <linearGradient id="redFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#e53935" stopOpacity={0.35} />
                      <stop offset="100%" stopColor="#e53935" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke="#243140" strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="day" tick={{ fill: '#6f8293', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fill: '#6f8293', fontSize: 11 }} axisLine={false} tickLine={false} allowDecimals={false} />
                  <Tooltip contentStyle={{ background: '#11161b', border: '1px solid #333', borderRadius: 8, color: '#eef5f4' }} />
                  <Area type="monotone" dataKey="scans" stroke="#e53935" strokeWidth={2} fill="url(#redFill)" />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="card" style={{ minHeight: 340 }}>
          <div className="card-header">
            <div>
              <div className="card-title">توزيع الخطورة</div>
              <div className="card-subtitle">نتائج الفحوصات المكتملة حسب مستوى الخطورة</div>
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 260 }}>
            <div style={{ width: '55%', height: 260 }}>
              {riskData.length === 0 ? (
                <div className="empty-state" style={{ paddingTop: 60 }}>
                  <div className="empty-text">لا توجد فحوصات مكتملة بعد.</div>
                </div>
              ) : (
                <ResponsiveContainer>
                  <PieChart>
                    <Pie data={riskData} dataKey="value" nameKey="name" innerRadius={65} outerRadius={95} paddingAngle={3} stroke="none">
                      {riskData.map((entry) => <Cell key={entry.name} fill={entry.color} />)}
                    </Pie>
                    <Tooltip contentStyle={{ background: '#11161b', border: '1px solid #333', borderRadius: 8, color: '#eef5f4' }} />
                  </PieChart>
                </ResponsiveContainer>
              )}
            </div>
            <div style={{ flex: 1 }}>
              {['critical', 'high', 'medium', 'low', 'informational'].map((level) => {
                const item = riskData.find((r) => r.name === level);
                const label = ({ critical: 'حرج', high: 'مرتفع', medium: 'متوسط', low: 'منخفض', informational: 'معلومات' } as Record<string,string>)[level] || level;
                return (
                  <div key={level} className="row-between" style={{ padding: '8px 0', borderBottom: '1px solid #243140' }}>
                    <div className="row" style={{ gap: 10 }}>
                      <span style={{ width: 10, height: 10, borderRadius: 3, background: RISK_COLORS[level], display: 'inline-block' }} />
                      <span style={{ fontSize: 13, color: '#dbe6ee' }}>{label}</span>
                    </div>
                    <span style={{ fontSize: 13, fontWeight: 700, color: '#fff' }}>{item?.value ?? 0}</span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      <div className="grid-2">
        <div className="card">
          <div className="card-header">
            <div>
              <div className="card-title">جلسات الفحص المباشرة</div>
              <div className="card-subtitle">الفحوصات التي تعمل حالياً</div>
            </div>
            <span className="badge badge-in_progress"><span className="badge-dot" />{stats?.active?.length || 0} نشط</span>
          </div>
          {(!stats?.active || stats.active.length === 0) ? (
            <div className="empty-state" style={{ padding: '28px 10px' }}>
              <Activity size={28} style={{ color: '#35506a', marginBottom: 8 }} />
              <div className="empty-title">لا توجد فحوصات نشطة</div>
              <div className="empty-text">عند بدء الفحص من برنامج سطح المكتب سيظهر هنا مباشرة.</div>
            </div>
          ) : (
            <div className="stack" style={{ gap: 12 }}>
              {stats.active.map((s) => (
                <ActiveScanRow key={s.id} scan={s} />
              ))}
            </div>
          )}
        </div>

        <div className="card">
          <div className="card-header">
            <div>
              <div className="card-title">آخر الفحوصات</div>
              <div className="card-subtitle">آخر النشاطات على المنصة</div>
            </div>
            <Link to="/scans" className="btn btn-ghost btn-sm">عرض الكل <ArrowRight size={14} /></Link>
          </div>
          {(!stats?.recent || stats.recent.length === 0) ? (
            <div className="empty-state" style={{ padding: '28px 10px' }}>
              <div className="empty-title">لا توجد فحوصات بعد</div>
              <div className="empty-text">أنشئ أول فحص من صفحة إدارة الفحوصات.</div>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column' }}>
              {stats.recent.map((s) => (
                <Link key={s.id} to={`/scans/${encodeURIComponent(s.id)}`} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '12px 0', borderBottom: '1px solid #243140', textDecoration: 'none' }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <span style={{ color: '#eef5f4', fontSize: 13, fontWeight: 600 }}>{s.discordUsername}</span>
                      <span className="mono" style={{ color: '#6f8293', fontSize: 11 }}>{s.id}</span>
                    </div>
                    <div style={{ color: '#6f8293', fontSize: 12, marginTop: 3 }}>{formatRelative(s.createdAt)}</div>
                  </div>
                  <div className="row" style={{ gap: 8, flexShrink: 0 }}>
                    <RiskBadge level={s.riskLevel} />
                    <StatusBadge status={s.status} />
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function ActiveScanRow({ scan }: { scan: Scan }) {
  const p = scan.progress;
  const percent = p?.percent ?? 0;
  return (
    <Link to={`/scans/${encodeURIComponent(scan.id)}`} style={{ display: 'block', padding: 14, background: '#11161b', border: '1px solid #243140', borderRadius: 10, textDecoration: 'none' }}>
      <div className="row-between" style={{ marginBottom: 10 }}>
        <div>
          <div style={{ color: '#eef5f4', fontWeight: 600, fontSize: 14 }}>{scan.discordUsername} <span className="mono" style={{ color: '#6f8293', fontSize: 11, marginInlineStart: 8 }}>{scan.id}</span></div>
          <div style={{ color: '#95a7b5', fontSize: 12, marginTop: 4 }}>
            {p?.currentModule ? <>الفحص الحالي: <span style={{ color: '#dbe6ee' }}>{moduleLabel(p.currentModule)}</span></> : 'جاري البدء...'}
          </div>
        </div>
        <div style={{ textAlign: 'right' }}>
          <div style={{ color: '#38bdf8', fontWeight: 700, fontSize: 14 }}>{percent}%</div>
          <div style={{ color: '#6f8293', fontSize: 11 }}>{p?.done ?? 0}/{p?.total ?? 9} وحدات</div>
        </div>
      </div>
      <div className="progress-track">
        <div className="progress-fill blue" style={{ width: `${percent}%` }} />
      </div>
    </Link>
  );
}

