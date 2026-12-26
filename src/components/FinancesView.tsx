import { FormEvent, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowLeft,
  ArrowUpRight,
  Banknote,
  Calendar,
  Check,
  CreditCard,
  Pause,
  PiggyBank,
  Play,
  Plus,
  Repeat,
  Smartphone,
  Tag,
  Target,
  Trash2,
  Wallet,
} from 'lucide-react';
import {
  BudgetSettings,
  CATEGORY_COLOR_PALETTE,
  CATEGORY_ICON_OPTIONS,
  CATEGORIES,
  CURRENCY_MAP,
  CategoryIconName,
  CurrencyCode,
  CustomCategory,
  EntryType,
  Expense,
  ExpenseCategory,
  PaymentMethod,
  RECURRING_FREQUENCY_LABELS,
  RecurringFrequency,
  RecurringRule,
  SavingsGoalSettings,
  WalletAccount,
  WalletKind,
  getAllCategories,
  getCategoryMeta,
  inferWalletIdFromPayment,
  isIncomeEntry,
  resolveExpenseWalletId,
} from '../types/expense';
import {
  computeBudgetStatus,
  computeWalletBalances,
} from '../utils/finance';
import {
  MONTH_NAMES_FR,
  formatCurrency,
  formatDateCompact,
  getDaysInMonth,
  getTodayKey,
  parseAmountInput,
  parseDateKey,
} from '../utils/format';
import { CategoryIcon, renderCategoryGlyph } from './CategoryIcon';
import { SelectField } from './SelectField';
import { Tilt3DCard } from './Tilt3DCard';

export type FinancesSubTab = 'portefeuilles' | 'budgets' | 'recurrences' | 'categories';

interface FinancesViewProps {
  initialTab?: FinancesSubTab;
  controlledTab?: FinancesSubTab;
  onTabChange?: (tab: FinancesSubTab) => void;
  hideHeader?: boolean;
  hideSubTabBar?: boolean;
  currency: CurrencyCode;
  expenses: Expense[];
  wallets: WalletAccount[];
  budgets: BudgetSettings;
  savingsGoal?: SavingsGoalSettings;
  recurringRules: RecurringRule[];
  customCategories: CustomCategory[];
  onBack: () => void;
  onSaveWallet: (wallet: WalletAccount) => void;
  onDeleteWallet: (id: string) => void;
  onSaveBudgets: (budgets: BudgetSettings) => void;
  onSaveSavingsGoal?: (goal: SavingsGoalSettings) => void;
  onSaveRecurring: (rule: RecurringRule) => void;
  onDeleteRecurring: (id: string) => void;
  onRunRecurringNow: () => void;
  onSaveCustomCategory: (cat: CustomCategory) => void;
  onDeleteCustomCategory: (id: string) => void;
  onQuickAddInWallet?: (walletId: string) => void;
}

function makeId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function WalletKindIcon({ kind, className = 'h-4 w-4' }: { kind: WalletKind; className?: string }) {
  switch (kind) {
    case 'cash':
      return <Banknote className={className} strokeWidth={2} />;
    case 'bank':
      return <CreditCard className={className} strokeWidth={2} />;
    case 'mobile_money':
      return <Smartphone className={className} strokeWidth={2} />;
    default:
      return <Wallet className={className} strokeWidth={2} />;
  }
}

export function FinancesView({
  initialTab = 'portefeuilles',
  controlledTab,
  onTabChange,
  hideHeader = false,
  hideSubTabBar = false,
  currency,
  expenses,
  wallets,
  budgets,
  savingsGoal = { updatedAt: 0 },
  recurringRules,
  customCategories,
  onBack,
  onSaveWallet,
  onDeleteWallet,
  onSaveBudgets,
  onSaveSavingsGoal,
  onSaveRecurring,
  onDeleteRecurring,
  onRunRecurringNow,
  onSaveCustomCategory,
  onDeleteCustomCategory,
  onQuickAddInWallet,
}: FinancesViewProps) {
  const [internalTab, setInternalTab] = useState<FinancesSubTab>(initialTab);
  const tab = controlledTab ?? internalTab;
  const setTab = (next: FinancesSubTab) => {
    setInternalTab(next);
    onTabChange?.(next);
  };
  const currencyMeta = CURRENCY_MAP[currency] || CURRENCY_MAP.EUR;
  const today = getTodayKey();

  const allCategories = useMemo(
    () => getAllCategories(customCategories),
    [customCategories]
  );

  // Current month entries for budget bars
  const currentMonthEntries = useMemo(() => {
    const now = new Date();
    const y = now.getFullYear();
    const m = now.getMonth();
    return expenses.filter((e) => {
      const d = parseDateKey(e.date);
      return d.getFullYear() === y && d.getMonth() === m;
    });
  }, [expenses]);

  const walletSummaries = useMemo(
    () => computeWalletBalances(wallets, expenses),
    [wallets, expenses]
  );

  const totalNetWorth = useMemo(
    () => walletSummaries.reduce((sum, s) => sum + s.balance, 0),
    [walletSummaries]
  );

  const budgetStatus = useMemo(
    () => computeBudgetStatus(currentMonthEntries, budgets, customCategories),
    [currentMonthEntries, budgets, customCategories]
  );

  const monthSpentByCat = useMemo(() => {
    const map = new Map<string, number>();
    for (const e of currentMonthEntries) {
      if (isIncomeEntry(e)) continue;
      map.set(e.category, (map.get(e.category) || 0) + e.amount);
    }
    return map;
  }, [currentMonthEntries]);

  // --- Wallet creation/edit state ---
  const [editingWalletId, setEditingWalletId] = useState<string | null>(null);
  const [walletBalanceDraft, setWalletBalanceDraft] = useState('');
  const [showNewWallet, setShowNewWallet] = useState(false);
  const [newWalletName, setNewWalletName] = useState('');
  const [newWalletKind, setNewWalletKind] = useState<WalletKind>('cash');
  const [newWalletBalance, setNewWalletBalance] = useState('');
  const [newWalletColor, setNewWalletColor] = useState(CATEGORY_COLOR_PALETTE[0]);

  const handleAddWallet = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = newWalletName.trim();
    if (!trimmed) return;
    const initial = walletBalanceParse(newWalletBalance);
    onSaveWallet({
      id: makeId('wallet'),
      name: trimmed.slice(0, 40),
      shortName: trimmed.slice(0, 12),
      kind: newWalletKind,
      color: newWalletColor,
      initialBalance: initial,
      createdAt: Date.now(),
    });
    setNewWalletName('');
    setNewWalletBalance('');
    setShowNewWallet(false);
  };

  function walletBalanceParse(raw: string): number {
    if (!raw.trim()) return 0;
    const cleaned = raw.replace(/[^0-9.,-]/g, '').replace(',', '.');
    const n = Number.parseFloat(cleaned);
    return Number.isFinite(n) ? n : 0;
  }

  const handleSaveWalletBalance = (wallet: WalletAccount) => {
    const nextBalance = walletBalanceParse(walletBalanceDraft);
    onSaveWallet({ ...wallet, initialBalance: nextBalance });
    setEditingWalletId(null);
    setWalletBalanceDraft('');
  };

  // --- Monthly Savings Goal state & metrics ---
  const [editingSavingsGoal, setEditingSavingsGoal] = useState(false);
  const [goalAmountDraft, setGoalAmountDraft] = useState(
    savingsGoal.monthlyTarget && savingsGoal.monthlyTarget > 0 ? String(savingsGoal.monthlyTarget) : ''
  );
  const [goalWalletDraft, setGoalWalletDraft] = useState(savingsGoal.targetWalletId || 'all');
  const [goalError, setGoalError] = useState('');

  const savingsStats = useMemo(() => {
    const now = new Date();
    const curY = now.getFullYear();
    const curM = now.getMonth();
    const targetWalletId =
      savingsGoal.targetWalletId &&
      savingsGoal.targetWalletId !== 'all' &&
      wallets.some((w) => w.id === savingsGoal.targetWalletId)
        ? savingsGoal.targetWalletId
        : null;

    const scopedEntries = targetWalletId
      ? currentMonthEntries.filter((e) => resolveExpenseWalletId(e, wallets) === targetWalletId)
      : currentMonthEntries;

    let monthIncomes = 0;
    let monthExpenses = 0;
    for (const e of scopedEntries) {
      if (isIncomeEntry(e)) monthIncomes += e.amount;
      else monthExpenses += e.amount;
    }

    const monthSaved = monthIncomes - monthExpenses;
    const target =
      typeof savingsGoal.monthlyTarget === 'number' && savingsGoal.monthlyTarget > 0
        ? savingsGoal.monthlyTarget
        : 0;
    const ratio = target > 0 ? monthSaved / target : 0;
    const percent = target > 0 ? Math.round(ratio * 100) : 0;
    const remainingToSave = target > 0 ? Math.max(target - monthSaved, 0) : 0;
    const daysRemaining = Math.max(getDaysInMonth(curY, curM) - now.getDate() + 1, 1);
    const dailySuggestion = remainingToSave > 0 ? remainingToSave / daysRemaining : 0;
    const targetWallet = targetWalletId ? wallets.find((w) => w.id === targetWalletId) || null : null;

    return {
      monthLabel: `${MONTH_NAMES_FR[curM]} ${curY}`,
      monthIncomes,
      monthExpenses,
      monthSaved,
      target,
      ratio,
      percent,
      remainingToSave,
      daysRemaining,
      dailySuggestion,
      targetWallet,
    };
  }, [currentMonthEntries, savingsGoal, wallets]);

  const handleOpenSavingsEdit = () => {
    setGoalAmountDraft(
      savingsGoal.monthlyTarget && savingsGoal.monthlyTarget > 0
        ? String(savingsGoal.monthlyTarget)
        : ''
    );
    setGoalWalletDraft(savingsGoal.targetWalletId || 'all');
    setGoalError('');
    setEditingSavingsGoal(true);
  };

  const handleSubmitSavingsGoal = (e: FormEvent) => {
    e.preventDefault();
    if (!onSaveSavingsGoal) return;
    const parsed = parseAmountInput(goalAmountDraft);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setGoalError('Entrez un montant d’objectif valide.');
      return;
    }
    const rounded =
      currencyMeta.decimals === 0 ? Math.round(parsed) : Math.round(parsed * 100) / 100;
    onSaveSavingsGoal({
      monthlyTarget: rounded,
      targetWalletId: goalWalletDraft !== 'all' ? goalWalletDraft : undefined,
      updatedAt: Date.now(),
    });
    setGoalError('');
    setEditingSavingsGoal(false);
  };

  const handleClearSavingsGoal = () => {
    if (!onSaveSavingsGoal) return;
    onSaveSavingsGoal({
      monthlyTarget: undefined,
      targetWalletId: undefined,
      updatedAt: Date.now(),
    });
    setGoalAmountDraft('');
    setGoalWalletDraft('all');
    setGoalError('');
    setEditingSavingsGoal(false);
  };

  // --- Budgets state ---
  const [globalBudgetDraft, setGlobalBudgetDraft] = useState(
    budgets.globalMonthly ? String(budgets.globalMonthly) : ''
  );
  const [catBudgetDrafts, setCatBudgetDrafts] = useState<Record<string, string>>(() => {
    const init: Record<string, string> = {};
    for (const [k, v] of Object.entries(budgets.byCategory)) {
      init[k] = String(v);
    }
    return init;
  });
  const [budgetSavedFlash, setBudgetSavedFlash] = useState(false);

  const handleSaveAllBudgets = () => {
    const parsedGlobal = parseAmountInput(globalBudgetDraft);
    const nextByCat: Record<string, number> = {};
    for (const [k, v] of Object.entries(catBudgetDrafts)) {
      const n = parseAmountInput(v);
      if (Number.isFinite(n) && n > 0) {
        nextByCat[k] = currencyMeta.decimals === 0 ? Math.round(n) : Math.round(n * 100) / 100;
      }
    }
    onSaveBudgets({
      globalMonthly:
        Number.isFinite(parsedGlobal) && parsedGlobal > 0
          ? currencyMeta.decimals === 0
            ? Math.round(parsedGlobal)
            : Math.round(parsedGlobal * 100) / 100
          : undefined,
      byCategory: nextByCat,
      updatedAt: Date.now(),
    });
    setBudgetSavedFlash(true);
    window.setTimeout(() => setBudgetSavedFlash(false), 1800);
  };

  // --- Recurring rule form state ---
  const [recType, setRecType] = useState<EntryType>('expense');
  const [recLabel, setRecLabel] = useState('');
  const [recAmount, setRecAmount] = useState('');
  const [recCategory, setRecCategory] = useState<string>(ExpenseCategory.Logement);
  const [recPayment, setRecPayment] = useState<PaymentMethod>(PaymentMethod.Virement);
  const [recWalletId, setRecWalletId] = useState<string>(wallets[0]?.id || 'wallet-bank');
  const [recFreq, setRecFreq] = useState<RecurringFrequency>(RecurringFrequency.Mensuel);
  const [recNextDate, setRecNextDate] = useState(today);
  const [recError, setRecError] = useState('');

  const handleAddRecurring = (e: FormEvent) => {
    e.preventDefault();
    const amount = parseAmountInput(recAmount);
    if (!recLabel.trim()) {
      setRecError('Libellé requis.');
      return;
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      setRecError('Montant invalide.');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(recNextDate)) {
      setRecError('Date invalide.');
      return;
    }

    onSaveRecurring({
      id: makeId('rec'),
      label: recLabel.trim().slice(0, 80),
      type: recType,
      amount: currencyMeta.decimals === 0 ? Math.round(amount) : Math.round(amount * 100) / 100,
      category: recCategory,
      paymentMethod: recPayment,
      walletId: recWalletId || inferWalletIdFromPayment(recPayment, wallets),
      frequency: recFreq,
      nextDueDate: recNextDate,
      enabled: true,
      generatedCount: 0,
      createdAt: Date.now(),
    });
    setRecLabel('');
    setRecAmount('');
    setRecError('');
  };

  // --- Custom category form state ---
  const [catName, setCatName] = useState('');
  const [catIcon, setCatIcon] = useState<CategoryIconName>('briefcase');
  const [catColor, setCatColor] = useState(CATEGORY_COLOR_PALETTE[0]);
  const [catError, setCatError] = useState('');

  const handleAddCategory = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = catName.trim();
    if (!trimmed) {
      setCatError('Nom requis.');
      return;
    }
    if (allCategories.some((c) => c.label.toLowerCase() === trimmed.toLowerCase())) {
      setCatError('Cette catégorie existe déjà.');
      return;
    }
    onSaveCustomCategory({
      id: makeId('cat'),
      label: trimmed.slice(0, 36),
      shortLabel: trimmed.slice(0, 12),
      icon: catIcon,
      color: catColor,
      createdAt: Date.now(),
    });
    setCatName('');
    setCatError('');
  };

  const dueRulesCount = recurringRules.filter((r) => r.enabled && r.nextDueDate <= today).length;

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Header */}
      {!hideHeader && (
        <div className="flex items-center justify-between gap-3 px-0.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              onClick={onBack}
              aria-label="Retour"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-white text-[#111113] shadow-[0_2px_10px_-4px_rgba(17,17,19,0.08)] transition-colors hover:bg-[#FAFAFC] dark:bg-[#16161A] dark:text-[#F4F4F5] dark:shadow-none dark:hover:bg-[#1F1F26]"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <h1 className="nb-text-reveal truncate whitespace-nowrap text-[18px] font-bold tracking-[-0.03em] text-[#111113] dark:text-[#F4F4F5] sm:text-[21px]">
                Finances
              </h1>
              <p className="nb-text-reveal-delay hidden text-[12px] text-[#6E6E77] dark:text-[#A1A1AA] sm:block">
                Portefeuilles, plafonds de budget, récurrences et catégories.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* 4-Tab Segmented Switcher */}
      {!hideSubTabBar && (
        <div
          role="tablist"
          aria-label="Sections finances"
          className="nb-card-enter nb-stagger-1 grid grid-cols-4 gap-1 rounded-md bg-white p-1 shadow-[0_2px_12px_-6px_rgba(17,17,19,0.06)] dark:bg-[#16161A] dark:shadow-none"
        >
          {(
            [
              { id: 'portefeuilles', label: 'Comptes', full: 'Portefeuilles', icon: Wallet },
              { id: 'budgets', label: 'Budgets', full: 'Budgets', icon: Target },
              { id: 'recurrences', label: 'Récurr.', full: 'Récurrences', icon: Repeat },
              { id: 'categories', label: 'Catég.', full: 'Catégories', icon: Tag },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                aria-label={item.full}
                title={item.full}
                onClick={() => setTab(item.id)}
                className={`nb-nav-item flex h-10 items-center justify-center gap-1.5 whitespace-nowrap rounded px-2 text-[11px] font-semibold transition-all sm:text-[12px] ${
                  active
                    ? 'nb-btn-accent'
                    : 'text-[#6E6E77] hover:text-[#111113] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0 sm:h-3.5 sm:w-3.5" strokeWidth={2} />
                <span className="hidden sm:inline">{item.full}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* TAB 1: PORTEFEUILLES */}
      {tab === 'portefeuilles' && (
        <div key="tab-portefeuilles" className="nb-subtab-enter space-y-4">
          <Tilt3DCard maxTilt={3.5} className="nb-card-enter nb-stagger-1 rounded-lg">
            <section className="rounded-lg bg-[linear-gradient(145deg,#1C1C21_0%,#101013_100%)] p-5 text-white shadow-[0_14px_32px_-18px_rgba(17,17,19,0.45)] sm:p-6">
              <div className="text-[11px] font-medium text-white/55">Ce que vous avez</div>
              <div className="nb-text-reveal-delay mt-1.5 font-mono text-[25px] font-bold leading-none tracking-[-0.04em] tabular-nums sm:text-[32px]">
                {formatCurrency(totalNetWorth, currency)}
              </div>
              <div className="mt-2 text-[11px] text-white/55">
                {wallets.length} {wallets.length > 1 ? 'comptes suivis' : 'compte suivi'} · À jour sur cet appareil
              </div>
            </section>
          </Tilt3DCard>

          {/* Monthly Savings Goal Tracker */}
          <section className="nb-card-3d nb-card-enter nb-stagger-2 rounded-lg bg-white p-4 shadow-[0_2px_14px_-6px_rgba(17,17,19,0.06)] dark:bg-[#16161A] dark:shadow-none sm:p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-[#E7F4ED] text-[#059669] dark:bg-[#13221C] dark:text-[#34D399]">
                  <PiggyBank className="h-5 w-5" strokeWidth={2} />
                </span>
                <div className="min-w-0">
                  <h2 className="truncate whitespace-nowrap text-[13.5px] font-semibold tracking-tight text-[#111113] dark:text-[#F4F4F5]">
                    Objectif d’épargne mensuel
                  </h2>
                  <p className="truncate text-[11px] text-[#6E6E77] dark:text-[#A1A1AA]">
                    {savingsStats.monthLabel} ·{' '}
                    {savingsStats.targetWallet ? savingsStats.targetWallet.name : 'Tous les portefeuilles'}
                  </p>
                </div>
              </div>

              {onSaveSavingsGoal && !editingSavingsGoal && (
                <button
                  type="button"
                  onClick={handleOpenSavingsEdit}
                  className="shrink-0 whitespace-nowrap rounded-md bg-[#F2F2F5] px-3 py-2 text-[11px] font-semibold text-[#111113] transition-colors hover:bg-[#E6E6EC] dark:bg-[#222228] dark:text-[#F4F4F5] dark:hover:bg-[#2C2C34]"
                >
                  {savingsStats.target > 0 ? 'Modifier' : 'Définir'}
                </button>
              )}
            </div>

            {editingSavingsGoal ? (
              <form onSubmit={handleSubmitSavingsGoal} className="mt-4 space-y-3 rounded-md bg-[#F6F6F9] p-3.5 dark:bg-[#1C1C22]">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="savings-goal-amount"
                      className="mb-1.5 block text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]"
                    >
                      Objectif mensuel ({currencyMeta.symbol})
                    </label>
                    <input
                      id="savings-goal-amount"
                      type="text"
                      inputMode="decimal"
                      value={goalAmountDraft}
                      onChange={(e) => {
                        setGoalAmountDraft(e.target.value.replace(/[^0-9.,]/g, ''));
                        if (goalError) setGoalError('');
                      }}
                      placeholder="Ex : 50000"
                      className="h-11 w-full rounded-md bg-white px-3.5 font-mono text-[12.5px] font-semibold text-[#111113] placeholder:font-sans placeholder:font-normal placeholder:text-[#8E8E96] focus:outline-none dark:bg-[#25252E] dark:text-[#F4F4F5]"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
                      Périmètre suivi
                    </label>
                    <SelectField
                      value={goalWalletDraft}
                      onChange={(e) => setGoalWalletDraft(e.target.value)}
                      leadingIcon={<Wallet className="h-4 w-4" />}
                    >
                      <option value="all">Tous les portefeuilles</option>
                      {wallets.map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.name}
                        </option>
                      ))}
                    </SelectField>
                  </div>
                </div>

                {goalError && (
                  <div className="rounded bg-[#FFF1F2] px-3 py-2 text-[11px] font-medium text-[#BE123C] dark:bg-[#4C0519]/40 dark:text-[#FDA4AF]">
                    {goalError}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  {savingsStats.target > 0 ? (
                    <button
                      type="button"
                      onClick={handleClearSavingsGoal}
                      className="text-[11px] font-medium text-[#E11D48] hover:underline dark:text-[#FB7185]"
                    >
                      Retirer l’objectif
                    </button>
                  ) : (
                    <span />
                  )}
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingSavingsGoal(false)}
                      className="h-9 rounded-md bg-white px-3.5 text-[11px] font-medium text-[#3F3F46] dark:bg-[#25252E] dark:text-[#E4E4E7]"
                    >
                      Annuler
                    </button>
                    <button
                      type="submit"
                      className="h-9 rounded-md bg-[#111113] px-4 text-[11px] font-semibold text-white dark:bg-[#F4F4F5] dark:text-[#0C0C0E]"
                    >
                      Enregistrer
                    </button>
                  </div>
                </div>
              </form>
            ) : savingsStats.target > 0 ? (
              <div className="mt-4 space-y-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div className="min-w-0">
                    <span
                      className={`font-mono text-[21px] font-bold tracking-[-0.03em] tabular-nums sm:text-[24px] ${
                        savingsStats.monthSaved < 0
                          ? 'text-[#E11D48] dark:text-[#FB7185]'
                          : savingsStats.ratio >= 1
                            ? 'text-[#059669] dark:text-[#34D399]'
                            : 'text-[#111113] dark:text-[#F4F4F5]'
                      }`}
                    >
                      {savingsStats.monthSaved > 0 ? '+' : ''}
                      {formatCurrency(savingsStats.monthSaved, currency)}
                    </span>
                    <span className="ml-2 whitespace-nowrap font-mono text-[12px] text-[#6E6E77] tabular-nums dark:text-[#A1A1AA]">
                      / {formatCurrency(savingsStats.target, currency)}
                    </span>
                  </div>
                  <span
                    className={`font-mono text-[13px] font-bold tabular-nums ${
                      savingsStats.monthSaved < 0
                        ? 'text-[#BE123C] dark:text-[#FDA4AF]'
                        : savingsStats.ratio >= 1
                          ? 'text-[#047857] dark:text-[#6EE7B7]'
                          : 'nb-text-accent'
                    }`}
                  >
                    {savingsStats.monthSaved < 0 ? 'Déficit' : `${Math.min(savingsStats.percent, 999)}%`}
                  </span>
                </div>

                <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#EFEFF3] dark:bg-[#24242D]">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      savingsStats.monthSaved < 0
                        ? 'bg-[#E11D48]'
                        : savingsStats.ratio >= 1
                          ? 'bg-[#059669]'
                          : 'nb-fill-accent'
                    }`}
                    style={{ width: `${Math.min(Math.max(savingsStats.ratio * 100, 0), 100)}%` }}
                  />
                </div>

                <div className="grid grid-cols-2 gap-2.5 pt-0.5 sm:grid-cols-3">
                  <div className="rounded-md bg-[#F6F6F9] px-3 py-2.5 dark:bg-[#1C1C22]">
                    <div className="text-[10.5px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
                      {savingsStats.remainingToSave > 0 ? 'Reste à épargner' : 'Statut'}
                    </div>
                    <div className="mt-0.5 truncate font-mono text-[12px] font-bold text-[#111113] tabular-nums dark:text-[#F4F4F5]">
                      {savingsStats.remainingToSave > 0
                        ? formatCurrency(savingsStats.remainingToSave, currency)
                        : 'Objectif atteint'}
                    </div>
                  </div>

                  <div className="rounded-md bg-[#F6F6F9] px-3 py-2.5 dark:bg-[#1C1C22]">
                    <div className="text-[10.5px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
                      Épargne / jour
                    </div>
                    <div className="mt-0.5 truncate font-mono text-[12px] font-bold text-[#111113] tabular-nums dark:text-[#F4F4F5]">
                      {savingsStats.remainingToSave > 0
                        ? `${formatCurrency(savingsStats.dailySuggestion, currency, true)}/j`
                        : '—'}
                    </div>
                  </div>

                  <div className="col-span-2 rounded-md bg-[#F6F6F9] px-3 py-2.5 dark:bg-[#1C1C22] sm:col-span-1">
                    <div className="text-[10.5px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
                      Flux du mois
                    </div>
                    <div className="mt-0.5 truncate font-mono text-[11px] font-semibold tabular-nums">
                      <span className="text-[#059669] dark:text-[#34D399]">
                        +{formatCurrency(savingsStats.monthIncomes, currency, true)}
                      </span>
                      <span className="mx-1 text-[#8E8E96]">·</span>
                      <span className="text-[#52525B] dark:text-[#A1A1AA]">
                        -{formatCurrency(savingsStats.monthExpenses, currency, true)}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 rounded-md bg-[#F6F6F9] px-3.5 py-3 text-[12px] text-[#52525B] dark:bg-[#1C1C22] dark:text-[#A1A1AA]">
                <span>
                  Épargne nette ce mois :{' '}
                  <strong
                    className={`font-mono font-semibold tabular-nums ${
                      savingsStats.monthSaved < 0
                        ? 'text-[#E11D48] dark:text-[#FB7185]'
                        : 'text-[#059669] dark:text-[#34D399]'
                    }`}
                  >
                    {savingsStats.monthSaved > 0 ? '+' : ''}
                    {formatCurrency(savingsStats.monthSaved, currency)}
                  </strong>
                </span>
                <span className="text-[11px] text-[#8E8E96] dark:text-[#71717A]">
                  Pas encore d’objectif
                </span>
              </div>
            )}
          </section>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {walletSummaries.map(({ wallet, incomes, expenses: exp, balance, count }) => {
              const isEditing = editingWalletId === wallet.id;
              return (
                <div
                  key={wallet.id}
                  className="nb-card-3d nb-card-enter nb-stagger-3 flex flex-col justify-between rounded-lg bg-white p-4 shadow-[0_2px_14px_-6px_rgba(17,17,19,0.06)] dark:bg-[#16161A] dark:shadow-none sm:p-5"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-[#F2F2F5] dark:bg-[#222228]"
                          style={{ color: wallet.color }}
                        >
                          <WalletKindIcon kind={wallet.kind} className="h-4 w-4" />
                        </span>
                        <div className="min-w-0">
                          <div className="truncate text-[12.5px] font-semibold text-[#111113] dark:text-[#F4F4F5]">
                            {wallet.name}
                          </div>
                          <div className="text-[10.5px] text-[#8E8E96] tabular-nums dark:text-[#71717A]">
                            {count} {count > 1 ? 'opér.' : 'opér.'}
                          </div>
                        </div>
                      </div>

                      {wallets.length > 1 && !['wallet-cash', 'wallet-bank', 'wallet-mobile'].includes(wallet.id) && (
                        <button
                          type="button"
                          onClick={() => onDeleteWallet(wallet.id)}
                          aria-label={`Supprimer ${wallet.name}`}
                          className="flex h-8 w-8 items-center justify-center rounded text-[#8E8E96] transition-colors hover:bg-[#FFF1F2] hover:text-[#E11D48] dark:hover:bg-[#4C0519]/40"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>

                    <div
                      className={`mt-4 font-mono text-[19px] font-bold tracking-tight tabular-nums ${
                        balance < 0
                          ? 'text-[#E11D48] dark:text-[#FB7185]'
                          : 'text-[#111113] dark:text-[#F4F4F5]'
                      }`}
                    >
                      {formatCurrency(balance, currency)}
                    </div>

                    <div className="mt-2.5 flex items-center gap-3 text-[11px] tabular-nums">
                      <span className="inline-flex items-center gap-1 font-medium text-[#059669] dark:text-[#34D399]">
                        <ArrowDownLeft className="h-3.5 w-3.5" />
                        {formatCurrency(incomes, currency, true)}
                      </span>
                      <span className="inline-flex items-center gap-1 font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
                        <ArrowUpRight className="h-3.5 w-3.5" />
                        {formatCurrency(exp, currency, true)}
                      </span>
                    </div>
                  </div>

                  <div className="mt-4 pt-3">
                    {isEditing ? (
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          inputMode="decimal"
                          value={walletBalanceDraft}
                          onChange={(e) => setWalletBalanceDraft(e.target.value)}
                          placeholder="Solde initial"
                          className="h-9 min-w-0 flex-1 rounded bg-[#F2F2F5] px-3 font-mono text-[12px] text-[#111113] focus:outline-none dark:bg-[#1F1F26] dark:text-[#F4F4F5]"
                        />
                        <button
                          type="button"
                          onClick={() => handleSaveWalletBalance(wallet)}
                          className="flex h-9 shrink-0 items-center justify-center rounded bg-[#111113] px-3 text-[11px] font-semibold text-white dark:bg-[#F4F4F5] dark:text-[#0C0C0E]"
                        >
                          OK
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingWalletId(wallet.id);
                            setWalletBalanceDraft(
                              wallet.initialBalance !== 0 ? String(wallet.initialBalance) : ''
                            );
                          }}
                          className="text-[11px] font-medium text-[#6E6E77] hover:text-[#111113] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]"
                        >
                          Initial : {formatCurrency(wallet.initialBalance, currency, true)}
                        </button>
                        {onQuickAddInWallet && (
                          <button
                            type="button"
                            onClick={() => onQuickAddInWallet(wallet.id)}
                            className="inline-flex h-8 items-center gap-1 rounded bg-[#F2F2F5] px-2.5 text-[10.5px] font-semibold text-[#111113] transition-colors hover:bg-[#E5E5EB] dark:bg-[#222228] dark:text-[#F4F4F5] dark:hover:bg-[#2B2B33]"
                          >
                            <Plus className="h-3 w-3" />
                            <span>Saisir</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {!showNewWallet ? (
            <button
              type="button"
              onClick={() => setShowNewWallet(true)}
              className="flex h-11 w-full items-center justify-center gap-2 rounded-md bg-white text-[12px] font-semibold text-[#111113] shadow-[0_2px_10px_-4px_rgba(17,17,19,0.06)] transition-colors hover:bg-[#FAFAFC] dark:bg-[#16161A] dark:text-[#F4F4F5] dark:shadow-none dark:hover:bg-[#1F1F26]"
            >
              <Plus className="h-4 w-4" />
              <span>Ajouter un portefeuille</span>
            </button>
          ) : (
            <form
              onSubmit={handleAddWallet}
              className="space-y-3 rounded-lg bg-white p-4 shadow-[0_2px_14px_-6px_rgba(17,17,19,0.06)] dark:bg-[#16161A] dark:shadow-none sm:p-5"
            >
              <h2 className="text-[12.5px] font-semibold text-[#111113] dark:text-[#F4F4F5]">
                Nouveau portefeuille
              </h2>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <input
                  type="text"
                  value={newWalletName}
                  onChange={(e) => setNewWalletName(e.target.value)}
                  placeholder="Ex : Épargne, Wave, Orange..."
                  maxLength={40}
                  className="h-11 rounded-md bg-[#F2F2F5] px-3.5 text-[12px] text-[#111113] placeholder:text-[#8E8E96] focus:outline-none dark:bg-[#1F1F26] dark:text-[#F4F4F5]"
                />
                <SelectField
                  value={newWalletKind}
                  onChange={(e) => setNewWalletKind(e.target.value as WalletKind)}
                  leadingIcon={<Wallet className="h-4 w-4" />}
                >
                  <option value="cash">Espèces / Cash</option>
                  <option value="bank">Banque</option>
                  <option value="mobile_money">Mobile Money</option>
                  <option value="other">Autre</option>
                </SelectField>
                <input
                  type="text"
                  inputMode="decimal"
                  value={newWalletBalance}
                  onChange={(e) => setNewWalletBalance(e.target.value)}
                  placeholder={`Solde initial (${currencyMeta.symbol})`}
                  className="h-11 rounded-md bg-[#F2F2F5] px-3.5 font-mono text-[12px] text-[#111113] placeholder:font-sans placeholder:text-[#8E8E96] focus:outline-none dark:bg-[#1F1F26] dark:text-[#F4F4F5]"
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap gap-1.5">
                  {CATEGORY_COLOR_PALETTE.slice(0, 8).map((color) => (
                    <button
                      key={color}
                      type="button"
                      onClick={() => setNewWalletColor(color)}
                      aria-label={`Couleur ${color}`}
                      className={`h-7 w-7 rounded-full transition-transform ${
                        newWalletColor === color ? 'scale-110 ring-2 ring-[#111113] ring-offset-2 dark:ring-white dark:ring-offset-[#16161A]' : ''
                      }`}
                      style={{ backgroundColor: color }}
                    />
                  ))}
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setShowNewWallet(false)}
                    className="h-10 rounded-md bg-[#F2F2F5] px-4 text-[12px] font-medium text-[#3F3F46] dark:bg-[#222228] dark:text-[#E4E4E7]"
                  >
                    Annuler
                  </button>
                  <button
                    type="submit"
                    className="h-10 rounded-md bg-[#111113] px-4 text-[12px] font-semibold text-white dark:bg-[#F4F4F5] dark:text-[#0C0C0E]"
                  >
                    Créer
                  </button>
                </div>
              </div>
            </form>
          )}
        </div>
      )}

      {/* TAB 2: BUDGETS & ALERTES */}
      {tab === 'budgets' && (
        <div key="tab-budgets" className="nb-subtab-enter space-y-4">
          {budgetStatus.alerts.length > 0 && (
            <div className="nb-card-enter nb-stagger-1 space-y-2 rounded-lg bg-[#FFFBEB] p-4 dark:bg-[#2D220D]">
              <div className="flex items-center gap-2 text-[12px] font-semibold text-[#92400E] dark:text-[#FCD34D]">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>
                  {budgetStatus.alerts.length}{' '}
                  {budgetStatus.alerts.length > 1 ? 'plafonds en alerte ce mois' : 'plafond en alerte ce mois'}
                </span>
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-1.5">
                {budgetStatus.alerts.map((a) => (
                  <span
                    key={a.categoryId}
                    className={`inline-flex items-center gap-1.5 text-[11.5px] font-semibold tabular-nums ${
                      a.status === 'exceeded'
                        ? 'text-[#BE123C] dark:text-[#FDA4AF]'
                        : 'text-[#92400E] dark:text-[#FCD34D]'
                    }`}
                  >
                    <span>{a.shortLabel}</span>
                    <span className="font-mono">{a.percent}%</span>
                  </span>
                ))}
              </div>
            </div>
          )}

          <section className="nb-card-enter nb-stagger-2 space-y-4 rounded-lg bg-white p-4 shadow-[0_2px_14px_-6px_rgba(17,17,19,0.06)] dark:bg-[#16161A] dark:shadow-none sm:p-6">
            <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
              <div className="flex-1">
                <label
                  htmlFor="budget-global"
                  className="mb-1.5 block text-[11px] font-semibold text-[#6E6E77] dark:text-[#A1A1AA]"
                >
                  Plafond mensuel global ({currencyMeta.symbol})
                </label>
                <input
                  id="budget-global"
                  type="text"
                  inputMode="decimal"
                  value={globalBudgetDraft}
                  onChange={(e) => setGlobalBudgetDraft(e.target.value.replace(/[^0-9.,]/g, ''))}
                  placeholder="Ex : 250000"
                  className="h-12 w-full rounded-md bg-[#F2F2F5] px-4 font-mono text-[15.5px] font-bold text-[#111113] placeholder:font-sans placeholder:text-[12.5px] placeholder:font-normal placeholder:text-[#8E8E96] focus:outline-none dark:bg-[#1F1F26] dark:text-[#F4F4F5]"
                />
              </div>

              <button
                type="button"
                onClick={handleSaveAllBudgets}
                className="inline-flex h-12 shrink-0 items-center justify-center gap-2 rounded-md bg-[#111113] px-5 text-[12px] font-semibold text-white transition-all hover:bg-[#27272A] dark:bg-[#F4F4F5] dark:text-[#0C0C0E] dark:hover:bg-white"
              >
                <Check className="h-4 w-4" />
                <span>{budgetSavedFlash ? 'Enregistré' : 'Enregistrer'}</span>
              </button>
            </div>

            {budgetStatus.globalLimit !== undefined && (
              <div className="rounded-md bg-[#F5F5F8] p-3.5 dark:bg-[#1C1C22]">
                <div className="flex items-baseline justify-between gap-2 text-[11px]">
                  <span className="font-medium text-[#52525B] dark:text-[#D4D4D8]">
                    Consommé ce mois
                  </span>
                  <span className="font-mono font-semibold tabular-nums text-[#111113] dark:text-[#F4F4F5]">
                    {formatCurrency(budgetStatus.globalSpent, currency)} /{' '}
                    {formatCurrency(budgetStatus.globalLimit, currency)}
                  </span>
                </div>
                <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[#E4E4E9] dark:bg-[#2A2A34]">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      budgetStatus.globalStatus === 'exceeded'
                        ? 'bg-[#E11D48]'
                        : budgetStatus.globalStatus === 'warning'
                          ? 'bg-[#D97706]'
                          : 'bg-[#059669]'
                    }`}
                    style={{ width: `${Math.min((budgetStatus.globalRatio || 0) * 100, 100)}%` }}
                  />
                </div>
              </div>
            )}

            <div className="pt-2">
              <div className="mb-3 text-[11px] font-semibold text-[#6E6E77] dark:text-[#A1A1AA]">
                Plafonds par catégorie (optionnels)
              </div>
              <div className="space-y-2.5">
                {allCategories.map((cat) => {
                  const spent = monthSpentByCat.get(cat.id) || 0;
                  const savedLimit = budgets.byCategory[cat.id];
                  const ratio = savedLimit && savedLimit > 0 ? spent / savedLimit : 0;
                  const status = ratio >= 1 ? 'exceeded' : ratio >= 0.8 ? 'warning' : 'ok';

                  return (
                    <div
                      key={cat.id}
                      className="rounded-md bg-[#F7F7FA] p-3 dark:bg-[#1B1B22]"
                    >
                      <div className="flex items-center gap-3">
                        <span
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded bg-white dark:bg-[#25252E]"
                          style={{ color: cat.color }}
                        >
                          <CategoryIcon
                            category={cat.id}
                            customCategories={customCategories}
                            className="h-4 w-4"
                            strokeWidth={2}
                          />
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-[12px] font-semibold text-[#111113] dark:text-[#F4F4F5]">
                            {cat.label}
                          </div>
                          <div className="text-[10.5px] text-[#6E6E77] tabular-nums dark:text-[#A1A1AA]">
                            Dépensé ce mois : {formatCurrency(spent, currency)}
                            {savedLimit ? ` · ${Math.round(ratio * 100)}%` : ''}
                          </div>
                        </div>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={catBudgetDrafts[cat.id] || ''}
                          onChange={(e) =>
                            setCatBudgetDrafts((prev) => ({
                              ...prev,
                              [cat.id]: e.target.value.replace(/[^0-9.,]/g, ''),
                            }))
                          }
                          placeholder="Plafond"
                          aria-label={`Plafond ${cat.label}`}
                          className="h-9 w-28 shrink-0 rounded bg-white px-3 text-right font-mono text-[12px] text-[#111113] placeholder:font-sans placeholder:text-[#A1A1AA] focus:outline-none dark:bg-[#24242D] dark:text-[#F4F4F5] sm:w-32"
                        />
                      </div>

                      {savedLimit && savedLimit > 0 && (
                        <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-[#E5E5EC] dark:bg-[#2B2B36]">
                          <div
                            className={`h-full rounded-full transition-all duration-300 ${
                              status === 'exceeded'
                                ? 'bg-[#E11D48]'
                                : status === 'warning'
                                  ? 'bg-[#D97706]'
                                  : 'bg-[#059669]'
                            }`}
                            style={{ width: `${Math.min(ratio * 100, 100)}%` }}
                          />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </section>
        </div>
      )}

      {/* TAB 3: DÉPENSES & REVENUS RÉCURRENTS */}
      {tab === 'recurrences' && (
        <div key="tab-recurrences" className="nb-subtab-enter space-y-4">
          <form
            onSubmit={handleAddRecurring}
            className="nb-card-enter nb-stagger-1 space-y-3 rounded-lg bg-white p-4 shadow-[0_2px_14px_-6px_rgba(17,17,19,0.06)] dark:bg-[#16161A] dark:shadow-none sm:p-6"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[13.5px] font-semibold text-[#111113] dark:text-[#F4F4F5]">
                Nouvelle règle automatique
              </h2>
              {dueRulesCount > 0 && (
                <button
                  type="button"
                  onClick={onRunRecurringNow}
                  className="inline-flex h-8 items-center gap-1 rounded bg-[#E7F4ED] px-2.5 text-[10.5px] font-semibold text-[#047857] dark:bg-[#13221C] dark:text-[#6EE7B7]"
                >
                  <Play className="h-3 w-3" />
                  <span>Générer ({dueRulesCount})</span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-1 rounded-md bg-[#F2F2F5] p-1 dark:bg-[#1B1B20]">
              <button
                type="button"
                onClick={() => setRecType('expense')}
                className={`h-9 rounded text-[11px] font-semibold transition-all ${
                  recType === 'expense'
                    ? 'bg-white text-[#111113] shadow-[0_1px_2px_rgba(0,0,0,0.06)] dark:bg-[#2A2A32] dark:text-[#F4F4F5]'
                    : 'text-[#6E6E77] dark:text-[#A1A1AA]'
                }`}
              >
                Dépense
              </button>
              <button
                type="button"
                onClick={() => setRecType('income')}
                className={`h-9 rounded text-[11px] font-semibold transition-all ${
                  recType === 'income'
                    ? 'bg-[#059669] text-white dark:bg-[#10B981] dark:text-[#0C0C0E]'
                    : 'text-[#6E6E77] dark:text-[#A1A1AA]'
                }`}
              >
                Revenu
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <input
                type="text"
                value={recLabel}
                onChange={(e) => {
                  setRecLabel(e.target.value);
                  if (recError) setRecError('');
                }}
                placeholder={recType === 'income' ? 'Salaire mensuel...' : 'Loyer, Internet, abonnement...'}
                className="h-11 rounded-md bg-[#F2F2F5] px-3.5 text-[12px] text-[#111113] placeholder:text-[#8E8E96] focus:outline-none dark:bg-[#1F1F26] dark:text-[#F4F4F5]"
              />
              <input
                type="text"
                inputMode="decimal"
                value={recAmount}
                onChange={(e) => {
                  setRecAmount(e.target.value.replace(/[^0-9.,]/g, ''));
                  if (recError) setRecError('');
                }}
                placeholder={`Montant (${currencyMeta.symbol})`}
                className="h-11 rounded-md bg-[#F2F2F5] px-3.5 font-mono text-[12px] text-[#111113] placeholder:font-sans placeholder:text-[#8E8E96] focus:outline-none dark:bg-[#1F1F26] dark:text-[#F4F4F5]"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <SelectField
                value={recCategory}
                onChange={(e) => setRecCategory(e.target.value)}
                leadingIcon={<Tag className="h-4 w-4" />}
              >
                {allCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </SelectField>

              <SelectField
                value={recWalletId}
                onChange={(e) => setRecWalletId(e.target.value)}
                leadingIcon={<Wallet className="h-4 w-4" />}
              >
                {wallets.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </SelectField>

              <SelectField
                value={recFreq}
                onChange={(e) => setRecFreq(e.target.value as RecurringFrequency)}
                leadingIcon={<Repeat className="h-4 w-4" />}
              >
                {Object.values(RecurringFrequency).map((f) => (
                  <option key={f} value={f}>
                    {RECURRING_FREQUENCY_LABELS[f]}
                  </option>
                ))}
              </SelectField>

              <input
                type="date"
                value={recNextDate}
                onChange={(e) => setRecNextDate(e.target.value)}
                aria-label="Prochaine échéance"
                className="h-11 w-full rounded-md bg-[#F2F2F5] px-3.5 text-[12px] font-medium text-[#111113] tabular-nums focus:outline-none dark:bg-[#1F1F26] dark:text-[#F4F4F5]"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <SelectField
                value={recPayment}
                onChange={(e) => setRecPayment(e.target.value as PaymentMethod)}
                leadingIcon={<CreditCard className="h-4 w-4" />}
              >
                <option value={PaymentMethod.Virement}>Virement</option>
                <option value={PaymentMethod.Carte}>Carte bancaire</option>
                <option value={PaymentMethod.MobileMoney}>Mobile Money</option>
                <option value={PaymentMethod.Especes}>Espèces</option>
              </SelectField>

              <button
                type="submit"
                className="inline-flex h-11 items-center justify-center gap-2 rounded-md bg-[#111113] px-5 text-[12px] font-semibold text-white transition-colors hover:bg-[#27272A] dark:bg-[#F4F4F5] dark:text-[#0C0C0E] dark:hover:bg-white"
              >
                <Plus className="h-4 w-4" />
                <span>Ajouter la récurrence</span>
              </button>
            </div>

            {recError && (
              <div className="rounded-md bg-[#FFF1F2] px-3 py-2 text-[11px] font-medium text-[#BE123C] dark:bg-[#4C0519]/40 dark:text-[#FDA4AF]">
                {recError}
              </div>
            )}
          </form>

          <section className="overflow-hidden rounded-lg bg-white shadow-[0_2px_14px_-6px_rgba(17,17,19,0.06)] dark:bg-[#16161A] dark:shadow-none">
            <div className="flex items-center justify-between px-4 pb-2 pt-4 sm:px-5">
              <h2 className="text-[13.5px] font-semibold text-[#111113] dark:text-[#F4F4F5]">
                Règles actives ({recurringRules.length})
              </h2>
            </div>

            {recurringRules.length === 0 ? (
              <div className="px-6 py-10 text-center text-[12px] text-[#6E6E77] dark:text-[#A1A1AA]">
                Rien de prévu en automatique pour l’instant.
              </div>
            ) : (
              <div className="divide-y divide-[#F2F2F5] dark:divide-[#202028]">
                {recurringRules.map((rule) => {
                  const cat = getCategoryMeta(rule.category, customCategories);
                  const isInc = rule.type === 'income';
                  return (
                    <div
                      key={rule.id}
                      className={`flex items-center gap-3 px-4 py-3.5 sm:px-5 ${
                        rule.enabled ? '' : 'opacity-55'
                      }`}
                    >
                      <span
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded bg-[#F2F2F5] dark:bg-[#222228]"
                        style={{ color: isInc ? '#059669' : cat.color }}
                      >
                        <CategoryIcon
                          category={rule.category}
                          customCategories={customCategories}
                          className="h-4 w-4"
                        />
                      </span>

                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[12.5px] font-semibold text-[#111113] dark:text-[#F4F4F5]">
                          {rule.label}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[11px] text-[#6E6E77] dark:text-[#A1A1AA]">
                          <span>{RECURRING_FREQUENCY_LABELS[rule.frequency]}</span>
                          <span>·</span>
                          <span className="inline-flex items-center gap-1 tabular-nums">
                            <Calendar className="h-3 w-3" />
                            {formatDateCompact(rule.nextDueDate)}
                          </span>
                          {rule.generatedCount > 0 && (
                            <>
                              <span>·</span>
                              <span className="tabular-nums">{rule.generatedCount} ajout(s)</span>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        <span
                          className={`whitespace-nowrap font-mono text-[12px] font-bold tabular-nums ${
                            isInc
                              ? 'text-[#059669] dark:text-[#34D399]'
                              : 'text-[#111113] dark:text-[#F4F4F5]'
                          }`}
                        >
                          {isInc ? '+' : ''}
                          {formatCurrency(rule.amount, currency)}
                        </span>
                        <button
                          type="button"
                          onClick={() => onSaveRecurring({ ...rule, enabled: !rule.enabled })}
                          aria-label={rule.enabled ? 'Mettre en pause' : 'Activer'}
                          className="flex h-8 w-8 items-center justify-center rounded bg-[#F2F2F5] text-[#3F3F46] hover:bg-[#E5E5EB] dark:bg-[#222228] dark:text-[#E4E4E7]"
                        >
                          {rule.enabled ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteRecurring(rule.id)}
                          aria-label="Supprimer la règle"
                          className="flex h-8 w-8 items-center justify-center rounded bg-[#FFF1F2] text-[#E11D48] dark:bg-[#4C0519]/40 dark:text-[#FB7185]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 4: CATÉGORIES PERSONNALISÉES */}
      {tab === 'categories' && (
        <div key="tab-categories" className="nb-subtab-enter space-y-4">
          <form
            onSubmit={handleAddCategory}
            className="nb-card-enter nb-stagger-1 space-y-4 rounded-lg bg-white p-4 shadow-[0_2px_14px_-6px_rgba(17,17,19,0.06)] dark:bg-[#16161A] dark:shadow-none sm:p-6"
          >
            <h2 className="text-[13.5px] font-semibold text-[#111113] dark:text-[#F4F4F5]">
              Créer une catégorie
            </h2>

            <div className="flex items-center gap-3">
              <span
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md bg-[#F2F2F5] dark:bg-[#222228]"
                style={{ color: catColor }}
              >
                {renderCategoryGlyph(catIcon, 'h-5 w-5', 2.1)}
              </span>
              <input
                type="text"
                value={catName}
                onChange={(e) => {
                  setCatName(e.target.value);
                  if (catError) setCatError('');
                }}
                maxLength={36}
                placeholder="Ex : Abonnements, Salaire, Enfants..."
                className="h-11 min-w-0 flex-1 rounded-md bg-[#F2F2F5] px-4 text-[12px] text-[#111113] placeholder:text-[#8E8E96] focus:outline-none dark:bg-[#1F1F26] dark:text-[#F4F4F5]"
              />
            </div>

            <div>
              <span className="mb-2 block text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
                Icône
              </span>
              <div className="grid grid-cols-6 gap-1.5 sm:grid-cols-8 md:grid-cols-12">
                {CATEGORY_ICON_OPTIONS.map((opt) => {
                  const selected = catIcon === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setCatIcon(opt.id)}
                      title={opt.label}
                      aria-label={opt.label}
                      className={`flex h-10 items-center justify-center rounded-md transition-all ${
                        selected
                          ? 'bg-[#111113] text-white dark:bg-[#F4F4F5] dark:text-[#0C0C0E]'
                          : 'bg-[#F2F2F5] text-[#52525B] hover:bg-[#E7E7EC] dark:bg-[#1F1F26] dark:text-[#A1A1AA] dark:hover:bg-[#272730]'
                      }`}
                    >
                      {renderCategoryGlyph(opt.id, 'h-4 w-4', 2)}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <span className="mb-2 block text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
                Couleur
              </span>
              <div className="flex flex-wrap gap-2">
                {CATEGORY_COLOR_PALETTE.map((color) => (
                  <button
                    key={color}
                    type="button"
                    onClick={() => setCatColor(color)}
                    aria-label={`Couleur ${color}`}
                    className={`h-8 w-8 rounded-full transition-transform ${
                      catColor === color
                        ? 'scale-110 ring-2 ring-[#111113] ring-offset-2 dark:ring-white dark:ring-offset-[#16161A]'
                        : ''
                    }`}
                    style={{ backgroundColor: color }}
                  />
                ))}
              </div>
            </div>

            {catError && (
              <div className="rounded-md bg-[#FFF1F2] px-3 py-2 text-[11px] font-medium text-[#BE123C] dark:bg-[#4C0519]/40 dark:text-[#FDA4AF]">
                {catError}
              </div>
            )}

            <button
              type="submit"
              className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-md bg-[#111113] px-5 text-[12px] font-semibold text-white transition-colors hover:bg-[#27272A] dark:bg-[#F4F4F5] dark:text-[#0C0C0E] dark:hover:bg-white sm:w-auto"
            >
              <Plus className="h-4 w-4" />
              <span>Ajouter la catégorie</span>
            </button>
          </form>

          <section className="nb-card-enter nb-stagger-2 rounded-lg bg-white p-4 shadow-[0_2px_14px_-6px_rgba(17,17,19,0.06)] dark:bg-[#16161A] dark:shadow-none sm:p-5">
            <h2 className="mb-3 text-[12.5px] font-semibold text-[#111113] dark:text-[#F4F4F5]">
              Personnalisées ({customCategories.length})
            </h2>
            {customCategories.length === 0 ? (
              <p className="text-[12px] text-[#6E6E77] dark:text-[#A1A1AA]">
                Pas encore de catégorie perso.
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {customCategories.map((cat) => (
                  <div
                    key={cat.id}
                    className="flex items-center justify-between gap-2 rounded-md bg-[#F7F7FA] px-3 py-2.5 dark:bg-[#1B1B22]"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded bg-white dark:bg-[#25252E]"
                        style={{ color: cat.color }}
                      >
                        {renderCategoryGlyph(cat.icon, 'h-4 w-4', 2)}
                      </span>
                      <span className="truncate text-[12px] font-semibold text-[#111113] dark:text-[#F4F4F5]">
                        {cat.label}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => onDeleteCustomCategory(cat.id)}
                      aria-label={`Supprimer ${cat.label}`}
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded text-[#8E8E96] transition-colors hover:bg-[#FFF1F2] hover:text-[#E11D48] dark:hover:bg-[#4C0519]/40"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <h3 className="mb-2.5 mt-5 text-[11px] font-semibold text-[#6E6E77] dark:text-[#A1A1AA]">
              Catégories incluses
            </h3>
            <div className="flex flex-wrap gap-2">
              {CATEGORIES.map((cat) => (
                <div
                  key={cat.id}
                  className="inline-flex items-center gap-1.5 rounded bg-[#F2F2F5] px-2.5 py-1.5 text-[11px] font-medium text-[#3F3F46] dark:bg-[#1F1F26] dark:text-[#D4D4D8]"
                >
                  <span style={{ color: cat.color }}>
                    <CategoryIcon category={cat.id} className="h-3.5 w-3.5" />
                  </span>
                  <span>{cat.shortLabel}</span>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
