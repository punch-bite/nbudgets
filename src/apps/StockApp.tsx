import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  BellPlus,
  Building2,
  CheckCircle2,
  ChevronRight,
  ClipboardList,
  FileText,
  Landmark,
  Layers,
  LayoutDashboard,
  LayoutGrid,
  Lock,
  Moon,
  MoreHorizontal,
  Package,
  Plus,
  RefreshCw,
  ScanBarcode,
  Sun,
  TrendingUp,
  Truck,
  Users,
} from 'lucide-react';
import { APP_VERSION } from '../../shared/version';
import { navigateBack, navigateToApp } from '../components/AppSwitcher';
import { BottomSheetModal } from '../components/BottomSheetModal';
import { useSecurity } from '../components/SecurityProvider';
import { UserGravatarDropdown } from '../components/UserGravatarDropdown';
import {
  BreakdownDonutChart,
  GroupedBarChart,
  HorizontalBarList,
  TrendAreaChart,
} from '../components/MicroserviceCharts';
import { StockLogo } from '../components/MicroserviceLogos';
import { StockStatusFilter, StockSubTab, StockView } from '../components/StockView';
import { StockDashboardWireframe } from '../components/Wireframe';
import {
  StockClient,
  StockCompanyProfile,
  StockInvoice,
  StockItem,
  StockMovement,
  StockSummary,
  StockSupplier,
  fetchStockData,
  fetchStockExtendedData,
} from '../services/stockClient';
import {
  CURRENCIES,
  CurrencyCode,
  ExpenseCategory,
  PaymentMethod,
  ReminderFrequency,
  WalletAccount,
} from '../types/expense';
import {
  formatCurrency,
  formatShortNumber,
  getCurrentTimeString,
  getTodayKey,
  MONTH_SHORT_FR,
} from '../utils/format';
import {
  initLocalHiveDb,
  putExpenseLocal,
  putReminderLocal,
} from '../utils/hiveDb';
import { stableHash } from '../utils/idempotency';
import {
  buildFinancesPath,
  useUnifiedPrefs,
} from '../utils/unifiedTheme';

type StockAppSection = 'dashboard' | StockSubTab;
type StockPeriod = '30d' | '3m' | '6m' | 'all';
type StockChartMode = 'movements' | 'billing';

const PERIOD_LABELS: Record<StockPeriod, string> = {
  '30d': '30 jours',
  '3m': '3 mois',
  '6m': '6 mois',
  all: 'Tout',
};

const NEUTRAL_STOCK_DONUT = ['#64748B', '#94A3B8', '#CBD5E1'];

const INVOICE_TYPE_LABEL: Record<StockInvoice['invoiceType'], string> = {
  sale: 'Vente',
  purchase: 'Achat',
  quote: 'Devis',
  delivery: 'Livraison',
  credit_note: 'Avoir',
};

const INVOICE_STATUS_TEXT_COLOR: Record<StockInvoice['status'], string> = {
  brouillon: 'text-[#78716C] dark:text-[#A8A29E]',
  envoyee: 'text-[#B45309] dark:text-[#FBBF24]',
  payee: 'text-[#0F766E] dark:text-[#2DD4BF]',
  annulee: 'text-[#BE123C] dark:text-[#FDA4AF]',
};

const INVOICE_STATUS_LABEL: Record<StockInvoice['status'], string> = {
  brouillon: 'Brouillon',
  envoyee: 'Envoyée',
  payee: 'Payée',
  annulee: 'Annulée',
};

function getStockStatus(item: StockItem): 'ok' | 'low' | 'out' {
  if (item.quantity <= 0) return 'out';
  if (item.minThreshold > 0 && item.quantity <= item.minThreshold) return 'low';
  return 'ok';
}

function monthKeyOf(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

export function StockApp() {
  const { hasSecurity, lockApp } = useSecurity();
  const [section, setSection] = useState<StockAppSection>('dashboard');
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [period, setPeriod] = useState<StockPeriod>('6m');
  const [chartMode, setChartMode] = useState<StockChartMode>('movements');
  const [trendMode, setTrendMode] = useState<StockChartMode>('billing');

  const {
    theme,
    currency,
    servicePrefs,
    accentPalette,
    toggleTheme,
    changeCurrency,
  } = useUnifiedPrefs();
  const [wallets, setWallets] = useState<WalletAccount[]>([]);
  const [toast, setToast] = useState<string | null>(null);

  const [items, setItems] = useState<StockItem[]>([]);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [summary, setSummary] = useState<StockSummary>({
    totalItems: 0,
    totalUnits: 0,
    totalValue: 0,
    lowStockCount: 0,
    outOfStockCount: 0,
  });
  const [clients, setClients] = useState<StockClient[]>([]);
  const [suppliers, setSuppliers] = useState<StockSupplier[]>([]);
  const [invoices, setInvoices] = useState<StockInvoice[]>([]);
  const [company, setCompany] = useState<StockCompanyProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [feedTab, setFeedTab] = useState<'movements' | 'documents'>('movements');
  const [catalogueFilter, setCatalogueFilter] = useState<StockStatusFilter>('all');
  const [triggerAction, setTriggerAction] = useState<{
    type: 'new-item' | 'scan' | 'new-invoice';
    nonce: number;
  } | null>(null);

  const actionLocksRef = useRef<Set<string>>(new Set());

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => {
      setToast((prev) => (prev === message ? null : prev));
    }, 3200);
  }, []);

  const loadLocalContext = useCallback(async () => {
    try {
      const db = await initLocalHiveDb();
      setWallets(db.wallets);
    } catch {
      // keep cached defaults
    }
  }, []);

  const loadStockOverview = useCallback(async () => {
    setLoading(true);
    try {
      const [data, ext] = await Promise.all([fetchStockData(), fetchStockExtendedData()]);
      setItems(data.items);
      setMovements(data.movements);
      setSummary(data.summary);
      setClients(ext.clients);
      setSuppliers(ext.suppliers);
      setInvoices(ext.invoices);
      setCompany(ext.company);
    } finally {
      setLoading(false);
      setHasLoaded(true);
    }
  }, []);

  const handleStockDataChanged = useCallback(() => {
    void loadStockOverview();
  }, [loadStockOverview]);

  useEffect(() => {
    void loadLocalContext();
    void loadStockOverview();
  }, [loadLocalContext, loadStockOverview]);

  const handleToggleTheme = () => {
    void toggleTheme();
  };

  const handleCurrencyChange = (next: CurrencyCode) => {
    void changeCurrency(next);
  };

  const handleRecordFinanceEntry = useCallback(
    async ({ invoice, walletId }: { invoice: StockInvoice; walletId: string }) => {
      const lockKey = `finance-inv-${invoice.id}`;
      if (actionLocksRef.current.has(lockKey)) return;
      actionLocksRef.current.add(lockKey);
      try {
        const db = await initLocalHiveDb();
        const expenseId = `stock-inv-${invoice.id}`;
        if (db.expenses.some((e) => e.id === expenseId)) {
          showToast(`${invoice.invoiceNumber} est déjà dans vos finances.`);
          return;
        }
        const resolvedWalletId =
          walletId || servicePrefs.stock.defaultWalletId || db.wallets[0]?.id || '';
        const wallet = db.wallets.find((w) => w.id === resolvedWalletId);
        const paymentMethod =
          wallet?.kind === 'cash'
            ? PaymentMethod.Especes
            : wallet?.kind === 'mobile_money'
              ? PaymentMethod.MobileMoney
              : PaymentMethod.Virement;
        const entryType = invoice.invoiceType === 'sale' ? 'income' : 'expense';
        const label =
          invoice.invoiceType === 'sale'
            ? `Vente ${invoice.invoiceNumber} · ${invoice.partyName}`
            : invoice.invoiceType === 'credit_note'
              ? `Avoir ${invoice.invoiceNumber} · ${invoice.partyName}`
              : `Achat ${invoice.invoiceNumber} · ${invoice.partyName}`;
        await putExpenseLocal({
          id: expenseId,
          type: entryType,
          amount: invoice.total,
          label,
          category: ExpenseCategory.Achats,
          paymentMethod,
          walletId: resolvedWalletId,
          date: invoice.issueDate || getTodayKey(),
          time: getCurrentTimeString(),
          note: `Ajouté depuis Stock & Facturation (${invoice.invoiceNumber})`,
          createdAt: Date.now(),
        });
        showToast(`${invoice.invoiceNumber} a bien été ajouté à vos finances.`);
      } finally {
        actionLocksRef.current.delete(lockKey);
      }
    },
    [servicePrefs.stock.defaultWalletId, showToast]
  );

  const handleCreateRestockReminder = useCallback(
    async (criticalItems: StockItem[]) => {
      if (criticalItems.length === 0) return;
      const today = getTodayKey();
      const signature = stableHash(
        criticalItems
          .map((i) => `${i.id}:${i.quantity}`)
          .sort()
          .join('|')
      );
      const reminderId = `stock-restock-${today}-${signature}`;
      if (actionLocksRef.current.has(reminderId)) return;
      actionLocksRef.current.add(reminderId);
      try {
        const db = await initLocalHiveDb();
        if (db.reminders.some((r) => r.id === reminderId)) {
          showToast('Vous avez déjà ce rappel pour aujourd’hui.');
          return;
        }
        const names = criticalItems
          .slice(0, 3)
          .map((i) => i.name)
          .join(', ');
        const extra = criticalItems.length > 3 ? ` +${criticalItems.length - 3}` : '';
        const estimatedTotal = Math.round(
          criticalItems.reduce(
            (sum, i) => sum + Math.max(1, i.minThreshold - i.quantity + 1) * i.unitPrice,
            0
          )
        );
        await putReminderLocal({
          id: reminderId,
          title: `Commander : ${names}${extra}`,
          category: ExpenseCategory.Achats,
          paymentMethod: PaymentMethod.Virement,
          estimatedAmount: estimatedTotal > 0 ? estimatedTotal : undefined,
          time: '09:00',
          frequency: ReminderFrequency.Unique,
          date: today,
          enabled: true,
          note: `${criticalItems.length} article${criticalItems.length > 1 ? 's' : ''} à recommander.`,
          createdAt: Date.now(),
        });
        showToast('C’est noté ! Le rappel vous attend dans Finances.');
      } finally {
        actionLocksRef.current.delete(reminderId);
      }
    },
    [showToast]
  );

  const openModuleWithAction = (
    target: StockSubTab,
    action?: 'new-item' | 'scan' | 'new-invoice',
    filter?: StockStatusFilter
  ) => {
    if (filter) setCatalogueFilter(filter);
    setSection(target);
    if (action) {
      setTriggerAction({ type: action, nonce: Date.now() });
    }
  };

  const analytics = useMemo(() => {
    const now = new Date();
    const cutoffMs =
      period === '30d'
        ? now.getTime() - 30 * 86_400_000
        : period === '3m'
          ? new Date(now.getFullYear(), now.getMonth() - 2, 1).getTime()
          : period === '6m'
            ? new Date(now.getFullYear(), now.getMonth() - 5, 1).getTime()
            : 0;

    const inPeriodInvoice = (inv: StockInvoice) => {
      if (period === 'all') return true;
      const ts = inv.issueDate ? Date.parse(inv.issueDate) : inv.createdAt;
      return !Number.isNaN(ts) && ts >= cutoffMs;
    };

    const inPeriodMov = (mov: StockMovement) => period === 'all' || mov.createdAt >= cutoffMs;

    const scopedInvoices = invoices.filter(inPeriodInvoice);
    const scopedMovements = movements.filter(inPeriodMov);

    const activeSales = scopedInvoices
      .filter((i) => i.invoiceType === 'sale' && i.status !== 'annulee')
      .reduce((sum, i) => sum + i.total, 0);
    const creditNotes = scopedInvoices
      .filter((i) => i.invoiceType === 'credit_note' && i.status !== 'annulee')
      .reduce((sum, i) => sum + i.total, 0);
    const purchases = scopedInvoices
      .filter((i) => i.invoiceType === 'purchase' && i.status !== 'annulee')
      .reduce((sum, i) => sum + i.total, 0);
    const unsyncedCount = invoices.filter(
      (i) =>
        (i.invoiceType === 'sale' ||
          i.invoiceType === 'purchase' ||
          i.invoiceType === 'credit_note') &&
        i.status !== 'annulee' &&
        !i.financeSynced
    ).length;

    const okCount = items.filter((i) => getStockStatus(i) === 'ok').length;
    const lowCount = summary.lowStockCount;
    const outCount = summary.outOfStockCount;
    const totalItems = Math.max(1, items.length);

    // Monthly buckets (6 or 12 depending on period)
    const bucketCount = period === '3m' ? 3 : period === 'all' ? 12 : 6;
    const buckets: { key: string; label: string; fullLabel: string }[] = [];
    for (let i = bucketCount - 1; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      buckets.push({
        key: monthKeyOf(d),
        label: MONTH_SHORT_FR[d.getMonth()],
        fullLabel: `${MONTH_SHORT_FR[d.getMonth()]} ${d.getFullYear()}`,
      });
    }

    const movMap = new Map<string, { inQty: number; outQty: number }>();
    const billMap = new Map<string, { sales: number; purchases: number }>();
    for (const b of buckets) {
      movMap.set(b.key, { inQty: 0, outQty: 0 });
      billMap.set(b.key, { sales: 0, purchases: 0 });
    }

    for (const m of movements) {
      const mk = monthKeyOf(new Date(m.createdAt));
      const row = movMap.get(mk);
      if (!row) continue;
      if (m.type === 'in') row.inQty += m.quantity;
      else if (m.type === 'out') row.outQty += m.quantity;
    }

    for (const inv of invoices) {
      if (inv.status === 'annulee') continue;
      const mk = (inv.issueDate || '').slice(0, 7) || monthKeyOf(new Date(inv.createdAt));
      const row = billMap.get(mk);
      if (!row) continue;
      if (inv.invoiceType === 'sale') row.sales += inv.total;
      else if (inv.invoiceType === 'credit_note') row.sales = Math.max(0, row.sales - inv.total);
      else if (inv.invoiceType === 'purchase') row.purchases += inv.total;
    }

    const movementSeries = buckets.map((b) => {
      const v = movMap.get(b.key) ?? { inQty: 0, outQty: 0 };
      return {
        key: b.key,
        label: b.label,
        fullLabel: b.fullLabel,
        primary: v.inQty,
        secondary: v.outQty,
      };
    });

    const billingSeries = buckets.map((b) => {
      const v = billMap.get(b.key) ?? { sales: 0, purchases: 0 };
      return {
        key: b.key,
        label: b.label,
        fullLabel: b.fullLabel,
        primary: v.sales,
        secondary: v.purchases,
      };
    });

    const netBillingTrend = buckets.map((b) => {
      const v = billMap.get(b.key) ?? { sales: 0, purchases: 0 };
      return {
        key: b.key,
        label: b.label,
        fullLabel: b.fullLabel,
        value: Math.round((v.sales - v.purchases) * 100) / 100,
      };
    });

    const netStockTrend = buckets.map((b) => {
      const v = movMap.get(b.key) ?? { inQty: 0, outQty: 0 };
      return {
        key: b.key,
        label: b.label,
        fullLabel: b.fullLabel,
        value: v.inQty - v.outQty,
      };
    });

    const stockHealthDonut = [
      {
        id: 'ok',
        label: 'En rayon',
        value: okCount,
        color: '#059669',
        sublabel: 'Niveau normal',
      },
      {
        id: 'low',
        label: 'Bientôt vide',
        value: lowCount,
        color: '#D97706',
        sublabel: 'Sous le seuil minimum',
      },
      {
        id: 'out',
        label: 'Épuisé',
        value: outCount,
        color: '#BE123C',
        sublabel: 'Rupture de stock',
      },
    ];

    // Donut: inventory value by category
    const catValueMap = new Map<string, number>();
    for (const item of items) {
      const val = Math.max(0, item.quantity * item.unitPrice);
      const cat = item.category || 'Général';
      catValueMap.set(cat, (catValueMap.get(cat) ?? 0) + val);
    }
    const stockDonutPalette = [
      accentPalette.primary,
      accentPalette.secondary,
      accentPalette.bright,
      ...NEUTRAL_STOCK_DONUT,
    ];
    const sortedCats = Array.from(catValueMap.entries()).sort((a, b) => b[1] - a[1]);
    const otherCatsVal = sortedCats.slice(5).reduce((sum, [, v]) => sum + v, 0);
    const categoryDonut = [
      ...sortedCats.slice(0, 5).map(([cat, value], idx) => ({
        id: cat,
        label: cat,
        value,
        color: stockDonutPalette[idx % stockDonutPalette.length],
      })),
      ...(otherCatsVal > 0
        ? [
            {
              id: 'autres',
              label: 'Autres',
              value: otherCatsVal,
              color: stockDonutPalette[5 % stockDonutPalette.length],
            },
          ]
        : []),
    ];

    // Commercial pipeline by document type / status
    const sumBy = (pred: (inv: StockInvoice) => boolean) => {
      const list = scopedInvoices.filter(pred);
      return { count: list.length, total: list.reduce((s, i) => s + i.total, 0) };
    };
    const pipeQuotes = sumBy((i) => i.invoiceType === 'quote' && i.status !== 'annulee');
    const pipeDelivery = sumBy((i) => i.invoiceType === 'delivery' && i.status !== 'annulee');
    const pipeSent = sumBy((i) => i.invoiceType === 'sale' && i.status === 'envoyee');
    const pipePaid = sumBy((i) => i.invoiceType === 'sale' && i.status === 'payee');
    const pipeCredit = sumBy((i) => i.invoiceType === 'credit_note' && i.status !== 'annulee');
    const maxPipe = Math.max(
      pipeQuotes.total,
      pipeDelivery.total,
      pipeSent.total,
      pipePaid.total,
      pipeCredit.total,
      1
    );

    const pipelineBars = [
      {
        id: 'quotes',
        label: 'Devis en cours',
        sublabel: `${pipeQuotes.count} document${pipeQuotes.count > 1 ? 's' : ''}`,
        value: pipeQuotes.total,
        displayValue: formatCurrency(pipeQuotes.total, currency),
        pct: Math.round((pipeQuotes.total / maxPipe) * 100),
        barClass: 'bg-[#78716C] dark:bg-[#A8A29E]',
      },
      {
        id: 'delivery',
        label: 'Bons de livraison',
        sublabel: `${pipeDelivery.count} document${pipeDelivery.count > 1 ? 's' : ''}`,
        value: pipeDelivery.total,
        displayValue: formatCurrency(pipeDelivery.total, currency),
        pct: Math.round((pipeDelivery.total / maxPipe) * 100),
        barClass: 'bg-[#D97706] dark:bg-[#FBBF24]',
      },
      {
        id: 'sent',
        label: 'Factures envoyées',
        sublabel: `${pipeSent.count} en attente de règlement`,
        value: pipeSent.total,
        displayValue: formatCurrency(pipeSent.total, currency),
        pct: Math.round((pipeSent.total / maxPipe) * 100),
        barClass: 'bg-[#B45309] dark:bg-[#F59E0B]',
      },
      {
        id: 'paid',
        label: 'Factures payées',
        sublabel: `${pipePaid.count} encaissée${pipePaid.count > 1 ? 's' : ''}`,
        value: pipePaid.total,
        displayValue: formatCurrency(pipePaid.total, currency),
        pct: Math.round((pipePaid.total / maxPipe) * 100),
        barClass: 'bg-[#0F766E] dark:bg-[#2DD4BF]',
      },
      ...(pipeCredit.count > 0
        ? [
            {
              id: 'credit',
              label: 'Avoirs émis',
              sublabel: `${pipeCredit.count} document${pipeCredit.count > 1 ? 's' : ''}`,
              value: pipeCredit.total,
              displayValue: formatCurrency(pipeCredit.total, currency),
              pct: Math.round((pipeCredit.total / maxPipe) * 100),
              barClass: 'bg-[#BE123C] dark:bg-[#FB7185]',
            },
          ]
        : []),
    ];

    // Top Clients by net sales
    const clientMap = new Map<string, { total: number; count: number }>();
    for (const inv of scopedInvoices) {
      if (inv.status === 'annulee') continue;
      if (inv.invoiceType !== 'sale' && inv.invoiceType !== 'credit_note') continue;
      const name = inv.partyName?.trim() || 'Client non précisé';
      const cur = clientMap.get(name) ?? { total: 0, count: 0 };
      cur.total += inv.invoiceType === 'sale' ? inv.total : -inv.total;
      cur.count += 1;
      clientMap.set(name, cur);
    }
    const sortedClients = Array.from(clientMap.entries())
      .filter(([, v]) => v.total > 0)
      .sort((a, b) => b[1].total - a[1].total)
      .slice(0, 5);
    const maxClient = Math.max(...sortedClients.map(([, v]) => v.total), 1);
    const topClientBars = sortedClients.map(([name, v]) => ({
      id: name,
      label: name,
      sublabel: `${v.count} document${v.count > 1 ? 's' : ''}`,
      value: v.total,
      displayValue: formatCurrency(v.total, currency),
      pct: Math.round((v.total / maxClient) * 100),
      barClass: 'bg-[#059669] dark:bg-[#34D399]',
    }));

    // Top Suppliers by purchase volume or linked item value
    const supplierMap = new Map<string, { total: number; count: number; mode: 'achat' | 'stock' }>();
    for (const inv of scopedInvoices) {
      if (inv.status === 'annulee' || inv.invoiceType !== 'purchase') continue;
      const name = inv.partyName?.trim() || 'Fournisseur non précisé';
      const cur = supplierMap.get(name) ?? { total: 0, count: 0, mode: 'achat' };
      cur.total += inv.total;
      cur.count += 1;
      supplierMap.set(name, cur);
    }
    if (supplierMap.size === 0) {
      for (const item of items) {
        if (!item.supplier?.trim()) continue;
        const name = item.supplier.trim();
        const cur = supplierMap.get(name) ?? { total: 0, count: 0, mode: 'stock' };
        cur.total += Math.max(0, item.quantity * item.unitPrice);
        cur.count += 1;
        supplierMap.set(name, cur);
      }
    }
    const sortedSuppliers = Array.from(supplierMap.entries())
      .filter(([, v]) => v.total > 0)
      .sort((a, b) => b[1].total - a[1].total)
      .slice(0, 5);
    const maxSupplier = Math.max(...sortedSuppliers.map(([, v]) => v.total), 1);
    const topSupplierBars = sortedSuppliers.map(([name, v]) => ({
      id: name,
      label: name,
      sublabel:
        v.mode === 'achat'
          ? `${v.count} facture${v.count > 1 ? 's' : ''} d’achat`
          : `${v.count} article${v.count > 1 ? 's' : ''} en stock`,
      value: v.total,
      displayValue: formatCurrency(v.total, currency),
      pct: Math.round((v.total / maxSupplier) * 100),
      barClass: 'nb-fill-accent',
    }));

    return {
      netRevenue: activeSales - creditNotes,
      purchases,
      netProfit: activeSales - creditNotes - purchases,
      unsyncedCount,
      okCount,
      lowCount,
      outCount,
      okPct: items.length > 0 ? Math.round((okCount / totalItems) * 100) : 0,
      lowPct: items.length > 0 ? Math.round((lowCount / totalItems) * 100) : 0,
      outPct: items.length > 0 ? Math.round((outCount / totalItems) * 100) : 0,
      scopedMovementsCount: scopedMovements.length,
      movementSeries,
      billingSeries,
      netBillingTrend,
      netStockTrend,
      stockHealthDonut,
      categoryDonut,
      pipelineBars,
      topClientBars,
      topSupplierBars,
    };
  }, [accentPalette, currency, invoices, items, movements, period, summary.lowStockCount, summary.outOfStockCount]);

  const criticalItems = useMemo(
    () =>
      items
        .filter((i) => getStockStatus(i) !== 'ok')
        .sort((a, b) => a.quantity - b.quantity),
    [items]
  );

  const navItems: {
    id: StockAppSection;
    label: string;
    icon: typeof Package;
    badge?: number;
  }[] = [
    { id: 'dashboard', label: 'Tableau de bord', icon: LayoutDashboard },
    { id: 'catalogue', label: 'Articles', icon: Package, badge: items.length || undefined },
    {
      id: 'mouvements',
      label: 'Entrées & sorties',
      icon: ClipboardList,
      badge: movements.length || undefined,
    },
    { id: 'clients', label: 'Clients', icon: Users, badge: clients.length || undefined },
    {
      id: 'fournisseurs',
      label: 'Fournisseurs',
      icon: Truck,
      badge: suppliers.length || undefined,
    },
    {
      id: 'factures',
      label: 'Factures',
      icon: FileText,
      badge: invoices.length || undefined,
    },
    { id: 'entreprise', label: 'Mon entreprise', icon: Building2 },
  ];

  const sectionTitle =
    section === 'dashboard'
      ? 'Aperçu du stock'
      : navItems.find((n) => n.id === section)?.label ?? 'Stock';

  return (
    <div className="min-h-dvh w-full overflow-x-clip bg-[#F2F2F5] text-[#111113] transition-colors duration-150 dark:bg-[#0C0C0E] dark:text-[#F4F4F5] lg:flex">
      {/* Desktop Sidebar — Budget Noir Unified Surface */}
      <aside className="no-print hidden lg:sticky lg:top-0 lg:flex lg:h-dvh lg:w-60 lg:shrink-0 lg:flex-col lg:bg-white/90 lg:backdrop-blur-md dark:lg:bg-[#141418]">
        <div className="flex min-h-16 min-w-0 items-center gap-2.5 px-5 py-2.5">
          <StockLogo size={28} />
          <div className="min-w-0 flex-1 leading-tight">
            <div
              title={company?.companyName || 'N Stock'}
              className="truncate font-[var(--font-display)] text-[14px] font-bold tracking-[-0.03em]"
            >
              {company?.companyName || (
                <>
                  <span>N</span>
                  <span className="ml-1 font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
                    Stock
                  </span>
                </>
              )}
            </div>
            <div className="text-[10px] font-medium text-[#8E8E96] tabular-nums dark:text-[#71717A]">
              Version {APP_VERSION}
            </div>
          </div>
        </div>

        <div className="mx-4 border-t border-black/[0.06] dark:border-white/[0.06]" />

        <nav className="flex-1 space-y-3.5 overflow-y-auto px-3 py-3" aria-label="Menu Stock">
          {(
            [
              {
                group: 'Essentiel',
                items: navItems.filter((n) => n.id === 'dashboard'),
              },
              {
                group: 'Inventaire',
                items: navItems.filter((n) => n.id === 'catalogue' || n.id === 'mouvements'),
              },
              {
                group: 'Ventes & achats',
                items: navItems.filter(
                  (n) => n.id === 'clients' || n.id === 'fournisseurs' || n.id === 'factures'
                ),
              },
              {
                group: 'Entreprise',
                items: navItems.filter((n) => n.id === 'entreprise'),
              },
            ] as const
          ).map((block) => (
            <div key={block.group} className="space-y-1">
              <p className="px-3 text-[11px] font-semibold text-[#8E8E96] dark:text-[#71717A]">
                {block.group}
              </p>
              {block.items.map((item) => {
                const Icon = item.icon;
                const active = section === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      if (item.id === 'catalogue') setCatalogueFilter('all');
                      setSection(item.id);
                    }}
                    className={`nb-nav-item nb-ring-accent flex h-10 w-full min-w-0 items-center justify-between gap-2 rounded-md px-3.5 text-[12.5px] font-medium transition-colors focus-visible:outline-none ${
                      active
                        ? 'nb-btn-accent'
                        : 'text-[#62626B] hover:bg-[#F2F2F5] hover:text-[#111113] dark:text-[#A1A1AA] dark:hover:bg-[#1E1E24] dark:hover:text-[#F4F4F5]'
                    }`}
                  >
                    <span className="inline-flex min-w-0 items-center gap-3">
                      <Icon className="h-4 w-4 shrink-0" strokeWidth={active ? 2.2 : 1.9} />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {item.badge !== undefined && (
                      <span
                        className={`shrink-0 font-mono text-[10.5px] tabular-nums ${
                          active ? 'opacity-85' : 'text-[#8E8E96] dark:text-[#71717A]'
                        }`}
                      >
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          ))}

          <div className="space-y-1">
            <p className="px-3 text-[11px] font-semibold text-[#8E8E96] dark:text-[#71717A]">
              Raccourcis
            </p>
            <button
              type="button"
              onClick={() => navigateToApp(buildFinancesPath('stock', '/stock'))}
              className="nb-nav-item flex h-10 w-full min-w-0 items-center justify-between gap-2 rounded-md px-3.5 text-[12.5px] font-medium text-[#62626B] transition-colors hover:bg-[#F2F2F5] hover:text-[#111113] dark:text-[#A1A1AA] dark:hover:bg-[#1E1E24] dark:hover:text-[#F4F4F5]"
            >
              <span className="inline-flex min-w-0 items-center gap-3">
                <Landmark className="h-4 w-4 shrink-0" strokeWidth={1.9} />
                <span className="truncate">Finances du stock</span>
              </span>
              <ChevronRight className="h-3.5 w-3.5 shrink-0 opacity-50" />
            </button>
          </div>
        </nav>

        {/* Quiet sidebar stock valuation */}
        <div className="mx-3 mb-2 rounded-lg bg-[#F7F7FA] p-3 dark:bg-[#1A1A20]">
          <div className="text-[10.5px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
            Valeur totale en stock
          </div>
          <div className="mt-0.5 truncate font-mono text-[14px] font-bold tabular-nums">
            {formatCurrency(summary.totalValue, currency)}
          </div>
          <div className="mt-0.5 flex items-center gap-1.5 text-[10.5px] text-[#8E8E96] tabular-nums dark:text-[#71717A]">
            <span>{summary.totalUnits.toLocaleString('fr-FR')} pièces</span>
            <span>·</span>
            <span
              className={
                criticalItems.length > 0
                  ? 'nb-stock-alert-badge inline-flex items-center rounded bg-[#FFF1F2] px-1.5 py-0.5 font-semibold text-[#DC2626] dark:bg-[#4C0519]/45 dark:text-[#FB7185]'
                  : ''
              }
            >
              {criticalItems.length} alerte{criticalItems.length > 1 ? 's' : ''}
            </span>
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
          <div className="flex min-w-0 items-center gap-1.5">
            <select
              value={currency}
              onChange={(e) => handleCurrencyChange(e.target.value as CurrencyCode)}
              aria-label="Devise"
              className="nb-ring-accent h-10 min-w-0 flex-1 rounded-md bg-[#F2F2F5] px-2.5 text-[12px] font-medium text-[#111113] focus:outline-none dark:bg-[#1C1C22] dark:text-[#F4F4F5]"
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
              aria-label={theme === 'dark' ? 'Passer en mode clair' : 'Passer en mode sombre'}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-[#F2F2F5] text-[#6E6E77] transition-colors hover:text-[#111113] dark:bg-[#1C1C22] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
          {hasSecurity && (
            <button
              type="button"
              onClick={lockApp}
              className="flex h-9 w-full items-center justify-center gap-1.5 rounded-md bg-[#F2F2F5] text-[11.5px] font-medium text-[#6E6E77] transition-colors hover:text-[#111113] dark:bg-[#1C1C22] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]"
            >
              <Lock className="h-3.5 w-3.5" />
              <span>Verrouiller</span>
            </button>
          )}
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Unified Top Header (Mobile & Desktop) */}
        <header className="no-print sticky top-0 z-30 border-b border-black/[0.06] bg-[#F2F2F5]/90 pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] pt-[env(safe-area-inset-top)] backdrop-blur-md dark:border-white/[0.07] dark:bg-[#0C0C0E]/90">
          <div className="mx-auto flex h-[56px] max-w-[1440px] items-center justify-between gap-3 px-4 sm:px-6 lg:h-16 lg:px-8">
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="shrink-0 lg:hidden">
                <StockLogo size={28} />
              </div>
              <div className="min-w-0 leading-none">
                <div className="truncate font-[var(--font-display)] text-[17px] font-bold tracking-[-0.02em] text-[#111113] dark:text-[#F4F4F5] lg:text-[20px]">
                  {company?.companyName || 'Stock'}
                </div>
                <div className="mt-0.5 text-[10px] font-medium text-[#8E8E96] tabular-nums dark:text-[#71717A] lg:hidden">
                  Version {APP_VERSION}
                </div>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={() => navigateBack('/services')}
                aria-label="Retour"
                title="Retour"
                className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full bg-white text-[#52525B] shadow-[0_1px_2px_rgba(0,0,0,0.05)] transition-colors hover:text-[#111113] dark:bg-[#1A1A20] dark:text-[#A1A1AA] dark:shadow-none dark:hover:text-[#F4F4F5]"
              >
                <ArrowLeft className="h-[18px] w-[18px]" strokeWidth={2} />
              </button>
              <button
                type="button"
                onClick={() => void loadStockOverview()}
                aria-label="Actualiser"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white text-[#52525B] shadow-[0_1px_2px_rgba(0,0,0,0.05)] transition-colors hover:text-[#111113] dark:bg-[#1A1A20] dark:text-[#A1A1AA] dark:shadow-none dark:hover:text-[#F4F4F5]"
              >
                <RefreshCw className={`h-[16px] w-[16px] ${loading ? 'animate-spin' : ''}`} />
              </button>
              <UserGravatarDropdown currentPath="/stock" settingsTarget="stock" />
            </div>
          </div>
        </header>

        <main className="mx-auto w-full min-w-0 max-w-[1440px] flex-1 overflow-x-clip py-4 pb-[calc(5.5rem+env(safe-area-inset-bottom))] pl-[calc(1rem+env(safe-area-inset-left))] pr-[calc(1rem+env(safe-area-inset-right))] sm:py-5 sm:pl-[calc(1.5rem+env(safe-area-inset-left))] sm:pr-[calc(1.5rem+env(safe-area-inset-right))] lg:px-8 lg:py-6 lg:pb-10">
          {section === 'dashboard' ? (
            loading && !hasLoaded ? (
              <StockDashboardWireframe />
            ) : (
            <div className="nb-page-enter min-w-0 space-y-4">
              {/* Clean Title Row */}
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <p className="nb-text-accent hidden truncate text-[11px] font-medium sm:block">
                    {company?.companyName ? `${company.companyName} · ` : 'N Stock · '}Vos articles et ventes
                  </p>
                  <h1 className="mt-0.5 break-words font-[var(--font-display)] text-[19px] font-bold tracking-[-0.03em] [text-wrap:balance] sm:text-[22px]">
                    Votre stock
                  </h1>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    onClick={() => openModuleWithAction('catalogue', 'scan')}
                    aria-label="Scanner un article"
                    title="Scanner"
                    className="inline-flex h-9 w-9 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-md border border-black/[0.08] bg-white text-[12px] font-medium transition-colors hover:bg-[#F7F7F9] dark:border-white/[0.09] dark:bg-[#121216] dark:hover:bg-[#18181D] sm:w-auto sm:px-3"
                  >
                    <ScanBarcode className="nb-text-accent h-4 w-4 shrink-0 sm:h-3.5 sm:w-3.5" strokeWidth={1.75} />
                    <span className="hidden sm:inline">Scanner</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openModuleWithAction('catalogue', 'new-item')}
                    aria-label="Ajouter un article"
                    title="Ajouter"
                    className="nb-btn-accent inline-flex h-9 w-9 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-md text-[12px] font-semibold transition-colors sm:w-auto sm:px-3.5"
                  >
                    <Plus className="h-4 w-4 shrink-0 sm:h-3.5 sm:w-3.5" strokeWidth={2} />
                    <span className="hidden sm:inline">Ajouter</span>
                  </button>
                </div>
              </div>

              {/* Signature Theme-Adapted Flat Dark Hero Band */}
              <section className="nb-card-enter nb-stagger-1 relative overflow-hidden rounded-md border border-white/[0.08] bg-[linear-gradient(160deg,#16161B_0%,#0E0E12_100%)] text-white">
                {/* Ambient radial theme glow */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -top-24 -right-24 h-72 w-72 rounded-full opacity-15"
                  style={{
                    background:
                      'radial-gradient(circle at 92% 8%, var(--nb-accent) 0%, transparent 58%)',
                  }}
                />

                {/* Focal Metric Row */}
                <div className="relative flex flex-col gap-5 px-5 py-5 sm:px-6 sm:py-6 lg:flex-row lg:items-end lg:justify-between">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-[11.5px] font-medium text-white/55">
                      <span className="whitespace-nowrap">Valeur du stock</span>
                      <span className="whitespace-nowrap text-[11px] text-white/40 tabular-nums">
                        · {summary.totalUnits.toLocaleString('fr-FR')} pièces
                      </span>
                    </div>

                    <div
                      title={formatCurrency(summary.totalValue, currency)}
                      style={{ color: 'var(--nb-accent-bright)' }}
                      className="nb-text-reveal-delay mt-2 truncate whitespace-nowrap font-mono text-[28px] font-bold leading-none tracking-[-0.04em] tabular-nums sm:text-[36px] lg:text-[40px]"
                    >
                      {formatCurrency(summary.totalValue, currency)}
                    </div>

                    {items.length > 0 && (
                      <div className="mt-3 max-w-md">
                        <div className="flex h-[3px] w-full overflow-hidden rounded-full bg-white/10">
                          {analytics.okPct > 0 && (
                            <div
                              className="h-full transition-all duration-300"
                              style={{
                                width: `${analytics.okPct}%`,
                                backgroundColor: 'var(--nb-accent-bright)',
                              }}
                            />
                          )}
                          {analytics.lowPct > 0 && (
                            <div
                              className="h-full bg-[#FBBF24] transition-all duration-300"
                              style={{ width: `${analytics.lowPct}%` }}
                            />
                          )}
                          {analytics.outPct > 0 && (
                            <div
                              className="h-full bg-[#FB7185] transition-all duration-300"
                              style={{ width: `${analytics.outPct}%` }}
                            />
                          )}
                        </div>
                      </div>
                    )}

                    <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11.5px]">
                      <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-white/70 tabular-nums">
                        <CheckCircle2 className="h-3.5 w-3.5 text-white/45" strokeWidth={1.6} />
                        <span>En rayon</span>
                        <strong
                          className="font-mono font-semibold"
                          style={{ color: 'var(--nb-accent-bright)' }}
                        >
                          {analytics.okPct}%
                        </strong>
                      </span>
                      <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-white/70 tabular-nums">
                        <Users className="h-3.5 w-3.5 text-white/45" strokeWidth={1.6} />
                        <span>Clients</span>
                        <strong className="font-mono font-semibold text-white">
                          {clients.length}
                        </strong>
                      </span>
                      <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-white/70 tabular-nums">
                        <Truck className="h-3.5 w-3.5 text-white/45" strokeWidth={1.6} />
                        <span>Fournisseurs</span>
                        <strong className="font-mono font-semibold text-white">
                          {suppliers.length}
                        </strong>
                      </span>
                      {analytics.unsyncedCount > 0 && (
                        <span className="whitespace-nowrap font-mono text-[11px] font-medium text-[#FBBF24] tabular-nums">
                          {analytics.unsyncedCount} à synchroniser
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Period Switcher */}
                  <div
                    role="tablist"
                    aria-label="Période d’analyse"
                    className="inline-flex w-full shrink-0 items-center justify-between gap-0.5 rounded-md border border-white/[0.08] bg-white/[0.04] p-0.5 sm:w-auto lg:justify-start"
                  >
                    {(['30d', '3m', '6m', 'all'] as StockPeriod[]).map((p) => {
                      const active = period === p;
                      return (
                        <button
                          key={p}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          onClick={() => setPeriod(p)}
                          className={`h-7 flex-1 whitespace-nowrap rounded px-2.5 text-[11px] font-semibold transition-colors sm:flex-none sm:px-3 ${
                            active
                              ? 'bg-white text-[#111113]'
                              : 'text-white/60 hover:text-white'
                          }`}
                        >
                          {PERIOD_LABELS[p]}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Bottom Hairline-Divided 4-Column Metric Strip */}
                <div
                  className="relative grid grid-cols-2 divide-x divide-y divide-white/[0.08] border-t border-white/[0.08] sm:grid-cols-4 sm:divide-y-0"
                  role="group"
                  aria-label="Indicateurs clés du stock"
                >
                  <button
                    type="button"
                    onClick={() => setSection('factures')}
                    className="flex min-w-0 flex-col items-start px-4 py-3 text-left transition-colors hover:bg-white/[0.04] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-white sm:px-5 sm:py-3.5"
                  >
                    <span className="flex items-center gap-1.5 whitespace-nowrap text-[10.5px] font-medium text-white/50 sm:text-[11px]">
                      <TrendingUp className="h-3.5 w-3.5 shrink-0" strokeWidth={1.6} />
                      <span>CA net</span>
                    </span>
                    <span
                      title={formatCurrency(analytics.netRevenue, currency)}
                      className="mt-1 w-full truncate whitespace-nowrap font-mono text-[13.5px] font-semibold tracking-tight text-[#34D399] tabular-nums sm:text-[15.5px]"
                    >
                      {formatCurrency(analytics.netRevenue, currency, true)}
                    </span>
                    <span className="mt-0.5 w-full truncate text-[10px] text-white/40 tabular-nums">
                      {PERIOD_LABELS[period]}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setSection('factures')}
                    className="flex min-w-0 flex-col items-start px-4 py-3 text-left transition-colors hover:bg-white/[0.04] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-white sm:px-5 sm:py-3.5"
                  >
                    <span className="flex items-center gap-1.5 whitespace-nowrap text-[10.5px] font-medium text-white/50 sm:text-[11px]">
                      <ArrowDownLeft className="h-3.5 w-3.5 shrink-0" strokeWidth={1.6} />
                      <span>Achats</span>
                    </span>
                    <span
                      title={formatCurrency(analytics.purchases, currency)}
                      className="mt-1 w-full truncate whitespace-nowrap font-mono text-[13.5px] font-semibold tracking-tight text-white tabular-nums sm:text-[15.5px]"
                    >
                      {formatCurrency(analytics.purchases, currency, true)}
                    </span>
                    <span className="mt-0.5 w-full truncate text-[10px] text-white/40 tabular-nums">
                      Marge {formatCurrency(analytics.netProfit, currency, true)}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => openModuleWithAction('catalogue', undefined, 'all')}
                    className="flex min-w-0 flex-col items-start px-4 py-3 text-left transition-colors hover:bg-white/[0.04] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-white sm:px-5 sm:py-3.5"
                  >
                    <span className="flex items-center gap-1.5 whitespace-nowrap text-[10.5px] font-medium text-white/50 sm:text-[11px]">
                      <Package className="h-3.5 w-3.5 shrink-0" strokeWidth={1.6} />
                      <span>Articles</span>
                    </span>
                    <span className="mt-1 w-full truncate whitespace-nowrap font-mono text-[13.5px] font-semibold tracking-tight text-white tabular-nums sm:text-[15.5px]">
                      {summary.totalItems}
                    </span>
                    <span className="mt-0.5 w-full truncate text-[10px] text-white/40 tabular-nums">
                      {analytics.scopedMovementsCount}{' '}
                      {analytics.scopedMovementsCount > 1 ? 'mouvements' : 'mouvement'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      openModuleWithAction(
                        'catalogue',
                        undefined,
                        summary.outOfStockCount > 0 ? 'out' : 'low'
                      )
                    }
                    className={`flex min-w-0 flex-col items-start px-4 py-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-white sm:px-5 sm:py-3.5 ${
                      criticalItems.length > 0
                        ? 'bg-[#BE123C]/15 hover:bg-[#BE123C]/25'
                        : 'hover:bg-white/[0.04]'
                    }`}
                  >
                    <span
                      className={`flex items-center gap-1.5 whitespace-nowrap text-[10.5px] font-medium sm:text-[11px] ${
                        criticalItems.length > 0 ? 'text-[#FDA4AF]' : 'text-white/50'
                      }`}
                    >
                      <span
                        className={`inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full ${
                          criticalItems.length > 0 ? 'nb-stock-alert-ring text-[#FB7185]' : ''
                        }`}
                      >
                        <AlertTriangle
                          className={`h-3.5 w-3.5 shrink-0 ${
                            criticalItems.length > 0 ? 'nb-stock-alert-icon' : ''
                          }`}
                          strokeWidth={1.6}
                        />
                      </span>
                      <span>À recommander</span>
                    </span>
                    <span
                      className={`mt-1 flex items-center gap-2 font-mono text-[13.5px] font-semibold tracking-tight tabular-nums sm:text-[15.5px] ${
                        criticalItems.length > 0 ? 'text-[#FECDD3]' : 'text-white'
                      }`}
                    >
                      <span>{criticalItems.length}</span>
                      {criticalItems.length > 0 && (
                        <span className="nb-stock-alert-badge rounded border border-[#FB7185]/35 bg-[#BE123C]/35 px-1.5 py-0.5 font-sans text-[9.5px] font-semibold text-[#FECDD3]">
                          Alerte
                        </span>
                      )}
                    </span>
                    <span className="mt-0.5 w-full truncate text-[10px] text-white/50 tabular-nums">
                      {summary.outOfStockCount} épuisé{summary.outOfStockCount > 1 ? 's' : ''} ·{' '}
                      {summary.lowStockCount} bas
                    </span>
                  </button>
                </div>
              </section>

              {/* Unified Primary Charts Band */}
              <div className="nb-card-enter grid grid-cols-1 divide-y divide-black/[0.07] overflow-hidden rounded-md border border-black/[0.07] bg-white dark:divide-white/[0.08] dark:border-white/[0.08] dark:bg-[#121216] xl:grid-cols-12 xl:divide-x xl:divide-y-0">
                <section className="flex min-w-0 flex-col p-4 sm:p-5 xl:col-span-7">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <h2 className="font-[var(--font-display)] text-[13.5px] font-semibold tracking-[-0.01em]">
                        {chartMode === 'movements'
                          ? 'Mouvements mensuels'
                          : 'Ventes et achats facturés'}
                      </h2>
                      <p className="text-[11px] text-[#6E6E77] dark:text-[#A1A1AA]">
                        {chartMode === 'movements'
                          ? 'Volumes entrés et sortis par mois'
                          : 'Chiffre d’affaires et achats mensuels'}
                      </p>
                    </div>
                    <div
                      role="tablist"
                      aria-label="Série du graphique en barres"
                      className="inline-flex rounded-md border border-black/[0.07] bg-[#F7F7F9] p-0.5 dark:border-white/[0.08] dark:bg-[#0A0A0D]"
                    >
                      <button
                        type="button"
                        role="tab"
                        aria-selected={chartMode === 'movements'}
                        onClick={() => setChartMode('movements')}
                        className={`h-7 whitespace-nowrap rounded px-2.5 text-[11px] font-semibold transition-colors ${
                          chartMode === 'movements'
                            ? 'nb-text-accent bg-white dark:bg-[#1B1B22]'
                            : 'text-[#6E6E77] dark:text-[#A1A1AA]'
                        }`}
                      >
                        Mouvements
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={chartMode === 'billing'}
                        onClick={() => setChartMode('billing')}
                        className={`h-7 whitespace-nowrap rounded px-2.5 text-[11px] font-semibold transition-colors ${
                          chartMode === 'billing'
                            ? 'nb-text-accent bg-white dark:bg-[#1B1B22]'
                            : 'text-[#6E6E77] dark:text-[#A1A1AA]'
                        }`}
                      >
                        Facturation
                      </button>
                    </div>
                  </div>
                  <div className="flex-1">
                    {chartMode === 'movements' ? (
                      <GroupedBarChart
                        data={analytics.movementSeries}
                        primaryLabel="Entrées"
                        secondaryLabel="Sorties"
                        primaryColorClass="nb-fill-accent"
                        secondaryColorClass="bg-[#111113]/25 dark:bg-white/25"
                        primaryDotClass="nb-fill-accent"
                        secondaryDotClass="bg-[#111113]/35 dark:bg-white/35"
                        formatValue={(v) => `${v.toLocaleString('fr-FR')} u.`}
                        emptyText="Enregistrez une entrée ou sortie pour afficher le graphique."
                      />
                    ) : (
                      <GroupedBarChart
                        data={analytics.billingSeries}
                        primaryLabel="Ventes"
                        secondaryLabel="Achats"
                        primaryColorClass="nb-fill-accent"
                        secondaryColorClass="bg-[#111113]/25 dark:bg-white/25"
                        primaryDotClass="nb-fill-accent"
                        secondaryDotClass="bg-[#111113]/35 dark:bg-white/35"
                        formatValue={(v) => formatCurrency(v, currency)}
                        formatShort={(v) => formatShortNumber(v, currency)}
                        emptyText="Créez une facture de vente ou d’achat pour suivre l’évolution."
                      />
                    )}
                  </div>
                </section>

                <section className="flex min-w-0 flex-col p-4 sm:p-5 xl:col-span-5">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <h2 className="font-[var(--font-display)] text-[13.5px] font-semibold tracking-[-0.01em]">
                        {trendMode === 'billing' ? 'Solde net mensuel' : 'Variation nette du stock'}
                      </h2>
                      <p className="text-[11px] text-[#6E6E77] dark:text-[#A1A1AA]">
                        {trendMode === 'billing'
                          ? 'Écart entre ventes et achats'
                          : 'Différence entre entrées et sorties'}
                      </p>
                    </div>
                    <div
                      role="tablist"
                      aria-label="Série de la courbe nette"
                      className="inline-flex rounded-md border border-black/[0.07] bg-[#F7F7F9] p-0.5 dark:border-white/[0.08] dark:bg-[#0A0A0D]"
                    >
                      <button
                        type="button"
                        role="tab"
                        aria-selected={trendMode === 'billing'}
                        onClick={() => setTrendMode('billing')}
                        className={`h-7 whitespace-nowrap rounded px-2.5 text-[11px] font-semibold transition-colors ${
                          trendMode === 'billing'
                            ? 'nb-text-accent bg-white dark:bg-[#1B1B22]'
                            : 'text-[#6E6E77] dark:text-[#A1A1AA]'
                        }`}
                      >
                        Factures
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={trendMode === 'movements'}
                        onClick={() => setTrendMode('movements')}
                        className={`h-7 whitespace-nowrap rounded px-2.5 text-[11px] font-semibold transition-colors ${
                          trendMode === 'movements'
                            ? 'nb-text-accent bg-white dark:bg-[#1B1B22]'
                            : 'text-[#6E6E77] dark:text-[#A1A1AA]'
                        }`}
                      >
                        Stock
                      </button>
                    </div>
                  </div>
                  <div className="flex flex-1 items-center">
                    {trendMode === 'billing' ? (
                      <TrendAreaChart
                        data={analytics.netBillingTrend}
                        strokeColor={accentPalette.primary}
                        fillId="stock-net-billing-grad"
                        fillColor={accentPalette.primary}
                        formatValue={(v) => formatCurrency(v, currency, true)}
                        emptyText="Créez des ventes ou achats pour suivre le solde net."
                      />
                    ) : (
                      <TrendAreaChart
                        data={analytics.netStockTrend}
                        strokeColor={accentPalette.primary}
                        fillId="stock-net-mov-grad"
                        fillColor={accentPalette.primary}
                        formatValue={(v) => `${v.toLocaleString('fr-FR')} u.`}
                        emptyText="Enregistrez des mouvements pour visualiser la tendance."
                      />
                    )}
                  </div>
                </section>
              </div>

              {/* Unboxed Dual Donut Row directly on canvas */}
              <div className="grid grid-cols-1 divide-y divide-black/[0.07] border-t border-black/[0.07] pt-1 dark:divide-white/[0.08] dark:border-white/[0.08] lg:grid-cols-2 lg:divide-x lg:divide-y-0">
                <section className="flex min-w-0 flex-col py-4 lg:pr-6">
                  <div className="mb-3">
                    <h2 className="font-[var(--font-display)] text-[13.5px] font-semibold tracking-[-0.01em]">
                      Valeur par catégorie
                    </h2>
                    <p className="text-[11px] text-[#6E6E77] dark:text-[#A1A1AA]">
                      Ce que vaut chaque catégorie en stock
                    </p>
                  </div>
                  <div className="flex w-full flex-1 items-center justify-center">
                    <BreakdownDonutChart
                      segments={analytics.categoryDonut}
                      formatValue={(v) => formatCurrency(v, currency, true)}
                      centerLabel="Stock total"
                      emptyText="Ajoutez des articles valorisés pour voir la répartition."
                    />
                  </div>
                </section>

                <section className="flex min-w-0 flex-col py-4 lg:pl-6">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <h2 className="font-[var(--font-display)] text-[13.5px] font-semibold tracking-[-0.01em]">
                        Santé du stock
                      </h2>
                      <p className="text-[11px] text-[#6E6E77] dark:text-[#A1A1AA]">
                        Disponibilité de vos articles par niveau d’alerte
                      </p>
                    </div>
                    {criticalItems.length > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          openModuleWithAction(
                            'catalogue',
                            undefined,
                            summary.outOfStockCount > 0 ? 'out' : 'low'
                          )
                        }
                        className="nb-text-accent inline-flex shrink-0 items-center gap-1 text-[11.5px] font-semibold transition-opacity hover:opacity-75"
                      >
                        Voir les alertes
                        <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
                      </button>
                    )}
                  </div>
                  <div className="flex w-full flex-1 items-center justify-center">
                    <BreakdownDonutChart
                      segments={analytics.stockHealthDonut}
                      formatValue={(v) => `${v} art.`}
                      centerLabel="Articles"
                      emptyText="Ajoutez des articles pour suivre la santé du stock."
                    />
                  </div>
                </section>
              </div>

              {/* Unified 3-Column Rankings Band */}
              <div className="nb-card-enter grid grid-cols-1 divide-y divide-black/[0.07] overflow-hidden rounded-md border border-black/[0.07] bg-white dark:divide-white/[0.08] dark:border-white/[0.08] dark:bg-[#121216] lg:grid-cols-3 lg:divide-x lg:divide-y-0">
                <section className="flex min-w-0 flex-col">
                  <div className="border-b border-black/[0.07] px-4 py-3 dark:border-white/[0.08]">
                    <h2 className="font-[var(--font-display)] text-[13px] font-semibold tracking-[-0.01em]">
                      Suivi des documents
                    </h2>
                    <p className="text-[11px] text-[#6E6E77] dark:text-[#A1A1AA]">
                      Devis, livraisons et règlements ({PERIOD_LABELS[period]})
                    </p>
                  </div>
                  <div className="flex-1 p-4">
                    <HorizontalBarList
                      items={analytics.pipelineBars}
                      trackClass="bg-[#EFEFF2] dark:bg-[#1E1E24]"
                      emptyText="Aucun document émis sur cette période."
                    />
                  </div>
                </section>

                <section className="flex min-w-0 flex-col">
                  <div className="border-b border-black/[0.07] px-4 py-3 dark:border-white/[0.08]">
                    <h2 className="font-[var(--font-display)] text-[13px] font-semibold tracking-[-0.01em]">
                      Principaux clients
                    </h2>
                    <p className="text-[11px] text-[#6E6E77] dark:text-[#A1A1AA]">
                      Classement par chiffre d’affaires net
                    </p>
                  </div>
                  <div className="flex-1 p-4">
                    <HorizontalBarList
                      items={analytics.topClientBars}
                      trackClass="bg-[#EFEFF2] dark:bg-[#1E1E24]"
                      emptyText="Aucune vente client enregistrée sur cette période."
                    />
                  </div>
                </section>

                <section className="flex min-w-0 flex-col">
                  <div className="border-b border-black/[0.07] px-4 py-3 dark:border-white/[0.08]">
                    <h2 className="font-[var(--font-display)] text-[13px] font-semibold tracking-[-0.01em]">
                      Principaux fournisseurs
                    </h2>
                    <p className="text-[11px] text-[#6E6E77] dark:text-[#A1A1AA]">
                      Par volume d’achats ou valeur en rayon
                    </p>
                  </div>
                  <div className="flex-1 p-4">
                    <HorizontalBarList
                      items={analytics.topSupplierBars}
                      trackClass="bg-[#EFEFF2] dark:bg-[#1E1E24]"
                      emptyText="Associez des fournisseurs à vos articles ou achats."
                    />
                  </div>
                </section>
              </div>

              {/* Unified 2-Column Operational Band */}
              <div className="nb-card-enter grid grid-cols-1 divide-y divide-black/[0.07] overflow-hidden rounded-md border border-black/[0.07] bg-white dark:divide-white/[0.08] dark:border-white/[0.08] dark:bg-[#121216] lg:grid-cols-2 lg:divide-x lg:divide-y-0">
                {/* Critical Stock Alerts */}
                <section className="flex min-w-0 flex-col">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/[0.07] px-4 py-3 dark:border-white/[0.08]">
                    <div className="min-w-0">
                      <h2 className="font-[var(--font-display)] text-[13px] font-semibold tracking-[-0.01em]">
                        À réapprovisionner bientôt
                      </h2>
                      <p className="text-[11px] text-[#6E6E77] dark:text-[#A1A1AA]">
                        Les articles qui risquent de manquer
                      </p>
                    </div>
                    {criticalItems.length > 0 && (
                      <button
                        type="button"
                        onClick={() => void handleCreateRestockReminder(criticalItems)}
                        className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md border border-[#BE123C]/20 bg-[#FFF1F2] px-2.5 text-[11px] font-semibold text-[#BE123C] transition-colors hover:bg-[#FFE4E6] dark:border-[#FB7185]/25 dark:bg-[#4C0519]/40 dark:text-[#FDA4AF]"
                      >
                        <BellPlus className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                        <span>Me le rappeler</span>
                      </button>
                    )}
                  </div>
                  <div className="flex-1 divide-y divide-black/[0.06] dark:divide-white/[0.07]">
                    {criticalItems.length === 0 ? (
                      <div className="flex h-full flex-col items-center justify-center px-4 py-7 text-center">
                        <p className="text-[12.5px] font-medium">Tout est en ordre</p>
                        <p className="mt-1 max-w-xs text-[11.5px] text-[#6E6E77] dark:text-[#A1A1AA]">
                          Tous vos articles sont bien fournis pour le moment.
                        </p>
                      </div>
                    ) : (
                      criticalItems.slice(0, 6).map((item) => {
                        const isOut = item.quantity <= 0;
                        return (
                          <div
                            key={item.id}
                            className="flex min-h-[44px] min-w-0 items-center justify-between gap-3 px-4 py-2.5"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="truncate text-[12.5px] font-medium">{item.name}</div>
                              <div className="truncate text-[11px] text-[#8E8E96] dark:text-[#71717A]">
                                {item.sku || 'Sans code'} · Min. {item.minThreshold} {item.unit}
                              </div>
                            </div>
                            <span
                              className={`nb-stock-alert-badge inline-flex shrink-0 items-center gap-1 rounded border px-2 py-0.5 font-mono text-[10.5px] font-semibold tabular-nums ${
                                isOut
                                  ? 'border-[#DC2626]/25 bg-[#FFF1F2] text-[#BE123C] dark:border-[#FB7185]/30 dark:bg-[#4C0519]/40 dark:text-[#FB7185]'
                                  : 'border-[#D97706]/30 bg-[#FEF3C7]/80 text-[#B45309] dark:border-[#FBBF24]/30 dark:bg-[#451A03]/45 dark:text-[#FBBF24]'
                              }`}
                            >
                              <AlertTriangle className="nb-stock-alert-icon h-3 w-3 shrink-0" />
                              {isOut ? 'Épuisé' : 'Bientôt vide'} · {item.quantity} {item.unit}
                            </span>
                          </div>
                        );
                      })
                    )}
                  </div>
                  <div className="border-t border-black/[0.07] px-4 py-2.5 dark:border-white/[0.08]">
                    <button
                      type="button"
                      onClick={() =>
                        openModuleWithAction(
                          'catalogue',
                          undefined,
                          criticalItems.length > 0 ? 'low' : 'all'
                        )
                      }
                      className="nb-text-accent inline-flex items-center gap-1.5 text-[11.5px] font-semibold transition-opacity hover:opacity-75"
                    >
                      Voir tous mes articles
                      <ArrowRight className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                    </button>
                  </div>
                </section>

                {/* Recent Activity */}
                <section className="flex min-w-0 flex-col">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/[0.07] px-4 py-3 dark:border-white/[0.08]">
                    <h2 className="font-[var(--font-display)] text-[13px] font-semibold tracking-[-0.01em]">
                      Dernières nouvelles
                    </h2>
                    <div
                      role="tablist"
                      className="inline-flex rounded-md border border-black/[0.07] bg-[#F7F7F9] p-0.5 dark:border-white/[0.08] dark:bg-[#0A0A0D]"
                    >
                      <button
                        type="button"
                        role="tab"
                        aria-selected={feedTab === 'movements'}
                        onClick={() => setFeedTab('movements')}
                        className={`h-7 rounded px-2.5 text-[11px] font-semibold transition-colors ${
                          feedTab === 'movements'
                            ? 'nb-text-accent bg-white dark:bg-[#1B1B22]'
                            : 'text-[#6E6E77] dark:text-[#A1A1AA]'
                        }`}
                      >
                        Stock
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={feedTab === 'documents'}
                        onClick={() => setFeedTab('documents')}
                        className={`h-7 rounded px-2.5 text-[11px] font-semibold transition-colors ${
                          feedTab === 'documents'
                            ? 'nb-text-accent bg-white dark:bg-[#1B1B22]'
                            : 'text-[#6E6E77] dark:text-[#A1A1AA]'
                        }`}
                      >
                        Factures
                      </button>
                    </div>
                  </div>
                  <div className="flex-1 divide-y divide-black/[0.06] dark:divide-white/[0.07]">
                    {feedTab === 'movements' ? (
                      movements.length === 0 ? (
                        <div className="flex h-full flex-col items-center justify-center px-4 py-7 text-center">
                          <p className="text-[12.5px] font-medium">Rien à signaler pour l’instant</p>
                          <p className="mt-1 max-w-xs text-[11.5px] text-[#6E6E77] dark:text-[#A1A1AA]">
                            Vos entrées et sorties de stock apparaîtront ici.
                          </p>
                        </div>
                      ) : (
                        movements.slice(0, 6).map((mov) => (
                          <div
                            key={mov.id}
                            className="flex min-h-[44px] min-w-0 items-center justify-between gap-3 px-4 py-2.5"
                          >
                            <div className="flex min-w-0 flex-1 items-center gap-2.5">
                              {mov.type === 'in' ? (
                                <ArrowDownLeft className="h-3.5 w-3.5 shrink-0 text-[#059669] dark:text-[#34D399]" strokeWidth={1.75} />
                              ) : (
                                <ArrowUpRight className="nb-text-accent h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                              )}
                              <div className="min-w-0 flex-1">
                                <div className="truncate text-[12.5px] font-medium">
                                  {mov.itemName}
                                </div>
                                <div className="truncate text-[11px] text-[#8E8E96] dark:text-[#71717A]">
                                  {mov.reason || 'Mise à jour'} · {mov.previousQty} → {mov.newQty}
                                </div>
                              </div>
                            </div>
                            <span className="shrink-0 font-mono text-[12px] font-bold tabular-nums">
                              {mov.type === 'in' ? '+' : mov.type === 'out' ? '−' : '='}
                              {mov.quantity}
                            </span>
                          </div>
                        ))
                      )
                    ) : invoices.length === 0 ? (
                      <div className="flex h-full flex-col items-center justify-center px-4 py-7 text-center">
                        <p className="text-[12.5px] font-medium">Aucune facture encore</p>
                        <p className="mt-1 max-w-xs text-[11.5px] text-[#6E6E77] dark:text-[#A1A1AA]">
                          Créez votre premier devis, bon de livraison ou facture.
                        </p>
                      </div>
                    ) : (
                      invoices.slice(0, 6).map((inv) => (
                        <div
                          key={inv.id}
                          className="flex min-h-[44px] min-w-0 items-center justify-between gap-3 px-4 py-2.5"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-[12.5px] font-medium">
                              {inv.invoiceNumber}
                            </div>
                            <div className="truncate text-[11px] text-[#8E8E96] dark:text-[#71717A]">
                              <span>{INVOICE_TYPE_LABEL[inv.invoiceType]}</span>
                              <span aria-hidden="true"> · </span>
                              <span className={INVOICE_STATUS_TEXT_COLOR[inv.status]}>
                                {INVOICE_STATUS_LABEL[inv.status]}
                              </span>
                              <span aria-hidden="true"> · </span>
                              <span>{inv.partyName}</span>
                            </div>
                          </div>
                          <span
                            title={formatCurrency(inv.total, currency)}
                            className="max-w-[42%] shrink-0 truncate font-mono text-[12px] font-bold tabular-nums"
                          >
                            {formatCurrency(inv.total, currency)}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                  <div className="border-t border-black/[0.07] px-4 py-2.5 dark:border-white/[0.08]">
                    <button
                      type="button"
                      onClick={() =>
                        setSection(feedTab === 'movements' ? 'mouvements' : 'factures')
                      }
                      className="nb-text-accent inline-flex items-center gap-1.5 text-[11.5px] font-semibold transition-opacity hover:opacity-75"
                    >
                      {feedTab === 'movements'
                        ? 'Voir toutes les entrées et sorties'
                        : 'Ouvrir mes factures'}
                      <ArrowRight className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                    </button>
                  </div>
                </section>
              </div>
            </div>
            )
          ) : (
            <div className="min-w-0 space-y-4">
              <div className="no-print flex items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
                    <button
                      type="button"
                      onClick={() => setSection('dashboard')}
                      className="hover:text-[#111113] dark:hover:text-[#F4F4F5]"
                    >
                      N Stock
                    </button>
                    <span aria-hidden="true"> / </span>
                    <span>{sectionTitle}</span>
                  </div>
                  <h1 className="mt-0.5 truncate font-[var(--font-display)] text-[19px] font-bold tracking-[-0.03em] sm:text-[22px]">
                    {sectionTitle}
                  </h1>
                </div>
                {section === 'catalogue' && (
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => openModuleWithAction('catalogue', 'scan')}
                      className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg bg-white px-3 text-[12px] font-medium shadow-[0_1px_2px_rgba(0,0,0,0.03)] hover:bg-[#F7F7FA] dark:bg-[#16161A] dark:shadow-none dark:hover:bg-[#1C1C22]"
                    >
                      <ScanBarcode className="nb-text-accent h-4 w-4 shrink-0" />
                      <span className="hidden sm:inline">Scanner</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openModuleWithAction('catalogue', 'new-item')}
                      className="nb-btn-accent inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg px-3.5 text-[12px] font-semibold"
                    >
                      <Plus className="h-4 w-4 shrink-0" />
                      <span>Ajouter</span>
                    </button>
                  </div>
                )}
                {section === 'factures' && (
                  <button
                    type="button"
                    onClick={() => openModuleWithAction('factures', 'new-invoice')}
                    className="nb-btn-accent inline-flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3.5 text-[12.5px] font-semibold"
                  >
                    <Plus className="h-4 w-4 shrink-0" />
                    <span>Ajouter</span>
                  </button>
                )}
              </div>

              <StockView
                currency={currency}
                wallets={wallets}
                activeSubTab={section}
                onSubTabChange={setSection}
                hideHeader
                hideSubTabBar
                hideKpiStrip
                initialStatusFilter={catalogueFilter}
                triggerAction={triggerAction}
                onDataChanged={handleStockDataChanged}
                onBack={() => navigateToApp('/')}
                onNotify={showToast}
                onRecordFinanceEntry={(entry) => void handleRecordFinanceEntry(entry)}
                onCreateRestockReminder={(critical) => void handleCreateRestockReminder(critical)}
              />
            </div>
          )}
        </main>
      </div>

      {/* Mobile Bottom Tab Bar — Budget Noir Surface */}
      <nav
        aria-label="Navigation mobile Stock"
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
              key: 'catalogue',
              label: 'Articles',
              icon: Package,
              active: !moreMenuOpen && section === 'catalogue',
              onClick: () => {
                setMoreMenuOpen(false);
                setCatalogueFilter('all');
                setSection('catalogue');
              },
            },
            {
              key: 'scan',
              label: 'Scanner',
              icon: ScanBarcode,
              isCenter: true,
              active: false,
              onClick: () => {
                setMoreMenuOpen(false);
                openModuleWithAction('catalogue', 'scan');
              },
            },
            {
              key: 'factures',
              label: 'Factures',
              icon: FileText,
              active: !moreMenuOpen && section === 'factures',
              onClick: () => {
                setMoreMenuOpen(false);
                setSection('factures');
              },
            },
            {
              key: 'plus',
              label: 'Plus',
              icon: MoreHorizontal,
              active:
                moreMenuOpen ||
                section === 'mouvements' ||
                section === 'clients' ||
                section === 'fournisseurs' ||
                section === 'entreprise',
              onClick: () => setMoreMenuOpen((prev) => !prev),
            },
          ] as {
            key: string;
            label: string;
            icon: typeof Package;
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
              aria-label={item.label}
              title={item.label}
              aria-expanded={item.key === 'plus' ? moreMenuOpen : undefined}
              style={item.active && !item.isCenter ? { color: 'var(--nb-accent-text)' } : undefined}
              className={`nb-nav-item flex min-h-[44px] min-w-0 flex-col items-center justify-center gap-0.5 transition-colors focus-visible:outline-none ${
                item.active
                  ? 'text-[#111113] dark:text-[#F4F4F5]'
                  : 'text-[#A1A1AA] hover:text-[#111113] dark:text-[#71717A] dark:hover:text-[#F4F4F5]'
              }`}
            >
              {item.isCenter ? (
                <span className="nb-btn-accent flex h-8 w-8 items-center justify-center rounded-lg">
                  <Icon className="h-[18px] w-[18px]" strokeWidth={2.2} />
                </span>
              ) : (
                <Icon className="h-5 w-5" strokeWidth={item.active ? 2.2 : 1.8} />
              )}
              <span className={`max-w-full truncate text-[10px] font-medium leading-tight ${item.isCenter ? 'mt-0.5' : ''}`}>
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
        title="Menu"
      >
        <div className="space-y-4">
          <div className="space-y-1.5">
            <p className="px-1 text-[11px] font-semibold text-[#6E6E77] dark:text-[#A1A1AA]">
              Stock &amp; inventaire
            </p>
            <div className="overflow-hidden rounded-lg bg-[#F7F7FA] dark:bg-[#1C1C22]">
              {(
                [
                  {
                    id: 'dashboard' as StockAppSection,
                    label: 'Tableau de bord',
                    subtitle: 'Valeur du stock, alertes et ventes',
                    icon: LayoutDashboard,
                  },
                  {
                    id: 'catalogue' as StockAppSection,
                    label: 'Catalogue articles',
                    subtitle: 'Produits, codes-barres et seuils',
                    icon: Package,
                    badge: items.length > 0 ? String(items.length) : undefined,
                  },
                  {
                    id: 'mouvements' as StockAppSection,
                    label: 'Entrées & sorties',
                    subtitle: 'Réceptions, ajustements et sorties',
                    icon: ClipboardList,
                    badge: movements.length > 0 ? String(movements.length) : undefined,
                  },
                ] as {
                  id: StockAppSection;
                  label: string;
                  subtitle: string;
                  icon: typeof Package;
                  badge?: string;
                }[]
              ).map((entry, idx) => {
                const EntryIcon = entry.icon;
                const active = section === entry.id;
                return (
                  <button
                    key={entry.id}
                    type="button"
                    onClick={() => {
                      if (entry.id === 'catalogue') setCatalogueFilter('all');
                      setSection(entry.id);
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
              Ventes &amp; entreprise
            </p>
            <div className="overflow-hidden rounded-lg bg-[#F7F7FA] dark:bg-[#1C1C22]">
              {(
                [
                  {
                    id: 'clients' as StockAppSection,
                    label: 'Clients',
                    subtitle: 'Contacts et achats des clients',
                    icon: Users,
                    badge: clients.length > 0 ? String(clients.length) : undefined,
                  },
                  {
                    id: 'fournisseurs' as StockAppSection,
                    label: 'Fournisseurs',
                    subtitle: 'Partenaires et délais de livraison',
                    icon: Truck,
                    badge: suppliers.length > 0 ? String(suppliers.length) : undefined,
                  },
                  {
                    id: 'factures' as StockAppSection,
                    label: 'Factures & devis',
                    subtitle: 'Ventes, règlements et reçus PDF',
                    icon: FileText,
                    badge: invoices.length > 0 ? String(invoices.length) : undefined,
                  },
                  {
                    id: 'entreprise' as StockAppSection,
                    label: 'Mon entreprise',
                    subtitle: 'Nom, coordonnées et mentions sur facture',
                    icon: Building2,
                  },
                ] as {
                  id: StockAppSection;
                  label: string;
                  subtitle: string;
                  icon: typeof Users;
                  badge?: string;
                }[]
              ).map((entry, idx) => {
                const EntryIcon = entry.icon;
                const active = section === entry.id;
                return (
                  <button
                    key={entry.id}
                    type="button"
                    onClick={() => {
                      setSection(entry.id);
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

          <button
            type="button"
            onClick={() => {
              setMoreMenuOpen(false);
              openModuleWithAction('catalogue', 'new-item');
            }}
            className="nb-btn-accent flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg px-3 text-[12.5px] font-semibold"
          >
            <Plus className="h-4 w-4" />
            <span>Nouvel article</span>
          </button>

          <div className="space-y-2 border-t border-black/[0.06] pt-3 dark:border-white/[0.08]">
            <p className="px-1 text-[11px] font-semibold text-[#6E6E77] dark:text-[#A1A1AA]">
              Module affecté à Stock
            </p>
            <button
              type="button"
              onClick={() => {
                setMoreMenuOpen(false);
                navigateToApp(buildFinancesPath('stock', '/stock'));
              }}
              className="flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-[#F2F2F5] px-3 text-[12px] font-semibold text-[#111113] dark:bg-[#1C1C22] dark:text-[#F4F4F5]"
            >
              <Landmark className="nb-text-accent h-4 w-4 shrink-0" />
              <span className="truncate">Finances · Stock</span>
            </button>
          </div>

          <div className="space-y-2 border-t border-black/[0.06] pt-3 dark:border-white/[0.08]">
            <p className="px-1 text-[11px] font-semibold text-[#6E6E77] dark:text-[#A1A1AA]">
              Réglages rapides
            </p>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <select
                value={currency}
                onChange={(e) => handleCurrencyChange(e.target.value as CurrencyCode)}
                aria-label="Devise"
                className="h-10 min-w-0 flex-1 rounded-lg bg-[#F2F2F5] px-2.5 text-[12px] font-semibold dark:bg-[#1C1C22]"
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
                className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#F2F2F5] px-3 text-[12px] font-semibold dark:bg-[#1C1C22]"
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
                  className="inline-flex h-10 items-center justify-center rounded-lg bg-[#F2F2F5] px-3 text-[12px] font-semibold dark:bg-[#1C1C22]"
                >
                  <Lock className="h-4 w-4" />
                </button>
              )}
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
