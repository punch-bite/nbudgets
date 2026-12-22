const PIN_CONFIG_KEY = 'nbudget_pin_lock_v1';
const PIN_ATTEMPTS_KEY = 'nbudget_pin_attempts_v1';
const SECURITY_PREFS_KEY = 'nbudget_security_prefs_v1';
const LAST_BACKUP_KEY = 'nbudget_last_backup_v1';
const BACKUP_DISMISSED_MONTH_KEY = 'nbudget_backup_dismissed_month_v1';

const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_MS = 30_000;
const BACKUP_REMINDER_INTERVAL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

export type AutoLockMinutes = 0 | 1 | 5 | 15;

export interface SecurityPrefs {
  autoLockMinutes: AutoLockMinutes;
  lockOnHide: boolean;
}

const DEFAULT_SECURITY_PREFS: SecurityPrefs = {
  autoLockMinutes: 5,
  lockOnHide: false,
};

export interface PinLockConfig {
  salt: string;
  hash: string;
  length: number;
  updatedAt: number;
}

interface PinAttemptsState {
  failed: number;
  lockedUntil: number;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function generateSaltHex(): string {
  const bytes = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
    return bytesToHex(bytes);
  }
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = Math.floor(Math.random() * 256);
  }
  return bytesToHex(bytes);
}

/**
 * Computes a salted SHA-256 digest via Web Crypto API.
 * Falls back cleanly only if crypto.subtle is unavailable (e.g. non-HTTPS legacy webview).
 */
export async function hashPin(pin: string, salt: string): Promise<string> {
  const input = `nbudget:${salt}:${pin}`;
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const encoded = new TextEncoder().encode(input);
    const buffer = await crypto.subtle.digest('SHA-256', encoded);
    return bytesToHex(new Uint8Array(buffer));
  }
  // Lightweight deterministic fallback for non-secure contexts
  let h1 = 0xdeadbeef ^ input.length;
  let h2 = 0x41c6ce57 ^ input.length;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
}

export function isValidPinFormat(pin: string): boolean {
  return /^\d{4,6}$/.test(pin);
}

export function loadPinLockConfig(): PinLockConfig | null {
  try {
    const raw = window.localStorage.getItem(PIN_CONFIG_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PinLockConfig>;
    if (
      typeof parsed.salt === 'string' &&
      parsed.salt.length >= 8 &&
      typeof parsed.hash === 'string' &&
      parsed.hash.length >= 16 &&
      typeof parsed.length === 'number' &&
      parsed.length >= 4 &&
      parsed.length <= 6
    ) {
      return {
        salt: parsed.salt,
        hash: parsed.hash,
        length: parsed.length,
        updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
      };
    }
    return null;
  } catch {
    return null;
  }
}

export async function savePinLock(pin: string): Promise<PinLockConfig> {
  if (!isValidPinFormat(pin)) {
    throw new Error('Le code doit contenir entre 4 et 6 chiffres.');
  }
  const salt = generateSaltHex();
  const hash = await hashPin(pin, salt);
  const config: PinLockConfig = {
    salt,
    hash,
    length: pin.length,
    updatedAt: Date.now(),
  };
  window.localStorage.setItem(PIN_CONFIG_KEY, JSON.stringify(config));
  resetFailedAttempts();
  return config;
}

export function removePinLock(): void {
  try {
    window.localStorage.removeItem(PIN_CONFIG_KEY);
    window.localStorage.removeItem(PIN_ATTEMPTS_KEY);
  } catch {
    // Ignore storage removal errors
  }
}

export function loadSecurityPrefs(): SecurityPrefs {
  try {
    const raw = window.localStorage.getItem(SECURITY_PREFS_KEY);
    if (!raw) return DEFAULT_SECURITY_PREFS;
    const parsed = JSON.parse(raw) as Partial<SecurityPrefs>;
    const minutes = parsed.autoLockMinutes;
    const validMinutes: AutoLockMinutes =
      minutes === 0 || minutes === 1 || minutes === 5 || minutes === 15
        ? minutes
        : DEFAULT_SECURITY_PREFS.autoLockMinutes;
    return {
      autoLockMinutes: validMinutes,
      lockOnHide: typeof parsed.lockOnHide === 'boolean' ? parsed.lockOnHide : false,
    };
  } catch {
    return DEFAULT_SECURITY_PREFS;
  }
}

export function saveSecurityPrefs(prefs: SecurityPrefs): void {
  try {
    window.localStorage.setItem(SECURITY_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage write errors
  }
}

export function getLastBackupAt(): number | null {
  try {
    const raw = window.localStorage.getItem(LAST_BACKUP_KEY);
    if (!raw) return null;
    const ts = Number(raw);
    return Number.isFinite(ts) && ts > 0 ? ts : null;
  } catch {
    return null;
  }
}

export function recordBackupNow(): number {
  const now = Date.now();
  try {
    window.localStorage.setItem(LAST_BACKUP_KEY, String(now));
    window.localStorage.removeItem(BACKUP_DISMISSED_MONTH_KEY);
  } catch {
    // Ignore storage write errors
  }
  return now;
}

export function getCurrentMonthKey(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

export function dismissBackupReminderForMonth(): void {
  try {
    window.localStorage.setItem(BACKUP_DISMISSED_MONTH_KEY, getCurrentMonthKey());
  } catch {
    // Ignore storage write errors
  }
}

export function isBackupReminderDue(entryCount: number): boolean {
  if (entryCount === 0) return false;
  try {
    const dismissedMonth = window.localStorage.getItem(BACKUP_DISMISSED_MONTH_KEY);
    if (dismissedMonth === getCurrentMonthKey()) return false;
  } catch {
    // Ignore read errors
  }
  const lastBackup = getLastBackupAt();
  if (!lastBackup) {
    // First-time reminder only if user has logged at least 5 entries
    return entryCount >= 5;
  }
  return Date.now() - lastBackup >= BACKUP_REMINDER_INTERVAL_MS;
}

export function clearAllLocalSecurityKeys(): void {
  try {
    window.localStorage.removeItem(PIN_CONFIG_KEY);
    window.localStorage.removeItem(PIN_ATTEMPTS_KEY);
    window.localStorage.removeItem('nbudget_biometric_lock_v1');
    window.localStorage.removeItem(SECURITY_PREFS_KEY);
    window.localStorage.removeItem(LAST_BACKUP_KEY);
    window.localStorage.removeItem(BACKUP_DISMISSED_MONTH_KEY);
    window.localStorage.removeItem('nbudget_report_profile_v1');
  } catch {
    // Ignore storage errors
  }
}

function loadAttempts(): PinAttemptsState {
  try {
    const raw = window.localStorage.getItem(PIN_ATTEMPTS_KEY);
    if (!raw) return { failed: 0, lockedUntil: 0 };
    const parsed = JSON.parse(raw) as Partial<PinAttemptsState>;
    return {
      failed: typeof parsed.failed === 'number' ? parsed.failed : 0,
      lockedUntil: typeof parsed.lockedUntil === 'number' ? parsed.lockedUntil : 0,
    };
  } catch {
    return { failed: 0, lockedUntil: 0 };
  }
}

function saveAttempts(state: PinAttemptsState): void {
  try {
    window.localStorage.setItem(PIN_ATTEMPTS_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage errors
  }
}

export function resetFailedAttempts(): void {
  saveAttempts({ failed: 0, lockedUntil: 0 });
}

export function getRemainingLockoutSeconds(): number {
  const { lockedUntil } = loadAttempts();
  const remaining = Math.ceil((lockedUntil - Date.now()) / 1000);
  return remaining > 0 ? remaining : 0;
}

function constantTimeEquals(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export async function verifyPin(
  pin: string,
  config: PinLockConfig
): Promise<{ ok: boolean; lockoutSeconds: number; attemptsLeft: number }> {
  const remaining = getRemainingLockoutSeconds();
  if (remaining > 0) {
    return { ok: false, lockoutSeconds: remaining, attemptsLeft: 0 };
  }

  const candidateHash = await hashPin(pin, config.salt);
  if (constantTimeEquals(candidateHash, config.hash)) {
    resetFailedAttempts();
    return { ok: true, lockoutSeconds: 0, attemptsLeft: MAX_FAILED_ATTEMPTS };
  }

  const current = loadAttempts();
  const nextFailed = current.failed + 1;
  if (nextFailed >= MAX_FAILED_ATTEMPTS) {
    const lockedUntil = Date.now() + LOCKOUT_MS;
    saveAttempts({ failed: 0, lockedUntil });
    return { ok: false, lockoutSeconds: Math.ceil(LOCKOUT_MS / 1000), attemptsLeft: 0 };
  }

  saveAttempts({ failed: nextFailed, lockedUntil: 0 });
  return {
    ok: false,
    lockoutSeconds: 0,
    attemptsLeft: Math.max(MAX_FAILED_ATTEMPTS - nextFailed, 0),
  };
}

/**
 * Strips ASCII control characters and normalizes length safely for local storage.
 */
export function sanitizePlainText(value: string, maxLength: number): string {
  return value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim()
    .slice(0, maxLength);
}
