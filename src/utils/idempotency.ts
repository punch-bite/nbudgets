import {
  CustomCategory,
  Expense,
  RecurringRule,
  ReminderTask,
  SavedInvoiceRecord,
  WalletAccount,
  isIncomeEntry,
} from '../types/expense';

export function normalizeMatchKey(value: string | undefined | null): string {
  if (!value) return '';
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');
}

export function createRequestIdempotencyKey(prefix = 'nb'): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}-${rand}`;
}

export function stableHash(input: string): string {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

export function dedupeById<T extends { id: string; updatedAt?: number; createdAt?: number }>(
  items: T[]
): T[] {
  const map = new Map<string, T>();
  for (const item of items) {
    const prev = map.get(item.id);
    if (!prev) {
      map.set(item.id, item);
      continue;
    }
    const prevTs = prev.updatedAt ?? prev.createdAt ?? 0;
    const nextTs = item.updatedAt ?? item.createdAt ?? 0;
    if (nextTs >= prevTs) {
      map.set(item.id, item);
    }
  }
  return Array.from(map.values());
}

export function dedupeMerge<T extends { id: string }>(
  existing: T[],
  incoming: T[],
  semanticKeyFn: (item: T) => string
): { merged: T[]; addedCount: number; skippedDuplicates: number } {
  const seenIds = new Set<string>(existing.map((item) => item.id));
  const seenKeys = new Set<string>(
    existing.map((item) => semanticKeyFn(item)).filter((k) => k.length > 0)
  );

  const merged = [...existing];
  let addedCount = 0;
  let skippedDuplicates = 0;

  for (const item of incoming) {
    if (seenIds.has(item.id)) {
      skippedDuplicates += 1;
      continue;
    }
    const key = semanticKeyFn(item);
    if (key && seenKeys.has(key)) {
      skippedDuplicates += 1;
      continue;
    }
    seenIds.add(item.id);
    if (key) seenKeys.add(key);
    merged.push(item);
    addedCount += 1;
  }

  return { merged, addedCount, skippedDuplicates };
}

export function expenseSemanticKey(entry: Expense): string {
  const kind = isIncomeEntry(entry) ? 'in' : 'out';
  const amount = Math.round((Number(entry.amount) || 0) * 100);
  const label = normalizeMatchKey(entry.label);
  return `${kind}|${entry.date}|${amount}|${label}|${entry.walletId ?? ''}`;
}

export function reminderSemanticKey(task: ReminderTask): string {
  const title = normalizeMatchKey(task.title);
  return `${title}|${task.date ?? ''}|${task.time}|${task.frequency}`;
}

export function walletSemanticKey(wallet: WalletAccount): string {
  return `${normalizeMatchKey(wallet.name)}|${wallet.kind}`;
}

export function recurringSemanticKey(rule: RecurringRule): string {
  const amount = Math.round((Number(rule.amount) || 0) * 100);
  return `${normalizeMatchKey(rule.label)}|${amount}|${rule.frequency}|${rule.nextDueDate ?? ''}`;
}

export function invoiceSemanticKey(inv: SavedInvoiceRecord): string {
  const raw = inv as unknown as { reference?: string; issueDate?: string; total?: number };
  if (raw.reference) return `ref:${normalizeMatchKey(raw.reference)}`;
  return `${raw.issueDate ?? ''}|${Math.round((Number(raw.total) || 0) * 100)}`;
}

export function categorySemanticKey(cat: CustomCategory): string {
  return normalizeMatchKey(cat.label);
}
