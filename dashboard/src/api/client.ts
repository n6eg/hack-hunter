import type { Admin, AuditEntry, Scan, Stats } from '../types';

const API_BASE = import.meta.env.VITE_API_BASE || 'http://localhost:4000';

export function getApiBase() {
  return API_BASE;
}

export function getWsUrl(): string {
  const base = API_BASE.replace(/^http/, 'ws');
  const token = getToken();
  return `${base}/ws?token=${encodeURIComponent(token || '')}`;
}

function getToken(): string | null {
  return localStorage.getItem('hh_token');
}

export function setToken(token: string | null) {
  if (token) localStorage.setItem('hh_token', token);
  else localStorage.removeItem('hh_token');
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> || {}),
  };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });
  const text = await res.text();
  let data: any = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!res.ok) {
    const msg = (data && data.error) || res.statusText || 'Request failed';
    const err: any = new Error(msg);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data as T;
}

export const api = {
  login: (email: string, password: string) =>
    request<{ token: string; admin: Admin }>('/api/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) }),
  me: () => request<{ admin: Admin }>('/api/auth/me'),
  changePassword: (currentPassword: string, newPassword: string) =>
    request<{ ok: boolean }>('/api/auth/change-password', { method: 'POST', body: JSON.stringify({ currentPassword, newPassword }) }),

  stats: () => request<Stats>('/api/scans/stats'),
  modules: () => request<{ modules: { key: string; label: string }[] }>('/api/scans/modules'),
  listScans: (params: { status?: string; q?: string; limit?: number; offset?: number } = {}) => {
    const sp = new URLSearchParams();
    if (params.status) sp.set('status', params.status);
    if (params.q) sp.set('q', params.q);
    if (params.limit) sp.set('limit', String(params.limit));
    if (params.offset) sp.set('offset', String(params.offset));
    const qs = sp.toString();
    return request<{ items: Scan[]; total: number; limit: number; offset: number }>(`/api/scans${qs ? `?${qs}` : ''}`);
  },
  getScan: (id: string) => request<{ scan: Scan }>(`/api/scans/${encodeURIComponent(id)}`),
  createScan: (payload: { discordUsername: string; discordUserId: string; ttlMinutes?: number; notes?: string }) =>
    request<{ scan: Scan }>('/api/scans', { method: 'POST', body: JSON.stringify(payload) }),
  revokeScan: (id: string) => request<{ scan: Scan }>(`/api/scans/${encodeURIComponent(id)}/revoke`, { method: 'POST' }),
  getReport: (id: string) => request<{ report: any }>(`/api/scans/${encodeURIComponent(id)}/report`),

  getReportPdfUrl: (id: string) => `${API_BASE}/api/scans/${encodeURIComponent(id)}/report.pdf`,
  getReportJsonUrl: (id: string) => `${API_BASE}/api/scans/${encodeURIComponent(id)}/export.json`,
  getScannerDownloadUrl: () => `${API_BASE}/api/download/scanner`,
  getScannerZipDownloadUrl: () => `${API_BASE}/api/download/scanner/zip`,
  getPrivateScannerDownloadUrl: (scan: Pick<Scan, 'id' | 'downloadToken'>) =>
    scan.downloadToken ? `${API_BASE}/api/download/scanner/${encodeURIComponent(scan.id)}/${encodeURIComponent(scan.downloadToken)}` : '',
  getLandingUrl: (scan: Pick<Scan, 'id' | 'downloadToken'>) => {
    if (!scan.downloadToken) return '';
    const base = (import.meta.env.BASE_URL || '/').replace(/\/+$/, '');
    return `${window.location.origin}${base}/d/${encodeURIComponent(scan.id)}/${encodeURIComponent(scan.downloadToken)}`;
  },
  getPublicScan: (scanId: string, token: string) =>
    request<{ scan: { id: string; discordUsername: string; status: string; expiresAt: string; createdAt: string } }>(`/api/public/scan/${encodeURIComponent(scanId)}/${encodeURIComponent(token)}`),
  validatePublicDownload: (scanId: string, token: string, licenseKey: string) =>
    request<{ ok: boolean; downloadTicket: string; scan: any }>(`/api/public/scan/${encodeURIComponent(scanId)}/${encodeURIComponent(token)}/validate`, { method: 'POST', body: JSON.stringify({ licenseKey }) }),
  getPrivateDownloadFileUrl: (scanId: string, token: string, ticket: string) =>
    `${API_BASE}/api/download/scanner/${encodeURIComponent(scanId)}/${encodeURIComponent(token)}?ticket=${encodeURIComponent(ticket)}`,
  saveReviewNotes: (id: string, notes: string) =>
    request<{ scan: Scan }>(`/api/scans/${encodeURIComponent(id)}/notes`, { method: 'POST', body: JSON.stringify({ notes }) }),

  admins: () => request<{ admins: Admin[] }>('/api/admin/admins'),
  createAdmin: (payload: { email: string; name: string; password: string; role: string }) =>
    request<{ admin: Admin }>('/api/admin/admins', { method: 'POST', body: JSON.stringify(payload) }),
  updateAdmin: (id: string, payload: Partial<{ name: string; role: string; active: boolean; password: string }>) =>
    request<{ admin: Admin }>(`/api/admin/admins/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(payload) }),

  audit: (params: { limit?: number; offset?: number } = {}) => {
    const sp = new URLSearchParams();
    if (params.limit) sp.set('limit', String(params.limit));
    if (params.offset) sp.set('offset', String(params.offset));
    const qs = sp.toString();
    return request<{ items: AuditEntry[]; total: number; limit: number; offset: number }>(`/api/admin/audit${qs ? `?${qs}` : ''}`);
  },
  config: () => request<{ config: Record<string, unknown> }>('/api/admin/config'),
};

export async function downloadWithAuth(url: string, filename: string) {
  const token = getToken();
  const res = await fetch(url, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  if (!res.ok) throw new Error('Download failed');
  const blob = await res.blob();
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(a.href);
}
