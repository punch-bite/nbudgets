import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Building2,
  CheckCircle2,
  ChevronRight,
  FileSpreadsheet,
  Landmark,
  Layers,
  LayoutDashboard,
  LayoutGrid,
  Lock,
  Moon,
  MoreHorizontal,
  Package,
  RefreshCw,
  Repeat,
  SlidersHorizontal,
  Sun,
  Tag,
  Target,
  Wallet,
} from 'lucide-react';
import { APP_VERSION } from '../../shared/version';
import { navigateBack, navigateToApp } from '../components/AppSwitcher';
import { BottomSheetModal } from '../components/BottomSheetModal';
import { FinancesSubTab, FinancesView } from '../components/FinancesView';
import {
  BreakdownDonutChart,
  BreakdownSegment,
  GroupedBarChart,
  GroupedSeriesDatum,
  HorizontalBarList,
  RankedBarItem,
} from '../components/MicroserviceCharts';
import { FinancesLogo } from '../components/MicroserviceLogos';
import { useSecurity } from '../components/SecurityProvider';
import { SelectField } from '../components/SelectField';
import { UserGravatarDropdown } from '../components/UserGravatarDropdown';
import { FinancesPageWireframe } from '../components/Wireframe';
import {
  StockInvoice,
  fetchStockExtendedData,
  markStockInvoiceFinanceSynced,
} from '../services/stockClient';
import {
  BudgetSettings,
  CURRENCIES,
  CurrencyCode,
  CustomCategory,
  DEFAULT_WALLETS,
  Expense,
  ExpenseCategory,
  PaymentMethod,
  RecurringRule,
  SavingsGoalSettings,
  WalletAccount,
  isIncomeEntry,
  resolveExpenseWalletId,
} from '../types/expense';
import { computeBudgetStatus, computeWalletBalances, runDueRecurringRules } from '../utils/finance';
import { formatCurrency, formatShortNumber, getTodayKey, MONTH_SHORT_FR } from '../utils/format';
import {
  deleteCustomCategoryLocal,
  deleteRecurringRuleLocal,
  deleteWalletLocal,
  initLocalHiveDb,
  putAllExpensesLocal,
  putAllRecurringRulesLocal,
  putCustomCategoryLocal,
  putExpenseLocal,
  putRecurringRuleLocal,
  putWalletLocal,
  setBudgetsLocal,
  setSavingsGoalLocal,
} from '../utils/hiveDb';
import {
  MICROSERVICE_SCOPE_META,
  MicroserviceScope,
  isValidMicroserviceScope,
  loadLastFinancesScope,
  saveLastFinancesScope,
  useUnifiedPrefs,
} from '../utils/unifiedTheme';

type FinancesSection = 'dashboard' | FinancesSubTab;
type AssignableFinanceScope = Exclude<MicroserviceScope, 'finances'>;

const ASSIGNABLE_SCOPES: AssignableFinanceScope[] = ['global', 'budget', 'agences', 'stock'];
const NEUTRAL_SERIES = ['#64748B', '#94A3B8', '#CBD5E1'];

function parseInitialParams(): { scope: AssignableFinanceScope; returnTo: string | null } {
  if (typeof window === 'undefined') {
    return { scope: 'global', returnTo: null };
  }
  const params = new URLSearchParams(window.location.search);
  const rawScope = params.get('scope');
  const scope: AssignableFinanceScope =
    isValidMicroserviceScope(rawScope) && rawScope !== 'finances'
      ? rawScope
      : (() => {
          const saved = loadLastFinancesScope();
          return saved === 'finances' ? 'global' : saved;
        })();
  const rawReturn = params.get('returnTo');
  const returnTo = rawReturn && rawReturn.startsWith('/') ? rawReturn : null;
  return { scope, returnTo };
}

function monthKeyOf(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

export function FinancesApp() {
  const { hasSecurity, lockApp } = useSecurity();
  const {
    theme,
    accent,
    currency,
    servicePrefs,
    accentPalette,
    toggleTheme,
    changeCurrency,
    updateScopedSettings,
  } = useUnifiedPrefs();

  const initialParams = useMemo(() => parseInitialParams(), []);
  const [scope, setScope] = useState<AssignableFinanceScope>(initialParams.scope);
  const [returnTo, setReturnTo] = useState<string | null>(initialParams.returnTo);
  const [section, setSection] = useState<FinancesSection>('dashboard');
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [syncingInvoiceId, setSyncingInvoiceId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [wallets, setWallets] = useState<WalletAccount[]>(DEFAULT_WALLETS);
  const [budgets, setBudgets] = useState<BudgetSettings>({ byCategory: {}, updatedAt: 0 });
  const [savingsGoal, setSavingsGoal] = useState<SavingsGoalSettings>({ updatedAt: 0 });
  const [recurringRules, setRecurringRules] = useState<RecurringRule[]>([]);
  const [customCategories, setCustomCategories] = useState<CustomCategory[]>([]);
  const [stockInvoices, setStockInvoices] = useState<StockInvoice[]>([]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 2600);
    return () => window.clearTimeout(id);
  }, [toast]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [db, stockExt] = await Promise.all([
        initLocalHiveDb(),
        fetchStockExtendedData().catch(() => ({
          company: null,
          suppliers: [],
          clients: [],
          invoices: [] as StockInvoice[],
        })),
      ]);
      setExpenses(db.expenses);
      setWallets(db.wallets.length > 0 ? db.wallets : DEFAULT_WALLETS);
      setBudgets(db.budgets);
      setSavingsGoal(db.savingsGoal);
      setRecurringRules(db.recurring);
      setCustomCategories(db.customCategories);
      setStockInvoices(stockExt.invoices);
    } finally {
      setLoading(false);
      setHasLoaded(true);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    saveLastFinancesScope(scope);
    if (typeof window !== 'undefined' && window.location.pathname.startsWith('/finances')) {
      const params = new URLSearchParams(window.location.search);
      params.set('scope', scope);
      if (returnTo) {
        params.set('returnTo', returnTo);
      } else {
        params.delete('returnTo');
      }
      const nextUrl = `/finances?${params.toString()}`;
      if (window.location.pathname + window.location.search !== nextUrl) {
        window.history.replaceState({}, '', nextUrl);
      }
    }
  }, [scope, returnTo]);

  useEffect(() => {
    const onPopState = () => {
      const next = parseInitialParams();
      setScope(next.scope);
      setReturnTo(next.returnTo);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const currentScopeMeta = useMemo(
    () => MICROSERVICE_SCOPE_META.find((m) => m.id === scope) || MICROSERVICE_SCOPE_META[0],
    [scope]
  );

  const currentScopedConfig = servicePrefs[scope];

  const todayKey = getTodayKey();
  const currentMonthKey = todayKey.slice(0, 7);

  const scopedExpenses = useMemo(() => {
    if (scope === 'stock') {
      return expenses.filter(
        (e) =>
          e.id.startsWith('stock-') ||
          (e.note && e.note.toLowerCase().includes('stock')) ||
          e.category === ExpenseCategory.Achats
      );
    }
    if (scope === 'budget') {
      return expenses.filter((e) => !e.id.startsWith('stock-'));
    }
    return expenses;
  }, [expenses, scope]);

  const walletSummaries = useMemo(
    () => computeWalletBalances(wallets, expenses),
    [wallets, expenses]
  );

  const totalTreasury = useMemo(
    () => walletSummaries.reduce((sum, w) => sum + w.balance, 0),
    [walletSummaries]
  );

  const pendingStockInvoices = useMemo(
    () =>
      stockInvoices.filter(
        (inv) =>
          !inv.financeSynced &&
          inv.status !== 'annulee' &&
          (inv.invoiceType === 'sale' ||
            inv.invoiceType === 'purchase' ||
            inv.invoiceType === 'credit_note')
      ),
    [stockInvoices]
  );

  const stockInvoicesSummary = useMemo(() => {
    let sales = 0;
    let purchases = 0;
    for (const inv of stockInvoices) {
      if (inv.status === 'annulee') continue;
      if (inv.invoiceType === 'sale') sales += inv.total;
      else if (inv.invoiceType === 'purchase') purchases += inv.total;
      else if (inv.invoiceType === 'credit_note') sales -= inv.total;
    }
    return {
      sales: Math.round(sales * 100) / 100,
      purchases: Math.round(purchases * 100) / 100,
      net: Math.round((sales - purchases) * 100) / 100,
    };
  }, [stockInvoices]);

  const periodStats = useMemo(() => {
    const baseIncomes = scopedExpenses
      .filter((e) => isIncomeEntry(e))
      .reduce((sum, e) => sum + e.amount, 0);
    const baseOutflows = scopedExpenses
      .filter((e) => !isIncomeEntry(e))
      .reduce((sum, e) => sum + e.amount, 0);

    const incomes =
      scope === 'stock'
        ? Math.max(baseIncomes, stockInvoicesSummary.sales)
        : baseIncomes;
    const outflows =
      scope === 'stock'
        ? Math.max(baseOutflows, stockInvoicesSummary.purchases)
        : baseOutflows;
    return {
      incomes,
      outflows,
      net: incomes - outflows,
    };
  }, [scopedExpenses, scope, stockInvoicesSummary]);

  const monthExpenses = useMemo(
    () => scopedExpenses.filter((e) => e.date.startsWith(currentMonthKey)),
    [scopedExpenses, currentMonthKey]
  );

  const budgetStatus = useMemo(
    () => computeBudgetStatus(monthExpenses, budgets, customCategories),
    [monthExpenses, budgets, customCategories]
  );

  const alertThresholdRatio = (currentScopedConfig.alertThresholdPct || 80) / 100;
  const scopedBudgetAlerts = useMemo(() => {
    return budgetStatus.categories.filter((c) => c.ratio >= alertThresholdRatio);
  }, [budgetStatus.categories, alertThresholdRatio]);

  const monthlyCashflow = useMemo<GroupedSeriesDatum[]>(() => {
    const now = new Date();
    const result: GroupedSeriesDatum[] = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = monthKeyOf(d);
      let income = 0;
      let expense = 0;
      for (const e of scopedExpenses) {
        if (!e.date.startsWith(key)) continue;
        if (isIncomeEntry(e)) income += e.amount;
        else expense += e.amount;
      }
      result.push({
        key,
        label: MONTH_SHORT_FR[d.getMonth()],
        fullLabel: `${MONTH_SHORT_FR[d.getMonth()]} ${d.getFullYear()}`,
        primary: Math.round(income * 100) / 100,
        secondary: Math.round(expense * 100) / 100,
      });
    }
    return result;
  }, [scopedExpenses]);

  const walletDonutSegments = useMemo<BreakdownSegment[]>(() => {
    const palette = [accentPalette.primary, accentPalette.secondary, ...NEUTRAL_SERIES];
    return walletSummaries
      .map((item, idx) => ({
        id: item.wallet.id,
        label: item.wallet.name,
        value: Math.max(0, Math.round(item.balance * 100) / 100),
        color: palette[idx % palette.length],
      }))
      .filter((d) => d.value > 0);
  }, [walletSummaries, accentPalette]);

  const walletBarItems = useMemo<RankedBarItem[]>(() => {
    const maxVal = Math.max(...walletSummaries.map((w) => Math.max(0, w.balance)), 1);
    const palette = [accentPalette.primary, accentPalette.secondary, ...NEUTRAL_SERIES];
    return walletSummaries.slice(0, 4).map((w, idx) => ({
      id: w.wallet.id,
      label: w.wallet.name,
      sublabel: `${w.count} opération(s)`,
      value: Math.max(0, w.balance),
      displayValue: formatCurrency(w.balance, currency),
      pct: Math.round((Math.max(0, w.balance) / maxVal) * 100),
      barColor: palette[idx % palette.length],
    }));
  }, [walletSummaries, accentPalette, currency]);

  const activeRecurringCount = useMemo(
    () => recurringRules.filter((r) => r.enabled).length,
    [recurringRules]
  );

  // Handlers for FinancesView mutations
  const handleSaveWallet = useCallback(
    (wallet: WalletAccount) => {
      setWallets((prev) => {
        const exists = prev.some((w) => w.id === wallet.id);
        return exists ? prev.map((w) => (w.id === wallet.id ? wallet : w)) : [...prev, wallet];
      });
      void putWalletLocal(wallet);
      showToast('Compte enregistré');
    },
    [showToast]
  );

  const handleDeleteWallet = useCallback(
    (id: string) => {
      setWallets((prev) => prev.filter((w) => w.id !== id));
      void deleteWalletLocal(id);
      showToast('Compte supprimé');
    },
    [showToast]
  );

  const handleSaveBudgets = useCallback(
    (next: BudgetSettings) => {
      setBudgets(next);
      void setBudgetsLocal(next);
      showToast('Plafonds budgétaires enregistrés');
    },
    [showToast]
  );

  const handleSaveSavingsGoal = useCallback(
    (goal: SavingsGoalSettings) => {
      setSavingsGoal(goal);
      void setSavingsGoalLocal(goal);
      showToast('Objectif d’épargne enregistré');
    },
    [showToast]
  );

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
      wallets,
      getTodayKey()
    );
    if (newExpenses.length === 0) {
      showToast('Aucune récurrence arrivée à échéance aujourd’hui');
      return;
    }
    setExpenses((prev) => [...newExpenses, ...prev]);
    void putAllExpensesLocal(newExpenses);
    if (updatedRules.length > 0) {
      const updatedMap = new Map(updatedRules.map((r) => [r.id, r]));
      setRecurringRules((prev) => prev.map((r) => updatedMap.get(r.id) || r));
      void putAllRecurringRulesLocal(updatedRules);
    }
    showToast(`${newExpenses.length} opération(s) générée(s)`);
  }, [expenses, recurringRules, showToast, wallets]);

  const handleSaveCustomCategory = useCallback(
    (cat: CustomCategory) => {
      setCustomCategories((prev) => {
        const exists = prev.some((c) => c.id === cat.id);
        return exists ? prev.map((c) => (c.id === cat.id ? cat : c)) : [...prev, cat];
      });
      void putCustomCategoryLocal(cat);
      showToast('Catégorie enregistrée');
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

  const handleSyncSingleInvoice = useCallback(
    async (invoice: StockInvoice) => {
      if (syncingInvoiceId) return;
      setSyncingInvoiceId(invoice.id);
      try {
        const preferredWalletId = servicePrefs.stock.defaultWalletId || wallets[0]?.id;
        const targetWallet =
          wallets.find((w) => w.id === preferredWalletId) || wallets[0];
        const paymentMethod =
          targetWallet?.kind === 'bank'
            ? PaymentMethod.Carte
            : targetWallet?.kind === 'mobile_money'
              ? PaymentMethod.MobileMoney
              : PaymentMethod.Especes;
        const walletId = resolveExpenseWalletId(
          { walletId: targetWallet?.id, paymentMethod },
          wallets
        );
        const isSale = invoice.invoiceType === 'sale';
        const isCreditNote = invoice.invoiceType === 'credit_note';
        const entry: Expense = {
          id: `stock-inv-${invoice.id}`,
          type: isSale ? 'income' : 'expense',
          amount: Math.round(invoice.total * 100) / 100,
          label: isSale
            ? `Vente Stock ${invoice.invoiceNumber} — ${invoice.partyName}`
            : isCreditNote
              ? `Avoir Stock ${invoice.invoiceNumber} — ${invoice.partyName}`
              : `Achat Stock ${invoice.invoiceNumber} — ${invoice.partyName}`,
          category: ExpenseCategory.Achats,
          paymentMethod,
          walletId,
          date: invoice.issueDate || getTodayKey(),
          time: '09:00',
          note: `Synchronisé depuis Finances · Stock (${invoice.invoiceNumber})`,
          createdAt: Date.now(),
        };
        await putExpenseLocal(entry);
        await markStockInvoiceFinanceSynced(invoice.id, walletId);
        setExpenses((prev) => {
          const filtered = prev.filter((e) => e.id !== entry.id);
          return [entry, ...filtered];
        });
        setStockInvoices((prev) =>
          prev.map((inv) =>
            inv.id === invoice.id ? { ...inv, financeSynced: true, walletId } : inv
          )
        );
        showToast(`Facture ${invoice.invoiceNumber} comptabilisée`);
      } finally {
        setSyncingInvoiceId(null);
      }
    },
    [servicePrefs.stock.defaultWalletId, showToast, syncingInvoiceId, wallets]
  );

  const handleSyncAllInvoices = useCallback(async () => {
    for (const inv of pendingStockInvoices) {
      await handleSyncSingleInvoice(inv);
    }
  }, [handleSyncSingleInvoice, pendingStockInvoices]);

  const handleReturnToSource = useCallback(() => {
    if (returnTo) {
      navigateToApp(returnTo);
    } else if (scope !== 'global') {
      navigateToApp(currentScopeMeta.path);
    } else {
      navigateToApp('/');
    }
  }, [currentScopeMeta.path, returnTo, scope]);

  const navItems: {
    id: FinancesSection;
    label: string;
    shortLabel: string;
    icon: typeof LayoutDashboard;
    count?: number;
  }[] = [
    { id: 'dashboard', label: 'En un coup d’œil', shortLabel: 'Aperçu', icon: LayoutDashboard },
    {
      id: 'portefeuilles',
      label: 'Portefeuilles',
      shortLabel: 'Comptes',
      icon: Wallet,
      count: wallets.length,
    },
    { id: 'budgets', label: 'Budgets & Épargne', shortLabel: 'Budgets', icon: Target },
    {
      id: 'recurrences',
      label: 'Récurrences',
      shortLabel: 'Récurrences',
      icon: Repeat,
      count: activeRecurringCount,
    },
    {
      id: 'categories',
      label: 'Catégories',
      shortLabel: 'Catégories',
      icon: Tag,
      count: customCategories.length,
    },
  ];

  return (
    <div
      data-accent={accent}
      className="min-h-dvh bg-[#F2F2F5] dark:bg-[#0C0C0E] text-[#111113] dark:text-[#F4F4F5] flex flex-col lg:flex-row"
    >
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:flex lg:w-60 lg:flex-col lg:shrink-0 bg-white/90 dark:bg-[#141418] lg:sticky lg:top-0 lg:h-screen lg:px-4 lg:py-5 lg:justify-between">
        <div>
          <div className="flex items-center gap-3 px-2 mb-6">
            <FinancesLogo size={36} />
            <div className="min-w-0 leading-tight">
              <p className="text-[14px] font-bold tracking-tight text-[#111113] dark:text-[#F4F4F6]">
                Finances
              </p>
              <p className="text-[10px] font-medium text-[#8E8E96] tabular-nums dark:text-[#71717A]">
                Version {APP_VERSION}
              </p>
              <p className="text-[10.5px] text-[#7A7A85] dark:text-[#8E8E98] truncate">
                Espace · {currentScopeMeta.shortLabel}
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
                  className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-[13px] font-medium transition-colors cursor-pointer ${
                    active
                      ? 'nb-btn-accent font-semibold shadow-sm'
                      : 'text-[#6E6E77] dark:text-[#9898A3] hover:text-[#111113] dark:hover:text-[#F4F4F6] hover:bg-[#F5F5F7] dark:hover:bg-[#1C1C22]'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon className="h-4 w-4 shrink-0" strokeWidth={active ? 2.25 : 1.75} />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.count !== undefined && item.count > 0 && (
                    <span
                      className={`text-[11px] font-semibold tabular-nums ${
                        active ? 'opacity-90' : 'text-[#8E8E98]'
                      }`}
                    >
                      {item.count}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          <div className="mt-5 pt-4 space-y-1">
            <p className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-[0.06em] text-[#8E8E98]">
              Vos espaces
            </p>
            {returnTo && (
              <button
                type="button"
                onClick={handleReturnToSource}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-[12.5px] font-semibold nb-text-accent hover:bg-[#F5F5F7] dark:hover:bg-[#1C1C22] transition-colors cursor-pointer"
              >
                <ArrowLeft className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">Revenir à l’espace</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => navigateToApp('/')}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-[12.5px] font-medium text-[#6E6E77] dark:text-[#9898A3] hover:text-[#111113] dark:hover:text-[#F4F4F6] hover:bg-[#F5F5F7] dark:hover:bg-[#1C1C22] transition-colors cursor-pointer"
            >
              <LayoutGrid className="h-4 w-4 shrink-0" />
              <span className="truncate">Accueil</span>
            </button>
            <button
              type="button"
              onClick={() => navigateToApp('/services')}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-[12.5px] font-medium text-[#6E6E77] dark:text-[#9898A3] hover:text-[#111113] dark:hover:text-[#F4F4F6] hover:bg-[#F5F5F7] dark:hover:bg-[#1C1C22] transition-colors cursor-pointer"
            >
              <Layers className="h-4 w-4 shrink-0" />
              <span className="truncate">Services</span>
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
        {/* Unified Header (Mobile & Desktop) */}
        <header className="sticky top-0 z-30 h-[56px] lg:h-16 border-b border-black/[0.06] dark:border-white/[0.07] bg-[#F2F2F5]/90 dark:bg-[#0C0C0E]/90 backdrop-blur-md px-4 lg:px-8 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="lg:hidden shrink-0">
              <FinancesLogo size={28} />
            </div>
            <div className="min-w-0 leading-none">
              <p className="font-[var(--font-display)] text-[17px] lg:text-[20px] font-bold tracking-[-0.02em] text-[#111113] dark:text-[#F4F4F5] truncate">
                Finances
              </p>
              <p className="text-[10px] font-medium text-[#8E8E96] tabular-nums dark:text-[#71717A] mt-0.5 truncate lg:hidden">
                Version {APP_VERSION} · {currentScopeMeta.shortLabel}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => (returnTo ? handleReturnToSource() : navigateBack('/services'))}
              aria-label="Retour"
              title="Retour"
              className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full bg-white text-[#52525B] shadow-[0_1px_2px_rgba(0,0,0,0.05)] transition-colors hover:text-[#111113] dark:bg-[#1A1A20] dark:text-[#A1A1AA] dark:shadow-none dark:hover:text-[#F4F4F5]"
            >
              <ArrowLeft className="h-[18px] w-[18px]" strokeWidth={2} />
            </button>
            <button
              type="button"
              onClick={() => void loadAll()}
              aria-label="Actualiser"
              className="h-10 w-10 flex items-center justify-center rounded-full bg-white dark:bg-[#1A1A20] text-[#52525B] dark:text-[#A1A1AA] shadow-[0_1px_2px_rgba(0,0,0,0.05)] dark:shadow-none hover:text-[#111113] dark:hover:text-[#F4F4F5] cursor-pointer"
            >
              <RefreshCw className={`h-[16px] w-[16px] ${loading ? 'animate-spin' : ''}`} />
            </button>
            <UserGravatarDropdown currentPath="/finances" settingsTarget={scope} />
          </div>
        </header>

        <main className="flex-1 px-4 lg:px-8 pt-3 lg:pt-6 pb-24 lg:pb-8 max-w-6xl w-full mx-auto space-y-4 lg:space-y-5">
          {/* Affectation Bar (unboxed hairline toolbar) */}
          <section className="flex flex-col gap-2.5 border-b border-black/[0.07] pb-3.5 dark:border-white/[0.08] sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="nb-text-accent h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#7A7A85] dark:text-[#8E8E98]">
                  Affectation active
                </p>
              </div>
              <p className="mt-0.5 truncate text-[12.5px] font-medium text-[#111113] dark:text-[#F4F4F6]">
                {currentScopeMeta.label} — {currentScopeMeta.description}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-1">
              {ASSIGNABLE_SCOPES.map((itemScope) => {
                const meta = MICROSERVICE_SCOPE_META.find((m) => m.id === itemScope)!;
                const active = scope === itemScope;
                return (
                  <button
                    key={itemScope}
                    type="button"
                    onClick={() => setScope(itemScope)}
                    className={`h-8 cursor-pointer whitespace-nowrap rounded-md px-2.5 text-[11.5px] font-semibold transition-colors ${
                      active
                        ? 'nb-btn-accent'
                        : 'border border-black/[0.08] bg-white text-[#6E6E77] hover:text-[#111113] dark:border-white/[0.09] dark:bg-[#121216] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F6]'
                    }`}
                  >
                    {meta.shortLabel}
                  </button>
                );
              })}
              {scope !== 'global' && (
                <button
                  type="button"
                  onClick={() => navigateToApp(currentScopeMeta.path)}
                  className="nb-text-accent inline-flex h-8 cursor-pointer items-center gap-1 whitespace-nowrap rounded-md px-2.5 text-[11.5px] font-semibold hover:bg-black/[0.04] dark:hover:bg-white/[0.06]"
                >
                  <span>Ouvrir</span>
                  <ArrowRight className="h-3 w-3" strokeWidth={1.75} />
                </button>
              )}
            </div>
          </section>

          {section === 'dashboard' ? (
            loading && !hasLoaded ? (
              <FinancesPageWireframe />
            ) : (
            <div className="space-y-4 lg:space-y-5">
              {/* Unified Hairline-Divided 4 KPI Strip */}
              <div className="grid grid-cols-2 divide-x divide-y divide-black/[0.07] overflow-hidden rounded-md border border-black/[0.07] bg-white dark:divide-white/[0.08] dark:border-white/[0.08] dark:bg-[#121216] lg:grid-cols-4 lg:divide-y-0">
                <div className="min-w-0 px-4 py-3.5 sm:px-5 sm:py-4">
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <span className="truncate text-[11px] font-medium text-[#7A7A85] dark:text-[#8E8E98]">
                      Trésorerie totale
                    </span>
                    <Landmark className="nb-text-accent h-3.5 w-3.5 shrink-0" strokeWidth={1.6} />
                  </div>
                  <p className="truncate font-mono text-[17px] font-bold tracking-tight text-[#111113] tabular-nums dark:text-[#F4F4F6] lg:text-[19px]">
                    {formatCurrency(totalTreasury, currency)}
                  </p>
                  <p className="mt-1 truncate text-[11px] text-[#7A7A85] tabular-nums dark:text-[#8E8E98]">
                    {wallets.length} compte(s) actif(s)
                  </p>
                </div>

                <div className="min-w-0 px-4 py-3.5 sm:px-5 sm:py-4">
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <span className="truncate text-[11px] font-medium text-[#7A7A85] dark:text-[#8E8E98]">
                      Entrées · {currentScopeMeta.shortLabel}
                    </span>
                    <ArrowDownLeft className="h-3.5 w-3.5 shrink-0 text-[#059669] dark:text-[#34D399]" strokeWidth={1.6} />
                  </div>
                  <p className="truncate font-mono text-[17px] font-bold tracking-tight text-[#059669] tabular-nums dark:text-[#34D399] lg:text-[19px]">
                    +{formatCurrency(periodStats.incomes, currency)}
                  </p>
                  <p className="mt-1 truncate text-[11px] text-[#7A7A85] tabular-nums dark:text-[#8E8E98]">
                    {scopedExpenses.filter((e) => isIncomeEntry(e)).length} encaissement(s)
                  </p>
                </div>

                <div className="min-w-0 px-4 py-3.5 sm:px-5 sm:py-4">
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <span className="truncate text-[11px] font-medium text-[#7A7A85] dark:text-[#8E8E98]">
                      Sorties · {currentScopeMeta.shortLabel}
                    </span>
                    <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-[#BE123C] dark:text-[#FDA4AF]" strokeWidth={1.6} />
                  </div>
                  <p className="truncate font-mono text-[17px] font-bold tracking-tight text-[#111113] tabular-nums dark:text-[#F4F4F6] lg:text-[19px]">
                    {formatCurrency(periodStats.outflows, currency)}
                  </p>
                  <p className="mt-1 truncate text-[11px] text-[#7A7A85] tabular-nums dark:text-[#8E8E98]">
                    {scopedExpenses.filter((e) => !isIncomeEntry(e)).length} décaissement(s)
                  </p>
                </div>

                <div className="min-w-0 px-4 py-3.5 sm:px-5 sm:py-4">
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <span className="truncate text-[11px] font-medium text-[#7A7A85] dark:text-[#8E8E98]">
                      {scope === 'stock' ? 'Factures à sync.' : 'Alertes plafonds'}
                    </span>
                    {scope === 'stock' ? (
                      <FileSpreadsheet className="nb-text-accent h-3.5 w-3.5 shrink-0" strokeWidth={1.6} />
                    ) : (
                      <AlertTriangle className="nb-text-accent h-3.5 w-3.5 shrink-0" strokeWidth={1.6} />
                    )}
                  </div>
                  {scope === 'stock' ? (
                    <>
                      <p className="font-mono text-[17px] font-bold tracking-tight text-[#111113] tabular-nums dark:text-[#F4F4F6] lg:text-[19px]">
                        {pendingStockInvoices.length}
                      </p>
                      <p className="mt-1 truncate text-[11px] text-[#7A7A85] tabular-nums dark:text-[#8E8E98]">
                        Marge nette {formatCurrency(periodStats.net, currency)}
                      </p>
                    </>
                  ) : (
                    <>
                      <p className="font-mono text-[17px] font-bold tracking-tight text-[#111113] tabular-nums dark:text-[#F4F4F6] lg:text-[19px]">
                        {scopedBudgetAlerts.length}
                      </p>
                      <p className="mt-1 truncate text-[11px] text-[#7A7A85] tabular-nums dark:text-[#8E8E98]">
                        Seuil configuré à {currentScopedConfig.alertThresholdPct}%
                      </p>
                    </>
                  )}
                </div>
              </div>

              {/* Scoped Finances Assignment Band */}
              <section className="overflow-hidden rounded-md border border-black/[0.07] bg-white dark:border-white/[0.08] dark:bg-[#121216]">
                <div className="border-b border-black/[0.07] px-4 py-3 dark:border-white/[0.08]">
                  <h2 className="text-[13px] font-semibold tracking-[-0.01em] text-[#111113] dark:text-[#F4F4F6]">
                    Règles financières affectées à {currentScopeMeta.shortLabel}
                  </h2>
                  <p className="text-[11px] text-[#7A7A85] dark:text-[#8E8E98]">
                    Ajustez le compte par défaut, les seuils d’alerte et la synchronisation sans quitter Finances.
                  </p>
                </div>

                <div className="grid grid-cols-1 divide-y divide-black/[0.07] dark:divide-white/[0.08] sm:grid-cols-2 lg:grid-cols-4 lg:divide-x lg:divide-y-0">
                  <div className="p-3.5 sm:px-4">
                    <label className="mb-1.5 block text-[11px] font-medium text-[#7A7A85] dark:text-[#8E8E98]">
                      Compte affecté par défaut
                    </label>
                    <SelectField
                      aria-label="Compte affecté par défaut"
                      compact
                      value={currentScopedConfig.defaultWalletId || ''}
                      onChange={(e) =>
                        updateScopedSettings(scope, {
                          defaultWalletId: e.target.value || undefined,
                        })
                      }
                    >
                      <option value="">Automatique (selon paiement)</option>
                      {wallets.map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.name}
                        </option>
                      ))}
                    </SelectField>
                  </div>

                  <div className="p-3.5 sm:px-4">
                    <label className="mb-1.5 block text-[11px] font-medium text-[#7A7A85] dark:text-[#8E8E98]">
                      Seuil d’alerte budget ({currentScopedConfig.alertThresholdPct}%)
                    </label>
                    <div className="grid grid-cols-4 gap-1">
                      {[70, 80, 90, 100].map((pct) => {
                        const selected = currentScopedConfig.alertThresholdPct === pct;
                        return (
                          <button
                            key={pct}
                            type="button"
                            onClick={() =>
                              updateScopedSettings(scope, { alertThresholdPct: pct })
                            }
                            className={`h-8 cursor-pointer rounded-md text-[11px] font-semibold tabular-nums ${
                              selected
                                ? 'nb-btn-accent'
                                : 'border border-black/[0.07] bg-[#F7F7F9] text-[#6E6E77] dark:border-white/[0.08] dark:bg-[#0A0A0D] dark:text-[#A1A1AA]'
                            }`}
                          >
                            {pct}%
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-3 p-3.5 sm:px-4">
                    <div className="min-w-0">
                      <p className="truncate text-[12px] font-semibold text-[#111113] dark:text-[#F4F4F6]">
                        Sync. auto Finances
                      </p>
                      <p className="truncate text-[10.5px] text-[#7A7A85] dark:text-[#8E8E98]">
                        {scope === 'stock' ? 'Factures validées' : 'Opérations liées'}
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={currentScopedConfig.autoSyncToFinances}
                      onClick={() =>
                        updateScopedSettings(scope, {
                          autoSyncToFinances: !currentScopedConfig.autoSyncToFinances,
                        })
                      }
                      className={`h-6 w-11 shrink-0 cursor-pointer rounded-full p-0.5 transition-colors ${
                        currentScopedConfig.autoSyncToFinances
                          ? 'nb-fill-accent'
                          : 'bg-[#D1D1D6] dark:bg-[#3A3A44]'
                      }`}
                    >
                      <span
                        className={`block h-5 w-5 rounded-full bg-white shadow transition-transform ${
                          currentScopedConfig.autoSyncToFinances ? 'translate-x-5' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-3 p-3.5 sm:px-4">
                    <div className="min-w-0">
                      <p className="truncate text-[12px] font-semibold text-[#111113] dark:text-[#F4F4F6]">
                        Inclure au bilan global
                      </p>
                      <p className="truncate text-[10.5px] text-[#7A7A85] dark:text-[#8E8E98]">
                        Consolidation multi-services
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={currentScopedConfig.includeInGlobalFinances}
                      onClick={() =>
                        updateScopedSettings(scope, {
                          includeInGlobalFinances: !currentScopedConfig.includeInGlobalFinances,
                        })
                      }
                      className={`h-6 w-11 shrink-0 cursor-pointer rounded-full p-0.5 transition-colors ${
                        currentScopedConfig.includeInGlobalFinances
                          ? 'nb-fill-accent'
                          : 'bg-[#D1D1D6] dark:bg-[#3A3A44]'
                      }`}
                    >
                      <span
                        className={`block h-5 w-5 rounded-full bg-white shadow transition-transform ${
                          currentScopedConfig.includeInGlobalFinances
                            ? 'translate-x-5'
                            : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>
                </div>
              </section>

              {/* Unified Charts Band */}
              <div className="grid grid-cols-1 divide-y divide-black/[0.07] overflow-hidden rounded-md border border-black/[0.07] bg-white dark:divide-white/[0.08] dark:border-white/[0.08] dark:bg-[#121216] lg:grid-cols-12 lg:divide-x lg:divide-y-0">
                <section className="p-4 sm:p-5 lg:col-span-7">
                  <div className="mb-3 flex items-center justify-between">
                    <div>
                      <h2 className="text-[13.5px] font-semibold tracking-[-0.01em] text-[#111113] dark:text-[#F4F4F6]">
                        Flux financiers (6 mois)
                      </h2>
                      <p className="text-[11px] text-[#7A7A85] dark:text-[#8E8E98]">
                        Périmètre : {currentScopeMeta.shortLabel}
                      </p>
                    </div>
                    <span className="nb-text-accent text-[11px] font-semibold tabular-nums">
                      Net {formatCurrency(periodStats.net, currency)}
                    </span>
                  </div>
                  <GroupedBarChart
                    data={monthlyCashflow}
                    primaryLabel="Entrées"
                    secondaryLabel="Sorties"
                    primaryColorClass="bg-[#059669]"
                    secondaryColorClass="nb-fill-accent"
                    primaryDotClass="bg-[#059669]"
                    secondaryDotClass="nb-fill-accent"
                    formatValue={(v) => formatCurrency(v, currency)}
                    formatShort={(v) => formatShortNumber(v, currency)}
                  />
                </section>

                <section className="space-y-3 p-4 sm:p-5 lg:col-span-5">
                  <div className="flex items-center justify-between">
                    <div>
                      <h2 className="text-[13.5px] font-semibold tracking-[-0.01em] text-[#111113] dark:text-[#F4F4F6]">
                        Répartition des comptes
                      </h2>
                      <p className="text-[11px] text-[#7A7A85] dark:text-[#8E8E98]">
                        Soldes disponibles par portefeuille
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSection('portefeuilles')}
                      className="nb-text-accent cursor-pointer text-[11.5px] font-semibold hover:underline"
                    >
                      Gérer
                    </button>
                  </div>
                  <BreakdownDonutChart
                    segments={walletDonutSegments}
                    centerLabel="Trésorerie"
                    formatValue={(v) => formatCurrency(v, currency)}
                  />
                  <HorizontalBarList items={walletBarItems} />
                </section>
              </div>

              {/* Contextual Service Integrations */}
              {(scope === 'stock' || scope === 'global') && (
                <section className="space-y-3 rounded-md border border-black/[0.07] bg-white p-4 dark:border-white/[0.08] dark:bg-[#121216] sm:p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <Package className="nb-text-accent h-4 w-4 shrink-0" strokeWidth={1.75} />
                      <div>
                        <h3 className="text-[13px] font-semibold tracking-[-0.01em] text-[#111113] dark:text-[#F4F4F6]">
                          Factures Stock à comptabiliser
                        </h3>
                        <p className="text-[11px] text-[#7A7A85] dark:text-[#8E8E98]">
                          Affectation vers le portefeuille{' '}
                          {wallets.find((w) => w.id === servicePrefs.stock.defaultWalletId)?.name ||
                            wallets[0]?.name ||
                            'principal'}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      {pendingStockInvoices.length > 0 && (
                        <button
                          type="button"
                          onClick={() => void handleSyncAllInvoices()}
                          disabled={Boolean(syncingInvoiceId)}
                          className="nb-btn-accent h-8 cursor-pointer rounded-md px-3 text-[12px] font-semibold disabled:opacity-60"
                        >
                          Tout comptabiliser ({pendingStockInvoices.length})
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => navigateToApp('/stock')}
                        className="h-8 cursor-pointer rounded-md border border-black/[0.08] bg-[#F7F7F9] px-3 text-[12px] font-semibold text-[#111113] dark:border-white/[0.09] dark:bg-[#18181D] dark:text-[#F4F4F6]"
                      >
                        Ouvrir Stock
                      </button>
                    </div>
                  </div>

                  {pendingStockInvoices.length === 0 ? (
                    <div className="flex items-center gap-2 border-t border-black/[0.06] pt-3 text-[12px] text-[#6E6E77] dark:border-white/[0.07] dark:text-[#9898A3]">
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-[#059669]" strokeWidth={1.75} />
                      <span>Toutes les factures Stock éligibles sont déjà synchronisées avec Finances.</span>
                    </div>
                  ) : (
                    <div className="divide-y divide-black/[0.06] border-t border-black/[0.07] dark:divide-white/[0.07] dark:border-white/[0.08]">
                      {pendingStockInvoices.slice(0, 6).map((inv) => (
                        <div
                          key={inv.id}
                          className="py-2.5 flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <p className="text-[12.5px] font-semibold text-[#111113] dark:text-[#F4F4F6] truncate">
                              {inv.invoiceNumber} · {inv.partyName}
                            </p>
                            <p className="text-[11px] text-[#7A7A85] dark:text-[#8E8E98]">
                              {inv.issueDate} · {inv.invoiceType === 'sale' ? 'Vente' : inv.invoiceType === 'credit_note' ? 'Avoir' : 'Achat'}
                            </p>
                          </div>
                          <div className="flex items-center gap-2.5 shrink-0">
                            <span className="text-[12.5px] font-bold tabular-nums text-[#111113] dark:text-[#F4F4F6]">
                              {formatCurrency(inv.total, currency)}
                            </span>
                            <button
                              type="button"
                              disabled={syncingInvoiceId === inv.id}
                              onClick={() => void handleSyncSingleInvoice(inv)}
                              className="h-8 px-2.5 rounded-lg nb-btn-accent text-[11.5px] font-semibold disabled:opacity-60 cursor-pointer"
                            >
                              {syncingInvoiceId === inv.id ? '...' : 'Comptabiliser'}
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              )}

              {(scope === 'agences' || scope === 'global') && (
                <section className="bg-white dark:bg-[#141418] rounded-lg p-4 shadow-[0_1px_2px_rgba(0,0,0,0.03)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="h-9 w-9 rounded-lg nb-bg-accent-soft nb-text-accent flex items-center justify-center shrink-0">
                      <Building2 className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <h3 className="text-[13.5px] font-semibold text-[#111113] dark:text-[#F4F4F6]">
                        Espaces collaboratifs Agences Drive
                      </h3>
                      <p className="text-[11.5px] text-[#7A7A85] dark:text-[#8E8E98] truncate">
                        {servicePrefs.agences.agencyIsolatePersonal
                          ? 'Isolation active : les budgets d’agence restent séparés des soldes personnels.'
                          : 'Budgets d’agence connectés à la trésorerie consolidée.'}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => navigateToApp('/agences')}
                      className="h-8 px-3 rounded-lg nb-btn-accent text-[12px] font-semibold cursor-pointer"
                    >
                      Ouvrir Agences
                    </button>
                  </div>
                </section>
              )}

              {(scope === 'budget' || scope === 'global') && (
                <section className="bg-white dark:bg-[#141418] rounded-lg p-4 shadow-[0_1px_2px_rgba(0,0,0,0.03)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="h-9 w-9 rounded-lg nb-bg-accent-soft nb-text-accent flex items-center justify-center shrink-0">
                      <Repeat className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <h3 className="text-[13.5px] font-semibold text-[#111113] dark:text-[#F4F4F6]">
                        Suivi Budget & Récurrences ({activeRecurringCount} actives)
                      </h3>
                      <p className="text-[11.5px] text-[#7A7A85] dark:text-[#8E8E98] truncate">
                        {scopedBudgetAlerts.length > 0
                          ? `${scopedBudgetAlerts.length} catégorie(s) ont atteint ${currentScopedConfig.alertThresholdPct}% de leur plafond.`
                          : 'Tous les plafonds budgétaires respectent votre seuil configuré.'}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={handleRunRecurringNow}
                      className="h-8 px-3 rounded-lg bg-[#F5F5F7] dark:bg-[#1C1C22] text-[12px] font-semibold text-[#111113] dark:text-[#F4F4F6] cursor-pointer"
                    >
                      Exécuter récurrences
                    </button>
                    <button
                      type="button"
                      onClick={() => navigateToApp('/budget')}
                      className="h-8 px-3 rounded-lg nb-btn-accent text-[12px] font-semibold cursor-pointer"
                    >
                      Ouvrir Budget
                    </button>
                  </div>
                </section>
              )}
            </div>
            )
          ) : (
            <FinancesView
              controlledTab={section}
              onTabChange={(tab) => setSection(tab)}
              hideHeader
              hideSubTabBar
              currency={currency}
              expenses={expenses}
              wallets={wallets}
              budgets={budgets}
              savingsGoal={savingsGoal}
              recurringRules={recurringRules}
              customCategories={customCategories}
              onBack={() => setSection('dashboard')}
              onSaveWallet={handleSaveWallet}
              onDeleteWallet={handleDeleteWallet}
              onSaveBudgets={handleSaveBudgets}
              onSaveSavingsGoal={handleSaveSavingsGoal}
              onSaveRecurring={handleSaveRecurring}
              onDeleteRecurring={handleDeleteRecurring}
              onRunRecurringNow={handleRunRecurringNow}
              onSaveCustomCategory={handleSaveCustomCategory}
              onDeleteCustomCategory={handleDeleteCustomCategory}
              onQuickAddInWallet={() => navigateToApp('/budget')}
            />
          )}
        </main>
      </div>

      {/* Mobile Bottom Bar — 5 Slots */}
      <nav
        aria-label="Navigation Finances"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-30 min-h-16 bg-white/95 dark:bg-[#141418]/95 backdrop-blur-xl shadow-[0_-4px_24px_rgba(0,0,0,0.06)] dark:shadow-[0_-4px_24px_rgba(0,0,0,0.45)] pb-[max(env(safe-area-inset-bottom),6px)]"
      >
        <div className="h-full max-w-lg mx-auto px-2 pt-1.5 grid grid-cols-5 items-center">
          {(
            [
              { id: 'dashboard', label: 'Aperçu', icon: LayoutDashboard },
              { id: 'portefeuilles', label: 'Comptes', icon: Wallet },
              { id: 'budgets', label: 'Budgets', icon: Target },
              { id: 'recurrences', label: 'Récurrences', icon: Repeat },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-label={item.label}
                title={item.label}
                onClick={() => setSection(item.id)}
                className={`flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-lg transition-colors cursor-pointer ${
                  active
                    ? 'nb-text-accent'
                    : 'text-[#6E6E77] dark:text-[#9898A3]'
                }`}
              >
                <span
                  className={`flex h-7 items-center justify-center rounded-lg px-3 transition-colors ${
                    active ? 'nb-btn-accent shadow-xs' : ''
                  }`}
                >
                  <Icon className="h-[18px] w-[18px]" strokeWidth={active ? 2.25 : 1.75} />
                </span>
                <span className="max-w-full truncate text-[10.5px] font-semibold leading-none tracking-tight">
                  {item.label}
                </span>
              </button>
            );
          })}

          <button
            type="button"
            aria-label="Menu"
            title="Plus"
            onClick={() => setMoreMenuOpen(true)}
            className={`flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-lg transition-colors cursor-pointer ${
              section === 'categories' || moreMenuOpen
                ? 'nb-text-accent'
                : 'text-[#6E6E77] dark:text-[#9898A3]'
            }`}
          >
            <span
              className={`flex h-7 items-center justify-center rounded-lg px-3 transition-colors ${
                section === 'categories' ? 'nb-btn-accent shadow-xs' : ''
              }`}
            >
              <MoreHorizontal className="h-[18px] w-[18px]" strokeWidth={2} />
            </span>
            <span className="text-[10.5px] font-semibold leading-none tracking-tight">Plus</span>
          </button>
        </div>
      </nav>

      {/* Plus Bottom Sheet */}
      <BottomSheetModal
        open={moreMenuOpen}
        onClose={() => setMoreMenuOpen(false)}
        title="Vos espaces Finances"
      >
        <div className="space-y-4">
          <div className="space-y-1.5">
            <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#7A7A85] dark:text-[#8E8E98]">
              Rubriques
            </p>
            <button
              type="button"
              onClick={() => {
                setSection('categories');
                setMoreMenuOpen(false);
              }}
              className="w-full flex items-center justify-between px-3.5 py-3 rounded-lg bg-[#F5F5F7] dark:bg-[#1C1C22] text-[13.5px] font-semibold text-[#111113] dark:text-[#F4F4F6] cursor-pointer"
            >
              <span className="flex items-center gap-3">
                <Tag className="h-4 w-4 nb-text-accent" />
                <span>Catégories personnalisées</span>
              </span>
              <span className="font-mono text-[11px] font-semibold tabular-nums nb-text-accent">
                {customCategories.length}
              </span>
            </button>
          </div>

          <div className="space-y-1.5">
            <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#7A7A85] dark:text-[#8E8E98]">
              Affecter Finances à un service
            </p>
            <div className="grid grid-cols-2 gap-2">
              {ASSIGNABLE_SCOPES.map((itemScope) => {
                const meta = MICROSERVICE_SCOPE_META.find((m) => m.id === itemScope)!;
                const active = scope === itemScope;
                return (
                  <button
                    key={itemScope}
                    type="button"
                    onClick={() => {
                      setScope(itemScope);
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

          {returnTo && (
            <div className="space-y-1.5">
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
                  <span>Retour au service source</span>
                </span>
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          )}

          <div className="pt-2 border-t border-[#ECECF1] dark:border-[#23232A] flex items-center gap-2">
            <div className="flex-1">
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
            </div>
            <button
              type="button"
              onClick={() => void toggleTheme()}
              className="h-10 px-3 rounded-lg bg-[#F5F5F7] dark:bg-[#1C1C22] flex items-center gap-2 text-[12.5px] font-semibold text-[#111113] dark:text-[#F4F4F6] cursor-pointer"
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
                className="h-10 w-10 rounded-lg bg-[#F5F5F7] dark:bg-[#1C1C22] flex items-center justify-center text-[#111113] dark:text-[#F4F4F6] cursor-pointer"
              >
                <Lock className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      </BottomSheetModal>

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
