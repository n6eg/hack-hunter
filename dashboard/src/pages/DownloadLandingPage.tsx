import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { KeyRound, Download, AlertCircle, CheckCircle2, Clock } from 'lucide-react';
import { api } from '../api/client';

export function DownloadLandingPage() {
  const { scanId = '', token = '' } = useParams();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [scan, setScan] = useState<any>(null);
  const [licenseKey, setLicenseKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [ticket, setTicket] = useState<string | null>(null);
  const [okMsg, setOkMsg] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const res = await api.getPublicScan(scanId, token);
        if (mounted) setScan(res.scan);
      } catch (e: any) {
        if (mounted) setError(e.message || 'الرابط غير صالح');
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => { mounted = false; };
  }, [scanId, token]);

  async function validate() {
    setBusy(true); setError(null); setOkMsg(null);
    try {
      const res = await api.validatePublicDownload(scanId, token, licenseKey.trim().toUpperCase());
      setTicket(res.downloadTicket);
      setOkMsg('تم التحقق من المفتاح. يمكنك تنزيل برنامج الفحص الآن.');
    } catch (e: any) {
      setError(e.message || 'تعذر التحقق من المفتاح');
    } finally { setBusy(false); }
  }

  const downloadUrl = ticket ? api.getPrivateDownloadFileUrl(scanId, token, ticket) : '';
  const expired = scan && (scan.status === 'expired' || (scan.expiresAt && new Date(scan.expiresAt).getTime() < Date.now()));
  const revoked = scan && scan.status === 'revoked';

  return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24, background: 'radial-gradient(900px 520px at 100% -10%, rgba(45,212,168,0.12), transparent 60%), #0a0d10', color: '#eef5f4' }}>
      <div style={{ width: '100%', maxWidth: 620 }}>
        <div style={{ textAlign: 'center', marginBottom: 26 }}>
          <div style={{ width: 76, height: 76, margin: '0 auto 16px', borderRadius: '50%', background: 'rgba(45,212,168,0.12)', border: '1px solid rgba(45,212,168,0.34)', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
            <img src={`${import.meta.env.BASE_URL}hh-logo.png`} alt="Hack Hunter" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
          </div>
          <h1 style={{ margin: 0, fontSize: 34, fontWeight: 800 }}>Hack <span style={{ color: '#5eead4' }}>Hunter</span></h1>
          <p style={{ margin: '8px 0 0', color: '#95a7b5' }}>صفحة التحميل الخاصة بجلسة الفحص</p>
        </div>

        <div style={{ background: '#0f1a18', border: '1px solid #203833', borderRadius: 20, padding: 28, boxShadow: '0 14px 40px rgba(0,0,0,0.4)' }}>
          {loading ? <div style={{ color: '#95a7b5' }}>جارٍ التحقق من الرابط...</div> : (
            <>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 18 }}>
                <div style={{ background: '#161d24', border: '1px solid #243140', borderRadius: 12, padding: 14 }}>
                  <div style={{ color: '#95a7b5', fontSize: 12, marginBottom: 6 }}>معرّف الجلسة</div>
                  <div style={{ fontFamily: 'Consolas, monospace', fontWeight: 700 }}>{scan?.id || scanId}</div>
                </div>
                <div style={{ background: '#161d24', border: '1px solid #243140', borderRadius: 12, padding: 14 }}>
                  <div style={{ color: '#95a7b5', fontSize: 12, marginBottom: 6 }}>حالة الجلسة</div>
                  <div style={{ fontWeight: 700, color: revoked ? '#fb7185' : expired ? '#fbbf24' : '#34d399' }}>
                    {revoked ? 'ملغاة' : expired ? 'منتهية' : scan?.status === 'completed' ? 'مكتملة' : 'صالحة'}
                  </div>
                </div>
              </div>

              {scan?.expiresAt && (
                <div style={{ color: '#95a7b5', fontSize: 12, marginBottom: 16, display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Clock size={14} /> تنتهي الصلاحية: <span style={{ direction: 'ltr' }}>{new Date(scan.expiresAt).toLocaleString('ar-EG')}</span>
                </div>
              )}

              {error && (
                <div style={{ display: 'flex', gap: 10, padding: '12px 14px', background: 'rgba(240,82,82,0.08)', border: '1px solid rgba(240,82,82,0.25)', borderRadius: 10, color: '#ff8b8b', marginBottom: 14, fontSize: 13 }}>
                  <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 2 }} /> <span>{error}</span>
                </div>
              )}
              {okMsg && (
                <div style={{ display: 'flex', gap: 10, padding: '12px 14px', background: 'rgba(16,185,129,0.10)', border: '1px solid rgba(16,185,129,0.28)', borderRadius: 10, color: '#34d399', marginBottom: 14, fontSize: 13 }}>
                  <CheckCircle2 size={16} style={{ flexShrink: 0, marginTop: 2 }} /> <span>{okMsg}</span>
                </div>
              )}

              {!revoked && !expired && scan?.status !== 'completed' ? (
                <>
                  <label style={{ display: 'block', color: '#95a7b5', fontSize: 13, marginBottom: 8 }}>مفتاح الترخيص</label>
                  <div style={{ display: 'flex', gap: 10 }}>
                    <div style={{ position: 'relative', flex: 1 }}>
                      <KeyRound size={16} style={{ position: 'absolute', right: 12, top: 13, color: '#6f8293' }} />
                      <input value={licenseKey} onChange={(e) => setLicenseKey(e.target.value)} placeholder="أدخل مفتاح الترخيص" 
                        style={{ width: '100%', padding: '12px 40px 12px 12px', background: '#0a0d10', border: '1px solid #35506a', borderRadius: 10, color: '#eef5f4', fontFamily: 'Consolas, monospace', outline: 'none' }} />
                    </div>
                    <button onClick={validate} disabled={busy || !licenseKey.trim()} style={{ padding: '12px 18px', borderRadius: 10, border: 0, background: 'linear-gradient(135deg, #2dd4a8, #14b8a6)', color: '#04201a', fontWeight: 800, cursor: 'pointer', opacity: busy || !licenseKey.trim() ? 0.6 : 1 }}>
                      {busy ? 'جارٍ التحقق...' : 'تحقق'}
                    </button>
                  </div>
                  <p style={{ color: '#6f8293', fontSize: 12, marginTop: 12, lineHeight: 1.8 }}>
                    يتم التحقق من المفتاح عبر الخادم. لن يتم تفعيل التحميل إلا بمفتاح صحيح لجلسة صالحة.
                  </p>

                  <div style={{ marginTop: 18 }}>
                    {ticket ? (
                      <a href={downloadUrl} style={{ display: 'inline-flex', alignItems: 'center', gap: 10, padding: '13px 18px', borderRadius: 12, background: 'linear-gradient(135deg, #2dd4a8, #14b8a6)', color: '#04201a', fontWeight: 800, textDecoration: 'none' }}>
                        <Download size={18} /> تنزيل برنامج الفحص (Windows EXE)
                      </a>
                    ) : (
                      <button disabled style={{ display: 'inline-flex', alignItems: 'center', gap: 10, padding: '13px 18px', borderRadius: 12, background: '#1b242d', color: '#6f8293', border: '1px solid #243140', fontWeight: 700 }}>
                        <Download size={18} /> تنزيل برنامج الفحص (بعد التحقق)
                      </button>
                    )}
                  </div>
                </>
              ) : (
                <div style={{ color: '#95a7b5', lineHeight: 1.8 }}>
                  {revoked ? 'تم إلغاء هذه الجلسة من الإدارة. تواصل مع المسؤول.' : expired ? 'انتهت صلاحية هذه الجلسة. اطلب رابطاً جديداً من المسؤول.' : 'هذه الجلسة مكتملة.'}
                </div>
              )}

              <div style={{ marginTop: 22, paddingTop: 16, borderTop: '1px solid #243140', color: '#6f8293', fontSize: 12, lineHeight: 1.9 }}>
                سيتم طلب الموافقة الصريحة داخل برنامج الفحص قبل أي جمع للبيانات. يقوم البرنامج بجمع مؤشرات تقنية فقط للفحص الجنائي ولا يعدّل ملفات النظام.
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
