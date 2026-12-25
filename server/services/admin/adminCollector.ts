import crypto from 'crypto';
import {
  ensureMicroservicesSchema,
  getSharedPostgresPool,
  getStorageMode,
  isValidUuid,
  sanitizeEmail,
  sanitizeNumber,
  sanitizeText,
} from '../shared/storage.ts';
import {
  getAllTelemetryForAdmin,
  TelemetryDeviceRecord,
} from '../telemetry/telemetryService.ts';

export interface AdminDirectoryRecord extends TelemetryDeviceRecord {
  agenciesCount: number;
  source: string;
  syncedAt: number;
}

export interface AdminCollectInputItem {
  deviceId?: string;
  userName?: string;
  userEmail?: string;
  deviceType?: string;
  deviceModel?: string;
  osName?: string;
  browserName?: string;
  appMode?: string;
  appVersion?: string;
  screenSize?: string;
  language?: string;
  timezone?: string;
  ipAddress?: string;
  downloaded?: boolean;
  connectionsCount?: number;
  downloadsCount?: number;
  agenciesCount?: number;
  source?: string;
  firstSeenAt?: number | string;
  lastSeenAt?: number | string;
}

export interface AdminCollectReport {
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

const memoryDirectory = new Map<string, AdminDirectoryRecord>();
let lastSyncAt: number | null = null;
let lastSyncSummary: AdminCollectReport | null = null;

function deriveDeterministicDeviceId(seed: string): string {
  const hash = crypto.createHash('sha256').update(seed).digest('hex');
  return [
    hash.slice(0, 8),
    hash.slice(8, 12),
    `4${hash.slice(13, 16)}`,
    `8${hash.slice(17, 20)}`,
    hash.slice(20, 32),
  ].join('-');
}

function parseTimestamp(value: unknown, fallback: number): number {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
    return value;
  }
  if (typeof value === 'string' && value.trim()) {
    const parsed = new Date(value).getTime();
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  return fallback;
}

function normalizeDeviceType(value: unknown): 'mobile' | 'tablet' | 'desktop' {
  if (value === 'mobile' || value === 'tablet' || value === 'desktop') return value;
  return 'mobile';
}

function normalizeAppMode(value: unknown): 'web' | 'pwa' | 'android' | 'ios' {
  if (value === 'web' || value === 'pwa' || value === 'android' || value === 'ios') return value;
  return 'web';
}

export function normalizeDirectoryInput(
  raw: AdminCollectInputItem,
  defaultSource = 'script'
): AdminDirectoryRecord | null {
  const userName = sanitizeText(raw.userName, 80);
  const userEmail = sanitizeEmail(raw.userEmail);
  const rawId = typeof raw.deviceId === 'string' ? raw.deviceId.trim() : '';

  let deviceId = '';
  if (isValidUuid(rawId)) {
    deviceId = rawId.toLowerCase();
  } else if (userEmail) {
    deviceId = deriveDeterministicDeviceId(`email:${userEmail}`);
  } else if (rawId) {
    deviceId = deriveDeterministicDeviceId(`device:${sanitizeText(rawId, 120)}`);
  } else if (userName) {
    deviceId = deriveDeterministicDeviceId(`user:${userName.toLowerCase()}`);
  } else {
    return null;
  }

  const now = Date.now();
  const deviceType = normalizeDeviceType(raw.deviceType);
  const appMode = normalizeAppMode(raw.appMode);
  const deviceModel = sanitizeText(raw.deviceModel, 120) || 'Appareil inconnu';
  const osName = sanitizeText(raw.osName, 60) || 'Inconnu';
  const browserName = sanitizeText(raw.browserName, 60) || 'Inconnu';
  const appVersion = sanitizeText(raw.appVersion, 32) || '1.0.0';
  const screenSize = sanitizeText(raw.screenSize, 32);
  const language = sanitizeText(raw.language, 24);
  const timezone = sanitizeText(raw.timezone, 64);
  const ipAddress = sanitizeText(raw.ipAddress, 64);
  const source = sanitizeText(raw.source || defaultSource, 64) || defaultSource;
  const downloaded = Boolean(
    raw.downloaded || appMode === 'pwa' || appMode === 'android' || appMode === 'ios'
  );
  const connectionsCount = Math.round(sanitizeNumber(raw.connectionsCount, 0, 0, 1_000_000));
  const downloadsCount = Math.round(sanitizeNumber(raw.downloadsCount, 0, 0, 1_000_000));
  const agenciesCount = Math.round(sanitizeNumber(raw.agenciesCount, 0, 0, 10_000));
  const firstSeenAt = parseTimestamp(raw.firstSeenAt, now);
  const lastSeenAt = Math.max(firstSeenAt, parseTimestamp(raw.lastSeenAt, now));

  return {
    deviceId,
    userName,
    userEmail,
    deviceType,
    deviceModel,
    osName,
    browserName,
    appMode,
    appVersion,
    screenSize,
    language,
    timezone,
    ipAddress,
    downloaded,
    connectionsCount,
    downloadsCount,
    agenciesCount,
    source,
    firstSeenAt,
    lastSeenAt,
    syncedAt: now,
  };
}

function mergeSources(existing: string, incoming: string): string {
  const tokens = new Set(
    `${existing},${incoming}`
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
  );
  return Array.from(tokens).join(',').slice(0, 64);
}

function mergeRecords(
  existing: AdminDirectoryRecord | undefined,
  incoming: AdminDirectoryRecord
): AdminDirectoryRecord {
  if (!existing) return incoming;
  return {
    deviceId: incoming.deviceId,
    userName: incoming.userName || existing.userName,
    userEmail: incoming.userEmail || existing.userEmail,
    deviceType:
      incoming.deviceModel !== 'Appareil inconnu' ? incoming.deviceType : existing.deviceType,
    deviceModel:
      incoming.deviceModel !== 'Appareil inconnu' ? incoming.deviceModel : existing.deviceModel,
    osName: incoming.osName !== 'Inconnu' ? incoming.osName : existing.osName,
    browserName:
      incoming.browserName !== 'Inconnu' ? incoming.browserName : existing.browserName,
    appMode: incoming.appMode !== 'web' ? incoming.appMode : existing.appMode,
    appVersion: incoming.appVersion || existing.appVersion,
    screenSize: incoming.screenSize || existing.screenSize,
    language: incoming.language || existing.language,
    timezone: incoming.timezone || existing.timezone,
    ipAddress: incoming.ipAddress || existing.ipAddress,
    downloaded: Boolean(existing.downloaded || incoming.downloaded),
    connectionsCount: Math.max(existing.connectionsCount, incoming.connectionsCount),
    downloadsCount: Math.max(existing.downloadsCount, incoming.downloadsCount),
    agenciesCount: Math.max(existing.agenciesCount, incoming.agenciesCount),
    source: mergeSources(existing.source, incoming.source),
    firstSeenAt: Math.min(existing.firstSeenAt, incoming.firstSeenAt),
    lastSeenAt: Math.max(existing.lastSeenAt, incoming.lastSeenAt),
    syncedAt: Date.now(),
  };
}

function mapDirectoryRow(r: Record<string, unknown>): AdminDirectoryRecord {
  return {
    deviceId: String(r.device_id),
    userName: String(r.user_name || ''),
    userEmail: String(r.user_email || ''),
    deviceType: normalizeDeviceType(r.device_type),
    deviceModel: String(r.device_model || 'Appareil inconnu'),
    osName: String(r.os_name || 'Inconnu'),
    browserName: String(r.browser_name || 'Inconnu'),
    appMode: normalizeAppMode(r.app_mode),
    appVersion: String(r.app_version || '1.0.0'),
    screenSize: String(r.screen_size || ''),
    language: String(r.language || ''),
    timezone: String(r.timezone || ''),
    ipAddress: String(r.ip_address || ''),
    downloaded: Boolean(r.downloaded),
    connectionsCount: Number(r.connections_count) || 0,
    downloadsCount: Number(r.downloads_count) || 0,
    agenciesCount: Number(r.agencies_count) || 0,
    source: String(r.source || 'telemetry'),
    firstSeenAt: new Date(String(r.first_seen_at)).getTime(),
    lastSeenAt: new Date(String(r.last_seen_at)).getTime(),
    syncedAt: new Date(String(r.synced_at || r.last_seen_at)).getTime(),
  };
}

export async function upsertAdminDirectoryRecord(
  record: AdminDirectoryRecord
): Promise<AdminDirectoryRecord> {
  const prevMem = memoryDirectory.get(record.deviceId);
  const mergedMem = mergeRecords(prevMem, record);
  memoryDirectory.set(record.deviceId, mergedMem);

  const pool = getSharedPostgresPool();
  if (pool) {
    try {
      await ensureMicroservicesSchema(pool);
      const res = await pool.query(
        `
          INSERT INTO admin_directory (
            device_id, user_name, user_email, device_type, device_model, os_name, browser_name,
            app_mode, app_version, screen_size, language, timezone, ip_address,
            downloaded, connections_count, downloads_count, agencies_count, source,
            first_seen_at, last_seen_at, synced_at
          )
          VALUES (
            $1,$2,$3,$4,$5,$6,$7,
            $8,$9,$10,$11,$12,$13,
            $14,$15,$16,$17,$18,
            TO_TIMESTAMP($19 / 1000.0), TO_TIMESTAMP($20 / 1000.0), NOW()
          )
          ON CONFLICT (device_id) DO UPDATE SET
            user_name = CASE WHEN EXCLUDED.user_name <> '' THEN EXCLUDED.user_name ELSE admin_directory.user_name END,
            user_email = CASE WHEN EXCLUDED.user_email <> '' THEN EXCLUDED.user_email ELSE admin_directory.user_email END,
            device_type = CASE WHEN EXCLUDED.device_model <> 'Appareil inconnu' THEN EXCLUDED.device_type ELSE admin_directory.device_type END,
            device_model = CASE WHEN EXCLUDED.device_model <> 'Appareil inconnu' THEN EXCLUDED.device_model ELSE admin_directory.device_model END,
            os_name = CASE WHEN EXCLUDED.os_name <> 'Inconnu' THEN EXCLUDED.os_name ELSE admin_directory.os_name END,
            browser_name = CASE WHEN EXCLUDED.browser_name <> 'Inconnu' THEN EXCLUDED.browser_name ELSE admin_directory.browser_name END,
            app_mode = CASE WHEN EXCLUDED.app_mode <> 'web' THEN EXCLUDED.app_mode ELSE admin_directory.app_mode END,
            app_version = CASE WHEN EXCLUDED.app_version <> '' THEN EXCLUDED.app_version ELSE admin_directory.app_version END,
            screen_size = CASE WHEN EXCLUDED.screen_size <> '' THEN EXCLUDED.screen_size ELSE admin_directory.screen_size END,
            language = CASE WHEN EXCLUDED.language <> '' THEN EXCLUDED.language ELSE admin_directory.language END,
            timezone = CASE WHEN EXCLUDED.timezone <> '' THEN EXCLUDED.timezone ELSE admin_directory.timezone END,
            ip_address = CASE WHEN EXCLUDED.ip_address <> '' THEN EXCLUDED.ip_address ELSE admin_directory.ip_address END,
            downloaded = admin_directory.downloaded OR EXCLUDED.downloaded,
            connections_count = GREATEST(admin_directory.connections_count, EXCLUDED.connections_count),
            downloads_count = GREATEST(admin_directory.downloads_count, EXCLUDED.downloads_count),
            agencies_count = GREATEST(admin_directory.agencies_count, EXCLUDED.agencies_count),
            source = CASE
              WHEN POSITION(EXCLUDED.source IN admin_directory.source) > 0 THEN admin_directory.source
              WHEN admin_directory.source = '' THEN EXCLUDED.source
              ELSE LEFT(admin_directory.source || ',' || EXCLUDED.source, 64)
            END,
            first_seen_at = LEAST(admin_directory.first_seen_at, EXCLUDED.first_seen_at),
            last_seen_at = GREATEST(admin_directory.last_seen_at, EXCLUDED.last_seen_at),
            synced_at = NOW()
          RETURNING *;
        `,
        [
          record.deviceId,
          record.userName,
          record.userEmail,
          record.deviceType,
          record.deviceModel,
          record.osName,
          record.browserName,
          record.appMode,
          record.appVersion,
          record.screenSize,
          record.language,
          record.timezone,
          record.ipAddress,
          record.downloaded,
          record.connectionsCount,
          record.downloadsCount,
          record.agenciesCount,
          record.source,
          record.firstSeenAt,
          record.lastSeenAt,
        ]
      );
      if (res.rows[0]) {
        const mapped = mapDirectoryRow(res.rows[0] as Record<string, unknown>);
        memoryDirectory.set(mapped.deviceId, mapped);
        return mapped;
      }
    } catch {
      // keep memoryDirectory fallback
    }
  }

  return mergedMem;
}

export async function getAdminDirectoryRecords(): Promise<AdminDirectoryRecord[]> {
  const pool = getSharedPostgresPool();
  if (pool) {
    try {
      await ensureMicroservicesSchema(pool);
      const res = await pool.query(
        `SELECT * FROM admin_directory ORDER BY last_seen_at DESC LIMIT 1000;`
      );
      return res.rows.map((r) => mapDirectoryRow(r as Record<string, unknown>));
    } catch {
      // fall through to memory
    }
  }
  return Array.from(memoryDirectory.values()).sort((a, b) => b.lastSeenAt - a.lastSeenAt);
}

export function getLastAdminSyncMeta(): {
  lastSyncAt: number | null;
  summary: AdminCollectReport | null;
} {
  return { lastSyncAt, summary: lastSyncSummary };
}

/**
 * Collects all known devices, usernames, emails, and activity from:
 * - telemetry_devices (connections, phone models, OS, browsers, app mode, downloads)
 * - user_profiles (name & email per device)
 * - agency_workspaces & agency_invitations (owner emails, invited member emails, workspace counts)
 * - optional external batch items (from CLI script JSON import or API sync)
 * and persists the consolidated registry into `admin_directory`.
 */
export async function runAdminDataCollection(
  extraItems: AdminCollectInputItem[] = []
): Promise<AdminCollectReport> {
  const merged = new Map<string, AdminDirectoryRecord>();
  const sourceCounts: Record<string, number> = {};

  const pushRecord = (item: AdminCollectInputItem, source: string) => {
    const normalized = normalizeDirectoryInput({ ...item, source }, source);
    if (!normalized) return;
    sourceCounts[source] = (sourceCounts[source] || 0) + 1;
    merged.set(normalized.deviceId, mergeRecords(merged.get(normalized.deviceId), normalized));
  };

  // 1. Collect live telemetry devices (also works in memory mode)
  const telemetry = await getAllTelemetryForAdmin();
  for (const dev of telemetry.devices) {
    pushRecord(
      {
        ...dev,
        agenciesCount: 0,
      },
      'telemetry'
    );
  }

  // 2. Collect PostgreSQL tables if configured (user_profiles, agency_workspaces, agency_invitations)
  const pool = getSharedPostgresPool();
  if (pool) {
    try {
      await ensureMicroservicesSchema(pool);

      const [profilesRes, agenciesRes, invitesRes] = await Promise.all([
        pool.query<{
          device_id: string;
          name: string;
          email: string;
          created_at: Date | string;
          updated_at: Date | string;
        }>(
          `SELECT device_id, name, email, created_at, updated_at FROM user_profiles ORDER BY updated_at DESC LIMIT 1000;`
        ),
        pool.query<{
          owner_device_id: string;
          owner_email: string;
          updated_at: Date | string;
        }>(
          `SELECT owner_device_id, owner_email, updated_at FROM agency_workspaces ORDER BY updated_at DESC LIMIT 1000;`
        ),
        pool.query<{
          email: string;
          created_at: Date | string;
        }>(
          `SELECT email, created_at FROM agency_invitations ORDER BY created_at DESC LIMIT 1000;`
        ),
      ]);

      for (const row of profilesRes.rows) {
        pushRecord(
          {
            deviceId: row.device_id,
            userName: row.name,
            userEmail: row.email,
            connectionsCount: 1,
            firstSeenAt: new Date(row.created_at).getTime(),
            lastSeenAt: new Date(row.updated_at).getTime(),
          },
          'profile'
        );
      }

      const agencyCountByDevice = new Map<string, number>();
      for (const row of agenciesRes.rows) {
        const count = (agencyCountByDevice.get(row.owner_device_id) || 0) + 1;
        agencyCountByDevice.set(row.owner_device_id, count);
        pushRecord(
          {
            deviceId: row.owner_device_id,
            userEmail: row.owner_email,
            agenciesCount: count,
            lastSeenAt: new Date(row.updated_at).getTime(),
          },
          'agencies'
        );
      }

      for (const row of invitesRes.rows) {
        if (!row.email) continue;
        pushRecord(
          {
            userEmail: row.email,
            deviceModel: 'Membre invité (Agence)',
            firstSeenAt: new Date(row.created_at).getTime(),
            lastSeenAt: new Date(row.created_at).getTime(),
          },
          'agency_invite'
        );
      }
    } catch {
      // keep telemetry + extra items
    }
  }

  // 3. Collect any external items passed by CLI script / JSON import / ingest API
  for (const raw of extraItems) {
    pushRecord(raw, sanitizeText(raw.source || 'script_import', 64) || 'script_import');
  }

  // 4. Persist every consolidated record into the administrative database
  const persisted: AdminDirectoryRecord[] = [];
  for (const rec of merged.values()) {
    persisted.push(await upsertAdminDirectoryRecord(rec));
  }

  const syncedAt = Date.now();
  const report: AdminCollectReport = {
    ok: true,
    storage: getStorageMode(),
    collectedCount: merged.size,
    upsertedCount: persisted.length,
    namedUsersCount: persisted.filter((r) => Boolean(r.userName)).length,
    emailsCount: persisted.filter((r) => Boolean(r.userEmail)).length,
    mobileDevicesCount: persisted.filter((r) => r.deviceType === 'mobile').length,
    downloadedDevicesCount: persisted.filter((r) => r.downloaded || r.downloadsCount > 0).length,
    sources: sourceCounts,
    syncedAt,
  };

  lastSyncAt = syncedAt;
  lastSyncSummary = report;
  return report;
}
