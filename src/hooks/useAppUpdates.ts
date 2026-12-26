import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { registerSW } from 'virtual:pwa-register';
import {
  API_CURRENT_VERSION,
  APP_RELEASE_NOTES,
  APP_VERSION,
  APP_VERSION_CODE,
} from '../../shared/version';
import type { AppBuildInfo } from '../vite-env';
import { isNativeApp } from '../utils/native';

export type UpdateStatus =
  | 'idle'
  | 'checking'
  | 'up_to_date'
  | 'available'
  | 'offline'
  | 'unconfigured'
  | 'error';

const AUTO_UPDATE_KEY = 'nbudget_update_auto_v1';
const VERCEL_URL_KEY = 'nbudget_vercel_url_v1';
const LAST_CHECK_KEY = 'nbudget_last_update_check_v1';
const RELOAD_GUARD_KEY = 'nbudget_update_reloaded_v1';

const PERIODIC_CHECK_MS = 30 * 60 * 1000; // 30 minutes
const RESUME_COOLDOWN_MS = 10 * 60 * 1000; // 10 minutes
const REQUEST_TIMEOUT_MS = 8000;

export const LOCAL_BUILD_INFO: AppBuildInfo =
  typeof __APP_BUILD_INFO__ !== 'undefined'
    ? __APP_BUILD_INFO__
    : {
        name: 'N Budget',
        version: APP_VERSION,
        versionCode: APP_VERSION_CODE,
        apiVersion: API_CURRENT_VERSION,
        supportedApiVersions: [API_CURRENT_VERSION],
        buildId: 'dev',
        builtAt: new Date().toISOString(),
        channel: 'local',
      };

export function normalizeServerOrigin(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(withScheme);
    const isLocalHost =
      parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
    if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && isLocalHost)) {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

function readAutoUpdatePref(): boolean {
  try {
    return window.localStorage.getItem(AUTO_UPDATE_KEY) === '1';
  } catch {
    return false;
  }
}

function readSavedServerUrl(): string {
  try {
    return window.localStorage.getItem(VERCEL_URL_KEY) || '';
  } catch {
    return '';
  }
}

function readLastCheckAt(): number | null {
  try {
    const raw = window.localStorage.getItem(LAST_CHECK_KEY);
    if (!raw) return null;
    const n = Number(raw);
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch {
    return null;
  }
}

function getDefaultVercelEnvUrl(): string | null {
  const envUrl = import.meta.env.VITE_VERCEL_APP_URL;
  if (typeof envUrl === 'string' && envUrl.trim()) {
    return normalizeServerOrigin(envUrl);
  }
  return null;
}

export function useAppUpdates() {
  const native = useMemo(() => isNativeApp(), []);
  const [autoUpdate, setAutoUpdateState] = useState<boolean>(() => readAutoUpdatePref());
  const [customServerUrl, setCustomServerUrlState] = useState<string>(() => readSavedServerUrl());
  const [status, setStatus] = useState<UpdateStatus>('idle');
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [bannerDismissed, setBannerDismissed] = useState(false);
  const [remoteInfo, setRemoteInfo] = useState<AppBuildInfo | null>(null);
  const [lastCheckedAt, setLastCheckedAt] = useState<number | null>(() => readLastCheckAt());
  const [isApplying, setIsApplying] = useState(false);

  const autoUpdateRef = useRef(autoUpdate);
  autoUpdateRef.current = autoUpdate;

  const statusRef = useRef<UpdateStatus>(status);
  statusRef.current = status;

  const updateSWRef = useRef<((reloadPage?: boolean) => Promise<void>) | null>(null);
  const swRegRef = useRef<ServiceWorkerRegistration | null>(null);
  const swWaitingRef = useRef(false);
  const checkInFlightRef = useRef(false);

  const effectiveServerOrigin = useMemo(() => {
    const saved = normalizeServerOrigin(customServerUrl);
    if (saved) return saved;
    const envOrigin = getDefaultVercelEnvUrl();
    if (envOrigin) return envOrigin;
    if (!native && typeof window !== 'undefined' && window.location.protocol === 'https:') {
      return window.location.origin;
    }
    if (!native && typeof window !== 'undefined' && window.location.hostname === 'localhost') {
      return window.location.origin;
    }
    return null;
  }, [customServerUrl, native]);

  const isSameOriginServer =
    typeof window !== 'undefined' &&
    effectiveServerOrigin !== null &&
    effectiveServerOrigin === window.location.origin &&
    !native;

  const setAutoUpdate = useCallback((enabled: boolean) => {
    setAutoUpdateState(enabled);
    try {
      window.localStorage.setItem(AUTO_UPDATE_KEY, enabled ? '1' : '0');
    } catch {
      // Ignore storage quota errors
    }
  }, []);

  const saveServerUrl = useCallback((raw: string): boolean => {
    const trimmed = raw.trim();
    if (!trimmed) {
      setCustomServerUrlState('');
      try {
        window.localStorage.removeItem(VERCEL_URL_KEY);
      } catch {
        // Ignore
      }
      return true;
    }
    const normalized = normalizeServerOrigin(trimmed);
    if (!normalized) return false;
    setCustomServerUrlState(normalized);
    try {
      window.localStorage.setItem(VERCEL_URL_KEY, normalized);
    } catch {
      // Ignore
    }
    return true;
  }, []);

  const applyUpdate = useCallback(async () => {
    if (native) return;
    setIsApplying(true);
    const guardTarget = remoteInfo?.buildId || `sw-${LOCAL_BUILD_INFO.buildId}`;
    try {
      window.sessionStorage.setItem(RELOAD_GUARD_KEY, guardTarget);
    } catch {
      // Ignore
    }

    if (swWaitingRef.current && updateSWRef.current) {
      try {
        await updateSWRef.current(true);
        // Fallback reload in case controlling event already resolved or is delayed
        window.setTimeout(() => {
          window.location.reload();
        }, 1200);
        return;
      } catch {
        window.location.reload();
        return;
      }
    }

    window.location.reload();
  }, [native, remoteInfo]);

  const tryAutoApplyIfEnabled = useCallback(
    (targetBuildId: string) => {
      if (!autoUpdateRef.current || native) return;
      try {
        if (window.sessionStorage.getItem(RELOAD_GUARD_KEY) === targetBuildId) {
          return;
        }
      } catch {
        // Ignore
      }
      void applyUpdate();
    },
    [applyUpdate, native]
  );

  // Register Service Worker for web/PWA builds (skipped in Capacitor native shell)
  useEffect(() => {
    if (native || typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
      return;
    }

    const updateSW = registerSW({
      immediate: true,
      onNeedRefresh() {
        swWaitingRef.current = true;
        setUpdateAvailable(true);
        setBannerDismissed(false);
        setStatus('available');
        tryAutoApplyIfEnabled(`sw-${LOCAL_BUILD_INFO.buildId}`);
      },
      onRegisteredSW(_swUrl, registration) {
        if (registration) {
          swRegRef.current = registration;
        }
      },
      onRegisterError() {
        // Ignore SW errors in restricted environments
      },
    });

    updateSWRef.current = updateSW;
  }, [native, tryAutoApplyIfEnabled]);

  const checkForUpdates = useCallback(
    async (manual = false): Promise<UpdateStatus> => {
      if (checkInFlightRef.current) return statusRef.current;
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setStatus('offline');
        return 'offline';
      }

      if (!effectiveServerOrigin) {
        setStatus('unconfigured');
        return 'unconfigured';
      }

      checkInFlightRef.current = true;
      setStatus('checking');

      try {
        // Ask browser to check for new SW byte-diff on Vercel
        if (swRegRef.current && isSameOriginServer) {
          try {
            await swRegRef.current.update();
          } catch {
            // Continue with version.json check even if SW update fails
          }
        }

        const controller = new AbortController();
        const timeoutId = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

        try {
          const response = await fetch(
            `${effectiveServerOrigin}/version.json?t=${Date.now()}`,
            {
              method: 'GET',
              cache: 'no-store',
              credentials: 'omit',
              signal: controller.signal,
            }
          );

          if (!response.ok) {
            setStatus(swWaitingRef.current ? 'available' : 'error');
            return swWaitingRef.current ? 'available' : 'error';
          }

          const data = (await response.json()) as Partial<AppBuildInfo>;
          if (!data || typeof data.buildId !== 'string' || typeof data.version !== 'string') {
            setStatus(swWaitingRef.current ? 'available' : 'error');
            return swWaitingRef.current ? 'available' : 'error';
          }

          const parsedRemote: AppBuildInfo = {
            name: typeof data.name === 'string' ? data.name : 'N Budget',
            version: data.version,
            versionCode: typeof data.versionCode === 'number' ? data.versionCode : APP_VERSION_CODE,
            apiVersion: typeof data.apiVersion === 'string' ? data.apiVersion : API_CURRENT_VERSION,
            buildId: data.buildId,
            builtAt: typeof data.builtAt === 'string' ? data.builtAt : '',
            channel: data.channel === 'vercel' ? 'vercel' : 'local',
          };

          const checkedAt = Date.now();
          setLastCheckedAt(checkedAt);
          try {
            window.localStorage.setItem(LAST_CHECK_KEY, String(checkedAt));
          } catch {
            // Ignore
          }

          setRemoteInfo(parsedRemote);

          const hasVersionDiff = parsedRemote.version !== LOCAL_BUILD_INFO.version;
          const hasRemoteDiff =
            hasVersionDiff ||
            (parsedRemote.buildId !== LOCAL_BUILD_INFO.buildId &&
              parsedRemote.buildId !== 'dev' &&
              LOCAL_BUILD_INFO.buildId !== 'dev');

          if (hasRemoteDiff || swWaitingRef.current) {
            setUpdateAvailable(true);
            if (manual) setBannerDismissed(false);
            setStatus('available');
            if (hasRemoteDiff && isSameOriginServer) {
              tryAutoApplyIfEnabled(parsedRemote.buildId);
            }
            return 'available';
          }

          setUpdateAvailable(false);
          setStatus('up_to_date');
          return 'up_to_date';
        } finally {
          window.clearTimeout(timeoutId);
        }
      } catch {
        const nextStatus: UpdateStatus =
          typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'error';
        setStatus(swWaitingRef.current ? 'available' : nextStatus);
        return swWaitingRef.current ? 'available' : nextStatus;
      } finally {
        checkInFlightRef.current = false;
      }
    },
    [effectiveServerOrigin, isSameOriginServer, tryAutoApplyIfEnabled]
  );

  // Periodic background check + check on app resume + check when returning online
  useEffect(() => {
    const bootTimer = window.setTimeout(() => {
      void checkForUpdates(false);
    }, 3500);

    const intervalId = window.setInterval(() => {
      void checkForUpdates(false);
    }, PERIODIC_CHECK_MS);

    const onVisibilityChange = () => {
      if (document.visibilityState !== 'visible') return;
      const last = readLastCheckAt();
      if (!last || Date.now() - last >= RESUME_COOLDOWN_MS) {
        void checkForUpdates(false);
      }
    };

    const onOnline = () => {
      void checkForUpdates(false);
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('online', onOnline);

    return () => {
      window.clearTimeout(bootTimer);
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('online', onOnline);
    };
  }, [checkForUpdates]);

  const dismissBanner = useCallback(() => {
    setBannerDismissed(true);
  }, []);

  return {
    localInfo: LOCAL_BUILD_INFO,
    remoteInfo,
    apiVersion: LOCAL_BUILD_INFO.apiVersion || API_CURRENT_VERSION,
    releaseNotes: APP_RELEASE_NOTES,
    effectiveServerOrigin,
    customServerUrl,
    isNative: native,
    isSameOriginServer,
    status,
    updateAvailable,
    showBanner: updateAvailable && !bannerDismissed,
    autoUpdate,
    lastCheckedAt,
    isApplying,
    setAutoUpdate,
    saveServerUrl,
    checkForUpdates,
    applyUpdate,
    dismissBanner,
  };
}
