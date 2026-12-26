import { useMemo, useState } from 'react';
import {
  CreditCard,
  Download,
  FileText,
  FolderKanban,
  History,
  Plus,
  Search,
  Tag,
  Wallet,
  X,
} from 'lucide-react';
import {
  BudgetProject,
  CurrencyCode,
  CustomCategory,
  DEFAULT_WALLETS,
  Expense,
  PAYMENT_METHODS,
  PaymentMethod,
  WalletAccount,
  getAllCategories,
  isIncomeEntry,
  resolveExpenseWalletId,
} from '../types/expense';
import { exportExpensesToCsv, formatCurrency, formatDateHeading } from '../utils/format';
import { ExpenseRow } from './ExpenseRow';
import { SelectField } from './SelectField';

interface HistoryViewProps {
  expenses: Expense[];
  currency: CurrencyCode;
  customCategories?: CustomCategory[];
  wallets?: WalletAccount[];
  projects?: BudgetProject[];
  onEditExpense: (expense: Expense) => void;
  onAddClick: () => void;
  onOpenReport?: () => void;
}

export function HistoryView({
  expenses,
  currency,
  customCategories = [],
  wallets = DEFAULT_WALLETS,
  projects = [],
  onEditExpense,
  onAddClick,
  onOpenReport,
}: HistoryViewProps) {
  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | 'expense' | 'income'>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [walletFilter, setWalletFilter] = useState<string>('all');
  const [paymentFilter, setPaymentFilter] = useState<'all' | PaymentMethod>('all');
  const [projectFilter, setProjectFilter] = useState<string>('all');

  const allCategories = useMemo(
    () => getAllCategories(customCategories),
    [customCategories]
  );

  const filteredExpenses = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    return expenses
      .filter((e) => {
        if (typeFilter === 'income' && !isIncomeEntry(e)) return false;
        if (typeFilter === 'expense' && isIncomeEntry(e)) return false;
        if (categoryFilter !== 'all' && e.category !== categoryFilter) return false;
        if (walletFilter !== 'all' && resolveExpenseWalletId(e, wallets) !== walletFilter) {
          return false;
        }
        if (paymentFilter !== 'all' && e.paymentMethod !== paymentFilter) return false;
        if (projectFilter !== 'all' && e.projectId !== projectFilter) return false;
        if (normalizedQuery) {
          const matchLabel = e.label.toLowerCase().includes(normalizedQuery);
          const matchNote = (e.note || '').toLowerCase().includes(normalizedQuery);
          if (!matchLabel && !matchNote) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (a.date !== b.date) return b.date.localeCompare(a.date);
        if ((b.time || '') !== (a.time || '')) {
          return (b.time || '').localeCompare(a.time || '');
        }
        return b.createdAt - a.createdAt;
      });
  }, [expenses, query, typeFilter, categoryFilter, walletFilter, paymentFilter, projectFilter, wallets]);

  const groupedByDate = useMemo(() => {
    const groups: { date: string; items: Expense[]; expenseTotal: number; incomeTotal: number }[] = [];
    const indexMap = new Map<string, number>();

    for (const item of filteredExpenses) {
      const idx = indexMap.get(item.date);
      const isInc = isIncomeEntry(item);
      if (idx === undefined) {
        indexMap.set(item.date, groups.length);
        groups.push({
          date: item.date,
          items: [item],
          expenseTotal: isInc ? 0 : item.amount,
          incomeTotal: isInc ? item.amount : 0,
        });
      } else {
        groups[idx].items.push(item);
        if (isInc) groups[idx].incomeTotal += item.amount;
        else groups[idx].expenseTotal += item.amount;
      }
    }

    return groups;
  }, [filteredExpenses]);

  const { filteredExpenseTotal, filteredIncomeTotal } = useMemo(() => {
    let exp = 0;
    let inc = 0;
    for (const e of filteredExpenses) {
      if (isIncomeEntry(e)) inc += e.amount;
      else exp += e.amount;
    }
    return { filteredExpenseTotal: exp, filteredIncomeTotal: inc };
  }, [filteredExpenses]);

  const hasFilters =
    Boolean(query.trim()) ||
    typeFilter !== 'all' ||
    categoryFilter !== 'all' ||
    walletFilter !== 'all' ||
    paymentFilter !== 'all' ||
    projectFilter !== 'all';

  return (
    <div className="space-y-4 sm:space-y-5">
      <div className="flex items-center justify-between gap-3 px-0.5">
        <div>
          <h1 className="nb-text-reveal whitespace-nowrap text-[19px] font-bold tracking-[-0.03em] text-[#111113] dark:text-[#F4F4F5] sm:text-[22px]">
            Journal
          </h1>
          <p className="nb-text-reveal-delay mt-0.5 hidden text-[12px] text-[#6E6E77] dark:text-[#A1A1AA] sm:block">
            Recherchez, filtrez ou exportez vos dépenses et revenus locaux.
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {onOpenReport && (
            <button
              type="button"
              onClick={onOpenReport}
              aria-label="Ouvrir le rapport annuel"
              title="Rapport"
              className="nb-btn-accent inline-flex h-10 w-10 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-md text-[12px] font-semibold transition-colors sm:w-auto sm:px-4"
            >
              <FileText className="h-4 w-4 shrink-0" />
              <span className="hidden sm:inline">Rapport</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => exportExpensesToCsv(filteredExpenses, currency, customCategories)}
            disabled={filteredExpenses.length === 0}
            aria-label="Exporter en tableur"
            title="Exporter en tableur"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-md bg-white text-[12px] font-semibold text-[#111113] shadow-[0_2px_10px_-4px_rgba(17,17,19,0.08)] transition-colors hover:bg-[#FAFAFC] disabled:cursor-not-allowed disabled:opacity-40 dark:bg-[#16161A] dark:text-[#F4F4F5] dark:shadow-none dark:hover:bg-[#1F1F26] sm:w-auto sm:px-4"
          >
            <Download className="h-4 w-4 shrink-0" />
            <span className="hidden sm:inline">Exporter tableur</span>
          </button>
        </div>
      </div>

      {/* Borderless Tonal Filters */}
      <div className="nb-card-enter nb-stagger-1 space-y-2.5 rounded-lg bg-white p-4 shadow-[0_2px_14px_-6px_rgba(17,17,19,0.06)] dark:bg-[#16161A] dark:shadow-none sm:space-y-3 sm:p-5">
        <div className="grid grid-cols-3 gap-1 rounded-md bg-[#F2F2F5] p-1 dark:bg-[#1B1B20]">
          {(
            [
              { id: 'all', label: 'Tout' },
              { id: 'expense', label: 'Dépenses' },
              { id: 'income', label: 'Revenus' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTypeFilter(t.id)}
              className={`h-8 whitespace-nowrap rounded text-[11px] font-semibold transition-all ${
                typeFilter === t.id
                  ? 'bg-white text-[#111113] shadow-[0_1px_2px_rgba(0,0,0,0.06)] dark:bg-[#2A2A32] dark:text-[#F4F4F5]'
                  : 'text-[#6E6E77] hover:text-[#111113] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8E8E96] dark:text-[#71717A]" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Rechercher..."
            aria-label="Rechercher une opération"
            className="h-11 w-full rounded-md bg-[#F2F2F5] pl-10 pr-10 text-sm text-[#111113] placeholder:text-[#8E8E96] transition-colors focus:bg-[#E9E9EE] focus:outline-none dark:bg-[#1F1F26] dark:text-[#F4F4F5] dark:placeholder:text-[#71717A] dark:focus:bg-[#26262F] sm:h-12"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Effacer"
              className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded text-[#6E6E77] hover:bg-[#E2E2E8] dark:text-[#A1A1AA] dark:hover:bg-[#31313B]"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <div
          className={`grid grid-cols-1 gap-2 sm:gap-3 ${
            projects.length > 0 ? 'sm:grid-cols-2 lg:grid-cols-4' : 'sm:grid-cols-3'
          }`}
        >
          <SelectField
            compact
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            aria-label="Filtrer par catégorie"
            leadingIcon={<Tag className="h-3.5 w-3.5" />}
          >
            <option value="all">Catégories</option>
            {allCategories.map((cat) => (
              <option key={cat.id} value={cat.id}>
                {cat.shortLabel}
              </option>
            ))}
          </SelectField>

          <SelectField
            compact
            value={walletFilter}
            onChange={(e) => setWalletFilter(e.target.value)}
            aria-label="Filtrer par portefeuille"
            leadingIcon={<Wallet className="h-3.5 w-3.5" />}
          >
            <option value="all">Portefeuilles</option>
            {wallets.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </SelectField>

          <SelectField
            compact
            value={paymentFilter}
            onChange={(e) => setPaymentFilter(e.target.value as 'all' | PaymentMethod)}
            aria-label="Filtrer par mode de paiement"
            leadingIcon={<CreditCard className="h-3.5 w-3.5" />}
          >
            <option value="all">Paiements</option>
            {PAYMENT_METHODS.map((m) => (
              <option key={m.id} value={m.id}>
                {m.id === 'carte' ? 'Carte' : m.id === 'mobile_money' ? 'Mobile' : m.label}
              </option>
            ))}
          </SelectField>

          {projects.length > 0 && (
            <SelectField
              compact
              value={projectFilter}
              onChange={(e) => setProjectFilter(e.target.value)}
              aria-label="Filtrer par projet"
              leadingIcon={<FolderKanban className="h-3.5 w-3.5" />}
            >
              <option value="all">Projets</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </SelectField>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-[#6E6E77] dark:text-[#A1A1AA]">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 tabular-nums">
            <span className="whitespace-nowrap">
              {filteredExpenses.length} {filteredExpenses.length > 1 ? 'opérations' : 'opération'}
            </span>
            {typeFilter !== 'income' && (
              <span className="whitespace-nowrap">
                · Dépenses{' '}
                <strong className="font-mono font-semibold text-[#111113] dark:text-[#F4F4F5]">
                  {formatCurrency(filteredExpenseTotal, currency)}
                </strong>
              </span>
            )}
            {filteredIncomeTotal > 0 && typeFilter !== 'expense' && (
              <span className="whitespace-nowrap">
                · Revenus{' '}
                <strong className="font-mono font-semibold text-[#059669] dark:text-[#34D399]">
                  +{formatCurrency(filteredIncomeTotal, currency)}
                </strong>
              </span>
            )}
          </div>
          {hasFilters && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setTypeFilter('all');
                setCategoryFilter('all');
                setWalletFilter('all');
                setPaymentFilter('all');
                setProjectFilter('all');
              }}
              className="shrink-0 whitespace-nowrap font-semibold text-[#059669] hover:underline dark:text-[#34D399]"
            >
              Effacer
            </button>
          )}
        </div>
      </div>

      {/* Grouped List */}
      {groupedByDate.length === 0 ? (
        <div className="flex flex-col items-center rounded-lg bg-white px-6 py-12 text-center shadow-[0_2px_14px_-6px_rgba(17,17,19,0.06)] dark:bg-[#16161A] dark:shadow-none sm:py-16">
          <div className="flex h-12 w-12 items-center justify-center rounded-md bg-[#F2F2F5] text-[#8E8E96] dark:bg-[#222228] dark:text-[#71717A]">
            <History className="h-5 w-5" strokeWidth={1.8} />
          </div>
          <h2 className="mt-3 whitespace-nowrap text-[13.5px] font-semibold tracking-tight text-[#111113] dark:text-[#F4F4F5]">
            {expenses.length === 0 ? 'Rien noté pour le moment' : 'Rien ne correspond'}
          </h2>
          {expenses.length === 0 && (
            <button
              type="button"
              onClick={onAddClick}
              className="mt-4 inline-flex h-10 items-center gap-1.5 whitespace-nowrap rounded-md bg-[#111113] px-5 text-[12px] font-semibold text-white transition-all hover:bg-[#27272A] dark:bg-[#F4F4F5] dark:text-[#0C0C0E] dark:hover:bg-white"
            >
              <Plus className="h-4 w-4" />
              <span>Ajouter</span>
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3.5">
          {groupedByDate.map((group) => (
            <section
              key={group.date}
              className="nb-card-3d nb-card-enter nb-stagger-2 overflow-hidden rounded-lg bg-white shadow-[0_2px_14px_-6px_rgba(17,17,19,0.06)] dark:bg-[#16161A] dark:shadow-none"
            >
              <div className="flex items-center justify-between gap-2 bg-[#F7F7FA] px-4 py-2.5 dark:bg-[#1B1B22] sm:px-5 sm:py-3">
                <h2 className="truncate whitespace-nowrap text-[11px] font-semibold text-[#52525B] dark:text-[#D4D4D8]">
                  {formatDateHeading(group.date)}
                </h2>
                <div className="flex shrink-0 items-center gap-2 whitespace-nowrap font-mono text-[11px] font-bold tabular-nums">
                  {group.incomeTotal > 0 && (
                    <span className="text-[#059669] dark:text-[#34D399]">
                      +{formatCurrency(group.incomeTotal, currency)}
                    </span>
                  )}
                  {group.expenseTotal > 0 && (
                    <span className="text-[#111113] dark:text-[#F4F4F5]">
                      {formatCurrency(group.expenseTotal, currency)}
                    </span>
                  )}
                </div>
              </div>
              <div className="py-1">
                {group.items.map((expense) => (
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
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
