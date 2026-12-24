import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './context/AuthContext';
import { AppLayout } from './components/AppLayout';
import { LoginPage } from './pages/LoginPage';
import { OverviewPage } from './pages/OverviewPage';
import { ScansPage } from './pages/ScansPage';
import { ScanDetailPage } from './pages/ScanDetailPage';
import { LiveMonitoringPage } from './pages/LiveMonitoringPage';
import { ReportsPage } from './pages/ReportsPage';
import { AdminPage } from './pages/AdminPage';
import { CreateScanPage } from './pages/CreateScanPage';
import { DownloadLandingPage } from './pages/DownloadLandingPage';

function Protected({ children }: { children: React.ReactNode }) {
  const { admin, loading } = useAuth();
  if (loading) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#0a0d10', color: '#95a7b5' }}>
        <div style={{ textAlign: 'center' }}>
          <div style={{ width: 42, height: 42, border: '3px solid #243140', borderTopColor: '#2dd4a8', borderRadius: '50%', margin: '0 auto 16px', animation: 'spin 0.8s linear infinite' }} />
          <div style={{ fontSize: 13 }}>جارٍ تحميل Hack Hunter...</div>
          <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
        </div>
      </div>
    );
  }
  if (!admin) return <Navigate to="/login" replace />;
  return <>{children}</>;
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/d/:scanId/:token" element={<DownloadLandingPage />} />
      <Route
        path="/"
        element={
          <Protected>
            <AppLayout />
          </Protected>
        }
      >
        <Route index element={<OverviewPage />} />
        <Route path="scans" element={<ScansPage />} />
        <Route path="scans/new" element={<CreateScanPage />} />
        <Route path="scans/:id" element={<ScanDetailPage />} />
        <Route path="live" element={<LiveMonitoringPage />} />
        <Route path="reports" element={<ReportsPage />} />
        <Route path="admin" element={<AdminPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
