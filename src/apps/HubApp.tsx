import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowLeft,
  ArrowUpRight,
  Boxes,
  Building2,
  ChevronLeft,
  ChevronRight,
  Compass,
  Landmark,
  Layers,
  LayoutGrid,
  Lock,
  MoreHorizontal,
  Package,
  RefreshCw,
  Scale,
  Share2,
  TrendingUp,
  User,
  Wallet,
} from 'lucide-react';
import { APP_VERSION } from '../../shared/version';
import { navigateBack, navigateToApp } from '../components/AppSwitcher';
import { BottomSheetModal } from '../components/BottomSheetModal';
import { LegalView } from '../components/LegalView';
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
  StockLogo,
} from '../components/MicroserviceLogos';
import { NBudgetLogo } from '../components/NBudgetLogo';
import { useSecurity } from '../components/SecurityProvider';
import { ShareAppModal } from '../components/ShareAppModal';
import { UserGravatarDropdown } from '../components/UserGravatarDropdown';
import { HubDashboardWireframe, ServiceGridWireframe, WireframeRegion } from '../components/Wireframe';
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
  Expense,
  RecurringRule,
  ReminderTask,
  UserProfile,
  WalletAccount,
  isIncomeEntry,
} from '../types/expense';
import { computeWalletBalances } from '../utils/finance';
import { formatCurrency, formatShortNumber, getTodayKey, MONTH_SHORT_FR } from '../utils/format';
import { getUserProfileLocal, initLocalHiveDb } from '../utils/hiveDb';
import {
  PROFILE_UPDATED_EVENT,
  buildFinancesPath,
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
  const { hasSecurity, lockApp } = useSecurity();
  const { currency, accent, accentPalette } = useUnifiedPrefs();
  const [view, setView] = useState<HubViewMode>(initialView);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [legalOpen, setLegalOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [hasLoaded, setHasLoaded] = useState(false);
  const carouselRef = useRef<HTMLDivElement>(null);

  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [wallets, setWallets] = useState<WalletAccount[]>([]);
  const [reminders, setReminders] = useState<ReminderTask[]>([]);
  const [projects, setProjects] = useState<BudgetProject[]>([]);
  const [budgets, setBudgets] = useState<BudgetSettings>({ byCategory: {}, updatedAt: 0 });
  const [recurringRules, setRecurringRules] = useState<RecurringRule[]>([]);
  const [userProfile, setUserProfile] = useState<UserProfile>({
    name: '',
    email: '',
    updatedAt: 0,
  });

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
      setLegalOpen(false);
    };
    window.addEventListener('popstate', syncFromPath);
    return () => window.removeEventListener('popstate', syncFromPath);
  }, []);

  useEffect(() => {
    const onProfileUpdate = (ev: Event) => {
      const detail = (ev as CustomEvent<UserProfile | undefined>).detail;
      if (detail) {
        setUserProfile(detail);
      } else {
        void getUserProfileLocal().then((p) => setUserProfile(p));
      }
    };
    window.addEventListener(PROFILE_UPDATED_EVENT, onProfileUpdate);
    return () => window.removeEventListener(PROFILE_UPDATED_EVENT, onProfileUpdate);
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
      setHasLoaded(true);
    }
  }, []);

  useEffect(() => {
    void loadAllStats();
  }, [loadAllStats]);

  const stats = useMemo(() => {
    const walletSummaries = computeWalletBalances(wallets, expenses);
    const walletBalance = walletSummaries.reduce((acc, s) => acc + s.balance, 0);

    const now = new Date();
    const curYear = now.getFullYear();
    const curMonth = now.getMonth();

    let monthIn = 0;
    let monthOut = 0;
    for (const e of expenses) {
      const [y, m] = e.date.split('-').map(Number);
      if (y === curYear && m - 1 === curMonth) {
        if (isIncomeEntry(e)) monthIn += e.amount;
        else monthOut += e.amount;
      }
    }
    const monthNet = monthIn - monthOut;

    const seriesMap = new Map<string, { in: number; out: number }>();
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      seriesMap.set(monthKeyOf(d), { in: 0, out: 0 });
    }

    for (const e of expenses) {
      const mk = e.date.slice(0, 7);
      const cur = seriesMap.get(mk);
      if (cur) {
        if (isIncomeEntry(e)) cur.in += e.amount;
        else cur.out += e.amount;
      }
    }

    const cashflowSeries: GroupedSeriesDatum[] = Array.from(seriesMap.entries()).map(([k, v]) => {
      const [y, m] = k.split('-').map(Number);
      return {
        key: k,
        label: MONTH_SHORT_FR[m - 1] ?? k,
        fullLabel: `${MONTH_SHORT_FR[m - 1] ?? k} ${y}`,
        primary: Math.round(v.in * 100) / 100,
        secondary: Math.round(v.out * 100) / 100,
      };
    });

    const categoryTotals = new Map<string, number>();
    for (const e of expenses) {
      if (!isIncomeEntry(e)) {
        categoryTotals.set(e.category, (categoryTotals.get(e.category) || 0) + e.amount);
      }
    }
    const sortedCats = Array.from(categoryTotals.entries()).sort((a, b) => b[1] - a[1]);
    const palette = [accentPalette.primary, '#3F3F46', '#71717A', '#A1A1AA', '#D4D4D8'];
    const donutSegments: BreakdownSegment[] = sortedCats.slice(0, 5).map(([cat, amount], idx) => ({
      id: cat,
      label: cat,
      value: Math.round(amount * 100) / 100,
      color: palette[idx % palette.length],
    }));

    const activeProjectsCount = projects.filter((p) => p.status === 'actif').length;
    const todayKey = getTodayKey();
    const pendingRemindersCount = reminders.filter((r) => r.enabled && !r.completedDate).length;
    const dueTodayCount = reminders.filter(
      (r) => r.enabled && !r.completedDate && r.date === todayKey
    ).length;
    const criticalStockCount = stockItems.filter((it) => it.quantity <= it.minThreshold).length;

    const totalPatrimoine = walletBalance + stockSummary.totalValue;
    const maxServiceVal = Math.max(
      Math.abs(walletBalance),
      Math.abs(stockSummary.totalValue),
      Math.abs(monthNet),
      1
    );

    const serviceBars: RankedBarItem[] = [
      {
        id: 'budget',
        label: 'Budget',
        sublabel: `${wallets.length} ${wallets.length > 1 ? 'comptes' : 'compte'}`,
        value: Math.max(0, walletBalance),
        displayValue: formatCurrency(walletBalance, currency),
        pct: Math.round((Math.max(0, walletBalance) / maxServiceVal) * 100),
        barColor: accentPalette.primary,
      },
      {
        id: 'stock',
        label: 'Stock',
        sublabel: `${stockItems.length} ${stockItems.length > 1 ? 'articles' : 'article'}`,
        value: Math.max(0, stockSummary.totalValue),
        displayValue: formatCurrency(stockSummary.totalValue, currency),
        pct: Math.round((Math.max(0, stockSummary.totalValue) / maxServiceVal) * 100),
        barColor: '#52525B',
      },
      {
        id: 'finances',
        label: 'Solde du mois',
        sublabel: `${expenses.length} ${expenses.length > 1 ? 'opérations' : 'opération'}`,
        value: Math.max(0, monthNet),
        displayValue: formatCurrency(monthNet, currency),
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
  }, [
    expenses,
    wallets,
    projects,
    reminders,
    stockItems,
    stockSummary,
    budgets,
    recurringRules,
    currency,
    accentPalette.primary,
  ]);

  // Note: Paramètres and Profil are intentionally excluded here so they live in the Gravatar dropdown.
  const serviceCards = useMemo(
    () => [
      {
        id: 'budget' as const,
        title: 'Budget',
        subtitle: 'Dépenses & projets',
        path: '/budget',
        logo: <NBudgetLogo size={32} tone="budget" />,
        kpiValue: formatCurrency(stats.walletBalance, currency, true),
        meta: `${wallets.length} ${wallets.length > 1 ? 'comptes' : 'compte'} · ${expenses.length} op.`,
        requiresDrive: false,
      },
      {
        id: 'agences' as const,
        title: 'Agences',
        subtitle: 'Dossiers Google Drive',
        path: '/agences',
        logo: <AgenciesLogo size={32} />,
        kpiValue: `${stats.activeProjectsCount} actif${stats.activeProjectsCount > 1 ? 's' : ''}`,
        meta: `${stats.pendingRemindersCount} rappel${stats.pendingRemindersCount > 1 ? 's' : ''} · Drive`,
        requiresDrive: true,
      },
      {
        id: 'stock' as const,
        title: 'Stock',
        subtitle: 'Articles & factures',
        path: '/stock',
        logo: <StockLogo size={32} />,
        kpiValue: formatCurrency(stockSummary.totalValue, currency, true),
        meta: `${stockItems.length} réf. · ${stockInvoices.length} fact.`,
        requiresDrive: false,
      },
      {
        id: 'finances' as const,
        title: 'Finances',
        subtitle: 'Comptes & épargne',
        path: buildFinancesPath('global', view === 'services' ? '/services' : '/'),
        logo: <FinancesLogo size={32} />,
        kpiValue: formatCurrency(stats.totalPatrimoine, currency, true),
        meta: `${stats.activeBudgetsCount} plaf. · ${stats.activeRecurringCount} récur.`,
        requiresDrive: false,
      },
    ],
    [
      stats,
      currency,
      wallets.length,
      expenses.length,
      stockSummary.totalValue,
      stockItems.length,
      stockInvoices.length,
      view,
    ]
  );

  const backTarget = view === 'services' ? '/services' : '/';
  const scrollCarousel = (delta: number) => {
    carouselRef.current?.scrollBy({ left: delta, behavior: 'smooth' });
  };

  return (
    <div
      data-accent={accent}
      className="flex min-h-dvh w-full overflow-x-clip bg-[#F2F2F5] text-[#111113] dark:bg-[#0C0C0E] dark:text-[#F4F4F5]"
    >
      {/* Desktop Minimalist Sidebar */}
      <aside className="no-print hidden lg:sticky lg:top-0 lg:flex lg:h-dvh lg:w-60 lg:shrink-0 lg:flex-col lg:bg-white/95 lg:backdrop-blur-md dark:lg:bg-[#141418]">
        <div className="flex h-16 min-w-0 items-center gap-2.5 px-5">
          <GlobalSuiteLogo size={28} />
          <div className="min-w-0 leading-tight">
            <div className="truncate font-[var(--font-display)] text-[14.5px] font-bold tracking-[-0.02em]">
              N Suite
            </div>
            <div className="text-[10px] font-medium text-[#8E8E96] tabular-nums dark:text-[#71717A]">
              Version {APP_VERSION}
            </div>
          </div>
        </div>

        <nav className="flex-1 space-y-1 px-3 py-2" aria-label="Navigation principale">
          {[
            {
              id: 'dashboard',
              label: 'Accueil',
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
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={item.onClick}
                className={`nb-nav-item flex min-h-[40px] w-full items-center gap-3 rounded-lg px-3 text-[13px] font-medium transition-colors ${
                  item.active
                    ? 'nb-bg-accent-soft nb-text-accent font-semibold'
                    : 'text-[#62626B] hover:bg-[#F2F2F5] hover:text-[#111113] dark:text-[#A1A1AA] dark:hover:bg-[#1E1E24] dark:hover:text-[#F4F4F5]'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" strokeWidth={item.active ? 2.2 : 1.85} />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}

          <div className="mt-5 space-y-1 border-t border-black/[0.06] pt-4 dark:border-white/[0.07]">
            <p className="px-3 pb-1 text-[11px] font-medium text-[#8E8E96] dark:text-[#71717A]">
              Espaces
            </p>
            {[
              { id: 'budget', label: 'Budget', icon: Wallet, path: '/budget' },
              { id: 'agences', label: 'Agences', icon: Building2, path: '/agences' },
              { id: 'stock', label: 'Stock', icon: Boxes, path: '/stock' },
              {
                id: 'finances',
                label: 'Finances',
                icon: Landmark,
                path: buildFinancesPath('global', backTarget),
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigateToApp(item.path)}
                  className="nb-nav-item flex min-h-[40px] w-full items-center gap-3 rounded-lg px-3 text-[13px] font-medium text-[#62626B] transition-colors hover:bg-[#F2F2F5] hover:text-[#111113] dark:text-[#A1A1AA] dark:hover:bg-[#1E1E24] dark:hover:text-[#F4F4F5]"
                >
                  <Icon className="h-4 w-4 shrink-0" strokeWidth={1.85} />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </div>

          <div className="mt-5 space-y-1 border-t border-black/[0.06] pt-4 dark:border-white/[0.07]">
            <p className="px-3 pb-1 text-[11px] font-medium text-[#8E8E96] dark:text-[#71717A]">
              Plus
            </p>
            <button
              type="button"
              onClick={() => setShareOpen(true)}
              className="nb-nav-item flex min-h-[38px] w-full cursor-pointer items-center gap-3 rounded-lg px-3 text-[12.5px] font-medium text-[#62626B] transition-colors hover:bg-[#F2F2F5] hover:text-[#111113] dark:text-[#A1A1AA] dark:hover:bg-[#1E1E24] dark:hover:text-[#F4F4F5]"
            >
              <Share2 className="h-4 w-4 shrink-0" strokeWidth={1.85} />
              <span className="truncate">Partager N Budget</span>
            </button>
            <button
              type="button"
              onClick={() => navigateToApp('/budget?onboarding=1')}
              className="nb-nav-item flex min-h-[38px] w-full cursor-pointer items-center gap-3 rounded-lg px-3 text-[12.5px] font-medium text-[#62626B] transition-colors hover:bg-[#F2F2F5] hover:text-[#111113] dark:text-[#A1A1AA] dark:hover:bg-[#1E1E24] dark:hover:text-[#F4F4F5]"
            >
              <Compass className="h-4 w-4 shrink-0" strokeWidth={1.85} />
              <span className="truncate">Présentation</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setLegalOpen(true);
                window.scrollTo({ top: 0, behavior: 'auto' });
              }}
              className={`nb-nav-item flex min-h-[38px] w-full cursor-pointer items-center gap-3 rounded-lg px-3 text-[12.5px] font-medium transition-colors ${
                legalOpen
                  ? 'nb-btn-accent'
                  : 'text-[#62626B] hover:bg-[#F2F2F5] hover:text-[#111113] dark:text-[#A1A1AA] dark:hover:bg-[#1E1E24] dark:hover:text-[#F4F4F5]'
              }`}
            >
              <Scale className="h-4 w-4 shrink-0" strokeWidth={1.85} />
              <span className="truncate">Mentions légales</span>
            </button>
          </div>
        </nav>

        {hasSecurity && (
          <div className="p-3">
            <button
              type="button"
              onClick={lockApp}
              className="flex min-h-[40px] w-full items-center justify-center gap-2 rounded-lg bg-[#F2F2F5] text-[12px] font-semibold text-[#111113] transition-colors hover:bg-[#E7E7EC] dark:bg-[#1C1C22] dark:text-[#F4F4F5] dark:hover:bg-[#25252E]"
            >
              <Lock className="h-3.5 w-3.5 shrink-0" />
              <span>Verrouiller</span>
            </button>
          </div>
        )}
      </aside>

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Clean Unified Header (Brand/Title · Actions · Gravatar Dropdown) */}
        <header className="no-print sticky top-0 z-30 border-b border-black/[0.06] bg-[#F2F2F5]/90 pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] pt-[env(safe-area-inset-top)] backdrop-blur-md dark:border-white/[0.07] dark:bg-[#0C0C0E]/90">
          <div className="mx-auto flex h-[56px] max-w-[1440px] items-center justify-between gap-4 px-4 sm:px-6 lg:h-16 lg:px-8">
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="shrink-0 lg:hidden">
                <GlobalSuiteLogo size={28} />
              </div>
              <div className="min-w-0 leading-none">
                <h1 className="truncate font-[var(--font-display)] text-[17px] font-bold tracking-[-0.02em] sm:text-[20px]">
                  {legalOpen ? 'Mentions légales' : view === 'services' ? 'Services' : 'Accueil'}
                </h1>
                <div className="mt-0.5 text-[10px] font-medium text-[#8E8E96] tabular-nums dark:text-[#71717A] lg:hidden">
                  Version {APP_VERSION}
                </div>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              {(view === 'services' || legalOpen) && (
                <button
                  type="button"
                  onClick={() => (legalOpen ? setLegalOpen(false) : navigateBack('/'))}
                  aria-label="Retour"
                  title="Retour"
                  className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full bg-white text-[#52525B] shadow-[0_1px_2px_rgba(0,0,0,0.05)] transition-colors hover:text-[#111113] dark:bg-[#1A1A20] dark:text-[#A1A1AA] dark:shadow-none dark:hover:text-[#F4F4F5]"
                >
                  <ArrowLeft className="h-[18px] w-[18px]" strokeWidth={2} />
                </button>
              )}
              <button
                type="button"
                onClick={() => void loadAllStats()}
                aria-label="Actualiser les données"
                className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-[#52525B] shadow-[0_1px_2px_rgba(0,0,0,0.05)] transition-colors hover:text-[#111113] dark:bg-[#1A1A20] dark:text-[#A1A1AA] dark:shadow-none dark:hover:text-[#F4F4F5]"
              >
                <RefreshCw className={`h-[16px] w-[16px] ${loading ? 'animate-spin' : ''}`} />
              </button>
              <UserGravatarDropdown currentPath={backTarget} settingsTarget="global" />
            </div>
          </div>
        </header>

        <main className="mx-auto w-full min-w-0 max-w-[1440px] flex-1 overflow-x-clip py-4 pb-[calc(5.5rem+env(safe-area-inset-bottom))] pl-[calc(1rem+env(safe-area-inset-left))] pr-[calc(1rem+env(safe-area-inset-right))] sm:py-5 sm:pl-[calc(1.5rem+env(safe-area-inset-left))] sm:pr-[calc(1.5rem+env(safe-area-inset-right))] lg:px-8 lg:py-6 lg:pb-10">
          {legalOpen ? (
            <LegalView onBack={() => setLegalOpen(false)} />
          ) : view === 'dashboard' ? (
            loading && !hasLoaded ? (
              <HubDashboardWireframe />
            ) : (
            <div className="nb-page-enter min-w-0 space-y-6">
              {/* Single flat 4-column hairline KPI strip */}
              <section
                aria-label="L'essentiel"
                className="nb-card-enter grid grid-cols-2 divide-x divide-y divide-black/[0.07] overflow-hidden rounded-md border border-black/[0.07] bg-white dark:divide-white/[0.08] dark:border-white/[0.08] dark:bg-[#121216] lg:grid-cols-4 lg:divide-y-0"
              >
                <div className="min-w-0 px-4 py-3.5 sm:px-5 sm:py-4">
                  <div className="flex items-center justify-between gap-2 text-[#6E6E77] dark:text-[#A1A1AA]">
                    <span className="truncate text-[11.5px] font-medium">Disponible</span>
                    <Wallet className="nb-text-accent h-3.5 w-3.5 shrink-0" strokeWidth={1.7} />
                  </div>
                  <div
                    title={formatCurrency(stats.totalPatrimoine, currency)}
                    className="mt-1.5 truncate font-mono text-[17px] font-semibold tracking-[-0.02em] tabular-nums sm:text-[20px]"
                  >
                    {formatCurrency(stats.totalPatrimoine, currency, true)}
                  </div>
                  <div className="mt-1 truncate text-[11px] text-[#8E8E96] tabular-nums dark:text-[#71717A]">
                    {wallets.length} {wallets.length > 1 ? 'comptes' : 'compte'} · {stockItems.length}{' '}
                    {stockItems.length > 1 ? 'articles' : 'article'}
                  </div>
                </div>

                <div className="min-w-0 px-4 py-3.5 sm:px-5 sm:py-4">
                  <div className="flex items-center justify-between gap-2 text-[#6E6E77] dark:text-[#A1A1AA]">
                    <span className="truncate text-[11.5px] font-medium">Ce mois</span>
                    <TrendingUp className="nb-text-accent h-3.5 w-3.5 shrink-0" strokeWidth={1.7} />
                  </div>
                  <div
                    title={formatCurrency(stats.monthNet, currency)}
                    className={`mt-1.5 truncate font-mono text-[17px] font-semibold tracking-[-0.02em] tabular-nums sm:text-[20px] ${
                      stats.monthNet >= 0
                        ? 'text-[#059669] dark:text-[#34D399]'
                        : 'text-[#BE123C] dark:text-[#FB7185]'
                    }`}
                  >
                    {stats.monthNet >= 0 ? '+' : ''}
                    {formatCurrency(stats.monthNet, currency, true)}
                  </div>
                  <div className="mt-1 flex items-center gap-2 truncate text-[11px] text-[#8E8E96] tabular-nums dark:text-[#71717A]">
                    <span className="inline-flex items-center gap-0.5 text-[#059669] dark:text-[#34D399]">
                      <ArrowDownLeft className="h-3 w-3 shrink-0" strokeWidth={1.7} />
                      {formatShortNumber(stats.monthIn, currency)}
                    </span>
                    <span className="inline-flex items-center gap-0.5">
                      <ArrowUpRight className="h-3 w-3 shrink-0" strokeWidth={1.7} />
                      {formatShortNumber(stats.monthOut, currency)}
                    </span>
                  </div>
                </div>

                <div className="min-w-0 px-4 py-3.5 sm:px-5 sm:py-4">
                  <div className="flex items-center justify-between gap-2 text-[#6E6E77] dark:text-[#A1A1AA]">
                    <span className="truncate text-[11.5px] font-medium">Activité</span>
                    <Package className="nb-text-accent h-3.5 w-3.5 shrink-0" strokeWidth={1.7} />
                  </div>
                  <div className="mt-1.5 truncate font-mono text-[17px] font-semibold tracking-[-0.02em] tabular-nums sm:text-[20px]">
                    {expenses.length + stockInvoices.length}
                  </div>
                  <div className="mt-1 truncate text-[11px] text-[#8E8E96] tabular-nums dark:text-[#71717A]">
                    {stockInvoices.length} {stockInvoices.length > 1 ? 'factures' : 'facture'} ·{' '}
                    {clientsCount + suppliersCount} contacts
                  </div>
                </div>

                <div className="min-w-0 px-4 py-3.5 sm:px-5 sm:py-4">
                  <div className="flex items-center justify-between gap-2 text-[#6E6E77] dark:text-[#A1A1AA]">
                    <span className="truncate text-[11.5px] font-medium">À surveiller</span>
                    <span
                      className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${
                        stats.criticalStockCount > 0
                          ? 'nb-stock-alert-ring text-[#BE123C] dark:text-[#FB7185]'
                          : ''
                      }`}
                    >
                      <AlertTriangle
                        className={`h-3.5 w-3.5 shrink-0 ${
                          stats.criticalStockCount > 0
                            ? 'nb-stock-alert-icon text-[#BE123C] dark:text-[#FB7185]'
                            : stats.totalAlerts > 0
                              ? 'text-[#BE123C] dark:text-[#FB7185]'
                              : 'text-[#8E8E96] dark:text-[#71717A]'
                        }`}
                        strokeWidth={1.7}
                      />
                    </span>
                  </div>
                  <div className="mt-1.5 flex items-center gap-2">
                    <span
                      className={`truncate font-mono text-[17px] font-semibold tracking-[-0.02em] tabular-nums sm:text-[20px] ${
                        stats.totalAlerts > 0 ? 'text-[#BE123C] dark:text-[#FB7185]' : ''
                      }`}
                    >
                      {stats.totalAlerts}
                    </span>
                    {stats.criticalStockCount > 0 && (
                      <span
                        title="Stock bas"
                        className="nb-stock-alert-badge shrink-0 rounded border border-[#DC2626]/25 bg-[#FFF1F2] px-1.5 py-0.5 text-[10px] font-semibold text-[#BE123C] dark:border-[#FB7185]/30 dark:bg-[#4C0519]/40 dark:text-[#FB7185]"
                      >
                        <span className="hidden sm:inline">Stock bas</span>
                        <span className="sm:hidden">Bas</span>
                      </span>
                    )}
                  </div>
                  <div className="mt-1 truncate text-[11px] text-[#8E8E96] tabular-nums dark:text-[#71717A]">
                    {stats.criticalStockCount} alerte{stats.criticalStockCount > 1 ? 's' : ''} stock ·{' '}
                    {stats.dueTodayCount} rappel{stats.dueTodayCount > 1 ? 's' : ''}
                  </div>
                </div>
              </section>

              {/* Services Horizontal Strip — Slim hairline tiles */}
              <section className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-[var(--font-display)] text-[13px] font-semibold tracking-[-0.01em] text-[#111113] dark:text-[#F4F4F5]">
                    Vos espaces
                  </h2>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => navigateToApp('/services')}
                      aria-label="Voir tous les services"
                      title="Tous les services"
                      className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-md px-2 text-[12px] font-medium text-[#6E6E77] transition-colors hover:text-[#111113] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]"
                    >
                      <span className="hidden sm:inline">Tout voir</span>
                      <ChevronRight className="h-4 w-4 shrink-0 sm:hidden" strokeWidth={1.8} />
                    </button>
                    <button
                      type="button"
                      onClick={() => scrollCarousel(-280)}
                      aria-label="Défiler à gauche"
                      className="hidden h-7 w-7 cursor-pointer items-center justify-center rounded-md border border-black/[0.08] bg-white text-[#52525B] transition-colors hover:text-[#111113] dark:border-white/[0.1] dark:bg-[#121216] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5] sm:flex"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" strokeWidth={1.75} />
                    </button>
                    <button
                      type="button"
                      onClick={() => scrollCarousel(280)}
                      aria-label="Défiler à droite"
                      className="hidden h-7 w-7 cursor-pointer items-center justify-center rounded-md border border-black/[0.08] bg-white text-[#52525B] transition-colors hover:text-[#111113] dark:border-white/[0.1] dark:bg-[#121216] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5] sm:flex"
                    >
                      <ChevronRight className="h-3.5 w-3.5" strokeWidth={1.75} />
                    </button>
                  </div>
                </div>

                <div
                  ref={carouselRef}
                  className="no-scrollbar flex snap-x snap-mandatory gap-2.5 overflow-x-auto pb-0.5"
                >
                  {serviceCards.map((svc) => (
                    <button
                      key={svc.id}
                      type="button"
                      onClick={() => navigateToApp(svc.path)}
                      className="nb-card-3d flex min-h-[100px] w-[224px] shrink-0 cursor-pointer snap-start flex-col justify-between rounded-md border border-black/[0.07] bg-white px-3.5 py-3 text-left dark:border-white/[0.08] dark:bg-[#121216] sm:w-[248px]"
                    >
                      <div className="flex w-full items-start justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <div className="shrink-0">{svc.logo}</div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1">
                              <span className="truncate font-[var(--font-display)] text-[13.5px] font-semibold">
                                {svc.title}
                              </span>
                              {svc.requiresDrive && (
                                <Lock className="h-3 w-3 shrink-0 text-[#8E8E96]" strokeWidth={1.6} />
                              )}
                            </div>
                            <p className="truncate text-[11px] text-[#6E6E77] dark:text-[#A1A1AA]">
                              {svc.subtitle}
                            </p>
                          </div>
                        </div>
                        <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[#A1A1AA]" strokeWidth={1.6} />
                      </div>

                      <div className="mt-2.5 flex items-baseline justify-between gap-2 border-t border-black/[0.05] pt-2 dark:border-white/[0.06]">
                        <span className="nb-text-accent truncate font-mono text-[14.5px] font-semibold tabular-nums">
                          {svc.kpiValue}
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              </section>

              {/* Unified Charts Band — Single flat container with crisp vertical divider */}
              <section className="grid grid-cols-1 items-stretch divide-y divide-black/[0.07] overflow-hidden rounded-md border border-black/[0.07] bg-white dark:divide-white/[0.08] dark:border-white/[0.08] dark:bg-[#121216] xl:grid-cols-12 xl:divide-x xl:divide-y-0">
                <div className="flex min-w-0 flex-col p-4 sm:p-5 xl:col-span-7">
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <h2 className="font-[var(--font-display)] text-[13.5px] font-semibold">
                      Ce qui rentre et sort
                    </h2>
                    <span className="text-[11px] text-[#8E8E96] tabular-nums dark:text-[#71717A]">
                      6 derniers mois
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
                      emptyText="Rien noté pour l'instant."
                    />
                  </div>
                </div>

                <div className="flex min-w-0 flex-col p-4 sm:p-5 xl:col-span-5">
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <h2 className="font-[var(--font-display)] text-[13.5px] font-semibold">
                      Où part votre budget
                    </h2>
                  </div>
                  <div className="flex flex-1 items-center">
                    <BreakdownDonutChart
                      segments={stats.donutSegments}
                      formatValue={(v) => formatCurrency(v, currency, true)}
                      centerLabel="Total"
                      emptyText="Ajoutez un premier achat pour voir la répartition."
                    />
                  </div>
                </div>
              </section>

              {/* Weight by Service — Unboxed directly on canvas with hairline top divider */}
              <section className="border-t border-black/[0.07] pt-5 dark:border-white/[0.08]">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <h2 className="font-[var(--font-display)] text-[13.5px] font-semibold">
                    Répartition par espace
                  </h2>
                  <span className="text-[11px] text-[#8E8E96] tabular-nums dark:text-[#71717A]">
                    {stockMovements.length} mouvement{stockMovements.length > 1 ? 's' : ''}
                  </span>
                </div>
                <HorizontalBarList
                  items={stats.serviceBars}
                  trackClass="bg-black/[0.06] dark:bg-white/[0.08]"
                  emptyText="Pas encore d'activité ici."
                />
              </section>
            </div>
            )
          ) : (
            /* Services Directory: Crisp 2-column compact grid on mobile, 3-column on desktop */
            <div className="nb-page-enter min-w-0 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <p className="text-[12.5px] text-[#6E6E77] dark:text-[#A1A1AA]">
                  {serviceCards.length} espaces disponibles
                </p>
                <button
                  type="button"
                  onClick={() => navigateToApp('/')}
                  aria-label="Retour à l'accueil"
                  title="Accueil"
                  className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-md border border-black/[0.08] bg-white px-2.5 text-[12px] font-medium text-[#111113] transition-colors hover:bg-[#FAFAFC] dark:border-white/[0.1] dark:bg-[#121216] dark:text-[#F4F4F5] dark:hover:bg-[#1B1B22] sm:px-3"
                >
                  <LayoutGrid className="h-4 w-4 shrink-0 sm:h-3.5 sm:w-3.5" strokeWidth={1.7} />
                  <span className="hidden sm:inline">Accueil</span>
                </button>
              </div>

              {loading && !hasLoaded ? (
                <WireframeRegion label="Chargement des services">
                  <ServiceGridWireframe count={4} />
                </WireframeRegion>
              ) : (
              <div className="grid grid-cols-2 divide-x divide-y divide-black/[0.07] overflow-hidden rounded-md border border-black/[0.07] bg-white dark:divide-white/[0.08] dark:border-white/[0.08] dark:bg-[#121216] xl:grid-cols-4 xl:divide-y-0">
                {serviceCards.map((svc) => (
                  <button
                    key={svc.id}
                    type="button"
                    onClick={() => navigateToApp(svc.path)}
                    className="group flex min-h-[142px] min-w-0 cursor-pointer flex-col justify-between p-4 text-left transition-colors hover:bg-black/[0.02] dark:hover:bg-white/[0.03] sm:min-h-[164px] sm:p-5"
                  >
                    <div className="w-full min-w-0">
                      <div className="flex items-start justify-between gap-2">
                        <div className="shrink-0">{svc.logo}</div>
                        <div className="flex items-center gap-1 text-[#A1A1AA] dark:text-[#71717A]">
                          {svc.requiresDrive && <Lock className="h-3.5 w-3.5 shrink-0" strokeWidth={1.6} />}
                          <ChevronRight className="h-4 w-4 shrink-0 transition-transform group-hover:translate-x-0.5" strokeWidth={1.6} />
                        </div>
                      </div>

                      <div className="mt-3 min-w-0">
                        <h2 className="truncate font-[var(--font-display)] text-[14px] font-semibold tracking-[-0.015em] sm:text-[16px]">
                          {svc.title}
                        </h2>
                        <p className="mt-0.5 truncate text-[11px] text-[#6E6E77] dark:text-[#A1A1AA] sm:text-[12px]">
                          {svc.subtitle}
                        </p>
                      </div>
                    </div>

                    <div className="mt-3.5 w-full min-w-0 border-t border-black/[0.05] pt-2.5 dark:border-white/[0.06]">
                      <div className="nb-text-accent truncate font-mono text-[14.5px] font-semibold tabular-nums sm:text-[16.5px]">
                        {svc.kpiValue}
                      </div>
                      <div className="mt-0.5 truncate text-[10.5px] text-[#8E8E96] tabular-nums dark:text-[#71717A] sm:text-[11px]">
                        {svc.meta}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
              )}
            </div>
          )}
        </main>
      </div>

      {/* Unified Mobile Bottom Bar (5 slots ending in Plus) */}
      <nav
        aria-label="Navigation mobile"
        className="no-print fixed bottom-0 left-0 right-0 z-40 grid min-h-16 grid-cols-5 bg-white/95 pb-[max(0.5rem,env(safe-area-inset-bottom))] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] shadow-[0_-4px_20px_-8px_rgba(17,17,19,0.08)] backdrop-blur-md dark:bg-[#141418]/95 dark:shadow-[0_-4px_24px_-8px_rgba(0,0,0,0.45)] lg:hidden"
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
              aria-label={item.label}
              title={item.label}
              aria-expanded={item.key === 'plus' ? moreMenuOpen : undefined}
              style={item.active ? { color: 'var(--nb-accent-text)' } : undefined}
              className={`nb-nav-item flex min-h-[44px] min-w-0 flex-col items-center justify-center gap-0.5 transition-colors focus-visible:outline-none ${
                item.active
                  ? 'font-semibold text-[#111113] dark:text-[#F4F4F5]'
                  : 'text-[#8E8E96] hover:text-[#3F3F46] dark:text-[#71717A] dark:hover:text-[#E4E4E7]'
              }`}
            >
              <Icon className="h-5 w-5" strokeWidth={item.active ? 2.2 : 1.8} />
              <span className="max-w-full truncate text-[10px] font-medium leading-tight">
                {item.label}
              </span>
            </button>
          );
        })}
      </nav>

      {/* Mobile Overflow Sheet ("Plus") — Paramètres excluded (lives in Gravatar dropdown) */}
      <BottomSheetModal
        open={moreMenuOpen}
        onClose={() => setMoreMenuOpen(false)}
        title="Vos espaces"
      >
        <div className="space-y-4">
          <div className="overflow-hidden rounded-xl bg-[#F7F7FA] dark:bg-[#1C1C22]">
            {[
              {
                title: 'Budget',
                subtitle: 'Dépenses, revenus et projets',
                icon: Wallet,
                path: '/budget',
              },
              {
                title: 'Agences',
                subtitle: 'Dossiers partagés Google Drive',
                icon: Building2,
                path: '/agences',
              },
              {
                title: 'Stock',
                subtitle: 'Articles, clients et factures',
                icon: Boxes,
                path: '/stock',
              },
              {
                title: 'Finances',
                subtitle: 'Comptes, plafonds et épargne',
                icon: Landmark,
                path: buildFinancesPath('global', backTarget),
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
                  className={`flex min-h-[54px] w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left transition-colors hover:bg-black/[0.03] dark:hover:bg-white/[0.04] ${
                    idx > 0 ? 'border-t border-black/[0.05] dark:border-white/[0.06]' : ''
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white text-[#111113] dark:bg-[#25252D] dark:text-[#F4F4F5]">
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

          <div className="space-y-1.5">
            <p className="px-1 text-[11px] font-semibold text-[#6E6E77] dark:text-[#A1A1AA]">
              Application &amp; informations
            </p>
            <div className="overflow-hidden rounded-xl bg-[#F7F7FA] dark:bg-[#1C1C22]">
              <button
                type="button"
                onClick={() => {
                  setMoreMenuOpen(false);
                  setShareOpen(true);
                }}
                className="flex min-h-[48px] w-full cursor-pointer items-center justify-between gap-3 px-3.5 py-2.5 text-left transition-colors hover:bg-black/[0.03] dark:hover:bg-white/[0.04]"
              >
                <span className="flex items-center gap-3">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-white text-[#111113] dark:bg-[#25252D] dark:text-[#F4F4F5]">
                    <Share2 className="h-4 w-4" strokeWidth={1.9} />
                  </span>
                  <span className="text-[13px] font-medium text-[#111113] dark:text-[#F4F4F5]">
                    Partager N Budget
                  </span>
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-[#A1A1AA] dark:text-[#71717A]" />
              </button>

              <button
                type="button"
                onClick={() => {
                  setMoreMenuOpen(false);
                  navigateToApp('/budget?onboarding=1');
                }}
                className="flex min-h-[48px] w-full cursor-pointer items-center justify-between gap-3 border-t border-black/[0.05] px-3.5 py-2.5 text-left transition-colors hover:bg-black/[0.03] dark:border-white/[0.06] dark:hover:bg-white/[0.04]"
              >
                <span className="flex items-center gap-3">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-white text-[#111113] dark:bg-[#25252D] dark:text-[#F4F4F5]">
                    <Compass className="h-4 w-4" strokeWidth={1.9} />
                  </span>
                  <span className="text-[13px] font-medium text-[#111113] dark:text-[#F4F4F5]">
                    Présentation
                  </span>
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-[#A1A1AA] dark:text-[#71717A]" />
              </button>

              <button
                type="button"
                onClick={() => {
                  setMoreMenuOpen(false);
                  setLegalOpen(true);
                  window.scrollTo({ top: 0, behavior: 'auto' });
                }}
                className="flex min-h-[48px] w-full cursor-pointer items-center justify-between gap-3 border-t border-black/[0.05] px-3.5 py-2.5 text-left transition-colors hover:bg-black/[0.03] dark:border-white/[0.06] dark:hover:bg-white/[0.04]"
              >
                <span className="flex items-center gap-3">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-white text-[#111113] dark:bg-[#25252D] dark:text-[#F4F4F5]">
                    <Scale className="h-4 w-4" strokeWidth={1.9} />
                  </span>
                  <span className="text-[13px] font-medium text-[#111113] dark:text-[#F4F4F5]">
                    Mentions légales
                  </span>
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-[#A1A1AA] dark:text-[#71717A]" />
              </button>
            </div>
          </div>

          {hasSecurity && (
            <button
              type="button"
              onClick={() => {
                setMoreMenuOpen(false);
                lockApp();
              }}
              className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-[#111113] px-3 text-[12.5px] font-semibold text-white dark:bg-[#F4F4F5] dark:text-[#111113]"
            >
              <Lock className="h-4 w-4 shrink-0" />
              <span>Verrouiller</span>
            </button>
          )}
        </div>
      </BottomSheetModal>

      {/* Share / Marketing Referral Sheet */}
      <BottomSheetModal
        open={shareOpen}
        onClose={() => setShareOpen(false)}
        title="Partager N Budget"
      >
        <ShareAppModal onClose={() => setShareOpen(false)} />
      </BottomSheetModal>
    </div>
  );
}
