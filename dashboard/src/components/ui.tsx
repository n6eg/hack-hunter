import React from 'react';
import type { RiskLevel, ScanStatus } from '../types';
import { X, Inbox } from 'lucide-react';

const STATUS_LABELS: Record<string, string> = {
  pending: 'قيد الانتظار',
  in_progress: 'قيد الفحص',
  completed: 'مكتمل',
  expired: 'منتهي',
  revoked: 'ملغي',
  failed: 'فشل',
};

const RISK_LABELS: Record<string, string> = {
  informational: 'معلومات',
  low: 'منخفض',
  medium: 'متوسط',
  high: 'مرتفع',
  critical: 'حرج',
};

export function StatusBadge({ status }: { status: ScanStatus | string }) {
  const key = String(status || '');
  const label = STATUS_LABELS[key] || key.replace(/_/g, ' ');
  return (
    <span className={`badge badge-${key}`}>
      <span className="badge-dot" />
      {label}
    </span>
  );
}

export function RiskBadge({ level }: { level: RiskLevel | string | null | undefined }) {
  if (!level) return <span className="muted">—</span>;
  const key = String(level);
  return (
    <span className={`badge badge-risk-${key}`}>
      <span className="badge-dot" />
      {RISK_LABELS[key] || key}
    </span>
  );
}

export function Modal({
  title,
  subtitle,
  onClose,
  children,
  footer,
  wide,
}: {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
  wide?: boolean;
}) {
  return (
    <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal" style={wide ? { maxWidth: 860 } : undefined} role="dialog" aria-modal="true">
        <div className="modal-header">
          <div>
            <div className="modal-title">{title}</div>
            {subtitle && <div style={{ color: 'var(--text-muted)', fontSize: 13, marginTop: 4 }}>{subtitle}</div>}
          </div>
          <button className="btn btn-ghost btn-icon" onClick={onClose} aria-label="إغلاق">
            <X size={18} />
          </button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-footer">{footer}</div>}
      </div>
    </div>
  );
}

export function EmptyState({ icon, title, text, action }: { icon?: React.ReactNode; title: string; text: string; action?: React.ReactNode }) {
  return (
    <div className="empty-state">
      <div className="empty-icon">{icon || <Inbox size={40} />}</div>
      <div className="empty-title">{title}</div>
      <div className="empty-text">{text}</div>
      {action && <div style={{ marginTop: 16 }}>{action}</div>}
    </div>
  );
}

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleString('ar-SA', { year: 'numeric', month: 'short', day: '2-digit', hour: '2-digit', minute: '2-digit' });
}

export function formatRelative(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso).getTime();
  const diff = Date.now() - d;
  const abs = Math.abs(diff);
  const future = diff < 0;
  const sec = Math.round(abs / 1000);
  const min = Math.round(sec / 60);
  const hr = Math.round(min / 60);
  const day = Math.round(hr / 24);
  let val = '';
  if (sec < 60) val = `${sec} ث`;
  else if (min < 60) val = `${min} د`;
  else if (hr < 24) val = `${hr} س`;
  else val = `${day} يوم`;
  return future ? `بعد ${val}` : `منذ ${val}`;
}

export function formatDuration(seconds: number | null | undefined): string {
  if (seconds == null) return '—';
  const s = Math.max(0, Math.round(seconds));
  const m = Math.floor(s / 60);
  const r = s % 60;
  if (m === 0) return `${r} ث`;
  return `${m} د ${r} ث`;
}

export function shortId(id: string, len = 18): string {
  if (!id) return '';
  return id.length > len ? id.slice(0, len) + '…' : id;
}

export function moduleLabel(key: string): string {
  const map: Record<string, string> = {
    system_info: 'معلومات النظام',
    processes: 'العمليات',
    startup: 'التشغيل التلقائي',
    services: 'الخدمات',
    scheduled_tasks: 'المهام المجدولة',
    file_integrity: 'سلامة الملفات',
    fivem_forensics: 'فحص FiveM',
    recent_activity: 'النشاط الأخير',
    usb_history: 'سجل USB',
  };
  return map[key] || key.replace(/_/g, ' ');
}
