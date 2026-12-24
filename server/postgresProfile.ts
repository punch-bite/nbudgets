import { Pool, PoolConfig } from 'pg';

export interface StoredUserProfile {
  deviceId: string;
  name: string;
  email: string;
  updatedAt: number;
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

let pool: Pool | null = null;
let schemaReadyPromise: Promise<void> | null = null;

export function isValidDeviceId(value: unknown): value is string {
  return typeof value === 'string' && UUID_RE.test(value.trim());
}

export function sanitizeProfileName(value: unknown): string {
  if (typeof value !== 'string') return '';
  let cleaned = '';
  for (let i = 0; i < value.length && cleaned.length < 80; i++) {
    const code = value.charCodeAt(i);
    if (code >= 32 && code !== 127) {
      cleaned += value[i];
    }
  }
  return cleaned.trim();
}

export function isValidProfileEmail(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (trimmed.length < 5 || trimmed.length > 160) return false;
  const atIndex = trimmed.indexOf('@');
  if (atIndex <= 0 || atIndex !== trimmed.lastIndexOf('@')) return false;
  const local = trimmed.slice(0, atIndex);
  const domain = trimmed.slice(atIndex + 1);
  if (!local || !domain || local.includes(' ') || domain.includes(' ')) return false;
  const dotIndex = domain.lastIndexOf('.');
  if (dotIndex <= 0 || dotIndex >= domain.length - 2) return false;
  return !domain.startsWith('.') && !domain.endsWith('.');
}

export function sanitizeProfileEmail(value: unknown): string {
  if (typeof value !== 'string') return '';
  const cleaned = sanitizeProfileName(value).toLowerCase();
  return isValidProfileEmail(cleaned) ? cleaned : '';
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

function getPool(): Pool {
  if (pool) return pool;

  const ssl = resolveSslConfig();
  const connectionString = process.env.DATABASE_URL?.trim();

  if (connectionString) {
    pool = new Pool({
      connectionString,
      ssl,
      max: 5,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 8_000,
    });
  } else {
    pool = new Pool({
      host: process.env.PGHOST?.trim(),
      port: process.env.PGPORT ? Number(process.env.PGPORT) : 5432,
      user: process.env.PGUSER?.trim(),
      password: process.env.PGPASSWORD,
      database: process.env.PGDATABASE?.trim(),
      ssl,
      max: 5,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 8_000,
    });
  }

  return pool;
}

async function ensureSchema(dbPool: Pool): Promise<void> {
  if (!schemaReadyPromise) {
    schemaReadyPromise = (async () => {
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
        CREATE INDEX IF NOT EXISTS idx_user_profiles_email
          ON user_profiles (LOWER(email));
      `);
    })().catch((err) => {
      schemaReadyPromise = null;
      throw err;
    });
  }
  return schemaReadyPromise;
}

export async function upsertUserProfileInPostgres(input: {
  deviceId: string;
  name: string;
  email: string;
}): Promise<StoredUserProfile> {
  const dbPool = getPool();
  await ensureSchema(dbPool);

  const result = await dbPool.query<{
    device_id: string;
    name: string;
    email: string;
    updated_at: Date | string;
  }>(
    `
      INSERT INTO user_profiles (device_id, name, email, updated_at)
      VALUES ($1, $2, $3, NOW())
      ON CONFLICT (device_id) DO UPDATE
      SET
        name = EXCLUDED.name,
        email = EXCLUDED.email,
        updated_at = NOW()
      RETURNING device_id, name, email, updated_at;
    `,
    [input.deviceId.trim(), input.name, input.email]
  );

  const row = result.rows[0];
  return {
    deviceId: row.device_id,
    name: row.name,
    email: row.email,
    updatedAt: new Date(row.updated_at).getTime(),
  };
}

export async function getUserProfileFromPostgres(
  deviceId: string
): Promise<StoredUserProfile | null> {
  const dbPool = getPool();
  await ensureSchema(dbPool);

  const result = await dbPool.query<{
    device_id: string;
    name: string;
    email: string;
    updated_at: Date | string;
  }>(
    `
      SELECT device_id, name, email, updated_at
      FROM user_profiles
      WHERE device_id = $1
      LIMIT 1;
    `,
    [deviceId.trim()]
  );

  const row = result.rows[0];
  if (!row) return null;
  return {
    deviceId: row.device_id,
    name: row.name,
    email: row.email,
    updatedAt: new Date(row.updated_at).getTime(),
  };
}
