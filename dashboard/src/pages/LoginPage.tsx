import { useState } from 'react';
import type { FormEvent } from 'react';
import { Navigate } from 'react-router-dom';
import { Lock, Mail, AlertCircle, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export function LoginPage() {
  const { admin, login, loading } = useAuth();
  const [email, setEmail] = useState('admin@hackhunter.local');
  const [password, setPassword] = useState('ChangeMe!123');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!loading && admin) return <Navigate to="/" replace />;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await login(email.trim(), password);
    } catch (err: any) {
      setError(err.message || 'فشل تسجيل الدخول');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={{
      minHeight: '100vh',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      padding: 24,
      background:
        'radial-gradient(820px 460px at 85% 0%, rgba(45, 212, 168, 0.14), transparent 58%), radial-gradient(640px 400px at 15% 100%, rgba(20, 184, 166, 0.08), transparent 60%), #0a1110',
    }}>
      <div style={{ width: '100%', maxWidth: 430, animation: 'pageIn 380ms cubic-bezier(0.22, 1, 0.36, 1) both' }}>
        <div style={{ textAlign: 'center', marginBottom: 28 }}>
          <img
            src={`${import.meta.env.BASE_URL}hh-logo.png`}
            alt="Hack Hunter"
            style={{
              width: 82,
              height: 82,
              margin: '0 auto 16px',
              display: 'block',
              borderRadius: '50%',
              filter: 'drop-shadow(0 14px 28px rgba(45, 212, 168, 0.28))',
            }}
          />
          <h1 style={{ margin: 0, fontSize: 32, fontWeight: 800, letterSpacing: 0.4, color: '#f8fafc' }}>
            Hack <span style={{ color: 'var(--red-strong)' }}>Hunter</span>
          </h1>
          <p style={{ margin: '6px 0 0', color: 'var(--text-muted)', fontSize: 13, fontWeight: 500 }}>
            Forensic Administration Panel
          </p>
        </div>

        <div className="card" style={{ padding: 30, borderRadius: 20, backdropFilter: 'blur(16px)' }}>
          <div style={{ marginBottom: 22 }}>
            <div style={{ fontSize: 19, fontWeight: 800, color: '#f8fafc' }}>تسجيل الدخول</div>
            <div style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 4 }}>أدخل بيانات حساب المشرف للمتابعة.</div>
          </div>

          {error && (
            <div style={{
              display: 'flex',
              gap: 10,
              alignItems: 'flex-start',
              padding: '12px 14px',
              background: 'var(--red-soft)',
              border: '1px solid var(--red-border)',
              borderRadius: 12,
              color: '#fecdd3',
              fontSize: 13,
              marginBottom: 18,
            }}>
              <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 2, color: 'var(--red-strong)' }} />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={onSubmit}>
            <div className="field">
              <label htmlFor="email">البريد الإلكتروني</label>
              <div style={{ position: 'relative' }}>
                <Mail size={16} style={{ position: 'absolute', right: 13, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-dim)', pointerEvents: 'none' }} />
                <input
                  id="email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin@hackhunter.local"
                  style={{ paddingRight: 40 }}
                  autoComplete="username"
                  required
                />
              </div>
            </div>
            <div className="field">
              <label htmlFor="password">كلمة المرور</label>
              <div style={{ position: 'relative' }}>
                <Lock size={16} style={{ position: 'absolute', right: 13, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-dim)', pointerEvents: 'none' }} />
                <input
                  id="password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="أدخل كلمة المرور"
                  style={{ paddingRight: 40 }}
                  autoComplete="current-password"
                  required
                />
              </div>
            </div>
            <button
              type="submit"
              className="btn btn-primary"
              style={{ width: '100%', justifyContent: 'center', marginTop: 8, padding: '12px 16px', fontSize: 14 }}
              disabled={busy}
            >
              {busy ? 'جاري التحقق...' : 'دخول إلى اللوحة'}
            </button>
          </form>

          <div style={{
            marginTop: 20,
            paddingTop: 16,
            borderTop: '1px solid var(--border)',
            fontSize: 11.5,
            color: 'var(--text-dim)',
            lineHeight: 1.8,
            display: 'flex',
            alignItems: 'center',
            gap: 8,
          }}>
            <ShieldCheck size={14} style={{ flexShrink: 0, color: 'var(--red-strong)' }} />
            <span>بيانات الدخول الافتراضية محفوظة في <span className="mono">backend/.env</span></span>
          </div>
        </div>

        <p style={{ textAlign: 'center', marginTop: 18, fontSize: 11.5, color: 'var(--text-dim)' }}>
          منصة فحص بموافقة المستخدم — للاستخدام المصرح فقط.
        </p>
      </div>
    </div>
  );
}
