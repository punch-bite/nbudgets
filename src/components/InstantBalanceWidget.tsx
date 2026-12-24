import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  Banknote,
  Check,
  Copy,
  CreditCard,
  Eye,
  EyeOff,
  LayoutGrid,
  Plus,
  Smartphone,
  Wallet,
} from 'lucide-react';
import {
  BudgetSettings,
  CurrencyCode,
  CustomCategory,
  DEFAULT_WALLETS,
  Expense,
  SavingsGoalSettings,
  WalletAccount,
  isIncomeEntry,
  resolveExpenseWalletId,
} from '../types/expense';
import { computeBudgetStatus, computeWalletBalances } from '../utils/finance';
import {
  MONTH_NAMES_FR,
  formatCurrency,
  formatTimeDisplay,
  getTodayKey,
  parseDateKey,
} from '../utils/format';
import { BottomSheetModal } from './BottomSheetModal';
import { CategoryIcon } from './CategoryIcon';
import { NBudgetLogo } from './NBudgetLogo';

const BALANCE_HIDDEN_KEY = 'nbudget_balance_hidden_v1';
const BALANCE_VISIBILITY_EVENT = 'nbudget:balance-visibility';

type WidgetSize = 'small' | 'medium' | 'large';
type WidgetTheme = 'auto' | 'light' | 'dark';

function readBalanceHidden(): boolean {
  try {
    return window.localStorage.getItem(BALANCE_HIDDEN_KEY) === '1';
  } catch {
    return false;
  }
}

function writeBalanceHidden(hidden: boolean): void {
  try {
    window.localStorage.setItem(BALANCE_HIDDEN_KEY, hidden ? '1' : '0');
  } catch {
    // ignore storage errors
  }
  window.dispatchEvent(new CustomEvent(BALANCE_VISIBILITY_EVENT, { detail: hidden }));
}

function getWalletIcon(kind: WalletAccount['kind']) {
  if (kind === 'cash') return Banknote;
  if (kind === 'bank') return CreditCard;
  if (kind === 'mobile_money') return Smartphone;
  return Wallet;
}

interface InstantBalanceWidgetProps {
  expenses: Expense[];
  currency: CurrencyCode;
  wallets?: WalletAccount[];
  budgets?: BudgetSettings;
  savingsGoal?: SavingsGoalSettings;
  customCategories?: CustomCategory[];
  variant?: 'dashboard' | 'compact';
  onOpenWallets?: () => void;
  onAddClick?: () => void;
}

export function InstantBalanceWidget({
  expenses,
  currency,
  wallets = DEFAULT_WALLETS,
  budgets = { byCategory: {}, updatedAt: 0 },
  savingsGoal = { updatedAt: 0 },
  customCategories = [],
  variant = 'dashboard',
  onOpenWallets,
  onAddClick,
}: InstantBalanceWidgetProps) {
  const [hidden, setHidden] = useState<boolean>(() => readBalanceHidden());
  const [previewOpen, setPreviewOpen] = useState(false);
  const [widgetSize, setWidgetSize] = useState<WidgetSize>('medium');
  const [widgetTheme, setWidgetTheme] = useState<WidgetTheme>('auto');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const onSync = (event: Event) => {
      const custom = event as CustomEvent<boolean>;
      if (typeof custom.detail === 'boolean') {
        setHidden(custom.detail);
      } else {
        setHidden(readBalanceHidden());
      }
    };
    window.addEventListener(BALANCE_VISIBILITY_EVENT, onSync);
    return () => window.removeEventListener(BALANCE_VISIBILITY_EVENT, onSync);
  }, []);

  useEffect(() => {
    if (!copied) return;
    const t = window.setTimeout(() => setCopied(false), 2000);
    return () => window.clearTimeout(t);
  }, [copied]);

  const toggleHidden = useCallback(() => {
    setHidden((prev) => {
      const next = !prev;
      writeBalanceHidden(next);
      return next;
    });
  }, []);

  const todayKey = getTodayKey();

  const stats = useMemo(() => {
    const now = new Date();
    const curYear = now.getFullYear();
    const curMonth = now.getMonth();

    const walletSummaries = computeWalletBalances(wallets, expenses);
    const instantBalance = walletSummaries.reduce((sum, w) => sum + w.balance, 0);
    const positiveSum = walletSummaries.reduce(
      (sum, w) => sum + (w.balance > 0 ? w.balance : 0),
      0
    );

    let todayExpenses = 0;
    let todayIncomes = 0;
    let monthExpenses = 0;
    let monthIncomes = 0;
    const monthEntries: Expense[] = [];
    const todayEntries: Expense[] = [];

    for (const e of expenses) {
      const income = isIncomeEntry(e);
      if (e.date === todayKey) {
        todayEntries.push(e);
        if (income) todayIncomes += e.amount;
        else todayExpenses += e.amount;
      }
      const d = parseDateKey(e.date);
      if (d.getFullYear() === curYear && d.getMonth() === curMonth) {
        monthEntries.push(e);
        if (income) monthIncomes += e.amount;
        else monthExpenses += e.amount;
      }
    }

    todayEntries.sort((a, b) => {
      const timeCmp = (b.time || '').localeCompare(a.time || '');
      if (timeCmp !== 0) return timeCmp;
      return b.createdAt - a.createdAt;
    });

    const budgetStatus = computeBudgetStatus(monthEntries, budgets, customCategories);
    const hasGlobalBudget =
      budgetStatus.globalLimit !== undefined && budgetStatus.globalLimit > 0;
    const monthRemaining = hasGlobalBudget
      ? (budgetStatus.globalLimit as number) - monthExpenses
      : monthIncomes > 0
        ? monthIncomes - monthExpenses
        : null;

    // Monthly savings goal progress (mirrors FinancesView logic)
    const targetWalletId =
      savingsGoal.targetWalletId &&
      savingsGoal.targetWalletId !== 'all' &&
      wallets.some((w) => w.id === savingsGoal.targetWalletId)
        ? savingsGoal.targetWalletId
        : undefined;
    const scopedEntries = targetWalletId
      ? monthEntries.filter((e) => resolveExpenseWalletId(e, wallets) === targetWalletId)
      : monthEntries;
    let scopedInc = 0;
    let scopedExp = 0;
    for (const e of scopedEntries) {
      if (isIncomeEntry(e)) scopedInc += e.amount;
      else scopedExp += e.amount;
    }
    const goalTarget =
      typeof savingsGoal.monthlyTarget === 'number' && savingsGoal.monthlyTarget > 0
        ? savingsGoal.monthlyTarget
        : 0;
    const goalNet = scopedInc - scopedExp;
    const goalRatio = goalTarget > 0 ? Math.max(0, goalNet / goalTarget) : 0;

    return {
      monthLabel: MONTH_NAMES_FR[curMonth],
      walletSummaries,
      instantBalance,
      positiveSum,
      todayExpenses,
      todayIncomes,
      todayNet: todayIncomes - todayExpenses,
      todayEntries,
      monthExpenses,
      monthIncomes,
      monthRemaining,
      hasGlobalBudget,
      goalTarget,
      goalNet,
      goalRatio,
    };
  }, [expenses, wallets, budgets, savingsGoal, customCategories, todayKey]);

  const maskValue = useCallback(
    (value: number, compact = false) => {
      if (hidden) return '••••••';
      return formatCurrency(value, currency, compact);
    },
    [hidden, currency]
  );

  const handleCopySnapshot = useCallback(async () => {
    const lines = [
      `N Budget · Solde instantané`,
      `Total : ${hidden ? '••••••' : formatCurrency(stats.instantBalance, currency)}`,
      `Aujourd'hui : ${hidden ? '••••' : `${stats.todayNet > 0 ? '+' : ''}${formatCurrency(stats.todayNet, currency)}`}`,
      ...stats.walletSummaries.map(
        (w) =>
          `- ${w.wallet.name} : ${hidden ? '••••' : formatCurrency(w.balance, currency)}`
      ),
    ];
    if (stats.monthRemaining !== null) {
      lines.push(
        `Reste (${stats.monthLabel}) : ${hidden ? '••••' : formatCurrency(stats.monthRemaining, currency)}`
      );
    }
    const text = lines.join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      try {
        document.execCommand('copy');
        setCopied(true);
      } finally {
        document.body.removeChild(textarea);
      }
    }
  }, [hidden, stats, currency]);

  const todayFlowColor =
    stats.todayNet > 0
      ? 'text-[#059669] dark:text-[#34D399]'
      : stats.todayNet < 0
        ? 'text-[#E11D48] dark:text-[#FB7185]'
        : 'text-[#6E6E77] dark:text-[#A1A1AA]';

  // Preview frame surface classes
  const previewIsDark =
    widgetTheme === 'dark'
      ? true
      : widgetTheme === 'light'
        ? false
        : typeof document !== 'undefined' &&
          document.documentElement.classList.contains('dark');

  const previewSurfaceClass = previewIsDark
    ? 'bg-[linear-gradient(155deg,#1C1C22_0%,#111115_100%)] text-white shadow-[0_18px_40px_-18px_rgba(0,0,0,0.65)]'
    : 'bg-white text-[#111113] shadow-[0_18px_40px_-20px_rgba(17,17,19,0.22)]';

  const previewSubCardClass = previewIsDark ? 'bg-white/[0.06]' : 'bg-[#F4F4F7]';
  const previewMutedClass = previewIsDark ? 'text-white/60' : 'text-[#6E6E77]';
  const previewStrongClass = previewIsDark ? 'text-white' : 'text-[#111113]';
  const previewTrackClass = previewIsDark ? 'bg-white/10' : 'bg-[#E5E5EA]';
  const previewFlowColor =
    stats.todayNet > 0
      ? previewIsDark
        ? 'text-[#34D399]'
        : 'text-[#059669]'
      : stats.todayNet < 0
        ? previewIsDark
          ? 'text-[#FB7185]'
          : 'text-[#E11D48]'
        : previewMutedClass;
  const previewNegativeColor = previewIsDark ? 'text-[#FB7185]' : 'text-[#E11D48]';
  const previewPositiveColor = previewIsDark ? 'text-[#34D399]' : 'text-[#059669]';
  const previewBarFillClass = previewIsDark ? 'bg-[#34D399]' : 'bg-[#059669]';

  return (
    <>
      {variant === 'compact' ? (
        <section
          aria-label="Widget solde instantané"
          className="nb-card-3d nb-card-enter nb-stagger-2 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-white px-4 py-3.5 shadow-[0_2px_12px_-6px_rgba(17,17,19,0.06)] dark:bg-[#16161A] dark:shadow-none sm:px-5"
        >
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-[#111113] text-white dark:bg-[#F4F4F5] dark:text-[#0C0C0E]">
              <Wallet className="h-[18px] w-[18px]" strokeWidth={2} />
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
                <span className="whitespace-nowrap">Solde instantané</span>
                <span aria-hidden="true" className="hidden sm:inline">
                  ·
                </span>
                <span className={`hidden whitespace-nowrap font-mono tabular-nums sm:inline ${todayFlowColor}`}>
                  {hidden
                    ? '••••'
                    : stats.todayNet === 0
                      ? '0 aujourd’hui'
                      : `${stats.todayNet > 0 ? '+' : ''}${formatCurrency(stats.todayNet, currency, true)} auj.`}
                </span>
              </div>
              <div
                className={`truncate whitespace-nowrap font-mono text-[17px] font-bold leading-tight tracking-[-0.03em] tabular-nums ${
                  stats.instantBalance < 0 && !hidden
                    ? 'text-[#E11D48] dark:text-[#FB7185]'
                    : 'text-[#111113] dark:text-[#F4F4F5]'
                }`}
              >
                {maskValue(stats.instantBalance)}
              </div>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={toggleHidden}
              aria-label={hidden ? 'Afficher les montants' : 'Masquer les montants'}
              title={hidden ? 'Afficher les montants' : 'Masquer les montants'}
              className="flex h-10 w-10 items-center justify-center rounded-md bg-[#F2F2F5] text-[#3F3F46] transition-colors hover:bg-[#E7E7EC] hover:text-[#111113] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111113] dark:bg-[#222228] dark:text-[#D4D4D8] dark:hover:bg-[#2C2C34] dark:hover:text-[#F4F4F5] dark:focus-visible:ring-[#F4F4F5]"
            >
              {hidden ? (
                <Eye className="h-4 w-4" strokeWidth={2} />
              ) : (
                <EyeOff className="h-4 w-4" strokeWidth={2} />
              )}
            </button>
            <button
              type="button"
              onClick={() => setPreviewOpen(true)}
              className="inline-flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md bg-[#F2F2F5] px-3 text-[11px] font-semibold text-[#111113] transition-colors hover:bg-[#E7E7EC] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111113] dark:bg-[#222228] dark:text-[#F4F4F5] dark:hover:bg-[#2C2C34] dark:focus-visible:ring-[#F4F4F5]"
            >
              <LayoutGrid className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
              <span>Widget</span>
            </button>
          </div>
        </section>
      ) : (
        <section
          aria-label="Aperçu widget solde instantané"
          className="nb-card-3d nb-card-enter nb-stagger-2 overflow-hidden rounded-lg bg-white p-4 shadow-[0_2px_14px_-6px_rgba(17,17,19,0.06)] dark:bg-[#16161A] dark:shadow-none sm:p-5"
        >
          {/* Header Row */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2 text-[11px] text-[#6E6E77] dark:text-[#A1A1AA]">
              <span className="truncate whitespace-nowrap text-[12px] font-semibold text-[#111113] dark:text-[#F4F4F5]">
                Solde instantané
              </span>
              <span aria-hidden="true" className="hidden sm:inline">
                ·
              </span>
              <span className="hidden whitespace-nowrap sm:inline">
                {stats.walletSummaries.length}{' '}
                {stats.walletSummaries.length > 1 ? 'portefeuilles' : 'portefeuille'}
              </span>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={toggleHidden}
                aria-label={hidden ? 'Afficher les montants' : 'Masquer les montants'}
                title={hidden ? 'Afficher les montants' : 'Masquer les montants'}
                className="flex h-9 w-9 items-center justify-center rounded-md bg-[#F2F2F5] text-[#52525B] transition-colors hover:bg-[#E7E7EC] hover:text-[#111113] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111113] dark:bg-[#222228] dark:text-[#A1A1AA] dark:hover:bg-[#2C2C34] dark:hover:text-[#F4F4F5] dark:focus-visible:ring-[#F4F4F5]"
              >
                {hidden ? (
                  <Eye className="h-4 w-4" strokeWidth={2} />
                ) : (
                  <EyeOff className="h-4 w-4" strokeWidth={2} />
                )}
              </button>

              <button
                type="button"
                onClick={() => setPreviewOpen(true)}
                className="nb-btn-accent inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-3 text-[11px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1"
              >
                <LayoutGrid className="h-3.5 w-3.5 shrink-0" strokeWidth={2.1} />
                <span>Aperçu widget</span>
              </button>

              {onOpenWallets && (
                <button
                  type="button"
                  onClick={onOpenWallets}
                  aria-label="Gérer les portefeuilles"
                  className="hidden h-9 shrink-0 items-center gap-1 whitespace-nowrap rounded-md bg-[#F2F2F5] px-3 text-[11px] font-medium text-[#3F3F46] transition-colors hover:bg-[#E7E7EC] hover:text-[#111113] dark:bg-[#222228] dark:text-[#D4D4D8] dark:hover:bg-[#2C2C34] dark:hover:text-[#F4F4F5] sm:inline-flex"
                >
                  <span>Gérer</span>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0" />
                </button>
              )}
            </div>
          </div>

          {/* Primary Balance Readout & Today Flow */}
          <div className="mt-3.5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div className="min-w-0">
              <div
                className={`nb-text-reveal truncate whitespace-nowrap font-mono text-[22px] font-bold leading-none tracking-[-0.04em] tabular-nums sm:text-[26px] ${
                  stats.instantBalance < 0 && !hidden
                    ? 'text-[#E11D48] dark:text-[#FB7185]'
                    : 'text-[#111113] dark:text-[#F4F4F5]'
                }`}
              >
                {maskValue(stats.instantBalance)}
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]">
                <span className={`inline-flex items-center gap-1 whitespace-nowrap font-medium tabular-nums ${todayFlowColor}`}>
                  {stats.todayNet >= 0 ? (
                    <ArrowDownLeft className="h-3.5 w-3.5 shrink-0" />
                  ) : (
                    <ArrowUpRight className="h-3.5 w-3.5 shrink-0" />
                  )}
                  <span>
                    Aujourd’hui :{' '}
                    <strong className="font-mono font-semibold">
                      {hidden
                        ? '••••'
                        : stats.todayNet === 0
                          ? formatCurrency(0, currency)
                          : `${stats.todayNet > 0 ? '+' : ''}${formatCurrency(stats.todayNet, currency, true)}`}
                    </strong>
                  </span>
                </span>

                {stats.todayEntries.length > 0 && (
                  <span className="whitespace-nowrap text-[#8E8E96] tabular-nums dark:text-[#71717A]">
                    · {stats.todayEntries.length}{' '}
                    {stats.todayEntries.length > 1 ? 'opérations' : 'opération'}
                  </span>
                )}

                {stats.goalTarget > 0 && (
                  <span className="whitespace-nowrap text-[#6E6E77] tabular-nums dark:text-[#A1A1AA]">
                    · Épargne {hidden ? '••%' : `${Math.round(stats.goalRatio * 100)}%`}
                  </span>
                )}
              </div>
            </div>

            {/* Proportional Wallet Distribution Bar */}
            {stats.positiveSum > 0 && !hidden && (
              <div className="w-full sm:max-w-[240px]">
                <div className="flex h-2 w-full overflow-hidden rounded-full bg-[#EFEFF2] dark:bg-[#26262E]">
                  {stats.walletSummaries
                    .filter((w) => w.balance > 0)
                    .map(({ wallet, balance }) => {
                      const pct = (balance / stats.positiveSum) * 100;
                      return (
                        <div
                          key={wallet.id}
                          title={`${wallet.name} · ${pct.toFixed(0)}%`}
                          className="h-full transition-all duration-300 first:rounded-l-full last:rounded-r-full"
                          style={{
                            width: `${Math.max(pct, 2)}%`,
                            backgroundColor: wallet.color,
                          }}
                        />
                      );
                    })}
                </div>
                <div className="mt-1.5 flex items-center justify-between text-[10.5px] text-[#8E8E96] dark:text-[#71717A]">
                  <span>Répartition</span>
                  <span className="font-mono tabular-nums">100%</span>
                </div>
              </div>
            )}
          </div>

          {/* Wallet Sub-Cells */}
          <div className="mt-4 grid grid-cols-3 gap-2 sm:gap-2.5">
            {stats.walletSummaries.slice(0, 3).map(({ wallet, balance }) => {
              const Icon = getWalletIcon(wallet.kind);
              const share =
                stats.positiveSum > 0 && balance > 0
                  ? Math.round((balance / stats.positiveSum) * 100)
                  : 0;
              return (
                <button
                  key={wallet.id}
                  type="button"
                  onClick={() => onOpenWallets?.()}
                  className="flex min-w-0 flex-col items-start rounded-md bg-[#F6F6F9] px-3 py-2.5 text-left transition-colors hover:bg-[#ECECF1] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111113] dark:bg-[#1E1E24] dark:hover:bg-[#26262E] dark:focus-visible:ring-[#F4F4F5] sm:px-3.5 sm:py-3"
                >
                  <div className="flex w-full items-center justify-between gap-1.5">
                    <span className="truncate whitespace-nowrap text-[10.5px] font-semibold text-[#6E6E77] dark:text-[#A1A1AA] sm:text-[11px]">
                      <span className="sm:hidden">{wallet.shortName}</span>
                      <span className="hidden sm:inline">{wallet.name}</span>
                    </span>
                    <span style={{ color: wallet.color }} className="shrink-0">
                      <Icon className="h-3.5 w-3.5" strokeWidth={2.1} />
                    </span>
                  </div>
                  <div
                    className={`mt-1.5 w-full truncate whitespace-nowrap font-mono text-[12px] font-bold tracking-tight tabular-nums sm:text-[14px] ${
                      balance < 0 && !hidden
                        ? 'text-[#E11D48] dark:text-[#FB7185]'
                        : 'text-[#111113] dark:text-[#F4F4F5]'
                    }`}
                  >
                    {maskValue(balance, true)}
                  </div>
                  <span className="mt-0.5 hidden whitespace-nowrap font-mono text-[10px] text-[#8E8E96] tabular-nums dark:text-[#71717A] sm:inline">
                    {hidden ? '••%' : `${share}% du solde`}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Interactive Home-Screen Widget Preview Sheet */}
      <BottomSheetModal
        open={previewOpen}
        onClose={() => setPreviewOpen(false)}
        title="Aperçu du widget rapide"
      >
        <div className="space-y-4">
          {/* Format & Theme Controls */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div
              role="tablist"
              aria-label="Taille du widget"
              className="inline-flex items-center gap-0.5 rounded-md bg-[#F2F2F5] p-0.5 dark:bg-[#1E1E24]"
            >
              {(
                [
                  { id: 'small', label: 'Petit 2×2' },
                  { id: 'medium', label: 'Moyen 4×2' },
                  { id: 'large', label: 'Grand 4×4' },
                ] as { id: WidgetSize; label: string }[]
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={widgetSize === item.id}
                  onClick={() => setWidgetSize(item.id)}
                  className={`h-8 whitespace-nowrap rounded px-2.5 text-[11px] font-semibold transition-colors ${
                    widgetSize === item.id
                      ? 'bg-white text-[#111113] shadow-sm dark:bg-[#2C2C34] dark:text-[#F4F4F5]'
                      : 'text-[#6E6E77] hover:text-[#111113] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <div
              role="tablist"
              aria-label="Thème du widget"
              className="inline-flex items-center gap-0.5 rounded-md bg-[#F2F2F5] p-0.5 dark:bg-[#1E1E24]"
            >
              {(
                [
                  { id: 'auto', label: 'Auto' },
                  { id: 'light', label: 'Clair' },
                  { id: 'dark', label: 'Noir' },
                ] as { id: WidgetTheme; label: string }[]
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={widgetTheme === item.id}
                  onClick={() => setWidgetTheme(item.id)}
                  className={`h-8 whitespace-nowrap rounded px-2.5 text-[11px] font-medium transition-colors ${
                    widgetTheme === item.id
                      ? 'bg-white text-[#111113] shadow-sm dark:bg-[#2C2C34] dark:text-[#F4F4F5]'
                      : 'text-[#6E6E77] hover:text-[#111113] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          {/* Simulated Phone Wallpaper Canvas */}
          <div className="flex min-h-[220px] items-center justify-center rounded-lg bg-[linear-gradient(135deg,#DFE3EC_0%,#EDF0F5_50%,#D8E2DE_100%)] p-5 dark:bg-[linear-gradient(135deg,#111216_0%,#191B22_55%,#121C19_100%)]">
            {widgetSize === 'small' && (
              <div
                className={`flex h-[168px] w-[168px] flex-col justify-between rounded-lg p-4 transition-colors ${previewSurfaceClass}`}
              >
                <div className="flex items-center justify-between">
                  <NBudgetLogo size={22} />
                  <span className={`text-[10.5px] font-medium ${previewMutedClass}`}>
                    Solde
                  </span>
                </div>

                <div>
                  <div
                    className={`truncate font-mono text-[18px] font-bold leading-tight tracking-[-0.03em] tabular-nums ${
                      stats.instantBalance < 0 && !hidden
                        ? previewNegativeColor
                        : previewStrongClass
                    }`}
                  >
                    {maskValue(stats.instantBalance, true)}
                  </div>
                  <div
                    className={`mt-1 truncate font-mono text-[10.5px] font-medium tabular-nums ${previewFlowColor}`}
                  >
                    {hidden
                      ? '••••'
                      : `${stats.todayNet > 0 ? '+' : ''}${formatCurrency(stats.todayNet, currency, true)} auj.`}
                  </div>
                </div>

                <div className={`text-[10px] font-medium ${previewMutedClass}`}>
                  {stats.walletSummaries.length} portefeuilles
                </div>
              </div>
            )}

            {widgetSize === 'medium' && (
              <div
                className={`w-full max-w-[360px] rounded-lg p-4 transition-colors ${previewSurfaceClass}`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <NBudgetLogo size={20} />
                      <span className={`text-[11px] font-semibold ${previewMutedClass}`}>
                        Solde instantané
                      </span>
                    </div>
                    <div
                      className={`mt-2 truncate font-mono text-[21px] font-bold leading-none tracking-[-0.04em] tabular-nums ${
                        stats.instantBalance < 0 && !hidden
                          ? previewNegativeColor
                          : previewStrongClass
                      }`}
                    >
                      {maskValue(stats.instantBalance)}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className={`text-[10px] font-medium ${previewMutedClass}`}>
                      Aujourd’hui
                    </div>
                    <div className={`mt-0.5 font-mono text-[11px] font-semibold tabular-nums ${previewFlowColor}`}>
                      {hidden
                        ? '••••'
                        : `${stats.todayNet > 0 ? '+' : ''}${formatCurrency(stats.todayNet, currency, true)}`}
                    </div>
                  </div>
                </div>

                <div className="mt-4 grid grid-cols-3 gap-2">
                  {stats.walletSummaries.slice(0, 3).map(({ wallet, balance }) => (
                    <div key={wallet.id} className={`min-w-0 rounded px-2.5 py-2 ${previewSubCardClass}`}>
                      <div className={`truncate text-[10px] font-medium ${previewMutedClass}`}>
                        {wallet.shortName}
                      </div>
                      <div className={`mt-0.5 truncate font-mono text-[11px] font-bold tabular-nums ${previewStrongClass}`}>
                        {maskValue(balance, true)}
                      </div>
                    </div>
                  ))}
                </div>

                {stats.monthRemaining !== null && (
                  <div className={`mt-3 flex items-center justify-between text-[10.5px] ${previewMutedClass}`}>
                    <span>Reste ({stats.monthLabel})</span>
                    <span className={`font-mono font-semibold tabular-nums ${previewStrongClass}`}>
                      {maskValue(stats.monthRemaining, true)}
                    </span>
                  </div>
                )}
              </div>
            )}

            {widgetSize === 'large' && (
              <div
                className={`w-full max-w-[360px] rounded-lg p-4 transition-colors ${previewSurfaceClass}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <NBudgetLogo size={20} />
                      <span className={`text-[11px] font-semibold ${previewMutedClass}`}>
                        N Budget · Instantané
                      </span>
                    </div>
                    <div
                      className={`mt-2 truncate font-mono text-[22px] font-bold leading-none tracking-[-0.04em] tabular-nums ${
                        stats.instantBalance < 0 && !hidden
                          ? previewNegativeColor
                          : previewStrongClass
                      }`}
                    >
                      {maskValue(stats.instantBalance)}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className={`text-[10px] font-medium ${previewMutedClass}`}>
                      Flux du jour
                    </div>
                    <div className={`mt-0.5 font-mono text-[11px] font-semibold tabular-nums ${previewFlowColor}`}>
                      {hidden
                        ? '••••'
                        : `${stats.todayNet > 0 ? '+' : ''}${formatCurrency(stats.todayNet, currency, true)}`}
                    </div>
                  </div>
                </div>

                <div className="mt-3.5 grid grid-cols-3 gap-2">
                  {stats.walletSummaries.slice(0, 3).map(({ wallet, balance }) => (
                    <div key={wallet.id} className={`min-w-0 rounded px-2.5 py-2 ${previewSubCardClass}`}>
                      <div className={`truncate text-[10px] font-medium ${previewMutedClass}`}>
                        {wallet.shortName}
                      </div>
                      <div className={`mt-0.5 truncate font-mono text-[11px] font-bold tabular-nums ${previewStrongClass}`}>
                        {maskValue(balance, true)}
                      </div>
                    </div>
                  ))}
                </div>

                {stats.goalTarget > 0 && (
                  <div className="mt-3.5">
                    <div className={`flex items-center justify-between text-[10.5px] ${previewMutedClass}`}>
                      <span>Objectif d’épargne ({stats.monthLabel})</span>
                      <span className={`font-mono font-semibold tabular-nums ${previewStrongClass}`}>
                        {hidden ? '••%' : `${Math.round(stats.goalRatio * 100)}%`}
                      </span>
                    </div>
                    <div className={`mt-1.5 h-1.5 w-full overflow-hidden rounded-full ${previewTrackClass}`}>
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${previewBarFillClass}`}
                        style={{
                          width: hidden ? '0%' : `${Math.min(Math.max(stats.goalRatio * 100, 3), 100)}%`,
                        }}
                      />
                    </div>
                  </div>
                )}

                <div className="mt-3.5 space-y-1.5">
                  <div className={`text-[10px] font-semibold ${previewMutedClass}`}>
                    Aujourd’hui
                  </div>
                  {stats.todayEntries.length === 0 ? (
                    <div className={`rounded px-3 py-2 text-[10.5px] ${previewSubCardClass} ${previewMutedClass}`}>
                      Aucune opération enregistrée aujourd’hui.
                    </div>
                  ) : (
                    stats.todayEntries.slice(0, 2).map((entry) => {
                      const income = isIncomeEntry(entry);
                      return (
                        <div
                          key={entry.id}
                          className={`flex items-center justify-between gap-2 rounded px-2.5 py-2 ${previewSubCardClass}`}
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <CategoryIcon
                              category={entry.category}
                              customCategories={customCategories}
                              className={`h-3.5 w-3.5 shrink-0 ${previewMutedClass}`}
                            />
                            <span className={`truncate text-[10.5px] font-medium ${previewStrongClass}`}>
                              {entry.label}
                            </span>
                            {entry.time && (
                              <span className={`hidden font-mono text-[10px] tabular-nums sm:inline ${previewMutedClass}`}>
                                {formatTimeDisplay(entry.time)}
                              </span>
                            )}
                          </div>
                          <span
                            className={`shrink-0 font-mono text-[10.5px] font-semibold tabular-nums ${
                              income ? previewPositiveColor : previewStrongClass
                            }`}
                          >
                            {hidden
                              ? '••••'
                              : `${income ? '+' : '−'}${formatCurrency(entry.amount, currency, true)}`}
                          </span>
                        </div>
                      );
                    })
                  )}
                </div>

                {onAddClick && (
                  <button
                    type="button"
                    onClick={() => {
                      setPreviewOpen(false);
                      onAddClick();
                    }}
                    className={`mt-3.5 flex h-9 w-full items-center justify-center gap-1.5 rounded text-[11px] font-semibold transition-colors ${
                      previewIsDark
                        ? 'bg-white text-[#111113] hover:bg-white/90'
                        : 'bg-[#111113] text-white hover:bg-[#232329]'
                    }`}
                  >
                    <Plus className="h-3.5 w-3.5" strokeWidth={2.2} />
                    <span>Ajouter une opération</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Actions Row */}
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={toggleHidden}
              className="flex h-11 items-center justify-center gap-2 whitespace-nowrap rounded-md bg-[#F2F2F5] px-3 text-[12px] font-semibold text-[#111113] transition-colors hover:bg-[#E7E7EC] dark:bg-[#222228] dark:text-[#F4F4F5] dark:hover:bg-[#2C2C34]"
            >
              {hidden ? (
                <>
                  <Eye className="h-4 w-4 shrink-0" />
                  <span>Afficher</span>
                </>
              ) : (
                <>
                  <EyeOff className="h-4 w-4 shrink-0" />
                  <span>Masquer</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => void handleCopySnapshot()}
              className="nb-btn-accent flex h-11 items-center justify-center gap-2 whitespace-nowrap rounded-md px-3 text-[12px] font-semibold transition-colors"
            >
              {copied ? (
                <>
                  <Check className="h-4 w-4 shrink-0 text-[#34D399] dark:text-[#059669]" />
                  <span>Copié</span>
                </>
              ) : (
                <>
                  <Copy className="h-4 w-4 shrink-0" />
                  <span>Copier le résumé</span>
                </>
              )}
            </button>
          </div>

          {onOpenWallets && (
            <button
              type="button"
              onClick={() => {
                setPreviewOpen(false);
                onOpenWallets();
              }}
              className="flex h-10 w-full items-center justify-center gap-1.5 rounded-md bg-[#F6F6F9] text-[11.5px] font-medium text-[#52525B] transition-colors hover:bg-[#ECECF1] hover:text-[#111113] dark:bg-[#1E1E24] dark:text-[#A1A1AA] dark:hover:bg-[#26262E] dark:hover:text-[#F4F4F5]"
            >
              <Wallet className="h-3.5 w-3.5 shrink-0" />
              <span>Gérer les portefeuilles</span>
              <ArrowRight className="h-3.5 w-3.5 shrink-0" />
            </button>
          )}

          <p className="text-center text-[10.5px] leading-relaxed text-[#8E8E96] dark:text-[#71717A]">
            Aperçu en temps réel basé sur vos données locales. Les widgets natifs d’écran
            d’accueil iOS/Android s’activent lors de la compilation dans Xcode ou Android Studio.
          </p>
        </div>
      </BottomSheetModal>
    </>
  );
}
