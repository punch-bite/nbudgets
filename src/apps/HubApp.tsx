import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Boxes,
  Building2,
  ChevronLeft,
  ChevronRight,
  FileText,
  FolderKanban,
  Landmark,
  Layers,
  LayoutGrid,
  Lock,
  Moon,
  MoreHorizontal,
  Package,
  RefreshCw,
  Settings,
  Shield,
  Sun,
  Target,
  TrendingUp,
  User,
  Users,
  Wallet,
} from 'lucide-react';
import { navigateToApp } from '../components/AppSwitcher';
import { BottomSheetModal } from '../components/BottomSheetModal';
import {
  BreakdownDonutChart,
  BreakdownSegment,
  GroupedBarChart,
  GroupedSeriesDatum,
  HorizontalBarList,
  RankedBarItem,
} from '../components/MicroserviceCharts';
import {
  AgenciesLogo,
  FinancesLogo,
  GlobalSuiteLogo,
  ProfileLogo,
  SettingsLogo,
  StockLogo,
} from '../components/MicroserviceLogos';
import { NBudgetLogo } from '../components/NBudgetLogo';
import { useSecurity } from '../components/SecurityProvider';
import {
  StockInvoice,
  StockItem,
  StockMovement,
  StockSummary,
  fetchStockData,
  fetchStockExtendedData,
} from '../services/stockClient';
import {
  BudgetProject,
  BudgetSettings,
  CURRENCIES,
  CurrencyCode,
  Expense,
  RecurringRule,
  ReminderTask,
  UserProfile,
  WalletAccount,
  isIncomeEntry,
} from '../types/expense';
import { formatCurrency, formatShortNumber, getTodayKey, MONTH_SHORT_FR } from '../utils/format';
import { initLocalHiveDb } from '../utils/hiveDb';
import {
  buildFinancesPath,
  buildSettingsPath,
  useUnifiedPrefs,
} from '../utils/unifiedTheme';

export type HubViewMode = 'dashboard' | 'services';

interface HubAppProps {
  initialView?: HubViewMode;
}

function monthKeyOf(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

export function HubApp({ initialView = 'dashboard' }: HubAppProps) {
  const { hasSecurity, lockApp, pinConfig, biometricConfig } = useSecurity();
  const { theme, currency, accentPalette, toggleTheme, changeCurrency } = useUnifiedPrefs();
  const [view, setView] = useState<HubViewMode>(initialView);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [loading, setLoading] = useState(true);

  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [wallets, setWallets] = useState<WalletAccount[]>([]);
  const [reminders, setReminders] = useState<ReminderTask[]>([]);
  const [projects, setProjects] = useState<BudgetProject[]>([]);
  const [budgets, setBudgets] = useState<BudgetSettings>({ byCategory: {}, updatedAt: 0 });
  const [recurringRules, setRecurringRules] = useState<RecurringRule[]>([]);
  const [userProfile, setUserProfile] = useState<UserProfile>({ name: '', email: '', updatedAt: 0 });

  const [stockItems, setStockItems] = useState<StockItem[]>([]);
  const [stockMovements, setStockMovements] = useState<StockMovement[]>([]);
  const [stockInvoices, setStockInvoices] = useState<StockInvoice[]>([]);
  const [stockSummary, setStockSummary] = useState<StockSummary>({
    totalItems: 0,
    totalUnits: 0,
    totalValue: 0,
    lowStockCount: 0,
    outOfStockCount: 0,
  });
  const [clientsCount, setClientsCount] = useState(0);
  const [suppliersCount, setSuppliersCount] = useState(0);

  useEffect(() => {
    setView(initialView);
  }, [initialView]);

  useEffect(() => {
    const syncFromPath = () => {
      const p = window.location.pathname;
      setView(p === '/services' || p.startsWith('/services/') ? 'services' : 'dashboard');
    };
    window.addEventListener('popstate', syncFromPath);
    return () => window.removeEventListener('popstate', syncFromPath);
  }, []);

  const loadAllStats = useCallback(async () => {
    setLoading(true);
    try {
      const [db, stockData, stockExt] = await Promise.all([
        initLocalHiveDb(),
        fetchStockData().catch(() => ({
          items: [] as StockItem[],
          movements: [] as StockMovement[],
          summary: {
            totalItems: 0,
            totalUnits: 0,
            totalValue: 0,
            lowStockCount: 0,
            outOfStockCount: 0,
          },
        })),
        fetchStockExtendedData().catch(() => ({
          company: null,
          suppliers: [],
          clients: [],
          invoices: [] as StockInvoice[],
        })),
      ]);

      setExpenses(db.expenses);
      setWallets(db.wallets);
      setReminders(db.reminders);
      setProjects(db.projects);
      setBudgets(db.budgets);
      setRecurringRules(db.recurring);
      if (db.userProfile) {
        setUserProfile(db.userProfile);
      }

      setStockItems(stockData.items);
      setStockMovements(stockData.movements);
      setStockSummary(stockData.summary);
      setStockInvoices(stockExt.invoices);
      setClientsCount(stockExt.clients.length);
      setSuppliersCount(stockExt.suppliers.length);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAllStats();
  }, [loadAllStats]);

  const stats = useMemo(() => {
    const walletBalance = wallets.reduce((acc, w) => acc + w.initialBalance, 0);

    // Compute month net & cashflow series
    const curYear = new Date().getFullYear();
    const curMonth = new Date().getMonth();
    const currentMonthEntries = expenses.filter((e) => {
      const parts = e.date.split('-').map(Number);
      return parts[0] === curYear && parts[1] - 1 === curMonth;
    });

    let monthIn = 0;
    let monthOut = 0;
    for (const e of currentMonthEntries) {
      if (isIncomeEntry(e)) monthIn += e.amount;
      else monthOut += e.amount;
    }
    const monthNet = monthIn - monthOut;

    // 6-month series
    const seriesMap = new Map<string, { in: number; out: number }>();
    const now = new Date();
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      seriesMap.set(monthKeyOf(d), { in: 0, out: 0 });
    }

    for (const e of expenses) {
      const d = new Date(e.date);
      const mk = monthKeyOf(d);
      if (seriesMap.has(mk)) {
        const cur = seriesMap.get(mk)!;
        if (isIncomeEntry(e)) cur.in += e.amount;
        else cur.out += e.amount;
      }
    }

    const cashflowSeries: GroupedSeriesDatum[] = Array.from(seriesMap.entries()).map(([k, v]) => {
      const [y, m] = k.split('-').map(Number);
      return {
        key: k,
        label: MONTH_SHORT_FR[m - 1],
        fullLabel: `${MONTH_SHORT_FR[m - 1]} ${y}`,
        primary: v.in,
        secondary: v.out,
      };
    });

    // Donut breakdown
    const categoryTotals = new Map<string, number>();
    for (const e of expenses) {
      if (!isIncomeEntry(e)) {
        categoryTotals.set(e.category, (categoryTotals.get(e.category) || 0) + e.amount);
      }
    }
    const sortedCats = Array.from(categoryTotals.entries()).sort((a, b) => b[1] - a[1]);
    const palette = ['#111113', '#3F3F46', '#71717A', '#A1A1AA', '#D4D4D8', '#52525B'];
    const donutSegments: BreakdownSegment[] = sortedCats.slice(0, 5).map(([cat, amount], idx) => ({
      id: cat,
      label: cat,
      value: amount,
      color: palette[idx % palette.length],
    }));

    const activeProjectsCount = projects.filter((p) => p.status === 'actif').length;
    const pendingRemindersCount = reminders.filter((r) => r.enabled && !r.completedDate).length;
    const dueTodayCount = reminders.filter((r) => r.enabled && !r.completedDate && r.date === getTodayKey()).length;
    const criticalStockCount = stockItems.filter((it) => it.quantity <= it.minThreshold).length;

    const totalPatrimoine = walletBalance + stockSummary.totalValue;

    const maxServiceVal = Math.max(walletBalance, stockSummary.totalValue, activeProjectsCount * 1000, Math.max(0, monthNet), 1);
    const serviceBars: RankedBarItem[] = [
      {
        id: 'budget',
        label: 'Budget',
        value: walletBalance,
        displayValue: formatCurrency(walletBalance, currency),
        pct: Math.round((walletBalance / maxServiceVal) * 100),
        barColor: 'var(--nb-accent, #34D399)',
      },
      {
        id: 'stock',
        label: 'Stock',
        value: stockSummary.totalValue,
        displayValue: formatCurrency(stockSummary.totalValue, currency),
        pct: Math.round((stockSummary.totalValue / maxServiceVal) * 100),
        barColor: '#3F3F46',
      },
      {
        id: 'agences',
        label: 'Agences',
        value: activeProjectsCount * 1000,
        displayValue: formatCurrency(activeProjectsCount * 1000, currency),
        pct: Math.round(((activeProjectsCount * 1000) / maxServiceVal) * 100),
        barColor: '#71717A',
      },
      {
        id: 'finances',
        label: 'Finances',
        value: Math.max(0, monthNet),
        displayValue: formatCurrency(Math.max(0, monthNet), currency),
        pct: Math.round((Math.max(0, monthNet) / maxServiceVal) * 100),
        barColor: '#059669',
      },
    ];

    const activeBudgetsCount = Object.keys(budgets.byCategory || {}).length;
    const activeRecurringCount = recurringRules.filter((r) => r.enabled).length;
    const totalAlerts = criticalStockCount + dueTodayCount;

    return {
      walletBalance,
      monthIn,
      monthOut,
      monthNet,
      cashflowSeries,
      donutSegments,
      activeProjectsCount,
      pendingRemindersCount,
      dueTodayCount,
      criticalStockCount,
      totalPatrimoine,
      serviceBars,
      activeBudgetsCount,
      activeRecurringCount,
      totalAlerts,
    };
  }, [expenses, wallets, projects, reminders, stockItems, stockSummary, budgets, recurringRules, currency]);

  const serviceCards = [
    {
      id: 'budget' as const,
      title: 'Budget',
      path: '/budget',
      logo: <NBudgetLogo size={36} tone="budget" />,
      kpiValue: formatCurrency(stats.walletBalance, currency, true),
      kpiLabel: 'Dépenses et projets',
      requiresDrive: false,
      metrics: [
        { icon: Wallet, text: `${wallets.length}` },
        { icon: ArrowUpRight, text: `${expenses.length}` },
        { icon: FolderKanban, text: `${stats.activeProjectsCount}` },
      ],
      quickLinks: [
        { label: 'Finances · Budget', path: buildFinancesPath('budget', '/services') },
        { label: 'Réglages · Budget', path: buildSettingsPath('budget', '/services') },
      ],
    },
    {
      id: 'agences' as const,
      title: 'Agences',
      path: '/agences',
      logo: <AgenciesLogo size={36} />,
      kpiValue: `${stats.activeProjectsCount} · ${stats.pendingRemindersCount}`,
      kpiLabel: 'Google Drive collaboratif',
      requiresDrive: true,
      metrics: [
        { icon: Building2, text: 'Drive' },
        { icon: FolderKanban, text: `${stats.activeProjectsCount}` },
        { icon: Users, text: 'Équipe' },
      ],
      quickLinks: [
        { label: 'Finances · Agences', path: buildFinancesPath('agences', '/services') },
        { label: 'Réglages · Agences', path: buildSettingsPath('agences', '/services') },
      ],
    },
    {
      id: 'stock' as const,
      title: 'Stock',
      path: '/stock',
      logo: <StockLogo size={36} />,
      kpiValue: formatCurrency(stockSummary.totalValue, currency, true),
      kpiLabel: 'Inventaire et facturation',
      requiresDrive: false,
      metrics: [
        { icon: Package, text: `${stockItems.length}` },
        { icon: FileText, text: `${stockInvoices.length}` },
        { icon: AlertTriangle, text: `${stats.criticalStockCount}` },
      ],
      quickLinks: [
        { label: 'Finances · Stock', path: buildFinancesPath('stock', '/services') },
        { label: 'Réglages · Stock', path: buildSettingsPath('stock', '/services') },
      ],
    },
    {
      id: 'finances' as const,
      title: 'Finances',
      path: '/finances',
      logo: <FinancesLogo size={36} />,
      kpiValue: formatCurrency(stats.totalPatrimoine, currency, true),
      kpiLabel: 'Assignable à chaque service',
      requiresDrive: false,
      metrics: [
        { icon: Wallet, text: `${wallets.length}` },
        { icon: Target, text: `${stats.activeBudgetsCount}` },
        { icon: Landmark, text: `${stats.activeRecurringCount}` },
      ],
      quickLinks: [
        { label: 'Global', path: buildFinancesPath('global', '/services') },
        { label: 'Stock', path: buildFinancesPath('stock', '/services') },
      ],
    },
    {
      id: 'parametres' as const,
      title: 'Paramètres',
      path: '/parametres',
      logo: <SettingsLogo size={36} />,
      kpiValue: `${currency} · ${theme === 'dark' ? 'Sombre' : 'Clair'}`,
      kpiLabel: 'Thème et réglages par service',
      requiresDrive: false,
      metrics: [
        { icon: Settings, text: '5 services' },
        { icon: Lock, text: pinConfig || biometricConfig ? 'Protégé' : 'Libre' },
        { icon: Layers, text: 'Unifié' },
      ],
      quickLinks: [
        { label: 'Global', path: buildSettingsPath('global', '/services') },
        { label: 'Finances', path: buildSettingsPath('finances', '/services') },
      ],
    },
    {
      id: 'profile' as const,
      title: 'Profil Utilisateur',
      path: '/profile',
      logo: <ProfileLogo size={36} />,
      kpiValue: userProfile.name || 'Mon Profil',
      kpiLabel: userProfile.email || 'Identité et synchronisation',
      requiresDrive: false,
      metrics: [
        { icon: User, text: 'Compte' },
        { icon: Shield, text: 'Sécurité' },
        { icon: RefreshCw, text: 'Sync' },
      ],
      quickLinks: [
        { label: 'Modifier', path: '/profile' },
        { label: 'Réglages', path: buildSettingsPath('profile', '/services') },
      ],
    },
  ];

  const backTarget = view === 'services' ? '/services' : '/';

  return (
    <div
      data-accent={accentPalette}
      className={`flex min-h-dvh w-full overflow-x-clip bg-[#F5F5F7] text-[#111113] dark:bg-[#0C0C0E] dark:text-[#F4F4F5] ${theme}`}
    >
      {/* Desktop Budget-Matched Minimalist Sidebar */}
      <aside className="no-print hidden lg:sticky lg:top-0 lg:flex lg:h-dvh lg:w-60 lg:shrink-0 lg:flex-col lg:bg-white/90 lg:backdrop-blur-md dark:lg:bg-[#141418]">
        <div className="flex h-16 min-w-0 items-center gap-2.5 px-5">
          <GlobalSuiteLogo size={28} />
          <div className="min-w-0 flex-1 leading-tight">
            <span className="block truncate font-[var(--font-display)] text-[14px] font-bold tracking-tight">
              N Budget Suite
            </span>
            <span className="block truncate text-[10px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
              Architecture unifiée
            </span>
          </div>
        </div>

        <nav className="flex-1 space-y-1 px-3 py-3" aria-label="Navigation latérale">
          {[
            {
              id: 'dashboard',
              label: 'Vue d’ensemble',
              icon: LayoutGrid,
              active: view === 'dashboard',
              onClick: () => navigateToApp('/'),
            },
            {
              id: 'services',
              label: 'Services',
              icon: Layers,
              active: view === 'services',
              onClick: () => navigateToApp('/services'),
            },
            {
              id: 'budget',
              label: 'Budget',
              icon: Wallet,
              active: false,
              onClick: () => navigateToApp('/budget'),
            },
            {
              id: 'agences',
              label: 'Agences Drive',
              icon: Building2,
              active: false,
              onClick: () => navigateToApp('/agences'),
            },
            {
              id: 'stock',
              label: 'Stock & Factures',
              icon: Boxes,
              active: false,
              onClick: () => navigateToApp('/stock'),
            },
            {
              id: 'finances',
              label: 'Finances',
              icon: Landmark,
              active: false,
              onClick: () => navigateToApp(buildFinancesPath('global', backTarget)),
            },
            {
              id: 'parametres',
              label: 'Paramètres',
              icon: Settings,
              active: false,
              onClick: () => navigateToApp(buildSettingsPath('global', backTarget)),
            },
            {
              id: 'profile',
              label: 'Profil',
              icon: User,
              active: false,
              onClick: () => navigateToApp('/profile'),
            },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={item.onClick}
                style={item.active ? { color: 'var(--nb-accent-text)' } : undefined}
                className={`flex h-10 w-full items-center gap-3 rounded-md px-3 text-[13px] font-medium transition-colors ${
                  item.active
                    ? 'bg-black/[0.05] text-[#111113] dark:bg-white/[0.08] dark:text-[#F4F4F5]'
                    : 'text-[#6E6E77] hover:bg-black/[0.03] hover:text-[#111113] dark:text-[#A1A1AA] dark:hover:bg-white/[0.04] dark:hover:text-[#F4F4F5]'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" strokeWidth={item.active ? 2.1 : 1.8} />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        {hasSecurity && (
          <div className="p-3">
            <button
              type="button"
              onClick={lockApp}
              className="flex h-10 w-full items-center justify-center gap-2 rounded-md bg-[#111113] text-xs font-semibold text-white transition-colors hover:bg-black/80 dark:bg-[#F4F4F5] dark:text-[#111113]"
            >
              <Lock className="h-3.5 w-3.5 shrink-0" />
              <span>Verrouiller</span>
            </button>
          </div>
        )}
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Header */}
        <header className="sticky top-0 z-30 flex h-16 min-w-0 items-center justify-between border-b border-black/[0.06] bg-white/90 px-4 backdrop-blur-md dark:border-white/[0.08] dark:bg-[#141418]/90 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex lg:hidden">
              <GlobalSuiteLogo size={32} />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="truncate font-[var(--font-display)] text-[15px] font-bold tracking-[-0.02em] sm:text-[18px]">
                  {view === 'services' ? 'Services' : 'Vue d’ensemble'}
                </span>
              </div>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => void loadAllStats()}
              aria-label="Actualiser"
              className="flex h-10 w-10 items-center justify-center rounded-md bg-white/85 text-[#3F3F46] transition-colors hover:bg-white dark:bg-[#16161A] dark:text-[#E4E4E7] dark:hover:bg-[#222228]"
            >
              <RefreshCw className={`h-[16px] w-[16px] ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={() => void toggleTheme()}
              aria-label="Thème"
              className="flex h-10 w-10 items-center justify-center rounded-md bg-white/85 text-[#3F3F46] transition-colors hover:bg-white dark:bg-[#16161A] dark:text-[#E4E4E7] dark:hover:bg-[#222228]"
            >
              {theme === 'dark' ? (
                <Sun className="h-[17px] w-[17px]" strokeWidth={1.9} />
              ) : (
                <Moon className="h-[17px] w-[17px]" strokeWidth={1.9} />
              )}
            </button>
            <button
              type="button"
              onClick={() => navigateToApp(buildSettingsPath('global', backTarget))}
              aria-label="Paramètres"
              className="flex h-10 w-10 items-center justify-center rounded-md bg-white/85 text-[#3F3F46] transition-colors hover:bg-white dark:bg-[#16161A] dark:text-[#E4E4E7] dark:hover:bg-[#222228]"
            >
              <Settings className="h-[17px] w-[17px]" strokeWidth={1.9} />
            </button>
          </div>
        </header>

        <main className="mx-auto w-full min-w-0 max-w-[1440px] flex-1 overflow-x-clip py-4 pb-[calc(5.5rem+env(safe-area-inset-bottom))] pl-[calc(1rem+env(safe-area-inset-left))] pr-[calc(1rem+env(safe-area-inset-right))] sm:py-5 sm:pl-[calc(1.5rem+env(safe-area-inset-left))] sm:pr-[calc(1.5rem+env(safe-area-inset-right))] lg:px-8 lg:py-6 lg:pb-10">
          {view === 'dashboard' ? (
            <div className="nb-page-enter min-w-0 space-y-5">
              {/* Top Action Strip */}
              <div className="flex items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-2">
                  <LayoutGrid className="nb-text-accent h-4 w-4 shrink-0" />
                  <h1 className="truncate font-[var(--font-display)] text-[19px] font-bold tracking-[-0.025em] sm:text-[24px]">
                    Vue d’ensemble
                  </h1>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void loadAllStats()}
                    aria-label="Actualiser"
                    className="hidden h-9 w-9 items-center justify-center rounded-md bg-white text-[#62626B] shadow-[0_1px_2px_rgba(0,0,0,0.04)] hover:text-[#111113] dark:bg-[#16161A] dark:text-[#A1A1AA] lg:flex"
                  >
                    <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
                  </button>
                  <button
                    type="button"
                    onClick={() => navigateToApp('/services')}
                    className="nb-btn-accent inline-flex h-10 items-center gap-1.5 rounded-md px-3.5 text-[12px] font-semibold transition-opacity lg:h-9"
                  >
                    <Layers className="h-3.5 w-3.5 shrink-0" />
                    <span>Services</span>
                  </button>
                </div>
              </div>

              {/* 4 Budget-Matched KPI Cards */}
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <div className="nb-card-enter min-w-0 rounded-lg bg-white p-4 shadow-[0_1px_2px_rgba(0,0,0,0.03)] dark:bg-[#16161A] dark:shadow-none">
                  <div className="flex items-center justify-between gap-2 text-[#6E6E77] dark:text-[#A1A1AA]">
                    <span className="truncate text-[11.5px] font-medium">Total disponible</span>
                    <Wallet className="nb-text-accent h-4 w-4 shrink-0" />
                  </div>
                  <div
                    title={formatCurrency(stats.totalPatrimoine, currency)}
                    className="mt-2 truncate font-mono text-[18px] font-bold tabular-nums sm:text-[21px]"
                  >
                    {formatCurrency(stats.totalPatrimoine, currency, true)}
                  </div>
                  <div className="mt-1 flex items-center gap-1.5 truncate text-[11px] text-[#8E8E96] tabular-nums dark:text-[#71717A]">
                    <span>
                      {wallets.length} {wallets.length > 1 ? 'comptes' : 'compte'}
                    </span>
                    <span>·</span>
                    <span>
                      {stockItems.length} {stockItems.length > 1 ? 'articles' : 'article'}
                    </span>
                  </div>
                </div>

                <div className="nb-card-enter nb-stagger-1 min-w-0 rounded-lg bg-white p-4 shadow-[0_1px_2px_rgba(0,0,0,0.03)] dark:bg-[#16161A] dark:shadow-none">
                  <div className="flex items-center justify-between gap-2 text-[#6E6E77] dark:text-[#A1A1AA]">
                    <span className="truncate text-[11.5px] font-medium">Bilan du mois</span>
                    <TrendingUp className="nb-text-accent h-4 w-4 shrink-0" />
                  </div>
                  <div
                    title={formatCurrency(stats.monthNet, currency)}
                    className={`mt-2 truncate font-mono text-[18px] font-bold tabular-nums sm:text-[21px] ${
                      stats.monthNet >= 0
                        ? 'text-[#059669] dark:text-[#34D399]'
                        : 'text-[#E11D48] dark:text-[#FB7185]'
                    }`}
                  >
                    {stats.monthNet >= 0 ? '+' : ''}
                    {formatCurrency(stats.monthNet, currency, true)}
                  </div>
                  <div className="mt-1 flex items-center gap-2 truncate text-[11px] text-[#8E8E96] tabular-nums dark:text-[#71717A]">
                    <span className="inline-flex items-center gap-0.5 text-[#059669] dark:text-[#34D399]">
                      <ArrowDownLeft className="h-3 w-3" />
                      {formatShortNumber(stats.monthIn, currency)}
                    </span>
                    <span className="inline-flex items-center gap-0.5">
                      <ArrowUpRight className="h-3 w-3" />
                      {formatShortNumber(stats.monthOut, currency)}
                    </span>
                  </div>
                </div>

                <div className="nb-card-enter nb-stagger-2 min-w-0 rounded-lg bg-white p-4 shadow-[0_1px_2px_rgba(0,0,0,0.03)] dark:bg-[#16161A] dark:shadow-none">
                  <div className="flex items-center justify-between gap-2 text-[#6E6E77] dark:text-[#A1A1AA]">
                    <span className="truncate text-[11.5px] font-medium">Activité</span>
                    <Package className="nb-text-accent h-4 w-4 shrink-0" />
                  </div>
                  <div className="mt-2 truncate font-mono text-[18px] font-bold tabular-nums sm:text-[21px]">
                    {expenses.length + stockInvoices.length}
                  </div>
                  <div className="mt-1 flex items-center gap-1.5 truncate text-[11px] text-[#8E8E96] tabular-nums dark:text-[#71717A]">
                    <span>
                      {stockInvoices.length} {stockInvoices.length > 1 ? 'factures' : 'facture'}
                    </span>
                    <span>·</span>
                    <span>
                      {clientsCount + suppliersCount}{' '}
                      {clientsCount + suppliersCount > 1 ? 'contacts' : 'contact'}
                    </span>
                  </div>
                </div>

                <div className="nb-card-enter nb-stagger-3 min-w-0 rounded-lg bg-white p-4 shadow-[0_1px_2px_rgba(0,0,0,0.03)] dark:bg-[#16161A] dark:shadow-none">
                  <div className="flex items-center justify-between gap-2 text-[#6E6E77] dark:text-[#A1A1AA]">
                    <span className="truncate text-[11.5px] font-medium">À surveiller</span>
                    <AlertTriangle
                      className={`h-4 w-4 shrink-0 ${
                        stats.totalAlerts > 0
                          ? 'text-[#E11D48] dark:text-[#FB7185]'
                          : 'text-[#8E8E96] dark:text-[#71717A]'
                      }`}
                    />
                  </div>
                  <div
                    className={`mt-2 truncate font-mono text-[18px] font-bold tabular-nums sm:text-[21px] ${
                      stats.totalAlerts > 0 ? 'text-[#E11D48] dark:text-[#FB7185]' : ''
                    }`}
                  >
                    {stats.totalAlerts}
                  </div>
                  <div className="mt-1 flex items-center gap-1.5 truncate text-[11px] text-[#8E8E96] tabular-nums dark:text-[#71717A]">
                    <span>{stats.criticalStockCount} en rupture</span>
                    <span>·</span>
                    <span>
                      {stats.dueTodayCount} {stats.dueTodayCount > 1 ? 'rappels' : 'rappel'}
                    </span>
                  </div>
                </div>
              </div>

              {/* Services Carousel */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h2 className="font-[var(--font-display)] text-[13.5px] font-semibold text-[#6E6E77] dark:text-[#A1A1AA]">
                    Services disponibles
                  </h2>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        const el = document.getElementById('microservices-carousel');
                        if (el) el.scrollBy({ left: -280, behavior: 'smooth' });
                      }}
                      className="flex h-7 w-7 items-center justify-center rounded-md bg-white text-[#52525B] shadow-[0_1px_2px_rgba(0,0,0,0.03)] hover:bg-[#FAFAFC] dark:bg-[#16161A] dark:text-[#A1A1AA]"
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const el = document.getElementById('microservices-carousel');
                        if (el) el.scrollBy({ left: 280, behavior: 'smooth' });
                      }}
                      className="flex h-7 w-7 items-center justify-center rounded-md bg-white text-[#52525B] shadow-[0_1px_2px_rgba(0,0,0,0.03)] hover:bg-[#FAFAFC] dark:bg-[#16161A] dark:text-[#A1A1AA]"
                    >
                      <ChevronRight className="h-4 w-4" />
                    </button>
                  </div>
                </div>
                <div
                  id="microservices-carousel"
                  className="flex gap-3.5 overflow-x-auto pb-2 pt-1 snap-x snap-mandatory scrollbar-none"
                  style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
                >
                  {serviceCards.map((svc) => (
                    <button
                      key={svc.id}
                      type="button"
                      onClick={() => navigateToApp(svc.path)}
                      className="nb-card-3d flex min-h-[92px] w-[260px] sm:w-[280px] shrink-0 snap-start flex-col justify-between rounded-lg bg-white p-4 text-left shadow-[0_1px_2px_rgba(0,0,0,0.03)] transition-colors hover:bg-[#FAFAFC] dark:bg-[#16161A] dark:shadow-none dark:hover:bg-[#1B1B21]"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex min-w-0 items-center gap-3">
                          <div className="shrink-0">{svc.logo}</div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="truncate font-[var(--font-display)] text-[14px] font-bold">
                                {svc.title}
                              </span>
                              {svc.requiresDrive && (
                                <Lock className="h-3 w-3 shrink-0 text-[#8E8E96] dark:text-[#71717A]" />
                              )}
                            </div>
                            <div className="text-[11px] font-medium text-[#8E8E96] dark:text-[#71717A]">
                              {svc.kpiLabel}
                            </div>
                          </div>
                        </div>
                        <ChevronRight className="h-4 w-4 shrink-0 text-[#8E8E96] dark:text-[#71717A]" />
                      </div>
                      <div className="nb-text-accent mt-2 font-mono text-[18px] font-bold tabular-nums">
                        {svc.kpiValue}
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Charts Row */}
              <div className="grid grid-cols-1 items-stretch gap-4 xl:grid-cols-12">
                <section className="flex min-w-0 flex-col rounded-lg bg-white p-4 shadow-[0_1px_2px_rgba(0,0,0,0.03)] dark:bg-[#16161A] dark:shadow-none sm:p-5 xl:col-span-7">
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <h2 className="font-[var(--font-display)] text-[13.5px] font-semibold">
                      Entrées et sorties (6 mois)
                    </h2>
                    <span className="font-mono text-[11px] text-[#8E8E96] tabular-nums dark:text-[#71717A]">
                      {expenses.length + stockInvoices.length}{' '}
                      {expenses.length + stockInvoices.length > 1 ? 'opérations' : 'opération'}
                    </span>
                  </div>
                  <div className="flex-1">
                    <GroupedBarChart
                      data={stats.cashflowSeries}
                      primaryLabel="Entrées"
                      secondaryLabel="Sorties"
                      primaryColorClass="nb-fill-accent"
                      secondaryColorClass="bg-[#111113]/55 dark:bg-[#F4F4F5]/55"
                      primaryDotClass="nb-fill-accent"
                      secondaryDotClass="bg-[#111113]/55 dark:bg-[#F4F4F5]/55"
                      formatValue={(v) => formatCurrency(v, currency)}
                      formatShort={(v) => formatShortNumber(v, currency)}
                      emptyText="Pas encore d’entrées ou de sorties."
                    />
                  </div>
                </section>

                <section className="flex min-w-0 flex-col rounded-lg bg-white p-4 shadow-[0_1px_2px_rgba(0,0,0,0.03)] dark:bg-[#16161A] dark:shadow-none sm:p-5 xl:col-span-5">
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <h2 className="font-[var(--font-display)] text-[13.5px] font-semibold">
                      Où est votre argent
                    </h2>
                  </div>
                  <div className="flex flex-1 items-center">
                    <BreakdownDonutChart
                      segments={stats.donutSegments}
                      formatValue={(v) => formatCurrency(v, currency, true)}
                      centerLabel="Total"
                      emptyText="Ajoutez un compte ou un article pour voir la répartition."
                    />
                  </div>
                </section>
              </div>

              {/* Microservice Weight Comparison */}
              <section className="rounded-lg bg-white p-4 shadow-[0_1px_2px_rgba(0,0,0,0.03)] dark:bg-[#16161A] dark:shadow-none sm:p-5">
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="font-[var(--font-display)] text-[13.5px] font-semibold">
                    Chaque service en chiffres
                  </h2>
                  <span className="font-mono text-[11px] text-[#8E8E96] tabular-nums dark:text-[#71717A]">
                    {stockMovements.length}{' '}
                    {stockMovements.length > 1 ? 'mouvements' : 'mouvement'}
                  </span>
                </div>
                <HorizontalBarList
                  items={stats.serviceBars}
                  trackClass="bg-[#F2F2F5] dark:bg-[#222228]"
                  emptyText="Aucune activité pour l’instant."
                />
              </section>
            </div>
          ) : (
            <div className="nb-page-enter min-w-0 space-y-5">
              <div className="flex items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-2">
                  <Layers className="nb-text-accent h-4 w-4 shrink-0" />
                  <h1 className="truncate font-[var(--font-display)] text-[19px] font-bold tracking-[-0.025em] sm:text-[24px]">
                    Services
                  </h1>
                </div>
                <button
                  type="button"
                  onClick={() => navigateToApp('/')}
                  className="inline-flex h-10 items-center gap-1.5 rounded-md bg-white px-3 text-[12px] font-semibold shadow-[0_1px_2px_rgba(0,0,0,0.04)] transition-colors hover:bg-[#FAFAFC] dark:bg-[#16161A] dark:hover:bg-[#1E1E24] lg:h-9"
                >
                  <LayoutGrid className="h-3.5 w-3.5 shrink-0" />
                  <span>Synthèse</span>
                </button>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {serviceCards.map((svc) => (
                  <div
                    key={svc.id}
                    className="nb-card-3d flex min-w-0 flex-col justify-between rounded-lg bg-white p-5 text-left shadow-[0_1px_2px_rgba(0,0,0,0.03)] dark:bg-[#16161A] dark:shadow-none"
                  >
                    <button
                      type="button"
                      onClick={() => navigateToApp(svc.path)}
                      className="group block w-full text-left"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex min-w-0 items-center gap-3">
                          {svc.logo}
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="truncate font-[var(--font-display)] text-[17px] font-bold tracking-[-0.02em]">
                                {svc.title}
                              </span>
                              {svc.requiresDrive && (
                                <Lock className="h-3.5 w-3.5 shrink-0 text-[#8E8E96] dark:text-[#71717A]" />
                              )}
                            </div>
                            <div className="text-[11px] font-medium text-[#8E8E96] dark:text-[#71717A]">
                              {svc.kpiLabel}
                            </div>
                          </div>
                        </div>
                        <ChevronRight className="h-5 w-5 shrink-0 text-[#8E8E96] transition-transform group-hover:translate-x-0.5 dark:text-[#71717A]" />
                      </div>

                      <div className="nb-text-accent mt-5 font-mono text-[22px] font-bold tabular-nums">
                        {svc.kpiValue}
                      </div>

                      <div className="mt-4 grid grid-cols-3 gap-2 border-t border-black/[0.05] pt-3.5 dark:border-white/[0.06]">
                        {svc.metrics.map((m, idx) => {
                          const MIcon = m.icon;
                          return (
                            <div
                              key={idx}
                              className="flex items-center justify-center gap-1.5 rounded-md bg-[#F6F6F9] px-2 py-2 font-mono text-[11.5px] font-semibold text-[#52525B] tabular-nums dark:bg-[#1C1C22] dark:text-[#A1A1AA]"
                            >
                              <MIcon className="h-3.5 w-3.5 shrink-0" />
                              <span className="truncate">{m.text}</span>
                            </div>
                          );
                        })}
                      </div>
                    </button>

                    {/* Contextual Finance & Settings assignment links */}
                    <div className="mt-3 grid grid-cols-2 gap-2">
                      {svc.quickLinks.map((ql) => (
                        <button
                          key={ql.path}
                          type="button"
                          onClick={() => navigateToApp(ql.path)}
                          className="inline-flex min-h-[38px] items-center justify-center rounded-md bg-[#F2F2F5] px-2.5 text-[11px] font-medium text-[#52525B] transition-colors hover:bg-[#E7E7EC] hover:text-[#111113] dark:bg-[#1C1C22] dark:text-[#A1A1AA] dark:hover:bg-[#25252E] dark:hover:text-[#F4F4F5]"
                        >
                          <span className="truncate">{ql.label}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Budget-Matched Mobile Bottom Tab Bar (5 slots ending in Plus) */}
      <nav
        aria-label="Navigation mobile"
        className="no-print fixed bottom-0 left-0 right-0 z-40 grid min-h-16 grid-cols-5 bg-white/94 pb-[max(0.5rem,env(safe-area-inset-bottom))] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right))] shadow-[0_-4px_20px_-8px_rgba(17,17,19,0.08)] backdrop-blur-md dark:bg-[#141418]/94 dark:shadow-[0_-4px_24px_-8px_rgba(0,0,0,0.45)] lg:hidden"
      >
        {(
          [
            {
              key: 'dashboard',
              label: 'Synthèse',
              icon: LayoutGrid,
              active: !moreMenuOpen && view === 'dashboard',
              onClick: () => {
                setMoreMenuOpen(false);
                navigateToApp('/');
              },
            },
            {
              key: 'services',
              label: 'Services',
              icon: Layers,
              active: !moreMenuOpen && view === 'services',
              onClick: () => {
                setMoreMenuOpen(false);
                navigateToApp('/services');
              },
            },
            {
              key: 'budget',
              label: 'Budget',
              icon: Wallet,
              active: false,
              onClick: () => {
                setMoreMenuOpen(false);
                navigateToApp('/budget');
              },
            },
            {
              key: 'profile',
              label: 'Profil',
              icon: User,
              active: false,
              onClick: () => {
                setMoreMenuOpen(false);
                navigateToApp('/profile');
              },
            },
            {
              key: 'plus',
              label: 'Plus',
              icon: MoreHorizontal,
              active: moreMenuOpen,
              onClick: () => setMoreMenuOpen((prev) => !prev),
            },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.key}
              type="button"
              onClick={item.onClick}
              aria-expanded={item.key === 'plus' ? moreMenuOpen : undefined}
              style={item.active ? { color: 'var(--nb-accent-text)' } : undefined}
              className={`nb-nav-item flex min-h-[44px] min-w-0 flex-col items-center justify-center gap-0.5 transition-colors focus-visible:outline-none ${
                item.active
                  ? 'text-[#111113] dark:text-[#F4F4F5]'
                  : 'text-[#A1A1AA] hover:text-[#3F3F46] dark:text-[#71717A] dark:hover:text-[#E4E4E7]'
              }`}
            >
              <Icon className="h-5 w-5" strokeWidth={item.active ? 2.2 : 1.8} />
              <span className="max-w-full truncate text-[10px] font-medium">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Mobile Overflow Sheet ("Plus") */}
      <BottomSheetModal
        open={moreMenuOpen}
        onClose={() => setMoreMenuOpen(false)}
        title="Tous les services"
      >
        <div className="space-y-4">
          <div className="space-y-1.5">
            <p className="px-1 text-[11px] font-semibold text-[#6E6E77] dark:text-[#A1A1AA]">
              Espaces dédiés
            </p>
            <div className="overflow-hidden rounded-lg bg-[#F7F7FA] dark:bg-[#1C1C22]">
              {[
                {
                  title: 'Budget',
                  subtitle: 'Opérations, projets et rappels',
                  icon: Wallet,
                  path: '/budget',
                },
                {
                  title: 'Agences',
                  subtitle: 'Dossiers collaboratifs Google Drive',
                  icon: Building2,
                  path: '/agences',
                },
                {
                  title: 'Stock & Facturation',
                  subtitle: 'Catalogue, mouvements, clients et factures',
                  icon: Boxes,
                  path: '/stock',
                },
                {
                  title: 'Finances',
                  subtitle: 'Assignable à Global, Budget, Agences ou Stock',
                  icon: Landmark,
                  path: buildFinancesPath('global', backTarget),
                },
                {
                  title: 'Profil Utilisateur',
                  subtitle: 'Identité, sécurité et synchronisation',
                  icon: User,
                  path: '/profile',
                },
                {
                  title: 'Paramètres',
                  subtitle: 'Thème unifié et réglages par microservice',
                  icon: Settings,
                  path: buildSettingsPath('global', backTarget),
                },
              ].map((entry, idx) => {
                const EntryIcon = entry.icon;
                return (
                  <button
                    key={entry.path}
                    type="button"
                    onClick={() => {
                      setMoreMenuOpen(false);
                      navigateToApp(entry.path);
                    }}
                    className={`flex min-h-[52px] w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left transition-colors hover:bg-black/[0.03] dark:hover:bg-white/[0.04] ${
                      idx > 0 ? 'border-t border-black/[0.05] dark:border-white/[0.06]' : ''
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-3">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-white text-[#111113] dark:bg-[#25252D] dark:text-[#F4F4F5]">
                        <EntryIcon className="h-[17px] w-[17px]" strokeWidth={1.9} />
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate text-[13px] font-semibold text-[#111113] dark:text-[#F4F4F5]">
                          {entry.title}
                        </span>
                        <span className="block truncate text-[11px] text-[#6E6E77] dark:text-[#A1A1AA]">
                          {entry.subtitle}
                        </span>
                      </span>
                    </span>
                    <ChevronRight className="h-4 w-4 shrink-0 text-[#A1A1AA] dark:text-[#71717A]" />
                  </button>
                );
              })}
            </div>
          </div>

          {hasSecurity && (
            <button
              type="button"
              onClick={() => {
                setMoreMenuOpen(false);
                lockApp();
              }}
              className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-lg bg-[#111113] px-3 text-[12.5px] font-semibold text-white dark:bg-[#F4F4F5] dark:text-[#111113]"
            >
              <Lock className="h-4 w-4 shrink-0" />
              <span>Verrouiller l’application</span>
            </button>
          )}
        </div>
      </BottomSheetModal>
    </div>
  );
}
