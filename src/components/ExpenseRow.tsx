import { ChevronRight } from 'lucide-react';
import {
  BudgetProject,
  CurrencyCode,
  CustomCategory,
  Expense,
  WalletAccount,
  getCategoryMeta,
  isIncomeEntry,
  resolveExpenseWalletId,
} from '../types/expense';
import { formatCurrency, formatTimeDisplay } from '../utils/format';
import { CategoryIcon } from './CategoryIcon';

interface ExpenseRowProps {
  expense: Expense;
  currency: CurrencyCode;
  customCategories?: CustomCategory[];
  wallets?: WalletAccount[];
  projects?: BudgetProject[];
  onEdit: (expense: Expense) => void;
  showDateLabel?: string;
}

export function ExpenseRow({
  expense,
  currency,
  customCategories = [],
  wallets,
  projects,
  onEdit,
  showDateLabel,
}: ExpenseRowProps) {
  const cat = getCategoryMeta(expense.category, customCategories);
  const formattedTime = formatTimeDisplay(expense.time);
  const income = isIncomeEntry(expense);
  const walletLabel = wallets
    ? wallets.find((w) => w.id === resolveExpenseWalletId(expense, wallets))?.shortName
    : undefined;
  const projectName =
    expense.projectId && projects
      ? projects.find((p) => p.id === expense.projectId)?.name
      : undefined;

  const secondaryLabel = walletLabel || (
    expense.paymentMethod === 'carte'
      ? 'Carte'
      : expense.paymentMethod === 'especes'
        ? 'Espèces'
        : expense.paymentMethod === 'mobile_money'
          ? 'Mobile'
          : 'Virem.'
  );

  return (
    <button
      type="button"
      onClick={() => onEdit(expense)}
      className="nb-row-enter group flex min-h-[62px] w-full items-center gap-3 px-4 py-3 text-left transition-all hover:bg-[#FAFAFA] active:scale-[0.992] active:bg-[#F4F4F5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#111113] dark:hover:bg-[#1B1B20] dark:active:bg-[#222228] dark:focus-visible:ring-[#F4F4F5] sm:gap-3.5 sm:px-5"
    >
      <div
        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded transition-transform duration-150 group-hover:scale-105 ${
          income
            ? 'bg-[#ECFDF5] text-[#059669] dark:bg-[#052E16]/70 dark:text-[#34D399]'
            : 'bg-[#F4F4F5] group-hover:bg-[#ECECEE] dark:bg-[#222228] dark:group-hover:bg-[#2A2A32]'
        }`}
        style={income ? undefined : { color: cat.color }}
      >
        <CategoryIcon
          category={expense.category}
          customCategories={customCategories}
          className="h-[18px] w-[18px]"
          strokeWidth={1.9}
        />
      </div>

      <div className="min-w-0 flex-1">
        <div className="truncate text-[12.5px] font-semibold tracking-tight text-[#111113] dark:text-[#F4F4F5]">
          {expense.label}
        </div>
        <div className="mt-0.5 flex items-center gap-1.5 overflow-hidden whitespace-nowrap text-[11px] text-[#6E6E77] dark:text-[#A1A1AA]">
          <span className="truncate">{cat.shortLabel}</span>
          <span className="shrink-0 text-[#D4D4D8] dark:text-[#3F3F46]" aria-hidden="true">
            ·
          </span>
          <span className="shrink-0">{secondaryLabel}</span>
          {projectName && (
            <>
              <span className="shrink-0 text-[#D4D4D8] dark:text-[#3F3F46]" aria-hidden="true">
                ·
              </span>
              <span className="truncate font-medium text-[#52525B] dark:text-[#D4D4D8]">
                {projectName}
              </span>
            </>
          )}
          {(showDateLabel || formattedTime) && (
            <>
              <span className="shrink-0 text-[#D4D4D8] dark:text-[#3F3F46]" aria-hidden="true">
                ·
              </span>
              <span className="shrink-0 tabular-nums">
                {showDateLabel || formattedTime}
              </span>
            </>
          )}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1.5 pl-1">
        <span
          className={`whitespace-nowrap font-mono text-[12.5px] font-semibold tracking-tight tabular-nums ${
            income
              ? 'text-[#059669] dark:text-[#34D399]'
              : 'text-[#111113] dark:text-[#F4F4F5]'
          }`}
        >
          {income ? `+${formatCurrency(expense.amount, currency)}` : formatCurrency(expense.amount, currency)}
        </span>
        <ChevronRight className="h-4 w-4 shrink-0 text-[#D4D4D8] transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-[#71717A] dark:text-[#3F3F46] dark:group-hover:text-[#A1A1AA]" />
      </div>
    </button>
  );
}
