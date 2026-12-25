/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  Bell,
  CheckCircle2,
  ChevronRight,
  Compass,
  FileJson,
  FileText,
  FolderKanban,
  History,
  Home,
  Landmark,
  Layers,
  LayoutGrid,
  Lock,
  Mail,
  Mic,
  Moon,
  MoreHorizontal,
  Plus,
  RefreshCw,
  Scale,
  Settings,
  Share2,
  Sun,
  Wallet,
  X,
} from 'lucide-react';
import { AlarmModal } from './components/AlarmModal';
import { navigateToApp } from './components/AppSwitcher';
import { BottomSheetModal } from './components/BottomSheetModal';
import { DashboardView } from './components/DashboardView';
import { ExpenseForm, ExpenseFormValues } from './components/ExpenseForm';
import { FinancesSubTab, FinancesView } from './components/FinancesView';
import { HistoryView } from './components/HistoryView';
import { HomeView } from './components/HomeView';
import { LegalView } from './components/LegalView';
import { NBudgetLogo } from './components/NBudgetLogo';
import { OnboardingStage } from './components/OnboardingStage';
import { PWAInstallButton } from './components/PWAInstallButton';
import { ProjectQuickLogRequest, ProjectsView } from './components/ProjectsView';
import { ReminderForm, ReminderFormValues } from './components/ReminderForm';
import { RemindersView } from './components/RemindersView';
import { ReportView } from './components/ReportView';
import { useSecurity } from './components/SecurityProvider';
import { SettingsView } from './components/SettingsView';
import { ShareAppModal } from './components/ShareAppModal';
import { SplashScreen } from './components/SplashScreen';
import { UserProfileModal } from './components/UserProfileModal';
import { VoiceAssistantModal } from './components/VoiceAssistantModal';
import { VoiceEntryKind } from './utils/voiceParser';
import {
  AccentColor,
  ActiveTab,
  BudgetProject,
  BudgetSettings,
  CurrencyCode,
  CustomCategory,
  DEFAULT_WALLETS,
  Expense,
  ExpenseCategory,
  PaymentMethod,
  RecurringRule,
  ReminderFrequency,
  ReminderTask,
  SavedInvoiceRecord,
  SavingsGoalSettings,
  ThemeMode,
  UserProfile,
  WalletAccount,
  inferWalletIdFromPayment,
} from './types/expense';
import {
  NotificationPermissionState,
  getNextUpcomingReminder,
  getNotificationPermission,
  isReminderCompletedToday,
  isReminderDueOnDate,
  playAlarmChime,
  requestNotificationPermission,
  sendSystemNotification,
} from './utils/alarm';
import { runDueRecurringRules } from './utils/finance';
import {
  exportExpensesToCsv,
  formatCurrency,
  getCurrentTimeString,
  getTodayKey,
} from './utils/format';
import {
  LocalStorageEngine,
  clearEntireLocalDatabase,
  clearExpensesLocal,
  deleteCustomCategoryLocal,
  deleteExpenseLocal,
  deleteProjectLocal,
  deleteRecurringRuleLocal,
  deleteReminderLocal,
  deleteSavedInvoiceLocal,
  deleteWalletLocal,
  exportLocalBackupJson,
  initLocalHiveDb,
  isValidUserEmail,
  loadCachedAccent,
  loadCachedTheme,
  parseBackupJson,
  putAllCustomCategoriesLocal,
  putAllExpensesLocal,
  putAllProjectsLocal,
  putAllRecurringRulesLocal,
  putAllRemindersLocal,
  putAllSavedInvoicesLocal,
  putAllWalletsLocal,
  putCustomCategoryLocal,
  putExpenseLocal,
  putProjectLocal,
  putRecurringRuleLocal,
  putReminderLocal,
  putSavedInvoiceLocal,
  putWalletLocal,
  setAccentLocal,
  setBudgetsLocal,
  setCurrencyLocal,
  setSavingsGoalLocal,
  setThemeLocal,
  setUserProfileLocal,
} from './utils/hiveDb';
import {
  checkNativeNotificationPermission,
  hideNativeSplash,
  isNativeApp,
  syncNativeReminders,
  syncNativeStatusBar,
} from './utils/native';
import {
  SecurityPrefs,
  dismissBackupReminderForMonth,
  getLastBackupAt,
  isBackupReminderDue,
  sanitizePlainText,
} from './utils/security';
import { fetchUserProfileRemote, syncUserProfileRemote } from './utils/profileSync';
import { ANDROID_APP_IDENTITY } from './utils/androidAppSpec';
import { emitTelemetryEvent } from './services/telemetryClient';
import { useAppUpdates } from './hooks/useAppUpdates';
import {
  buildFinancesPath,
  buildSettingsPath,
  updateUnifiedAccent,
  updateUnifiedCurrency,
  updateUnifiedTheme,
} from './utils/unifiedTheme';

const SHORTCUT_TABS: readonly ActiveTab[] = [
  'tableau',
  'ajouter',
  'historique',
  'finances',
  'projets',
  'agences',
  'stock',
  'rapports',
  'rappels',
  'parametres',
  'legal',
];

function readInitialShortcutTab(): ActiveTab {
  if (typeof window === 'undefined') return 'tableau';
  try {
    const param = new URLSearchParams(window.location.search).get('tab');
    if (param && (SHORTCUT_TABS as readonly string[]).includes(param)) {
      return param as ActiveTab;
    }
  } catch {
    // ignore invalid URL search params
  }
  return 'tableau';
}

const ONBOARDING_SEEN_KEY = 'nbudget_onboarding_seen_v1';

function readOnboardingSeen(): boolean {
  try {
    return window.localStorage.getItem(ONBOARDING_SEEN_KEY) === '1';
  } catch {
    return false;
  }
}

function markOnboardingSeen(): void {
  try {
    window.localStorage.setItem(ONBOARDING_SEEN_KEY, '1');
  } catch {
    // ignore storage quota errors
  }
}

function generateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export default function App() {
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
  const [currency, setCurrency] = useState<CurrencyCode>('EUR');
  const [theme, setTheme] = useState<ThemeMode>(() => loadCachedTheme());
  const [accent, setAccent] = useState<AccentColor>(() => loadCachedAccent());
  const [storageEngine, setStorageEngine] = useState<LocalStorageEngine>('indexeddb');
  const [dbReady, setDbReady] = useState(false);
  const {
    pinConfig,
    biometricConfig,
    hasSecurity,
    isLocked,
    securityPrefs,
    setPinConfig,
    setBiometricConfig,
    updateSecurityPrefs,
    lockApp,
  } = useSecurity();
  const [showOnboarding, setShowOnboarding] = useState<boolean>(false);
  const [onboardingKey, setOnboardingKey] = useState(0);
  const [showSplash, setShowSplash] = useState<boolean>(false);
  const [splashKey, setSplashKey] = useState(0);

  const [activeTab, setActiveTab] = useState<ActiveTab>(() => readInitialShortcutTab());
  const [financesInitialTab, setFinancesInitialTab] = useState<FinancesSubTab>('portefeuilles');
  const [addPrefillWalletId, setAddPrefillWalletId] = useState<string | undefined>(undefined);
  const [selectedDate, setSelectedDate] = useState<string>(() => getTodayKey());
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [quickLogReminder, setQuickLogReminder] = useState<ReminderTask | null>(null);
  const [projectQuickLog, setProjectQuickLog] = useState<ProjectQuickLogRequest | null>(null);
  const [reminderSheetOpen, setReminderSheetOpen] = useState(false);
  const [editingReminder, setEditingReminder] = useState<ReminderTask | null>(null);
  const [ringingReminder, setRingingReminder] = useState<ReminderTask | null>(null);
  const [voiceSheet, setVoiceSheet] = useState<{ open: boolean; kind?: VoiceEntryKind }>({
    open: false,
  });
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [profileModalState, setProfileModalState] = useState<{
    open: boolean;
    mode: 'prompt' | 'edit';
  }>({ open: false, mode: 'prompt' });
  const [toast, setToast] = useState<string | null>(null);
  const [notificationPermission, setNotificationPermission] =
    useState<NotificationPermissionState>(() => getNotificationPermission());

  const appUnlocked = hasSecurity && !isLocked;
  const [lastBackupAt, setLastBackupAt] = useState<number | null>(() => getLastBackupAt());
  const [backupBannerDismissed, setBackupBannerDismissed] = useState(false);
  const appUpdates = useAppUpdates();
  const recurringBootRanRef = useRef(false);
  const profilePromptShownRef = useRef(false);
  const lastRemoteSyncedSigRef = useRef('');
  const telemetrySessionSentRef = useRef(false);
  const lastServiceOpenedRef = useRef<string>('');
  const processedOpKeysRef = useRef<Set<string>>(new Set());
  const recentFingerprintsRef = useRef<Map<string, number>>(new Map());

  const claimIdempotentAction = useCallback(
    (explicitKey?: string, fingerprint?: string, dedupeWindowMs = 2500): boolean => {
      if (explicitKey) {
        if (processedOpKeysRef.current.has(explicitKey)) {
          return false;
        }
        if (processedOpKeysRef.current.size > 400) {
          processedOpKeysRef.current.clear();
        }
        processedOpKeysRef.current.add(explicitKey);
      }

      if (fingerprint) {
        const now = Date.now();
        for (const [k, ts] of recentFingerprintsRef.current.entries()) {
          if (now - ts > 10000) {
            recentFingerprintsRef.current.delete(k);
          }
        }
        const prevTs = recentFingerprintsRef.current.get(fingerprint);
        if (prevTs !== undefined && now - prevTs < dedupeWindowMs) {
          return false;
        }
        recentFingerprintsRef.current.set(fingerprint, now);
      }

      return true;
    },
    []
  );

  const showToast = useCallback((message: string) => {
    setToast(message);
  }, []);

  useEffect(() => {
    const isDark = theme === 'dark';
    document.documentElement.classList.toggle('dark', isDark);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', isDark ? '#0C0C0E' : '#F2F2F5');
    }
    const metaApple = document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]');
    if (metaApple) {
      metaApple.setAttribute('content', isDark ? 'black-translucent' : 'default');
    }
    void syncNativeStatusBar(theme);
  }, [theme]);

  useEffect(() => {
    document.documentElement.dataset.accent = accent;
  }, [accent]);

  useEffect(() => {
    let mounted = true;
    initLocalHiveDb().then((result) => {
      if (!mounted) return;
      setStorageEngine(result.engine);
      setExpenses(result.expenses);
      setReminders(result.reminders);
      setWallets(result.wallets.length > 0 ? result.wallets : DEFAULT_WALLETS);
      setBudgets(result.budgets);
      setSavingsGoal(result.savingsGoal || { updatedAt: 0 });
      setRecurringRules(result.recurring);
      setInvoices(result.invoices);
      setCustomCategories(result.customCategories);
      setProjects(result.projects || []);
      setUserProfile(result.userProfile || { name: '', email: '', updatedAt: 0 });
      setCurrency(result.currency);
      setTheme(result.theme);
      setAccent(result.accent);
      setDbReady(true);
      void hideNativeSplash();
      if (isNativeApp()) {
        void checkNativeNotificationPermission().then((perm) => {
          if (mounted) setNotificationPermission(perm);
        });
      }
    });
    return () => {
      mounted = false;
    };
  }, []);

  // Prompt users on next open/unlock to provide their email without locking out the app
  useEffect(() => {
    if (!appUnlocked) {
      profilePromptShownRef.current = false;
      return;
    }
    if (!dbReady || showOnboarding || showSplash) return;

    if (isValidUserEmail(userProfile.email)) {
      const sig = `${userProfile.name}|${userProfile.email}`;
      if (lastRemoteSyncedSigRef.current !== sig) {
        lastRemoteSyncedSigRef.current = sig;
        void syncUserProfileRemote(userProfile);
      }
      return;
    }

    if (!profilePromptShownRef.current) {
      profilePromptShownRef.current = true;
      setProfileModalState({ open: true, mode: 'prompt' });
      void fetchUserProfileRemote().then((remote) => {
        if (remote && isValidUserEmail(remote.email)) {
          lastRemoteSyncedSigRef.current = `${remote.name}|${remote.email}`;
          setUserProfile(remote);
          void setUserProfileLocal(remote);
          setProfileModalState((prev) => ({ ...prev, open: false }));
        }
      });
    }
  }, [appUnlocked, dbReady, showOnboarding, showSplash, userProfile]);

  useEffect(() => {
    if (!dbReady || telemetrySessionSentRef.current) return;
    telemetrySessionSentRef.current = true;
    void emitTelemetryEvent({
      eventType: 'session_start',
      serviceName: 'core',
      userName: userProfile.name,
      userEmail: userProfile.email,
      detail: 'Ouverture de l’application',
    });
  }, [dbReady, userProfile.name, userProfile.email]);

  useEffect(() => {
    if (!dbReady) return;
    if (activeTab !== 'agences' && activeTab !== 'stock') return;
    if (lastServiceOpenedRef.current === activeTab) return;
    lastServiceOpenedRef.current = activeTab;
    void emitTelemetryEvent({
      eventType: 'service_open',
      serviceName: activeTab === 'agences' ? 'agencies' : 'stock',
      userName: userProfile.name,
      userEmail: userProfile.email,
      detail: activeTab === 'agences' ? 'Ouverture d’Agences' : 'Ouverture de Stock',
    });
  }, [dbReady, activeTab, userProfile.name, userProfile.email]);

  // Automatic recurring entries catch-up on app start
  useEffect(() => {
    if (!dbReady || recurringBootRanRef.current) return;
    recurringBootRanRef.current = true;
    if (recurringRules.length === 0) return;

    const { newExpenses, updatedRules } = runDueRecurringRules(
      recurringRules,
      expenses,
      wallets
    );
    if (newExpenses.length === 0 && updatedRules.length === 0) return;

    if (newExpenses.length > 0) {
      setExpenses((prev) => [...newExpenses, ...prev]);
      void putAllExpensesLocal(newExpenses);
    }
    if (updatedRules.length > 0) {
      const updatedMap = new Map(updatedRules.map((r) => [r.id, r]));
      setRecurringRules((prev) => prev.map((r) => updatedMap.get(r.id) || r));
      void putAllRecurringRulesLocal(updatedRules);
    }
    if (newExpenses.length > 0) {
      showToast(
        `${newExpenses.length} ${
          newExpenses.length > 1 ? 'opérations récurrentes ajoutées' : 'opération récurrente ajoutée'
        }`
      );
    }
  }, [dbReady, recurringRules, expenses, wallets, showToast]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 2800);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [activeTab]);

  // Keep native OS scheduled notifications synced on Android/iOS Capacitor builds
  useEffect(() => {
    if (!dbReady || !isNativeApp()) return;
    void syncNativeReminders(reminders, currency);
  }, [dbReady, reminders, currency, notificationPermission]);

  // Local alarm scheduler
  useEffect(() => {
    if (!dbReady || reminders.length === 0) return;

    const checkDueReminders = () => {
      const now = new Date();
      const todayKey = getTodayKey();
      const currentTime = getCurrentTimeString();
      const triggerKey = `${todayKey}_${currentTime}`;
      const nowMs = now.getTime();

      for (const r of reminders) {
        if (!r.enabled) continue;
        if (isReminderCompletedToday(r, todayKey)) continue;

        const snoozeDue = typeof r.snoozeUntil === 'number' && r.snoozeUntil <= nowMs;
        const scheduleDue =
          !snoozeDue &&
          isReminderDueOnDate(r, todayKey) &&
          r.time === currentTime &&
          r.lastTriggeredKey !== triggerKey;

        if (snoozeDue || scheduleDue) {
          const updated: ReminderTask = {
            ...r,
            lastTriggeredKey: triggerKey,
            snoozeUntil: undefined,
          };
          setReminders((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
          void putReminderLocal(updated);
          setRingingReminder(updated);
          playAlarmChime();
          sendSystemNotification(
            `N Budget · ${updated.title}`,
            updated.note ||
              (updated.estimatedAmount
                ? `Dépense prévue : ${formatCurrency(updated.estimatedAmount, currency)}`
                : 'Pensez à enregistrer votre dépense.')
          );
          break;
        }
      }
    };

    checkDueReminders();
    const intervalId = window.setInterval(checkDueReminders, 15000);
    return () => window.clearInterval(intervalId);
  }, [dbReady, reminders, currency]);

  const handleChangeTheme = useCallback((nextTheme: ThemeMode) => {
    setTheme(nextTheme);
    void updateUnifiedTheme(nextTheme);
  }, []);

  const handleToggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next: ThemeMode = prev === 'dark' ? 'light' : 'dark';
      void updateUnifiedTheme(next);
      return next;
    });
  }, []);

  const handleChangeAccent = useCallback((nextAccent: AccentColor) => {
    setAccent(nextAccent);
    void updateUnifiedAccent(nextAccent);
  }, []);

  const handleChangeCurrency = useCallback((code: CurrencyCode) => {
    setCurrency(code);
    void updateUnifiedCurrency(code);
  }, []);

  const handleChangeSecurityPrefs = useCallback(
    (next: SecurityPrefs) => {
      updateSecurityPrefs(next);
    },
    [updateSecurityPrefs]
  );

  const handleSaveUserProfile = useCallback(
    (values: { name: string; email: string }) => {
      const next: UserProfile = {
        name: sanitizePlainText(values.name, 80),
        email: sanitizePlainText(values.email, 160).toLowerCase(),
        updatedAt: Date.now(),
      };
      lastRemoteSyncedSigRef.current = `${next.name}|${next.email}`;
      setUserProfile(next);
      void setUserProfileLocal(next);
      void syncUserProfileRemote(next);
      void emitTelemetryEvent({
        eventType: 'login_profile',
        serviceName: 'profile',
        userName: next.name,
        userEmail: next.email,
        detail: 'Profil utilisateur enregistré',
      });
      setProfileModalState((prev) => ({ ...prev, open: false }));
      showToast('Profil enregistré');
    },
    [showToast]
  );

  const handleRequestNotifications = useCallback(async () => {
    const result = await requestNotificationPermission();
    setNotificationPermission(result);
    if (result === 'granted') {
      showToast('Notifications activées');
      playAlarmChime();
    } else if (result === 'denied') {
      showToast('Autorisez les notifications dans le navigateur');
    }
  }, [showToast]);

  const handleAddExpense = useCallback(
    (values: ExpenseFormValues) => {
      const { idempotencyKey, ...cleanValues } = values;
      const fingerprint = [
        'exp',
        cleanValues.type,
        cleanValues.amount,
        cleanValues.label.trim().toLowerCase(),
        cleanValues.category,
        cleanValues.paymentMethod,
        cleanValues.walletId || '',
        cleanValues.projectId || '',
        cleanValues.date,
      ].join('|');

      if (!claimIdempotentAction(idempotencyKey, fingerprint)) {
        return;
      }

      const nextExpense: Expense = {
        id: generateId(),
        ...cleanValues,
        walletId:
          cleanValues.walletId || inferWalletIdFromPayment(cleanValues.paymentMethod, wallets),
        createdAt: Date.now(),
      };
      setExpenses((prev) =>
        prev.some((item) => item.id === nextExpense.id) ? prev : [nextExpense, ...prev]
      );
      setSelectedDate(cleanValues.date);
      void putExpenseLocal(nextExpense);
      showToast(
        cleanValues.type === 'income'
          ? `Revenu ajouté · +${formatCurrency(cleanValues.amount, currency)}`
          : `Dépense ajoutée · ${formatCurrency(cleanValues.amount, currency)}`
      );
    },
    [claimIdempotentAction, currency, showToast, wallets]
  );

  const handleAddFromTab = useCallback(
    (values: ExpenseFormValues) => {
      handleAddExpense(values);
      setAddPrefillWalletId(undefined);
      setActiveTab('tableau');
    },
    [handleAddExpense]
  );

  const handleUpdateExpense = useCallback(
    (values: ExpenseFormValues) => {
      if (!editingExpense) return;
      const { idempotencyKey: _ignoredKey, ...cleanValues } = values;
      const updated: Expense = { ...editingExpense, ...cleanValues };
      setExpenses((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
      setEditingExpense(null);
      void putExpenseLocal(updated);
      showToast('Opération mise à jour');
    },
    [editingExpense, showToast]
  );

  const handleDeleteExpense = useCallback(
    (id: string) => {
      setExpenses((prev) => prev.filter((item) => item.id !== id));
      setEditingExpense(null);
      void deleteExpenseLocal(id);
      showToast('Opération supprimée');
    },
    [showToast]
  );

  // Wallets CRUD
  const handleSaveWallet = useCallback(
    (wallet: WalletAccount) => {
      setWallets((prev) => {
        const exists = prev.some((w) => w.id === wallet.id);
        return exists ? prev.map((w) => (w.id === wallet.id ? wallet : w)) : [...prev, wallet];
      });
      void putWalletLocal(wallet);
      showToast('Portefeuille enregistré');
    },
    [showToast]
  );

  const handleDeleteWallet = useCallback(
    (id: string) => {
      setWallets((prev) => prev.filter((w) => w.id !== id));
      void deleteWalletLocal(id);
      showToast('Portefeuille supprimé');
    },
    [showToast]
  );

  // Budgets CRUD
  const handleSaveBudgets = useCallback(
    (next: BudgetSettings) => {
      setBudgets(next);
      void setBudgetsLocal(next);
      showToast('Plafonds enregistrés');
    },
    [showToast]
  );

  // Monthly savings goal CRUD
  const handleSaveSavingsGoal = useCallback(
    (next: SavingsGoalSettings) => {
      setSavingsGoal(next);
      void setSavingsGoalLocal(next);
      showToast(
        next.monthlyTarget && next.monthlyTarget > 0
          ? 'Objectif d’épargne enregistré'
          : 'Objectif d’épargne retiré'
      );
    },
    [showToast]
  );

  // Recurring rules CRUD + manual run
  const handleSaveRecurring = useCallback(
    (rule: RecurringRule) => {
      setRecurringRules((prev) => {
        const exists = prev.some((r) => r.id === rule.id);
        return exists ? prev.map((r) => (r.id === rule.id ? rule : r)) : [rule, ...prev];
      });
      void putRecurringRuleLocal(rule);
      showToast('Récurrence enregistrée');
    },
    [showToast]
  );

  const handleDeleteRecurring = useCallback(
    (id: string) => {
      setRecurringRules((prev) => prev.filter((r) => r.id !== id));
      void deleteRecurringRuleLocal(id);
      showToast('Récurrence supprimée');
    },
    [showToast]
  );

  const handleRunRecurringNow = useCallback(() => {
    const { newExpenses, updatedRules } = runDueRecurringRules(
      recurringRules,
      expenses,
      wallets
    );
    if (newExpenses.length > 0) {
      setExpenses((prev) => [...newExpenses, ...prev]);
      void putAllExpensesLocal(newExpenses);
    }
    if (updatedRules.length > 0) {
      const map = new Map(updatedRules.map((r) => [r.id, r]));
      setRecurringRules((prev) => prev.map((r) => map.get(r.id) || r));
      void putAllRecurringRulesLocal(updatedRules);
    }
    showToast(
      newExpenses.length > 0
        ? `${newExpenses.length} opération(s) générée(s)`
        : 'Aucune échéance en attente'
    );
  }, [recurringRules, expenses, wallets, showToast]);

  // Invoices history CRUD
  const handleSaveInvoice = useCallback(
    (record: SavedInvoiceRecord) => {
      setInvoices((prev) =>
        prev.some((i) => i.id === record.id)
          ? prev.map((i) => (i.id === record.id ? record : i))
          : [record, ...prev]
      );
      void putSavedInvoiceLocal(record);
      showToast(`Facture ${record.ref} archivée`);
    },
    [showToast]
  );

  const handleDeleteInvoice = useCallback(
    (id: string) => {
      setInvoices((prev) => prev.filter((i) => i.id !== id));
      void deleteSavedInvoiceLocal(id);
      showToast('Archive supprimée');
    },
    [showToast]
  );

  // Custom categories CRUD
  const handleSaveCustomCategory = useCallback(
    (cat: CustomCategory) => {
      setCustomCategories((prev) =>
        prev.some((c) => c.id === cat.id)
          ? prev.map((c) => (c.id === cat.id ? cat : c))
          : [...prev, cat]
      );
      void putCustomCategoryLocal(cat);
      showToast(`Catégorie « ${cat.label} » ajoutée`);
    },
    [showToast]
  );

  const handleDeleteCustomCategory = useCallback(
    (id: string) => {
      setCustomCategories((prev) => prev.filter((c) => c.id !== id));
      void deleteCustomCategoryLocal(id);
      showToast('Catégorie supprimée');
    },
    [showToast]
  );

  // Budget Projects CRUD
  const handleSaveProject = useCallback(
    (project: BudgetProject) => {
      setProjects((prev) => {
        const exists = prev.some((p) => p.id === project.id);
        return exists ? prev.map((p) => (p.id === project.id ? project : p)) : [project, ...prev];
      });
      void putProjectLocal(project);
      showToast('Projet enregistré');
    },
    [showToast]
  );

  const handleDeleteProject = useCallback(
    (id: string) => {
      const affected = expenses
        .filter((e) => e.projectId === id)
        .map((e) => ({ ...e, projectId: undefined }));
      if (affected.length > 0) {
        const affectedIds = new Set(affected.map((a) => a.id));
        setExpenses((prev) =>
          prev.map((e) => (affectedIds.has(e.id) ? { ...e, projectId: undefined } : e))
        );
        void putAllExpensesLocal(affected);
      }
      setProjects((prev) => prev.filter((p) => p.id !== id));
      void deleteProjectLocal(id);
      showToast('Projet supprimé');
    },
    [expenses, showToast]
  );

  const handleSubmitProjectQuickLog = useCallback(
    (values: ExpenseFormValues) => {
      handleAddExpense(values);
      if (projectQuickLog?.taskId) {
        const target = projects.find((p) => p.id === projectQuickLog.projectId);
        if (target) {
          const updated: BudgetProject = {
            ...target,
            tasks: target.tasks.map((t) =>
              t.id === projectQuickLog.taskId ? { ...t, done: true } : t
            ),
            updatedAt: Date.now(),
          };
          setProjects((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
          void putProjectLocal(updated);
        }
      }
      setProjectQuickLog(null);
    },
    [handleAddExpense, projectQuickLog, projects]
  );

  // Reminders CRUD
  const handleSaveReminder = useCallback(
    (values: ReminderFormValues) => {
      const { idempotencyKey, ...cleanValues } = values;
      if (editingReminder) {
        const updated: ReminderTask = {
          ...editingReminder,
          ...cleanValues,
          snoozeUntil: undefined,
        };
        setReminders((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
        void putReminderLocal(updated);
        showToast('Rappel mis à jour');
      } else {
        const fingerprint = [
          'rem',
          cleanValues.title.trim().toLowerCase(),
          cleanValues.time,
          cleanValues.frequency,
          cleanValues.date || '',
        ].join('|');
        if (!claimIdempotentAction(idempotencyKey, fingerprint)) {
          setEditingReminder(null);
          setReminderSheetOpen(false);
          return;
        }
        const created: ReminderTask = {
          id: generateId(),
          ...cleanValues,
          createdAt: Date.now(),
        };
        setReminders((prev) =>
          prev.some((item) => item.id === created.id) ? prev : [created, ...prev]
        );
        void putReminderLocal(created);
        showToast(`Rappel programmé · ${created.time.replace(':', 'h')}`);
      }
      setEditingReminder(null);
      setReminderSheetOpen(false);
    },
    [claimIdempotentAction, editingReminder, showToast]
  );

  const handleAddVoiceReminder = useCallback(
    (values: ReminderFormValues) => {
      const { idempotencyKey, ...cleanValues } = values;
      const fingerprint = [
        'rem',
        cleanValues.title.trim().toLowerCase(),
        cleanValues.time,
        cleanValues.frequency,
        cleanValues.date || '',
      ].join('|');
      if (!claimIdempotentAction(idempotencyKey, fingerprint)) {
        return;
      }
      const created: ReminderTask = {
        id: generateId(),
        ...cleanValues,
        createdAt: Date.now(),
      };
      setReminders((prev) =>
        prev.some((item) => item.id === created.id) ? prev : [created, ...prev]
      );
      void putReminderLocal(created);
      showToast(`Tâche programmée · ${created.time.replace(':', 'h')}`);
    },
    [claimIdempotentAction, showToast]
  );

  const handleDeleteReminder = useCallback(
    (id: string) => {
      setReminders((prev) => prev.filter((item) => item.id !== id));
      setEditingReminder(null);
      setReminderSheetOpen(false);
      void deleteReminderLocal(id);
      showToast('Rappel supprimé');
    },
    [showToast]
  );

  const handleToggleReminderEnabled = useCallback(
    (reminder: ReminderTask) => {
      const updated: ReminderTask = {
        ...reminder,
        enabled: !reminder.enabled,
        snoozeUntil: undefined,
      };
      setReminders((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
      void putReminderLocal(updated);
      showToast(updated.enabled ? 'Alarme activée' : 'Alarme en pause');
    },
    [showToast]
  );

  const handleMarkReminderDone = useCallback(
    (reminder: ReminderTask, markDone = true) => {
      const todayKey = getTodayKey();
      const updated: ReminderTask = {
        ...reminder,
        completedDate: markDone ? todayKey : undefined,
        snoozeUntil: undefined,
      };
      setReminders((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
      void putReminderLocal(updated);
      setRingingReminder((cur) => (cur?.id === reminder.id ? null : cur));
    },
    []
  );

  const handleToggleReminderDoneToday = useCallback(
    (reminder: ReminderTask) => {
      const done = isReminderCompletedToday(reminder, getTodayKey());
      handleMarkReminderDone(reminder, !done);
      showToast(done ? 'Remise à faire' : 'Tâche terminée');
    },
    [handleMarkReminderDone, showToast]
  );

  const handleSnoozeReminder = useCallback(
    (reminder: ReminderTask, minutes: number) => {
      const updated: ReminderTask = {
        ...reminder,
        snoozeUntil: Date.now() + minutes * 60 * 1000,
      };
      setReminders((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
      void putReminderLocal(updated);
      setRingingReminder(null);
      showToast(`Rappel reporté (+${minutes} min)`);
    },
    [showToast]
  );

  const handleLogFromReminder = useCallback(
    (reminder: ReminderTask) => {
      setRingingReminder(null);
      if (reminder.estimatedAmount && reminder.estimatedAmount > 0) {
        handleAddExpense({
          type: 'expense',
          amount: reminder.estimatedAmount,
          label: reminder.title,
          category: reminder.category,
          paymentMethod: reminder.paymentMethod,
          date: getTodayKey(),
          time: getCurrentTimeString(),
          note: reminder.note,
        });
        handleMarkReminderDone(reminder, true);
      } else {
        setQuickLogReminder(reminder);
      }
    },
    [handleAddExpense, handleMarkReminderDone]
  );

  const handleSubmitQuickLog = useCallback(
    (values: ExpenseFormValues) => {
      handleAddExpense(values);
      if (quickLogReminder) {
        handleMarkReminderDone(quickLogReminder, true);
      }
      setQuickLogReminder(null);
    },
    [handleAddExpense, handleMarkReminderDone, quickLogReminder]
  );

  const handleExportJsonBackup = useCallback(() => {
    const ts = exportLocalBackupJson(expenses, currency, reminders, {
      wallets,
      budgets,
      savingsGoal,
      recurring: recurringRules,
      invoices,
      customCategories,
      projects,
      userProfile:
        userProfile.name || isValidUserEmail(userProfile.email) ? userProfile : undefined,
    });
    setLastBackupAt(ts);
    setBackupBannerDismissed(true);
    showToast('Sauvegarde locale téléchargée');
  }, [
    expenses,
    currency,
    reminders,
    wallets,
    budgets,
    savingsGoal,
    recurringRules,
    invoices,
    customCategories,
    projects,
    userProfile,
    showToast,
  ]);

  const handleClearAll = useCallback(() => {
    setExpenses([]);
    void clearExpensesLocal();
    showToast('Opérations locales vidées');
  }, [showToast]);

  const handleFullLocalReset = useCallback(async () => {
    await clearEntireLocalDatabase();
    setExpenses([]);
    setReminders([]);
    setWallets(DEFAULT_WALLETS);
    setBudgets({ byCategory: {}, updatedAt: 0 });
    setSavingsGoal({ updatedAt: 0 });
    setRecurringRules([]);
    setInvoices([]);
    setCustomCategories([]);
    setProjects([]);
    setUserProfile({ name: '', email: '', updatedAt: 0 });
    profilePromptShownRef.current = false;
    setProfileModalState({ open: false, mode: 'prompt' });
    setPinConfig(null);
    setBiometricConfig(null);
    updateSecurityPrefs({ autoLockMinutes: 5, lockOnHide: false });
    setLastBackupAt(null);
    setBackupBannerDismissed(false);
    try {
      window.localStorage.removeItem(ONBOARDING_SEEN_KEY);
    } catch {
      // ignore
    }
    setActiveTab('tableau');
    showToast('Application réinitialisée');
  }, [setBiometricConfig, setPinConfig, showToast, updateSecurityPrefs]);

  const handleImportJson = useCallback(
    async (
      rawText: string,
      options?: { isolatePersonalData?: boolean }
    ): Promise<number> => {
      const isolatePersonalData = Boolean(options?.isolatePersonalData);
      const parsed = parseBackupJson(rawText);
      const countAll =
        parsed.expenses.length +
        parsed.reminders.length +
        parsed.wallets.length +
        parsed.recurring.length +
        parsed.invoices.length +
        parsed.customCategories.length +
        (isolatePersonalData ? 0 : parsed.projects.length);
      if (
        countAll === 0 &&
        (isolatePersonalData || (!parsed.budgets && !parsed.savingsGoal))
      ) {
        throw new Error('Aucune donnée valide dans ce fichier.');
      }

      if (parsed.expenses.length > 0) {
        const incomingExpenses = isolatePersonalData
          ? parsed.expenses.map(({ projectId: _ignoredProjectId, ...rest }) => rest)
          : parsed.expenses;
        const mergedMap = new Map<string, Expense>();
        for (const existing of expenses) mergedMap.set(existing.id, existing);
        for (const incoming of incomingExpenses) mergedMap.set(incoming.id, incoming);
        await putAllExpensesLocal(incomingExpenses);
        setExpenses(Array.from(mergedMap.values()));
      }

      if (parsed.reminders.length > 0) {
        const mergedReminders = new Map<string, ReminderTask>();
        for (const existing of reminders) mergedReminders.set(existing.id, existing);
        for (const incoming of parsed.reminders) mergedReminders.set(incoming.id, incoming);
        await putAllRemindersLocal(parsed.reminders);
        setReminders(Array.from(mergedReminders.values()));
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
        for (const i of invoices) merged.set(i.id, i);
        for (const i of parsed.invoices) merged.set(i.id, i);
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

      if (!isolatePersonalData) {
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

        if (parsed.currency) {
          setCurrency(parsed.currency);
          await setCurrencyLocal(parsed.currency);
        }

        if (
          parsed.userProfile &&
          (parsed.userProfile.name || isValidUserEmail(parsed.userProfile.email))
        ) {
          setUserProfile(parsed.userProfile);
          await setUserProfileLocal(parsed.userProfile);
        }
      }

      showToast(
        isolatePersonalData
          ? `Données d’agence importées (${countAll})`
          : `Sauvegarde importée (${countAll})`
      );
      return countAll;
    },
    [expenses, reminders, wallets, recurringRules, invoices, customCategories, projects, showToast]
  );

  const openFinances = useCallback((subTab: FinancesSubTab = 'portefeuilles') => {
    setFinancesInitialTab(subTab);
    setActiveTab('finances');
  }, []);

  const showBackupBanner =
    dbReady &&
    !backupBannerDismissed &&
    isBackupReminderDue(expenses.length);

  const pendingTodayCount = useMemo(() => {
    const todayKey = getTodayKey();
    return reminders.filter(
      (r) => r.enabled && isReminderDueOnDate(r, todayKey) && !isReminderCompletedToday(r, todayKey)
    ).length;
  }, [reminders]);

  const nextUpcomingReminder = useMemo(
    () => getNextUpcomingReminder(reminders),
    [reminders]
  );

  const navItems: { id: ActiveTab; label: string; icon: typeof Home }[] = [
    { id: 'tableau', label: 'Tableau', icon: BarChart3 },
    { id: 'accueil', label: 'Jour', icon: Home },
    { id: 'ajouter', label: 'Ajouter', icon: Plus },
    { id: 'rappels', label: 'Rappels', icon: Bell },
    { id: 'historique', label: 'Journal', icon: History },
  ];

  const handleFinishOnboarding = useCallback(() => {
    markOnboardingSeen();
    setShowOnboarding(false);
  }, []);

  const handleOpenOnboarding = useCallback(() => {
    setOnboardingKey((k) => k + 1);
    setShowOnboarding(true);
  }, []);

  const handleFinishSplash = useCallback(() => {
    setShowSplash(false);
  }, []);

  const handleReplaySplash = useCallback(() => {
    setSplashKey((k) => k + 1);
    setShowSplash(true);
  }, []);

  const quickLogPrefill = useMemo<Partial<ExpenseFormValues> | null>(() => {
    if (!quickLogReminder) return null;
    return {
      type: 'expense',
      label: quickLogReminder.title,
      category: quickLogReminder.category,
      paymentMethod: quickLogReminder.paymentMethod,
      amount: quickLogReminder.estimatedAmount,
      date: getTodayKey(),
      time: getCurrentTimeString(),
      note: quickLogReminder.note,
    };
  }, [quickLogReminder]);

  const addTabPrefill = useMemo<Partial<ExpenseFormValues> | null>(() => {
    if (!addPrefillWalletId) return null;
    return { walletId: addPrefillWalletId, date: selectedDate };
  }, [addPrefillWalletId, selectedDate]);

  return (
    <div className="min-h-dvh bg-[#F2F2F5] text-[#111113] transition-colors duration-150 dark:bg-[#0C0C0E] dark:text-[#F4F4F5] lg:flex">
      {showOnboarding && (
        <OnboardingStage
          key={onboardingKey}
          onComplete={handleFinishOnboarding}
          expenses={expenses}
          wallets={wallets}
          budgets={budgets}
          savingsGoal={savingsGoal}
          reminders={reminders}
          invoices={invoices}
          projects={projects}
          customCategories={customCategories}
          currency={currency}
        />
      )}
      {!showOnboarding && showSplash && (
        <SplashScreen key={splashKey} onFinish={handleFinishSplash} />
      )}

      {appUnlocked && (
        <>
      {/* Desktop Minimalist Sidebar */}
      <aside className="no-print hidden lg:sticky lg:top-0 lg:flex lg:h-dvh lg:w-60 lg:shrink-0 lg:flex-col lg:bg-white/90 lg:backdrop-blur-md dark:lg:bg-[#141418]">
        <div className="flex h-16 items-center gap-2.5 px-5">
          <NBudgetLogo size={28} />
          <div className="min-w-0 leading-tight">
            <div className="whitespace-nowrap text-[14px] font-bold tracking-[-0.03em] text-[#111113] dark:text-[#F4F4F5]">
              <span>N</span>
              <span className="ml-1 font-medium text-[#6E6E77] dark:text-[#A1A1AA]">Budget</span>
            </div>
            <div className="text-[10px] font-medium text-[#8E8E96] tabular-nums dark:text-[#71717A]">
              Version {ANDROID_APP_IDENTITY.version}
            </div>
          </div>
        </div>

        <div className="mx-4 border-t border-black/[0.06] dark:border-white/[0.06]" />

        <nav className="flex-1 space-y-4 overflow-y-auto px-3 py-3" aria-label="Navigation principale">
          <div className="space-y-1">
            <p className="px-3 text-[11px] font-semibold text-[#8E8E96] dark:text-[#71717A]">
              Pilotage
            </p>
            {navItems
              .filter((item) => item.id === 'tableau' || item.id === 'accueil' || item.id === 'ajouter')
              .map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveTab(item.id)}
                    className={`nb-nav-item flex h-10 w-full items-center justify-between whitespace-nowrap rounded-md px-3.5 text-[12.5px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111113] dark:focus-visible:ring-[#F4F4F5] ${
                      active
                        ? 'nb-btn-accent'
                        : 'text-[#62626B] hover:bg-[#F2F2F5] hover:text-[#111113] dark:text-[#A1A1AA] dark:hover:bg-[#1E1E24] dark:hover:text-[#F4F4F5]'
                    }`}
                  >
                    <span className="inline-flex items-center gap-3">
                      <Icon className="h-4 w-4 shrink-0" strokeWidth={active ? 2.2 : 1.9} />
                      <span>{item.label}</span>
                    </span>
                  </button>
                );
              })}

            <button
              type="button"
              onClick={() => setVoiceSheet({ open: true })}
              className={`nb-nav-item flex h-10 w-full items-center justify-between whitespace-nowrap rounded-md px-3.5 text-[12.5px] font-medium transition-colors ${
                voiceSheet.open
                  ? 'nb-btn-accent'
                  : 'text-[#62626B] hover:bg-[#F2F2F5] hover:text-[#111113] dark:text-[#A1A1AA] dark:hover:bg-[#1E1E24] dark:hover:text-[#F4F4F5]'
              }`}
            >
              <span className="inline-flex items-center gap-3">
                <Mic className="h-4 w-4 shrink-0" strokeWidth={voiceSheet.open ? 2.2 : 1.9} />
                <span>Saisie vocale</span>
              </span>
            </button>
          </div>

          <div className="space-y-1">
            <p className="px-3 text-[11px] font-semibold text-[#8E8E96] dark:text-[#71717A]">
              Gestion
            </p>
            <button
              type="button"
              onClick={() => openFinances('portefeuilles')}
              className={`nb-nav-item flex h-10 w-full items-center justify-between whitespace-nowrap rounded-md px-3.5 text-[12.5px] font-medium transition-colors ${
                activeTab === 'finances'
                  ? 'nb-btn-accent'
                  : 'text-[#62626B] hover:bg-[#F2F2F5] hover:text-[#111113] dark:text-[#A1A1AA] dark:hover:bg-[#1E1E24] dark:hover:text-[#F4F4F5]'
              }`}
            >
              <span className="inline-flex items-center gap-3">
                <Wallet className="h-4 w-4 shrink-0" strokeWidth={activeTab === 'finances' ? 2.2 : 1.9} />
                <span>Finances</span>
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('projets')}
              className={`nb-nav-item flex h-10 w-full items-center justify-between whitespace-nowrap rounded-md px-3.5 text-[12.5px] font-medium transition-colors ${
                activeTab === 'projets'
                  ? 'nb-btn-accent'
                  : 'text-[#62626B] hover:bg-[#F2F2F5] hover:text-[#111113] dark:text-[#A1A1AA] dark:hover:bg-[#1E1E24] dark:hover:text-[#F4F4F5]'
              }`}
            >
              <span className="inline-flex items-center gap-3">
                <FolderKanban className="h-4 w-4 shrink-0" strokeWidth={activeTab === 'projets' ? 2.2 : 1.9} />
                <span>Projets</span>
              </span>
              {projects.filter((p) => p.status === 'actif').length > 0 && (
                <span
                  className={`font-mono text-[10.5px] tabular-nums ${
                    activeTab === 'projets' ? 'opacity-80' : 'text-[#8E8E96] dark:text-[#71717A]'
                  }`}
                >
                  {projects.filter((p) => p.status === 'actif').length}
                </span>
              )}
            </button>

            {navItems
              .filter((item) => item.id === 'rappels' || item.id === 'historique')
              .map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveTab(item.id)}
                    className={`nb-nav-item flex h-10 w-full items-center justify-between whitespace-nowrap rounded-md px-3.5 text-[12.5px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111113] dark:focus-visible:ring-[#F4F4F5] ${
                      active
                        ? 'nb-btn-accent'
                        : 'text-[#62626B] hover:bg-[#F2F2F5] hover:text-[#111113] dark:text-[#A1A1AA] dark:hover:bg-[#1E1E24] dark:hover:text-[#F4F4F5]'
                    }`}
                  >
                    <span className="inline-flex items-center gap-3">
                      <Icon className="h-4 w-4 shrink-0" strokeWidth={active ? 2.2 : 1.9} />
                      <span>{item.label}</span>
                    </span>
                    {item.id === 'rappels' && pendingTodayCount > 0 && (
                      <span
                        className={`font-mono text-[10.5px] tabular-nums ${
                          active ? 'opacity-80' : 'text-[#8E8E96] dark:text-[#71717A]'
                        }`}
                      >
                        {pendingTodayCount}
                      </span>
                    )}
                  </button>
                );
              })}
          </div>

          <div className="space-y-1">
            <p className="px-3 text-[11px] font-semibold text-[#8E8E96] dark:text-[#71717A]">
              Modules affectés
            </p>
            <button
              type="button"
              onClick={() => navigateToApp(buildFinancesPath('budget', '/budget'))}
              className="nb-nav-item flex h-10 w-full items-center justify-between whitespace-nowrap rounded-md px-3.5 text-[12.5px] font-medium text-[#62626B] transition-colors hover:bg-[#F2F2F5] hover:text-[#111113] dark:text-[#A1A1AA] dark:hover:bg-[#1E1E24] dark:hover:text-[#F4F4F5]"
            >
              <span className="inline-flex items-center gap-3">
                <Landmark className="h-4 w-4 shrink-0" strokeWidth={1.9} />
                <span>Finances · Budget</span>
              </span>
              <ChevronRight className="h-3.5 w-3.5 opacity-50" />
            </button>
            <button
              type="button"
              onClick={() => navigateToApp(buildSettingsPath('budget', '/budget'))}
              className="nb-nav-item flex h-10 w-full items-center justify-between whitespace-nowrap rounded-md px-3.5 text-[12.5px] font-medium text-[#62626B] transition-colors hover:bg-[#F2F2F5] hover:text-[#111113] dark:text-[#A1A1AA] dark:hover:bg-[#1E1E24] dark:hover:text-[#F4F4F5]"
            >
              <span className="inline-flex items-center gap-3">
                <Settings className="h-4 w-4 shrink-0" strokeWidth={1.9} />
                <span>Paramètres · Budget</span>
              </span>
              <ChevronRight className="h-3.5 w-3.5 opacity-50" />
            </button>
          </div>
        </nav>

        <div className="space-y-1 border-t border-black/[0.06] p-3 dark:border-white/[0.06]">
          <div className="grid grid-cols-2 gap-1.5 pb-1">
            <button
              type="button"
              onClick={() => navigateToApp('/')}
              className="flex h-9 items-center justify-center gap-1.5 rounded-md bg-[#F2F2F5] px-2 text-[11.5px] font-medium text-[#52525B] transition-colors hover:text-[#111113] dark:bg-[#1C1C22] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]"
            >
              <LayoutGrid className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">Accueil</span>
            </button>
            <button
              type="button"
              onClick={() => navigateToApp('/services')}
              className="flex h-9 items-center justify-center gap-1.5 rounded-md bg-[#F2F2F5] px-2 text-[11.5px] font-medium text-[#52525B] transition-colors hover:text-[#111113] dark:bg-[#1C1C22] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]"
            >
              <Layers className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">Services</span>
            </button>
          </div>
          <button
            type="button"
            onClick={() => setActiveTab('rapports')}
            className={`nb-nav-item flex h-10 w-full items-center justify-between rounded-md px-3.5 text-[12px] font-medium transition-colors ${
              activeTab === 'rapports'
                ? 'nb-btn-accent'
                : 'text-[#62626B] hover:bg-[#F2F2F5] hover:text-[#111113] dark:text-[#A1A1AA] dark:hover:bg-[#1E1E24] dark:hover:text-[#F4F4F5]'
            }`}
          >
            <span className="inline-flex items-center gap-3 whitespace-nowrap">
              <FileText className="h-4 w-4" strokeWidth={1.9} />
              <span>Facture &amp; rapport</span>
            </span>
          </button>

          <PWAInstallButton variant="sidebar" />

          <button
            type="button"
            onClick={handleToggleTheme}
            className="nb-nav-item flex h-10 w-full items-center justify-between rounded-md px-3.5 text-[12px] font-medium text-[#62626B] transition-colors hover:bg-[#F2F2F5] hover:text-[#111113] dark:text-[#A1A1AA] dark:hover:bg-[#1E1E24] dark:hover:text-[#F4F4F5]"
          >
            <span className="inline-flex items-center gap-3 whitespace-nowrap">
              {theme === 'dark' ? (
                <Sun className="h-4 w-4" strokeWidth={1.9} />
              ) : (
                <Moon className="h-4 w-4" strokeWidth={1.9} />
              )}
              <span>{theme === 'dark' ? 'Mode clair' : 'Mode sombre'}</span>
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('parametres')}
            className={`nb-nav-item flex h-10 w-full items-center justify-between rounded-md px-3.5 text-[12px] font-medium transition-colors ${
              activeTab === 'parametres'
                ? 'nb-btn-accent'
                : 'text-[#62626B] hover:bg-[#F2F2F5] hover:text-[#111113] dark:text-[#A1A1AA] dark:hover:bg-[#1E1E24] dark:hover:text-[#F4F4F5]'
            }`}
          >
            <span className="inline-flex items-center gap-3 whitespace-nowrap">
              <Settings className="h-4 w-4" strokeWidth={activeTab === 'parametres' ? 2.2 : 1.9} />
              <span>Paramètres</span>
            </span>
            <span
              className={`font-mono text-[10.5px] ${
                activeTab === 'parametres'
                  ? 'opacity-80'
                  : appUpdates.updateAvailable
                    ? 'nb-text-accent font-semibold'
                    : 'text-[#8E8E96] dark:text-[#71717A]'
              }`}
            >
              {appUpdates.updateAvailable ? 'MAJ' : currency}
            </span>
          </button>

          {hasSecurity && (
            <button
              type="button"
              onClick={lockApp}
              className="nb-nav-item flex h-9 w-full items-center gap-3 rounded-md px-3.5 text-[11px] font-medium text-[#62626B] transition-colors hover:bg-[#F2F2F5] hover:text-[#111113] dark:text-[#A1A1AA] dark:hover:bg-[#1E1E24] dark:hover:text-[#F4F4F5]"
            >
              <Lock className="h-3.5 w-3.5" strokeWidth={1.9} />
              <span>Verrouiller</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setShareOpen(true)}
            className="nb-nav-item flex h-9 w-full items-center gap-3 rounded-md px-3.5 text-[11px] font-medium text-[#62626B] transition-colors hover:bg-[#F2F2F5] hover:text-[#111113] dark:text-[#A1A1AA] dark:hover:bg-[#1E1E24] dark:hover:text-[#F4F4F5]"
          >
            <Share2 className="h-3.5 w-3.5" strokeWidth={1.9} />
            <span>Partager</span>
          </button>

          <button
            type="button"
            onClick={handleOpenOnboarding}
            className="nb-nav-item flex h-9 w-full items-center gap-3 rounded-md px-3.5 text-[11px] font-medium text-[#62626B] transition-colors hover:bg-[#F2F2F5] hover:text-[#111113] dark:text-[#A1A1AA] dark:hover:bg-[#1E1E24] dark:hover:text-[#F4F4F5]"
          >
            <Compass className="h-3.5 w-3.5" strokeWidth={1.9} />
            <span>Présentation</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('legal')}
            className={`nb-nav-item flex h-9 w-full items-center gap-3 rounded-md px-3.5 text-[11px] font-medium transition-colors ${
              activeTab === 'legal'
                ? 'nb-btn-accent'
                : 'text-[#8E8E96] hover:bg-[#F2F2F5] hover:text-[#111113] dark:text-[#71717A] dark:hover:bg-[#1E1E24] dark:hover:text-[#F4F4F5]'
            }`}
          >
            <Scale className="h-3.5 w-3.5" strokeWidth={1.9} />
            <span>Mentions légales</span>
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile Top App Bar */}
        <header className="no-print sticky top-0 z-30 bg-[#F2F2F5]/90 pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] pt-[env(safe-area-inset-top)] backdrop-blur-md dark:bg-[#0C0C0E]/90 lg:hidden">
          <div className="flex h-[54px] items-center justify-between px-4 sm:px-5">
          <div className="flex items-center gap-2">
            <NBudgetLogo size={26} />
            <div className="min-w-0 leading-none">
              <div className="whitespace-nowrap text-[13.5px] font-bold tracking-[-0.03em] text-[#111113] dark:text-[#F4F4F5]">
                <span>N</span>
                <span className="ml-1 font-medium text-[#6E6E77] dark:text-[#A1A1AA]">Budget</span>
              </div>
              <div className="mt-0.5 text-[9.5px] font-medium text-[#8E8E96] tabular-nums dark:text-[#71717A]">
                Version {ANDROID_APP_IDENTITY.version}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <PWAInstallButton variant="icon" />

            <button
              type="button"
              onClick={handleToggleTheme}
              aria-label={theme === 'dark' ? 'Activer le mode clair' : 'Activer le mode sombre'}
              className="flex h-9 w-9 items-center justify-center rounded-md bg-white/80 text-[#3F3F46] transition-colors hover:bg-white dark:bg-[#16161A] dark:text-[#E4E4E7] dark:hover:bg-[#222228]"
            >
              {theme === 'dark' ? (
                <Sun className="h-[17px] w-[17px]" strokeWidth={1.9} />
              ) : (
                <Moon className="h-[17px] w-[17px]" strokeWidth={1.9} />
              )}
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('parametres')}
              aria-label="Paramètres"
              className={`flex h-9 w-9 items-center justify-center rounded-md transition-colors ${
                activeTab === 'parametres'
                  ? 'nb-btn-accent'
                  : 'bg-white/80 text-[#3F3F46] hover:bg-white dark:bg-[#16161A] dark:text-[#E4E4E7] dark:hover:bg-[#222228]'
              }`}
            >
              <Settings className="h-[17px] w-[17px]" strokeWidth={1.9} />
            </button>
          </div>
          </div>
        </header>

        {/* Scrollable Wide Content */}
        <main className="mx-auto w-full min-w-0 max-w-[1440px] flex-1 overflow-x-clip py-4 pb-[calc(5.5rem+env(safe-area-inset-bottom))] pl-[calc(1rem+env(safe-area-inset-left))] pr-[calc(1rem+env(safe-area-inset-right))] sm:py-5 sm:pl-[calc(1.5rem+env(safe-area-inset-left))] sm:pr-[calc(1.5rem+env(safe-area-inset-right))] lg:px-8 lg:py-6 lg:pb-10">
          {/* Vercel Live Update Prompt Banner */}
          {appUpdates.showBanner && (
            <div className="no-print nb-bg-accent-soft nb-card-enter mb-3.5 flex items-center justify-between gap-3 rounded-lg px-4 py-2.5 text-[11.5px] text-[#111113] dark:text-[#F4F4F5]">
              <div className="flex min-w-0 items-center gap-2.5">
                <RefreshCw
                  className={`nb-text-accent h-4 w-4 shrink-0 ${
                    appUpdates.isApplying ? 'animate-spin' : ''
                  }`}
                />
                <span className="truncate font-medium">
                  Nouvelle mise à jour disponible
                  {appUpdates.remoteInfo ? ` (version ${appUpdates.remoteInfo.version})` : ''}.
                </span>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {!appUpdates.isNative ? (
                  <button
                    type="button"
                    disabled={appUpdates.isApplying}
                    onClick={() => void appUpdates.applyUpdate()}
                    className="nb-btn-accent whitespace-nowrap rounded px-3 py-1.5 text-[10.5px] font-semibold disabled:opacity-50"
                  >
                    {appUpdates.isApplying ? 'Mise à jour…' : 'Mettre à jour'}
                  </button>
                ) : (
                  appUpdates.effectiveServerOrigin && (
                    <a
                      href={appUpdates.effectiveServerOrigin}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="nb-btn-accent whitespace-nowrap rounded px-3 py-1.5 text-[10.5px] font-semibold"
                    >
                      Ouvrir
                    </a>
                  )
                )}
                <button
                  type="button"
                  onClick={appUpdates.dismissBanner}
                  aria-label="Fermer la notification de mise à jour"
                  className="flex h-7 w-7 items-center justify-center rounded text-[#6E6E77] hover:bg-black/5 dark:text-[#A1A1AA] dark:hover:bg-white/10"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* Non-blocking User Profile Email Prompt Banner */}
          {dbReady && !isValidUserEmail(userProfile.email) && (
            <div className="no-print nb-card-enter mb-3.5 flex items-center justify-between gap-3 rounded-lg bg-[#FEF3C7] px-4 py-2.5 text-[11.5px] text-[#78350F] dark:bg-[#2B2110] dark:text-[#FDE68A]">
              <div className="flex min-w-0 items-center gap-2.5">
                <Mail className="h-4 w-4 shrink-0 text-[#D97706] dark:text-[#FBBF24]" />
                <span className="truncate font-medium">
                  Profil incomplet : renseignez votre adresse e-mail pour finaliser votre accès.
                </span>
              </div>
              <button
                type="button"
                onClick={() => setProfileModalState({ open: true, mode: 'prompt' })}
                className="nb-btn-accent shrink-0 whitespace-nowrap rounded px-3 py-1.5 text-[10.5px] font-semibold"
              >
                Renseigner
              </button>
            </div>
          )}

          {/* Discreet Monthly Local Backup Reminder */}
          {showBackupBanner && activeTab !== 'rapports' && (
            <div className="no-print nb-card-enter mb-3.5 flex items-center justify-between gap-3 rounded-lg bg-[#EAF1FA] px-4 py-2.5 text-[11.5px] text-[#1E3A5F] dark:bg-[#151D2B] dark:text-[#BFDBFE]">
              <div className="flex min-w-0 items-center gap-2.5">
                <FileJson className="h-4 w-4 shrink-0 text-[#2563EB] dark:text-[#60A5FA]" />
                <span className="truncate">
                  {lastBackupAt
                    ? 'Pensez à renouveler votre copie de sauvegarde (plus de 30 jours).'
                    : 'Pensez à créer une copie de sauvegarde de vos données.'}
                </span>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={handleExportJsonBackup}
                  className="whitespace-nowrap rounded bg-[#111113] px-3 py-1.5 text-[10.5px] font-semibold text-white dark:bg-[#F4F4F5] dark:text-[#0C0C0E]"
                >
                  Sauvegarder
                </button>
                <button
                  type="button"
                  onClick={() => {
                    dismissBackupReminderForMonth();
                    setBackupBannerDismissed(true);
                  }}
                  aria-label="Masquer ce rappel pour le mois"
                  className="flex h-7 w-7 items-center justify-center rounded text-[#4B6B94] hover:bg-white/60 dark:text-[#93C5FD] dark:hover:bg-white/10"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}

          {!dbReady ? (
            <div className="space-y-4">
              <div className="h-44 animate-pulse rounded-lg bg-white/70 dark:bg-[#16161A]" />
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
                <div className="h-28 animate-pulse rounded-lg bg-white/70 dark:bg-[#16161A]" />
                <div className="h-28 animate-pulse rounded-lg bg-white/70 dark:bg-[#16161A]" />
                <div className="col-span-2 h-28 animate-pulse rounded-lg bg-white/70 dark:bg-[#16161A] lg:col-span-1" />
              </div>
              <div className="h-64 animate-pulse rounded-lg bg-white/70 dark:bg-[#16161A]" />
            </div>
          ) : (
            <div key={activeTab} className="nb-page-enter min-w-0">
              {activeTab === 'tableau' && (
                <DashboardView
                  expenses={expenses}
                  currency={currency}
                  customCategories={customCategories}
                  wallets={wallets}
                  projects={projects}
                  budgets={budgets}
                  savingsGoal={savingsGoal}
                  nextReminder={nextUpcomingReminder}
                  onAddClick={() => setActiveTab('ajouter')}
                  onEditExpense={setEditingExpense}
                  onOpenHistory={() => setActiveTab('historique')}
                  onOpenReminders={() => setActiveTab('rappels')}
                  onOpenReport={() => setActiveTab('rapports')}
                  onOpenFinances={openFinances}
                  onOpenProjects={() => setActiveTab('projets')}
                  onOpenShare={() => setShareOpen(true)}
                />
              )}

              {activeTab === 'projets' && (
                <ProjectsView
                  currency={currency}
                  projects={projects}
                  expenses={expenses}
                  wallets={wallets}
                  customCategories={customCategories}
                  onBack={() => setActiveTab('tableau')}
                  onSaveProject={handleSaveProject}
                  onDeleteProject={handleDeleteProject}
                  onQuickLogForProject={setProjectQuickLog}
                  onEditExpense={setEditingExpense}
                />
              )}

              {activeTab === 'finances' && (
                <FinancesView
                  key={financesInitialTab}
                  initialTab={financesInitialTab}
                  currency={currency}
                  expenses={expenses}
                  wallets={wallets}
                  budgets={budgets}
                  savingsGoal={savingsGoal}
                  recurringRules={recurringRules}
                  customCategories={customCategories}
                  onBack={() => setActiveTab('tableau')}
                  onSaveWallet={handleSaveWallet}
                  onDeleteWallet={handleDeleteWallet}
                  onSaveBudgets={handleSaveBudgets}
                  onSaveSavingsGoal={handleSaveSavingsGoal}
                  onSaveRecurring={handleSaveRecurring}
                  onDeleteRecurring={handleDeleteRecurring}
                  onRunRecurringNow={handleRunRecurringNow}
                  onSaveCustomCategory={handleSaveCustomCategory}
                  onDeleteCustomCategory={handleDeleteCustomCategory}
                  onQuickAddInWallet={(wid) => {
                    setAddPrefillWalletId(wid);
                    setActiveTab('ajouter');
                  }}
                />
              )}

              {activeTab === 'accueil' && (
                <HomeView
                  expenses={expenses}
                  currency={currency}
                  customCategories={customCategories}
                  wallets={wallets}
                  projects={projects}
                  budgets={budgets}
                  savingsGoal={savingsGoal}
                  selectedDate={selectedDate}
                  onSelectDate={setSelectedDate}
                  onAddExpense={handleAddExpense}
                  onEditExpense={setEditingExpense}
                  onOpenDashboard={() => setActiveTab('tableau')}
                  onOpenAddTab={() => setActiveTab('ajouter')}
                  onOpenWallets={() => openFinances('portefeuilles')}
                />
              )}

              {activeTab === 'ajouter' && (
                <div className="mx-auto max-w-xl space-y-4 sm:space-y-5">
                  <div className="flex items-center justify-between gap-3 px-0.5">
                    <div>
                      <h1 className="nb-text-reveal whitespace-nowrap text-[19px] font-bold tracking-[-0.03em] text-[#111113] dark:text-[#F4F4F5] sm:text-[22px]">
                        Ajouter
                      </h1>
                      <p className="nb-text-reveal-delay mt-0.5 hidden text-sm text-[#6E6E77] dark:text-[#A1A1AA] sm:block">
                        Dépense ou revenu enregistré localement sur votre appareil.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setVoiceSheet({ open: true })}
                      aria-label="Dicter par la voix"
                      className="nb-nav-item inline-flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md bg-white px-3.5 text-[12px] font-semibold text-[#111113] shadow-[0_2px_10px_-4px_rgba(17,17,19,0.08)] transition-colors hover:bg-[#FAFAFC] dark:bg-[#16161A] dark:text-[#F4F4F5] dark:shadow-none dark:hover:bg-[#1F1F26]"
                    >
                      <Mic className="h-4 w-4 shrink-0 text-[#059669] dark:text-[#34D399]" strokeWidth={2.1} />
                      <span>Dicter</span>
                    </button>
                  </div>
                  <div className="nb-card-enter nb-stagger-1 rounded-lg bg-white p-4 shadow-[0_2px_14px_-6px_rgba(17,17,19,0.06)] dark:bg-[#16161A] sm:p-6">
                    <ExpenseForm
                      currency={currency}
                      defaultDate={selectedDate}
                      prefill={addTabPrefill}
                      customCategories={customCategories}
                      wallets={wallets}
                      projects={projects}
                      onSubmit={handleAddFromTab}
                    />
                  </div>
                </div>
              )}

              {activeTab === 'rappels' && (
                <RemindersView
                  reminders={reminders}
                  currency={currency}
                  customCategories={customCategories}
                  notificationPermission={notificationPermission}
                  onRequestNotification={() => void handleRequestNotifications()}
                  onNewReminder={() => {
                    setEditingReminder(null);
                    setReminderSheetOpen(true);
                  }}
                  onEditReminder={(r) => {
                    setEditingReminder(r);
                    setReminderSheetOpen(true);
                  }}
                  onToggleEnabled={handleToggleReminderEnabled}
                  onToggleDoneToday={handleToggleReminderDoneToday}
                  onLogFromReminder={handleLogFromReminder}
                />
              )}

              {activeTab === 'historique' && (
                <HistoryView
                  expenses={expenses}
                  currency={currency}
                  customCategories={customCategories}
                  wallets={wallets}
                  projects={projects}
                  onEditExpense={setEditingExpense}
                  onAddClick={() => setActiveTab('ajouter')}
                  onOpenReport={() => setActiveTab('rapports')}
                />
              )}

              {activeTab === 'rapports' && (
                <ReportView
                  expenses={expenses}
                  currency={currency}
                  customCategories={customCategories}
                  invoices={invoices}
                  onSaveInvoice={handleSaveInvoice}
                  onDeleteInvoice={handleDeleteInvoice}
                  onBack={() => setActiveTab('tableau')}
                />
              )}

              {activeTab === 'parametres' && (
                <SettingsView
                  onBack={() => setActiveTab('tableau')}
                  currency={currency}
                  theme={theme}
                  accent={accent}
                  expenseCount={expenses.length}
                  storageEngine={storageEngine}
                  onChangeCurrency={handleChangeCurrency}
                  onChangeTheme={handleChangeTheme}
                  onChangeAccent={handleChangeAccent}
                  onExportCsv={() => exportExpensesToCsv(expenses, currency, customCategories)}
                  onExportJson={handleExportJsonBackup}
                  onImportJson={handleImportJson}
                  onClearAll={handleClearAll}
                  onReplaySplash={handleReplaySplash}
                  onOpenOnboarding={handleOpenOnboarding}
                  onOpenReport={() => setActiveTab('rapports')}
                  onOpenShare={() => setShareOpen(true)}
                  onOpenLegal={() => setActiveTab('legal')}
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
                  onChangeSecurityPrefs={handleChangeSecurityPrefs}
                  lastBackupAt={lastBackupAt}
                  appUpdates={appUpdates}
                  userProfile={userProfile}
                  onOpenEditProfile={() => setProfileModalState({ open: true, mode: 'edit' })}
                />
              )}

              {activeTab === 'legal' && <LegalView onBack={() => setActiveTab('tableau')} />}
            </div>
          )}
        </main>
      </div>

      {/* Mobile Bottom Tab Bar (5 crisp slots ending in More) */}
      <nav
        aria-label="Navigation mobile"
        className="no-print fixed bottom-0 left-0 right-0 z-40 grid min-h-16 grid-cols-5 bg-white/94 pb-[max(0.5rem,env(safe-area-inset-bottom))] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] shadow-[0_-4px_20px_-8px_rgba(17,17,19,0.08)] backdrop-blur-md dark:bg-[#141418]/94 dark:shadow-[0_-4px_24px_-8px_rgba(0,0,0,0.45)] lg:hidden"
      >
        {(
          [
            {
              key: 'tableau',
              label: 'Tableau',
              icon: BarChart3,
              active: !moreMenuOpen && !voiceSheet.open && activeTab === 'tableau',
              onClick: () => {
                setMoreMenuOpen(false);
                setActiveTab('tableau');
              },
            },
            {
              key: 'accueil',
              label: 'Jour',
              icon: Home,
              active: !moreMenuOpen && !voiceSheet.open && activeTab === 'accueil',
              onClick: () => {
                setMoreMenuOpen(false);
                setActiveTab('accueil');
              },
            },
            {
              key: 'ajouter',
              label: 'Ajouter',
              icon: Plus,
              isAdd: true,
              active: !moreMenuOpen && !voiceSheet.open && activeTab === 'ajouter',
              onClick: () => {
                setMoreMenuOpen(false);
                setActiveTab('ajouter');
              },
            },
            {
              key: 'projets',
              label: 'Projets',
              icon: FolderKanban,
              hasBadge: projects.filter((p) => p.status === 'actif').length > 0,
              active: !moreMenuOpen && !voiceSheet.open && activeTab === 'projets',
              onClick: () => {
                setMoreMenuOpen(false);
                setActiveTab('projets');
              },
            },
            {
              key: 'plus',
              label: 'Plus',
              icon: MoreHorizontal,
              hasBadge: pendingTodayCount > 0,
              active:
                moreMenuOpen ||
                (!voiceSheet.open &&
                  (activeTab === 'finances' ||
                    activeTab === 'rappels' ||
                    activeTab === 'historique' ||
                    activeTab === 'rapports' ||
                    activeTab === 'parametres' ||
                    activeTab === 'legal')),
              onClick: () => setMoreMenuOpen((prev) => !prev),
            },
          ] as {
            key: string;
            label: string;
            icon: typeof Home;
            isAdd?: boolean;
            hasBadge?: boolean;
            active: boolean;
            onClick: () => void;
          }[]
        ).map((item) => {
          const Icon = item.icon;

          return (
            <button
              key={item.key}
              type="button"
              onClick={item.onClick}
              aria-expanded={item.key === 'plus' ? moreMenuOpen : undefined}
              style={item.active && !item.isAdd ? { color: 'var(--nb-accent-text)' } : undefined}
              className={`nb-nav-item flex min-h-[44px] min-w-0 flex-col items-center justify-center gap-0.5 transition-colors focus-visible:outline-none ${
                item.active
                  ? 'text-[#111113] dark:text-[#F4F4F5]'
                  : 'text-[#A1A1AA] hover:text-[#3F3F46] dark:text-[#71717A] dark:hover:text-[#E4E4E7]'
              }`}
            >
              {item.isAdd ? (
                <span
                  className={`flex h-8 w-8 items-center justify-center rounded transition-colors ${
                    item.active
                      ? 'nb-btn-accent'
                      : 'bg-[#F4F4F5] text-[#111113] dark:bg-[#222228] dark:text-[#F4F4F5]'
                  }`}
                >
                  <Icon className="h-[18px] w-[18px]" strokeWidth={2.2} />
                </span>
              ) : (
                <Icon className="h-5 w-5" strokeWidth={item.active ? 2.2 : 1.8} />
              )}
              <span
                className={`max-w-full truncate whitespace-nowrap text-[10px] font-medium ${
                  item.isAdd ? 'mt-0.5' : ''
                }`}
              >
                {item.label}
              </span>
            </button>
          );
        })}
      </nav>

      {/* Mobile Overflow Menu Sheet ("Plus") — Classified Menus (no microservice cross-links) */}
      <BottomSheetModal
        open={moreMenuOpen}
        onClose={() => setMoreMenuOpen(false)}
        title="Plus de menus"
      >
        <div className="space-y-4">
          <div className="space-y-1.5">
            <p className="px-1 text-[11px] font-semibold text-[#6E6E77] dark:text-[#A1A1AA]">
              Essentiel
            </p>
            <div className="overflow-hidden rounded-lg bg-[#F7F7FA] dark:bg-[#1C1C22]">
              <button
                type="button"
                onClick={() => {
                  setMoreMenuOpen(false);
                  setActiveTab('tableau');
                }}
                className={`flex min-h-[50px] w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left transition-colors ${
                  activeTab === 'tableau'
                    ? 'bg-[#111113]/[0.05] dark:bg-white/[0.07]'
                    : 'hover:bg-black/[0.03] dark:hover:bg-white/[0.04]'
                }`}
              >
                <span className="flex min-w-0 items-center gap-3">
                  <span
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-md ${
                      activeTab === 'tableau'
                        ? 'nb-btn-accent'
                        : 'bg-white text-[#111113] dark:bg-[#25252D] dark:text-[#F4F4F5]'
                    }`}
                  >
                    <BarChart3 className="h-[17px] w-[17px]" strokeWidth={1.9} />
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-[13px] font-semibold text-[#111113] dark:text-[#F4F4F5]">
                      Tableau de bord
                    </span>
                    <span className="block truncate text-[11px] text-[#6E6E77] dark:text-[#A1A1AA]">
                      Synthèse mensuelle, soldes et graphiques
                    </span>
                  </span>
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-[#A1A1AA] dark:text-[#71717A]" />
              </button>

              <button
                type="button"
                onClick={() => {
                  setMoreMenuOpen(false);
                  setActiveTab('accueil');
                }}
                className={`flex min-h-[50px] w-full items-center justify-between gap-3 border-t border-black/[0.05] px-3.5 py-2.5 text-left transition-colors dark:border-white/[0.06] ${
                  activeTab === 'accueil'
                    ? 'bg-[#111113]/[0.05] dark:bg-white/[0.07]'
                    : 'hover:bg-black/[0.03] dark:hover:bg-white/[0.04]'
                }`}
              >
                <span className="flex min-w-0 items-center gap-3">
                  <span
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-md ${
                      activeTab === 'accueil'
                        ? 'nb-btn-accent'
                        : 'bg-white text-[#111113] dark:bg-[#25252D] dark:text-[#F4F4F5]'
                    }`}
                  >
                    <Home className="h-[17px] w-[17px]" strokeWidth={1.9} />
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-[13px] font-semibold text-[#111113] dark:text-[#F4F4F5]">
                      Vue du jour
                    </span>
                    <span className="block truncate text-[11px] text-[#6E6E77] dark:text-[#A1A1AA]">
                      Dépenses quotidiennes et saisie rapide
                    </span>
                  </span>
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-[#A1A1AA] dark:text-[#71717A]" />
              </button>

              <button
                type="button"
                onClick={() => {
                  setMoreMenuOpen(false);
                  setVoiceSheet({ open: true });
                }}
                className="flex min-h-[50px] w-full items-center justify-between gap-3 border-t border-black/[0.05] px-3.5 py-2.5 text-left transition-colors hover:bg-black/[0.03] dark:border-white/[0.06] dark:hover:bg-white/[0.04]"
              >
                <span className="flex min-w-0 items-center gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-white text-[#111113] dark:bg-[#25252D] dark:text-[#F4F4F5]">
                    <Mic className="h-[17px] w-[17px]" strokeWidth={1.9} />
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-[13px] font-semibold text-[#111113] dark:text-[#F4F4F5]">
                      Saisie vocale
                    </span>
                    <span className="block truncate text-[11px] text-[#6E6E77] dark:text-[#A1A1AA]">
                      Dicter une dépense ou un revenu
                    </span>
                  </span>
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-[#A1A1AA] dark:text-[#71717A]" />
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <p className="px-1 text-[11px] font-semibold text-[#6E6E77] dark:text-[#A1A1AA]">
              Gestion &amp; rapports
            </p>
            <div className="overflow-hidden rounded-lg bg-[#F7F7FA] dark:bg-[#1C1C22]">
              {(
                [
                  {
                    id: 'finances' as ActiveTab,
                    label: 'Finances & portefeuilles',
                    subtitle: 'Comptes, budgets, épargne et récurrences',
                    icon: Wallet,
                    badge: wallets.length > 0 ? String(wallets.length) : undefined,
                  },
                  {
                    id: 'rappels' as ActiveTab,
                    label: 'Rappels & tâches',
                    subtitle: 'Échéances, alertes et récurrences',
                    icon: Bell,
                    badge: pendingTodayCount > 0 ? String(pendingTodayCount) : undefined,
                  },
                  {
                    id: 'historique' as ActiveTab,
                    label: 'Journal des opérations',
                    subtitle: 'Rechercher dans votre historique',
                    icon: History,
                  },
                  {
                    id: 'projets' as ActiveTab,
                    label: 'Projets budgétaires',
                    subtitle: 'Budgets par projet et étapes à suivre',
                    icon: FolderKanban,
                    badge:
                      projects.filter((p) => p.status === 'actif').length > 0
                        ? String(projects.filter((p) => p.status === 'actif').length)
                        : undefined,
                  },
                  {
                    id: 'rapports' as ActiveTab,
                    label: 'Facture & rapport',
                    subtitle: 'Factures PDF A4 et export tableur',
                    icon: FileText,
                  },
                ] as {
                  id: ActiveTab;
                  label: string;
                  subtitle: string;
                  icon: typeof Bell;
                  badge?: string;
                }[]
              ).map((entry, idx) => {
                const EntryIcon = entry.icon;
                const isActive = activeTab === entry.id;
                return (
                  <button
                    key={entry.id}
                    type="button"
                    onClick={() => {
                      setMoreMenuOpen(false);
                      if (entry.id === 'finances') {
                        openFinances('portefeuilles');
                      } else {
                        setActiveTab(entry.id);
                      }
                    }}
                    className={`flex min-h-[52px] w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left transition-colors ${
                      idx > 0 ? 'border-t border-black/[0.05] dark:border-white/[0.06]' : ''
                    } ${
                      isActive
                        ? 'bg-[#111113]/[0.05] dark:bg-white/[0.07]'
                        : 'hover:bg-black/[0.03] dark:hover:bg-white/[0.04]'
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-3">
                      <span
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-md ${
                          isActive
                            ? 'nb-btn-accent'
                            : 'bg-white text-[#111113] dark:bg-[#25252D] dark:text-[#F4F4F5]'
                        }`}
                      >
                        <EntryIcon className="h-[17px] w-[17px]" strokeWidth={1.9} />
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate text-[13px] font-semibold text-[#111113] dark:text-[#F4F4F5]">
                          {entry.label}
                        </span>
                        <span className="block truncate text-[11px] text-[#6E6E77] dark:text-[#A1A1AA]">
                          {entry.subtitle}
                        </span>
                      </span>
                    </span>
                    <span className="flex shrink-0 items-center gap-2">
                      {entry.badge && (
                        <span className="nb-text-accent font-mono text-[11px] font-semibold tabular-nums">
                          {entry.badge}
                        </span>
                      )}
                      <ChevronRight className="h-4 w-4 text-[#A1A1AA] dark:text-[#71717A]" />
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1.5">
            <p className="px-1 text-[11px] font-semibold text-[#6E6E77] dark:text-[#A1A1AA]">
              Modules affectés à Budget
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setMoreMenuOpen(false);
                  navigateToApp(buildFinancesPath('budget', '/budget'));
                }}
                className="flex h-10 items-center justify-center gap-2 rounded-lg bg-[#F2F2F5] px-3 text-[12px] font-semibold text-[#111113] dark:bg-[#1C1C22] dark:text-[#F4F4F5]"
              >
                <Landmark className="nb-text-accent h-4 w-4 shrink-0" />
                <span className="truncate">Finances</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMoreMenuOpen(false);
                  navigateToApp(buildSettingsPath('budget', '/budget'));
                }}
                className="flex h-10 items-center justify-center gap-2 rounded-lg bg-[#F2F2F5] px-3 text-[12px] font-semibold text-[#111113] dark:bg-[#1C1C22] dark:text-[#F4F4F5]"
              >
                <Settings className="nb-text-accent h-4 w-4 shrink-0" />
                <span className="truncate">Paramètres</span>
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <p className="px-1 text-[11px] font-semibold text-[#6E6E77] dark:text-[#A1A1AA]">
              Application &amp; accès
            </p>
            <div className="grid grid-cols-2 gap-2 pb-1">
              <button
                type="button"
                onClick={() => navigateToApp('/')}
                className="flex h-10 items-center justify-center gap-2 rounded-lg bg-[#111113] px-3 text-[12px] font-semibold text-white dark:bg-[#F4F4F5] dark:text-[#111113]"
              >
                <LayoutGrid className="h-4 w-4 shrink-0" />
                <span>Accueil</span>
              </button>
              <button
                type="button"
                onClick={() => navigateToApp('/services')}
                className="flex h-10 items-center justify-center gap-2 rounded-lg bg-[#F2F2F5] px-3 text-[12px] font-semibold text-[#111113] dark:bg-[#1C1C22] dark:text-[#F4F4F5]"
              >
                <Layers className="h-4 w-4 shrink-0" />
                <span>Services</span>
              </button>
            </div>
            <div className="overflow-hidden rounded-lg bg-[#F7F7FA] dark:bg-[#1C1C22]">
              <button
                type="button"
                onClick={() => {
                  setMoreMenuOpen(false);
                  setActiveTab('parametres');
                }}
                className="flex min-h-[48px] w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left transition-colors hover:bg-black/[0.03] dark:hover:bg-white/[0.04]"
              >
                <span className="flex items-center gap-3">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-white text-[#111113] dark:bg-[#25252D] dark:text-[#F4F4F5]">
                    <Settings className="h-4 w-4" strokeWidth={1.9} />
                  </span>
                  <span className="text-[13px] font-medium text-[#111113] dark:text-[#F4F4F5]">
                    Paramètres
                  </span>
                </span>
                <span className="flex items-center gap-2">
                  <span
                    className={`font-mono text-[11px] ${
                      appUpdates.updateAvailable
                        ? 'nb-text-accent font-semibold'
                        : 'text-[#6E6E77] dark:text-[#A1A1AA]'
                    }`}
                  >
                    {appUpdates.updateAvailable ? 'MAJ' : currency}
                  </span>
                  <ChevronRight className="h-4 w-4 text-[#A1A1AA] dark:text-[#71717A]" />
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMoreMenuOpen(false);
                  setShareOpen(true);
                }}
                className="flex min-h-[48px] w-full items-center justify-between gap-3 border-t border-black/[0.05] px-3.5 py-2.5 text-left transition-colors hover:bg-black/[0.03] dark:border-white/[0.06] dark:hover:bg-white/[0.04]"
              >
                <span className="flex items-center gap-3">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-white text-[#111113] dark:bg-[#25252D] dark:text-[#F4F4F5]">
                    <Share2 className="h-4 w-4" strokeWidth={1.9} />
                  </span>
                  <span className="text-[13px] font-medium text-[#111113] dark:text-[#F4F4F5]">
                    Partager N Budget
                  </span>
                </span>
                <ChevronRight className="h-4 w-4 text-[#A1A1AA] dark:text-[#71717A]" />
              </button>

              <button
                type="button"
                onClick={() => {
                  setMoreMenuOpen(false);
                  handleOpenOnboarding();
                }}
                className="flex min-h-[48px] w-full items-center justify-between gap-3 border-t border-black/[0.05] px-3.5 py-2.5 text-left transition-colors hover:bg-black/[0.03] dark:border-white/[0.06] dark:hover:bg-white/[0.04]"
              >
                <span className="flex items-center gap-3">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-white text-[#111113] dark:bg-[#25252D] dark:text-[#F4F4F5]">
                    <Compass className="h-4 w-4" strokeWidth={1.9} />
                  </span>
                  <span className="text-[13px] font-medium text-[#111113] dark:text-[#F4F4F5]">
                    Présentation
                  </span>
                </span>
                <ChevronRight className="h-4 w-4 text-[#A1A1AA] dark:text-[#71717A]" />
              </button>

              <button
                type="button"
                onClick={() => {
                  setMoreMenuOpen(false);
                  setActiveTab('legal');
                }}
                className="flex min-h-[48px] w-full items-center justify-between gap-3 border-t border-black/[0.05] px-3.5 py-2.5 text-left transition-colors hover:bg-black/[0.03] dark:border-white/[0.06] dark:hover:bg-white/[0.04]"
              >
                <span className="flex items-center gap-3">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-white text-[#111113] dark:bg-[#25252D] dark:text-[#F4F4F5]">
                    <Scale className="h-4 w-4" strokeWidth={1.9} />
                  </span>
                  <span className="text-[13px] font-medium text-[#111113] dark:text-[#F4F4F5]">
                    Mentions légales
                  </span>
                </span>
                <ChevronRight className="h-4 w-4 text-[#A1A1AA] dark:text-[#71717A]" />
              </button>

              {hasSecurity && (
                <button
                  type="button"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    lockApp();
                  }}
                  className="flex min-h-[48px] w-full items-center justify-between gap-3 border-t border-black/[0.05] px-3.5 py-2.5 text-left transition-colors hover:bg-black/[0.03] dark:border-white/[0.06] dark:hover:bg-white/[0.04]"
                >
                  <span className="flex items-center gap-3">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-white text-[#111113] dark:bg-[#25252D] dark:text-[#F4F4F5]">
                      <Lock className="h-4 w-4" strokeWidth={1.9} />
                    </span>
                    <span className="text-[13px] font-medium text-[#111113] dark:text-[#F4F4F5]">
                      Verrouiller l’application
                    </span>
                  </span>
                  <ChevronRight className="h-4 w-4 text-[#A1A1AA] dark:text-[#71717A]" />
                </button>
              )}
            </div>
          </div>
        </div>
      </BottomSheetModal>

      {/* Edit Operation Sheet */}
      <BottomSheetModal
        open={Boolean(editingExpense)}
        onClose={() => setEditingExpense(null)}
        title="Modifier l’opération"
      >
        {editingExpense && (
          <ExpenseForm
            currency={currency}
            initialExpense={editingExpense}
            customCategories={customCategories}
            wallets={wallets}
            projects={projects}
            onSubmit={handleUpdateExpense}
            onCancel={() => setEditingExpense(null)}
            onDelete={handleDeleteExpense}
          />
        )}
      </BottomSheetModal>

      {/* Quick Log from Reminder */}
      <BottomSheetModal
        open={Boolean(quickLogReminder)}
        onClose={() => setQuickLogReminder(null)}
        title="Enregistrer la dépense"
      >
        {quickLogReminder && (
          <ExpenseForm
            currency={currency}
            prefill={quickLogPrefill}
            customCategories={customCategories}
            wallets={wallets}
            projects={projects}
            submitLabel="Enregistrer"
            onSubmit={handleSubmitQuickLog}
            onCancel={() => setQuickLogReminder(null)}
          />
        )}
      </BottomSheetModal>

      {/* Quick Log from Project */}
      <BottomSheetModal
        open={Boolean(projectQuickLog)}
        onClose={() => setProjectQuickLog(null)}
        title={
          projectQuickLog?.prefill.type === 'income'
            ? 'Nouvel apport au projet'
            : 'Nouvelle dépense du projet'
        }
      >
        {projectQuickLog && (
          <ExpenseForm
            currency={currency}
            prefill={projectQuickLog.prefill}
            customCategories={customCategories}
            wallets={wallets}
            projects={projects}
            submitLabel="Enregistrer"
            onSubmit={handleSubmitProjectQuickLog}
            onCancel={() => setProjectQuickLog(null)}
          />
        )}
      </BottomSheetModal>

      {/* Create / Edit Reminder Sheet */}
      <BottomSheetModal
        open={reminderSheetOpen}
        onClose={() => {
          setReminderSheetOpen(false);
          setEditingReminder(null);
        }}
        title={editingReminder ? 'Modifier le rappel' : 'Nouveau rappel'}
      >
        <ReminderForm
          currency={currency}
          initialReminder={editingReminder}
          onSubmit={handleSaveReminder}
          onCancel={() => {
            setReminderSheetOpen(false);
            setEditingReminder(null);
          }}
          onDelete={handleDeleteReminder}
        />
      </BottomSheetModal>

      {/* Voice Assistant & Synthesis Modal */}
      <VoiceAssistantModal
        open={voiceSheet.open}
        onClose={() => setVoiceSheet({ open: false })}
        currency={currency}
        customCategories={customCategories}
        wallets={wallets}
        projects={projects}
        initialKind={voiceSheet.kind}
        onAddExpense={handleAddExpense}
        onAddReminder={handleAddVoiceReminder}
      />

      {/* Share / Marketing Referral Sheet */}
      <BottomSheetModal
        open={shareOpen}
        onClose={() => setShareOpen(false)}
        title="Partager N Budget"
      >
        <ShareAppModal onClose={() => setShareOpen(false)} />
      </BottomSheetModal>

      {/* User Profile (strictly name & email) */}
      <UserProfileModal
        open={profileModalState.open}
        mode={profileModalState.mode}
        initialProfile={userProfile}
        onSave={handleSaveUserProfile}
        onClose={() => setProfileModalState((prev) => ({ ...prev, open: false }))}
      />

      {/* Active Ringing Alarm Modal */}
      {ringingReminder && (
        <AlarmModal
          reminder={ringingReminder}
          currency={currency}
          customCategories={customCategories}
          onLogExpense={handleLogFromReminder}
          onSnooze={handleSnoozeReminder}
          onMarkDone={(r) => {
            handleMarkReminderDone(r, true);
            showToast('Rappel marqué fait');
          }}
          onDismiss={() => setRingingReminder(null)}
        />
      )}
        </>
      )}

      {/* Non-blocking Confirmation Toast */}
      {toast && (
        <div
          key={toast}
          role="status"
          aria-live="polite"
          className="no-print nb-toast-enter fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] left-1/2 z-50 flex max-w-[calc(100vw-2rem)] items-center gap-2 rounded-md bg-[#111113] px-4 py-2.5 text-[12px] font-medium text-white shadow-[0_14px_32px_-8px_rgba(0,0,0,0.45)] dark:bg-[#22222A] dark:text-[#F4F4F5] lg:bottom-6"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0 text-[#34D399]" />
          <span className="truncate whitespace-nowrap">{toast}</span>
        </div>
      )}
    </div>
  );
}
