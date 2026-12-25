import {
  ReactNode,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { BiometricLockConfig, loadBiometricLockConfig } from '../utils/biometric';
import { isGoogleAuthInProgress } from '../utils/googleAuth';
import {
  clearEntireLocalDatabase,
  loadCachedAccent,
  loadCachedTheme,
} from '../utils/hiveDb';
import { UNIFIED_PREFS_EVENT, applyDocumentTheme } from '../utils/unifiedTheme';
import {
  PinLockConfig,
  SecurityPrefs,
  loadPinLockConfig,
  loadSecurityPrefs,
  saveSecurityPrefs,
} from '../utils/security';
import { LockScreen } from './LockScreen';
import { SecuritySetupScreen } from './SecuritySetupScreen';

interface SecurityContextValue {
  pinConfig: PinLockConfig | null;
  biometricConfig: BiometricLockConfig | null;
  hasSecurity: boolean;
  isLocked: boolean;
  securityPrefs: SecurityPrefs;
  resetNonce: number;
  setPinConfig: (next: PinLockConfig | null) => void;
  setBiometricConfig: (next: BiometricLockConfig | null) => void;
  updateSecurityPrefs: (next: SecurityPrefs) => void;
  lockApp: () => void;
  unlockApp: () => void;
  markActivity: () => void;
  resetEntireApp: () => Promise<void>;
}

const SecurityContext = createContext<SecurityContextValue | null>(null);

export function useSecurity(): SecurityContextValue {
  const ctx = useContext(SecurityContext);
  if (!ctx) {
    throw new Error('useSecurity must be used inside SecurityProvider');
  }
  return ctx;
}

export function SecurityProvider({ children }: { children: ReactNode }) {
  const [pinConfig, setPinConfigState] = useState<PinLockConfig | null>(() => loadPinLockConfig());
  const [biometricConfig, setBiometricConfigState] = useState<BiometricLockConfig | null>(() =>
    loadBiometricLockConfig()
  );
  const [securityPrefs, setSecurityPrefs] = useState<SecurityPrefs>(() => loadSecurityPrefs());
  const [isLocked, setIsLocked] = useState<boolean>(() =>
    Boolean(loadPinLockConfig() || loadBiometricLockConfig())
  );
  const [resetNonce, setResetNonce] = useState(0);

  const hasSecurity = Boolean(pinConfig || biometricConfig);
  const lastActivityRef = useRef<number>(Date.now());

  // Sync theme and accent color cleanly on boot & across live changes in any microservice
  useEffect(() => {
    const sync = () => {
      applyDocumentTheme(loadCachedTheme(), loadCachedAccent());
    };
    sync();
    window.addEventListener(UNIFIED_PREFS_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(UNIFIED_PREFS_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  const markActivity = useCallback(() => {
    lastActivityRef.current = Date.now();
  }, []);

  const lockApp = useCallback(() => {
    if (!pinConfig && !biometricConfig) return;
    setIsLocked(true);
  }, [biometricConfig, pinConfig]);

  const unlockApp = useCallback(() => {
    lastActivityRef.current = Date.now();
    setIsLocked(false);
  }, []);

  const setPinConfig = useCallback((next: PinLockConfig | null) => {
    lastActivityRef.current = Date.now();
    setPinConfigState(next);
  }, []);

  const setBiometricConfig = useCallback((next: BiometricLockConfig | null) => {
    lastActivityRef.current = Date.now();
    setBiometricConfigState(next);
  }, []);

  const updateSecurityPrefs = useCallback((next: SecurityPrefs) => {
    setSecurityPrefs(next);
    saveSecurityPrefs(next);
  }, []);

  const resetEntireApp = useCallback(async () => {
    await clearEntireLocalDatabase();
    setPinConfigState(null);
    setBiometricConfigState(null);
    setIsLocked(false);
    setSecurityPrefs({ autoLockMinutes: 5, lockOnHide: false });
    try {
      window.localStorage.removeItem('nbudget_onboarding_seen_v1');
    } catch {
      // ignore storage access issues
    }
    setResetNonce((n) => n + 1);
  }, []);

  // Auto-lock on inactivity or tab hide across every microservice
  useEffect(() => {
    if (!hasSecurity || isLocked) return;

    lastActivityRef.current = Date.now();
    const onActivity = () => {
      lastActivityRef.current = Date.now();
    };

    window.addEventListener('pointerdown', onActivity, { passive: true });
    window.addEventListener('keydown', onActivity, { passive: true });
    window.addEventListener('scroll', onActivity, { passive: true });

    const onVisibility = () => {
      if (isGoogleAuthInProgress()) {
        lastActivityRef.current = Date.now();
        return;
      }
      if (document.hidden && securityPrefs.lockOnHide) {
        setIsLocked(true);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    let intervalId: number | undefined;
    if (securityPrefs.autoLockMinutes > 0) {
      const limitMs = securityPrefs.autoLockMinutes * 60 * 1000;
      intervalId = window.setInterval(() => {
        if (isGoogleAuthInProgress()) {
          lastActivityRef.current = Date.now();
          return;
        }
        if (Date.now() - lastActivityRef.current >= limitMs) {
          setIsLocked(true);
        }
      }, 10_000);
    }

    return () => {
      window.removeEventListener('pointerdown', onActivity);
      window.removeEventListener('keydown', onActivity);
      window.removeEventListener('scroll', onActivity);
      document.removeEventListener('visibilitychange', onVisibility);
      if (intervalId !== undefined) window.clearInterval(intervalId);
    };
  }, [hasSecurity, isLocked, securityPrefs]);

  return (
    <SecurityContext.Provider
      value={{
        pinConfig,
        biometricConfig,
        hasSecurity,
        isLocked,
        securityPrefs,
        resetNonce,
        setPinConfig,
        setBiometricConfig,
        updateSecurityPrefs,
        lockApp,
        unlockApp,
        markActivity,
        resetEntireApp,
      }}
    >
      {!hasSecurity && (
        <SecuritySetupScreen
          onPinConfigured={(next) => {
            lastActivityRef.current = Date.now();
            setPinConfigState(next);
            setIsLocked(false);
          }}
          onBiometricConfigured={(next) => {
            lastActivityRef.current = Date.now();
            setBiometricConfigState(next);
            setIsLocked(false);
          }}
        />
      )}

      {hasSecurity && isLocked && (
        <LockScreen
          config={pinConfig}
          biometricConfig={biometricConfig}
          onUnlock={unlockApp}
          onResetApp={resetEntireApp}
        />
      )}

      {hasSecurity && !isLocked && children}
    </SecurityContext.Provider>
  );
}
