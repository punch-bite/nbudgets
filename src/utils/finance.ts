import {
  BudgetProject,
  BudgetSettings,
  CustomCategory,
  Expense,
  RecurringFrequency,
  RecurringRule,
  SavedInvoiceRecord,
  WalletAccount,
  getAllCategories,
  isIncomeEntry,
  resolveExpenseWalletId,
} from '../types/expense';
import { getTodayKey, parseDateKey, toDateKey } from './format';

const BALANCE_HIDDEN_KEY = 'nbudget_balance_hidden_v1';
export const BALANCE_VISIBILITY_EVENT = 'nbudget:balance-visibility';

export function readBalanceHidden(): boolean {
  try {
    return window.localStorage.getItem(BALANCE_HIDDEN_KEY) === '1';
  } catch {
    return false;
  }
}

export function writeBalanceHidden(hidden: boolean): void {
  try {
    window.localStorage.setItem(BALANCE_HIDDEN_KEY, hidden ? '1' : '0');
  } catch {
    // ignore storage errors
  }
  window.dispatchEvent(new CustomEvent(BALANCE_VISIBILITY_EVENT, { detail: hidden }));
}

export interface WalletBalanceSummary {
  wallet: WalletAccount;
  incomes: number;
  expenses: number;
  balance: number;
  count: number;
}

export interface CategoryBudgetProgress {
  categoryId: string;
  label: string;
  shortLabel: string;
  color: string;
  limit: number;
  spent: number;
  remaining: number;
  ratio: number; // 0..∞
  percent: number; // integer 0..∞
  status: 'ok' | 'warning' | 'exceeded';
}

export interface BudgetStatusSummary {
  globalLimit?: number;
  globalSpent: number;
  globalRemaining?: number;
  globalRatio?: number;
  globalStatus: 'none' | 'ok' | 'warning' | 'exceeded';
  categories: CategoryBudgetProgress[];
  alerts: CategoryBudgetProgress[];
}

export function advanceRecurringDate(dateKey: string, frequency: RecurringFrequency): string {
  const date = parseDateKey(dateKey);
  if (frequency === RecurringFrequency.Quotidien) {
    date.setDate(date.getDate() + 1);
  } else if (frequency === RecurringFrequency.Hebdomadaire) {
    date.setDate(date.getDate() + 7);
  } else if (frequency === RecurringFrequency.Mensuel) {
    const day = date.getDate();
    date.setMonth(date.getMonth() + 1);
    // Clamp month-end overflow (e.g., Jan 31 -> Feb 28)
    if (date.getDate() < day) {
      date.setDate(0);
    }
  } else if (frequency === RecurringFrequency.Annuel) {
    date.setFullYear(date.getFullYear() + 1);
  }
  return toDateKey(date);
}

/**
 * Generates due recurring entries up to today (max 12 catch-up occurrences per rule
 * to avoid runaway loops on very old dates).
 */
export function runDueRecurringRules(
  rules: RecurringRule[],
  existingExpenses: Expense[],
  wallets: WalletAccount[],
  todayKey: string = getTodayKey()
): {
  newExpenses: Expense[];
  updatedRules: RecurringRule[];
} {
  const newExpenses: Expense[] = [];
  const updatedRules: RecurringRule[] = [];
  const existingKeys = new Set(
    existingExpenses
      .filter((e) => e.recurringRuleId)
      .map((e) => `${e.recurringRuleId}__${e.date}`)
  );

  for (const rule of rules) {
    if (!rule.enabled || rule.nextDueDate > todayKey) continue;

    let cursor = rule.nextDueDate;
    let countAdded = 0;
    let lastGen = rule.lastGeneratedDate;
    const maxCatchUp = 12;

    while (cursor <= todayKey && countAdded < maxCatchUp) {
      const dedupeKey = `${rule.id}__${cursor}`;
      if (!existingKeys.has(dedupeKey)) {
        const id =
          typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
            ? crypto.randomUUID()
            : `rec_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

        newExpenses.push({
          id,
          type: rule.type,
          amount: rule.amount,
          label: rule.label,
          category: rule.category,
          paymentMethod: rule.paymentMethod,
          walletId: resolveExpenseWalletId(
            { walletId: rule.walletId, paymentMethod: rule.paymentMethod },
            wallets
          ),
          date: cursor,
          time: '08:00',
          note: rule.note ? `${rule.note} (récurrent)` : 'Ajout automatique (récurrent)',
          recurringRuleId: rule.id,
          createdAt: Date.now() + newExpenses.length,
        });
        existingKeys.add(dedupeKey);
        lastGen = cursor;
        countAdded += 1;
      }
      cursor = advanceRecurringDate(cursor, rule.frequency);
    }

    if (cursor !== rule.nextDueDate || countAdded > 0) {
      updatedRules.push({
        ...rule,
        nextDueDate: cursor,
        lastGeneratedDate: lastGen,
        generatedCount: rule.generatedCount + countAdded,
      });
    }
  }

  return { newExpenses, updatedRules };
}

export function computeWalletBalances(
  wallets: WalletAccount[],
  entries: Expense[]
): WalletBalanceSummary[] {
  const byWallet = new Map<string, { incomes: number; expenses: number; count: number }>();
  for (const w of wallets) {
    byWallet.set(w.id, { incomes: 0, expenses: 0, count: 0 });
  }

  for (const e of entries) {
    const wid = resolveExpenseWalletId(e, wallets);
    const bucket = byWallet.get(wid) || { incomes: 0, expenses: 0, count: 0 };
    if (isIncomeEntry(e)) {
      bucket.incomes += e.amount;
    } else {
      bucket.expenses += e.amount;
    }
    bucket.count += 1;
    byWallet.set(wid, bucket);
  }

  return wallets.map((wallet) => {
    const bucket = byWallet.get(wallet.id) || { incomes: 0, expenses: 0, count: 0 };
    return {
      wallet,
      incomes: bucket.incomes,
      expenses: bucket.expenses,
      balance: wallet.initialBalance + bucket.incomes - bucket.expenses,
      count: bucket.count,
    };
  });
}

export function computeBudgetStatus(
  monthExpenses: Expense[],
  budgets: BudgetSettings,
  customCategories: CustomCategory[] = []
): BudgetStatusSummary {
  const spentOnly = monthExpenses.filter((e) => !isIncomeEntry(e));
  const globalSpent = spentOnly.reduce((sum, e) => sum + e.amount, 0);

  const byCat = new Map<string, number>();
  for (const e of spentOnly) {
    byCat.set(e.category, (byCat.get(e.category) || 0) + e.amount);
  }

  const allCats = getAllCategories(customCategories);
  const categories: CategoryBudgetProgress[] = [];

  for (const cat of allCats) {
    const limit = budgets.byCategory[cat.id];
    if (!limit || limit <= 0) continue;
    const spent = byCat.get(cat.id) || 0;
    const ratio = spent / limit;
    const status: 'ok' | 'warning' | 'exceeded' =
      ratio >= 1 ? 'exceeded' : ratio >= 0.8 ? 'warning' : 'ok';
    categories.push({
      categoryId: cat.id,
      label: cat.label,
      shortLabel: cat.shortLabel,
      color: cat.color,
      limit,
      spent,
      remaining: limit - spent,
      ratio,
      percent: Math.round(ratio * 100),
      status,
    });
  }

  categories.sort((a, b) => b.ratio - a.ratio);

  const globalLimit = budgets.globalMonthly && budgets.globalMonthly > 0 ? budgets.globalMonthly : undefined;
  const globalRatio = globalLimit ? globalSpent / globalLimit : undefined;
  const globalStatus: 'none' | 'ok' | 'warning' | 'exceeded' = !globalRatio
    ? 'none'
    : globalRatio >= 1
      ? 'exceeded'
      : globalRatio >= 0.8
        ? 'warning'
        : 'ok';

  return {
    globalLimit,
    globalSpent,
    globalRemaining: globalLimit !== undefined ? globalLimit - globalSpent : undefined,
    globalRatio,
    globalStatus,
    categories,
    alerts: categories.filter((c) => c.status !== 'ok'),
  };
}

export function getNextInvoiceRef(invoices: SavedInvoiceRecord[], year: number): string {
  const prefix = `NB-${year}-`;
  let maxSeq = 0;
  for (const inv of invoices) {
    if (inv.ref.startsWith(prefix)) {
      const suffix = Number.parseInt(inv.ref.slice(prefix.length), 10);
      if (Number.isFinite(suffix) && suffix > maxSeq) {
        maxSeq = suffix;
      }
    }
  }
  return `${prefix}${String(maxSeq + 1).padStart(3, '0')}`;
}

export interface ProjectSummary {
  project: BudgetProject;
  spent: number;
  incomes: number;
  remaining: number; // budgetLimit - spent
  effectiveRemaining: number; // budgetLimit + incomes - spent
  ratio: number; // spent / budgetLimit
  percent: number;
  status: 'ok' | 'warning' | 'exceeded';
  linkedEntries: Expense[];
  estimatedTasksTotal: number;
  pendingTasksEstimated: number;
  completedTasks: number;
  totalTasks: number;
}

export function computeProjectSummaries(
  projects: BudgetProject[],
  expenses: Expense[]
): ProjectSummary[] {
  const byProject = new Map<string, { spent: number; incomes: number; entries: Expense[] }>();
  for (const p of projects) {
    byProject.set(p.id, { spent: 0, incomes: 0, entries: [] });
  }

  for (const e of expenses) {
    if (!e.projectId) continue;
    const bucket = byProject.get(e.projectId);
    if (!bucket) continue;
    bucket.entries.push(e);
    if (isIncomeEntry(e)) bucket.incomes += e.amount;
    else bucket.spent += e.amount;
  }

  return projects.map((project) => {
    const bucket = byProject.get(project.id) || { spent: 0, incomes: 0, entries: [] };
    const limit = Math.max(project.budgetLimit, 0.01);
    const ratio = bucket.spent / limit;
    const status: 'ok' | 'warning' | 'exceeded' =
      ratio >= 1 ? 'exceeded' : ratio >= 0.8 ? 'warning' : 'ok';

    let estimatedTasksTotal = 0;
    let pendingTasksEstimated = 0;
    let completedTasks = 0;
    for (const task of project.tasks) {
      if (task.done) completedTasks += 1;
      if (typeof task.estimatedCost === 'number' && task.estimatedCost > 0) {
        estimatedTasksTotal += task.estimatedCost;
        if (!task.done) pendingTasksEstimated += task.estimatedCost;
      }
    }

    const sortedEntries = [...bucket.entries].sort((a, b) => {
      if (a.date !== b.date) return b.date.localeCompare(a.date);
      if ((b.time || '') !== (a.time || '')) return (b.time || '').localeCompare(a.time || '');
      return b.createdAt - a.createdAt;
    });

    return {
      project,
      spent: bucket.spent,
      incomes: bucket.incomes,
      remaining: project.budgetLimit - bucket.spent,
      effectiveRemaining: project.budgetLimit + bucket.incomes - bucket.spent,
      ratio,
      percent: Math.round(ratio * 100),
      status,
      linkedEntries: sortedEntries,
      estimatedTasksTotal,
      pendingTasksEstimated,
      completedTasks,
      totalTasks: project.tasks.length,
    };
  });
}
