import { useEffect, useState } from 'react';
import { Users, ScrollText, Settings, Plus, RefreshCw } from 'lucide-react';
import { api } from '../api/client';
import type { Admin, AuditEntry } from '../types';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/Toast';
import { formatDate, Modal, EmptyState } from '../components/ui';

type Tab = 'admins' | 'audit' | 'config';

export function AdminPage() {
  const [tab, setTab] = useState<Tab>('admins');
  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">الإدارة</h1>
          <p className="page-subtitle">إدارة حسابات المشرفين وسجل العمليات والإعدادات.</p>
        </div>
      </div>

      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <div style={{ display: 'flex', gap: 0, borderBottom: '1px solid var(--border)', padding: '0 16px', overflowX: 'auto' }}>
          <TabBtn active={tab === 'admins'} onClick={() => setTab('admins')} icon={<Users size={15} />} label="حسابات المشرفين" />
          <TabBtn active={tab === 'audit'} onClick={() => setTab('audit')} icon={<ScrollText size={15} />} label="سجل العمليات" />
          <TabBtn active={tab === 'config'} onClick={() => setTab('config')} icon={<Settings size={15} />} label="الإعدادات" />
        </div>
        <div style={{ padding: 20 }}>
          {tab === 'admins' && <AdminsTab />}
          {tab === 'audit' && <AuditTab />}
          {tab === 'config' && <ConfigTab />}
        </div>
      </div>
    </div>
  );
}

function TabBtn({ active, onClick, icon, label }: { active: boolean; onClick: () => void; icon: React.ReactNode; label: string }) {
  return (
    <button onClick={onClick} style={{ display: 'inline-flex', alignItems: 'center', gap: 8, padding: '14px 14px', fontSize: 13, fontWeight: 600, color: active ? '#fff' : '#95a7b5', borderBottom: `2px solid ${active ? '#e53935' : 'transparent'}`, marginBottom: -1, whiteSpace: 'nowrap' }}>
      {icon}{label}
    </button>
  );
}

function AdminsTab() {
  const { admin: me } = useAuth();
  const toast = useToast();
  const [admins, setAdmins] = useState<Admin[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);

  async function load() {
    setLoading(true);
    try {
      const res = await api.admins();
      setAdmins(res.admins);
    } catch (e: any) {
      toast.push('error', e.message || 'حدث خطأ');
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => { load(); }, []); // eslint-disable-line

  async function toggleActive(a: Admin) {
    try {
      await api.updateAdmin(a.id, { active: !a.active });
      toast.push('success', !a.active ? 'تم تفعيل الحساب' : 'تم تعطيل الحساب');
      load();
    } catch (e: any) { toast.push('error', e.message || 'حدث خطأ'); }
  }

  const canManage = me?.role === 'owner';

  return (
    <div>
      <div className="row-between" style={{ marginBottom: 16 }}>
        <div>
          <div className="card-title">حسابات المشرفين</div>
          <div className="card-subtitle">التحكم بمن يمكنه الدخول إلى لوحة التحكم.</div>
        </div>
        <div className="row">
          <button className="btn btn-secondary btn-sm" onClick={load}><RefreshCw size={14} /> تحديث</button>
          {canManage && <button className="btn btn-primary btn-sm" onClick={() => setShowCreate(true)}><Plus size={14} /> إضافة مشرف</button>}
        </div>
      </div>

      {!canManage && (
        <div style={{ marginBottom: 14, padding: '10px 12px', background: 'rgba(245,196,81,0.08)', border: '1px solid rgba(245,196,81,0.2)', borderRadius: 8, fontSize: 12, color: '#f5c451' }}>
          فقط حساب <strong>المالك</strong> يمكنه إضافة أو تعديل المشرفين.
        </div>
      )}

      <div className="table-wrap">
        <table style={{ minWidth: 800 }}>
          <thead>
            <tr>
              <th>الاسم</th>
              <th>البريد</th>
              <th>الدور</th>
              <th>الحالة</th>
              <th>تاريخ الإنشاء</th>
              <th>آخر دخول</th>
              {canManage && <th style={{ textAlign: 'right' }}>إجراءات</th>}
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={canManage ? 7 : 6} className="table-empty">جاري التحميل...</td></tr>
            ) : admins.map((a) => (
              <tr key={a.id}>
                <td>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <div className="avatar" style={{ width: 28, height: 28, fontSize: 10 }}>{(a.name || a.email).slice(0, 2).toUpperCase()}</div>
                    <div>
                      <div style={{ color: '#eef5f4', fontWeight: 600, fontSize: 13 }}>{a.name}</div>
                      {a.id === me?.id && <div style={{ fontSize: 10, color: '#fb7185' }}>أنت</div>}
                    </div>
                  </div>
                </td>
                <td className="mono" style={{ fontSize: 12 }}>{a.email}</td>
                <td><RoleBadge role={a.role} /></td>
                <td>
                  <span className={`badge ${a.active ? 'badge-completed' : 'badge-failed'}`}>
                    <span className="badge-dot" />{a.active ? 'مفعل' : 'معطل'}
                  </span>
                </td>
                <td style={{ fontSize: 12, color: '#dbe6ee' }}>{formatDate(a.created_at)}</td>
                <td style={{ fontSize: 12, color: '#dbe6ee' }}>{formatDate(a.last_login_at)}</td>
                {canManage && (
                  <td style={{ textAlign: 'right' }}>
                    {a.id !== me?.id && (
                      <button className="btn btn-secondary btn-sm" onClick={() => toggleActive(a)}>{a.active ? 'تعطيل' : 'تفعيل'}</button>
                    )}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {showCreate && <CreateAdminModal onClose={() => setShowCreate(false)} onCreated={() => { setShowCreate(false); load(); }} />}
    </div>
  );
}

function RoleBadge({ role }: { role: string }) {
  const tone: Record<string, string> = { owner: 'badge-risk-high', admin: 'badge-in_progress', analyst: 'badge-pending' };
  const label: Record<string, string> = { owner: 'مالك', admin: 'مشرف', analyst: 'محلل' };
  return <span className={`badge ${tone[role] || 'badge-pending'}`}><span className="badge-dot" />{label[role] || role}</span>;
}

function CreateAdminModal({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const toast = useToast();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState('analyst');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await api.createAdmin({ name: name.trim(), email: email.trim(), password, role });
      toast.push('success', 'تم إنشاء حساب المشرف');
      onCreated();
    } catch (e: any) {
      setError(e.message || 'فشل إنشاء الحساب');
    } finally { setBusy(false); }
  }

  return (
    <Modal title="إضافة مشرف" subtitle="إنشاء حساب جديد للوصول إلى اللوحة." onClose={onClose}
      footer={<>
        <button className="btn btn-secondary" onClick={onClose}>إلغاء</button>
        <button className="btn btn-primary" form="create-admin-form" type="submit" disabled={busy}>{busy ? 'جاري الإنشاء...' : 'إنشاء الحساب'}</button>
      </>}>
      <form id="create-admin-form" onSubmit={submit}>
        {error && <div style={{ marginBottom: 14, padding: '10px 12px', background: 'rgba(229,57,53,0.1)', border: '1px solid rgba(229,57,53,0.3)', borderRadius: 8, color: '#ff8b8b', fontSize: 13 }}>{error}</div>}
        <div className="field">
          <label>الاسم</label>
          <input value={name} onChange={(e) => setName(e.target.value)} required minLength={2} maxLength={80} placeholder="الاسم الكامل" />
        </div>
        <div className="field">
          <label>البريد الإلكتروني</label>
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required placeholder="admin@example.com" />
        </div>
        <div className="field">
          <label>كلمة المرور المؤقتة</label>
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8} placeholder="8 أحرف على الأقل" />
        </div>
        <div className="field" style={{ marginBottom: 0 }}>
          <label>الدور</label>
          <select value={role} onChange={(e) => setRole(e.target.value)}>
            <option value="analyst">محلل — عرض الفحوصات والتقارير</option>
            <option value="admin">مشرف — إدارة الفحوصات</option>
            <option value="owner">مالك — صلاحية كاملة</option>
          </select>
        </div>
      </form>
    </Modal>
  );
}

function AuditTab() {
  const toast = useToast();
  const [items, setItems] = useState<AuditEntry[]>([]);
  const [loading, setLoading] = useState(true);

  async function load() {
    setLoading(true);
    try {
      const res = await api.audit({ limit: 200 });
      setItems(res.items);
    } catch (e: any) { toast.push('error', e.message || 'حدث خطأ'); }
    finally { setLoading(false); }
  }
  useEffect(() => { load(); }, []); // eslint-disable-line

  return (
    <div>
      <div className="row-between" style={{ marginBottom: 16 }}>
        <div>
          <div className="card-title">سجل العمليات</div>
          <div className="card-subtitle">آخر الإجراءات المسجلة في المنصة.</div>
        </div>
        <button className="btn btn-secondary btn-sm" onClick={load}><RefreshCw size={14} /> تحديث</button>
      </div>
      <div className="table-wrap">
        <table style={{ minWidth: 900 }}>
          <thead>
            <tr>
              <th>الوقت</th>
              <th>المستخدم</th>
              <th>الإجراء</th>
              <th>الهدف</th>
              <th>عنوان IP</th>
              <th>تفاصيل</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={6} className="table-empty">جاري التحميل...</td></tr>
            ) : items.length === 0 ? (
              <tr><td colSpan={6}><EmptyState title="لا يوجد سجل بعد" text="ستظهر الإجراءات هنا عند استخدام النظام." /></td></tr>
            ) : items.map((a) => (
              <tr key={a.id}>
                <td style={{ fontSize: 12, color: '#dbe6ee', whiteSpace: 'nowrap' }}>{formatDate(a.ts)}</td>
                <td>
                  <div style={{ fontSize: 12, color: '#eef5f4' }}>{a.actor_name || a.actor_type}</div>
                  <div style={{ fontSize: 11, color: '#6f8293' }}>{a.actor_email || a.actor_type}</div>
                </td>
                <td><span className="mono" style={{ fontSize: 11, color: '#ff8b8b' }}>{a.action}</span></td>
                <td style={{ fontSize: 12, color: '#dbe6ee' }}>
                  {a.target_type ? <span className="mono">{a.target_type}:{String(a.target_id || '').slice(0, 24)}</span> : '—'}
                </td>
                <td className="mono" style={{ fontSize: 11, color: '#95a7b5' }}>{a.ip || '—'}</td>
                <td style={{ fontSize: 11, color: '#95a7b5', maxWidth: 280 }}>
                  <span style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {a.details ? JSON.stringify(a.details) : '—'}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function ConfigTab() {
  const toast = useToast();
  const [config, setConfig] = useState<Record<string, unknown> | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try { const res = await api.config(); setConfig(res.config); }
      catch (e: any) { toast.push('error', e.message || 'حدث خطأ'); }
      finally { setLoading(false); }
    })();
  }, []); // eslint-disable-line

  return (
    <div>
      <div style={{ marginBottom: 16 }}>
        <div className="card-title">الإعدادات / API</div>
        <div className="card-subtitle">معلومات الاتصال وخيارات المنصة.</div>
      </div>

      {loading ? <div className="muted">جاري التحميل...</div> : config && (
        <div style={{ display: 'grid', gap: 16 }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 12 }}>
            <ConfigCard label="عنوان API" value={apiBase()} mono />
            <ConfigCard label="إصدار API" value={String(config.version || '—')} />
            <ConfigCard label="مدة الفحص الافتراضية" value={`${config.defaultTtlMinutes || '—'} دقيقة`} />
            <ConfigCard label="رفع الملفات" value={config.uploadMaxMb ? `${config.uploadMaxMb} MB` : '—'} />
          </div>

          <div>
            <div style={{ fontSize: 13, fontWeight: 700, color: '#eef5f4', marginBottom: 10 }}>روابط مهمة</div>
            <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
              {[
                ['POST', '/api/auth/login', 'تسجيل دخول المشرف'],
                ['POST', '/api/scans', 'إنشاء فحص (يتطلب صلاحية)'],
                ['POST', '/api/agent/activate', 'تفعيل مفتاح الترخيص (برنامج الفحص)'],
                ['POST', '/api/agent/scans/:id/consent', 'تسجيل الموافقة'],
                ['POST', '/api/agent/scans/:id/results', 'رفع نتائج الفحص'],
                ['GET', '/api/download/scanner', 'تحميل برنامج الفحص (Windows)'],
                ['GET', '/api/scans/:id/report.pdf', 'تحميل تقرير PDF'],
                ['WS', '/ws?token=...', 'تحديثات مباشرة'],
              ].map(([method, path, desc]) => (
                <div key={method + path} style={{ display: 'grid', gridTemplateColumns: '70px minmax(0,1fr) minmax(0,1fr)', gap: 12, padding: '10px 14px', borderBottom: '1px solid #243140', alignItems: 'center' }}>
                  <span className="mono" style={{ fontSize: 11, color: method === 'GET' ? '#34d399' : method === 'WS' ? '#38bdf8' : '#fbbf24' }}>{method}</span>
                  <span className="mono" style={{ fontSize: 11, color: '#dbe6ee', wordBreak: 'break-all' }}>{path}</span>
                  <span style={{ fontSize: 12, color: '#95a7b5' }}>{desc}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="notice warn" style={{ margin: 0 }}>
            <strong>ملاحظة أمنية:</strong> هذه المنصة مخصصة للفحص بموافقة المستخدم فقط. لا تستخدمها لأي وصول مخفي أو جمع بيانات غير مصرح به.
          </div>
        </div>
      )}
    </div>
  );
}

function ConfigCard({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div style={{ padding: 14, background: '#11161b', border: '1px solid #243140', borderRadius: 10 }}>
      <div style={{ fontSize: 11, color: '#95a7b5', fontWeight: 700, marginBottom: 6 }}>{label}</div>
      <div className={mono ? 'mono' : ''} style={{ fontSize: 13, color: '#eef5f4', wordBreak: 'break-all' }}>{value}</div>
    </div>
  );
}

function apiBase(): string {
  return (import.meta.env.VITE_API_BASE as string) || 'http://localhost:4000';
}

