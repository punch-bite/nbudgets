import {
  AccentColor,
  BudgetProject,
  BudgetSettings,
  CATEGORY_COLOR_PALETTE,
  CATEGORY_ICON_OPTIONS,
  CURRENCY_MAP,
  CategoryIconName,
  CurrencyCode,
  CustomCategory,
  DEFAULT_WALLETS,
  Expense,
  InvoiceDocType,
  InvoiceReportMode,
  PaymentMethod,
  ProjectStatus,
  ProjectTask,
  RecurringFrequency,
  RecurringRule,
  ReminderFrequency,
  ReminderTask,
  SavedInvoiceRecord,
  SavingsGoalSettings,
  ThemeMode,
  UserProfile,
  WalletAccount,
  WalletKind,
} from '../types/expense';
import { clearAllLocalSecurityKeys, recordBackupNow, sanitizePlainText } from './security';

const MAX_BACKUP_BYTES = 5 * 1024 * 1024;
const MAX_IMPORT_ITEMS = 10_000;
const MAX_AMOUNT = 1_000_000_000_000;
const DATE_RE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

const DB_NAME = 'clairbudget_hive_local';
const DB_VERSION = 4;
const EXPENSES_BOX = 'expenses';
const SETTINGS_BOX = 'settings';
const REMINDERS_BOX = 'reminders';
const WALLETS_BOX = 'wallets';
const RECURRING_BOX = 'recurring';
const INVOICES_BOX = 'invoices';
const CATEGORIES_BOX = 'categories';
const PROJECTS_BOX = 'projects';

const LEGACY_EXPENSES_KEY = 'clairbudget_expenses_v1';
const LEGACY_CURRENCY_KEY = 'clairbudget_currency_v1';
const THEME_CACHE_KEY = 'clairbudget_theme_v1';
const ACCENT_CACHE_KEY = 'nbudget_accent_v1';
const LEGACY_REMINDERS_KEY = 'nbudget_reminders_v1';
const FALLBACK_WALLETS_KEY = 'nbudget_wallets_v1';
const FALLBACK_BUDGETS_KEY = 'nbudget_budgets_v1';
const FALLBACK_RECURRING_KEY = 'nbudget_recurring_v1';
const FALLBACK_INVOICES_KEY = 'nbudget_invoices_v1';
const FALLBACK_CATEGORIES_KEY = 'nbudget_categories_v1';
const FALLBACK_SAVINGS_GOAL_KEY = 'nbudget_savings_goal_v1';
const FALLBACK_PROJECTS_KEY = 'nbudget_projects_v1';
const FALLBACK_USER_PROFILE_KEY = 'nbudget_user_profile_v1';
const VALID_ACCENTS = new Set<string>(['mono', 'green', 'violet', 'orange', 'blue']);

const VALID_PAYMENTS = new Set<string>(Object.values(PaymentMethod));
const VALID_REMINDER_FREQUENCIES = new Set<string>(Object.values(ReminderFrequency));
const VALID_RECURRING_FREQUENCIES = new Set<string>(Object.values(RecurringFrequency));
const VALID_WALLET_KINDS = new Set<string>(['cash', 'bank', 'mobile_money', 'other']);
const VALID_ICON_NAMES = new Set<string>(CATEGORY_ICON_OPTIONS.map((o) => o.id));
const VALID_DOC_TYPES = new Set<string>(['facture', 'rapport']);
const VALID_REPORT_MODES = new Set<string>(['annuel', 'trimestriel', 'mensuel', 'libre']);
const VALID_PROJECT_STATUSES = new Set<string>(['actif', 'termine', 'archive']);

export type LocalStorageEngine = 'indexeddb' | 'localstorage';

export interface LocalBackupPayload {
  app: 'N Budget' | 'ClairBudget';
  version: 1 | 2 | 3 | 4;
  exportedAt: string;
  currency: CurrencyCode;
  expenses: Expense[];
  reminders?: ReminderTask[];
  wallets?: WalletAccount[];
  budgets?: BudgetSettings;
  savingsGoal?: SavingsGoalSettings;
  recurring?: RecurringRule[];
  invoices?: SavedInvoiceRecord[];
  customCategories?: CustomCategory[];
  projects?: BudgetProject[];
  userProfile?: UserProfile;
}

export function isValidExpense(item: unknown): item is Expense {
  if (!item || typeof item !== 'object') return false;
  const candidate = item as Record<string, unknown>;
  return (
    typeof candidate.id === 'string' &&
    candidate.id.trim().length > 0 &&
    candidate.id.length <= 120 &&
    typeof candidate.amount === 'number' &&
    Number.isFinite(candidate.amount) &&
    candidate.amount > 0 &&
    candidate.amount <= MAX_AMOUNT &&
    typeof candidate.label === 'string' &&
    candidate.label.trim().length > 0 &&
    typeof candidate.category === 'string' &&
    candidate.category.trim().length > 0 &&
    candidate.category.length <= 80 &&
    typeof candidate.paymentMethod === 'string' &&
    VALID_PAYMENTS.has(candidate.paymentMethod) &&
    typeof candidate.date === 'string' &&
    DATE_RE.test(candidate.date) &&
    typeof candidate.createdAt === 'number' &&
    Number.isFinite(candidate.createdAt)
  );
}

export function isValidReminder(item: unknown): item is ReminderTask {
  if (!item || typeof item !== 'object') return false;
  const candidate = item as Record<string, unknown>;
  return (
    typeof candidate.id === 'string' &&
    candidate.id.trim().length > 0 &&
    candidate.id.length <= 120 &&
    typeof candidate.title === 'string' &&
    candidate.title.trim().length > 0 &&
    typeof candidate.category === 'string' &&
    candidate.category.trim().length > 0 &&
    candidate.category.length <= 80 &&
    typeof candidate.paymentMethod === 'string' &&
    VALID_PAYMENTS.has(candidate.paymentMethod) &&
    typeof candidate.time === 'string' &&
    TIME_RE.test(candidate.time) &&
    typeof candidate.frequency === 'string' &&
    VALID_REMINDER_FREQUENCIES.has(candidate.frequency) &&
    typeof candidate.enabled === 'boolean' &&
    typeof candidate.createdAt === 'number' &&
    Number.isFinite(candidate.createdAt)
  );
}

export function isValidWallet(item: unknown): item is WalletAccount {
  if (!item || typeof item !== 'object') return false;
  const c = item as Record<string, unknown>;
  return (
    typeof c.id === 'string' &&
    c.id.trim().length > 0 &&
    c.id.length <= 80 &&
    typeof c.name === 'string' &&
    c.name.trim().length > 0 &&
    typeof c.kind === 'string' &&
    VALID_WALLET_KINDS.has(c.kind) &&
    typeof c.initialBalance === 'number' &&
    Number.isFinite(c.initialBalance) &&
    Math.abs(c.initialBalance) <= MAX_AMOUNT
  );
}

export function isValidCustomCategory(item: unknown): item is CustomCategory {
  if (!item || typeof item !== 'object') return false;
  const c = item as Record<string, unknown>;
  return (
    typeof c.id === 'string' &&
    c.id.trim().length > 0 &&
    c.id.length <= 80 &&
    typeof c.label === 'string' &&
    c.label.trim().length > 0 &&
    typeof c.icon === 'string' &&
    VALID_ICON_NAMES.has(c.icon) &&
    typeof c.color === 'string' &&
    HEX_COLOR_RE.test(c.color)
  );
}

export function isValidRecurringRule(item: unknown): item is RecurringRule {
  if (!item || typeof item !== 'object') return false;
  const c = item as Record<string, unknown>;
  return (
    typeof c.id === 'string' &&
    c.id.trim().length > 0 &&
    c.id.length <= 120 &&
    typeof c.label === 'string' &&
    c.label.trim().length > 0 &&
    (c.type === 'expense' || c.type === 'income') &&
    typeof c.amount === 'number' &&
    Number.isFinite(c.amount) &&
    c.amount > 0 &&
    c.amount <= MAX_AMOUNT &&
    typeof c.category === 'string' &&
    c.category.trim().length > 0 &&
    typeof c.paymentMethod === 'string' &&
    VALID_PAYMENTS.has(c.paymentMethod) &&
    typeof c.frequency === 'string' &&
    VALID_RECURRING_FREQUENCIES.has(c.frequency) &&
    typeof c.nextDueDate === 'string' &&
    DATE_RE.test(c.nextDueDate) &&
    typeof c.enabled === 'boolean'
  );
}

export function isValidSavedInvoice(item: unknown): item is SavedInvoiceRecord {
  if (!item || typeof item !== 'object') return false;
  const c = item as Record<string, unknown>;
  return (
    typeof c.id === 'string' &&
    c.id.trim().length > 0 &&
    typeof c.ref === 'string' &&
    c.ref.trim().length > 0 &&
    typeof c.docType === 'string' &&
    VALID_DOC_TYPES.has(c.docType) &&
    typeof c.mode === 'string' &&
    VALID_REPORT_MODES.has(c.mode) &&
    typeof c.year === 'number' &&
    Number.isFinite(c.year) &&
    typeof c.periodLabel === 'string' &&
    typeof c.totalAmount === 'number' &&
    Number.isFinite(c.totalAmount)
  );
}

export function isValidProject(item: unknown): item is BudgetProject {
  if (!item || typeof item !== 'object') return false;
  const c = item as Record<string, unknown>;
  return (
    typeof c.id === 'string' &&
    c.id.trim().length > 0 &&
    c.id.length <= 120 &&
    typeof c.name === 'string' &&
    c.name.trim().length > 0 &&
    typeof c.budgetLimit === 'number' &&
    Number.isFinite(c.budgetLimit) &&
    c.budgetLimit > 0 &&
    c.budgetLimit <= MAX_AMOUNT
  );
}

function sanitizeExpense(item: Expense): Expense {
  return {
    id: sanitizePlainText(item.id, 120),
    type: item.type === 'income' ? 'income' : 'expense',
    amount: item.amount,
    label: sanitizePlainText(item.label, 80),
    category: sanitizePlainText(item.category, 80) || 'autre',
    paymentMethod: item.paymentMethod,
    walletId: typeof item.walletId === 'string' ? sanitizePlainText(item.walletId, 80) || undefined : undefined,
    projectId: typeof item.projectId === 'string' ? sanitizePlainText(item.projectId, 120) || undefined : undefined,
    date: item.date,
    time: typeof item.time === 'string' && TIME_RE.test(item.time) ? item.time : undefined,
    note: typeof item.note === 'string' ? sanitizePlainText(item.note, 240) || undefined : undefined,
    recurringRuleId:
      typeof item.recurringRuleId === 'string'
        ? sanitizePlainText(item.recurringRuleId, 120) || undefined
        : undefined,
    createdAt: item.createdAt,
  };
}

function sanitizeProjectTask(raw: unknown): ProjectTask | null {
  if (!raw || typeof raw !== 'object') return null;
  const t = raw as Record<string, unknown>;
  if (typeof t.id !== 'string' || !t.id.trim() || typeof t.title !== 'string' || !t.title.trim()) {
    return null;
  }
  const estimatedCost =
    typeof t.estimatedCost === 'number' &&
    Number.isFinite(t.estimatedCost) &&
    t.estimatedCost > 0 &&
    t.estimatedCost <= MAX_AMOUNT
      ? t.estimatedCost
      : undefined;
  return {
    id: sanitizePlainText(t.id, 120),
    title: sanitizePlainText(t.title, 80),
    estimatedCost,
    done: Boolean(t.done),
  };
}

function sanitizeProject(item: BudgetProject): BudgetProject {
  const rawTasks = Array.isArray(item.tasks) ? item.tasks.slice(0, 100) : [];
  const tasks = rawTasks
    .map(sanitizeProjectTask)
    .filter((t): t is ProjectTask => t !== null);
  return {
    id: sanitizePlainText(item.id, 120),
    name: sanitizePlainText(item.name, 60),
    description:
      typeof item.description === 'string'
        ? sanitizePlainText(item.description, 240) || undefined
        : undefined,
    budgetLimit: Math.min(Math.max(item.budgetLimit, 0.01), MAX_AMOUNT),
    color: typeof item.color === 'string' && HEX_COLOR_RE.test(item.color) ? item.color : CATEGORY_COLOR_PALETTE[0],
    status: (typeof item.status === 'string' && VALID_PROJECT_STATUSES.has(item.status)
      ? item.status
      : 'actif') as ProjectStatus,
    walletId:
      typeof item.walletId === 'string' ? sanitizePlainText(item.walletId, 80) || undefined : undefined,
    deadline: typeof item.deadline === 'string' && DATE_RE.test(item.deadline) ? item.deadline : undefined,
    tasks,
    createdAt: Number.isFinite(item.createdAt) ? item.createdAt : Date.now(),
    updatedAt: Number.isFinite(item.updatedAt) ? item.updatedAt : Date.now(),
  };
}

function sanitizeReminder(item: ReminderTask): ReminderTask {
  const validEstimated =
    typeof item.estimatedAmount === 'number' &&
    Number.isFinite(item.estimatedAmount) &&
    item.estimatedAmount > 0 &&
    item.estimatedAmount <= MAX_AMOUNT
      ? item.estimatedAmount
      : undefined;
  return {
    id: sanitizePlainText(item.id, 120),
    title: sanitizePlainText(item.title, 60),
    category: sanitizePlainText(item.category, 80) || 'autre',
    paymentMethod: item.paymentMethod,
    estimatedAmount: validEstimated,
    time: item.time,
    frequency: item.frequency,
    date: typeof item.date === 'string' && DATE_RE.test(item.date) ? item.date : undefined,
    enabled: item.enabled,
    completedDate:
      typeof item.completedDate === 'string' && DATE_RE.test(item.completedDate)
        ? item.completedDate
        : undefined,
    lastTriggeredKey:
      typeof item.lastTriggeredKey === 'string'
        ? sanitizePlainText(item.lastTriggeredKey, 32) || undefined
        : undefined,
    snoozeUntil:
      typeof item.snoozeUntil === 'number' && Number.isFinite(item.snoozeUntil)
        ? item.snoozeUntil
        : undefined,
    note: typeof item.note === 'string' ? sanitizePlainText(item.note, 200) || undefined : undefined,
    createdAt: item.createdAt,
  };
}

function sanitizeWallet(item: WalletAccount): WalletAccount {
  return {
    id: sanitizePlainText(item.id, 80),
    name: sanitizePlainText(item.name, 40),
    shortName: sanitizePlainText(item.shortName || item.name, 14),
    kind: (VALID_WALLET_KINDS.has(item.kind) ? item.kind : 'other') as WalletKind,
    color: HEX_COLOR_RE.test(item.color) ? item.color : CATEGORY_COLOR_PALETTE[0],
    initialBalance: Math.max(-MAX_AMOUNT, Math.min(MAX_AMOUNT, item.initialBalance)),
    createdAt: Number.isFinite(item.createdAt) ? item.createdAt : Date.now(),
  };
}

function sanitizeCustomCategory(item: CustomCategory): CustomCategory {
  const safeLabel = sanitizePlainText(item.label, 36);
  return {
    id: sanitizePlainText(item.id, 80),
    label: safeLabel,
    shortLabel: sanitizePlainText(item.shortLabel || safeLabel, 12),
    icon: (VALID_ICON_NAMES.has(item.icon) ? item.icon : 'more') as CategoryIconName,
    color: HEX_COLOR_RE.test(item.color) ? item.color : CATEGORY_COLOR_PALETTE[0],
    createdAt: Number.isFinite(item.createdAt) ? item.createdAt : Date.now(),
  };
}

function sanitizeRecurringRule(item: RecurringRule): RecurringRule {
  return {
    id: sanitizePlainText(item.id, 120),
    label: sanitizePlainText(item.label, 80),
    type: item.type === 'income' ? 'income' : 'expense',
    amount: Math.min(Math.max(item.amount, 0.01), MAX_AMOUNT),
    category: sanitizePlainText(item.category, 80) || 'autre',
    paymentMethod: item.paymentMethod,
    walletId: typeof item.walletId === 'string' ? sanitizePlainText(item.walletId, 80) || undefined : undefined,
    frequency: item.frequency,
    nextDueDate: item.nextDueDate,
    enabled: Boolean(item.enabled),
    note: typeof item.note === 'string' ? sanitizePlainText(item.note, 200) || undefined : undefined,
    lastGeneratedDate:
      typeof item.lastGeneratedDate === 'string' && DATE_RE.test(item.lastGeneratedDate)
        ? item.lastGeneratedDate
        : undefined,
    generatedCount: typeof item.generatedCount === 'number' && Number.isFinite(item.generatedCount)
      ? Math.max(0, Math.floor(item.generatedCount))
      : 0,
    createdAt: Number.isFinite(item.createdAt) ? item.createdAt : Date.now(),
  };
}

function sanitizeSavedInvoice(item: SavedInvoiceRecord): SavedInvoiceRecord {
  return {
    id: sanitizePlainText(item.id, 120),
    ref: sanitizePlainText(item.ref, 40),
    docType: (VALID_DOC_TYPES.has(item.docType) ? item.docType : 'facture') as InvoiceDocType,
    mode: (VALID_REPORT_MODES.has(item.mode) ? item.mode : 'annuel') as InvoiceReportMode,
    year: Math.min(Math.max(Math.floor(item.year), 2000), 2100),
    quarter: typeof item.quarter === 'number' ? item.quarter : undefined,
    month: typeof item.month === 'number' ? item.month : undefined,
    startDate: typeof item.startDate === 'string' && DATE_RE.test(item.startDate) ? item.startDate : undefined,
    endDate: typeof item.endDate === 'string' && DATE_RE.test(item.endDate) ? item.endDate : undefined,
    periodLabel: sanitizePlainText(item.periodLabel, 80),
    issueDate: sanitizePlainText(item.issueDate, 40),
    ownerName: sanitizePlainText(item.ownerName || '', 80),
    ownerContact: sanitizePlainText(item.ownerContact || '', 120),
    footerNote: sanitizePlainText(item.footerNote || '', 220),
    totalAmount: Math.max(0, Math.min(MAX_AMOUNT, item.totalAmount)),
    incomeTotal:
      typeof item.incomeTotal === 'number' && Number.isFinite(item.incomeTotal)
        ? Math.max(0, Math.min(MAX_AMOUNT, item.incomeTotal))
        : undefined,
    expenseCount: Math.max(0, Math.floor(item.expenseCount || 0)),
    includeDetails: Boolean(item.includeDetails),
    createdAt: Number.isFinite(item.createdAt) ? item.createdAt : Date.now(),
  };
}

function sanitizeBudgets(raw: unknown): BudgetSettings {
  if (!raw || typeof raw !== 'object') {
    return { byCategory: {}, updatedAt: Date.now() };
  }
  const obj = raw as Record<string, unknown>;
  const globalMonthly =
    typeof obj.globalMonthly === 'number' &&
    Number.isFinite(obj.globalMonthly) &&
    obj.globalMonthly > 0 &&
    obj.globalMonthly <= MAX_AMOUNT
      ? obj.globalMonthly
      : undefined;

  const byCategory: Record<string, number> = {};
  if (obj.byCategory && typeof obj.byCategory === 'object') {
    for (const [k, v] of Object.entries(obj.byCategory as Record<string, unknown>)) {
      if (typeof v === 'number' && Number.isFinite(v) && v > 0 && v <= MAX_AMOUNT) {
        const cleanKey = sanitizePlainText(k, 80);
        if (cleanKey) byCategory[cleanKey] = v;
      }
    }
  }

  return {
    globalMonthly,
    byCategory,
    updatedAt: typeof obj.updatedAt === 'number' && Number.isFinite(obj.updatedAt) ? obj.updatedAt : Date.now(),
  };
}

function sanitizeSavingsGoal(raw: unknown): SavingsGoalSettings {
  if (!raw || typeof raw !== 'object') {
    return { updatedAt: Date.now() };
  }
  const obj = raw as Record<string, unknown>;
  const monthlyTarget =
    typeof obj.monthlyTarget === 'number' &&
    Number.isFinite(obj.monthlyTarget) &&
    obj.monthlyTarget > 0 &&
    obj.monthlyTarget <= MAX_AMOUNT
      ? obj.monthlyTarget
      : undefined;
  const targetWalletId =
    typeof obj.targetWalletId === 'string' && obj.targetWalletId.trim().length > 0
      ? sanitizePlainText(obj.targetWalletId, 80)
      : undefined;
  return {
    monthlyTarget,
    targetWalletId,
    updatedAt: typeof obj.updatedAt === 'number' && Number.isFinite(obj.updatedAt) ? obj.updatedAt : Date.now(),
  };
}

export function isValidUserEmail(email: unknown): email is string {
  if (typeof email !== 'string') return false;
  const trimmed = email.trim();
  if (trimmed.length < 5 || trimmed.length > 160) return false;
  const atIndex = trimmed.indexOf('@');
  if (atIndex <= 0 || atIndex !== trimmed.lastIndexOf('@')) return false;
  const local = trimmed.slice(0, atIndex);
  const domain = trimmed.slice(atIndex + 1);
  if (!local || !domain || local.includes(' ') || domain.includes(' ')) return false;
  const dotIndex = domain.lastIndexOf('.');
  if (dotIndex <= 0 || dotIndex >= domain.length - 2) return false;
  return !domain.startsWith('.') && !domain.endsWith('.');
}

export function sanitizeUserProfile(raw: unknown): UserProfile {
  if (!raw || typeof raw !== 'object') {
    return { name: '', email: '', updatedAt: 0 };
  }
  const obj = raw as Record<string, unknown>;
  const name = typeof obj.name === 'string' ? sanitizePlainText(obj.name, 80) : '';
  const rawEmail = typeof obj.email === 'string' ? sanitizePlainText(obj.email, 160).toLowerCase() : '';
  const email = isValidUserEmail(rawEmail) ? rawEmail : '';
  const updatedAt =
    typeof obj.updatedAt === 'number' && Number.isFinite(obj.updatedAt) ? obj.updatedAt : 0;
  return { name, email, updatedAt };
}

let dbPromise: Promise<IDBDatabase> | null = null;

function isIndexedDbSupported(): boolean {
  return typeof window !== 'undefined' && typeof window.indexedDB !== 'undefined';
}

function openHiveDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    if (!isIndexedDbSupported()) {
      reject(new Error('IndexedDB unavailable'));
      return;
    }

    const request = window.indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(EXPENSES_BOX)) {
        const expenseStore = db.createObjectStore(EXPENSES_BOX, { keyPath: 'id' });
        expenseStore.createIndex('by_date', 'date', { unique: false });
      }
      if (!db.objectStoreNames.contains(SETTINGS_BOX)) {
        db.createObjectStore(SETTINGS_BOX, { keyPath: 'key' });
      }
      if (!db.objectStoreNames.contains(REMINDERS_BOX)) {
        db.createObjectStore(REMINDERS_BOX, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(WALLETS_BOX)) {
        db.createObjectStore(WALLETS_BOX, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(RECURRING_BOX)) {
        db.createObjectStore(RECURRING_BOX, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(INVOICES_BOX)) {
        db.createObjectStore(INVOICES_BOX, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(CATEGORIES_BOX)) {
        db.createObjectStore(CATEGORIES_BOX, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(PROJECTS_BOX)) {
        db.createObjectStore(PROJECTS_BOX, { keyPath: 'id' });
      }
    };

    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      resolve(db);
    };

    request.onerror = () => {
      dbPromise = null;
      reject(request.error || new Error('Failed to open local database'));
    };
  });

  return dbPromise;
}

function readLocalFallback<T>(key: string, validator: (item: unknown) => item is T): T[] {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter(validator) : [];
  } catch {
    return [];
  }
}

function readLegacyExpenses(): Expense[] {
  return readLocalFallback(LEGACY_EXPENSES_KEY, isValidExpense).map(sanitizeExpense);
}

function readLegacyReminders(): ReminderTask[] {
  return readLocalFallback(LEGACY_REMINDERS_KEY, isValidReminder).map(sanitizeReminder);
}

function readFallbackWallets(): WalletAccount[] {
  const list = readLocalFallback(FALLBACK_WALLETS_KEY, isValidWallet).map(sanitizeWallet);
  return list.length > 0 ? list : DEFAULT_WALLETS;
}

function readFallbackBudgets(): BudgetSettings {
  try {
    const raw = window.localStorage.getItem(FALLBACK_BUDGETS_KEY);
    return raw ? sanitizeBudgets(JSON.parse(raw)) : { byCategory: {}, updatedAt: Date.now() };
  } catch {
    return { byCategory: {}, updatedAt: Date.now() };
  }
}

function readFallbackRecurring(): RecurringRule[] {
  return readLocalFallback(FALLBACK_RECURRING_KEY, isValidRecurringRule).map(sanitizeRecurringRule);
}

function readFallbackInvoices(): SavedInvoiceRecord[] {
  return readLocalFallback(FALLBACK_INVOICES_KEY, isValidSavedInvoice).map(sanitizeSavedInvoice);
}

function readFallbackCategories(): CustomCategory[] {
  return readLocalFallback(FALLBACK_CATEGORIES_KEY, isValidCustomCategory).map(sanitizeCustomCategory);
}

function readFallbackProjects(): BudgetProject[] {
  return readLocalFallback(FALLBACK_PROJECTS_KEY, isValidProject).map(sanitizeProject);
}

function readFallbackSavingsGoal(): SavingsGoalSettings {
  try {
    const raw = window.localStorage.getItem(FALLBACK_SAVINGS_GOAL_KEY);
    return raw ? sanitizeSavingsGoal(JSON.parse(raw)) : { updatedAt: Date.now() };
  } catch {
    return { updatedAt: Date.now() };
  }
}

function readFallbackUserProfile(): UserProfile {
  try {
    const raw = window.localStorage.getItem(FALLBACK_USER_PROFILE_KEY);
    return raw ? sanitizeUserProfile(JSON.parse(raw)) : { name: '', email: '', updatedAt: 0 };
  } catch {
    return { name: '', email: '', updatedAt: 0 };
  }
}

function readLegacyCurrency(): CurrencyCode | null {
  try {
    const raw = window.localStorage.getItem(LEGACY_CURRENCY_KEY);
    if (raw && raw in CURRENCY_MAP) return raw as CurrencyCode;
    return null;
  } catch {
    return null;
  }
}

function txPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function waitTransaction(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('Transaction aborted'));
  });
}

export function loadCachedTheme(): ThemeMode {
  try {
    const raw = window.localStorage.getItem(THEME_CACHE_KEY);
    if (raw === 'dark' || raw === 'light') return raw;
    return 'light';
  } catch {
    return 'light';
  }
}

export function loadCachedAccent(): AccentColor {
  try {
    const raw = window.localStorage.getItem(ACCENT_CACHE_KEY);
    if (raw && VALID_ACCENTS.has(raw)) return raw as AccentColor;
    return 'green';
  } catch {
    return 'green';
  }
}

export async function initLocalHiveDb(): Promise<{
  engine: LocalStorageEngine;
  expenses: Expense[];
  reminders: ReminderTask[];
  wallets: WalletAccount[];
  budgets: BudgetSettings;
  savingsGoal: SavingsGoalSettings;
  recurring: RecurringRule[];
  invoices: SavedInvoiceRecord[];
  customCategories: CustomCategory[];
  projects: BudgetProject[];
  userProfile: UserProfile;
  currency: CurrencyCode;
  theme: ThemeMode;
  accent: AccentColor;
}> {
  try {
    const db = await openHiveDb();

    const readTx = db.transaction(
      [
        EXPENSES_BOX,
        SETTINGS_BOX,
        REMINDERS_BOX,
        WALLETS_BOX,
        RECURRING_BOX,
        INVOICES_BOX,
        CATEGORIES_BOX,
        PROJECTS_BOX,
      ],
      'readonly'
    );
    const [
      rawExpenses,
      rawReminders,
      rawWallets,
      rawRecurring,
      rawInvoices,
      rawCategories,
      rawProjects,
      currencyRecord,
      themeRecord,
      accentRecord,
      budgetsRecord,
      savingsGoalRecord,
      userProfileRecord,
    ] = await Promise.all([
      txPromise<unknown[]>(readTx.objectStore(EXPENSES_BOX).getAll()),
      txPromise<unknown[]>(readTx.objectStore(REMINDERS_BOX).getAll()),
      txPromise<unknown[]>(readTx.objectStore(WALLETS_BOX).getAll()),
      txPromise<unknown[]>(readTx.objectStore(RECURRING_BOX).getAll()),
      txPromise<unknown[]>(readTx.objectStore(INVOICES_BOX).getAll()),
      txPromise<unknown[]>(readTx.objectStore(CATEGORIES_BOX).getAll()),
      txPromise<unknown[]>(readTx.objectStore(PROJECTS_BOX).getAll()),
      txPromise<{ key: string; value: string } | undefined>(
        readTx.objectStore(SETTINGS_BOX).get('currency')
      ),
      txPromise<{ key: string; value: string } | undefined>(
        readTx.objectStore(SETTINGS_BOX).get('theme')
      ),
      txPromise<{ key: string; value: string } | undefined>(
        readTx.objectStore(SETTINGS_BOX).get('accent')
      ),
      txPromise<{ key: string; value: unknown } | undefined>(
        readTx.objectStore(SETTINGS_BOX).get('budgets')
      ),
      txPromise<{ key: string; value: unknown } | undefined>(
        readTx.objectStore(SETTINGS_BOX).get('savings_goal')
      ),
      txPromise<{ key: string; value: unknown } | undefined>(
        readTx.objectStore(SETTINGS_BOX).get('user_profile')
      ),
    ]);

    let expenses = Array.isArray(rawExpenses)
      ? rawExpenses.filter(isValidExpense).map(sanitizeExpense)
      : [];
    const reminders = Array.isArray(rawReminders)
      ? rawReminders.filter(isValidReminder).map(sanitizeReminder)
      : [];
    let wallets = Array.isArray(rawWallets)
      ? rawWallets.filter(isValidWallet).map(sanitizeWallet)
      : [];
    const recurring = Array.isArray(rawRecurring)
      ? rawRecurring.filter(isValidRecurringRule).map(sanitizeRecurringRule)
      : [];
    const invoices = Array.isArray(rawInvoices)
      ? rawInvoices.filter(isValidSavedInvoice).map(sanitizeSavedInvoice)
      : [];
    const customCategories = Array.isArray(rawCategories)
      ? rawCategories.filter(isValidCustomCategory).map(sanitizeCustomCategory)
      : [];
    const projects = Array.isArray(rawProjects)
      ? rawProjects.filter(isValidProject).map(sanitizeProject)
      : [];
    const budgets = sanitizeBudgets(budgetsRecord?.value);
    const savingsGoal = sanitizeSavingsGoal(savingsGoalRecord?.value);
    const userProfile = userProfileRecord?.value
      ? sanitizeUserProfile(userProfileRecord.value)
      : readFallbackUserProfile();

    let currency: CurrencyCode =
      currencyRecord?.value && currencyRecord.value in CURRENCY_MAP
        ? (currencyRecord.value as CurrencyCode)
        : 'EUR';
    const theme: ThemeMode =
      themeRecord?.value === 'dark' || themeRecord?.value === 'light'
        ? themeRecord.value
        : loadCachedTheme();
    const accent: AccentColor =
      accentRecord?.value && VALID_ACCENTS.has(accentRecord.value)
        ? (accentRecord.value as AccentColor)
        : loadCachedAccent();

    // Seed default wallets on first v3 upgrade
    if (wallets.length === 0) {
      wallets = DEFAULT_WALLETS;
      const seedTx = db.transaction([WALLETS_BOX], 'readwrite');
      const walletStore = seedTx.objectStore(WALLETS_BOX);
      for (const w of wallets) {
        walletStore.put(w);
      }
      await waitTransaction(seedTx);
    }

    const legacyExpenses = readLegacyExpenses();
    const legacyCurrency = readLegacyCurrency();

    if (expenses.length === 0 && legacyExpenses.length > 0) {
      const migrateTx = db.transaction([EXPENSES_BOX], 'readwrite');
      const store = migrateTx.objectStore(EXPENSES_BOX);
      for (const item of legacyExpenses) {
        store.put(item);
      }
      await waitTransaction(migrateTx);
      expenses = legacyExpenses;
      try {
        window.localStorage.removeItem(LEGACY_EXPENSES_KEY);
      } catch {
        // Ignore cleanup failure
      }
    }

    if (!currencyRecord && legacyCurrency) {
      const migrateSettingsTx = db.transaction([SETTINGS_BOX], 'readwrite');
      migrateSettingsTx.objectStore(SETTINGS_BOX).put({ key: 'currency', value: legacyCurrency });
      await waitTransaction(migrateSettingsTx);
      currency = legacyCurrency;
      try {
        window.localStorage.removeItem(LEGACY_CURRENCY_KEY);
      } catch {
        // Ignore cleanup failure
      }
    }

    return {
      engine: 'indexeddb',
      expenses,
      reminders,
      wallets: wallets.sort((a, b) => a.createdAt - b.createdAt),
      budgets,
      savingsGoal,
      recurring,
      invoices: invoices.sort((a, b) => b.createdAt - a.createdAt),
      customCategories: customCategories.sort((a, b) => a.createdAt - b.createdAt),
      projects: projects.sort((a, b) => b.updatedAt - a.updatedAt),
      userProfile,
      currency,
      theme,
      accent,
    };
  } catch {
    return {
      engine: 'localstorage',
      expenses: readLegacyExpenses(),
      reminders: readLegacyReminders(),
      wallets: readFallbackWallets(),
      budgets: readFallbackBudgets(),
      savingsGoal: readFallbackSavingsGoal(),
      recurring: readFallbackRecurring(),
      invoices: readFallbackInvoices().sort((a, b) => b.createdAt - a.createdAt),
      customCategories: readFallbackCategories(),
      projects: readFallbackProjects().sort((a, b) => b.updatedAt - a.updatedAt),
      userProfile: readFallbackUserProfile(),
      currency: readLegacyCurrency() || 'EUR',
      theme: loadCachedTheme(),
      accent: loadCachedAccent(),
    };
  }
}

async function putGeneric<T extends { id: string }>(
  storeName: string,
  fallbackKey: string,
  item: T,
  readFallbackFn: () => T[]
): Promise<void> {
  try {
    const db = await openHiveDb();
    const tx = db.transaction([storeName], 'readwrite');
    tx.objectStore(storeName).put(item);
    await waitTransaction(tx);
  } catch {
    const current = readFallbackFn().filter((entry) => entry.id !== item.id);
    window.localStorage.setItem(fallbackKey, JSON.stringify([item, ...current]));
  }
}

async function putAllGeneric<T extends { id: string }>(
  storeName: string,
  fallbackKey: string,
  items: T[]
): Promise<void> {
  try {
    const db = await openHiveDb();
    const tx = db.transaction([storeName], 'readwrite');
    const store = tx.objectStore(storeName);
    for (const item of items) {
      store.put(item);
    }
    await waitTransaction(tx);
  } catch {
    window.localStorage.setItem(fallbackKey, JSON.stringify(items));
  }
}

async function deleteGeneric<T extends { id: string }>(
  storeName: string,
  fallbackKey: string,
  id: string,
  readFallbackFn: () => T[]
): Promise<void> {
  try {
    const db = await openHiveDb();
    const tx = db.transaction([storeName], 'readwrite');
    tx.objectStore(storeName).delete(id);
    await waitTransaction(tx);
  } catch {
    const remaining = readFallbackFn().filter((entry) => entry.id !== id);
    window.localStorage.setItem(fallbackKey, JSON.stringify(remaining));
  }
}

export const putExpenseLocal = (expense: Expense) =>
  putGeneric(EXPENSES_BOX, LEGACY_EXPENSES_KEY, expense, readLegacyExpenses);
export const putAllExpensesLocal = (expenses: Expense[]) =>
  putAllGeneric(EXPENSES_BOX, LEGACY_EXPENSES_KEY, expenses);
export const deleteExpenseLocal = (id: string) =>
  deleteGeneric(EXPENSES_BOX, LEGACY_EXPENSES_KEY, id, readLegacyExpenses);

export async function clearExpensesLocal(): Promise<void> {
  try {
    const db = await openHiveDb();
    const tx = db.transaction([EXPENSES_BOX], 'readwrite');
    tx.objectStore(EXPENSES_BOX).clear();
    await waitTransaction(tx);
  } catch {
    window.localStorage.removeItem(LEGACY_EXPENSES_KEY);
  }
}

export const putReminderLocal = (reminder: ReminderTask) =>
  putGeneric(REMINDERS_BOX, LEGACY_REMINDERS_KEY, reminder, readLegacyReminders);
export const putAllRemindersLocal = (reminders: ReminderTask[]) =>
  putAllGeneric(REMINDERS_BOX, LEGACY_REMINDERS_KEY, reminders);
export const deleteReminderLocal = (id: string) =>
  deleteGeneric(REMINDERS_BOX, LEGACY_REMINDERS_KEY, id, readLegacyReminders);

export async function clearRemindersLocal(): Promise<void> {
  try {
    const db = await openHiveDb();
    const tx = db.transaction([REMINDERS_BOX], 'readwrite');
    tx.objectStore(REMINDERS_BOX).clear();
    await waitTransaction(tx);
  } catch {
    window.localStorage.removeItem(LEGACY_REMINDERS_KEY);
  }
}

export const putWalletLocal = (wallet: WalletAccount) =>
  putGeneric(WALLETS_BOX, FALLBACK_WALLETS_KEY, wallet, readFallbackWallets);
export const putAllWalletsLocal = (wallets: WalletAccount[]) =>
  putAllGeneric(WALLETS_BOX, FALLBACK_WALLETS_KEY, wallets);
export const deleteWalletLocal = (id: string) =>
  deleteGeneric(WALLETS_BOX, FALLBACK_WALLETS_KEY, id, readFallbackWallets);

export const putRecurringRuleLocal = (rule: RecurringRule) =>
  putGeneric(RECURRING_BOX, FALLBACK_RECURRING_KEY, rule, readFallbackRecurring);
export const putAllRecurringRulesLocal = (rules: RecurringRule[]) =>
  putAllGeneric(RECURRING_BOX, FALLBACK_RECURRING_KEY, rules);
export const deleteRecurringRuleLocal = (id: string) =>
  deleteGeneric(RECURRING_BOX, FALLBACK_RECURRING_KEY, id, readFallbackRecurring);

export const putSavedInvoiceLocal = (invoice: SavedInvoiceRecord) =>
  putGeneric(INVOICES_BOX, FALLBACK_INVOICES_KEY, invoice, readFallbackInvoices);
export const putAllSavedInvoicesLocal = (invoices: SavedInvoiceRecord[]) =>
  putAllGeneric(INVOICES_BOX, FALLBACK_INVOICES_KEY, invoices);
export const deleteSavedInvoiceLocal = (id: string) =>
  deleteGeneric(INVOICES_BOX, FALLBACK_INVOICES_KEY, id, readFallbackInvoices);

export const putCustomCategoryLocal = (cat: CustomCategory) =>
  putGeneric(CATEGORIES_BOX, FALLBACK_CATEGORIES_KEY, cat, readFallbackCategories);
export const putAllCustomCategoriesLocal = (cats: CustomCategory[]) =>
  putAllGeneric(CATEGORIES_BOX, FALLBACK_CATEGORIES_KEY, cats);
export const deleteCustomCategoryLocal = (id: string) =>
  deleteGeneric(CATEGORIES_BOX, FALLBACK_CATEGORIES_KEY, id, readFallbackCategories);

export const putProjectLocal = (project: BudgetProject) =>
  putGeneric(PROJECTS_BOX, FALLBACK_PROJECTS_KEY, project, readFallbackProjects);
export const putAllProjectsLocal = (projects: BudgetProject[]) =>
  putAllGeneric(PROJECTS_BOX, FALLBACK_PROJECTS_KEY, projects);
export const deleteProjectLocal = (id: string) =>
  deleteGeneric(PROJECTS_BOX, FALLBACK_PROJECTS_KEY, id, readFallbackProjects);

export async function setBudgetsLocal(budgets: BudgetSettings): Promise<void> {
  try {
    const db = await openHiveDb();
    const tx = db.transaction([SETTINGS_BOX], 'readwrite');
    tx.objectStore(SETTINGS_BOX).put({ key: 'budgets', value: budgets });
    await waitTransaction(tx);
  } catch {
    window.localStorage.setItem(FALLBACK_BUDGETS_KEY, JSON.stringify(budgets));
  }
}

export async function setSavingsGoalLocal(goal: SavingsGoalSettings): Promise<void> {
  try {
    const db = await openHiveDb();
    const tx = db.transaction([SETTINGS_BOX], 'readwrite');
    tx.objectStore(SETTINGS_BOX).put({ key: 'savings_goal', value: goal });
    await waitTransaction(tx);
  } catch {
    window.localStorage.setItem(FALLBACK_SAVINGS_GOAL_KEY, JSON.stringify(goal));
  }
}

export async function getUserProfileLocal(): Promise<UserProfile> {
  try {
    const db = await openHiveDb();
    const record = await new Promise<{ key: string; value: unknown } | undefined>((resolve, reject) => {
      const tx = db.transaction([SETTINGS_BOX], 'readonly');
      const req = tx.objectStore(SETTINGS_BOX).get('user_profile');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    if (record?.value) {
      return sanitizeUserProfile(record.value);
    }
  } catch {
    // Fall back to local
  }
  return readFallbackUserProfile();
}

export async function setUserProfileLocal(profile: UserProfile): Promise<void> {
  const sanitized = sanitizeUserProfile(profile);
  try {
    window.localStorage.setItem(FALLBACK_USER_PROFILE_KEY, JSON.stringify(sanitized));
  } catch {
    // Ignore cache failure
  }
  try {
    const db = await openHiveDb();
    const tx = db.transaction([SETTINGS_BOX], 'readwrite');
    tx.objectStore(SETTINGS_BOX).put({ key: 'user_profile', value: sanitized });
    await waitTransaction(tx);
  } catch {
    // Cached in localStorage above
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('nbudget:profile-updated', { detail: sanitized }));
  }
}

export async function setCurrencyLocal(currency: CurrencyCode): Promise<void> {
  try {
    const db = await openHiveDb();
    const tx = db.transaction([SETTINGS_BOX], 'readwrite');
    tx.objectStore(SETTINGS_BOX).put({ key: 'currency', value: currency });
    await waitTransaction(tx);
  } catch {
    window.localStorage.setItem(LEGACY_CURRENCY_KEY, currency);
  }
}

export async function setThemeLocal(theme: ThemeMode): Promise<void> {
  try {
    window.localStorage.setItem(THEME_CACHE_KEY, theme);
  } catch {
    // Ignore cache failure
  }
  try {
    const db = await openHiveDb();
    const tx = db.transaction([SETTINGS_BOX], 'readwrite');
    tx.objectStore(SETTINGS_BOX).put({ key: 'theme', value: theme });
    await waitTransaction(tx);
  } catch {
    // Cached in localStorage above
  }
}

export async function setAccentLocal(accent: AccentColor): Promise<void> {
  try {
    window.localStorage.setItem(ACCENT_CACHE_KEY, accent);
  } catch {
    // Ignore cache failure
  }
  try {
    const db = await openHiveDb();
    const tx = db.transaction([SETTINGS_BOX], 'readwrite');
    tx.objectStore(SETTINGS_BOX).put({ key: 'accent', value: accent });
    await waitTransaction(tx);
  } catch {
    // Cached in localStorage above
  }
}

/**
 * Full secure reset of all local app data (used by forgotten PIN recovery).
 */
export async function clearEntireLocalDatabase(): Promise<void> {
  try {
    const db = await openHiveDb();
    const stores = [
      EXPENSES_BOX,
      REMINDERS_BOX,
      WALLETS_BOX,
      RECURRING_BOX,
      INVOICES_BOX,
      CATEGORIES_BOX,
      PROJECTS_BOX,
      SETTINGS_BOX,
    ];
    const tx = db.transaction(stores, 'readwrite');
    for (const s of stores) {
      tx.objectStore(s).clear();
    }
    const walletStore = tx.objectStore(WALLETS_BOX);
    for (const w of DEFAULT_WALLETS) {
      walletStore.put(w);
    }
    await waitTransaction(tx);
  } catch {
    // Ignore IDB failure and clean localStorage below
  }

  try {
    window.localStorage.removeItem(LEGACY_EXPENSES_KEY);
    window.localStorage.removeItem(LEGACY_REMINDERS_KEY);
    window.localStorage.removeItem(FALLBACK_WALLETS_KEY);
    window.localStorage.removeItem(FALLBACK_BUDGETS_KEY);
    window.localStorage.removeItem(FALLBACK_RECURRING_KEY);
    window.localStorage.removeItem(FALLBACK_INVOICES_KEY);
    window.localStorage.removeItem(FALLBACK_CATEGORIES_KEY);
    window.localStorage.removeItem(FALLBACK_PROJECTS_KEY);
    window.localStorage.removeItem(FALLBACK_SAVINGS_GOAL_KEY);
    window.localStorage.removeItem(FALLBACK_USER_PROFILE_KEY);
    window.localStorage.removeItem('nbudget_device_id_v1');
    window.localStorage.removeItem(LEGACY_CURRENCY_KEY);
    window.localStorage.removeItem('nbudget_balance_hidden_v1');
  } catch {
    // Ignore storage cleanup errors
  }

  clearAllLocalSecurityKeys();
}

export interface BackupExtras {
  wallets?: WalletAccount[];
  budgets?: BudgetSettings;
  savingsGoal?: SavingsGoalSettings;
  recurring?: RecurringRule[];
  invoices?: SavedInvoiceRecord[];
  customCategories?: CustomCategory[];
  projects?: BudgetProject[];
  userProfile?: UserProfile;
}

export function buildLocalBackupPayload(
  expenses: Expense[],
  currency: CurrencyCode,
  reminders: ReminderTask[] = [],
  extras?: BackupExtras
): LocalBackupPayload {
  return {
    app: 'N Budget',
    version: 4,
    exportedAt: new Date().toISOString(),
    currency,
    expenses,
    reminders,
    wallets: extras?.wallets,
    budgets: extras?.budgets,
    savingsGoal: extras?.savingsGoal,
    recurring: extras?.recurring,
    invoices: extras?.invoices,
    customCategories: extras?.customCategories,
    projects: extras?.projects,
    userProfile: extras?.userProfile,
  };
}

export function exportLocalBackupJson(
  expenses: Expense[],
  currency: CurrencyCode,
  reminders: ReminderTask[] = [],
  extras?: BackupExtras
): number {
  const payload = buildLocalBackupPayload(expenses, currency, reminders, extras);
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const today = new Date().toISOString().slice(0, 10);
  link.href = url;
  link.download = `n-budget-sauvegarde-locale-${today}.json`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
  return recordBackupNow();
}

export function parseBackupJson(rawText: string): {
  expenses: Expense[];
  reminders: ReminderTask[];
  wallets: WalletAccount[];
  budgets?: BudgetSettings;
  savingsGoal?: SavingsGoalSettings;
  recurring: RecurringRule[];
  invoices: SavedInvoiceRecord[];
  customCategories: CustomCategory[];
  projects: BudgetProject[];
  userProfile?: UserProfile;
  currency?: CurrencyCode;
} {
  if (rawText.length > MAX_BACKUP_BYTES) {
    throw new Error('Fichier trop volumineux (max. 5 Mo).');
  }

  const parsed: unknown = JSON.parse(rawText);
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Fichier de sauvegarde invalide.');
  }

  const record = parsed as Record<string, unknown>;
  const rawList = Array.isArray(record.expenses)
    ? record.expenses
    : Array.isArray(parsed)
      ? parsed
      : null;

  if (!rawList) {
    throw new Error('Aucune liste d’opérations trouvée dans ce fichier.');
  }

  const validExpenses = rawList
    .slice(0, MAX_IMPORT_ITEMS)
    .filter(isValidExpense)
    .map(sanitizeExpense);
  const validReminders = Array.isArray(record.reminders)
    ? record.reminders.slice(0, MAX_IMPORT_ITEMS).filter(isValidReminder).map(sanitizeReminder)
    : [];
  const validWallets = Array.isArray(record.wallets)
    ? record.wallets.slice(0, 50).filter(isValidWallet).map(sanitizeWallet)
    : [];
  const validRecurring = Array.isArray(record.recurring)
    ? record.recurring.slice(0, 500).filter(isValidRecurringRule).map(sanitizeRecurringRule)
    : [];
  const validInvoices = Array.isArray(record.invoices)
    ? record.invoices.slice(0, 1000).filter(isValidSavedInvoice).map(sanitizeSavedInvoice)
    : [];
  const validCustomCategories = Array.isArray(record.customCategories)
    ? record.customCategories.slice(0, 100).filter(isValidCustomCategory).map(sanitizeCustomCategory)
    : [];
  const validProjects = Array.isArray(record.projects)
    ? record.projects.slice(0, 200).filter(isValidProject).map(sanitizeProject)
    : [];
  const budgets = record.budgets ? sanitizeBudgets(record.budgets) : undefined;
  const savingsGoal = record.savingsGoal ? sanitizeSavingsGoal(record.savingsGoal) : undefined;
  const userProfile = record.userProfile ? sanitizeUserProfile(record.userProfile) : undefined;
  const currency =
    typeof record.currency === 'string' && record.currency in CURRENCY_MAP
      ? (record.currency as CurrencyCode)
      : undefined;

  return {
    expenses: validExpenses,
    reminders: validReminders,
    wallets: validWallets,
    budgets,
    savingsGoal,
    recurring: validRecurring,
    invoices: validInvoices,
    customCategories: validCustomCategories,
    projects: validProjects,
    userProfile,
    currency,
  };
}
