import {
  CURRENCY_MAP,
  CurrencyCode,
  CustomCategory,
  Expense,
  PAYMENT_METHOD_MAP,
  getCategoryMeta,
  isIncomeEntry,
} from '../types/expense';

export const MONTH_NAMES_FR = [
  'Janvier',
  'Février',
  'Mars',
  'Avril',
  'Mai',
  'Juin',
  'Juillet',
  'Août',
  'Septembre',
  'Octobre',
  'Novembre',
  'Décembre',
];

export const MONTH_SHORT_FR = [
  'Jan',
  'Fév',
  'Mar',
  'Avr',
  'Mai',
  'Jun',
  'Jul',
  'Aoû',
  'Sep',
  'Oct',
  'Nov',
  'Déc',
];

export const DAY_SHORT_FR = ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam'];

export function toDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getTodayKey(): string {
  return toDateKey(new Date());
}

export function getCurrentTimeString(): string {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

export function parseDateKey(dateKey: string): Date {
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function shiftDateKey(dateKey: string, deltaDays: number): string {
  const d = parseDateKey(dateKey);
  d.setDate(d.getDate() + deltaDays);
  return toDateKey(d);
}

export function getRecentDays(count: number, endDateKey: string = getTodayKey()): string[] {
  const days: string[] = [];
  for (let i = count - 1; i >= 0; i--) {
    days.push(shiftDateKey(endDateKey, -i));
  }
  return days;
}

export function formatCurrency(amount: number, currencyCode: CurrencyCode, compact = false): string {
  const meta = CURRENCY_MAP[currencyCode] || CURRENCY_MAP.EUR;
  const isWhole = meta.decimals === 0;
  const formattedNumber = new Intl.NumberFormat(meta.locale, {
    minimumFractionDigits: compact && Math.abs(amount) >= 1000 ? 0 : meta.decimals,
    maximumFractionDigits: compact && Math.abs(amount) >= 1000 ? 1 : isWhole ? 0 : meta.decimals,
    notation: compact && Math.abs(amount) >= 10000 ? 'compact' : 'standard',
  }).format(amount);

  return `${formattedNumber} ${meta.symbol}`;
}

export function formatShortNumber(amount: number, currencyCode: CurrencyCode): string {
  const meta = CURRENCY_MAP[currencyCode] || CURRENCY_MAP.EUR;
  if (Math.abs(amount) >= 1000000) {
    return `${(amount / 1000000).toFixed(1).replace('.', ',')}M`;
  }
  if (Math.abs(amount) >= 1000) {
    return `${(amount / 1000).toFixed(amount >= 10000 ? 0 : 1).replace('.', ',')}k`;
  }
  return new Intl.NumberFormat(meta.locale, {
    maximumFractionDigits: meta.decimals === 0 ? 0 : 0,
  }).format(amount);
}

export function formatDateHeading(dateKey: string): string {
  const today = getTodayKey();
  const yesterday = shiftDateKey(today, -1);
  if (dateKey === today) {
    return "Aujourd'hui";
  }
  if (dateKey === yesterday) {
    return 'Hier';
  }
  const date = parseDateKey(dateKey);
  const formatted = new Intl.DateTimeFormat('fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: date.getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined,
  }).format(date);
  return formatted.charAt(0).toUpperCase() + formatted.slice(1);
}

export function formatDateCompact(dateKey: string): string {
  const date = parseDateKey(dateKey);
  return new Intl.DateTimeFormat('fr-FR', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

export function getDaysInMonth(year: number, monthIndex: number): number {
  return new Date(year, monthIndex + 1, 0).getDate();
}

export function getQuarterIndex(monthIndex: number): number {
  return Math.floor(monthIndex / 3); // 0..3
}

export function getQuarterLabel(year: number, quarterIndex: number): string {
  const startMonth = MONTH_SHORT_FR[quarterIndex * 3];
  const endMonth = MONTH_SHORT_FR[quarterIndex * 3 + 2];
  return `T${quarterIndex + 1} ${year} (${startMonth} – ${endMonth})`;
}

export function getQuarterShortRange(quarterIndex: number): string {
  return `${MONTH_SHORT_FR[quarterIndex * 3]} – ${MONTH_SHORT_FR[quarterIndex * 3 + 2]}`;
}

export function formatTimeDisplay(time?: string): string {
  if (!time) return '';
  return time.replace(':', 'h');
}

export function parseAmountInput(raw: string): number {
  const cleaned = raw.replace(/\s/g, '').replace(',', '.');
  const parsed = Number.parseFloat(cleaned);
  return Number.isFinite(parsed) ? parsed : NaN;
}

export function exportExpensesToCsv(
  expenses: Expense[],
  currencyCode: CurrencyCode,
  customCategories: CustomCategory[] = []
): void {
  const header = ['Date', 'Heure', 'Type', 'Libellé', 'Catégorie', 'Mode de paiement', `Montant (${currencyCode})`, 'Note'];
  const sorted = [...expenses].sort((a, b) => {
    if (a.date !== b.date) return b.date.localeCompare(a.date);
    return (b.time || '').localeCompare(a.time || '');
  });

  const escapeCsv = (value: string) => {
    const trimmed = value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
    const neutralized = /^[=+\-@\t\r]/.test(trimmed) ? `'${trimmed}` : trimmed;
    const safe = neutralized.replace(/"/g, '""');
    return `"${safe}"`;
  };

  const rows = sorted.map((item) => [
    item.date,
    item.time || '',
    isIncomeEntry(item) ? 'Revenu' : 'Dépense',
    escapeCsv(item.label),
    escapeCsv(getCategoryMeta(item.category, customCategories).label),
    escapeCsv(PAYMENT_METHOD_MAP[item.paymentMethod]?.label || item.paymentMethod),
    item.amount.toFixed(CURRENCY_MAP[currencyCode]?.decimals ?? 2).replace('.', ','),
    escapeCsv(item.note || ''),
  ]);

  const csvContent = '\uFEFF' + [header.join(';'), ...rows.map((r) => r.join(';'))].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `n-budget-depenses-${getTodayKey()}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
