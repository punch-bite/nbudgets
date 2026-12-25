import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Building2,
  CalendarClock,
  ChevronRight,
  FileText,
  FolderKanban,
  FolderOpen,
  Landmark,
  Layers,
  LayoutDashboard,
  LayoutGrid,
  Lock,
  LogOut,
  Moon,
  MoreHorizontal,
  RefreshCw,
  Settings,
  ShieldCheck,
  Sun,
  TrendingDown,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react';
import { AgenciesView } from '../components/AgenciesView';
import { AgencySubTab } from '../components/AgencyWorkspacePanel';
import { navigateToApp } from '../components/AppSwitcher';
import { BottomSheetModal } from '../components/BottomSheetModal';
import { CategoryIcon } from '../components/CategoryIcon';
import {
  BreakdownDonutChart,
  GroupedBarChart,
  HorizontalBarList,
  TrendAreaChart,
} from '../components/MicroserviceCharts';
import { AgenciesLogo } from '../components/MicroserviceLogos';
import { useSecurity } from '../components/SecurityProvider';
import {
  CURRENCIES,
  CurrencyCode,
  CustomCategory,
  Expense,
  RecurringRule,
  ReminderTask,
  SavedInvoiceRecord,
  WalletAccount,
  getCategoryMeta,
  isIncomeEntry,
} from '../types/expense';
import { formatCurrency, formatShortNumber, MONTH_SHORT_FR } from '../utils/format';
import {
  GoogleAuthUser,
  googleSignIn,
  googleSignOut,
  initGoogleAuth,
} from '../utils/googleAuth';
import {
  initLocalHiveDb,
  parseBackupJson,
  putAllCustomCategoriesLocal,
  putAllExpensesLocal,
  putAllRecurringRulesLocal,
  putAllRemindersLocal,
  putAllSavedInvoicesLocal,
  putAllWalletsLocal,
} from '../utils/hiveDb';
import {
  categorySemanticKey,
  dedupeMerge,
  expenseSemanticKey,
  invoiceSemanticKey,
  recurringSemanticKey,
  reminderSemanticKey,
  walletSemanticKey,
} from '../utils/idempotency';
import {
  buildFinancesPath,
  buildSettingsPath,
  useUnifiedPrefs,
} from '../utils/unifiedTheme';

type AgenciesSection = 'dashboard' | 'workspaces';
type AgenciesPeriod = 'month' | '3m' | '6m' | 'year';
type AgenciesChartMode = 'bars' | 'net';
type AgenciesFeedFilter = 'all' | 'income' | 'expense';

const NEUTRAL_DONUT_PALETTE = ['#64748B', '#94A3B8', '#CBD5E1'];

const PERIOD_LABELS: Record<AgenciesPeriod, string> = {
  month: 'Ce mois',
  '3m': '3 mois',
  '6m': '6 mois',
  year: '12 mois',
};

function monthKeyOf(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

export function AgenciesApp() {
  const { hasSecurity, lockApp } = useSecurity();

  // Google Drive mandatory gate for Agences
  const [googleUser, setGoogleUser] = useState<GoogleAuthUser | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [checkingDriveAuth, setCheckingDriveAuth] = useState(true);
  const [signingInDrive, setSigningInDrive] = useState(false);
  const [driveAuthError, setDriveAuthError] = useState<string | null>(null);

  const [section, setSection] = useState<AgenciesSection>('dashboard');
  const [workspaceSubTab, setWorkspaceSubTab] = useState<AgencySubTab>('apercu');
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [period, setPeriod] = useState<AgenciesPeriod>('6m');
  const [chartMode, setChartMode] = useState<AgenciesChartMode>('bars');
  const [feedFilter, setFeedFilter] = useState<AgenciesFeedFilter>('all');

  const {
    theme,
    currency,
    accentPalette,
    toggleTheme,
    changeCurrency,
  } = useUnifiedPrefs();
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [reminders, setReminders] = useState<ReminderTask[]>([]);
  const [wallets, setWallets] = useState<WalletAccount[]>([]);
  const [recurringRules, setRecurringRules] = useState<RecurringRule[]>([]);
  const [invoices, setInvoices] = useState<SavedInvoiceRecord[]>([]);
  const [customCategories, setCustomCategories] = useState<CustomCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<string | null>(null);

  const importLockRef = useRef(false);

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => {
      setToast((prev) => (prev === message ? null : prev));
    }, 3200);
  }, []);

  useEffect(() => {
    const unsubscribe = initGoogleAuth(
      (user, token) => {
        setGoogleUser(user);
        setAccessToken(token);
        setCheckingDriveAuth(false);
        setDriveAuthError(null);
      },
      () => {
        setGoogleUser(null);
        setAccessToken(null);
        setCheckingDriveAuth(false);
      }
    );
    return unsubscribe;
  }, []);

  const handleConnectGoogleDrive = async () => {
    if (signingInDrive) return;
    setSigningInDrive(true);
    setDriveAuthError(null);
    try {
      const { user, accessToken: token } = await googleSignIn();
      setGoogleUser(user);
      setAccessToken(token);
      setCheckingDriveAuth(false);
    } catch (err) {
      setDriveAuthError(
        err instanceof Error
          ? err.message
          : 'Impossible de se connecter à Google Drive pour le moment.'
      );
    } finally {
      setSigningInDrive(false);
    }
  };

  const handleDisconnectGoogleDrive = async () => {
    setMoreMenuOpen(false);
    await googleSignOut();
    setGoogleUser(null);
    setAccessToken(null);
  };

  const loadLocalData = useCallback(async () => {
    setLoading(true);
    try {
      const db = await initLocalHiveDb();
      setExpenses(db.expenses);
      setReminders(db.reminders);
      setWallets(db.wallets);
      setRecurringRules(db.recurring);
      setInvoices(db.invoices);
      setCustomCategories(db.customCategories);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!googleUser || !accessToken) return;
    void loadLocalData();
  }, [accessToken, googleUser, loadLocalData]);

  const handleToggleTheme = () => {
    void toggleTheme();
  };

  const handleCurrencyChange = (next: CurrencyCode) => {
    void changeCurrency(next);
  };

  const handleImportJson = useCallback(
    async (rawText: string): Promise<number> => {
      if (importLockRef.current) {
        showToast('Un import est déjà en cours, un instant…');
        return 0;
      }
      importLockRef.current = true;
      try {
        const parsed = parseBackupJson(rawText);

        const expRes = dedupeMerge(expenses, parsed.expenses, expenseSemanticKey);
        const remRes = dedupeMerge(reminders, parsed.reminders, reminderSemanticKey);
        const walRes = dedupeMerge(wallets, parsed.wallets, walletSemanticKey);
        const recRes = dedupeMerge(recurringRules, parsed.recurring, recurringSemanticKey);
        const invRes = dedupeMerge(invoices, parsed.invoices, invoiceSemanticKey);
        const catRes = dedupeMerge(customCategories, parsed.customCategories, categorySemanticKey);

        await Promise.all([
          putAllExpensesLocal(expRes.merged),
          putAllRemindersLocal(remRes.merged),
          putAllWalletsLocal(walRes.merged),
          putAllRecurringRulesLocal(recRes.merged),
          putAllSavedInvoicesLocal(invRes.merged),
          putAllCustomCategoriesLocal(catRes.merged),
        ]);

        setExpenses(expRes.merged);
        setReminders(remRes.merged);
        setWallets(walRes.merged);
        setRecurringRules(recRes.merged);
        setInvoices(invRes.merged);
        setCustomCategories(catRes.merged);

        const totalSkipped =
          expRes.skippedDuplicates +
          remRes.skippedDuplicates +
          walRes.skippedDuplicates +
          recRes.skippedDuplicates +
          invRes.skippedDuplicates +
          catRes.skippedDuplicates;

        if (totalSkipped > 0) {
          showToast(`${expRes.addedCount} ajoutée(s) · ${totalSkipped} déjà présente(s)`);
        }

        return expRes.addedCount;
      } finally {
        importLockRef.current = false;
      }
    },
    [customCategories, expenses, invoices, recurringRules, reminders, showToast, wallets]
  );

  const analytics = useMemo(() => {
    const now = new Date();
    const monthsCount = period === 'month' ? 1 : period === '3m' ? 3 : period === '6m' ? 6 : 12;

    const currentKeys = new Set<string>();
    const prevKeys = new Set<string>();
    const monthBuckets: { key: string; label: string; fullLabel: string }[] = [];

    const chartMonths = Math.max(monthsCount, 6);
    for (let i = chartMonths - 1; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = monthKeyOf(d);
      const label = MONTH_SHORT_FR[d.getMonth()];
      const fullLabel = `${MONTH_SHORT_FR[d.getMonth()]} ${d.getFullYear()}`;
      monthBuckets.push({ key, label, fullLabel });
    }

    for (let i = 0; i < monthsCount; i++) {
      currentKeys.add(monthKeyOf(new Date(now.getFullYear(), now.getMonth() - i, 1)));
      prevKeys.add(monthKeyOf(new Date(now.getFullYear(), now.getMonth() - monthsCount - i, 1)));
    }

    let income = 0;
    let expense = 0;
    let entryCount = 0;
    let prevIncome = 0;
    let prevExpense = 0;

    const catMap = new Map<string, number>();
    const byMonth = new Map<string, { income: number; expense: number }>();
    for (const b of monthBuckets) byMonth.set(b.key, { income: 0, expense: 0 });

    for (const e of expenses) {
      const mk = e.date.slice(0, 7);
      const inc = isIncomeEntry(e);

      const bucket = byMonth.get(mk);
      if (bucket) {
        if (inc) bucket.income += e.amount;
        else bucket.expense += e.amount;
      }

      if (currentKeys.has(mk)) {
        entryCount += 1;
        if (inc) {
          income += e.amount;
        } else {
          expense += e.amount;
          catMap.set(e.category, (catMap.get(e.category) ?? 0) + e.amount);
        }
      } else if (prevKeys.has(mk)) {
        if (inc) prevIncome += e.amount;
        else prevExpense += e.amount;
      }
    }

    const net = income - expense;
    const savingsRate = income > 0 ? Math.round((net / income) * 100) : null;
    const incomeDelta = prevIncome > 0 ? Math.round(((income - prevIncome) / prevIncome) * 100) : null;
    const expenseDelta =
      prevExpense > 0 ? Math.round(((expense - prevExpense) / prevExpense) * 100) : null;

    const groupedSeries = monthBuckets.map((b) => {
      const v = byMonth.get(b.key) ?? { income: 0, expense: 0 };
      return {
        key: b.key,
        label: b.label,
        fullLabel: b.fullLabel,
        primary: v.income,
        secondary: v.expense,
      };
    });

    const netTrendSeries = groupedSeries.map((g) => ({
      key: g.key,
      label: g.label,
      fullLabel: g.fullLabel,
      value: g.primary - g.secondary,
    }));

    const sortedCats = Array.from(catMap.entries()).sort((a, b) => b[1] - a[1]);
    const topFive = sortedCats.slice(0, 5);
    const otherTotal = sortedCats.slice(5).reduce((sum, [, val]) => sum + val, 0);

    const donutPalette = [
      accentPalette.primary,
      accentPalette.secondary,
      accentPalette.bright,
      ...NEUTRAL_DONUT_PALETTE,
    ];

    const donutSegments = [
      ...topFive.map(([cat, value], idx) => ({
        id: cat,
        label: getCategoryMeta(cat, customCategories).label,
        value,
        color: donutPalette[idx % donutPalette.length],
      })),
      ...(otherTotal > 0
        ? [
            {
              id: 'autres',
              label: 'Autres',
              value: otherTotal,
              color: donutPalette[5 % donutPalette.length],
            },
          ]
        : []),
    ];

    const walletSummaries = wallets.map((w) => {
      const delta = expenses
        .filter((e) => e.walletId === w.id)
        .reduce((acc, e) => acc + (isIncomeEntry(e) ? e.amount : -e.amount), 0);
      const balance = (w.initialBalance ?? 0) + delta;
      return { id: w.id, name: w.name, kind: w.kind, balance };
    });

    const totalWalletBalance = walletSummaries.reduce((sum, w) => sum + w.balance, 0);
    const absMaxWallet = Math.max(...walletSummaries.map((w) => Math.abs(w.balance)), 1);

    const walletBars = walletSummaries
      .sort((a, b) => b.balance - a.balance)
      .map((w) => ({
        id: w.id,
        label: w.name,
        sublabel:
          w.kind === 'cash'
            ? 'Espèces'
            : w.kind === 'mobile_money'
              ? 'Mobile Money'
              : w.kind === 'bank'
                ? 'Compte bancaire'
                : 'Portefeuille',
        value: Math.max(0, w.balance),
        displayValue: formatCurrency(w.balance, currency),
        pct: Math.round((Math.abs(w.balance) / absMaxWallet) * 100),
        barClass:
          w.balance >= 0
            ? 'nb-fill-accent'
            : 'bg-[#E11D48] dark:bg-[#FB7185]',
      }));

    const upcomingReminders = reminders
      .filter((r) => r.enabled && !r.completedDate)
      .sort((a, b) => (a.date || '').localeCompare(b.date || ''))
      .slice(0, 4);

    const activeRecurring = recurringRules.filter((r) => r.enabled).slice(0, 3);

    return {
      income,
      expense,
      net,
      entryCount,
      savingsRate,
      incomeDelta,
      expenseDelta,
      groupedSeries,
      netTrendSeries,
      donutSegments,
      totalWalletBalance,
      walletBars,
      upcomingReminders,
      activeRecurring,
      pendingRemindersCount: reminders.filter((r) => r.enabled && !r.completedDate).length,
    };
  }, [accentPalette, currency, customCategories, expenses, period, recurringRules, reminders, wallets]);

  const filteredRecentExpenses = useMemo(() => {
    return [...expenses]
      .filter((e) => {
        if (feedFilter === 'income') return isIncomeEntry(e);
        if (feedFilter === 'expense') return !isIncomeEntry(e);
        return true;
      })
      .sort((a, b) => (b.date + (b.time ?? '')).localeCompare(a.date + (a.time ?? '')))
      .slice(0, 6);
  }, [expenses, feedFilter]);

  // Strict Google Drive Access Gate before unlocking Agences
  if (checkingDriveAuth || !googleUser || !accessToken) {
    return (
      <div className="flex min-h-dvh w-full flex-col bg-[#F2F2F5] text-[#111113] dark:bg-[#0C0C0E] dark:text-[#F4F4F5]">
        {/* Top utility bar */}
        <header className="flex h-[54px] items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-2">
            <AgenciesLogo size={26} />
            <span className="text-[13.5px] font-bold tracking-[-0.03em]">
              <span>N</span>
              <span className="ml-1 font-medium text-[#6E6E77] dark:text-[#A1A1AA]">Agences</span>
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleToggleTheme}
              aria-label="Thème"
              className="flex h-10 w-10 items-center justify-center rounded-md bg-white/80 text-[#3F3F46] dark:bg-[#16161A] dark:text-[#E4E4E7]"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            {hasSecurity && (
              <button
                type="button"
                onClick={lockApp}
                aria-label="Verrouiller"
                className="flex h-10 w-10 items-center justify-center rounded-md bg-white/80 text-[#3F3F46] dark:bg-[#16161A] dark:text-[#E4E4E7]"
              >
                <Lock className="h-4 w-4" />
              </button>
            )}
          </div>
        </header>

        <div className="flex flex-1 flex-col items-center justify-center px-5 py-8">
          <div className="nb-card-enter w-full max-w-[360px] rounded-lg bg-white p-6 text-center shadow-[0_6px_28px_-12px_rgba(17,17,19,0.12)] dark:bg-[#16161A] dark:shadow-none">
            <div className="mx-auto mb-3 flex justify-center">
              <AgenciesLogo size={50} />
            </div>

            <div className="nb-text-accent inline-flex items-center gap-1.5 text-[11px] font-medium">
              <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
              <span>Connexion Google Drive requise</span>
            </div>

            <h1 className="mt-1.5 font-[var(--font-display)] text-[19px] font-bold tracking-[-0.03em]">
              {checkingDriveAuth ? 'Vérification Google Drive…' : 'Connectez Google Drive'}
            </h1>
            <p className="mt-1.5 text-[12px] leading-relaxed text-[#6E6E77] dark:text-[#A1A1AA]">
              Vos dossiers et budgets d’équipe sont enregistrés sur Google Drive.
            </p>

            {driveAuthError && (
              <div
                role="alert"
                className="mt-4 flex items-start gap-2 rounded-md bg-[#FFF1F2] p-3 text-left text-[11.5px] font-medium text-[#E11D48] dark:bg-[#4C0519]/40 dark:text-[#FB7185]"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{driveAuthError}</span>
              </div>
            )}

            <button
              type="button"
              disabled={checkingDriveAuth || signingInDrive}
              onClick={() => void handleConnectGoogleDrive()}
              className="mt-5 inline-flex h-11 w-full items-center justify-center gap-3 rounded-md border border-[#DADCE0] bg-white px-4 text-[13px] font-semibold text-[#1F1F1F] shadow-[0_1px_2px_rgba(0,0,0,0.08)] transition-colors hover:bg-[#F8F9FA] disabled:opacity-55 dark:border-[#3C4043] dark:bg-[#1E1E24] dark:text-[#F4F4F5] dark:hover:bg-[#272730]"
            >
              <svg className="h-[18px] w-[18px] shrink-0" viewBox="0 0 48 48" aria-hidden="true">
                <path
                  fill="#EA4335"
                  d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                />
                <path
                  fill="#4285F4"
                  d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                />
                <path
                  fill="#FBBC05"
                  d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                />
                <path
                  fill="#34A853"
                  d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                />
              </svg>
              <span>
                {signingInDrive ? 'Connexion en cours…' : 'Se connecter avec Google Drive'}
              </span>
            </button>

            <div className="mt-4 grid grid-cols-2 gap-2 border-t border-black/[0.06] pt-4 dark:border-white/[0.07]">
              <button
                type="button"
                onClick={() => navigateToApp('/')}
                className="inline-flex h-10 items-center justify-center gap-1.5 rounded-md bg-[#F2F2F5] px-3 text-[12px] font-semibold text-[#111113] transition-colors hover:bg-[#E7E7EC] dark:bg-[#1E1E24] dark:text-[#F4F4F5] dark:hover:bg-[#272730]"
              >
                <LayoutGrid className="h-3.5 w-3.5 shrink-0" />
                <span>Accueil</span>
              </button>
              <button
                type="button"
                onClick={() => navigateToApp('/services')}
                className="inline-flex h-10 items-center justify-center gap-1.5 rounded-md bg-[#F2F2F5] px-3 text-[12px] font-semibold text-[#111113] transition-colors hover:bg-[#E7E7EC] dark:bg-[#1E1E24] dark:text-[#F4F4F5] dark:hover:bg-[#272730]"
              >
                <Layers className="h-3.5 w-3.5 shrink-0" />
                <span>Services</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-dvh w-full overflow-x-clip bg-[#F2F2F5] text-[#111113] transition-colors duration-150 dark:bg-[#0C0C0E] dark:text-[#F4F4F5] lg:flex">
      {/* Desktop Budget-Matched Sidebar */}
      <aside className="no-print hidden lg:sticky lg:top-0 lg:flex lg:h-dvh lg:w-60 lg:shrink-0 lg:flex-col lg:bg-white/90 lg:backdrop-blur-md dark:lg:bg-[#141418]">
        <div className="flex h-16 min-w-0 items-center gap-2.5 px-5">
          <AgenciesLogo size={28} />
          <div className="min-w-0 flex-1 leading-tight">
            <div className="whitespace-nowrap text-[14px] font-bold tracking-[-0.03em] text-[#111113] dark:text-[#F4F4F5]">
              <span>N</span>
              <span className="ml-1 font-medium text-[#6E6E77] dark:text-[#A1A1AA]">Agences</span>
            </div>
            <div className="nb-text-accent truncate text-[10px] font-medium">
              {googleUser.email || 'Google Drive connecté'}
            </div>
          </div>
        </div>

        <div className="mx-4 border-t border-black/[0.06] dark:border-white/[0.06]" />

        <nav className="flex-1 space-y-4 overflow-y-auto px-3 py-3" aria-label="Menu Agences">
          <div className="space-y-1">
            <p className="px-3 text-[11px] font-semibold text-[#8E8E96] dark:text-[#71717A]">
              Essentiel
            </p>
            <button
              type="button"
              onClick={() => setSection('dashboard')}
              className={`nb-nav-item flex h-10 w-full min-w-0 items-center gap-3 rounded-md px-3.5 text-[12.5px] font-medium transition-colors ${
                section === 'dashboard'
                  ? 'nb-btn-accent'
                  : 'text-[#62626B] hover:bg-[#F2F2F5] hover:text-[#111113] dark:text-[#A1A1AA] dark:hover:bg-[#1E1E24] dark:hover:text-[#F4F4F5]'
              }`}
            >
              <LayoutDashboard className="h-4 w-4 shrink-0" strokeWidth={section === 'dashboard' ? 2.2 : 1.9} />
              <span className="truncate">Tableau de bord</span>
            </button>
          </div>

          <div className="space-y-1">
            <p className="px-3 text-[11px] font-semibold text-[#8E8E96] dark:text-[#71717A]">
              Espaces Google Drive
            </p>
            {(
              [
                { id: 'apercu', label: 'Aperçu', icon: Building2 },
                { id: 'projets', label: 'Projets', icon: FolderKanban },
                { id: 'budgets', label: 'Budgets', icon: Wallet },
                { id: 'fichiers', label: 'Fichiers', icon: FileText },
                { id: 'membres', label: 'Membres', icon: Users },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const active = section === 'workspaces' && workspaceSubTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setWorkspaceSubTab(item.id);
                    setSection('workspaces');
                  }}
                  className={`nb-nav-item flex h-10 w-full min-w-0 items-center gap-3 rounded-md px-3.5 text-[12.5px] font-medium transition-colors ${
                    active
                      ? 'nb-btn-accent'
                      : 'text-[#62626B] hover:bg-[#F2F2F5] hover:text-[#111113] dark:text-[#A1A1AA] dark:hover:bg-[#1E1E24] dark:hover:text-[#F4F4F5]'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" strokeWidth={active ? 2.2 : 1.9} />
                  <span className="truncate">{item.label}</span>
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
              onClick={() => navigateToApp(buildFinancesPath('agences', '/agences'))}
              className="nb-nav-item flex h-10 w-full min-w-0 items-center justify-between gap-2 rounded-md px-3.5 text-[12.5px] font-medium text-[#62626B] transition-colors hover:bg-[#F2F2F5] hover:text-[#111113] dark:text-[#A1A1AA] dark:hover:bg-[#1E1E24] dark:hover:text-[#F4F4F5]"
            >
              <span className="inline-flex min-w-0 items-center gap-3">
                <Landmark className="h-4 w-4 shrink-0" strokeWidth={1.9} />
                <span className="truncate">Finances · Agences</span>
              </span>
              <ChevronRight className="h-3.5 w-3.5 shrink-0 opacity-50" />
            </button>
            <button
              type="button"
              onClick={() => navigateToApp(buildSettingsPath('agences', '/agences'))}
              className="nb-nav-item flex h-10 w-full min-w-0 items-center justify-between gap-2 rounded-md px-3.5 text-[12.5px] font-medium text-[#62626B] transition-colors hover:bg-[#F2F2F5] hover:text-[#111113] dark:text-[#A1A1AA] dark:hover:bg-[#1E1E24] dark:hover:text-[#F4F4F5]"
            >
              <span className="inline-flex min-w-0 items-center gap-3">
                <Settings className="h-4 w-4 shrink-0" strokeWidth={1.9} />
                <span className="truncate">Paramètres · Agences</span>
              </span>
              <ChevronRight className="h-3.5 w-3.5 shrink-0 opacity-50" />
            </button>
          </div>
        </nav>

        <div className="mx-3 mb-2 rounded-lg bg-[#F7F7FA] p-3 dark:bg-[#1A1A20]">
          <div className="text-[10.5px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
            Solde des comptes
          </div>
          <div className="mt-0.5 truncate font-mono text-[14px] font-bold tabular-nums">
            {formatCurrency(analytics.totalWalletBalance, currency)}
          </div>
          <div className="mt-0.5 truncate text-[10.5px] text-[#8E8E96] tabular-nums dark:text-[#71717A]">
            {expenses.length} {expenses.length > 1 ? 'opérations' : 'opération'} · {wallets.length}{' '}
            {wallets.length > 1 ? 'comptes' : 'compte'}
          </div>
        </div>

        <div className="space-y-1.5 border-t border-black/[0.06] p-3 dark:border-white/[0.06]">
          <div className="grid grid-cols-2 gap-1.5">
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
          <div className="flex min-w-0 items-center gap-2">
            <select
              value={currency}
              onChange={(e) => handleCurrencyChange(e.target.value as CurrencyCode)}
              aria-label="Devise"
              className="nb-ring-accent h-10 min-w-0 flex-1 rounded-md bg-[#F2F2F5] px-2.5 text-[12px] font-medium focus:outline-none dark:bg-[#1C1C22]"
            >
              {CURRENCIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code} · {c.symbol}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleToggleTheme}
              aria-label="Thème"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-[#F2F2F5] text-[#62626B] hover:text-[#111113] dark:bg-[#1C1C22] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
          <div className="flex items-center gap-1.5">
            {hasSecurity && (
              <button
                type="button"
                onClick={lockApp}
                className="nb-nav-item flex h-9 flex-1 items-center justify-center gap-2 rounded-md px-2 text-[11px] font-medium text-[#62626B] hover:bg-[#F2F2F5] hover:text-[#111113] dark:text-[#A1A1AA] dark:hover:bg-[#1E1E24] dark:hover:text-[#F4F4F5]"
              >
                <Lock className="h-3.5 w-3.5" />
                <span>Verrouiller</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => void handleDisconnectGoogleDrive()}
              aria-label="Déconnexion Google Drive"
              className="nb-nav-item flex h-9 flex-1 items-center justify-center gap-2 rounded-md px-2 text-[11px] font-medium text-[#62626B] hover:bg-[#FFF1F2] hover:text-[#E11D48] dark:text-[#A1A1AA] dark:hover:bg-[#4C0519]/40 dark:hover:text-[#FB7185]"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Drive</span>
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Budget-Matched Mobile Header */}
        <header className="no-print sticky top-0 z-30 bg-[#F2F2F5]/90 pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] pt-[env(safe-area-inset-top)] backdrop-blur-md dark:bg-[#0C0C0E]/90 lg:hidden">
          <div className="flex h-[54px] items-center justify-between px-4 sm:px-5">
            <div className="flex min-w-0 items-center gap-2">
              <AgenciesLogo size={26} />
              <div className="min-w-0 leading-none">
                <div className="whitespace-nowrap text-[13.5px] font-bold tracking-[-0.03em] text-[#111113] dark:text-[#F4F4F5]">
                  <span>N</span>
                  <span className="ml-1 font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
                    Agences
                  </span>
                </div>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={() => void loadLocalData()}
                aria-label="Actualiser"
                className="flex h-10 w-10 items-center justify-center rounded-md bg-white/80 text-[#3F3F46] transition-colors hover:bg-white dark:bg-[#16161A] dark:text-[#E4E4E7] dark:hover:bg-[#222228]"
              >
                <RefreshCw className={`h-[16px] w-[16px] ${loading ? 'animate-spin' : ''}`} />
              </button>
              <button
                type="button"
                onClick={handleToggleTheme}
                aria-label="Thème"
                className="flex h-10 w-10 items-center justify-center rounded-md bg-white/80 text-[#3F3F46] transition-colors hover:bg-white dark:bg-[#16161A] dark:text-[#E4E4E7] dark:hover:bg-[#222228]"
              >
                {theme === 'dark' ? (
                  <Sun className="h-[17px] w-[17px]" strokeWidth={1.9} />
                ) : (
                  <Moon className="h-[17px] w-[17px]" strokeWidth={1.9} />
                )}
              </button>
              <button
                type="button"
                onClick={() => navigateToApp(buildSettingsPath('agences', '/agences'))}
                aria-label="Paramètres Agences"
                className="flex h-10 w-10 items-center justify-center rounded-md bg-white/80 text-[#3F3F46] transition-colors hover:bg-white dark:bg-[#16161A] dark:text-[#E4E4E7] dark:hover:bg-[#222228]"
              >
                <Settings className="h-[17px] w-[17px]" strokeWidth={1.9} />
              </button>
            </div>
          </div>
        </header>

        <main className="mx-auto w-full min-w-0 max-w-[1440px] flex-1 overflow-x-clip py-4 pb-[calc(5.5rem+env(safe-area-inset-bottom))] pl-[calc(1rem+env(safe-area-inset-left))] pr-[calc(1rem+env(safe-area-inset-right))] sm:py-5 sm:pl-[calc(1.5rem+env(safe-area-inset-left))] sm:pr-[calc(1.5rem+env(safe-area-inset-right))] lg:px-8 lg:py-6 lg:pb-10">
          {section === 'dashboard' ? (
            <div className="nb-page-enter min-w-0 space-y-4">
              {/* Executive Header + Period Switcher */}
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <p className="nb-text-accent truncate text-[11px] font-medium">
                    N Agences · Google Drive
                  </p>
                  <h1 className="mt-0.5 break-words font-[var(--font-display)] text-[19px] font-bold tracking-[-0.03em] [text-wrap:balance] sm:text-[22px]">
                    Tableau de bord
                  </h1>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <div
                    role="tablist"
                    aria-label="Période d’analyse"
                    className="inline-flex rounded-lg bg-white p-1 shadow-[0_1px_2px_rgba(0,0,0,0.03)] dark:bg-[#16161A] dark:shadow-none"
                  >
                    {(['month', '3m', '6m', 'year'] as AgenciesPeriod[]).map((p) => (
                      <button
                        key={p}
                        type="button"
                        role="tab"
                        aria-selected={period === p}
                        onClick={() => setPeriod(p)}
                        className={`h-8 whitespace-nowrap rounded-md px-2.5 text-[11.5px] font-semibold transition-colors ${
                          period === p
                            ? 'nb-btn-accent'
                            : 'text-[#6E6E77] hover:text-[#111113] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]'
                        }`}
                      >
                        {PERIOD_LABELS[p]}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() => void loadLocalData()}
                    aria-label="Actualiser"
                    className="hidden h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white text-[#62626B] shadow-[0_1px_2px_rgba(0,0,0,0.03)] hover:text-[#111113] dark:bg-[#16161A] dark:text-[#A1A1AA] dark:shadow-none dark:hover:text-[#F4F4F5] lg:flex"
                  >
                    <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setSection('workspaces')}
                    className="nb-btn-accent inline-flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3.5 text-[12px] font-semibold transition-colors"
                  >
                    <FolderOpen className="h-4 w-4 shrink-0" />
                    <span>Espaces Drive</span>
                  </button>
                </div>
              </div>

              {/* 4 KPI Strip — Budget Noir Borderless Cards */}
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <div className="nb-card-enter min-w-0 overflow-hidden rounded-lg bg-white px-4 py-3.5 shadow-[0_1px_2px_rgba(0,0,0,0.03)] dark:bg-[#16161A] dark:shadow-none">
                  <div className="truncate text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
                    Reçu · {PERIOD_LABELS[period]}
                  </div>
                  <div
                    title={formatCurrency(analytics.income, currency)}
                    className="mt-1 truncate font-mono text-[16px] font-bold text-[#059669] tabular-nums dark:text-[#34D399] sm:text-[18.5px]"
                  >
                    {formatCurrency(analytics.income, currency)}
                  </div>
                  <div className="mt-1 flex items-center gap-1 truncate text-[10.5px] text-[#8E8E96] tabular-nums dark:text-[#71717A]">
                    {analytics.incomeDelta !== null ? (
                      <>
                        {analytics.incomeDelta >= 0 ? (
                          <TrendingUp className="h-3 w-3 shrink-0 text-[#059669] dark:text-[#34D399]" />
                        ) : (
                          <TrendingDown className="h-3 w-3 shrink-0 text-[#E11D48] dark:text-[#FB7185]" />
                        )}
                        <span>
                          {analytics.incomeDelta >= 0 ? '+' : ''}
                          {analytics.incomeDelta}%
                        </span>
                      </>
                    ) : (
                      <span>Entrées</span>
                    )}
                  </div>
                </div>

                <div className="nb-card-enter nb-stagger-1 min-w-0 overflow-hidden rounded-lg bg-white px-4 py-3.5 shadow-[0_1px_2px_rgba(0,0,0,0.03)] dark:bg-[#16161A] dark:shadow-none">
                  <div className="truncate text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
                    Dépensé · {PERIOD_LABELS[period]}
                  </div>
                  <div
                    title={formatCurrency(analytics.expense, currency)}
                    className="mt-1 truncate font-mono text-[16px] font-bold tabular-nums sm:text-[18.5px]"
                  >
                    {formatCurrency(analytics.expense, currency)}
                  </div>
                  <div className="mt-1 truncate text-[10.5px] text-[#8E8E96] tabular-nums dark:text-[#71717A]">
                    {analytics.entryCount} {analytics.entryCount > 1 ? 'opérations' : 'opération'}
                    {analytics.expenseDelta !== null
                      ? ` · ${analytics.expenseDelta >= 0 ? '+' : ''}${analytics.expenseDelta}%`
                      : ''}
                  </div>
                </div>

                <div className="nb-card-enter nb-stagger-2 min-w-0 overflow-hidden rounded-lg bg-white px-4 py-3.5 shadow-[0_1px_2px_rgba(0,0,0,0.03)] dark:bg-[#16161A] dark:shadow-none">
                  <div className="truncate text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
                    Résultat net
                  </div>
                  <div
                    title={`${analytics.net >= 0 ? '+' : ''}${formatCurrency(analytics.net, currency)}`}
                    className={`mt-1 truncate font-mono text-[16px] font-bold tabular-nums sm:text-[18.5px] ${
                      analytics.net >= 0
                        ? 'nb-text-accent'
                        : 'text-[#E11D48] dark:text-[#FB7185]'
                    }`}
                  >
                    {analytics.net >= 0 ? '+' : ''}
                    {formatCurrency(analytics.net, currency)}
                  </div>
                  <div className="mt-1 truncate text-[10.5px] text-[#8E8E96] tabular-nums dark:text-[#71717A]">
                    Solde {formatCurrency(analytics.totalWalletBalance, currency)}
                  </div>
                </div>

                <div className="nb-card-enter nb-stagger-3 min-w-0 overflow-hidden rounded-lg bg-white px-4 py-3.5 shadow-[0_1px_2px_rgba(0,0,0,0.03)] dark:bg-[#16161A] dark:shadow-none">
                  <div className="truncate text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
                    Épargne &amp; rappels
                  </div>
                  <div className="mt-1 truncate font-mono text-[16px] font-bold tabular-nums sm:text-[18.5px]">
                    {analytics.savingsRate !== null ? `${analytics.savingsRate}%` : '—'}
                  </div>
                  <div className="mt-1 truncate text-[10.5px] text-[#8E8E96] tabular-nums dark:text-[#71717A]">
                    {analytics.pendingRemindersCount}{' '}
                    {analytics.pendingRemindersCount > 1 ? 'rappels' : 'rappel'} ·{' '}
                    {recurringRules.length}{' '}
                    {recurringRules.length > 1 ? 'régulières' : 'régulière'}
                  </div>
                </div>
              </div>

              {/* Charts Row */}
              <div className="grid grid-cols-1 items-stretch gap-3 xl:grid-cols-12">
                <section className="flex min-w-0 flex-col rounded-lg bg-white p-4 shadow-[0_1px_2px_rgba(0,0,0,0.03)] dark:bg-[#16161A] dark:shadow-none sm:p-5 xl:col-span-7">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <h2 className="font-[var(--font-display)] text-[13.5px] font-semibold">
                      Entrées et sorties
                    </h2>
                    <div
                      role="tablist"
                      className="inline-flex rounded-md bg-[#F2F2F5] p-0.5 dark:bg-[#1C1C22]"
                    >
                      <button
                        type="button"
                        role="tab"
                        aria-selected={chartMode === 'bars'}
                        onClick={() => setChartMode('bars')}
                        className={`h-8 whitespace-nowrap rounded px-2.5 text-[11px] font-semibold transition-colors ${
                          chartMode === 'bars'
                            ? 'nb-text-accent bg-white shadow-xs dark:bg-[#2A2A33]'
                            : 'text-[#6E6E77] dark:text-[#A1A1AA]'
                        }`}
                      >
                        Barres
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={chartMode === 'net'}
                        onClick={() => setChartMode('net')}
                        className={`h-8 whitespace-nowrap rounded px-2.5 text-[11px] font-semibold transition-colors ${
                          chartMode === 'net'
                            ? 'nb-text-accent bg-white shadow-xs dark:bg-[#2A2A33]'
                            : 'text-[#6E6E77] dark:text-[#A1A1AA]'
                        }`}
                      >
                        Solde net
                      </button>
                    </div>
                  </div>
                  <div className="flex-1">
                    {chartMode === 'bars' ? (
                      <GroupedBarChart
                        data={analytics.groupedSeries}
                        primaryLabel="Entrées"
                        secondaryLabel="Dépenses"
                        primaryColorClass="nb-fill-accent"
                        secondaryColorClass="bg-[#111113]/25 dark:bg-white/25"
                        primaryDotClass="nb-fill-accent"
                        secondaryDotClass="bg-[#111113]/35 dark:bg-white/35"
                        formatValue={(v) => formatCurrency(v, currency)}
                        formatShort={(v) => formatShortNumber(v, currency)}
                        emptyText="Aucune donnée."
                      />
                    ) : (
                      <TrendAreaChart
                        data={analytics.netTrendSeries}
                        strokeColor={accentPalette.primary}
                        fillId="agences-net-fill"
                        fillColor={accentPalette.primary}
                        formatValue={(v) => formatCurrency(v, currency)}
                        emptyText="Aucune donnée."
                      />
                    )}
                  </div>
                </section>

                <section className="flex min-w-0 flex-col rounded-lg bg-white p-4 shadow-[0_1px_2px_rgba(0,0,0,0.03)] dark:bg-[#16161A] dark:shadow-none sm:p-5 xl:col-span-5">
                  <div className="mb-3">
                    <h2 className="font-[var(--font-display)] text-[13.5px] font-semibold">
                      Répartition des dépenses
                    </h2>
                  </div>
                  <div className="flex flex-1 items-center">
                    <BreakdownDonutChart
                      segments={analytics.donutSegments}
                      formatValue={(v) => formatCurrency(v, currency, true)}
                      centerLabel="Dépenses"
                      emptyText="Aucune dépense."
                    />
                  </div>
                </section>
              </div>

              {/* Secondary Row: Wallets + Upcoming Deadlines */}
              <div className="grid grid-cols-1 items-stretch gap-3 lg:grid-cols-2">
                <section className="flex min-w-0 flex-col rounded-lg bg-white shadow-[0_1px_2px_rgba(0,0,0,0.03)] dark:bg-[#16161A] dark:shadow-none">
                  <div className="border-b border-black/[0.05] px-4 py-3 dark:border-white/[0.05]">
                    <h2 className="font-[var(--font-display)] text-[13px] font-semibold">
                      Portefeuilles
                    </h2>
                  </div>
                  <div className="flex-1 p-4">
                    <HorizontalBarList
                      items={analytics.walletBars}
                      trackClass="bg-[#F2F2F5] dark:bg-[#222228]"
                      emptyText="Aucun portefeuille."
                    />
                  </div>
                </section>

                <section className="flex min-w-0 flex-col rounded-lg bg-white shadow-[0_1px_2px_rgba(0,0,0,0.03)] dark:bg-[#16161A] dark:shadow-none">
                  <div className="flex items-center justify-between gap-2 border-b border-black/[0.05] px-4 py-3 dark:border-white/[0.05]">
                    <h2 className="font-[var(--font-display)] text-[13px] font-semibold">
                      Échéances
                    </h2>
                    <CalendarClock className="nb-text-accent h-4 w-4 shrink-0" />
                  </div>
                  <div className="flex-1 divide-y divide-black/[0.05] dark:divide-white/[0.05]">
                    {analytics.upcomingReminders.length === 0 &&
                    analytics.activeRecurring.length === 0 ? (
                      <div className="flex h-full flex-col items-center justify-center px-4 py-7 text-center">
                        <p className="text-[12px] text-[#6E6E77] dark:text-[#A1A1AA]">
                          Aucune échéance en attente
                        </p>
                      </div>
                    ) : (
                      <>
                        {analytics.upcomingReminders.map((rem) => (
                          <div
                            key={rem.id}
                            className="flex min-h-[44px] min-w-0 items-center justify-between gap-3 px-4 py-2.5"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="truncate text-[12.5px] font-medium">{rem.title}</div>
                              <div className="truncate text-[10.5px] text-[#8E8E96] dark:text-[#71717A]">
                                {rem.date || 'À venir'}
                                {rem.time ? ` · ${rem.time}` : ''}
                              </div>
                            </div>
                            {rem.estimatedAmount !== undefined && (
                              <span className="shrink-0 font-mono text-[11.5px] font-semibold tabular-nums">
                                {formatCurrency(rem.estimatedAmount, currency)}
                              </span>
                            )}
                          </div>
                        ))}
                        {analytics.activeRecurring.map((rule) => (
                          <div
                            key={rule.id}
                            className="flex min-h-[44px] min-w-0 items-center justify-between gap-3 px-4 py-2.5"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="truncate text-[12.5px] font-medium">{rule.label}</div>
                              <div className="truncate text-[10.5px] text-[#8E8E96] dark:text-[#71717A]">
                                Récurrent · {rule.nextDueDate}
                              </div>
                            </div>
                            <span className="shrink-0 font-mono text-[11.5px] font-semibold tabular-nums">
                              {formatCurrency(rule.amount, currency)}
                            </span>
                          </div>
                        ))}
                      </>
                    )}
                  </div>
                </section>
              </div>

              {/* Recent Operations */}
              <section className="flex min-w-0 flex-col overflow-hidden rounded-lg bg-white shadow-[0_1px_2px_rgba(0,0,0,0.03)] dark:bg-[#16161A] dark:shadow-none">
                <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-black/[0.05] px-4 py-3 dark:border-white/[0.05]">
                  <h2 className="font-[var(--font-display)] text-[13px] font-semibold">
                    Dernières opérations
                  </h2>
                  <div
                    role="tablist"
                    className="inline-flex rounded-md bg-[#F2F2F5] p-0.5 dark:bg-[#1C1C22]"
                  >
                    {(
                      [
                        ['all', 'Toutes'],
                        ['income', 'Entrées'],
                        ['expense', 'Dépenses'],
                      ] as [AgenciesFeedFilter, string][]
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        role="tab"
                        aria-selected={feedFilter === id}
                        onClick={() => setFeedFilter(id)}
                        className={`h-8 whitespace-nowrap rounded px-2.5 text-[11px] font-semibold transition-colors ${
                          feedFilter === id
                            ? 'nb-text-accent bg-white shadow-xs dark:bg-[#2A2A33]'
                            : 'text-[#6E6E77] dark:text-[#A1A1AA]'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="divide-y divide-black/[0.05] dark:divide-white/[0.05]">
                  {filteredRecentExpenses.length === 0 ? (
                    <div className="flex flex-col items-center justify-center px-4 py-7 text-center">
                      <p className="text-[12px] text-[#6E6E77] dark:text-[#A1A1AA]">
                        Aucune opération
                      </p>
                    </div>
                  ) : (
                    filteredRecentExpenses.map((entry) => {
                      const income = isIncomeEntry(entry);
                      const meta = getCategoryMeta(entry.category, customCategories);
                      return (
                        <div
                          key={entry.id}
                          className="flex min-h-[46px] min-w-0 items-center justify-between gap-3 px-4 py-2.5 transition-colors hover:bg-[#FAFAFC] dark:hover:bg-[#1C1C22]"
                        >
                          <div className="flex min-w-0 flex-1 items-center gap-2.5">
                            <CategoryIcon
                              category={entry.category}
                              customCategories={customCategories}
                              className="h-3.5 w-3.5 shrink-0 text-[#6E6E77] dark:text-[#A1A1AA]"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="truncate text-[12.5px] font-medium">{entry.label}</div>
                              <div className="truncate text-[10.5px] text-[#8E8E96] dark:text-[#71717A]">
                                {entry.date} · {meta.label}
                              </div>
                            </div>
                          </div>
                          <span
                            title={formatCurrency(entry.amount, currency)}
                            className={`max-w-[42%] shrink-0 truncate font-mono text-[12px] font-semibold tabular-nums ${
                              income ? 'text-[#059669] dark:text-[#34D399]' : ''
                            }`}
                          >
                            {income ? '+' : '−'}
                            {formatCurrency(entry.amount, currency)}
                          </span>
                        </div>
                      );
                    })
                  )}
                </div>

                <div className="border-t border-black/[0.05] px-4 py-3 dark:border-white/[0.05]">
                  <button
                    type="button"
                    onClick={() => setSection('workspaces')}
                    className="nb-text-accent inline-flex items-center gap-1.5 text-[11.5px] font-semibold transition-opacity hover:opacity-75"
                  >
                    Ouvrir mes espaces Drive
                    <ArrowRight className="h-3.5 w-3.5 shrink-0" />
                  </button>
                </div>
              </section>
            </div>
          ) : (
            <AgenciesView
              expenses={expenses}
              currency={currency}
              reminders={reminders}
              wallets={wallets}
              recurringRules={recurringRules}
              invoices={invoices}
              customCategories={customCategories}
              onImportJson={handleImportJson}
              onBack={() => setSection('dashboard')}
              onNotify={showToast}
              controlledSubTab={workspaceSubTab}
              onSubTabChange={setWorkspaceSubTab}
              hideSubTabBar
            />
          )}
        </main>
      </div>

      {/* Budget-Matched Mobile Bottom Tab Bar */}
      <nav
        aria-label="Navigation mobile Agences"
        className="no-print fixed bottom-0 left-0 right-0 z-40 grid min-h-16 grid-cols-5 bg-white/94 pb-[max(0.5rem,env(safe-area-inset-bottom))] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] shadow-[0_-4px_20px_-8px_rgba(17,17,19,0.08)] backdrop-blur-md dark:bg-[#141418]/94 dark:shadow-[0_-4px_24px_-8px_rgba(0,0,0,0.45)] lg:hidden"
      >
        {(
          [
            {
              key: 'dashboard',
              label: 'Tableau',
              icon: LayoutDashboard,
              active: !moreMenuOpen && section === 'dashboard',
              onClick: () => {
                setMoreMenuOpen(false);
                setSection('dashboard');
              },
            },
            {
              key: 'workspaces',
              label: 'Espaces',
              icon: Building2,
              active: !moreMenuOpen && section === 'workspaces' && workspaceSubTab === 'apercu',
              onClick: () => {
                setMoreMenuOpen(false);
                setWorkspaceSubTab('apercu');
                setSection('workspaces');
              },
            },
            {
              key: 'projets',
              label: 'Projets',
              icon: FolderKanban,
              isCenter: true,
              active: !moreMenuOpen && section === 'workspaces' && workspaceSubTab === 'projets',
              onClick: () => {
                setMoreMenuOpen(false);
                setWorkspaceSubTab('projets');
                setSection('workspaces');
              },
            },
            {
              key: 'budgets',
              label: 'Budgets',
              icon: Wallet,
              active: !moreMenuOpen && section === 'workspaces' && workspaceSubTab === 'budgets',
              onClick: () => {
                setMoreMenuOpen(false);
                setWorkspaceSubTab('budgets');
                setSection('workspaces');
              },
            },
            {
              key: 'plus',
              label: 'Plus',
              icon: MoreHorizontal,
              active:
                moreMenuOpen ||
                (section === 'workspaces' &&
                  (workspaceSubTab === 'fichiers' || workspaceSubTab === 'membres')),
              onClick: () => setMoreMenuOpen((prev) => !prev),
            },
          ] as {
            key: string;
            label: string;
            icon: typeof Building2;
            isCenter?: boolean;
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
              style={item.active && !item.isCenter ? { color: 'var(--nb-accent-text)' } : undefined}
              className={`nb-nav-item flex min-h-[44px] min-w-0 flex-col items-center justify-center gap-0.5 transition-colors focus-visible:outline-none ${
                item.active
                  ? 'text-[#111113] dark:text-[#F4F4F5]'
                  : 'text-[#A1A1AA] hover:text-[#3F3F46] dark:text-[#71717A] dark:hover:text-[#E4E4E7]'
              }`}
            >
              {item.isCenter ? (
                <span
                  className={`flex h-8 w-8 items-center justify-center rounded transition-colors ${
                    item.active
                      ? 'nb-btn-accent'
                      : 'nb-text-accent bg-[#F4F4F5] dark:bg-[#222228]'
                  }`}
                >
                  <Icon className="h-[18px] w-[18px]" strokeWidth={2.2} />
                </span>
              ) : (
                <Icon className="h-5 w-5" strokeWidth={item.active ? 2.2 : 1.8} />
              )}
              <span
                className={`max-w-full truncate text-[10px] font-medium ${
                  item.isCenter ? 'mt-0.5' : ''
                }`}
              >
                {item.label}
              </span>
            </button>
          );
        })}
      </nav>

      {/* Mobile More Sheet — Classified Menus */}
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
                  setSection('dashboard');
                  setMoreMenuOpen(false);
                }}
                className={`flex min-h-[50px] w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left transition-colors ${
                  section === 'dashboard'
                    ? 'nb-bg-accent-soft'
                    : 'hover:bg-black/[0.03] dark:hover:bg-white/[0.04]'
                }`}
              >
                <span className="flex min-w-0 items-center gap-3">
                  <span
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-md ${
                      section === 'dashboard'
                        ? 'nb-btn-accent'
                        : 'bg-white text-[#111113] dark:bg-[#25252D] dark:text-[#F4F4F5]'
                    }`}
                  >
                    <LayoutDashboard className="h-[17px] w-[17px]" strokeWidth={1.9} />
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-[13px] font-semibold text-[#111113] dark:text-[#F4F4F5]">
                      Tableau de bord
                    </span>
                    <span className="block truncate text-[11px] text-[#6E6E77] dark:text-[#A1A1AA]">
                      Entrées, comptes et prochains rappels
                    </span>
                  </span>
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-[#A1A1AA] dark:text-[#71717A]" />
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <p className="px-1 text-[11px] font-semibold text-[#6E6E77] dark:text-[#A1A1AA]">
              Espaces Google Drive
            </p>
            <div className="overflow-hidden rounded-lg bg-[#F7F7FA] dark:bg-[#1C1C22]">
              {(
                [
                  {
                    id: 'apercu' as AgencySubTab,
                    label: 'Aperçu des espaces',
                    subtitle: 'Résumé du dossier partagé',
                    icon: Building2,
                  },
                  {
                    id: 'projets' as AgencySubTab,
                    label: 'Projets d’équipe',
                    subtitle: 'Projets en cours et tâches',
                    icon: FolderKanban,
                  },
                  {
                    id: 'budgets' as AgencySubTab,
                    label: 'Budgets & cagnottes',
                    subtitle: 'Plafonds mensuels et budgets partagés',
                    icon: Wallet,
                  },
                  {
                    id: 'fichiers' as AgencySubTab,
                    label: 'Fichiers Drive',
                    subtitle: 'Exports JSON et documents partagés',
                    icon: FileText,
                  },
                  {
                    id: 'membres' as AgencySubTab,
                    label: 'Membres & accès',
                    subtitle: 'Collaborateurs et autorisations Drive',
                    icon: Users,
                  },
                ] as const
              ).map((item, idx) => {
                const ItemIcon = item.icon;
                const active = section === 'workspaces' && workspaceSubTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setWorkspaceSubTab(item.id);
                      setSection('workspaces');
                      setMoreMenuOpen(false);
                    }}
                    className={`flex min-h-[52px] w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left transition-colors ${
                      idx > 0 ? 'border-t border-black/[0.05] dark:border-white/[0.06]' : ''
                    } ${
                      active
                        ? 'nb-bg-accent-soft'
                        : 'hover:bg-black/[0.03] dark:hover:bg-white/[0.04]'
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-3">
                      <span
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-md ${
                          active
                            ? 'nb-btn-accent'
                            : 'bg-white text-[#111113] dark:bg-[#25252D] dark:text-[#F4F4F5]'
                        }`}
                      >
                        <ItemIcon className="h-[17px] w-[17px]" strokeWidth={1.9} />
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate text-[13px] font-semibold text-[#111113] dark:text-[#F4F4F5]">
                          {item.label}
                        </span>
                        <span className="block truncate text-[11px] text-[#6E6E77] dark:text-[#A1A1AA]">
                          {item.subtitle}
                        </span>
                      </span>
                    </span>
                    <ChevronRight className="h-4 w-4 shrink-0 text-[#A1A1AA] dark:text-[#71717A]" />
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2 border-t border-black/[0.06] pt-3 dark:border-white/[0.08]">
            <p className="px-1 text-[11px] font-semibold text-[#6E6E77] dark:text-[#A1A1AA]">
              Modules affectés à Agences
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setMoreMenuOpen(false);
                  navigateToApp(buildFinancesPath('agences', '/agences'));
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
                  navigateToApp(buildSettingsPath('agences', '/agences'));
                }}
                className="flex h-10 items-center justify-center gap-2 rounded-lg bg-[#F2F2F5] px-3 text-[12px] font-semibold text-[#111113] dark:bg-[#1C1C22] dark:text-[#F4F4F5]"
              >
                <Settings className="nb-text-accent h-4 w-4 shrink-0" />
                <span className="truncate">Paramètres</span>
              </button>
            </div>
          </div>

          <div className="space-y-2 border-t border-black/[0.06] pt-3 dark:border-white/[0.08]">
            <p className="px-1 text-[11px] font-semibold text-[#6E6E77] dark:text-[#A1A1AA]">
              Application &amp; accès
            </p>
            <div className="grid grid-cols-2 gap-2">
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

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <select
                value={currency}
                onChange={(e) => handleCurrencyChange(e.target.value as CurrencyCode)}
                aria-label="Devise"
                className="h-10 min-w-0 flex-1 rounded-md bg-[#F2F2F5] px-2.5 text-[12px] font-semibold dark:bg-[#1C1C22]"
              >
                {CURRENCIES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code} · {c.symbol}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={handleToggleTheme}
                className="inline-flex h-10 items-center gap-2 rounded-md bg-[#F2F2F5] px-3 text-[12px] font-semibold dark:bg-[#1C1C22]"
              >
                {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
                <span>{theme === 'dark' ? 'Clair' : 'Sombre'}</span>
              </button>
              {hasSecurity && (
                <button
                  type="button"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    lockApp();
                  }}
                  aria-label="Verrouiller"
                  className="inline-flex h-10 items-center justify-center rounded-md bg-[#F2F2F5] px-3 text-[12px] font-semibold dark:bg-[#1C1C22]"
                >
                  <Lock className="h-4 w-4" />
                </button>
              )}
              <button
                type="button"
                onClick={() => void handleDisconnectGoogleDrive()}
                aria-label="Déconnexion Google Drive"
                className="inline-flex h-10 items-center gap-1.5 rounded-md bg-[#FFF1F2] px-3 text-[12px] font-semibold text-[#E11D48] dark:bg-[#4C0519]/40 dark:text-[#FB7185]"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Drive</span>
              </button>
            </div>
          </div>
        </div>
      </BottomSheetModal>

      {/* Toast */}
      {toast && (
        <div
          role="status"
          className="nb-toast-enter no-print fixed bottom-20 left-1/2 z-50 max-w-[calc(100vw-2rem)] -translate-x-1/2 break-words rounded-lg bg-[#111113] px-4 py-2.5 text-center text-[12.5px] font-medium text-white shadow-lg dark:bg-[#F4F4F5] dark:text-[#111113] lg:bottom-5"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
