import crypto from 'crypto';
import express, { Request, Router } from 'express';
import { APP_VERSION } from '../../../shared/version.ts';
import {
  ensureMicroservicesSchema,
  getSharedPostgresPool,
  getStorageMode,
  isValidUuid,
  recordServiceRequest,
  sanitizeEmail,
  sanitizeText,
} from '../shared/storage.ts';

export type TelemetryEventType =
  | 'session_start'
  | 'login_profile'
  | 'app_install'
  | 'app_download'
  | 'service_open'
  | 'agency_sync'
  | 'stock_update'
  | 'report_export';

export interface TelemetryDeviceRecord {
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

export interface TelemetryEventRecord {
  id: string;
  deviceId: string;
  eventType: TelemetryEventType;
  serviceName: string;
  userName: string;
  userEmail: string;
  deviceModel: string;
  platform: string;
  appVersion: string;
  detail: string;
  createdAt: number;
}

const ALLOWED_EVENTS: ReadonlySet<string> = new Set([
  'session_start',
  'login_profile',
  'app_install',
  'app_download',
  'service_open',
  'agency_sync',
  'stock_update',
  'report_export',
]);

const memoryDevices = new Map<string, TelemetryDeviceRecord>();
const memoryEvents: TelemetryEventRecord[] = [];
const rateBucket = new Map<string, { count: number; resetAt: number }>();

type TelemetrySyncListener = (device: TelemetryDeviceRecord) => void | Promise<void>;
let telemetrySyncListener: TelemetrySyncListener | null = null;

export function setTelemetrySyncListener(listener: TelemetrySyncListener | null): void {
  telemetrySyncListener = listener;
}

function checkIngestRateLimit(key: string): boolean {
  const now = Date.now();
  const existing = rateBucket.get(key);
  if (!existing || now > existing.resetAt) {
    rateBucket.set(key, { count: 1, resetAt: now + 60_000 });
    return true;
  }
  if (existing.count >= 60) {
    return false;
  }
  existing.count += 1;
  return true;
}

function getClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  const raw =
    typeof forwarded === 'string'
      ? forwarded.split(',')[0].trim()
      : Array.isArray(forwarded) && forwarded.length > 0
        ? forwarded[0].trim()
        : req.socket.remoteAddress || '';
  return sanitizeText(raw.replace(/^::ffff:/, ''), 64);
}

function mapDeviceRow(r: Record<string, unknown>): TelemetryDeviceRecord {
  const rawType = String(r.device_type);
  const deviceType: 'mobile' | 'tablet' | 'desktop' =
    rawType === 'mobile' || rawType === 'tablet' || rawType === 'desktop' ? rawType : 'mobile';
  const rawMode = String(r.app_mode);
  const appMode: 'web' | 'pwa' | 'android' | 'ios' =
    rawMode === 'web' || rawMode === 'pwa' || rawMode === 'android' || rawMode === 'ios'
      ? rawMode
      : 'web';
  return {
    deviceId: String(r.device_id),
    userName: String(r.user_name || ''),
    userEmail: String(r.user_email || ''),
    deviceType,
    deviceModel: String(r.device_model || 'Appareil inconnu'),
    osName: String(r.os_name || 'Inconnu'),
    browserName: String(r.browser_name || 'Inconnu'),
    appMode,
    appVersion: String(r.app_version || APP_VERSION),
    screenSize: String(r.screen_size || ''),
    language: String(r.language || ''),
    timezone: String(r.timezone || ''),
    ipAddress: String(r.ip_address || ''),
    downloaded: Boolean(r.downloaded),
    connectionsCount: Number(r.connections_count) || 0,
    downloadsCount: Number(r.downloads_count) || 0,
    firstSeenAt: new Date(String(r.first_seen_at)).getTime(),
    lastSeenAt: new Date(String(r.last_seen_at)).getTime(),
  };
}

function mapEventRow(r: Record<string, unknown>): TelemetryEventRecord {
  const rawType = String(r.event_type);
  const eventType: TelemetryEventType = ALLOWED_EVENTS.has(rawType)
    ? (rawType as TelemetryEventType)
    : 'session_start';
  return {
    id: String(r.id),
    deviceId: String(r.device_id),
    eventType,
    serviceName: String(r.service_name || 'core'),
    userName: String(r.user_name || ''),
    userEmail: String(r.user_email || ''),
    deviceModel: String(r.device_model || ''),
    platform: String(r.platform || ''),
    appVersion: String(r.app_version || APP_VERSION),
    detail: String(r.detail || ''),
    createdAt: new Date(String(r.created_at)).getTime(),
  };
}

export async function recordTelemetrySignal(input: {
  deviceId: string;
  eventType: TelemetryEventType;
  serviceName?: string;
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
  detail?: string;
}): Promise<void> {
  const deviceId = input.deviceId.trim();
  const userName = sanitizeText(input.userName, 80);
  const userEmail = sanitizeEmail(input.userEmail);
  const deviceType: 'mobile' | 'tablet' | 'desktop' =
    input.deviceType === 'mobile' || input.deviceType === 'tablet' || input.deviceType === 'desktop'
      ? input.deviceType
      : 'mobile';
  const deviceModel = sanitizeText(input.deviceModel, 120) || 'Appareil inconnu';
  const osName = sanitizeText(input.osName, 60) || 'Inconnu';
  const browserName = sanitizeText(input.browserName, 60) || 'Inconnu';
  const appMode: 'web' | 'pwa' | 'android' | 'ios' =
    input.appMode === 'web' ||
    input.appMode === 'pwa' ||
    input.appMode === 'android' ||
    input.appMode === 'ios'
      ? input.appMode
      : 'web';
  const appVersion = sanitizeText(input.appVersion, 32) || APP_VERSION;
  const screenSize = sanitizeText(input.screenSize, 32);
  const language = sanitizeText(input.language, 24);
  const timezone = sanitizeText(input.timezone, 64);
  const ipAddress = sanitizeText(input.ipAddress, 64);
  const serviceName = sanitizeText(input.serviceName || 'core', 40) || 'core';
  const detail = sanitizeText(input.detail, 200);

  const isConnection =
    input.eventType === 'session_start' || input.eventType === 'login_profile';
  const isDownload =
    input.eventType === 'app_install' || input.eventType === 'app_download';
  const platformLabel = appMode === 'android' ? 'Android' : appMode === 'ios' ? 'iOS' : osName;
  const eventId = crypto.randomUUID();

  const pool = getSharedPostgresPool();
  if (pool) {
    try {
      await ensureMicroservicesSchema(pool);
      await pool.query(
        `
          INSERT INTO telemetry_devices (
            device_id, user_name, user_email, device_type, device_model, os_name, browser_name,
            app_mode, app_version, screen_size, language, timezone, ip_address,
            downloaded, connections_count, downloads_count, first_seen_at, last_seen_at
          )
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,NOW(),NOW())
          ON CONFLICT (device_id) DO UPDATE SET
            user_name = CASE WHEN EXCLUDED.user_name <> '' THEN EXCLUDED.user_name ELSE telemetry_devices.user_name END,
            user_email = CASE WHEN EXCLUDED.user_email <> '' THEN EXCLUDED.user_email ELSE telemetry_devices.user_email END,
            device_type = EXCLUDED.device_type,
            device_model = CASE WHEN EXCLUDED.device_model <> 'Appareil inconnu' THEN EXCLUDED.device_model ELSE telemetry_devices.device_model END,
            os_name = CASE WHEN EXCLUDED.os_name <> 'Inconnu' THEN EXCLUDED.os_name ELSE telemetry_devices.os_name END,
            browser_name = CASE WHEN EXCLUDED.browser_name <> 'Inconnu' THEN EXCLUDED.browser_name ELSE telemetry_devices.browser_name END,
            app_mode = EXCLUDED.app_mode,
            app_version = EXCLUDED.app_version,
            screen_size = CASE WHEN EXCLUDED.screen_size <> '' THEN EXCLUDED.screen_size ELSE telemetry_devices.screen_size END,
            language = CASE WHEN EXCLUDED.language <> '' THEN EXCLUDED.language ELSE telemetry_devices.language END,
            timezone = CASE WHEN EXCLUDED.timezone <> '' THEN EXCLUDED.timezone ELSE telemetry_devices.timezone END,
            ip_address = CASE WHEN EXCLUDED.ip_address <> '' THEN EXCLUDED.ip_address ELSE telemetry_devices.ip_address END,
            downloaded = telemetry_devices.downloaded OR EXCLUDED.downloaded,
            connections_count = telemetry_devices.connections_count + $15,
            downloads_count = telemetry_devices.downloads_count + $16,
            last_seen_at = NOW();
        `,
        [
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
          isDownload || appMode === 'pwa' || appMode === 'android' || appMode === 'ios',
          isConnection ? 1 : 0,
          isDownload ? 1 : 0,
        ]
      );

      await pool.query(
        `
          INSERT INTO telemetry_events (
            id, device_id, event_type, service_name, user_name, user_email,
            device_model, platform, app_version, detail
          )
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10);
        `,
        [
          eventId,
          deviceId,
          input.eventType,
          serviceName,
          userName,
          userEmail,
          deviceModel,
          platformLabel,
          appVersion,
          detail,
        ]
      );
      if (telemetrySyncListener) {
        void Promise.resolve(
          telemetrySyncListener({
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
            downloaded:
              isDownload || appMode === 'pwa' || appMode === 'android' || appMode === 'ios',
            connectionsCount: isConnection ? 1 : 0,
            downloadsCount: isDownload ? 1 : 0,
            firstSeenAt: Date.now(),
            lastSeenAt: Date.now(),
          })
        ).catch(() => undefined);
      }
      return;
    } catch {
      // fall through to memory store
    }
  }

  const now = Date.now();
  const prev = memoryDevices.get(deviceId);
  const nextDevice: TelemetryDeviceRecord = {
    deviceId,
    userName: userName || prev?.userName || '',
    userEmail: userEmail || prev?.userEmail || '',
    deviceType,
    deviceModel: deviceModel !== 'Appareil inconnu' ? deviceModel : prev?.deviceModel || 'Appareil inconnu',
    osName: osName !== 'Inconnu' ? osName : prev?.osName || 'Inconnu',
    browserName: browserName !== 'Inconnu' ? browserName : prev?.browserName || 'Inconnu',
    appMode,
    appVersion,
    screenSize: screenSize || prev?.screenSize || '',
    language: language || prev?.language || '',
    timezone: timezone || prev?.timezone || '',
    ipAddress: ipAddress || prev?.ipAddress || '',
    downloaded: Boolean(
      prev?.downloaded || isDownload || appMode === 'pwa' || appMode === 'android' || appMode === 'ios'
    ),
    connectionsCount: (prev?.connectionsCount || 0) + (isConnection ? 1 : 0),
    downloadsCount: (prev?.downloadsCount || 0) + (isDownload ? 1 : 0),
    firstSeenAt: prev?.firstSeenAt || now,
    lastSeenAt: now,
  };
  memoryDevices.set(deviceId, nextDevice);

  memoryEvents.unshift({
    id: eventId,
    deviceId,
    eventType: input.eventType,
    serviceName,
    userName: nextDevice.userName,
    userEmail: nextDevice.userEmail,
    deviceModel: nextDevice.deviceModel,
    platform: platformLabel,
    appVersion,
    detail,
    createdAt: now,
  });
  if (memoryEvents.length > 2000) {
    memoryEvents.length = 2000;
  }

  if (telemetrySyncListener) {
    void Promise.resolve(telemetrySyncListener(nextDevice)).catch(() => undefined);
  }
}

export async function getAllTelemetryForAdmin(): Promise<{
  devices: TelemetryDeviceRecord[];
  events: TelemetryEventRecord[];
}> {
  const pool = getSharedPostgresPool();
  if (pool) {
    try {
      await ensureMicroservicesSchema(pool);
      const [devRes, evtRes] = await Promise.all([
        pool.query(`SELECT * FROM telemetry_devices ORDER BY last_seen_at DESC LIMIT 500;`),
        pool.query(`SELECT * FROM telemetry_events ORDER BY created_at DESC LIMIT 500;`),
      ]);
      return {
        devices: devRes.rows.map((r) => mapDeviceRow(r as Record<string, unknown>)),
        events: evtRes.rows.map((r) => mapEventRow(r as Record<string, unknown>)),
      };
    } catch {
      // fall through to memory
    }
  }
  return {
    devices: Array.from(memoryDevices.values()).sort((a, b) => b.lastSeenAt - a.lastSeenAt),
    events: memoryEvents.slice(0, 500),
  };
}

export function createTelemetryServiceRouter(): Router {
  const router = express.Router();

  router.use((_req, _res, next) => {
    recordServiceRequest('telemetry');
    next();
  });

  router.get('/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'telemetry',
      storage: getStorageMode(),
    });
  });

  router.post('/events', async (req, res) => {
    const ip = getClientIp(req);
    if (!checkIngestRateLimit(ip || 'unknown')) {
      res.status(429).json({ ok: false, error: 'Trop de requêtes.' });
      return;
    }

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
      string,
      unknown
    >;
    const deviceId = body.deviceId;
    const rawEvent = typeof body.eventType === 'string' ? body.eventType.trim() : '';

    if (!isValidUuid(deviceId) || !ALLOWED_EVENTS.has(rawEvent)) {
      res.status(400).json({ ok: false, error: 'Événement invalide.' });
      return;
    }

    await recordTelemetrySignal({
      deviceId,
      eventType: rawEvent as TelemetryEventType,
      serviceName: typeof body.serviceName === 'string' ? body.serviceName : 'core',
      userName: typeof body.userName === 'string' ? body.userName : '',
      userEmail: typeof body.userEmail === 'string' ? body.userEmail : '',
      deviceType: typeof body.deviceType === 'string' ? body.deviceType : 'mobile',
      deviceModel: typeof body.deviceModel === 'string' ? body.deviceModel : '',
      osName: typeof body.osName === 'string' ? body.osName : '',
      browserName: typeof body.browserName === 'string' ? body.browserName : '',
      appMode: typeof body.appMode === 'string' ? body.appMode : 'web',
      appVersion: typeof body.appVersion === 'string' ? body.appVersion : APP_VERSION,
      screenSize: typeof body.screenSize === 'string' ? body.screenSize : '',
      language: typeof body.language === 'string' ? body.language : '',
      timezone: typeof body.timezone === 'string' ? body.timezone : '',
      ipAddress: ip,
      detail: typeof body.detail === 'string' ? body.detail : '',
    });

    res.status(202).json({ ok: true });
  });

  return router;
}
