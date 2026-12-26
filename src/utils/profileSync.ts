import { UserProfile } from '../types/expense';
import { isValidUserEmail, sanitizeUserProfile } from './hiveDb';
import { isNativeApp } from './native';

const DEVICE_ID_STORAGE_KEY = 'nbudget_device_id_v1';
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function createUuidV4(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function getOrCreateProfileDeviceId(): string {
  try {
    const existing = window.localStorage.getItem(DEVICE_ID_STORAGE_KEY);
    if (existing && UUID_RE.test(existing)) {
      return existing;
    }
    const created = createUuidV4();
    window.localStorage.setItem(DEVICE_ID_STORAGE_KEY, created);
    return created;
  } catch {
    return createUuidV4();
  }
}

export function clearProfileDeviceId(): void {
  try {
    window.localStorage.removeItem(DEVICE_ID_STORAGE_KEY);
  } catch {
    // ignore
  }
}

function getApiBaseUrl(): string {
  if (!isNativeApp()) return '';
  const envOrigin = (import.meta.env.VITE_VERCEL_APP_URL as string | undefined)?.trim();
  const base = envOrigin && envOrigin.startsWith('https://')
    ? envOrigin
    : 'https://nbudgets.vercel.app';
  return base.replace(/\/+$/, '');
}

let inFlightSyncSig: string | null = null;
let inFlightSyncPromise: Promise<{ synced: boolean }> | null = null;
let lastSyncedSig: string | null = null;

export async function computeGravatarUrl(email: string, size = 80): Promise<string | null> {
  const normalized = email.trim().toLowerCase();
  if (!isValidUserEmail(normalized)) return null;
  if (typeof crypto === 'undefined' || !crypto.subtle) return null;
  try {
    const encoded = new TextEncoder().encode(normalized);
    const digest = await crypto.subtle.digest('SHA-256', encoded);
    const hash = Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    return `https://www.gravatar.com/avatar/${hash}?d=404&s=${size}`;
  } catch {
    return null;
  }
}

export async function syncUserProfileRemote(
  profile: UserProfile,
  options?: { force?: boolean }
): Promise<{ synced: boolean }> {
  const normalizedEmail = profile.email.trim().toLowerCase();
  const normalizedName = profile.name.trim();
  if (!isValidUserEmail(normalizedEmail)) {
    return { synced: false };
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { synced: false };
  }

  const sig = `${normalizedName}|${normalizedEmail}`;
  if (!options?.force && lastSyncedSig === sig) {
    return { synced: true };
  }
  if (inFlightSyncSig === sig && inFlightSyncPromise) {
    return inFlightSyncPromise;
  }

  const req = (async () => {
    try {
      const deviceId = getOrCreateProfileDeviceId();
      const res = await fetch(`${getApiBaseUrl()}/api/profile`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          deviceId,
          name: normalizedName,
          email: normalizedEmail,
        }),
      });
      if (!res.ok) return { synced: false };
      lastSyncedSig = sig;
      return { synced: true };
    } catch {
      return { synced: false };
    } finally {
      if (inFlightSyncSig === sig) {
        inFlightSyncSig = null;
        inFlightSyncPromise = null;
      }
    }
  })();

  inFlightSyncSig = sig;
  inFlightSyncPromise = req;
  return req;
}

export async function fetchUserProfileRemote(): Promise<UserProfile | null> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return null;
  }

  try {
    const deviceId = getOrCreateProfileDeviceId();
    const res = await fetch(
      `${getApiBaseUrl()}/api/profile?deviceId=${encodeURIComponent(deviceId)}`,
      { method: 'GET' }
    );
    if (!res.ok) return null;
    const payload = (await res.json()) as {
      ok?: boolean;
      profile?: unknown;
    };
    if (!payload.ok || !payload.profile) return null;
    const clean = sanitizeUserProfile(payload.profile);
    return isValidUserEmail(clean.email) ? clean : null;
  } catch {
    return null;
  }
}
