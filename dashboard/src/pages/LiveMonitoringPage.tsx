import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Activity, RefreshCw, Radio, Clock } from 'lucide-react';
import { api } from '../api/client';
import type { Scan } from '../types';
import { StatusBadge, RiskBadge, formatDate, formatRelative, moduleLabel, EmptyState } from '../components/ui';
import { useLive } from '../hooks/useLive';

export function LiveMonitoringPage() {
  const [active, setActive] = useState<Scan[]>([]);
  const [recentEvents, setRecentEvents] = useState<Array<{ scanId: string; ts: string; level: string; category: string; message: string }>>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const stats = await api.stats();
      setActive(stats.active || []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  useLive((msg) => {
    if (msg.type === 'scan.event') {
      const p = msg.payload;
      setRecentEvents((prev) => [{ scanId: p.scanId, ...p.event }, ...prev].slice(0, 50));
    }
    if (msg.type?.startsWith('scan.')) {
      api.stats().then((s) => setActive(s.active || [])).catch(() => {});
    }
  });

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">المراقبة المباشرة</h1>
          <p className="page-subtitle">متابعة الفحوصات الجارية والأحداث بشكل مباشر.</p>
        </div>
        <button className="btn btn-secondary" onClick={load}><RefreshCw size={15} /> تحديث</button>
      </div>

      <div className="grid-3" style={{ marginBottom: 20 }}>
        <div className="card stat-card">
          <div className="stat-label"><span className="live-dot" style={{ marginLeft: 6 }} /> الجلسات النشطة</div>
          <div className="stat-value">{active.length}</div>
          <div className="stat-meta">فحوصات تعمل حالياً</div>
        </div>
        <div className="card stat-card">
          <div className="stat-label">متوسط التقدم</div>
          <div className="stat-value">
            {active.length === 0 ? '—' : `${Math.round(active.reduce((a, s) => a + (s.progress?.percent || 0), 0) / active.length)}%`}
          </div>
          <div className="stat-meta">للفحوصات النشطة</div>
        </div>
        <div className="card stat-card">
          <div className="stat-label">الأحداث المباشرة</div>
          <div className="stat-value">{recentEvents.length}</div>
          <div className="stat-meta">آخر الأحداث المستلمة</div>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 20 }}>
        <div className="card">
          <div className="card-header">
            <div>
              <div className="card-title">الفحوصات النشطة</div>
              <div className="card-subtitle">حالة التقدم لكل فحص يعمل الآن</div>
            </div>
          </div>

          {loading ? (
            <div className="muted">جاري التحميل...</div>
          ) : active.length === 0 ? (
            <EmptyState icon={<Activity size={40} />} title="لا توجد فحوصات نشطة" text="عندما يبدأ برنامج الفحص على جهاز المستخدم سيظهر هنا مباشرة." />
          ) : (
            <div className="stack" style={{ gap: 14 }}>
              {active.map((s) => {
                const p = s.progress;
                const percent = p?.percent ?? 0;
                return (
                  <div key={s.id} style={{ padding: 18, background: '#11161b', border: '1px solid #243140', borderRadius: 10 }}>
                    <div className="row-between" style={{ marginBottom: 10, alignItems: 'flex-start' }}>
                      <div style={{ minWidth: 0 }}>
                        <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
                          <Link to={`/scans/${encodeURIComponent(s.id)}`} style={{ color: '#fff', fontWeight: 700, fontSize: 15, textDecoration: 'none' }}>{s.discordUsername}</Link>
                          <span className="mono" style={{ color: '#6f8293', fontSize: 11 }}>{s.id}</span>
                          <StatusBadge status={s.status} />
                          <RiskBadge level={s.riskLevel} />
                        </div>
                        <div style={{ marginTop: 8, display: 'flex', gap: 16, flexWrap: 'wrap', fontSize: 12, color: '#95a7b5' }}>
                          <span className="row" style={{ gap: 6 }}><Radio size={13} color="#38bdf8" /> الوحدة الحالية: <span style={{ color: '#e2e8f0' }}>{p?.currentModule ? moduleLabel(p.currentModule) : 'انتظار...'}</span></span>
                          <span className="row" style={{ gap: 6 }}><Clock size={13} /> بدأ: {formatRelative(s.activatedAt)} ({formatDate(s.activatedAt)})</span>
                        </div>
                      </div>
                      <div style={{ textAlign: 'right', flexShrink: 0 }}>
                        <div style={{ fontSize: 22, fontWeight: 800, color: '#38bdf8' }}>{percent}%</div>
                        <div style={{ fontSize: 11, color: '#6f8293' }}>{p?.done ?? 0} / {p?.total ?? 9} وحدات</div>
                      </div>
                    </div>
                    <div className="progress-track" style={{ height: 10 }}>
                      <div className="progress-fill blue" style={{ width: `${percent}%` }} />
                    </div>
                    <div style={{ marginTop: 10, display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: 11, color: '#6f8293' }}>
                      <span>الجهاز: {s.deviceInfo?.hostname || '—'} {s.deviceInfo?.osVersion ? `· ${s.deviceInfo.osVersion}` : ''}</span>
                      <Link to={`/scans/${encodeURIComponent(s.id)}`} style={{ color: '#fb7185' }}>فتح التفاصيل ←</Link>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="card">
          <div className="card-header">
            <div>
              <div className="card-title">سجل الأحداث المباشر</div>
              <div className="card-subtitle">آخر الأحداث من جميع الفحوصات</div>
            </div>
          </div>
          {recentEvents.length === 0 ? (
            <div className="empty-state" style={{ padding: '30px 10px' }}>
              <div className="empty-title">بانتظار الأحداث</div>
              <div className="empty-text">ستظهر الأحداث هنا عند بدء الفحص.</div>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', maxHeight: 560, overflow: 'auto' }}>
              {recentEvents.map((e, i) => (
                <div key={i} style={{ padding: '10px 0', borderBottom: '1px solid #243140' }}>
                  <div className="row-between" style={{ gap: 8, marginBottom: 4 }}>
                    <div className="row" style={{ gap: 8 }}>
                      <span style={{ width: 7, height: 7, borderRadius: '50%', background: e.level === 'alert' ? '#f43f5e' : e.level === 'warn' ? '#fbbf24' : '#38bdf8', flexShrink: 0 }} />
                      <span style={{ fontSize: 12, color: '#dbe6ee' }}>{e.message}</span>
                    </div>
                    <span style={{ fontSize: 10, color: '#6f8293', whiteSpace: 'nowrap' }}>{new Date(e.ts).toLocaleTimeString('ar-SA')}</span>
                  </div>
                  <div style={{ fontSize: 10, color: '#6f8293', paddingRight: 15 }}>
                    <span className="mono">{e.scanId}</span> · {e.category}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

