import { useMemo } from 'react';
import {
  ArrowUpRight,
  Calendar,
  CalendarDays,
  CalendarRange,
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
import { InstantBalanceWidget } from './InstantBalanceWidget';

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
  budgets = { byCategory: {}, updatedAt: 0 },
  savingsGoal = { updatedAt: 0 },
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
    <div className="space-y-4 sm:space-y-5">
      {/* Compact Instant Balance Summary Widget */}
      <InstantBalanceWidget
        expenses={expenses}
        currency={currency}
        wallets={wallets}
        budgets={budgets}
        savingsGoal={savingsGoal}
        customCategories={customCategories}
        variant="compact"
        onOpenWallets={onOpenWallets}
        onAddClick={onOpenAddTab}
      />

      {/* Borderless Elevated Hero Balance */}
      <section className="overflow-hidden rounded-lg bg-white shadow-[0_2px_14px_-6px_rgba(17,17,19,0.06)] dark:bg-[#16161A] dark:shadow-none">
        <div className="flex items-center justify-between gap-3 p-5 sm:items-end sm:p-6">
          <div className="min-w-0">
            <div className="truncate text-[12px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
              {formatDateHeading(selectedDate)}
            </div>
            <div className="mt-1.5 whitespace-nowrap font-mono text-[clamp(1.85rem,6vw,2.75rem)] font-bold leading-none tracking-[-0.04em] text-[#111113] tabular-nums dark:text-[#F4F4F5]">
              {formatCurrency(dayTotal, currency)}
            </div>
            <div className="mt-2 flex items-center gap-2 whitespace-nowrap text-[11px] text-[#8E8E96] tabular-nums dark:text-[#71717A]">
              <span>
                {dayExpenses.length} {dayExpenses.length > 1 ? 'entrées' : 'entrée'}
              </span>
              {dayIncome > 0 && (
                <span className="font-mono font-semibold text-[#059669] dark:text-[#34D399]">
                  · +{formatCurrency(dayIncome, currency)}
                </span>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenAddTab}
            className="nb-btn-accent inline-flex h-11 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-4 text-[12px] font-semibold transition-all duration-150 active:scale-[0.985] lg:hidden"
          >
            <Plus className="h-4 w-4 shrink-0" strokeWidth={2.4} />
            <span>Ajouter</span>
          </button>
        </div>

        {/* Tonal 3-Horizon Strip */}
        <div className="grid grid-cols-3 gap-2 px-3 pb-3 sm:gap-2.5 sm:px-5 sm:pb-5">
          <button
            type="button"
            onClick={onOpenDashboard}
            className="group min-w-0 rounded-md bg-[#E7F4ED] px-3 py-3 text-left transition-colors hover:bg-[#DAEEE3] dark:bg-[#13221C] dark:hover:bg-[#182B23] sm:px-4 sm:py-3.5"
          >
            <div className="flex items-center justify-between gap-1 text-[10.5px] font-semibold text-[#1E563B] dark:text-[#6EE7B7] sm:text-[11px]">
              <span className="inline-flex items-center gap-1 whitespace-nowrap">
                <Calendar className="h-3.5 w-3.5 shrink-0" />
                <span>Mois</span>
              </span>
              <ArrowUpRight className="hidden h-3.5 w-3.5 shrink-0 opacity-50 transition-opacity group-hover:opacity-100 sm:block" />
            </div>
            <div className="mt-1.5 truncate whitespace-nowrap font-mono text-[12px] font-bold tracking-tight text-[#0D2E1E] tabular-nums dark:text-[#ECFDF5] sm:text-[15px]">
              {formatCurrency(monthTotal, currency)}
            </div>
          </button>

          <button
            type="button"
            onClick={onOpenDashboard}
            className="group min-w-0 rounded-md bg-[#EAF1FA] px-3 py-3 text-left transition-colors hover:bg-[#DDE7F6] dark:bg-[#151D2B] dark:hover:bg-[#1A2436] sm:px-4 sm:py-3.5"
          >
            <div className="flex items-center justify-between gap-1 text-[10.5px] font-semibold text-[#23457A] dark:text-[#93C5FD] sm:text-[11px]">
              <span className="inline-flex items-center gap-1 whitespace-nowrap">
                <CalendarRange className="h-3.5 w-3.5 shrink-0" />
                <span>T{currentQuarter}</span>
              </span>
              <ArrowUpRight className="hidden h-3.5 w-3.5 shrink-0 opacity-50 transition-opacity group-hover:opacity-100 sm:block" />
            </div>
            <div className="mt-1.5 truncate whitespace-nowrap font-mono text-[12px] font-bold tracking-tight text-[#102340] tabular-nums dark:text-[#EFF6FF] sm:text-[15px]">
              {formatCurrency(quarterTotal, currency)}
            </div>
          </button>

          <button
            type="button"
            onClick={onOpenDashboard}
            className="group min-w-0 rounded-md bg-[#F6EFE6] px-3 py-3 text-left transition-colors hover:bg-[#EDE2D4] dark:bg-[#221D17] dark:hover:bg-[#2B241D] sm:px-4 sm:py-3.5"
          >
            <div className="flex items-center justify-between gap-1 text-[10.5px] font-semibold text-[#6E491E] dark:text-[#FCD34D] sm:text-[11px]">
              <span className="inline-flex items-center gap-1 whitespace-nowrap">
                <CalendarDays className="h-3.5 w-3.5 shrink-0" />
                <span>{curYear}</span>
              </span>
              <ArrowUpRight className="hidden h-3.5 w-3.5 shrink-0 opacity-50 transition-opacity group-hover:opacity-100 sm:block" />
            </div>
            <div className="mt-1.5 truncate whitespace-nowrap font-mono text-[12px] font-bold tracking-tight text-[#2F1E0A] tabular-nums dark:text-[#FFFBEB] sm:text-[15px]">
              {formatCurrency(yearTotal, currency)}
            </div>
          </button>
        </div>
      </section>

      {/* Borderless Horizontal 7-Day Selector */}
      <div
        className="flex gap-1.5 overflow-x-auto pb-1 no-scrollbar sm:gap-2"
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
              className={`flex min-w-[46px] flex-1 flex-col items-center justify-center rounded-md px-1.5 py-2.5 transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111113] dark:focus-visible:ring-[#F4F4F5] sm:px-2 ${
                isSelected
                  ? 'nb-btn-accent shadow-[0_6px_16px_-10px_rgba(17,17,19,0.4)] dark:shadow-none'
                  : 'bg-white text-[#27272A] shadow-[0_1px_6px_-2px_rgba(17,17,19,0.05)] hover:bg-[#FAFAFC] dark:bg-[#16161A] dark:text-[#E4E4E7] dark:shadow-none dark:hover:bg-[#1E1E24]'
              }`}
            >
              <span
                className={`whitespace-nowrap text-[10px] font-medium sm:text-[10.5px] ${
                  isSelected
                    ? 'opacity-75'
                    : 'text-[#8E8E96] dark:text-[#71717A]'
                }`}
              >
                {DAY_SHORT_FR[d.getDay()]}
              </span>
              <span className="mt-0.5 font-mono text-[12.5px] font-semibold tabular-nums sm:text-[13.5px]">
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

      {/* Main Content Split */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <section className="overflow-hidden rounded-lg bg-white shadow-[0_2px_14px_-6px_rgba(17,17,19,0.06)] dark:bg-[#16161A] dark:shadow-none lg:col-span-7">
          <div className="flex items-center justify-between gap-2 px-4 pb-2 pt-4 sm:px-5 sm:pt-5">
            <h2 className="inline-flex items-center gap-2 whitespace-nowrap text-[13.5px] font-semibold tracking-tight text-[#111113] dark:text-[#F4F4F5]">
              <ReceiptText className="h-4 w-4 text-[#8E8E96] dark:text-[#71717A]" />
              <span>Opérations</span>
            </h2>
            <span className="whitespace-nowrap font-mono text-[11px] text-[#8E8E96] tabular-nums dark:text-[#71717A]">
              {dayExpenses.length}
            </span>
          </div>

          {dayExpenses.length === 0 ? (
            <div className="flex flex-col items-center px-6 py-12 text-center sm:py-16">
              <div className="flex h-12 w-12 items-center justify-center rounded-md bg-[#F2F2F5] text-[#8E8E96] dark:bg-[#222228] dark:text-[#71717A]">
                <ReceiptText className="h-5 w-5" strokeWidth={1.8} />
              </div>
              <p className="mt-3 whitespace-nowrap text-[12.5px] font-semibold text-[#111113] dark:text-[#F4F4F5]">
                Aucune opération
              </p>
              <p className="mt-1 hidden max-w-xs text-[12px] text-[#6E6E77] dark:text-[#A1A1AA] sm:block">
                Ajoutez vos achats ou revenus du quotidien pour suivre votre budget.
              </p>
              <button
                type="button"
                onClick={onOpenAddTab}
                className="mt-4 inline-flex h-10 items-center gap-1.5 whitespace-nowrap rounded-md bg-[#F2F2F5] px-4 text-[12px] font-semibold text-[#111113] transition-colors hover:bg-[#E7E7EC] dark:bg-[#222228] dark:text-[#F4F4F5] dark:hover:bg-[#2B2B33] lg:hidden"
              >
                <Plus className="h-4 w-4" />
                <span>Ajouter</span>
              </button>
            </div>
          ) : (
            <div className="pb-2">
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

        <section className="hidden rounded-lg bg-white p-5 shadow-[0_2px_14px_-6px_rgba(17,17,19,0.06)] dark:bg-[#16161A] dark:shadow-none lg:col-span-5 lg:block">
          <h2 className="mb-4 text-[13.5px] font-semibold tracking-tight text-[#111113] dark:text-[#F4F4F5]">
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
