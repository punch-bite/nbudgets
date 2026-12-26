import { useCallback, useEffect, useState } from 'react';
import { AccentColor, CURRENCY_MAP, CurrencyCode, ThemeMode } from '../types/expense';
import {
  loadCachedAccent,
  loadCachedTheme,
  setAccentLocal,
  setCurrencyLocal,
  setThemeLocal,
} from './hiveDb';

export type MicroserviceScope = 'global' | 'budget' | 'agences' | 'stock' | 'finances' | 'profile';

export interface ScopedMicroserviceConfig {
  /** Default wallet id assigned when recording operations or syncing invoices for this service */
  defaultWalletId?: string;
  /** Budget/spending alert threshold in % (default 80) */
  alertThresholdPct: number;
  /** Automatically sync paid/sent invoices (Stock) or agency entries into Finances */
  autoSyncToFinances: boolean;
  /** Include this microservice's financial totals inside the Global consolidated view */
  includeInGlobalFinances: boolean;
  /** Low-stock threshold applied by default to newly created articles (Stock) */
  stockDefaultMinThreshold: number;
  /** Keep Google Drive agency budgets strictly isolated from personal balances */
  agencyIsolatePersonal: boolean;
  /** Preferred visual density inside tables and lists */
  compactDensity: boolean;
}

export type ServiceScopedSettingsMap = Record<MicroserviceScope, ScopedMicroserviceConfig>;

export const UNIFIED_PREFS_EVENT = 'nbudget:prefs-updated';
export const PROFILE_UPDATED_EVENT = 'nbudget:profile-updated';
const CURRENCY_CACHE_KEY = 'clairbudget_currency_v1';
const SERVICE_PREFS_STORAGE_KEY = 'nbudget_service_prefs_v1';
const FINANCES_SCOPE_STORAGE_KEY = 'nbudget_finances_scope_v1';
const SETTINGS_TARGET_STORAGE_KEY = 'nbudget_settings_target_v1';

export const MICROSERVICE_SCOPE_META: {
  id: MicroserviceScope;
  label: string;
  shortLabel: string;
  description: string;
  path: string;
}[] = [
  {
    id: 'global',
    label: 'Vue globale',
    shortLabel: 'Global',
    description: 'Synthèse et préférences communes à tous vos services',
    path: '/',
  },
  {
    id: 'budget',
    label: 'Budget',
    shortLabel: 'Budget',
    description: 'Dépenses, revenus, projets et rappels',
    path: '/budget',
  },
  {
    id: 'agences',
    label: 'Agences',
    shortLabel: 'Agences',
    description: 'Dossiers partagés Google Drive et équipes',
    path: '/agences',
  },
  {
    id: 'stock',
    label: 'Stock',
    shortLabel: 'Stock',
    description: 'Inventaire, clients, fournisseurs et factures',
    path: '/stock',
  },
  {
    id: 'finances',
    label: 'Finances',
    shortLabel: 'Finances',
    description: 'Comptes, plafonds, épargne et récurrences',
    path: '/finances',
  },
  {
    id: 'profile',
    label: 'Profil',
    shortLabel: 'Profil',
    description: 'Identité, appareil et synchronisation',
    path: '/profile',
  },
];

export function defaultScopedConfig(scope: MicroserviceScope): ScopedMicroserviceConfig {
  return {
    defaultWalletId: undefined,
    alertThresholdPct: scope === 'agences' ? 85 : 80,
    autoSyncToFinances: scope === 'stock',
    includeInGlobalFinances: true,
    stockDefaultMinThreshold: 5,
    agencyIsolatePersonal: true,
    compactDensity: true,
  };
}

export function createDefaultServicePrefs(): ServiceScopedSettingsMap {
  return {
    global: defaultScopedConfig('global'),
    budget: defaultScopedConfig('budget'),
    agences: defaultScopedConfig('agences'),
    stock: defaultScopedConfig('stock'),
    finances: defaultScopedConfig('finances'),
    profile: defaultScopedConfig('profile'),
  };
}

export function loadCachedCurrency(): CurrencyCode {
  try {
    const raw = window.localStorage.getItem(CURRENCY_CACHE_KEY);
    if (raw && raw in CURRENCY_MAP) return raw as CurrencyCode;
  } catch {
    // Ignore storage read failure
  }
  return 'EUR';
}

export function cacheCurrency(currency: CurrencyCode): void {
  try {
    window.localStorage.setItem(CURRENCY_CACHE_KEY, currency);
  } catch {
    // Ignore storage write failure
  }
}

export function loadServicePrefs(): ServiceScopedSettingsMap {
  const defaults = createDefaultServicePrefs();
  try {
    const raw = window.localStorage.getItem(SERVICE_PREFS_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<Record<MicroserviceScope, Partial<ScopedMicroserviceConfig>>>;
    (['global', 'budget', 'agences', 'stock', 'finances'] as MicroserviceScope[]).forEach((scope) => {
      const incoming = parsed?.[scope];
      if (!incoming || typeof incoming !== 'object') return;
      defaults[scope] = {
        ...defaults[scope],
        defaultWalletId:
          typeof incoming.defaultWalletId === 'string' && incoming.defaultWalletId.trim()
            ? incoming.defaultWalletId
            : undefined,
        alertThresholdPct:
          typeof incoming.alertThresholdPct === 'number' &&
          Number.isFinite(incoming.alertThresholdPct) &&
          incoming.alertThresholdPct >= 10 &&
          incoming.alertThresholdPct <= 100
            ? Math.round(incoming.alertThresholdPct)
            : defaults[scope].alertThresholdPct,
        autoSyncToFinances:
          typeof incoming.autoSyncToFinances === 'boolean'
            ? incoming.autoSyncToFinances
            : defaults[scope].autoSyncToFinances,
        includeInGlobalFinances:
          typeof incoming.includeInGlobalFinances === 'boolean'
            ? incoming.includeInGlobalFinances
            : defaults[scope].includeInGlobalFinances,
        stockDefaultMinThreshold:
          typeof incoming.stockDefaultMinThreshold === 'number' &&
          Number.isFinite(incoming.stockDefaultMinThreshold) &&
          incoming.stockDefaultMinThreshold >= 0
            ? Math.round(incoming.stockDefaultMinThreshold)
            : defaults[scope].stockDefaultMinThreshold,
        agencyIsolatePersonal:
          typeof incoming.agencyIsolatePersonal === 'boolean'
            ? incoming.agencyIsolatePersonal
            : defaults[scope].agencyIsolatePersonal,
        compactDensity:
          typeof incoming.compactDensity === 'boolean'
            ? incoming.compactDensity
            : defaults[scope].compactDensity,
      };
    });
  } catch {
    // Fallback to defaults
  }
  return defaults;
}

export function saveServicePrefsPatch(
  scope: MicroserviceScope,
  patch: Partial<ScopedMicroserviceConfig>
): ServiceScopedSettingsMap {
  const current = loadServicePrefs();
  const next: ServiceScopedSettingsMap = {
    ...current,
    [scope]: {
      ...current[scope],
      ...patch,
    },
  };
  try {
    window.localStorage.setItem(SERVICE_PREFS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore write error
  }
  dispatchUnifiedPrefsUpdate();
  return next;
}

export function applyDocumentTheme(theme: ThemeMode, accent: AccentColor): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.classList.toggle('dark', theme === 'dark');
  root.dataset.accent = accent;
}

export function dispatchUnifiedPrefsUpdate(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(UNIFIED_PREFS_EVENT));
}

export function dispatchProfileUpdated(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(PROFILE_UPDATED_EVENT));
}

export async function updateUnifiedTheme(nextTheme: ThemeMode): Promise<void> {
  applyDocumentTheme(nextTheme, loadCachedAccent());
  await setThemeLocal(nextTheme);
  dispatchUnifiedPrefsUpdate();
}

export async function updateUnifiedAccent(nextAccent: AccentColor): Promise<void> {
  applyDocumentTheme(loadCachedTheme(), nextAccent);
  await setAccentLocal(nextAccent);
  dispatchUnifiedPrefsUpdate();
}

export async function updateUnifiedCurrency(nextCurrency: CurrencyCode): Promise<void> {
  cacheCurrency(nextCurrency);
  await setCurrencyLocal(nextCurrency);
  dispatchUnifiedPrefsUpdate();
}

export function isValidMicroserviceScope(val: string | null | undefined): val is MicroserviceScope {
  return (
    val === 'global' ||
    val === 'budget' ||
    val === 'agences' ||
    val === 'stock' ||
    val === 'finances' ||
    val === 'profile'
  );
}

export function loadLastFinancesScope(): MicroserviceScope {
  try {
    const raw = window.localStorage.getItem(FINANCES_SCOPE_STORAGE_KEY);
    if (isValidMicroserviceScope(raw) && raw !== 'finances') return raw;
  } catch {
    // Ignore
  }
  return 'global';
}

export function saveLastFinancesScope(scope: MicroserviceScope): void {
  try {
    window.localStorage.setItem(FINANCES_SCOPE_STORAGE_KEY, scope);
  } catch {
    // Ignore
  }
}

export function loadLastSettingsTarget(): MicroserviceScope {
  try {
    const raw = window.localStorage.getItem(SETTINGS_TARGET_STORAGE_KEY);
    if (isValidMicroserviceScope(raw)) return raw;
  } catch {
    // Ignore
  }
  return 'global';
}

export function saveLastSettingsTarget(target: MicroserviceScope): void {
  try {
    window.localStorage.setItem(SETTINGS_TARGET_STORAGE_KEY, target);
  } catch {
    // Ignore
  }
}

export function buildFinancesPath(
  scope: Exclude<MicroserviceScope, 'finances'> = 'global',
  returnTo?: string
): string {
  const params = new URLSearchParams();
  params.set('scope', scope);
  if (returnTo && returnTo.startsWith('/')) {
    params.set('returnTo', returnTo);
  }
  return `/finances?${params.toString()}`;
}

export function buildSettingsPath(
  target: MicroserviceScope = 'global',
  returnTo?: string
): string {
  const params = new URLSearchParams();
  params.set('target', target);
  if (returnTo && returnTo.startsWith('/')) {
    params.set('returnTo', returnTo);
  }
  return `/parametres?${params.toString()}`;
}

export function getUnifiedAccentPalette(accent: AccentColor, theme: ThemeMode): {
  primary: string;
  secondary: string;
  bright: string;
  soft: string;
  text: string;
} {
  const isDark = theme === 'dark';
  switch (accent) {
    case 'violet':
      return {
        primary: isDark ? '#8B5CF6' : '#7C3AED',
        secondary: isDark ? '#34D399' : '#059669',
        bright: '#A78BFA',
        soft: isDark ? '#1F1830' : '#F1ECFE',
        text: isDark ? '#C4B5FD' : '#6D28D9',
      };
    case 'orange':
      return {
        primary: isDark ? '#F97316' : '#EA580C',
        secondary: isDark ? '#34D399' : '#059669',
        bright: '#FB923C',
        soft: isDark ? '#2A1B12' : '#FEF1E7',
        text: isDark ? '#FDBA74' : '#C2410C',
      };
    case 'blue':
      return {
        primary: isDark ? '#3B82F6' : '#2563EB',
        secondary: isDark ? '#34D399' : '#059669',
        bright: '#60A5FA',
        soft: isDark ? '#151D2B' : '#EAF1FA',
        text: isDark ? '#93C5FD' : '#1D4ED8',
      };
    case 'mono':
      return {
        primary: isDark ? '#F4F4F5' : '#111113',
        secondary: isDark ? '#34D399' : '#059669',
        bright: '#34D399',
        soft: isDark ? '#22222A' : '#EFEFF3',
        text: isDark ? '#F4F4F5' : '#111113',
      };
    case 'green':
    default:
      return {
        primary: isDark ? '#10B981' : '#059669',
        secondary: isDark ? '#60A5FA' : '#2563EB',
        bright: '#34D399',
        soft: isDark ? '#13221C' : '#E7F4ED',
        text: isDark ? '#6EE7B7' : '#047857',
      };
  }
}

export function useUnifiedPrefs() {
  const [theme, setTheme] = useState<ThemeMode>(() => loadCachedTheme());
  const [accent, setAccent] = useState<AccentColor>(() => loadCachedAccent());
  const [currency, setCurrency] = useState<CurrencyCode>(() => loadCachedCurrency());
  const [servicePrefs, setServicePrefs] = useState<ServiceScopedSettingsMap>(() =>
    loadServicePrefs()
  );

  const syncFromStorage = useCallback(() => {
    const nextTheme = loadCachedTheme();
    const nextAccent = loadCachedAccent();
    const nextCurrency = loadCachedCurrency();
    applyDocumentTheme(nextTheme, nextAccent);
    setTheme(nextTheme);
    setAccent(nextAccent);
    setCurrency(nextCurrency);
    setServicePrefs(loadServicePrefs());
  }, []);

  useEffect(() => {
    syncFromStorage();
    const onCustom = () => syncFromStorage();
    const onStorage = () => syncFromStorage();
    window.addEventListener(UNIFIED_PREFS_EVENT, onCustom);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(UNIFIED_PREFS_EVENT, onCustom);
      window.removeEventListener('storage', onStorage);
    };
  }, [syncFromStorage]);

  const changeTheme = useCallback(async (next: ThemeMode) => {
    setTheme(next);
    await updateUnifiedTheme(next);
  }, []);

  const toggleTheme = useCallback(async () => {
    const next: ThemeMode = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    await updateUnifiedTheme(next);
  }, [theme]);

  const changeAccent = useCallback(async (next: AccentColor) => {
    setAccent(next);
    await updateUnifiedAccent(next);
  }, []);

  const changeCurrency = useCallback(async (next: CurrencyCode) => {
    setCurrency(next);
    await updateUnifiedCurrency(next);
  }, []);

  const updateScopedSettings = useCallback(
    (scope: MicroserviceScope, patch: Partial<ScopedMicroserviceConfig>) => {
      const next = saveServicePrefsPatch(scope, patch);
      setServicePrefs(next);
      return next;
    },
    []
  );

  return {
    theme,
    accent,
    currency,
    servicePrefs,
    accentPalette: getUnifiedAccentPalette(accent, theme),
    changeTheme,
    toggleTheme,
    changeAccent,
    changeCurrency,
    updateScopedSettings,
    syncFromStorage,
  };
}
