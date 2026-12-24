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

export async function syncUserProfileRemote(
  profile: UserProfile
): Promise<{ synced: boolean }> {
  if (!isValidUserEmail(profile.email)) {
    return { synced: false };
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { synced: false };
  }

  try {
    const deviceId = getOrCreateProfileDeviceId();
    const res = await fetch(`${getApiBaseUrl()}/api/profile`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        deviceId,
        name: profile.name,
        email: profile.email,
      }),
    });
    if (!res.ok) return { synced: false };
    return { synced: true };
  } catch {
    return { synced: false };
  }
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
