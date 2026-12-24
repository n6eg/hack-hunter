import { useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { LayoutDashboard, ScanSearch, FileText, Shield, LogOut, Menu, X, Activity, PlusCircle } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

const navItems = [
  { to: '/', label: 'نظرة عامة', icon: LayoutDashboard, end: true },
  { to: '/scans/new', label: 'إنشاء فحص جديد', icon: PlusCircle, end: false },
  { to: '/scans', label: 'إدارة الفحوصات', icon: ScanSearch, end: true },
  { to: '/live', label: 'المراقبة المباشرة', icon: Activity, end: false },
  { to: '/reports', label: 'التقارير', icon: FileText, end: false },
  { to: '/admin', label: 'الإدارة', icon: Shield, end: false },
];

function titleForPath(pathname: string): string {
  if (pathname === '/') return 'نظرة عامة';
  if (pathname === '/scans/new') return 'إنشاء فحص جديد';
  if (pathname.startsWith('/scans/')) return 'تفاصيل الفحص';
  if (pathname.startsWith('/scans')) return 'إدارة الفحوصات';
  if (pathname.startsWith('/live')) return 'المراقبة المباشرة';
  if (pathname.startsWith('/reports')) return 'التقارير';
  if (pathname.startsWith('/admin')) return 'الإدارة';
  return 'Hack Hunter';
}

export function AppLayout() {
  const { admin, logout } = useAuth();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <div className="app-shell">
      <aside className={`sidebar ${mobileOpen ? 'open' : ''}`}>
        <div className="sidebar-brand">
          <div className="brand-mark"><img src={`${import.meta.env.BASE_URL}hh-logo.png`} alt="Hack Hunter" /></div>
          <div className="brand-name">
            hack <span>hunter</span>
            <small>pure hunter</small>
          </div>
        </div>

        <div className="sidebar-section">القائمة</div>
        <nav className="sidebar-nav" onClick={() => setMobileOpen(false)}>
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink key={item.to} to={item.to} end={item.end} className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
                <Icon size={18} />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="sidebar-spacer" />
        <div className="sidebar-footer">
          <div className="admin-pill">
            <div className="avatar">{(admin?.name || admin?.email || 'م').slice(0, 2).toUpperCase()}</div>
            <div className="admin-meta">
              <div className="admin-name">{admin?.name || 'مدير'}</div>
              <div className="admin-role">{admin?.role === 'owner' ? 'مالك' : admin?.role === 'admin' ? 'مشرف' : admin?.role === 'analyst' ? 'محلل' : (admin?.role || 'مشرف')}</div>
            </div>
            <button className="btn btn-ghost btn-icon" title="تسجيل الخروج" onClick={logout}>
              <LogOut size={16} />
            </button>
          </div>
        </div>
      </aside>

      <div className="main-area">
        <header className="topbar">
          <div className="topbar-left">
            <button className="btn btn-ghost btn-icon mobile-nav-toggle" onClick={() => setMobileOpen((v) => !v)} aria-label="القائمة">
              {mobileOpen ? <X size={20} /> : <Menu size={20} />}
            </button>
            <div>
              <div className="topbar-title">{titleForPath(location.pathname)}</div>
              <div className="topbar-subtitle">منصة فحص جنائي بموافقة المستخدم — للاستخدام المصرح فقط</div>
            </div>
          </div>
          <div className="topbar-right">
            <span className="pill"><span className="pill-dot green" />متصل</span>
          </div>
        </header>
        <main className="page-content">
          <div key={location.pathname} className="page-transition">
            <Outlet />
          </div>
        </main>
      </div>

      {mobileOpen && <div onClick={() => setMobileOpen(false)} className="sidebar-overlay" />}
    </div>
  );
}

