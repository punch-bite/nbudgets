import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  Check,
  ChevronRight,
  Database,
  Download,
  Landmark,
  Layers,
  LayoutGrid,
  Lock,
  LogOut,
  Moon,
  MoreHorizontal,
  Package,
  Palette,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
} from 'lucide-react';
import { navigateToApp } from '../components/AppSwitcher';
import { BottomSheetModal } from '../components/BottomSheetModal';
import { SettingsLogo } from '../components/MicroserviceLogos';
import { useSecurity } from '../components/SecurityProvider';
import { SelectField } from '../components/SelectField';
import { SettingsView } from '../components/SettingsView';
import { UserProfileModal } from '../components/UserProfileModal';
import { useAppUpdates } from '../hooks/useAppUpdates';
import { buildStockBackupPayload } from '../services/stockClient';
import {
  ACCENT_COLORS,
  BudgetProject,
  BudgetSettings,
  CURRENCIES,
  CurrencyCode,
  CustomCategory,
  DEFAULT_WALLETS,
  Expense,
  RecurringRule,
  ReminderTask,
  SavedInvoiceRecord,
  SavingsGoalSettings,
  UserProfile,
  WalletAccount,
} from '../types/expense';
import { exportExpensesToCsv } from '../utils/format';
import {
  GoogleAuthUser,
  googleSignIn,
  googleSignOut,
  initGoogleAuth,
} from '../utils/googleAuth';
import {
  LocalStorageEngine,
  clearExpensesLocal,
  exportLocalBackupJson,
  initLocalHiveDb,
  parseBackupJson,
  putAllCustomCategoriesLocal,
  putAllExpensesLocal,
  putAllProjectsLocal,
  putAllRecurringRulesLocal,
  putAllRemindersLocal,
  putAllSavedInvoicesLocal,
  putAllWalletsLocal,
  setBudgetsLocal,
  setSavingsGoalLocal,
  setUserProfileLocal,
} from '../utils/hiveDb';
import { getLastBackupAt } from '../utils/security';
import {
  MICROSERVICE_SCOPE_META,
  MicroserviceScope,
  buildFinancesPath,
  defaultScopedConfig,
  isValidMicroserviceScope,
  loadLastSettingsTarget,
  saveLastSettingsTarget,
  useUnifiedPrefs,
} from '../utils/unifiedTheme';

type SettingsSection = 'service' | 'apparence' | 'securite' | 'donnees';

const ALL_TARGETS: MicroserviceScope[] = ['global', 'budget', 'agences', 'stock', 'finances'];

function parseInitialParams(): { target: MicroserviceScope; returnTo: string | null } {
  if (typeof window === 'undefined') {
    return { target: 'global', returnTo: null };
  }
  const params = new URLSearchParams(window.location.search);
  const rawTarget = params.get('target');
  const target: MicroserviceScope = isValidMicroserviceScope(rawTarget)
    ? rawTarget
    : loadLastSettingsTarget();
  const rawReturn = params.get('returnTo');
  const returnTo = rawReturn && rawReturn.startsWith('/') ? rawReturn : null;
  return { target, returnTo };
}

export function SettingsApp() {
  const {
    hasSecurity,
    lockApp,
    pinConfig,
    setPinConfig,
    biometricConfig,
    setBiometricConfig,
    securityPrefs,
    updateSecurityPrefs,
  } = useSecurity();

  const {
    theme,
    accent,
    currency,
    servicePrefs,
    changeTheme,
    toggleTheme,
    changeAccent,
    changeCurrency,
    updateScopedSettings,
  } = useUnifiedPrefs();

  const appUpdates = useAppUpdates();

  const initialParams = useMemo(() => parseInitialParams(), []);
  const [target, setTarget] = useState<MicroserviceScope>(initialParams.target);
  const [returnTo, setReturnTo] = useState<string | null>(initialParams.returnTo);
  const [section, setSection] = useState<SettingsSection>('service');
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  // Local DB state for SettingsView
  const [storageEngine, setStorageEngine] = useState<LocalStorageEngine>('indexeddb');
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [reminders, setReminders] = useState<ReminderTask[]>([]);
  const [wallets, setWallets] = useState<WalletAccount[]>(DEFAULT_WALLETS);
  const [budgets, setBudgets] = useState<BudgetSettings>({ byCategory: {}, updatedAt: 0 });
  const [savingsGoal, setSavingsGoal] = useState<SavingsGoalSettings>({ updatedAt: 0 });
  const [recurringRules, setRecurringRules] = useState<RecurringRule[]>([]);
  const [invoices, setInvoices] = useState<SavedInvoiceRecord[]>([]);
  const [customCategories, setCustomCategories] = useState<CustomCategory[]>([]);
  const [projects, setProjects] = useState<BudgetProject[]>([]);
  const [userProfile, setUserProfile] = useState<UserProfile>({
    name: '',
    email: '',
    updatedAt: 0,
  });
  const [lastBackupAt, setLastBackupAt] = useState<number | null>(() => getLastBackupAt());
  const [profileModalOpen, setProfileModalOpen] = useState(false);

  // Google Drive Auth status (for Agences target & Global)
  const [driveUser, setDriveUser] = useState<GoogleAuthUser | null>(null);
  const [driveBusy, setDriveBusy] = useState(false);
  const [driveError, setDriveError] = useState('');
  const [stockBackupBusy, setStockBackupBusy] = useState(false);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 2600);
    return () => window.clearTimeout(id);
  }, [toast]);

  const loadDb = useCallback(async () => {
    const db = await initLocalHiveDb();
    setStorageEngine(db.engine);
    setExpenses(db.expenses);
    setReminders(db.reminders);
    setWallets(db.wallets.length > 0 ? db.wallets : DEFAULT_WALLETS);
    setBudgets(db.budgets);
    setSavingsGoal(db.savingsGoal);
    setRecurringRules(db.recurring);
    setInvoices(db.invoices);
    setCustomCategories(db.customCategories);
    setProjects(db.projects);
    setUserProfile(db.userProfile);
  }, []);

  useEffect(() => {
    void loadDb();
  }, [loadDb]);

  useEffect(() => {
    const unsubscribe = initGoogleAuth(
      (user) => {
        setDriveUser(user);
        setDriveError('');
      },
      () => {
        setDriveUser(null);
      }
    );
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    saveLastSettingsTarget(target);
    if (typeof window !== 'undefined' && window.location.pathname.startsWith('/parametres')) {
      const params = new URLSearchParams(window.location.search);
      params.set('target', target);
      if (returnTo) {
        params.set('returnTo', returnTo);
      } else {
        params.delete('returnTo');
      }
      const nextUrl = `/parametres?${params.toString()}`;
      if (window.location.pathname + window.location.search !== nextUrl) {
        window.history.replaceState({}, '', nextUrl);
      }
    }
  }, [target, returnTo]);

  useEffect(() => {
    const onPopState = () => {
      const next = parseInitialParams();
      setTarget(next.target);
      setReturnTo(next.returnTo);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Scroll cleanly to the selected system section inside SettingsView
  useEffect(() => {
    if (section === 'service') return;
    const anchorMap: Record<Exclude<SettingsSection, 'service'>, string> = {
      apparence: 'settings-section-appearance',
      securite: 'settings-section-security',
      donnees: 'settings-section-data',
    };
    const id = anchorMap[section];
    const timer = window.setTimeout(() => {
      document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
    return () => window.clearTimeout(timer);
  }, [section]);

  const currentTargetMeta = useMemo(
    () => MICROSERVICE_SCOPE_META.find((m) => m.id === target) || MICROSERVICE_SCOPE_META[0],
    [target]
  );

  const currentConfig = servicePrefs[target];

  const handleReturnToSource = useCallback(() => {
    if (returnTo) {
      navigateToApp(returnTo);
    } else if (target !== 'global') {
      navigateToApp(currentTargetMeta.path);
    } else {
      navigateToApp('/');
    }
  }, [currentTargetMeta.path, returnTo, target]);

  const handleExportJsonBackup = useCallback(() => {
    const ts = exportLocalBackupJson(expenses, currency, reminders, {
      wallets,
      budgets,
      savingsGoal,
      recurring: recurringRules,
      invoices,
      customCategories,
      projects,
      userProfile,
    });
    setLastBackupAt(ts);
    showToast('Sauvegarde JSON téléchargée');
  }, [
    budgets,
    currency,
    customCategories,
    expenses,
    invoices,
    projects,
    recurringRules,
    reminders,
    savingsGoal,
    showToast,
    userProfile,
    wallets,
  ]);

  const handleImportJson = useCallback(
    async (rawText: string): Promise<number> => {
      const parsed = parseBackupJson(rawText);
      const countAll =
        parsed.expenses.length +
        parsed.reminders.length +
        parsed.wallets.length +
        parsed.recurring.length +
        parsed.invoices.length +
        parsed.customCategories.length +
        parsed.projects.length;
      if (countAll === 0 && !parsed.budgets && !parsed.savingsGoal) {
        throw new Error('Aucune donnée valide dans ce fichier.');
      }

      if (parsed.expenses.length > 0) {
        const mergedMap = new Map<string, Expense>();
        for (const existing of expenses) mergedMap.set(existing.id, existing);
        for (const incoming of parsed.expenses) mergedMap.set(incoming.id, incoming);
        await putAllExpensesLocal(parsed.expenses);
        setExpenses(Array.from(mergedMap.values()));
      }
      if (parsed.reminders.length > 0) {
        const merged = new Map<string, ReminderTask>();
        for (const r of reminders) merged.set(r.id, r);
        for (const r of parsed.reminders) merged.set(r.id, r);
        await putAllRemindersLocal(parsed.reminders);
        setReminders(Array.from(merged.values()));
      }
      if (parsed.wallets.length > 0) {
        const merged = new Map<string, WalletAccount>();
        for (const w of wallets) merged.set(w.id, w);
        for (const w of parsed.wallets) merged.set(w.id, w);
        await putAllWalletsLocal(parsed.wallets);
        setWallets(Array.from(merged.values()));
      }
      if (parsed.recurring.length > 0) {
        const merged = new Map<string, RecurringRule>();
        for (const r of recurringRules) merged.set(r.id, r);
        for (const r of parsed.recurring) merged.set(r.id, r);
        await putAllRecurringRulesLocal(parsed.recurring);
        setRecurringRules(Array.from(merged.values()));
      }
      if (parsed.invoices.length > 0) {
        const merged = new Map<string, SavedInvoiceRecord>();
        for (const inv of invoices) merged.set(inv.id, inv);
        for (const inv of parsed.invoices) merged.set(inv.id, inv);
        await putAllSavedInvoicesLocal(parsed.invoices);
        setInvoices(Array.from(merged.values()).sort((a, b) => b.createdAt - a.createdAt));
      }
      if (parsed.customCategories.length > 0) {
        const merged = new Map<string, CustomCategory>();
        for (const c of customCategories) merged.set(c.id, c);
        for (const c of parsed.customCategories) merged.set(c.id, c);
        await putAllCustomCategoriesLocal(parsed.customCategories);
        setCustomCategories(Array.from(merged.values()));
      }
      if (parsed.projects.length > 0) {
        const merged = new Map<string, BudgetProject>();
        for (const p of projects) merged.set(p.id, p);
        for (const p of parsed.projects) merged.set(p.id, p);
        await putAllProjectsLocal(parsed.projects);
        setProjects(Array.from(merged.values()));
      }
      if (parsed.budgets) {
        setBudgets(parsed.budgets);
        await setBudgetsLocal(parsed.budgets);
      }
      if (parsed.savingsGoal) {
        setSavingsGoal(parsed.savingsGoal);
        await setSavingsGoalLocal(parsed.savingsGoal);
      }
      if (parsed.userProfile) {
        setUserProfile(parsed.userProfile);
        await setUserProfileLocal(parsed.userProfile);
      }
      if (parsed.currency) {
        await changeCurrency(parsed.currency);
      }

      showToast(`${countAll} élément(s) importé(s)`);
      return countAll;
    },
    [
      changeCurrency,
      customCategories,
      expenses,
      invoices,
      projects,
      recurringRules,
      reminders,
      showToast,
      wallets,
    ]
  );

  const handleClearAll = useCallback(() => {
    setExpenses([]);
    void clearExpensesLocal();
    showToast('Opérations locales vidées');
  }, [showToast]);

  const handleExportStockBackup = useCallback(async () => {
    if (stockBackupBusy) return;
    setStockBackupBusy(true);
    try {
      const payload = await buildStockBackupPayload();
      const blob = new Blob([JSON.stringify(payload, null, 2)], {
        type: 'application/json;charset=utf-8;',
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `n-budget-stock-sauvegarde-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      showToast('Sauvegarde Stock téléchargée');
    } catch {
      showToast('Impossible d’exporter les données Stock');
    } finally {
      setStockBackupBusy(false);
    }
  }, [showToast, stockBackupBusy]);

  const handleDriveSignIn = useCallback(async () => {
    setDriveBusy(true);
    setDriveError('');
    try {
      const result = await googleSignIn();
      setDriveUser(result.user);
      showToast('Google Drive connecté');
    } catch (err) {
      setDriveError(err instanceof Error ? err.message : 'Échec de connexion Google Drive.');
    } finally {
      setDriveBusy(false);
    }
  }, [showToast]);

  const handleDriveSignOut = useCallback(async () => {
    setDriveBusy(true);
    try {
      await googleSignOut();
      setDriveUser(null);
      showToast('Google Drive déconnecté');
    } finally {
      setDriveBusy(false);
    }
  }, [showToast]);

  const financesTargetScope: Exclude<MicroserviceScope, 'finances'> =
    target === 'finances' ? 'global' : target;

  const navItems: {
    id: SettingsSection;
    label: string;
    shortLabel: string;
    icon: typeof SlidersHorizontal;
  }[] = [
    { id: 'service', label: `Service · ${currentTargetMeta.shortLabel}`, shortLabel: 'Service', icon: SlidersHorizontal },
    { id: 'apparence', label: 'Apparence & Devise', shortLabel: 'Apparence', icon: Palette },
    { id: 'securite', label: 'Sécurité & PIN', shortLabel: 'Sécurité', icon: ShieldCheck },
    { id: 'donnees', label: 'Données & Sauvegardes', shortLabel: 'Données', icon: Database },
  ];

  return (
    <div className="min-h-screen bg-[#F5F5F7] dark:bg-[#0D0D10] text-[#111113] dark:text-[#F4F4F6] flex flex-col lg:flex-row">
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:flex lg:w-60 lg:flex-col lg:shrink-0 bg-white/90 dark:bg-[#141418] lg:sticky lg:top-0 lg:h-screen lg:px-4 lg:py-5 lg:justify-between">
        <div>
          <div className="flex items-center gap-3 px-2 mb-6">
            <SettingsLogo size={36} />
            <div className="min-w-0">
              <p className="text-[14px] font-bold tracking-tight text-[#111113] dark:text-[#F4F4F6] leading-tight">
                Paramètres
              </p>
              <p className="text-[11px] text-[#7A7A85] dark:text-[#8E8E98] truncate">
                Affecté · {currentTargetMeta.shortLabel}
              </p>
            </div>
          </div>

          <nav className="space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSection(item.id)}
                  className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-[13px] font-medium transition-colors cursor-pointer ${
                    active
                      ? 'nb-btn-accent font-semibold shadow-sm'
                      : 'text-[#6E6E77] dark:text-[#9898A3] hover:text-[#111113] dark:hover:text-[#F4F4F6] hover:bg-[#F5F5F7] dark:hover:bg-[#1C1C22]'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" strokeWidth={active ? 2.25 : 1.75} />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="mt-5 pt-4 space-y-1">
            <p className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-[0.06em] text-[#8E8E98]">
              Modules affectés
            </p>
            {returnTo && (
              <button
                type="button"
                onClick={handleReturnToSource}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-[12.5px] font-semibold nb-text-accent hover:bg-[#F5F5F7] dark:hover:bg-[#1C1C22] transition-colors cursor-pointer"
              >
                <ArrowLeft className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">Retour au service</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => navigateToApp(buildFinancesPath(financesTargetScope, '/parametres'))}
              className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-[12.5px] font-medium text-[#6E6E77] dark:text-[#9898A3] hover:text-[#111113] dark:hover:text-[#F4F4F6] hover:bg-[#F5F5F7] dark:hover:bg-[#1C1C22] transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-2.5 truncate">
                <Landmark className="h-4 w-4 shrink-0" />
                <span className="truncate">Finances · {currentTargetMeta.shortLabel}</span>
              </span>
              <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[#9CA3AF]" />
            </button>
            <button
              type="button"
              onClick={() => navigateToApp('/')}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-[12.5px] font-medium text-[#6E6E77] dark:text-[#9898A3] hover:text-[#111113] dark:hover:text-[#F4F4F6] hover:bg-[#F5F5F7] dark:hover:bg-[#1C1C22] transition-colors cursor-pointer"
            >
              <LayoutGrid className="h-4 w-4 shrink-0" />
              <span className="truncate">Tableau global</span>
            </button>
            <button
              type="button"
              onClick={() => navigateToApp('/services')}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-[12.5px] font-medium text-[#6E6E77] dark:text-[#9898A3] hover:text-[#111113] dark:hover:text-[#F4F4F6] hover:bg-[#F5F5F7] dark:hover:bg-[#1C1C22] transition-colors cursor-pointer"
            >
              <Layers className="h-4 w-4 shrink-0" />
              <span className="truncate">Tous les services</span>
            </button>
          </div>
        </div>

        <div className="space-y-2.5 pt-4">
          <SelectField
            aria-label="Devise"
            compact
            value={currency}
            onChange={(e) => void changeCurrency(e.target.value as CurrencyCode)}
          >
            {CURRENCIES.map((c) => (
              <option key={c.code} value={c.code}>
                {c.code} ({c.symbol})
              </option>
            ))}
          </SelectField>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void toggleTheme()}
              className="flex-1 h-9 flex items-center justify-center gap-1.5 rounded-lg bg-[#F5F5F7] dark:bg-[#1C1C22] text-[12px] font-medium text-[#52525B] dark:text-[#A1A1AA] hover:text-[#111113] dark:hover:text-[#F4F4F6] transition-colors cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
              <span>{theme === 'dark' ? 'Clair' : 'Sombre'}</span>
            </button>
            {hasSecurity && (
              <button
                type="button"
                onClick={lockApp}
                title="Verrouiller"
                className="h-9 w-9 flex items-center justify-center rounded-lg bg-[#F5F5F7] dark:bg-[#1C1C22] text-[#52525B] dark:text-[#A1A1AA] hover:text-[#111113] dark:hover:text-[#F4F4F6] transition-colors cursor-pointer"
              >
                <Lock className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Mobile Header */}
        <header className="lg:hidden sticky top-0 z-30 h-[54px] bg-[#F5F5F7]/90 dark:bg-[#0D0D10]/90 backdrop-blur-md px-4 flex items-center justify-between">
          <div className="flex items-center gap-2.5 min-w-0">
            <SettingsLogo size={30} />
            <div className="min-w-0">
              <p className="text-[14px] font-bold tracking-tight text-[#111113] dark:text-[#F4F4F6] leading-none truncate">
                Paramètres
              </p>
              <p className="text-[10.5px] font-medium text-[#6E6E77] dark:text-[#8E8E98] leading-tight mt-0.5 truncate">
                {currentTargetMeta.shortLabel}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {returnTo && (
              <button
                type="button"
                onClick={handleReturnToSource}
                aria-label="Retour au microservice"
                title="Retour au microservice"
                className="h-10 w-10 flex items-center justify-center rounded-lg nb-text-accent hover:bg-black/[0.04] dark:hover:bg-white/[0.06] cursor-pointer"
              >
                <ArrowLeft className="h-[18px] w-[18px]" />
              </button>
            )}
            <button
              type="button"
              onClick={() => void toggleTheme()}
              aria-label="Basculer le thème"
              className="h-10 w-10 flex items-center justify-center rounded-lg text-[#52525B] dark:text-[#A1A1AA] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="h-[18px] w-[18px]" /> : <Moon className="h-[18px] w-[18px]" />}
            </button>
            {hasSecurity && (
              <button
                type="button"
                onClick={lockApp}
                aria-label="Verrouiller"
                className="h-10 w-10 flex items-center justify-center rounded-lg text-[#52525B] dark:text-[#A1A1AA] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] cursor-pointer"
              >
                <Lock className="h-[18px] w-[18px]" />
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 px-4 lg:px-8 pt-3 lg:pt-6 pb-24 lg:pb-8 max-w-6xl w-full mx-auto space-y-4 lg:space-y-5">
          {/* Dynamic Target Affectation Selector */}
          <section className="bg-white dark:bg-[#141418] rounded-lg p-3 sm:p-3.5 shadow-[0_1px_2px_rgba(0,0,0,0.03)] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="h-3.5 w-3.5 nb-text-accent shrink-0" />
                <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#7A7A85] dark:text-[#8E8E98]">
                  Cible des paramètres
                </p>
              </div>
              <p className="text-[12.5px] font-medium text-[#111113] dark:text-[#F4F4F6] mt-0.5 truncate">
                {currentTargetMeta.label} — {currentTargetMeta.description}
              </p>
            </div>

            <div className="flex items-center gap-1 flex-wrap">
              {ALL_TARGETS.map((itemTarget) => {
                const meta = MICROSERVICE_SCOPE_META.find((m) => m.id === itemTarget)!;
                const active = target === itemTarget;
                return (
                  <button
                    key={itemTarget}
                    type="button"
                    onClick={() => {
                      setTarget(itemTarget);
                      setSection('service');
                    }}
                    className={`h-8 px-2.5 rounded-lg text-[11.5px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'nb-btn-accent shadow-xs'
                        : 'bg-[#F5F5F7] dark:bg-[#1C1C22] text-[#6E6E77] dark:text-[#A1A1AA] hover:text-[#111113] dark:hover:text-[#F4F4F6]'
                    }`}
                  >
                    {meta.shortLabel}
                  </button>
                );
              })}
              {target !== 'global' && (
                <button
                  type="button"
                  onClick={() => navigateToApp(currentTargetMeta.path)}
                  className="h-8 px-2.5 rounded-lg text-[11.5px] font-semibold nb-text-accent hover:bg-black/[0.04] dark:hover:bg-white/[0.06] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <span>Ouvrir</span>
                  <ArrowRight className="h-3 w-3" />
                </button>
              )}
            </div>
          </section>

          {section === 'service' ? (
            <div className="space-y-4">
              {/* Scoped Service Rules */}
              <section className="bg-white dark:bg-[#141418] rounded-lg p-4 sm:p-5 shadow-[0_1px_2px_rgba(0,0,0,0.03)] space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-[14px] font-semibold text-[#111113] dark:text-[#F4F4F6]">
                      Règles affectées · {currentTargetMeta.label}
                    </h2>
                    <p className="text-[11.5px] text-[#7A7A85] dark:text-[#8E8E98]">
                      Ces réglages s’appliquent immédiatement au microservice sélectionné.
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        updateScopedSettings(target, defaultScopedConfig(target));
                        showToast(`Réglages ${currentTargetMeta.shortLabel} réinitialisés`);
                      }}
                      className="h-8 px-2.5 rounded-lg bg-[#F5F5F7] dark:bg-[#1C1C22] text-[12px] font-medium text-[#6E6E77] dark:text-[#A1A1AA] hover:text-[#111113] dark:hover:text-[#F4F4F6] inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>Par défaut</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        navigateToApp(buildFinancesPath(financesTargetScope, '/parametres'))
                      }
                      className="h-8 px-3 rounded-lg nb-btn-accent text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Landmark className="h-3.5 w-3.5" />
                      <span>Finances · {currentTargetMeta.shortLabel}</span>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-[11px] font-medium text-[#7A7A85] dark:text-[#8E8E98] mb-1">
                      Compte financier affecté par défaut
                    </label>
                    <SelectField
                      aria-label="Compte financier affecté par défaut"
                      compact
                      value={currentConfig.defaultWalletId || ''}
                      onChange={(e) => {
                        updateScopedSettings(target, {
                          defaultWalletId: e.target.value || undefined,
                        });
                        showToast('Compte par défaut mis à jour');
                      }}
                    >
                      <option value="">Automatique (selon mode de paiement)</option>
                      {wallets.map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.name}
                        </option>
                      ))}
                    </SelectField>
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-[#7A7A85] dark:text-[#8E8E98] mb-1">
                      Seuil d’alerte budgétaire ({currentConfig.alertThresholdPct}%)
                    </label>
                    <div className="grid grid-cols-5 gap-1">
                      {[70, 80, 85, 90, 100].map((pct) => {
                        const selected = currentConfig.alertThresholdPct === pct;
                        return (
                          <button
                            key={pct}
                            type="button"
                            onClick={() => {
                              updateScopedSettings(target, { alertThresholdPct: pct });
                              showToast(`Seuil fixé à ${pct}%`);
                            }}
                            className={`h-10 rounded-lg text-[12px] font-semibold tabular-nums cursor-pointer ${
                              selected
                                ? 'nb-btn-accent'
                                : 'bg-[#F5F5F7] dark:bg-[#1C1C22] text-[#6E6E77] dark:text-[#A1A1AA]'
                            }`}
                          >
                            {pct}%
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="flex items-center justify-between gap-3 rounded-lg bg-[#F5F5F7] dark:bg-[#1C1C22] p-3">
                    <div className="min-w-0">
                      <p className="text-[12.5px] font-semibold text-[#111113] dark:text-[#F4F4F6] truncate">
                        Sync. auto Finances
                      </p>
                      <p className="text-[11px] text-[#7A7A85] dark:text-[#8E8E98] truncate">
                        Comptabiliser sans ressaisie
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={currentConfig.autoSyncToFinances}
                      onClick={() =>
                        updateScopedSettings(target, {
                          autoSyncToFinances: !currentConfig.autoSyncToFinances,
                        })
                      }
                      className={`h-6 w-11 rounded-full p-0.5 transition-colors shrink-0 cursor-pointer ${
                        currentConfig.autoSyncToFinances
                          ? 'nb-fill-accent'
                          : 'bg-[#D1D1D6] dark:bg-[#3A3A44]'
                      }`}
                    >
                      <span
                        className={`block h-5 w-5 rounded-full bg-white shadow transition-transform ${
                          currentConfig.autoSyncToFinances ? 'translate-x-5' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-3 rounded-lg bg-[#F5F5F7] dark:bg-[#1C1C22] p-3">
                    <div className="min-w-0">
                      <p className="text-[12.5px] font-semibold text-[#111113] dark:text-[#F4F4F6] truncate">
                        Consolidation globale
                      </p>
                      <p className="text-[11px] text-[#7A7A85] dark:text-[#8E8E98] truncate">
                        Inclure au tableau d’accueil
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={currentConfig.includeInGlobalFinances}
                      onClick={() =>
                        updateScopedSettings(target, {
                          includeInGlobalFinances: !currentConfig.includeInGlobalFinances,
                        })
                      }
                      className={`h-6 w-11 rounded-full p-0.5 transition-colors shrink-0 cursor-pointer ${
                        currentConfig.includeInGlobalFinances
                          ? 'nb-fill-accent'
                          : 'bg-[#D1D1D6] dark:bg-[#3A3A44]'
                      }`}
                    >
                      <span
                        className={`block h-5 w-5 rounded-full bg-white shadow transition-transform ${
                          currentConfig.includeInGlobalFinances ? 'translate-x-5' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-3 rounded-lg bg-[#F5F5F7] dark:bg-[#1C1C22] p-3">
                    <div className="min-w-0">
                      <p className="text-[12.5px] font-semibold text-[#111113] dark:text-[#F4F4F6] truncate">
                        Densité compacte
                      </p>
                      <p className="text-[11px] text-[#7A7A85] dark:text-[#8E8E98] truncate">
                        Listes et tableaux corporate
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={currentConfig.compactDensity}
                      onClick={() =>
                        updateScopedSettings(target, {
                          compactDensity: !currentConfig.compactDensity,
                        })
                      }
                      className={`h-6 w-11 rounded-full p-0.5 transition-colors shrink-0 cursor-pointer ${
                        currentConfig.compactDensity
                          ? 'nb-fill-accent'
                          : 'bg-[#D1D1D6] dark:bg-[#3A3A44]'
                      }`}
                    >
                      <span
                        className={`block h-5 w-5 rounded-full bg-white shadow transition-transform ${
                          currentConfig.compactDensity ? 'translate-x-5' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>
                </div>
              </section>

              {/* Contextual Stock Settings */}
              {(target === 'stock' || target === 'global') && (
                <section className="bg-white dark:bg-[#141418] rounded-lg p-4 sm:p-5 shadow-[0_1px_2px_rgba(0,0,0,0.03)] space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span className="h-8 w-8 rounded-lg nb-bg-accent-soft nb-text-accent flex items-center justify-center shrink-0">
                        <Package className="h-4 w-4" />
                      </span>
                      <div>
                        <h3 className="text-[13.5px] font-semibold text-[#111113] dark:text-[#F4F4F6]">
                          Paramètres Stock &amp; Facturation
                        </h3>
                        <p className="text-[11px] text-[#7A7A85] dark:text-[#8E8E98]">
                          Seuil d’alerte des nouveaux articles et export complet de l’inventaire.
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={stockBackupBusy}
                      onClick={() => void handleExportStockBackup()}
                      className="h-8 px-3 rounded-lg bg-[#F5F5F7] dark:bg-[#1C1C22] text-[12px] font-semibold text-[#111113] dark:text-[#F4F4F6] inline-flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
                    >
                      <Download className="h-3.5 w-3.5 nb-text-accent" />
                      <span>{stockBackupBusy ? 'Export...' : 'Sauvegarde Stock JSON'}</span>
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-[#F5F5F7] dark:bg-[#1C1C22] p-3">
                    <div>
                      <p className="text-[12.5px] font-semibold text-[#111113] dark:text-[#F4F4F6]">
                        Seuil stock faible par défaut
                      </p>
                      <p className="text-[11px] text-[#7A7A85] dark:text-[#8E8E98]">
                        Quantité minimale avant alerte lors de la création d’un article ({currentConfig.stockDefaultMinThreshold} unités)
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {[3, 5, 10, 20].map((qty) => {
                        const selected = currentConfig.stockDefaultMinThreshold === qty;
                        return (
                          <button
                            key={qty}
                            type="button"
                            onClick={() => {
                              updateScopedSettings('stock', { stockDefaultMinThreshold: qty });
                              if (target === 'global') {
                                updateScopedSettings('global', { stockDefaultMinThreshold: qty });
                              }
                              showToast(`Seuil stock par défaut : ${qty}`);
                            }}
                            className={`h-8 px-2.5 rounded-lg text-[12px] font-semibold tabular-nums cursor-pointer ${
                              selected
                                ? 'nb-btn-accent'
                                : 'bg-white dark:bg-[#25252D] text-[#52525B] dark:text-[#A1A1AA]'
                            }`}
                          >
                            {qty}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </section>
              )}

              {/* Contextual Agencies & Google Drive Settings */}
              {(target === 'agences' || target === 'global') && (
                <section className="bg-white dark:bg-[#141418] rounded-lg p-4 sm:p-5 shadow-[0_1px_2px_rgba(0,0,0,0.03)] space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span className="h-8 w-8 rounded-lg nb-bg-accent-soft nb-text-accent flex items-center justify-center shrink-0">
                        <Building2 className="h-4 w-4" />
                      </span>
                      <div>
                        <h3 className="text-[13.5px] font-semibold text-[#111113] dark:text-[#F4F4F6]">
                          Agences &amp; Google Drive
                        </h3>
                        <p className="text-[11px] text-[#7A7A85] dark:text-[#8E8E98]">
                          Gestion de l’accès Drive et séparation des budgets collaboratifs.
                        </p>
                      </div>
                    </div>

                    {driveUser ? (
                      <button
                        type="button"
                        disabled={driveBusy}
                        onClick={() => void handleDriveSignOut()}
                        className="h-8 px-3 rounded-lg bg-[#FFF1F2] dark:bg-[#881337]/30 text-[12px] font-semibold text-[#BE123C] dark:text-[#FDA4AF] inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <LogOut className="h-3.5 w-3.5" />
                        <span>Déconnecter Drive</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={driveBusy}
                        onClick={() => void handleDriveSignIn()}
                        className="h-8 px-3 rounded-lg nb-btn-accent text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <span>{driveBusy ? 'Connexion...' : 'Connecter Google Drive'}</span>
                      </button>
                    )}
                  </div>

                  {driveError && (
                    <p className="text-[12px] font-medium text-[#BE123C] dark:text-[#FDA4AF]">
                      {driveError}
                    </p>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="rounded-lg bg-[#F5F5F7] dark:bg-[#1C1C22] p-3">
                      <p className="text-[11px] font-medium text-[#7A7A85] dark:text-[#8E8E98]">
                        Session Google Drive
                      </p>
                      <p className="text-[12.5px] font-semibold text-[#111113] dark:text-[#F4F4F6] mt-0.5 truncate">
                        {driveUser
                          ? driveUser.email || driveUser.displayName || 'Compte connecté'
                          : 'Non connecté (requis pour ouvrir Agences)'}
                      </p>
                    </div>

                    <div className="flex items-center justify-between gap-3 rounded-lg bg-[#F5F5F7] dark:bg-[#1C1C22] p-3">
                      <div className="min-w-0">
                        <p className="text-[12.5px] font-semibold text-[#111113] dark:text-[#F4F4F6] truncate">
                          Isoler des comptes persos
                        </p>
                        <p className="text-[11px] text-[#7A7A85] dark:text-[#8E8E98] truncate">
                          Ne pas mélanger avec Budget
                        </p>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={servicePrefs.agences.agencyIsolatePersonal}
                        onClick={() =>
                          updateScopedSettings('agences', {
                            agencyIsolatePersonal: !servicePrefs.agences.agencyIsolatePersonal,
                          })
                        }
                        className={`h-6 w-11 rounded-full p-0.5 transition-colors shrink-0 cursor-pointer ${
                          servicePrefs.agences.agencyIsolatePersonal
                            ? 'nb-fill-accent'
                            : 'bg-[#D1D1D6] dark:bg-[#3A3A44]'
                        }`}
                      >
                        <span
                          className={`block h-5 w-5 rounded-full bg-white shadow transition-transform ${
                            servicePrefs.agences.agencyIsolatePersonal
                              ? 'translate-x-5'
                              : 'translate-x-0'
                          }`}
                        />
                      </button>
                    </div>
                  </div>
                </section>
              )}

              {/* Quick Shared Theme Bar (live sync across all microservices) */}
              <section className="bg-white dark:bg-[#141418] rounded-lg p-4 sm:p-5 shadow-[0_1px_2px_rgba(0,0,0,0.03)] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-[13.5px] font-semibold text-[#111113] dark:text-[#F4F4F6]">
                      Thème unifié de toute la suite
                    </h3>
                    <p className="text-[11px] text-[#7A7A85] dark:text-[#8E8E98]">
                      Le mode et l’accentuation choisis s’appliquent instantanément sur tous les microservices.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSection('apparence')}
                    className="h-8 px-3 rounded-lg bg-[#F5F5F7] dark:bg-[#1C1C22] text-[12px] font-semibold nb-text-accent cursor-pointer"
                  >
                    Tous les réglages système
                  </button>
                </div>

                <div className="grid grid-cols-5 gap-1.5">
                  {ACCENT_COLORS.map((item) => {
                    const selected = accent === item.id;
                    const swatchHex = theme === 'dark' ? item.bright : item.swatch;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          void changeAccent(item.id);
                          showToast(`Accentuation : ${item.label}`);
                        }}
                        className={`flex min-h-[50px] flex-col items-center justify-center gap-1 rounded-lg px-1.5 py-2 transition-all cursor-pointer ${
                          selected
                            ? 'bg-[#F5F5F7] dark:bg-[#22222A] ring-1 ring-[#111113]/20 dark:ring-white/25'
                            : 'bg-[#F5F5F7]/60 dark:bg-[#1B1B20] hover:bg-[#ECECF2] dark:hover:bg-[#23232A]'
                        }`}
                      >
                        <span
                          className="h-5 w-5 rounded-full flex items-center justify-center"
                          style={{ backgroundColor: swatchHex }}
                        >
                          {selected && (
                            <Check
                              className="h-3 w-3"
                              strokeWidth={2.8}
                              style={{
                                color:
                                  theme === 'dark' && item.id === 'mono' ? '#0C0C0E' : '#FFFFFF',
                              }}
                            />
                          )}
                        </span>
                        <span className="text-[10.5px] font-medium truncate">{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              </section>
            </div>
          ) : (
            <SettingsView
              hideHeader
              onBack={() => setSection('service')}
              currency={currency}
              theme={theme}
              accent={accent}
              expenseCount={expenses.length}
              storageEngine={storageEngine}
              onChangeCurrency={(c) => {
                void changeCurrency(c);
                showToast(`Devise : ${c}`);
              }}
              onChangeTheme={(t) => {
                void changeTheme(t);
              }}
              onChangeAccent={(a) => {
                void changeAccent(a);
                showToast('Couleur du thème mise à jour');
              }}
              onExportCsv={() => exportExpensesToCsv(expenses, currency, customCategories)}
              onExportJson={handleExportJsonBackup}
              onImportJson={handleImportJson}
              onClearAll={handleClearAll}
              onOpenReport={() => navigateToApp('/budget?tab=rapports')}
              onOpenLegal={() => navigateToApp('/budget?tab=legal')}
              pinConfig={pinConfig}
              onPinConfigChange={(next) => {
                setPinConfig(next);
                showToast(next ? 'Code PIN activé' : 'Code PIN retiré');
              }}
              biometricConfig={biometricConfig}
              onBiometricConfigChange={(next) => {
                setBiometricConfig(next);
                showToast(next ? 'Biométrie activée' : 'Biométrie retirée');
              }}
              onLockNow={lockApp}
              securityPrefs={securityPrefs}
              onChangeSecurityPrefs={(next) => {
                updateSecurityPrefs(next);
                showToast('Sécurité mise à jour');
              }}
              lastBackupAt={lastBackupAt}
              appUpdates={appUpdates}
              userProfile={userProfile}
              onOpenEditProfile={() => setProfileModalOpen(true)}
            />
          )}
        </main>
      </div>

      {/* Mobile Bottom Bar — 5 Slots */}
      <nav
        aria-label="Navigation Paramètres"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-30 min-h-16 bg-white/95 dark:bg-[#141418]/95 backdrop-blur-xl shadow-[0_-4px_24px_rgba(0,0,0,0.06)] dark:shadow-[0_-4px_24px_rgba(0,0,0,0.45)] pb-[max(env(safe-area-inset-bottom),6px)]"
      >
        <div className="h-full max-w-lg mx-auto px-2 pt-1.5 grid grid-cols-5 items-center">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSection(item.id)}
                className={`flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-lg transition-colors cursor-pointer ${
                  active ? 'nb-text-accent' : 'text-[#6E6E77] dark:text-[#9898A3]'
                }`}
              >
                <span
                  className={`h-7 px-3 rounded-lg flex items-center justify-center transition-colors ${
                    active ? 'nb-btn-accent shadow-xs' : ''
                  }`}
                >
                  <Icon className="h-[18px] w-[18px]" strokeWidth={active ? 2.25 : 1.75} />
                </span>
                <span className="text-[10.5px] font-semibold tracking-tight leading-none truncate">
                  {item.shortLabel}
                </span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => setMoreMenuOpen(true)}
            className={`flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-lg transition-colors cursor-pointer ${
              moreMenuOpen ? 'nb-text-accent' : 'text-[#6E6E77] dark:text-[#9898A3]'
            }`}
          >
            <span className="h-7 px-3 rounded-lg flex items-center justify-center">
              <MoreHorizontal className="h-[18px] w-[18px]" strokeWidth={2} />
            </span>
            <span className="text-[10.5px] font-semibold tracking-tight leading-none">Plus</span>
          </button>
        </div>
      </nav>

      {/* Plus Bottom Sheet */}
      <BottomSheetModal
        open={moreMenuOpen}
        onClose={() => setMoreMenuOpen(false)}
        title="Paramètres · Affectation & Suite"
      >
        <div className="space-y-4">
          <div className="space-y-1.5">
            <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#7A7A85] dark:text-[#8E8E98]">
              Affecter Paramètres à un service
            </p>
            <div className="grid grid-cols-2 gap-2">
              {ALL_TARGETS.map((itemTarget) => {
                const meta = MICROSERVICE_SCOPE_META.find((m) => m.id === itemTarget)!;
                const active = target === itemTarget;
                return (
                  <button
                    key={itemTarget}
                    type="button"
                    onClick={() => {
                      setTarget(itemTarget);
                      setSection('service');
                      setMoreMenuOpen(false);
                    }}
                    className={`h-10 px-3 rounded-lg text-[12.5px] font-semibold cursor-pointer ${
                      active
                        ? 'nb-btn-accent'
                        : 'bg-[#F5F5F7] dark:bg-[#1C1C22] text-[#111113] dark:text-[#F4F4F6]'
                    }`}
                  >
                    {meta.shortLabel}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1.5">
            <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#7A7A85] dark:text-[#8E8E98]">
              Navigation suite
            </p>
            {returnTo && (
              <button
                type="button"
                onClick={() => {
                  setMoreMenuOpen(false);
                  handleReturnToSource();
                }}
                className="w-full flex items-center justify-between px-3.5 py-3 rounded-lg nb-bg-accent-soft nb-text-accent text-[13px] font-semibold cursor-pointer"
              >
                <span className="flex items-center gap-2.5">
                  <ArrowLeft className="h-4 w-4" />
                  <span>Retour au microservice source</span>
                </span>
                <ChevronRight className="h-4 w-4" />
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setMoreMenuOpen(false);
                navigateToApp(buildFinancesPath(financesTargetScope, '/parametres'));
              }}
              className="w-full flex items-center justify-between px-3.5 py-3 rounded-lg bg-[#F5F5F7] dark:bg-[#1C1C22] text-[13px] font-semibold text-[#111113] dark:text-[#F4F4F6] cursor-pointer"
            >
              <span className="flex items-center gap-2.5">
                <Landmark className="h-4 w-4 nb-text-accent" />
                <span>Finances · {currentTargetMeta.shortLabel}</span>
              </span>
              <ChevronRight className="h-4 w-4 text-[#9CA3AF]" />
            </button>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setMoreMenuOpen(false);
                  navigateToApp('/');
                }}
                className="h-11 px-3 rounded-lg bg-[#F5F5F7] dark:bg-[#1C1C22] flex items-center justify-center gap-2 text-[12.5px] font-semibold text-[#111113] dark:text-[#F4F4F6] cursor-pointer"
              >
                <LayoutGrid className="h-4 w-4 nb-text-accent" />
                <span>Accueil</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMoreMenuOpen(false);
                  navigateToApp('/services');
                }}
                className="h-11 px-3 rounded-lg bg-[#F5F5F7] dark:bg-[#1C1C22] flex items-center justify-center gap-2 text-[12.5px] font-semibold text-[#111113] dark:text-[#F4F4F6] cursor-pointer"
              >
                <Layers className="h-4 w-4 nb-text-accent" />
                <span>Services</span>
              </button>
            </div>
          </div>
        </div>
      </BottomSheetModal>

      <UserProfileModal
        open={profileModalOpen}
        mode="edit"
        initialProfile={userProfile}
        onSave={({ name, email }) => {
          const next: UserProfile = { name, email, updatedAt: Date.now() };
          setUserProfile(next);
          void setUserProfileLocal(next);
          setProfileModalOpen(false);
          showToast('Profil mis à jour');
        }}
        onClose={() => setProfileModalOpen(false)}
      />

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 lg:bottom-6 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-lg bg-[#111113] dark:bg-[#F4F4F6] text-white dark:text-[#111113] text-[12.5px] font-semibold shadow-lg pointer-events-none"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
