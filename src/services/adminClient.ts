// Admin API client — holds Bearer session token STRICTLY in JS memory (never localStorage/sessionStorage).
let memoryAdminToken: string | null = null;

export interface AdminAuthStatus {
  configured: boolean;
  needsSetup: boolean;
  source: 'env' | 'claimed' | 'none';
  authenticated: boolean;
}

export interface AdminDeviceRecord {
  deviceId: string;
  userName: string;
  userEmail: string;
  deviceType: 'mobile' | 'tablet' | 'desktop';
  deviceModel: string;
  osName: string;
  browserName: string;
  appMode: 'web' | 'pwa' | 'android' | 'ios';
  appVersion: string;
  screenSize: string;
  language: string;
  timezone: string;
  ipAddress: string;
  downloaded: boolean;
  connectionsCount: number;
  downloadsCount: number;
  firstSeenAt: number;
  lastSeenAt: number;
}

export interface AdminEventRecord {
  id: string;
  deviceId: string;
  eventType: string;
  serviceName: string;
  userName: string;
  userEmail: string;
  deviceModel: string;
  platform: string;
  appVersion: string;
  detail: string;
  createdAt: number;
}

export interface AdminServiceMetric {
  id: string;
  name: string;
  prefix: string;
  description: string;
  status: 'online';
  requestCount: number;
  lastActivityAt: number | null;
}

export interface AdminFirewallBlockedEvent {
  id: string;
  timestamp: number;
  category: string;
  rule: string;
  method: string;
  path: string;
  clientIpMasked: string;
}

export interface AdminFirewallSnapshot {
  enabled: boolean;
  mode: 'enforce';
  startedAt: number;
  uptimeSeconds: number;
  rulesCount: number;
  totalInspected: number;
  blockedRequests: number;
  rateLimitedRequests: number;
  blockedByCategory: Record<string, number>;
  rateLimits: {
    readPerMin: number;
    writePerMin: number;
    authPerMin: number;
  };
  recentBlocked: AdminFirewallBlockedEvent[];
}

export interface AdminVersionManifest {
  name: string;
  version: string;
  versionCode: number;
  apiVersion: string;
  supportedApiVersions: string[];
  releaseDate: string;
  channel: string;
  releaseNotes: string[];
}

export interface AdminOverviewPayload {
  storage: 'postgres' | 'memory';
  kpis: {
    totalUsers: number;
    totalDevices: number;
    mobileDevices: number;
    active24h: number;
    totalConnections: number;
    totalDownloads: number;
    agencyWorkspaces: number;
    agencyInvitations: number;
    agencyStockConnected?: number;
    stockItems: number;
    stockLowAlerts: number;
    stockTotalValue: number;
  };
  platformBreakdown: Record<string, number>;
  dailyActivity: { label: string; connections: number; downloads: number }[];
  services: AdminServiceMetric[];
  firewall?: AdminFirewallSnapshot;
  versioning?: AdminVersionManifest;
  lastSyncAt?: number | null;
}

export interface AdminSyncReport {
  ok: true;
  storage: 'postgres' | 'memory';
  collectedCount: number;
  upsertedCount: number;
  namedUsersCount: number;
  emailsCount: number;
  mobileDevicesCount: number;
  downloadedDevicesCount: number;
  sources: Record<string, number>;
  syncedAt: number;
}

export interface AdminDownloadsPayload {
  totalDownloadedDevices: number;
  byVersion: Record<string, number>;
  byPlatform: Record<string, number>;
  downloads: AdminDeviceRecord[];
  events: AdminEventRecord[];
}

export interface AdminServicesPayload {
  storage: 'postgres' | 'memory';
  uptimeSeconds: number;
  services: AdminServiceMetric[];
  agenciesSummary: { workspaces: number; invitations: number; stockConnected?: number };
  stockSummary: {
    totalItems: number;
    totalUnits: number;
    totalValue: number;
    lowStockCount: number;
    outOfStockCount: number;
    totalMovements: number;
  };
  firewall?: AdminFirewallSnapshot;
  versioning?: AdminVersionManifest;
}

export interface AdminAgencyStockStats {
  itemsCount: number;
  totalUnits: number;
  totalValue: number;
  lowStockCount: number;
  outOfStockCount: number;
}

export interface AdminAgencyWorkspaceRecord {
  id: string;
  ownerDeviceId: string;
  name: string;
  currency: string;
  ownerEmail: string;
  memberCount: number;
  projectCount: number;
  stockAccessEnabled: boolean;
  stockAccessMode: 'read' | 'write';
  stockWorkspaceId: string;
  createdAt: number;
  updatedAt: number;
  stockStats: AdminAgencyStockStats;
}

export interface AdminAgencyInvitationRecord {
  id: string;
  workspaceId: string;
  workspaceName: string;
  email: string;
  role: string;
  invitedByDeviceId: string;
  createdAt: number;
}

export interface AdminStockWorkspaceSummary {
  workspaceId: string;
  itemsCount: number;
  totalUnits: number;
  totalValue: number;
  lowStockCount: number;
  outOfStockCount: number;
  updatedAt: number;
  linkedAgencies?: string[];
}

export interface AdminAgenciesPayload {
  storage: 'postgres' | 'memory';
  totalWorkspaces: number;
  totalInvitations: number;
  connectedToStockCount: number;
  workspaces: AdminAgencyWorkspaceRecord[];
  invitations: AdminAgencyInvitationRecord[];
  stockWorkspaces: AdminStockWorkspaceSummary[];
}

export interface AdminStockItemRecord {
  id: string;
  workspaceId: string;
  sku: string;
  name: string;
  category: string;
  quantity: number;
  minThreshold: number;
  unit: string;
  unitPrice: number;
  taxRate: number;
  supplier: string;
  location: string;
  createdAt: number;
  updatedAt: number;
}

export interface AdminStockMovementRecord {
  id: string;
  workspaceId: string;
  itemId: string;
  itemName: string;
  type: 'in' | 'out' | 'adjustment';
  quantity: number;
  previousQty: number;
  newQty: number;
  reason: string;
  createdAt: number;
}

export interface AdminStockInvoiceRecord {
  id: string;
  workspaceId: string;
  invoiceNumber: string;
  invoiceType: string;
  status: string;
  partyName: string;
  issueDate: string;
  total: number;
  financeSynced: boolean;
  createdAt: number;
}

export interface AdminStockPayload {
  storage: 'postgres' | 'memory';
  summary: {
    totalItems: number;
    totalUnits: number;
    totalValue: number;
    lowStockCount: number;
    outOfStockCount: number;
    totalMovements: number;
    totalSuppliers: number;
    totalClients: number;
    totalInvoices: number;
  };
  workspaces: AdminStockWorkspaceSummary[];
  items: AdminStockItemRecord[];
  movements: AdminStockMovementRecord[];
  invoices: AdminStockInvoiceRecord[];
}

function authHeaders(): Record<string, string> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (memoryAdminToken) {
    headers.Authorization = `Bearer ${memoryAdminToken}`;
  }
  return headers;
}

export function clearAdminToken(): void {
  memoryAdminToken = null;
}

export async function fetchAdminAuthStatus(): Promise<AdminAuthStatus> {
  const res = await fetch('/api/services/admin/auth/status', {
    headers: memoryAdminToken ? { Authorization: `Bearer ${memoryAdminToken}` } : {},
  });
  if (!res.ok) throw new Error('Impossible de vérifier l’état de la console.');
  return (await res.json()) as AdminAuthStatus;
}

export async function setupAdminPassword(password: string): Promise<void> {
  const res = await fetch('/api/services/admin/auth/setup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password }),
  });
  const json = (await res.json().catch(() => ({}))) as { token?: string; error?: string };
  if (!res.ok || !json.token) {
    throw new Error(json.error || 'Configuration impossible.');
  }
  memoryAdminToken = json.token;
}

export async function loginAdmin(password: string): Promise<void> {
  const res = await fetch('/api/services/admin/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password }),
  });
  const json = (await res.json().catch(() => ({}))) as { token?: string; error?: string };
  if (!res.ok || !json.token) {
    throw new Error(json.error || 'Mot de passe incorrect.');
  }
  memoryAdminToken = json.token;
}

export async function logoutAdmin(): Promise<void> {
  if (memoryAdminToken) {
    await fetch('/api/services/admin/auth/logout', {
      method: 'POST',
      headers: authHeaders(),
    }).catch(() => undefined);
  }
  memoryAdminToken = null;
}

async function adminGet<T>(path: string): Promise<T> {
  const res = await fetch(`/api/services/admin${path}`, {
    headers: authHeaders(),
  });
  if (res.status === 401) {
    memoryAdminToken = null;
    throw new Error('SESSION_EXPIRED');
  }
  if (!res.ok) {
    throw new Error('Erreur lors du chargement des données administrateur.');
  }
  return (await res.json()) as T;
}

export async function fetchAdminOverview(): Promise<AdminOverviewPayload> {
  return adminGet<AdminOverviewPayload>('/overview');
}

export async function fetchAdminUsers(query = ''): Promise<AdminDeviceRecord[]> {
  const qs = query.trim() ? `?q=${encodeURIComponent(query.trim())}` : '';
  const res = await adminGet<{ users: AdminDeviceRecord[] }>(`/users${qs}`);
  return res.users || [];
}

export async function fetchAdminDevices(type = ''): Promise<AdminDeviceRecord[]> {
  const qs = type ? `?type=${encodeURIComponent(type)}` : '';
  const res = await adminGet<{ devices: AdminDeviceRecord[] }>(`/devices${qs}`);
  return res.devices || [];
}

export async function fetchAdminDownloads(): Promise<AdminDownloadsPayload> {
  return adminGet<AdminDownloadsPayload>('/downloads');
}

export async function fetchAdminEvents(type = ''): Promise<AdminEventRecord[]> {
  const qs = type ? `?type=${encodeURIComponent(type)}` : '';
  const res = await adminGet<{ events: AdminEventRecord[] }>(`/events${qs}`);
  return res.events || [];
}

export async function fetchAdminServices(): Promise<AdminServicesPayload> {
  return adminGet<AdminServicesPayload>('/services');
}

export async function fetchAdminAgencies(): Promise<AdminAgenciesPayload> {
  return adminGet<AdminAgenciesPayload>('/agencies');
}

export async function updateAdminAgencyStockAccess(
  agencyId: string,
  patch: {
    stockAccessEnabled?: boolean;
    stockAccessMode?: 'read' | 'write';
    stockWorkspaceId?: string;
  }
): Promise<AdminAgencyWorkspaceRecord> {
  const res = await fetch(
    `/api/services/admin/agencies/${encodeURIComponent(agencyId)}/stock-access`,
    {
      method: 'PATCH',
      headers: authHeaders(),
      body: JSON.stringify(patch),
    }
  );
  if (res.status === 401) {
    memoryAdminToken = null;
    throw new Error('SESSION_EXPIRED');
  }
  const json = (await res.json().catch(() => ({}))) as {
    workspace?: AdminAgencyWorkspaceRecord;
    error?: string;
  };
  if (!res.ok || !json.workspace) {
    throw new Error(json.error || 'Mise à jour des droits d’accès impossible.');
  }
  return json.workspace;
}

export async function fetchAdminStock(params?: {
  workspaceId?: string;
  q?: string;
  status?: 'all' | 'alerts' | 'out' | 'low';
}): Promise<AdminStockPayload> {
  const sp = new URLSearchParams();
  if (params?.workspaceId) sp.set('workspaceId', params.workspaceId);
  if (params?.q?.trim()) sp.set('q', params.q.trim());
  if (params?.status && params.status !== 'all') sp.set('status', params.status);
  const qs = sp.toString();
  return adminGet<AdminStockPayload>(`/stock${qs ? `?${qs}` : ''}`);
}

export async function syncAdminDatabase(): Promise<AdminSyncReport> {
  const res = await fetch('/api/services/admin/sync', {
    method: 'POST',
    headers: authHeaders(),
  });
  if (res.status === 401) {
    memoryAdminToken = null;
    throw new Error('SESSION_EXPIRED');
  }
  if (!res.ok) {
    throw new Error('Impossible de lancer la collecte administrative.');
  }
  return (await res.json()) as AdminSyncReport;
}

export async function downloadAdminCsvExport(): Promise<void> {
  const res = await fetch('/api/services/admin/export', {
    headers: authHeaders(),
  });
  if (!res.ok) {
    throw new Error('Export impossible.');
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `nbudget-admin-rapport-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
