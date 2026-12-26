import crypto from 'crypto';
import express, { NextFunction, Request, Response, Router } from 'express';
import {
  AgencyStockAccessMode,
  getAgenciesSummaryForAdmin,
  updateAgencyStockAccessForAdmin,
} from '../agencies/agencyService.ts';
import {
  getGlobalStockDetailsForAdmin,
  getGlobalStockStatsForAdmin,
} from '../stock/stockService.ts';
import {
  getAllTelemetryForAdmin,
  setTelemetrySyncListener,
  TelemetryDeviceRecord,
} from '../telemetry/telemetryService.ts';
import {
  AdminCollectInputItem,
  getAdminDirectoryRecords,
  getLastAdminSyncMeta,
  normalizeDirectoryInput,
  runAdminDataCollection,
  upsertAdminDirectoryRecord,
} from './adminCollector.ts';
import { APP_VERSION, buildVersionManifest } from '../../../shared/version.ts';
import { getFirewallMetricsSnapshot } from '../../middleware/firewall.ts';
import {
  ensureMicroservicesSchema,
  getServiceMetricsSnapshot,
  getSharedPostgresPool,
  getStorageMode,
  isValidUuid,
  recordServiceRequest,
  sanitizeText,
} from '../shared/storage.ts';

const ADMIN_CONFIG_HASH_KEY = 'admin_password_hash_v1';
const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const SESSION_SECRET =
  process.env.ADMIN_SESSION_SECRET && process.env.ADMIN_SESSION_SECRET.trim().length >= 16
    ? process.env.ADMIN_SESSION_SECRET.trim()
    : crypto.randomBytes(32).toString('hex');

const revokedTokenIds = new Map<string, number>();
let memoryAdminPasswordHash: string | null = null;
const loginAttempts = new Map<string, { count: number; lockUntil: number }>();

function hashPasswordScrypt(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

function verifyPasswordScrypt(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, hexDigest] = parts;
  if (!salt || !hexDigest) return false;
  try {
    const candidate = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(hexDigest, 'hex');
    if (candidate.length !== expected.length) return false;
    return crypto.timingSafeEqual(candidate, expected);
  } catch {
    return false;
  }
}

function constantTimeEquals(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function getEnvPasscode(): string {
  return (process.env.ADMIN_PASSCODE || '').trim();
}

async function getStoredAdminHash(): Promise<string | null> {
  const pool = getSharedPostgresPool();
  if (pool) {
    try {
      await ensureMicroservicesSchema(pool);
      const res = await pool.query<{ value: string }>(
        `SELECT value FROM admin_config WHERE key = $1 LIMIT 1;`,
        [ADMIN_CONFIG_HASH_KEY]
      );
      return res.rows[0]?.value || null;
    } catch {
      return memoryAdminPasswordHash;
    }
  }
  return memoryAdminPasswordHash;
}

async function saveStoredAdminHash(hash: string): Promise<void> {
  memoryAdminPasswordHash = hash;
  const pool = getSharedPostgresPool();
  if (pool) {
    try {
      await ensureMicroservicesSchema(pool);
      await pool.query(
        `
          INSERT INTO admin_config (key, value, updated_at)
          VALUES ($1, $2, NOW())
          ON CONFLICT (key) DO NOTHING;
        `,
        [ADMIN_CONFIG_HASH_KEY, hash]
      );
    } catch {
      // already stored in memory
    }
  }
}

function signSessionToken(): string {
  const payload = {
    sub: 'admin',
    jti: crypto.randomUUID(),
    exp: Date.now() + SESSION_TTL_MS,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

function verifySessionToken(token: string): { valid: boolean; jti?: string; exp?: number } {
  if (!token || !token.includes('.')) return { valid: false };
  const [encoded, sig] = token.split('.');
  if (!encoded || !sig) return { valid: false };
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return { valid: false };
  }
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as {
      sub?: string;
      jti?: string;
      exp?: number;
    };
    if (parsed.sub !== 'admin' || !parsed.jti || !parsed.exp || Date.now() > parsed.exp) {
      return { valid: false };
    }
    if (revokedTokenIds.has(parsed.jti)) {
      return { valid: false };
    }
    return { valid: true, jti: parsed.jti, exp: parsed.exp };
  } catch {
    return { valid: false };
  }
}

function extractBearerToken(req: Request): string {
  const header = req.headers.authorization || '';
  if (header.startsWith('Bearer ')) {
    return header.slice(7).trim();
  }
  return '';
}

function requireAdminAuth(req: Request, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  const verified = verifySessionToken(token);
  if (!verified.valid) {
    res.status(401).json({ ok: false, error: 'Authentification administrateur requise.' });
    return;
  }
  next();
}

function checkLoginThrottle(ip: string): { allowed: boolean; waitSec: number } {
  const now = Date.now();
  const entry = loginAttempts.get(ip);
  if (!entry) return { allowed: true, waitSec: 0 };
  if (entry.lockUntil > now) {
    return { allowed: false, waitSec: Math.ceil((entry.lockUntil - now) / 1000) };
  }
  return { allowed: true, waitSec: 0 };
}

function registerLoginFailure(ip: string): void {
  const now = Date.now();
  const entry = loginAttempts.get(ip) || { count: 0, lockUntil: 0 };
  entry.count += 1;
  if (entry.count >= 5) {
    entry.lockUntil = now + 60_000;
    entry.count = 0;
  }
  loginAttempts.set(ip, entry);
}

function clearLoginFailures(ip: string): void {
  loginAttempts.delete(ip);
}

function csvEscape(value: string | number | boolean): string {
  const str = String(value ?? '');
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${safe.replace(/"/g, '""')}"`;
}

function buildDailyConnections(events: { eventType: string; createdAt: number }[]): {
  label: string;
  connections: number;
  downloads: number;
}[] {
  const buckets = new Map<string, { label: string; connections: number; downloads: number }>();
  const now = new Date();
  for (let i = 6; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(now.getDate() - i);
    const key = d.toISOString().slice(0, 10);
    const label = d.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' });
    buckets.set(key, { label, connections: 0, downloads: 0 });
  }
  for (const evt of events) {
    const key = new Date(evt.createdAt).toISOString().slice(0, 10);
    const bucket = buckets.get(key);
    if (!bucket) continue;
    if (evt.eventType === 'session_start' || evt.eventType === 'login_profile') {
      bucket.connections += 1;
    } else if (evt.eventType === 'app_install' || evt.eventType === 'app_download') {
      bucket.downloads += 1;
    }
  }
  return Array.from(buckets.values());
}

async function fetchStoredProfilesForAdmin(): Promise<
  { deviceId: string; name: string; email: string; updatedAt: number }[]
> {
  const pool = getSharedPostgresPool();
  if (!pool) return [];
  try {
    await ensureMicroservicesSchema(pool);
    const result = await pool.query<{
      device_id: string;
      name: string;
      email: string;
      updated_at: Date | string;
    }>(`SELECT device_id, name, email, updated_at FROM user_profiles ORDER BY updated_at DESC LIMIT 500;`);
    return result.rows.map((r) => ({
      deviceId: r.device_id,
      name: r.name,
      email: r.email,
      updatedAt: new Date(r.updated_at).getTime(),
    }));
  } catch {
    return [];
  }
}

function mergeUsers(
  devices: TelemetryDeviceRecord[],
  profiles: { deviceId: string; name: string; email: string; updatedAt: number }[],
  directory: TelemetryDeviceRecord[] = []
) {
  const byDevice = new Map<string, TelemetryDeviceRecord>();
  for (const d of directory) {
    byDevice.set(d.deviceId, { ...d });
  }
  for (const d of devices) {
    const existing = byDevice.get(d.deviceId);
    if (existing) {
      byDevice.set(d.deviceId, {
        ...existing,
        ...d,
        userName: d.userName || existing.userName,
        userEmail: d.userEmail || existing.userEmail,
        deviceModel:
          d.deviceModel !== 'Appareil inconnu' ? d.deviceModel : existing.deviceModel,
        osName: d.osName !== 'Inconnu' ? d.osName : existing.osName,
        browserName: d.browserName !== 'Inconnu' ? d.browserName : existing.browserName,
        downloaded: Boolean(existing.downloaded || d.downloaded),
        connectionsCount: Math.max(existing.connectionsCount, d.connectionsCount),
        downloadsCount: Math.max(existing.downloadsCount, d.downloadsCount),
        firstSeenAt: Math.min(existing.firstSeenAt, d.firstSeenAt),
        lastSeenAt: Math.max(existing.lastSeenAt, d.lastSeenAt),
      });
    } else {
      byDevice.set(d.deviceId, { ...d });
    }
  }
  for (const p of profiles) {
    const existing = byDevice.get(p.deviceId);
    if (existing) {
      if (!existing.userName && p.name) existing.userName = p.name;
      if (!existing.userEmail && p.email) existing.userEmail = p.email;
    } else {
      byDevice.set(p.deviceId, {
        deviceId: p.deviceId,
        userName: p.name,
        userEmail: p.email,
        deviceType: 'mobile',
        deviceModel: 'Appareil enregistré',
        osName: 'Inconnu',
        browserName: 'Inconnu',
        appMode: 'web',
        appVersion: APP_VERSION,
        screenSize: '',
        language: '',
        timezone: '',
        ipAddress: '',
        downloaded: false,
        connectionsCount: 1,
        downloadsCount: 0,
        firstSeenAt: p.updatedAt,
        lastSeenAt: p.updatedAt,
      });
    }
  }
  return Array.from(byDevice.values()).sort((a, b) => b.lastSeenAt - a.lastSeenAt);
}

export function createAdminServiceRouter(): Router {
  const router = express.Router();

  // Keep the consolidated administrative directory automatically synchronized on live signals
  setTelemetrySyncListener((device) => {
    const normalized = normalizeDirectoryInput(device, 'telemetry');
    if (normalized) {
      return upsertAdminDirectoryRecord(normalized).then(() => undefined);
    }
  });

  router.use((_req, _res, next) => {
    recordServiceRequest('admin');
    next();
  });

  // Public auth status endpoint (returns no sensitive data)
  router.get('/auth/status', async (req, res) => {
    const envPasscode = getEnvPasscode();
    const storedHash = await getStoredAdminHash();
    const source: 'env' | 'claimed' | 'none' = envPasscode
      ? 'env'
      : storedHash
        ? 'claimed'
        : 'none';
    const token = extractBearerToken(req);
    const verified = token ? verifySessionToken(token) : { valid: false };
    res.json({
      ok: true,
      configured: source !== 'none',
      needsSetup: source === 'none',
      source,
      authenticated: verified.valid,
    });
  });

  // One-time first-run setup when ADMIN_PASSCODE env var is unset and no hash exists yet
  router.post('/auth/setup', async (req, res) => {
    const envPasscode = getEnvPasscode();
    if (envPasscode) {
      res.status(409).json({
        ok: false,
        error: 'Le mot de passe administrateur est déjà défini par la configuration serveur.',
      });
      return;
    }
    const existingHash = await getStoredAdminHash();
    if (existingHash) {
      res.status(409).json({
        ok: false,
        error: 'Un mot de passe administrateur a déjà été configuré.',
      });
      return;
    }

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
      string,
      unknown
    >;
    const password = typeof body.password === 'string' ? body.password.trim() : '';
    if (password.length < 8 || password.length > 128) {
      res.status(400).json({
        ok: false,
        error: 'Choisissez un mot de passe d’au moins 8 caractères.',
      });
      return;
    }

    const hash = hashPasswordScrypt(password);
    await saveStoredAdminHash(hash);
    const token = signSessionToken();
    res.status(201).json({
      ok: true,
      token,
      expiresInMs: SESSION_TTL_MS,
    });
  });

  router.post('/auth/login', async (req, res) => {
    const ip = sanitizeText(
      String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'unknown').split(',')[0],
      64
    );
    const throttle = checkLoginThrottle(ip);
    if (!throttle.allowed) {
      res.status(429).json({
        ok: false,
        error: `Trop de tentatives. Réessayez dans ${throttle.waitSec} s.`,
      });
      return;
    }

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
      string,
      unknown
    >;
    const password = typeof body.password === 'string' ? body.password.trim() : '';
    if (!password) {
      res.status(400).json({ ok: false, error: 'Mot de passe requis.' });
      return;
    }

    const envPasscode = getEnvPasscode();
    let valid = false;
    if (envPasscode) {
      valid = constantTimeEquals(password, envPasscode);
    } else {
      const storedHash = await getStoredAdminHash();
      if (!storedHash) {
        res.status(409).json({
          ok: false,
          error: 'Configuration initiale requise : définissez votre mot de passe administrateur.',
        });
        return;
      }
      valid = verifyPasswordScrypt(password, storedHash);
    }

    if (!valid) {
      registerLoginFailure(ip);
      res.status(401).json({ ok: false, error: 'Mot de passe administrateur incorrect.' });
      return;
    }

    clearLoginFailures(ip);
    const token = signSessionToken();
    res.json({
      ok: true,
      token,
      expiresInMs: SESSION_TTL_MS,
    });
  });

  router.post('/auth/logout', (req, res) => {
    const token = extractBearerToken(req);
    const verified = verifySessionToken(token);
    if (verified.valid && verified.jti && verified.exp) {
      revokedTokenIds.set(verified.jti, verified.exp);
    }
    res.json({ ok: true });
  });

  // Protected Admin Endpoints
  router.get('/overview', requireAdminAuth, async (_req, res) => {
    const [telemetry, profiles, directory, agencies, stock] = await Promise.all([
      getAllTelemetryForAdmin(),
      fetchStoredProfilesForAdmin(),
      getAdminDirectoryRecords(),
      getAgenciesSummaryForAdmin(),
      getGlobalStockStatsForAdmin(),
    ]);

    const merged = mergeUsers(telemetry.devices, profiles, directory);
    const now = Date.now();
    const dayAgo = now - 24 * 60 * 60 * 1000;

    const totalUsers = merged.filter((u) => Boolean(u.userEmail || u.userName)).length;
    const totalDevices = merged.length;
    const mobileDevices = merged.filter((d) => d.deviceType === 'mobile').length;
    const active24h = merged.filter((d) => d.lastSeenAt >= dayAgo).length;
    const totalConnections = merged.reduce((sum, d) => sum + (d.connectionsCount || 0), 0);
    const totalDownloads = merged.reduce(
      (sum, d) => sum + (d.downloadsCount || (d.downloaded ? 1 : 0)),
      0
    );

    const platformBreakdown: Record<string, number> = {
      Android: 0,
      iOS: 0,
      Desktop: 0,
      'Web Mobile': 0,
    };
    for (const d of merged) {
      if (d.appMode === 'android' || d.osName.toLowerCase().includes('android')) {
        platformBreakdown.Android += 1;
      } else if (d.appMode === 'ios' || d.osName.toLowerCase().includes('ios') || d.osName.toLowerCase().includes('iphone')) {
        platformBreakdown.iOS += 1;
      } else if (d.deviceType === 'desktop') {
        platformBreakdown.Desktop += 1;
      } else {
        platformBreakdown['Web Mobile'] += 1;
      }
    }

    res.json({
      ok: true,
      storage: getStorageMode(),
      kpis: {
        totalUsers,
        totalDevices,
        mobileDevices,
        active24h,
        totalConnections,
        totalDownloads,
        agencyWorkspaces: agencies.totalWorkspaces,
        agencyInvitations: agencies.totalInvitations,
        agencyStockConnected: agencies.workspaces.filter((w) => w.stockAccessEnabled).length,
        stockItems: stock.totalItems,
        stockLowAlerts: stock.lowStockCount + stock.outOfStockCount,
        stockTotalValue: stock.totalValue,
      },
      platformBreakdown,
      dailyActivity: buildDailyConnections(telemetry.events),
      services: getServiceMetricsSnapshot(),
      firewall: getFirewallMetricsSnapshot(),
      versioning: buildVersionManifest(),
      lastSyncAt: getLastAdminSyncMeta().lastSyncAt,
    });
  });

  // Trigger consolidated collection script into admin_directory
  router.post('/sync', requireAdminAuth, async (_req, res) => {
    const report = await runAdminDataCollection();
    res.json(report);
  });

  // Protected batch ingestion endpoint used by scripts/collect-admin-data.ts --sync-api=...
  router.post('/ingest', requireAdminAuth, async (req, res) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
      string,
      unknown
    >;
    const rawItems = Array.isArray(body.items) ? body.items : [];
    if (rawItems.length > 500) {
      res.status(400).json({ ok: false, error: 'Lot trop volumineux (max 500 entrées).' });
      return;
    }
    const items = rawItems.filter(
      (item): item is AdminCollectInputItem => Boolean(item && typeof item === 'object')
    );
    const report = await runAdminDataCollection(items);
    res.status(200).json(report);
  });

  router.get('/users', requireAdminAuth, async (req, res) => {
    const q = sanitizeText(req.query.q, 80).toLowerCase();
    const [telemetry, profiles, directory] = await Promise.all([
      getAllTelemetryForAdmin(),
      fetchStoredProfilesForAdmin(),
      getAdminDirectoryRecords(),
    ]);
    let list = mergeUsers(telemetry.devices, profiles, directory);
    if (q) {
      list = list.filter(
        (u) =>
          u.userName.toLowerCase().includes(q) ||
          u.userEmail.toLowerCase().includes(q) ||
          u.deviceModel.toLowerCase().includes(q) ||
          u.osName.toLowerCase().includes(q)
      );
    }
    res.json({ ok: true, users: list });
  });

  router.get('/devices', requireAdminAuth, async (req, res) => {
    const filterType = sanitizeText(req.query.type, 24);
    const [telemetry, profiles, directory] = await Promise.all([
      getAllTelemetryForAdmin(),
      fetchStoredProfilesForAdmin(),
      getAdminDirectoryRecords(),
    ]);
    let list = mergeUsers(telemetry.devices, profiles, directory);
    if (filterType === 'mobile' || filterType === 'tablet' || filterType === 'desktop') {
      list = list.filter((d) => d.deviceType === filterType);
    }
    res.json({ ok: true, devices: list });
  });

  router.get('/downloads', requireAdminAuth, async (_req, res) => {
    const telemetry = await getAllTelemetryForAdmin();
    const downloadEvents = telemetry.events.filter(
      (e) => e.eventType === 'app_install' || e.eventType === 'app_download'
    );
    const downloadedDevices = telemetry.devices.filter((d) => d.downloaded || d.downloadsCount > 0);
    const byVersion: Record<string, number> = {};
    const byPlatform: Record<string, number> = {};
    for (const d of downloadedDevices) {
      byVersion[d.appVersion] = (byVersion[d.appVersion] || 0) + 1;
      const plat = d.appMode === 'android' ? 'Android' : d.appMode === 'ios' ? 'iOS' : d.osName || 'Web';
      byPlatform[plat] = (byPlatform[plat] || 0) + 1;
    }
    res.json({
      ok: true,
      totalDownloadedDevices: downloadedDevices.length,
      byVersion,
      byPlatform,
      downloads: downloadedDevices,
      events: downloadEvents,
    });
  });

  router.get('/events', requireAdminAuth, async (req, res) => {
    const eventType = sanitizeText(req.query.type, 40);
    const telemetry = await getAllTelemetryForAdmin();
    const events = eventType
      ? telemetry.events.filter((e) => e.eventType === eventType)
      : telemetry.events;
    res.json({ ok: true, events });
  });

  router.get('/services', requireAdminAuth, async (_req, res) => {
    const [agencies, stock] = await Promise.all([
      getAgenciesSummaryForAdmin(),
      getGlobalStockStatsForAdmin(),
    ]);
    res.json({
      ok: true,
      storage: getStorageMode(),
      uptimeSeconds: Math.round(process.uptime()),
      services: getServiceMetricsSnapshot(),
      agenciesSummary: {
        workspaces: agencies.totalWorkspaces,
        invitations: agencies.totalInvitations,
        stockConnected: agencies.workspaces.filter((w) => w.stockAccessEnabled).length,
      },
      stockSummary: stock,
      firewall: getFirewallMetricsSnapshot(),
      versioning: buildVersionManifest(),
    });
  });

  // Protected Agency supervision & stock access management
  router.get('/agencies', requireAdminAuth, async (_req, res) => {
    const [agencies, stockDetails] = await Promise.all([
      getAgenciesSummaryForAdmin(),
      getGlobalStockDetailsForAdmin(),
    ]);
    const stockMap = new Map(stockDetails.workspaces.map((w) => [w.workspaceId, w]));
    const enrichedWorkspaces = agencies.workspaces.map((ws) => {
      const targetId = ws.stockWorkspaceId || ws.ownerDeviceId;
      const stats = stockMap.get(targetId);
      return {
        ...ws,
        stockStats: stats
          ? {
              itemsCount: stats.itemsCount,
              totalUnits: stats.totalUnits,
              totalValue: stats.totalValue,
              lowStockCount: stats.lowStockCount,
              outOfStockCount: stats.outOfStockCount,
            }
          : {
              itemsCount: 0,
              totalUnits: 0,
              totalValue: 0,
              lowStockCount: 0,
              outOfStockCount: 0,
            },
      };
    });

    res.json({
      ok: true,
      storage: getStorageMode(),
      totalWorkspaces: agencies.totalWorkspaces,
      totalInvitations: agencies.totalInvitations,
      connectedToStockCount: agencies.workspaces.filter((w) => w.stockAccessEnabled).length,
      workspaces: enrichedWorkspaces,
      invitations: agencies.invitations,
      stockWorkspaces: stockDetails.workspaces,
    });
  });

  router.patch('/agencies/:id/stock-access', requireAdminAuth, async (req, res) => {
    const id = sanitizeText(req.params.id, 128);
    if (!id || !/^[a-zA-Z0-9_-]{3,128}$/.test(id)) {
      res.status(400).json({ ok: false, error: 'Identifiant agence invalide.' });
      return;
    }

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
      string,
      unknown
    >;
    const patch: {
      stockAccessEnabled?: boolean;
      stockAccessMode?: AgencyStockAccessMode;
      stockWorkspaceId?: string;
    } = {};

    if (typeof body.stockAccessEnabled === 'boolean') {
      patch.stockAccessEnabled = body.stockAccessEnabled;
    }
    if (body.stockAccessMode === 'read' || body.stockAccessMode === 'write') {
      patch.stockAccessMode = body.stockAccessMode;
    }
    if (typeof body.stockWorkspaceId === 'string' && body.stockWorkspaceId.trim()) {
      if (!isValidUuid(body.stockWorkspaceId)) {
        res.status(400).json({ ok: false, error: 'Identifiant d’espace Stock invalide (UUID requis).' });
        return;
      }
      patch.stockWorkspaceId = body.stockWorkspaceId.trim();
    }

    const updated = await updateAgencyStockAccessForAdmin(id, patch);
    if (!updated) {
      res.status(404).json({ ok: false, error: 'Agence introuvable.' });
      return;
    }
    res.json({ ok: true, workspace: updated });
  });

  // Protected Stock service supervision
  router.get('/stock', requireAdminAuth, async (req, res) => {
    const workspaceId = sanitizeText(req.query.workspaceId, 64);
    const q = sanitizeText(req.query.q, 80).toLowerCase();
    const statusFilter = sanitizeText(req.query.status, 24);

    if (workspaceId && !isValidUuid(workspaceId)) {
      res.status(400).json({ ok: false, error: 'Identifiant d’espace Stock invalide.' });
      return;
    }

    const [details, agencies] = await Promise.all([
      getGlobalStockDetailsForAdmin(workspaceId),
      getAgenciesSummaryForAdmin(),
    ]);

    let items = details.items;
    if (statusFilter === 'alerts') {
      items = items.filter(
        (i) => i.quantity <= 0 || (i.minThreshold > 0 && i.quantity <= i.minThreshold)
      );
    } else if (statusFilter === 'out') {
      items = items.filter((i) => i.quantity <= 0);
    } else if (statusFilter === 'low') {
      items = items.filter((i) => i.quantity > 0 && i.minThreshold > 0 && i.quantity <= i.minThreshold);
    }

    if (q) {
      items = items.filter(
        (i) =>
          i.name.toLowerCase().includes(q) ||
          i.sku.toLowerCase().includes(q) ||
          i.category.toLowerCase().includes(q) ||
          i.supplier.toLowerCase().includes(q) ||
          i.location.toLowerCase().includes(q)
      );
    }

    const agencyLabelsByWs = new Map<string, string[]>();
    for (const ag of agencies.workspaces) {
      const ws = ag.stockWorkspaceId || ag.ownerDeviceId;
      const arr = agencyLabelsByWs.get(ws) || [];
      arr.push(ag.name);
      agencyLabelsByWs.set(ws, arr);
    }

    res.json({
      ok: true,
      storage: getStorageMode(),
      summary: details.summary,
      workspaces: details.workspaces.map((w) => ({
        ...w,
        linkedAgencies: agencyLabelsByWs.get(w.workspaceId) || [],
      })),
      items,
      movements: details.movements,
      invoices: details.invoices,
    });
  });

  router.get('/export', requireAdminAuth, async (_req, res) => {
    const [telemetry, profiles, directory] = await Promise.all([
      getAllTelemetryForAdmin(),
      fetchStoredProfilesForAdmin(),
      getAdminDirectoryRecords(),
    ]);
    const list = mergeUsers(telemetry.devices, profiles, directory);
    const headers = [
      'Nom',
      'Email',
      'Appareil / Telephone',
      'Type',
      'OS',
      'Navigateur',
      'Mode',
      'Version',
      'Installe',
      'Connexions',
      'Telechargements',
      'Premiere visite',
      'Derniere connexion',
    ];
    const rows = list.map((d) =>
      [
        d.userName || 'Anonyme',
        d.userEmail || '-',
        d.deviceModel,
        d.deviceType,
        d.osName,
        d.browserName,
        d.appMode,
        d.appVersion,
        d.downloaded ? 'Oui' : 'Non',
        d.connectionsCount,
        d.downloadsCount,
        new Date(d.firstSeenAt).toISOString(),
        new Date(d.lastSeenAt).toISOString(),
      ]
        .map(csvEscape)
        .join(',')
    );
    const csv = [headers.join(','), ...rows].join('\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="nbudget-admin-rapport.csv"');
    res.send(`\uFEFF${csv}`);
  });

  return router;
}
