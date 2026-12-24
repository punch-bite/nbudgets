import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Eye,
  EyeOff,
  Plus,
  ReceiptText,
} from 'lucide-react';
import {
  BudgetProject,
  BudgetSettings,
  CurrencyCode,
  CustomCategory,
  DEFAULT_WALLETS,
  Expense,
  SavingsGoalSettings,
  WalletAccount,
  isIncomeEntry,
} from '../types/expense';
import { computeWalletBalances } from '../utils/finance';
import {
  DAY_SHORT_FR,
  formatCurrency,
  formatDateHeading,
  getQuarterIndex,
  getRecentDays,
  getTodayKey,
  parseDateKey,
} from '../utils/format';
import { ExpenseForm, ExpenseFormValues } from './ExpenseForm';
import { ExpenseRow } from './ExpenseRow';

const BALANCE_HIDDEN_KEY = 'nbudget_balance_hidden_v1';
const BALANCE_VISIBILITY_EVENT = 'nbudget:balance-visibility';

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

interface HomeViewProps {
  expenses: Expense[];
  currency: CurrencyCode;
  customCategories?: CustomCategory[];
  wallets?: WalletAccount[];
  projects?: BudgetProject[];
  budgets?: BudgetSettings;
  savingsGoal?: SavingsGoalSettings;
  selectedDate: string;
  onSelectDate: (dateKey: string) => void;
  onAddExpense: (values: ExpenseFormValues) => void;
  onEditExpense: (expense: Expense) => void;
  onOpenDashboard: () => void;
  onOpenAddTab: () => void;
  onOpenWallets?: () => void;
}

export function HomeView({
  expenses,
  currency,
  customCategories = [],
  wallets = DEFAULT_WALLETS,
  projects = [],
  selectedDate,
  onSelectDate,
  onAddExpense,
  onEditExpense,
  onOpenDashboard,
  onOpenAddTab,
  onOpenWallets,
}: HomeViewProps) {
  const todayKey = getTodayKey();
  const recentDays = useMemo(() => getRecentDays(7, todayKey), [todayKey]);

  const [balanceHidden, setBalanceHidden] = useState<boolean>(() => readBalanceHidden());

  useEffect(() => {
    const onSync = (event: Event) => {
      const custom = event as CustomEvent<boolean>;
      if (typeof custom.detail === 'boolean') {
        setBalanceHidden(custom.detail);
      } else {
        setBalanceHidden(readBalanceHidden());
      }
    };
    window.addEventListener(BALANCE_VISIBILITY_EVENT, onSync);
    return () => window.removeEventListener(BALANCE_VISIBILITY_EVENT, onSync);
  }, []);

  const toggleBalanceHidden = useCallback(() => {
    setBalanceHidden((prev) => {
      const next = !prev;
      writeBalanceHidden(next);
      return next;
    });
  }, []);

  const instantBalance = useMemo(() => {
    const walletSummaries = computeWalletBalances(wallets, expenses);
    return walletSummaries.reduce((sum, w) => sum + w.balance, 0);
  }, [wallets, expenses]);

  const { dayExpenses, dayTotal, dayIncome, monthTotal, quarterTotal, yearTotal, currentQuarter } =
    useMemo(() => {
      const now = new Date();
      const curYear = now.getFullYear();
      const curMonth = now.getMonth();
      const curQuarter = getQuarterIndex(curMonth);

      let mSum = 0;
      let qSum = 0;
      let ySum = 0;
      const itemsForDay: Expense[] = [];

      for (const expense of expenses) {
        const d = parseDateKey(expense.date);
        const income = isIncomeEntry(expense);
        if (!income && d.getFullYear() === curYear) {
          ySum += expense.amount;
          if (getQuarterIndex(d.getMonth()) === curQuarter) {
            qSum += expense.amount;
          }
          if (d.getMonth() === curMonth) {
            mSum += expense.amount;
          }
        }
        if (expense.date === selectedDate) {
          itemsForDay.push(expense);
        }
      }

      itemsForDay.sort((a, b) => {
        if ((b.time || '') !== (a.time || '')) {
          return (b.time || '').localeCompare(a.time || '');
        }
        return b.createdAt - a.createdAt;
      });

      let dTotal = 0;
      let dIncome = 0;
      for (const e of itemsForDay) {
        if (isIncomeEntry(e)) dIncome += e.amount;
        else dTotal += e.amount;
      }

      return {
        dayExpenses: itemsForDay,
        dayTotal: dTotal,
        dayIncome: dIncome,
        monthTotal: mSum,
        quarterTotal: qSum,
        yearTotal: ySum,
        currentQuarter: curQuarter + 1,
      };
    }, [expenses, selectedDate]);

  const dayTotalsMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const e of expenses) {
      map.set(e.date, (map.get(e.date) || 0) + e.amount);
    }
    return map;
  }, [expenses]);

  const curYear = new Date().getFullYear();

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      {/* Compact single-row header with quiet inline balance */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="nb-text-reveal truncate text-[20px] font-bold tracking-[-0.03em] text-[#111113] dark:text-[#F4F4F5] sm:text-[22px]">
            {formatDateHeading(selectedDate)}
          </h1>
          <div className="nb-text-reveal-delay mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12.5px] text-[#6E6E77] dark:text-[#A1A1AA]">
            <button
              type="button"
              onClick={() => onOpenWallets?.()}
              disabled={!onOpenWallets}
              className="inline-flex items-center gap-1.5 transition-colors hover:text-[#111113] disabled:cursor-default dark:hover:text-[#F4F4F5]"
            >
              <span>Solde</span>
              <span className="font-mono font-semibold tabular-nums text-[#111113] dark:text-[#F4F4F5]">
                {balanceHidden ? '•••••' : formatCurrency(instantBalance, currency)}
              </span>
            </button>
            <button
              type="button"
              onClick={toggleBalanceHidden}
              aria-label={balanceHidden ? 'Afficher le solde' : 'Masquer le solde'}
              className="inline-flex h-6 w-6 items-center justify-center rounded text-[#8E8E96] transition-colors hover:text-[#111113] dark:text-[#71717A] dark:hover:text-[#F4F4F5]"
            >
              {balanceHidden ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
            </button>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">
              {dayExpenses.length} {dayExpenses.length > 1 ? 'entrées' : 'entrée'}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenAddTab}
          className="nb-btn-accent nb-nav-item inline-flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-4 text-[13px] font-semibold transition-all active:scale-[0.985] lg:hidden"
        >
          <Plus className="h-4 w-4 shrink-0" strokeWidth={2.3} />
          <span>Ajouter</span>
        </button>
      </div>

      {/* Single flat 4-column horizon KPI strip */}
      <section className="nb-card-3d nb-card-enter nb-stagger-1 grid grid-cols-2 divide-x divide-y divide-black/[0.06] rounded-xl border border-black/[0.06] bg-white dark:divide-white/[0.07] dark:border-white/[0.07] dark:bg-[#16161A] sm:grid-cols-4 sm:divide-y-0">
        <div className="p-4 sm:p-5">
          <p className="text-[12px] text-[#6E6E77] dark:text-[#A1A1AA]">Dépenses du jour</p>
          <p className="mt-1.5 truncate font-mono text-[19px] font-bold tracking-[-0.025em] text-[#111113] tabular-nums dark:text-[#F4F4F5] sm:text-[21px]">
            {formatCurrency(dayTotal, currency)}
          </p>
          {dayIncome > 0 && (
            <p className="mt-1 truncate font-mono text-[11.5px] font-medium text-[#059669] tabular-nums dark:text-[#34D399]">
              +{formatCurrency(dayIncome, currency)}
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={onOpenDashboard}
          className="p-4 text-left transition-colors hover:bg-[#FAFAFC] dark:hover:bg-[#1C1C22] sm:p-5"
        >
          <p className="text-[12px] text-[#6E6E77] dark:text-[#A1A1AA]">Mois</p>
          <p className="mt-1.5 truncate font-mono text-[19px] font-bold tracking-[-0.025em] text-[#111113] tabular-nums dark:text-[#F4F4F5] sm:text-[21px]">
            {formatCurrency(monthTotal, currency, true)}
          </p>
        </button>

        <button
          type="button"
          onClick={onOpenDashboard}
          className="p-4 text-left transition-colors hover:bg-[#FAFAFC] dark:hover:bg-[#1C1C22] sm:p-5"
        >
          <p className="text-[12px] text-[#6E6E77] dark:text-[#A1A1AA]">Trimestre T{currentQuarter}</p>
          <p className="mt-1.5 truncate font-mono text-[19px] font-bold tracking-[-0.025em] text-[#111113] tabular-nums dark:text-[#F4F4F5] sm:text-[21px]">
            {formatCurrency(quarterTotal, currency, true)}
          </p>
        </button>

        <button
          type="button"
          onClick={onOpenDashboard}
          className="p-4 text-left transition-colors hover:bg-[#FAFAFC] dark:hover:bg-[#1C1C22] sm:rounded-r-xl sm:p-5"
        >
          <p className="text-[12px] text-[#6E6E77] dark:text-[#A1A1AA]">Année {curYear}</p>
          <p className="mt-1.5 truncate font-mono text-[19px] font-bold tracking-[-0.025em] text-[#111113] tabular-nums dark:text-[#F4F4F5] sm:text-[21px]">
            {formatCurrency(yearTotal, currency, true)}
          </p>
        </button>
      </section>

      {/* Single flat 7-day strip */}
      <div
        className="nb-card-enter nb-stagger-2 flex gap-1 overflow-x-auto rounded-xl border border-black/[0.06] bg-white p-1.5 no-scrollbar dark:border-white/[0.07] dark:bg-[#16161A]"
        role="tablist"
        aria-label="Sélection du jour"
      >
        {recentDays.map((dayKey) => {
          const d = parseDateKey(dayKey);
          const isSelected = dayKey === selectedDate;
          const hasEntries = (dayTotalsMap.get(dayKey) || 0) > 0;
          return (
            <button
              key={dayKey}
              type="button"
              role="tab"
              aria-selected={isSelected}
              onClick={() => onSelectDate(dayKey)}
              className={`nb-nav-item flex min-w-[44px] flex-1 flex-col items-center justify-center rounded-lg px-2 py-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111113] dark:focus-visible:ring-[#F4F4F5] ${
                isSelected
                  ? 'nb-btn-accent'
                  : 'text-[#27272A] hover:bg-[#F6F6F9] dark:text-[#E4E4E7] dark:hover:bg-[#1F1F26]'
              }`}
            >
              <span
                className={`whitespace-nowrap text-[10.5px] font-medium ${
                  isSelected ? 'opacity-80' : 'text-[#8E8E96] dark:text-[#71717A]'
                }`}
              >
                {DAY_SHORT_FR[d.getDay()]}
              </span>
              <span className="mt-0.5 font-mono text-[13px] font-semibold tabular-nums">
                {d.getDate()}
              </span>
              <span
                className={`mt-1 h-1 w-1 rounded-full ${
                  hasEntries
                    ? isSelected
                      ? 'bg-[#34D399] dark:bg-[#059669]'
                      : 'bg-[#059669] dark:bg-[#34D399]'
                    : 'bg-transparent'
                }`}
                aria-hidden="true"
              />
            </button>
          );
        })}
      </div>

      {/* Airy Main Content Split */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        <section
          key={selectedDate}
          className="nb-subtab-enter nb-card-3d overflow-hidden rounded-xl border border-black/[0.06] bg-white dark:border-white/[0.07] dark:bg-[#16161A] lg:col-span-7"
        >
          <div className="flex items-center justify-between gap-2 border-b border-black/[0.05] px-5 py-4 dark:border-white/[0.06]">
            <h2 className="text-[14.5px] font-semibold tracking-[-0.01em] text-[#111113] dark:text-[#F4F4F5]">
              Opérations
            </h2>
            <span className="font-mono text-[12px] text-[#8E8E96] tabular-nums dark:text-[#71717A]">
              {dayExpenses.length}
            </span>
          </div>

          {dayExpenses.length === 0 ? (
            <div className="flex flex-col items-center px-6 py-14 text-center">
              <ReceiptText className="h-6 w-6 text-[#A1A1AA]" strokeWidth={1.7} />
              <p className="mt-3 text-[13.5px] font-medium text-[#111113] dark:text-[#F4F4F5]">
                Aucune opération ce jour
              </p>
              <p className="mt-1 max-w-xs text-[12.5px] text-[#6E6E77] dark:text-[#A1A1AA]">
                Ajoutez vos achats ou revenus du quotidien pour suivre votre budget.
              </p>
              <button
                type="button"
                onClick={onOpenAddTab}
                className="mt-5 inline-flex h-10 items-center gap-1.5 whitespace-nowrap rounded-lg border border-black/[0.08] px-4 text-[13px] font-medium text-[#111113] transition-colors hover:bg-[#FAFAFC] dark:border-white/[0.1] dark:text-[#F4F4F5] dark:hover:bg-[#1F1F26] lg:hidden"
              >
                <Plus className="h-4 w-4" />
                <span>Ajouter</span>
              </button>
            </div>
          ) : (
            <div className="py-1.5">
              {dayExpenses.map((expense) => (
                <ExpenseRow
                  key={expense.id}
                  expense={expense}
                  currency={currency}
                  customCategories={customCategories}
                  wallets={wallets}
                  projects={projects}
                  onEdit={onEditExpense}
                />
              ))}
            </div>
          )}
        </section>

        <section className="nb-card-3d nb-card-enter nb-stagger-4 hidden rounded-xl border border-black/[0.06] bg-white p-6 dark:border-white/[0.07] dark:bg-[#16161A] lg:col-span-5 lg:block">
          <h2 className="mb-4 text-[14.5px] font-semibold tracking-[-0.01em] text-[#111113] dark:text-[#F4F4F5]">
            Saisie rapide
          </h2>
          <ExpenseForm
            currency={currency}
            defaultDate={selectedDate}
            customCategories={customCategories}
            wallets={wallets}
            projects={projects}
            onSubmit={onAddExpense}
            compact
            submitLabel="Ajouter"
          />
        </section>
      </div>
    </div>
  );
}
