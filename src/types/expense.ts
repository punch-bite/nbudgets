export enum ExpenseCategory {
  Alimentation = 'alimentation',
  Transport = 'transport',
  Logement = 'logement',
  Sante = 'sante',
  Loisirs = 'loisirs',
  Achats = 'achats',
  Autre = 'autre',
}

export enum PaymentMethod {
  Carte = 'carte',
  Especes = 'especes',
  MobileMoney = 'mobile_money',
  Virement = 'virement',
}

export enum DashboardPeriod {
  Mois = 'mois',
  Trimestre = 'trimestre',
  Annee = 'annee',
}

export type EntryType = 'expense' | 'income';

export type CurrencyCode = 'EUR' | 'XOF' | 'XAF' | 'USD' | 'CAD' | 'CHF' | 'MAD';

export type ThemeMode = 'light' | 'dark';

export type AccentColor = 'mono' | 'green' | 'violet' | 'orange' | 'blue';

export interface AccentThemeMeta {
  id: AccentColor;
  label: string;
  swatch: string;
  bright: string;
}

export const ACCENT_COLORS: AccentThemeMeta[] = [
  { id: 'green', label: 'Vert', swatch: '#059669', bright: '#34D399' },
  { id: 'violet', label: 'Violet', swatch: '#7C3AED', bright: '#A78BFA' },
  { id: 'orange', label: 'Orange', swatch: '#EA580C', bright: '#FB923C' },
  { id: 'blue', label: 'Bleu', swatch: '#2563EB', bright: '#60A5FA' },
  { id: 'mono', label: 'Noir', swatch: '#111113', bright: '#E4E4E7' },
];

export type ActiveTab =
  | 'accueil'
  | 'ajouter'
  | 'tableau'
  | 'finances'
  | 'projets'
  | 'agences'
  | 'stock'
  | 'rappels'
  | 'historique'
  | 'rapports'
  | 'parametres'
  | 'legal';

export enum ReminderFrequency {
  Quotidien = 'quotidien',
  Semaine = 'semaine', // Lundi au vendredi
  Mensuel = 'mensuel',
  Unique = 'unique',
}

export enum RecurringFrequency {
  Quotidien = 'quotidien',
  Hebdomadaire = 'hebdomadaire',
  Mensuel = 'mensuel',
  Annuel = 'annuel',
}

export type CategoryIconName =
  | 'utensils'
  | 'car'
  | 'home'
  | 'heart'
  | 'ticket'
  | 'bag'
  | 'briefcase'
  | 'graduation'
  | 'wifi'
  | 'zap'
  | 'gift'
  | 'plane'
  | 'coffee'
  | 'dumbbell'
  | 'baby'
  | 'paw'
  | 'wrench'
  | 'wallet'
  | 'trending'
  | 'music'
  | 'phone'
  | 'book'
  | 'more';

export const CATEGORY_ICON_OPTIONS: { id: CategoryIconName; label: string }[] = [
  { id: 'utensils', label: 'Repas' },
  { id: 'car', label: 'Auto' },
  { id: 'home', label: 'Maison' },
  { id: 'heart', label: 'Santé' },
  { id: 'ticket', label: 'Loisirs' },
  { id: 'bag', label: 'Achats' },
  { id: 'briefcase', label: 'Travail' },
  { id: 'trending', label: 'Revenu' },
  { id: 'wallet', label: 'Épargne' },
  { id: 'graduation', label: 'Études' },
  { id: 'wifi', label: 'Internet' },
  { id: 'zap', label: 'Énergie' },
  { id: 'phone', label: 'Téléphone' },
  { id: 'coffee', label: 'Café' },
  { id: 'gift', label: 'Cadeau' },
  { id: 'plane', label: 'Voyage' },
  { id: 'dumbbell', label: 'Sport' },
  { id: 'baby', label: 'Enfants' },
  { id: 'paw', label: 'Animaux' },
  { id: 'wrench', label: 'Entretien' },
  { id: 'music', label: 'Musique' },
  { id: 'book', label: 'Livres' },
  { id: 'more', label: 'Autre' },
];

export const CATEGORY_COLOR_PALETTE: string[] = [
  '#059669',
  '#0EA5E9',
  '#2563EB',
  '#4F46E5',
  '#7C3AED',
  '#DB2777',
  '#E11D48',
  '#EA580C',
  '#D97706',
  '#CA8A04',
  '#475569',
  '#111113',
];

export interface CustomCategory {
  id: string;
  label: string;
  shortLabel: string;
  icon: CategoryIconName;
  color: string;
  createdAt: number;
}

export type WalletKind = 'cash' | 'bank' | 'mobile_money' | 'other';

export interface WalletAccount {
  id: string;
  name: string;
  shortName: string;
  kind: WalletKind;
  color: string;
  initialBalance: number;
  createdAt: number;
}

export interface BudgetSettings {
  globalMonthly?: number;
  byCategory: Record<string, number>;
  updatedAt: number;
}

export interface SavingsGoalSettings {
  monthlyTarget?: number;
  targetWalletId?: string; // undefined or 'all' tracks net savings across all wallets
  updatedAt: number;
}

export interface UserProfile {
  name: string;
  email: string;
  updatedAt: number;
}

export interface RecurringRule {
  id: string;
  label: string;
  type: EntryType;
  amount: number;
  category: string;
  paymentMethod: PaymentMethod;
  walletId?: string;
  frequency: RecurringFrequency;
  nextDueDate: string; // YYYY-MM-DD
  enabled: boolean;
  note?: string;
  lastGeneratedDate?: string; // YYYY-MM-DD
  generatedCount: number;
  createdAt: number;
}

export type InvoiceDocType = 'facture' | 'rapport';
export type InvoiceReportMode = 'annuel' | 'trimestriel' | 'mensuel' | 'libre';

export interface SavedInvoiceRecord {
  id: string;
  ref: string; // NB-YYYY-XXX
  docType: InvoiceDocType;
  mode: InvoiceReportMode;
  year: number;
  quarter?: number;
  month?: number;
  startDate?: string;
  endDate?: string;
  periodLabel: string;
  issueDate: string;
  ownerName: string;
  ownerContact: string;
  footerNote: string;
  totalAmount: number;
  incomeTotal?: number;
  expenseCount: number;
  includeDetails: boolean;
  createdAt: number;
}

export interface ReminderTask {
  id: string;
  title: string;
  category: string;
  paymentMethod: PaymentMethod;
  estimatedAmount?: number;
  time: string; // HH:MM
  frequency: ReminderFrequency;
  date?: string; // YYYY-MM-DD (used for unique or monthly day anchor)
  enabled: boolean;
  completedDate?: string; // YYYY-MM-DD when marked done/logged
  lastTriggeredKey?: string; // YYYY-MM-DD_HH:MM to avoid duplicate alerts
  snoozeUntil?: number; // epoch ms when snoozed
  note?: string;
  createdAt: number;
}

export type ProjectStatus = 'actif' | 'termine' | 'archive';

export interface ProjectTask {
  id: string;
  title: string;
  estimatedCost?: number;
  done: boolean;
}

export interface BudgetProject {
  id: string;
  name: string;
  description?: string;
  budgetLimit: number;
  color: string;
  status: ProjectStatus;
  walletId?: string;
  deadline?: string; // YYYY-MM-DD
  tasks: ProjectTask[];
  createdAt: number;
  updatedAt: number;
}

export interface Expense {
  id: string;
  type?: EntryType; // Defaults to 'expense' for full backward compatibility
  amount: number;
  label: string;
  category: string;
  paymentMethod: PaymentMethod;
  walletId?: string;
  projectId?: string;
  date: string; // YYYY-MM-DD
  time?: string; // HH:MM
  note?: string;
  recurringRuleId?: string;
  createdAt: number;
}

export interface CategoryMeta {
  id: string;
  label: string;
  shortLabel: string;
  color: string;
  softBg: string;
  icon?: CategoryIconName;
  isCustom?: boolean;
}

export interface PaymentMethodMeta {
  id: PaymentMethod;
  label: string;
}

export interface CurrencyMeta {
  code: CurrencyCode;
  label: string;
  symbol: string;
  decimals: number;
  locale: string;
}

export const CATEGORIES: CategoryMeta[] = [
  {
    id: ExpenseCategory.Alimentation,
    label: 'Alimentation',
    shortLabel: 'Repas',
    color: '#059669',
    softBg: '#F4F4F5',
    icon: 'utensils',
  },
  {
    id: ExpenseCategory.Transport,
    label: 'Transport',
    shortLabel: 'Transp.',
    color: '#2563EB',
    softBg: '#F4F4F5',
    icon: 'car',
  },
  {
    id: ExpenseCategory.Logement,
    label: 'Logement & factures',
    shortLabel: 'Factures',
    color: '#4F46E5',
    softBg: '#F4F4F5',
    icon: 'home',
  },
  {
    id: ExpenseCategory.Sante,
    label: 'Santé',
    shortLabel: 'Santé',
    color: '#E11D48',
    softBg: '#F4F4F5',
    icon: 'heart',
  },
  {
    id: ExpenseCategory.Loisirs,
    label: 'Loisirs',
    shortLabel: 'Loisirs',
    color: '#D97706',
    softBg: '#F4F4F5',
    icon: 'ticket',
  },
  {
    id: ExpenseCategory.Achats,
    label: 'Achats',
    shortLabel: 'Achats',
    color: '#71717A',
    softBg: '#F4F4F5',
    icon: 'bag',
  },
  {
    id: ExpenseCategory.Autre,
    label: 'Autre',
    shortLabel: 'Autre',
    color: '#94A3B8',
    softBg: '#F4F4F5',
    icon: 'more',
  },
];

export const CATEGORY_MAP: Record<string, CategoryMeta> = CATEGORIES.reduce(
  (acc, cat) => {
    acc[cat.id] = cat;
    return acc;
  },
  {} as Record<string, CategoryMeta>
);

export const INCOME_SUGGESTED_COLOR = '#059669';

export function isIncomeEntry(entry: Pick<Expense, 'type'>): boolean {
  return entry.type === 'income';
}

export function getAllCategories(customCategories: CustomCategory[] = []): CategoryMeta[] {
  const customMetas: CategoryMeta[] = customCategories.map((c) => ({
    id: c.id,
    label: c.label,
    shortLabel: c.shortLabel || c.label.slice(0, 10),
    color: c.color,
    softBg: '#F4F4F5',
    icon: c.icon,
    isCustom: true,
  }));
  return [...CATEGORIES, ...customMetas];
}

export function getCategoryMeta(
  categoryId: string,
  customCategories: CustomCategory[] = []
): CategoryMeta {
  if (categoryId in CATEGORY_MAP) {
    return CATEGORY_MAP[categoryId];
  }
  const found = customCategories.find((c) => c.id === categoryId);
  if (found) {
    return {
      id: found.id,
      label: found.label,
      shortLabel: found.shortLabel || found.label.slice(0, 10),
      color: found.color,
      softBg: '#F4F4F5',
      icon: found.icon,
      isCustom: true,
    };
  }
  return CATEGORY_MAP[ExpenseCategory.Autre];
}

export const PAYMENT_METHODS: PaymentMethodMeta[] = [
  { id: PaymentMethod.Carte, label: 'Carte bancaire' },
  { id: PaymentMethod.Especes, label: 'Espèces' },
  { id: PaymentMethod.MobileMoney, label: 'Mobile Money' },
  { id: PaymentMethod.Virement, label: 'Virement' },
];

export const PAYMENT_METHOD_MAP: Record<PaymentMethod, PaymentMethodMeta> = PAYMENT_METHODS.reduce(
  (acc, method) => {
    acc[method.id] = method;
    return acc;
  },
  {} as Record<PaymentMethod, PaymentMethodMeta>
);

export const DEFAULT_WALLETS: WalletAccount[] = [
  {
    id: 'wallet-cash',
    name: 'Cash',
    shortName: 'Cash',
    kind: 'cash',
    color: '#059669',
    initialBalance: 0,
    createdAt: 1,
  },
  {
    id: 'wallet-bank',
    name: 'Banque',
    shortName: 'Banque',
    kind: 'bank',
    color: '#2563EB',
    initialBalance: 0,
    createdAt: 2,
  },
  {
    id: 'wallet-mobile',
    name: 'Mobile Money',
    shortName: 'Mobile',
    kind: 'mobile_money',
    color: '#D97706',
    initialBalance: 0,
    createdAt: 3,
  },
];

export function inferWalletIdFromPayment(
  paymentMethod: PaymentMethod,
  wallets: WalletAccount[] = DEFAULT_WALLETS
): string {
  const byKind = (kind: WalletKind) => wallets.find((w) => w.kind === kind)?.id;
  if (paymentMethod === PaymentMethod.Especes) {
    return byKind('cash') || wallets[0]?.id || 'wallet-cash';
  }
  if (paymentMethod === PaymentMethod.MobileMoney) {
    return byKind('mobile_money') || wallets[0]?.id || 'wallet-mobile';
  }
  return byKind('bank') || wallets[0]?.id || 'wallet-bank';
}

export function resolveExpenseWalletId(
  entry: Pick<Expense, 'walletId' | 'paymentMethod'>,
  wallets: WalletAccount[] = DEFAULT_WALLETS
): string {
  if (entry.walletId && wallets.some((w) => w.id === entry.walletId)) {
    return entry.walletId;
  }
  return inferWalletIdFromPayment(entry.paymentMethod, wallets);
}

export const RECURRING_FREQUENCY_LABELS: Record<RecurringFrequency, string> = {
  [RecurringFrequency.Quotidien]: 'Quotidien',
  [RecurringFrequency.Hebdomadaire]: 'Hebdomadaire',
  [RecurringFrequency.Mensuel]: 'Mensuel',
  [RecurringFrequency.Annuel]: 'Annuel',
};

export const CURRENCIES: CurrencyMeta[] = [
  { code: 'EUR', label: 'Euro (€)', symbol: '€', decimals: 2, locale: 'fr-FR' },
  { code: 'XOF', label: 'Franc CFA BCEAO (FCFA)', symbol: 'FCFA', decimals: 0, locale: 'fr-FR' },
  { code: 'XAF', label: 'Franc CFA BEAC (FCFA)', symbol: 'FCFA', decimals: 0, locale: 'fr-FR' },
  { code: 'USD', label: 'Dollar américain ($)', symbol: '$', decimals: 2, locale: 'fr-FR' },
  { code: 'CAD', label: 'Dollar canadien (CA$)', symbol: 'CA$', decimals: 2, locale: 'fr-CA' },
  { code: 'CHF', label: 'Franc suisse (CHF)', symbol: 'CHF', decimals: 2, locale: 'fr-CH' },
  { code: 'MAD', label: 'Dirham marocain (DH)', symbol: 'DH', decimals: 2, locale: 'fr-FR' },
];

export const CURRENCY_MAP: Record<CurrencyCode, CurrencyMeta> = CURRENCIES.reduce(
  (acc, cur) => {
    acc[cur.code] = cur;
    return acc;
  },
  {} as Record<CurrencyCode, CurrencyMeta>
);
