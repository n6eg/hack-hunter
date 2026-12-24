export type Role = 'owner' | 'admin' | 'analyst';

export interface Admin {
  id: string;
  email: string;
  name: string;
  role: Role;
  active?: number | boolean;
  created_at?: string;
  last_login_at?: string | null;
}

export type ScanStatus = 'pending' | 'in_progress' | 'completed' | 'expired' | 'revoked' | 'failed';
export type RiskLevel = 'informational' | 'low' | 'medium' | 'high' | 'critical';

export interface Scan {
  id: string;
  licenseKey: string;
  discordUsername: string;
  discordUserId: string;
  status: ScanStatus;
  riskLevel: RiskLevel | null;
  createdAt: string;
  expiresAt: string;
  activatedAt: string | null;
  completedAt: string | null;
  createdBy: string;
  deviceSessionId: string | null;
  deviceInfo: DeviceInfo | null;
  consentAt: string | null;
  notes: string | null;
  reviewNotes?: string | null;
  downloadToken?: string | null;
  progress?: Progress;
  modules?: ScanModule[];
  findings?: Finding[];
  events?: ScanEvent[];
}

export interface DeviceInfo {
  hostname?: string;
  username?: string;
  osVersion?: string;
  osBuild?: string;
  architecture?: string;
  cpu?: string;
  ramGb?: number;
  gpu?: string;
  ipLocal?: string;
  agentVersion?: string;
}

export interface ScanModule {
  key: string;
  status: 'pending' | 'running' | 'done' | 'error' | 'skipped';
  startedAt: string | null;
  finishedAt: string | null;
  summary: Record<string, unknown> | null;
  findingsCount: number;
}

export interface Finding {
  id: number;
  scanId: string;
  moduleKey: string;
  severity: RiskLevel;
  code: string;
  title: string;
  description: string;
  evidence: Record<string, unknown> | null;
  createdAt: string;
}

export interface ScanEvent {
  id?: number;
  ts: string;
  level: 'info' | 'warn' | 'alert';
  category: string;
  message: string;
  data?: unknown;
}

export interface Progress {
  percent: number;
  done: number;
  total: number;
  currentModule: string | null;
}

export interface Stats {
  totals: {
    total: number;
    completed: number;
    pending: number;
    in_progress: number;
    failed: number;
    expired: number;
    revoked: number;
    flagged: number;
  };
  recent: Scan[];
  active: Scan[];
  daily: { day: string; count: number }[];
  riskBreakdown: { level: string; count: number }[];
}

export interface AuditEntry {
  id: number;
  ts: string;
  actor_admin_id: string | null;
  actor_type: string;
  action: string;
  target_type: string | null;
  target_id: string | null;
  ip: string | null;
  details: Record<string, unknown> | null;
  actor_email: string | null;
  actor_name: string | null;
}
