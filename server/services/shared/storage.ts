import { Pool, PoolConfig } from 'pg';

export interface MicroserviceMetric {
  id: string;
  name: string;
  prefix: string;
  description: string;
  status: 'online';
  requestCount: number;
  lastActivityAt: number | null;
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

let sharedPool: Pool | null = null;
let sharedSchemaPromise: Promise<void> | null = null;

const serviceMetrics: Record<string, MicroserviceMetric> = {
  profile: {
    id: 'profile',
    name: 'Profil & Identité',
    prefix: '/api/profile',
    description: 'Gestion des profils utilisateurs (nom & e-mail) et synchronisation.',
    status: 'online',
    requestCount: 0,
    lastActivityAt: null,
  },
  agencies: {
    id: 'agencies',
    name: 'Agences',
    prefix: '/api/services/agencies',
    description: 'Espaces collaboratifs partagés, membres et invitations d’équipe isolés.',
    status: 'online',
    requestCount: 0,
    lastActivityAt: null,
  },
  stock: {
    id: 'stock',
    name: 'Gestion de Stock',
    prefix: '/api/services/stock',
    description: 'Catalogue produits, quantités, seuils d’alerte et mouvements d’inventaire.',
    status: 'online',
    requestCount: 0,
    lastActivityAt: null,
  },
  telemetry: {
    id: 'telemetry',
    name: 'Télémétrie & Appareils',
    prefix: '/api/services/telemetry',
    description: 'Collecte des connexions, téléchargements, modèles de téléphones et usage.',
    status: 'online',
    requestCount: 0,
    lastActivityAt: null,
  },
  admin: {
    id: 'admin',
    name: 'Administration',
    prefix: '/api/services/admin',
    description: 'Console sécurisée, supervision des microservices et exports de contrôle.',
    status: 'online',
    requestCount: 0,
    lastActivityAt: null,
  },
};

export function recordServiceRequest(serviceId: keyof typeof serviceMetrics): void {
  const entry = serviceMetrics[serviceId];
  if (!entry) return;
  entry.requestCount += 1;
  entry.lastActivityAt = Date.now();
}

export function getServiceMetricsSnapshot(): MicroserviceMetric[] {
  return Object.values(serviceMetrics).map((item) => ({ ...item }));
}

export function isValidUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_RE.test(value.trim());
}

export function sanitizeText(value: unknown, maxLen = 120): string {
  if (typeof value !== 'string') return '';
  let cleaned = '';
  for (let i = 0; i < value.length && cleaned.length < maxLen; i++) {
    const code = value.charCodeAt(i);
    if (code >= 32 && code !== 127) {
      cleaned += value[i];
    }
  }
  return cleaned.trim();
}

export function sanitizeEmail(value: unknown): string {
  if (typeof value !== 'string') return '';
  const trimmed = sanitizeText(value, 160).toLowerCase();
  if (trimmed.length < 5 || trimmed.length > 160) return '';
  const atIndex = trimmed.indexOf('@');
  if (atIndex <= 0 || atIndex !== trimmed.lastIndexOf('@')) return '';
  const local = trimmed.slice(0, atIndex);
  const domain = trimmed.slice(atIndex + 1);
  if (!local || !domain || local.includes(' ') || domain.includes(' ')) return '';
  const dotIndex = domain.lastIndexOf('.');
  if (dotIndex <= 0 || dotIndex >= domain.length - 2) return '';
  if (domain.startsWith('.') || domain.endsWith('.')) return '';
  return trimmed;
}

export function sanitizeNumber(value: unknown, fallback = 0, min = -1e12, max = 1e12): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

export function isPostgresConfigured(): boolean {
  if (process.env.DATABASE_URL && process.env.DATABASE_URL.trim().length > 0) {
    return true;
  }
  return Boolean(
    process.env.PGHOST?.trim() &&
      process.env.PGUSER?.trim() &&
      process.env.PGDATABASE?.trim()
  );
}

function resolveSslConfig(): PoolConfig['ssl'] {
  const mode = (process.env.PGSSLMODE || '').trim().toLowerCase();
  if (mode === 'disable') return false;
  if (mode === 'verify-full' || mode === 'verify-ca') {
    return { rejectUnauthorized: true };
  }
  if (mode === 'require' || mode === 'prefer') {
    return { rejectUnauthorized: false };
  }

  const host = (process.env.PGHOST || '').trim().toLowerCase();
  const url = (process.env.DATABASE_URL || '').trim().toLowerCase();
  const isLocal =
    host === 'localhost' ||
    host === '127.0.0.1' ||
    url.includes('@localhost') ||
    url.includes('@127.0.0.1');

  if (isLocal) return false;
  return { rejectUnauthorized: false };
}

export function getSharedPostgresPool(): Pool | null {
  if (!isPostgresConfigured()) return null;
  if (sharedPool) return sharedPool;

  const ssl = resolveSslConfig();
  const connectionString = process.env.DATABASE_URL?.trim();

  if (connectionString) {
    sharedPool = new Pool({
      connectionString,
      ssl,
      max: 8,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 8_000,
    });
  } else {
    sharedPool = new Pool({
      host: process.env.PGHOST?.trim(),
      port: process.env.PGPORT ? Number(process.env.PGPORT) : 5432,
      user: process.env.PGUSER?.trim(),
      password: process.env.PGPASSWORD,
      database: process.env.PGDATABASE?.trim(),
      ssl,
      max: 8,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 8_000,
    });
  }

  return sharedPool;
}

export async function ensureMicroservicesSchema(dbPool: Pool): Promise<void> {
  if (!sharedSchemaPromise) {
    sharedSchemaPromise = (async () => {
      await dbPool.query(`
        CREATE TABLE IF NOT EXISTS user_profiles (
          device_id VARCHAR(64) PRIMARY KEY,
          name VARCHAR(80) NOT NULL DEFAULT '',
          email VARCHAR(160) NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);
      await dbPool.query(`
        CREATE TABLE IF NOT EXISTS agency_workspaces (
          id VARCHAR(128) PRIMARY KEY,
          owner_device_id VARCHAR(64) NOT NULL,
          name VARCHAR(120) NOT NULL,
          currency VARCHAR(10) NOT NULL DEFAULT 'EUR',
          owner_email VARCHAR(160) NOT NULL DEFAULT '',
          member_count INTEGER NOT NULL DEFAULT 1,
          project_count INTEGER NOT NULL DEFAULT 0,
          stock_access_enabled BOOLEAN NOT NULL DEFAULT TRUE,
          stock_access_mode VARCHAR(16) NOT NULL DEFAULT 'write',
          stock_workspace_id VARCHAR(64) NOT NULL DEFAULT '',
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);
      await dbPool.query(`
        ALTER TABLE agency_workspaces
          ADD COLUMN IF NOT EXISTS stock_access_enabled BOOLEAN NOT NULL DEFAULT TRUE,
          ADD COLUMN IF NOT EXISTS stock_access_mode VARCHAR(16) NOT NULL DEFAULT 'write',
          ADD COLUMN IF NOT EXISTS stock_workspace_id VARCHAR(64) NOT NULL DEFAULT '';
      `);
      await dbPool.query(`
        CREATE TABLE IF NOT EXISTS agency_invitations (
          id VARCHAR(64) PRIMARY KEY,
          workspace_id VARCHAR(128) NOT NULL,
          workspace_name VARCHAR(120) NOT NULL,
          email VARCHAR(160) NOT NULL,
          role VARCHAR(32) NOT NULL DEFAULT 'member',
          invited_by_device_id VARCHAR(64) NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);
      await dbPool.query(`
        CREATE TABLE IF NOT EXISTS stock_items (
          id VARCHAR(64) PRIMARY KEY,
          workspace_id VARCHAR(64) NOT NULL,
          sku VARCHAR(48) NOT NULL DEFAULT '',
          name VARCHAR(120) NOT NULL,
          category VARCHAR(60) NOT NULL DEFAULT 'Général',
          quantity NUMERIC(14, 2) NOT NULL DEFAULT 0,
          min_threshold NUMERIC(14, 2) NOT NULL DEFAULT 0,
          unit VARCHAR(24) NOT NULL DEFAULT 'unité',
          unit_price NUMERIC(14, 2) NOT NULL DEFAULT 0,
          tax_rate NUMERIC(5, 2) NOT NULL DEFAULT 0,
          image_data_url TEXT NOT NULL DEFAULT '',
          supplier VARCHAR(100) NOT NULL DEFAULT '',
          location VARCHAR(100) NOT NULL DEFAULT '',
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);
      await dbPool.query(`
        ALTER TABLE stock_items
          ADD COLUMN IF NOT EXISTS tax_rate NUMERIC(5, 2) NOT NULL DEFAULT 0,
          ADD COLUMN IF NOT EXISTS image_data_url TEXT NOT NULL DEFAULT '';
      `);
      await dbPool.query(`
        CREATE TABLE IF NOT EXISTS stock_movements (
          id VARCHAR(64) PRIMARY KEY,
          workspace_id VARCHAR(64) NOT NULL,
          item_id VARCHAR(64) NOT NULL,
          item_name VARCHAR(120) NOT NULL,
          type VARCHAR(24) NOT NULL,
          quantity NUMERIC(14, 2) NOT NULL,
          previous_qty NUMERIC(14, 2) NOT NULL,
          new_qty NUMERIC(14, 2) NOT NULL,
          reason VARCHAR(160) NOT NULL DEFAULT '',
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);
      await dbPool.query(`
        CREATE TABLE IF NOT EXISTS stock_company_profiles (
          workspace_id VARCHAR(64) PRIMARY KEY,
          company_name VARCHAR(140) NOT NULL DEFAULT '',
          legal_form VARCHAR(60) NOT NULL DEFAULT '',
          registration_number VARCHAR(80) NOT NULL DEFAULT '',
          tax_id VARCHAR(80) NOT NULL DEFAULT '',
          address VARCHAR(200) NOT NULL DEFAULT '',
          city VARCHAR(80) NOT NULL DEFAULT '',
          country VARCHAR(80) NOT NULL DEFAULT '',
          phone VARCHAR(40) NOT NULL DEFAULT '',
          email VARCHAR(160) NOT NULL DEFAULT '',
          website VARCHAR(160) NOT NULL DEFAULT '',
          default_tax_rate NUMERIC(5, 2) NOT NULL DEFAULT 0,
          payment_terms VARCHAR(200) NOT NULL DEFAULT '',
          legal_notes VARCHAR(500) NOT NULL DEFAULT '',
          logo_data_url TEXT NOT NULL DEFAULT '',
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);
      await dbPool.query(`
        CREATE TABLE IF NOT EXISTS stock_suppliers (
          id VARCHAR(64) PRIMARY KEY,
          workspace_id VARCHAR(64) NOT NULL,
          name VARCHAR(140) NOT NULL,
          contact_name VARCHAR(100) NOT NULL DEFAULT '',
          email VARCHAR(160) NOT NULL DEFAULT '',
          phone VARCHAR(40) NOT NULL DEFAULT '',
          address VARCHAR(200) NOT NULL DEFAULT '',
          city VARCHAR(80) NOT NULL DEFAULT '',
          category VARCHAR(80) NOT NULL DEFAULT '',
          lead_time VARCHAR(60) NOT NULL DEFAULT '',
          payment_terms VARCHAR(120) NOT NULL DEFAULT '',
          notes VARCHAR(400) NOT NULL DEFAULT '',
          status VARCHAR(20) NOT NULL DEFAULT 'active',
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);
      await dbPool.query(`
        CREATE TABLE IF NOT EXISTS stock_clients (
          id VARCHAR(64) PRIMARY KEY,
          workspace_id VARCHAR(64) NOT NULL,
          name VARCHAR(140) NOT NULL,
          company_name VARCHAR(140) NOT NULL DEFAULT '',
          email VARCHAR(160) NOT NULL DEFAULT '',
          phone VARCHAR(40) NOT NULL DEFAULT '',
          address VARCHAR(200) NOT NULL DEFAULT '',
          city VARCHAR(80) NOT NULL DEFAULT '',
          tax_id VARCHAR(80) NOT NULL DEFAULT '',
          notes VARCHAR(400) NOT NULL DEFAULT '',
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);
      await dbPool.query(`
        CREATE TABLE IF NOT EXISTS stock_invoices (
          id VARCHAR(64) PRIMARY KEY,
          workspace_id VARCHAR(64) NOT NULL,
          invoice_number VARCHAR(40) NOT NULL,
          invoice_type VARCHAR(24) NOT NULL DEFAULT 'sale',
          status VARCHAR(20) NOT NULL DEFAULT 'envoyee',
          supplier_id VARCHAR(64) NOT NULL DEFAULT '',
          client_id VARCHAR(64) NOT NULL DEFAULT '',
          source_invoice_id VARCHAR(64) NOT NULL DEFAULT '',
          party_name VARCHAR(140) NOT NULL,
          party_email VARCHAR(160) NOT NULL DEFAULT '',
          party_phone VARCHAR(40) NOT NULL DEFAULT '',
          party_address VARCHAR(240) NOT NULL DEFAULT '',
          issue_date VARCHAR(20) NOT NULL,
          due_date VARCHAR(20) NOT NULL DEFAULT '',
          items_json TEXT NOT NULL DEFAULT '[]',
          subtotal NUMERIC(14, 2) NOT NULL DEFAULT 0,
          discount_rate NUMERIC(5, 2) NOT NULL DEFAULT 0,
          tax_rate NUMERIC(5, 2) NOT NULL DEFAULT 0,
          total NUMERIC(14, 2) NOT NULL DEFAULT 0,
          notes VARCHAR(500) NOT NULL DEFAULT '',
          stock_applied BOOLEAN NOT NULL DEFAULT FALSE,
          wallet_id VARCHAR(64) NOT NULL DEFAULT '',
          finance_synced BOOLEAN NOT NULL DEFAULT FALSE,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);
      await dbPool.query(`
        ALTER TABLE stock_invoices
          ADD COLUMN IF NOT EXISTS client_id VARCHAR(64) NOT NULL DEFAULT '',
          ADD COLUMN IF NOT EXISTS source_invoice_id VARCHAR(64) NOT NULL DEFAULT '',
          ADD COLUMN IF NOT EXISTS wallet_id VARCHAR(64) NOT NULL DEFAULT '',
          ADD COLUMN IF NOT EXISTS finance_synced BOOLEAN NOT NULL DEFAULT FALSE;
      `);
      await dbPool.query(`
        CREATE TABLE IF NOT EXISTS telemetry_devices (
          device_id VARCHAR(64) PRIMARY KEY,
          user_name VARCHAR(80) NOT NULL DEFAULT '',
          user_email VARCHAR(160) NOT NULL DEFAULT '',
          device_type VARCHAR(24) NOT NULL DEFAULT 'mobile',
          device_model VARCHAR(120) NOT NULL DEFAULT 'Appareil inconnu',
          os_name VARCHAR(60) NOT NULL DEFAULT 'Inconnu',
          browser_name VARCHAR(60) NOT NULL DEFAULT 'Inconnu',
          app_mode VARCHAR(24) NOT NULL DEFAULT 'web',
          app_version VARCHAR(32) NOT NULL DEFAULT '2.0.0',
          screen_size VARCHAR(32) NOT NULL DEFAULT '',
          language VARCHAR(24) NOT NULL DEFAULT '',
          timezone VARCHAR(64) NOT NULL DEFAULT '',
          ip_address VARCHAR(64) NOT NULL DEFAULT '',
          downloaded BOOLEAN NOT NULL DEFAULT FALSE,
          connections_count INTEGER NOT NULL DEFAULT 0,
          downloads_count INTEGER NOT NULL DEFAULT 0,
          first_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);
      await dbPool.query(`
        CREATE TABLE IF NOT EXISTS telemetry_events (
          id VARCHAR(64) PRIMARY KEY,
          device_id VARCHAR(64) NOT NULL,
          event_type VARCHAR(40) NOT NULL,
          service_name VARCHAR(40) NOT NULL DEFAULT 'core',
          user_name VARCHAR(80) NOT NULL DEFAULT '',
          user_email VARCHAR(160) NOT NULL DEFAULT '',
          device_model VARCHAR(120) NOT NULL DEFAULT '',
          platform VARCHAR(40) NOT NULL DEFAULT '',
          app_version VARCHAR(32) NOT NULL DEFAULT '2.0.0',
          detail VARCHAR(200) NOT NULL DEFAULT '',
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);
      await dbPool.query(`
        CREATE TABLE IF NOT EXISTS admin_config (
          key VARCHAR(64) PRIMARY KEY,
          value TEXT NOT NULL,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);
      await dbPool.query(`
        CREATE TABLE IF NOT EXISTS admin_directory (
          device_id VARCHAR(64) PRIMARY KEY,
          user_name VARCHAR(80) NOT NULL DEFAULT '',
          user_email VARCHAR(160) NOT NULL DEFAULT '',
          device_type VARCHAR(24) NOT NULL DEFAULT 'mobile',
          device_model VARCHAR(120) NOT NULL DEFAULT 'Appareil inconnu',
          os_name VARCHAR(60) NOT NULL DEFAULT 'Inconnu',
          browser_name VARCHAR(60) NOT NULL DEFAULT 'Inconnu',
          app_mode VARCHAR(24) NOT NULL DEFAULT 'web',
          app_version VARCHAR(32) NOT NULL DEFAULT '2.0.0',
          screen_size VARCHAR(32) NOT NULL DEFAULT '',
          language VARCHAR(24) NOT NULL DEFAULT '',
          timezone VARCHAR(64) NOT NULL DEFAULT '',
          ip_address VARCHAR(64) NOT NULL DEFAULT '',
          downloaded BOOLEAN NOT NULL DEFAULT FALSE,
          connections_count INTEGER NOT NULL DEFAULT 0,
          downloads_count INTEGER NOT NULL DEFAULT 0,
          agencies_count INTEGER NOT NULL DEFAULT 0,
          source VARCHAR(64) NOT NULL DEFAULT 'telemetry',
          first_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          synced_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);
    })().catch((err) => {
      sharedSchemaPromise = null;
      throw err;
    });
  }
  return sharedSchemaPromise;
}

export function getStorageMode(): 'postgres' | 'memory' {
  return isPostgresConfigured() ? 'postgres' : 'memory';
}
