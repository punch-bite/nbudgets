/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  Bell,
  CheckCircle2,
  Compass,
  FileJson,
  FileText,
  History,
  Home,
  Lock,
  Moon,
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
import { BottomSheetModal } from './components/BottomSheetModal';
import { DashboardView } from './components/DashboardView';
import { ExpenseForm, ExpenseFormValues } from './components/ExpenseForm';
import { FinancesSubTab, FinancesView } from './components/FinancesView';
import { HistoryView } from './components/HistoryView';
import { HomeView } from './components/HomeView';
import { LegalView } from './components/LegalView';
import { LockScreen } from './components/LockScreen';
import { NBudgetLogo } from './components/NBudgetLogo';
import { OnboardingStage } from './components/OnboardingStage';
import { PWAInstallButton } from './components/PWAInstallButton';
import { ReminderForm, ReminderFormValues } from './components/ReminderForm';
import { RemindersView } from './components/RemindersView';
import { ReportView } from './components/ReportView';
import { SecuritySetupScreen } from './components/SecuritySetupScreen';
import { SettingsView } from './components/SettingsView';
import { ShareAppModal } from './components/ShareAppModal';
import { SplashScreen } from './components/SplashScreen';
import {
  AccentColor,
  ActiveTab,
  BudgetSettings,
  CurrencyCode,
  CustomCategory,
  DEFAULT_WALLETS,
  Expense,
  RecurringRule,
  ReminderTask,
  SavedInvoiceRecord,
  SavingsGoalSettings,
  ThemeMode,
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
  deleteRecurringRuleLocal,
  deleteReminderLocal,
  deleteSavedInvoiceLocal,
  deleteWalletLocal,
  exportLocalBackupJson,
  initLocalHiveDb,
  loadCachedAccent,
  loadCachedTheme,
  parseBackupJson,
  putAllCustomCategoriesLocal,
  putAllExpensesLocal,
  putAllRecurringRulesLocal,
  putAllRemindersLocal,
  putAllSavedInvoicesLocal,
  putAllWalletsLocal,
  putCustomCategoryLocal,
  putExpenseLocal,
  putRecurringRuleLocal,
  putReminderLocal,
  putSavedInvoiceLocal,
  putWalletLocal,
  setAccentLocal,
  setBudgetsLocal,
  setCurrencyLocal,
  setSavingsGoalLocal,
  setThemeLocal,
} from './utils/hiveDb';
import {
  checkNativeNotificationPermission,
  hideNativeSplash,
  isNativeApp,
  syncNativeReminders,
  syncNativeStatusBar,
} from './utils/native';
import {
  BiometricLockConfig,
  loadBiometricLockConfig,
} from './utils/biometric';
import {
  PinLockConfig,
  SecurityPrefs,
  dismissBackupReminderForMonth,
  getLastBackupAt,
  isBackupReminderDue,
  loadPinLockConfig,
  loadSecurityPrefs,
  saveSecurityPrefs,
} from './utils/security';
import { useAppUpdates } from './hooks/useAppUpdates';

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
  const [currency, setCurrency] = useState<CurrencyCode>('EUR');
  const [theme, setTheme] = useState<ThemeMode>(() => loadCachedTheme());
  const [accent, setAccent] = useState<AccentColor>(() => loadCachedAccent());
  const [storageEngine, setStorageEngine] = useState<LocalStorageEngine>('indexeddb');
  const [dbReady, setDbReady] = useState(false);
  const [pinConfig, setPinConfig] = useState<PinLockConfig | null>(() => loadPinLockConfig());
  const [biometricConfig, setBiometricConfig] = useState<BiometricLockConfig | null>(() =>
    loadBiometricLockConfig()
  );
  const hasSecurity = Boolean(pinConfig || biometricConfig);
  const [showOnboarding, setShowOnboarding] = useState<boolean>(() => {
    const configured = Boolean(loadPinLockConfig() || loadBiometricLockConfig());
    return !configured && !readOnboardingSeen();
  });
  const [onboardingKey, setOnboardingKey] = useState(0);
  const [showSplash, setShowSplash] = useState<boolean>(() => {
    const configured = Boolean(loadPinLockConfig() || loadBiometricLockConfig());
    return configured || readOnboardingSeen();
  });
  const [splashKey, setSplashKey] = useState(0);

  const [activeTab, setActiveTab] = useState<ActiveTab>('tableau');
  const [financesInitialTab, setFinancesInitialTab] = useState<FinancesSubTab>('portefeuilles');
  const [addPrefillWalletId, setAddPrefillWalletId] = useState<string | undefined>(undefined);
  const [selectedDate, setSelectedDate] = useState<string>(() => getTodayKey());
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [quickLogReminder, setQuickLogReminder] = useState<ReminderTask | null>(null);
  const [reminderSheetOpen, setReminderSheetOpen] = useState(false);
  const [editingReminder, setEditingReminder] = useState<ReminderTask | null>(null);
  const [ringingReminder, setRingingReminder] = useState<ReminderTask | null>(null);
  const [shareOpen, setShareOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [notificationPermission, setNotificationPermission] =
    useState<NotificationPermissionState>(() => getNotificationPermission());

  const [isLocked, setIsLocked] = useState<boolean>(() =>
    Boolean(loadPinLockConfig() || loadBiometricLockConfig())
  );
  const appUnlocked = hasSecurity && !isLocked;
  const [securityPrefs, setSecurityPrefs] = useState<SecurityPrefs>(() => loadSecurityPrefs());
  const [lastBackupAt, setLastBackupAt] = useState<number | null>(() => getLastBackupAt());
  const [backupBannerDismissed, setBackupBannerDismissed] = useState(false);
  const appUpdates = useAppUpdates();

  const lastActivityRef = useRef<number>(Date.now());
  const recurringBootRanRef = useRef(false);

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

  // Auto-lock on inactivity + optional lock on tab hidden
  useEffect(() => {
    if (!hasSecurity || isLocked) return;

    lastActivityRef.current = Date.now();
    const markActivity = () => {
      lastActivityRef.current = Date.now();
    };

    window.addEventListener('pointerdown', markActivity, { passive: true });
    window.addEventListener('keydown', markActivity, { passive: true });
    window.addEventListener('scroll', markActivity, { passive: true });

    const onVisibility = () => {
      if (document.hidden && securityPrefs.lockOnHide) {
        setIsLocked(true);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    let intervalId: number | undefined;
    if (securityPrefs.autoLockMinutes > 0) {
      const limitMs = securityPrefs.autoLockMinutes * 60 * 1000;
      intervalId = window.setInterval(() => {
        if (Date.now() - lastActivityRef.current >= limitMs) {
          setIsLocked(true);
        }
      }, 10_000);
    }

    return () => {
      window.removeEventListener('pointerdown', markActivity);
      window.removeEventListener('keydown', markActivity);
      window.removeEventListener('scroll', markActivity);
      document.removeEventListener('visibilitychange', onVisibility);
      if (intervalId !== undefined) window.clearInterval(intervalId);
    };
  }, [hasSecurity, isLocked, securityPrefs]);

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
    void setThemeLocal(nextTheme);
  }, []);

  const handleToggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next: ThemeMode = prev === 'dark' ? 'light' : 'dark';
      void setThemeLocal(next);
      return next;
    });
  }, []);

  const handleChangeAccent = useCallback((nextAccent: AccentColor) => {
    setAccent(nextAccent);
    void setAccentLocal(nextAccent);
  }, []);

  const handleChangeCurrency = useCallback((code: CurrencyCode) => {
    setCurrency(code);
    void setCurrencyLocal(code);
  }, []);

  const handleChangeSecurityPrefs = useCallback((next: SecurityPrefs) => {
    setSecurityPrefs(next);
    saveSecurityPrefs(next);
  }, []);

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
      const nextExpense: Expense = {
        id: generateId(),
        ...values,
        walletId: values.walletId || inferWalletIdFromPayment(values.paymentMethod, wallets),
        createdAt: Date.now(),
      };
      setExpenses((prev) => [nextExpense, ...prev]);
      setSelectedDate(values.date);
      void putExpenseLocal(nextExpense);
      showToast(
        values.type === 'income'
          ? `Revenu ajouté · +${formatCurrency(values.amount, currency)}`
          : `Dépense ajoutée · ${formatCurrency(values.amount, currency)}`
      );
    },
    [currency, showToast, wallets]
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
      const updated: Expense = { ...editingExpense, ...values };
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
      setInvoices((prev) => [record, ...prev]);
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
      setCustomCategories((prev) => [...prev, cat]);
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

  // Reminders CRUD
  const handleSaveReminder = useCallback(
    (values: ReminderFormValues) => {
      if (editingReminder) {
        const updated: ReminderTask = {
          ...editingReminder,
          ...values,
          snoozeUntil: undefined,
        };
        setReminders((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
        void putReminderLocal(updated);
        showToast('Rappel mis à jour');
      } else {
        const created: ReminderTask = {
          id: generateId(),
          ...values,
          createdAt: Date.now(),
        };
        setReminders((prev) => [created, ...prev]);
        void putReminderLocal(created);
        showToast(`Rappel programmé · ${created.time.replace(':', 'h')}`);
      }
      setEditingReminder(null);
      setReminderSheetOpen(false);
    },
    [editingReminder, showToast]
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
    setPinConfig(null);
    setBiometricConfig(null);
    setIsLocked(false);
    setSecurityPrefs({ autoLockMinutes: 5, lockOnHide: false });
    setLastBackupAt(null);
    setBackupBannerDismissed(false);
    try {
      window.localStorage.removeItem(ONBOARDING_SEEN_KEY);
    } catch {
      // ignore
    }
    setActiveTab('tableau');
    showToast('Application réinitialisée');
  }, [showToast]);

  const handleImportJson = useCallback(
    async (rawText: string): Promise<number> => {
      const parsed = parseBackupJson(rawText);
      const countAll =
        parsed.expenses.length +
        parsed.reminders.length +
        parsed.wallets.length +
        parsed.recurring.length +
        parsed.invoices.length +
        parsed.customCategories.length;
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

      showToast(`Sauvegarde importée (${countAll})`);
      return countAll;
    },
    [expenses, reminders, wallets, recurringRules, invoices, customCategories, showToast]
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
          customCategories={customCategories}
          currency={currency}
        />
      )}
      {!showOnboarding && showSplash && (
        <SplashScreen key={splashKey} onFinish={handleFinishSplash} />
      )}
      {!showOnboarding && !showSplash && !hasSecurity && (
        <SecuritySetupScreen
          onPinConfigured={(next) => {
            lastActivityRef.current = Date.now();
            setPinConfig(next);
            setIsLocked(false);
            showToast('Code PIN activé');
          }}
          onBiometricConfigured={(next) => {
            lastActivityRef.current = Date.now();
            setBiometricConfig(next);
            setIsLocked(false);
            showToast('Biométrie activée');
          }}
        />
      )}
      {!showOnboarding && !showSplash && hasSecurity && isLocked && (
        <LockScreen
          config={pinConfig}
          biometricConfig={biometricConfig}
          onUnlock={() => {
            lastActivityRef.current = Date.now();
            setIsLocked(false);
          }}
          onResetApp={handleFullLocalReset}
        />
      )}

      {appUnlocked && (
        <>
      {/* Desktop Minimalist Sidebar */}
      <aside className="no-print hidden lg:sticky lg:top-0 lg:flex lg:h-dvh lg:w-60 lg:shrink-0 lg:flex-col lg:bg-white/90 lg:backdrop-blur-md dark:lg:bg-[#141418]">
        <div className="flex h-16 items-center gap-2.5 px-5">
          <NBudgetLogo size={28} />
          <span className="whitespace-nowrap text-[14px] font-bold tracking-[-0.03em] text-[#111113] dark:text-[#F4F4F5]">
            <span>N</span>
            <span className="ml-1 font-medium text-[#6E6E77] dark:text-[#A1A1AA]">Budget</span>
          </span>
        </div>

        <nav className="flex-1 space-y-1 px-3 py-2" aria-label="Navigation principale">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex h-11 w-full items-center justify-between whitespace-nowrap rounded-md px-3.5 text-[12.5px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111113] dark:focus-visible:ring-[#F4F4F5] ${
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

          <button
            type="button"
            onClick={() => openFinances('portefeuilles')}
            className={`flex h-11 w-full items-center justify-between whitespace-nowrap rounded-md px-3.5 text-[12.5px] font-medium transition-colors ${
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
        </nav>

        <div className="space-y-1 p-3">
          <button
            type="button"
            onClick={() => setActiveTab('rapports')}
            className={`flex h-10 w-full items-center justify-between rounded-md px-3.5 text-[12px] font-medium transition-colors ${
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
            className="flex h-10 w-full items-center justify-between rounded-md px-3.5 text-[12px] font-medium text-[#62626B] transition-colors hover:bg-[#F2F2F5] hover:text-[#111113] dark:text-[#A1A1AA] dark:hover:bg-[#1E1E24] dark:hover:text-[#F4F4F5]"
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
            className={`flex h-10 w-full items-center justify-between rounded-md px-3.5 text-[12px] font-medium transition-colors ${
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
              onClick={() => setIsLocked(true)}
              className="flex h-9 w-full items-center gap-3 rounded-md px-3.5 text-[11px] font-medium text-[#62626B] transition-colors hover:bg-[#F2F2F5] hover:text-[#111113] dark:text-[#A1A1AA] dark:hover:bg-[#1E1E24] dark:hover:text-[#F4F4F5]"
            >
              <Lock className="h-3.5 w-3.5" strokeWidth={1.9} />
              <span>Verrouiller</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setShareOpen(true)}
            className="flex h-9 w-full items-center gap-3 rounded-md px-3.5 text-[11px] font-medium text-[#62626B] transition-colors hover:bg-[#F2F2F5] hover:text-[#111113] dark:text-[#A1A1AA] dark:hover:bg-[#1E1E24] dark:hover:text-[#F4F4F5]"
          >
            <Share2 className="h-3.5 w-3.5" strokeWidth={1.9} />
            <span>Partager</span>
          </button>

          <button
            type="button"
            onClick={handleOpenOnboarding}
            className="flex h-9 w-full items-center gap-3 rounded-md px-3.5 text-[11px] font-medium text-[#62626B] transition-colors hover:bg-[#F2F2F5] hover:text-[#111113] dark:text-[#A1A1AA] dark:hover:bg-[#1E1E24] dark:hover:text-[#F4F4F5]"
          >
            <Compass className="h-3.5 w-3.5" strokeWidth={1.9} />
            <span>Présentation</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('legal')}
            className={`flex h-9 w-full items-center gap-3 rounded-md px-3.5 text-[11px] font-medium transition-colors ${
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
            <span className="whitespace-nowrap text-[13.5px] font-bold tracking-[-0.03em] text-[#111113] dark:text-[#F4F4F5]">
              <span>N</span>
              <span className="ml-1 font-medium text-[#6E6E77] dark:text-[#A1A1AA]">Budget</span>
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => openFinances('portefeuilles')}
              aria-label="Portefeuilles et budgets"
              className={`flex h-9 w-9 items-center justify-center rounded-md transition-colors ${
                activeTab === 'finances'
                  ? 'nb-btn-accent'
                  : 'bg-white/80 text-[#3F3F46] hover:bg-white dark:bg-[#16161A] dark:text-[#E4E4E7] dark:hover:bg-[#222228]'
              }`}
            >
              <Wallet className="h-[17px] w-[17px]" strokeWidth={1.9} />
            </button>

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
            <div className="no-print nb-bg-accent-soft mb-3.5 flex items-center justify-between gap-3 rounded-lg px-4 py-2.5 text-[11.5px] text-[#111113] dark:text-[#F4F4F5]">
              <div className="flex min-w-0 items-center gap-2.5">
                <RefreshCw
                  className={`nb-text-accent h-4 w-4 shrink-0 ${
                    appUpdates.isApplying ? 'animate-spin' : ''
                  }`}
                />
                <span className="truncate font-medium">
                  Nouvelle version disponible sur Vercel
                  {appUpdates.remoteInfo
                    ? ` (v${appUpdates.remoteInfo.version} · ${appUpdates.remoteInfo.buildId})`
                    : ''}
                  .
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

          {/* Discreet Monthly Local Backup Reminder */}
          {showBackupBanner && activeTab !== 'rapports' && (
            <div className="no-print mb-3.5 flex items-center justify-between gap-3 rounded-lg bg-[#EAF1FA] px-4 py-2.5 text-[11.5px] text-[#1E3A5F] dark:bg-[#151D2B] dark:text-[#BFDBFE]">
              <div className="flex min-w-0 items-center gap-2.5">
                <FileJson className="h-4 w-4 shrink-0 text-[#2563EB] dark:text-[#60A5FA]" />
                <span className="truncate">
                  {lastBackupAt
                    ? 'Sauvegarde locale recommandée (plus de 30 jours).'
                    : 'Pensez à sauvegarder vos données localement (JSON).'}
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
            <>
              {activeTab === 'tableau' && (
                <DashboardView
                  expenses={expenses}
                  currency={currency}
                  customCategories={customCategories}
                  wallets={wallets}
                  budgets={budgets}
                  savingsGoal={savingsGoal}
                  nextReminder={nextUpcomingReminder}
                  onAddClick={() => setActiveTab('ajouter')}
                  onEditExpense={setEditingExpense}
                  onOpenHistory={() => setActiveTab('historique')}
                  onOpenReminders={() => setActiveTab('rappels')}
                  onOpenReport={() => setActiveTab('rapports')}
                  onOpenFinances={openFinances}
                  onOpenShare={() => setShareOpen(true)}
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
                  <div className="px-0.5">
                    <h1 className="whitespace-nowrap text-[19px] font-bold tracking-[-0.03em] text-[#111113] dark:text-[#F4F4F5] sm:text-[22px]">
                      Ajouter
                    </h1>
                    <p className="mt-0.5 hidden text-sm text-[#6E6E77] dark:text-[#A1A1AA] sm:block">
                      Dépense ou revenu enregistré localement sur votre appareil.
                    </p>
                  </div>
                  <div className="rounded-lg bg-white p-4 shadow-[0_2px_14px_-6px_rgba(17,17,19,0.06)] dark:bg-[#16161A] sm:p-6">
                    <ExpenseForm
                      currency={currency}
                      defaultDate={selectedDate}
                      prefill={addTabPrefill}
                      customCategories={customCategories}
                      wallets={wallets}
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
                  onLockNow={() => setIsLocked(true)}
                  securityPrefs={securityPrefs}
                  onChangeSecurityPrefs={handleChangeSecurityPrefs}
                  lastBackupAt={lastBackupAt}
                  appUpdates={appUpdates}
                />
              )}

              {activeTab === 'legal' && <LegalView onBack={() => setActiveTab('tableau')} />}
            </>
          )}
        </main>
      </div>

      {/* Mobile Bottom Tab Bar (5 crisp slots) */}
      <nav
        aria-label="Navigation mobile"
        className="no-print fixed bottom-0 left-0 right-0 z-40 grid min-h-16 grid-cols-5 bg-white/94 pb-[max(0.5rem,env(safe-area-inset-bottom))] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] shadow-[0_-4px_20px_-8px_rgba(17,17,19,0.08)] backdrop-blur-md dark:bg-[#141418]/94 dark:shadow-[0_-4px_24px_-8px_rgba(0,0,0,0.45)] lg:hidden"
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          const isAdd = item.id === 'ajouter';

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              style={active && !isAdd ? { color: 'var(--nb-accent-text)' } : undefined}
              className={`flex min-h-[44px] flex-col items-center justify-center gap-0.5 transition-colors focus-visible:outline-none ${
                active
                  ? 'text-[#111113] dark:text-[#F4F4F5]'
                  : 'text-[#A1A1AA] hover:text-[#3F3F46] dark:text-[#71717A] dark:hover:text-[#E4E4E7]'
              }`}
            >
              {isAdd ? (
                <span
                  className={`flex h-8 w-8 items-center justify-center rounded transition-colors ${
                    active
                      ? 'nb-btn-accent'
                      : 'bg-[#F4F4F5] text-[#111113] dark:bg-[#222228] dark:text-[#F4F4F5]'
                  }`}
                >
                  <Icon className="h-[18px] w-[18px]" strokeWidth={2.2} />
                </span>
              ) : (
                <Icon className="h-5 w-5" strokeWidth={active ? 2.2 : 1.8} />
              )}
              <span className={`whitespace-nowrap text-[10px] font-medium ${isAdd ? 'mt-0.5' : ''}`}>
                {item.label}
              </span>
            </button>
          );
        })}
      </nav>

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
            submitLabel="Enregistrer"
            onSubmit={handleSubmitQuickLog}
            onCancel={() => setQuickLogReminder(null)}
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

      {/* Share / Marketing Referral Sheet */}
      <BottomSheetModal
        open={shareOpen}
        onClose={() => setShareOpen(false)}
        title="Partager N Budget"
      >
        <ShareAppModal onClose={() => setShareOpen(false)} />
      </BottomSheetModal>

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
          role="status"
          aria-live="polite"
          className="no-print fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] left-1/2 z-50 flex max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-2 rounded-md bg-[#111113] px-4 py-2.5 text-[12px] font-medium text-white shadow-[0_14px_32px_-8px_rgba(0,0,0,0.45)] dark:bg-[#22222A] dark:text-[#F4F4F5] lg:bottom-6"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0 text-[#34D399]" />
          <span className="truncate whitespace-nowrap">{toast}</span>
        </div>
      )}
    </div>
  );
}
