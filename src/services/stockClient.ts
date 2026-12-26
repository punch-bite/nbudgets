import { createRequestIdempotencyKey, dedupeById } from '../utils/idempotency';
import { isNativeApp } from '../utils/native';
import { getOrCreateProfileDeviceId } from '../utils/profileSync';
import { emitTelemetryEvent } from './telemetryClient';

export type StockMovementType = 'in' | 'out' | 'adjustment';

export interface StockItem {
  id: string;
  workspaceId: string;
  sku: string;
  name: string;
  category: string;
  quantity: number;
  minThreshold: number;
  unit: string;
  unitPrice: number;
  taxRate?: number;
  imageDataUrl?: string;
  supplier: string;
  location: string;
  createdAt: number;
  updatedAt: number;
}

export interface StockMovement {
  id: string;
  workspaceId: string;
  itemId: string;
  itemName: string;
  type: StockMovementType;
  quantity: number;
  previousQty: number;
  newQty: number;
  reason: string;
  createdAt: number;
}

export interface StockSummary {
  totalItems: number;
  totalUnits: number;
  totalValue: number;
  lowStockCount: number;
  outOfStockCount: number;
}

export interface StockItemInput {
  sku?: string;
  name: string;
  category: string;
  quantity: number;
  minThreshold: number;
  unit: string;
  unitPrice: number;
  taxRate?: number;
  imageDataUrl?: string;
  supplier?: string;
  location?: string;
}

const LOCAL_ITEMS_KEY = 'nbudget_stock_items_cache_v1';
const LOCAL_MOVEMENTS_KEY = 'nbudget_stock_movements_cache_v1';

function getBaseUrl(): string {
  if (!isNativeApp()) return '';
  const envOrigin = (import.meta.env.VITE_VERCEL_APP_URL as string | undefined)?.trim();
  const base =
    envOrigin && envOrigin.startsWith('https://') ? envOrigin : 'https://nbudgets.vercel.app';
  return base.replace(/\/+$/, '');
}

function readLocalItems(): StockItem[] {
  try {
    const raw = window.localStorage.getItem(LOCAL_ITEMS_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as StockItem[]) : [];
  } catch {
    return [];
  }
}

function writeLocalItems(items: StockItem[]): void {
  try {
    window.localStorage.setItem(LOCAL_ITEMS_KEY, JSON.stringify(items));
  } catch {
    // ignore storage errors
  }
}

function readLocalMovements(): StockMovement[] {
  try {
    const raw = window.localStorage.getItem(LOCAL_MOVEMENTS_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as StockMovement[]) : [];
  } catch {
    return [];
  }
}

function writeLocalMovements(movements: StockMovement[]): void {
  try {
    window.localStorage.setItem(LOCAL_MOVEMENTS_KEY, JSON.stringify(movements.slice(0, 200)));
  } catch {
    // ignore storage errors
  }
}

export function computeStockSummary(items: StockItem[]): StockSummary {
  let totalUnits = 0;
  let totalValue = 0;
  let lowStockCount = 0;
  let outOfStockCount = 0;
  for (const item of items) {
    totalUnits += item.quantity;
    totalValue += item.quantity * item.unitPrice;
    if (item.quantity <= 0) {
      outOfStockCount += 1;
    } else if (item.minThreshold > 0 && item.quantity <= item.minThreshold) {
      lowStockCount += 1;
    }
  }
  return {
    totalItems: items.length,
    totalUnits: Math.round(totalUnits * 100) / 100,
    totalValue: Math.round(totalValue * 100) / 100,
    lowStockCount,
    outOfStockCount,
  };
}

export async function fetchStockData(): Promise<{
  items: StockItem[];
  movements: StockMovement[];
  summary: StockSummary;
  mode: 'service' | 'local';
}> {
  const workspaceId = getOrCreateProfileDeviceId();
  if (typeof navigator === 'undefined' || navigator.onLine !== false) {
    try {
      const [itemsRes, movRes] = await Promise.all([
        fetch(`${getBaseUrl()}/api/services/stock/items?workspaceId=${encodeURIComponent(workspaceId)}`),
        fetch(`${getBaseUrl()}/api/services/stock/movements?workspaceId=${encodeURIComponent(workspaceId)}`),
      ]);
      if (itemsRes.ok && movRes.ok) {
        const itemsJson = (await itemsRes.json()) as { items?: StockItem[]; summary?: StockSummary };
        const movJson = (await movRes.json()) as { movements?: StockMovement[] };
        const serverItems = Array.isArray(itemsJson.items) ? itemsJson.items : [];
        const serverMovements = Array.isArray(movJson.movements) ? movJson.movements : [];
        if (serverItems.length > 0 || readLocalItems().length === 0) {
          writeLocalItems(serverItems);
          writeLocalMovements(serverMovements);
          return {
            items: serverItems,
            movements: serverMovements,
            summary: itemsJson.summary || computeStockSummary(serverItems),
            mode: 'service',
          };
        }
      }
    } catch {
      // fall back to local cache seamlessly
    }
  }

  const localItems = readLocalItems();
  const localMovements = readLocalMovements();
  return {
    items: localItems,
    movements: localMovements,
    summary: computeStockSummary(localItems),
    mode: 'local',
  };
}

export async function createStockItem(input: StockItemInput): Promise<StockItem> {
  const workspaceId = getOrCreateProfileDeviceId();
  const idempotencyKey = createRequestIdempotencyKey('stock-item');
  try {
    const res = await fetch(`${getBaseUrl()}/api/services/stock/items`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Idempotency-Key': idempotencyKey,
      },
      body: JSON.stringify({ ...input, workspaceId }),
    });
    if (res.ok) {
      const json = (await res.json()) as { item: StockItem };
      const items = dedupeById([json.item, ...readLocalItems()]);
      writeLocalItems(items);
      void emitTelemetryEvent({
        eventType: 'stock_update',
        serviceName: 'stock',
        detail: `Nouvel article : ${json.item.name}`,
      });
      return json.item;
    }
  } catch {
    // offline fallback below
  }

  const now = Date.now();
  const id =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${now}-${Math.random().toString(36).slice(2, 8)}`;
  const item: StockItem = {
    id,
    workspaceId,
    sku: (input.sku || '').trim().toUpperCase(),
    name: input.name.trim(),
    category: input.category.trim() || 'Général',
    quantity: Math.max(0, input.quantity || 0),
    minThreshold: Math.max(0, input.minThreshold || 0),
    unit: input.unit.trim() || 'unité',
    unitPrice: Math.max(0, input.unitPrice || 0),
    taxRate: Math.min(100, Math.max(0, input.taxRate || 0)),
    imageDataUrl: (input.imageDataUrl || '').trim(),
    supplier: (input.supplier || '').trim(),
    location: (input.location || '').trim(),
    createdAt: now,
    updatedAt: now,
  };
  writeLocalItems([item, ...readLocalItems()]);
  if (item.quantity > 0) {
    writeLocalMovements([
      {
        id: `${now}-mov`,
        workspaceId,
        itemId: id,
        itemName: item.name,
        type: 'in',
        quantity: item.quantity,
        previousQty: 0,
        newQty: item.quantity,
        reason: 'Stock initial',
        createdAt: now,
      },
      ...readLocalMovements(),
    ]);
  }
  return item;
}

export async function updateStockItem(id: string, input: Omit<StockItemInput, 'quantity'>): Promise<StockItem> {
  const workspaceId = getOrCreateProfileDeviceId();
  try {
    const res = await fetch(`${getBaseUrl()}/api/services/stock/items/${encodeURIComponent(id)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...input, workspaceId }),
    });
    if (res.ok) {
      const json = (await res.json()) as { item: StockItem };
      const items = readLocalItems().map((i) => (i.id === id ? json.item : i));
      writeLocalItems(items);
      void emitTelemetryEvent({
        eventType: 'stock_update',
        serviceName: 'stock',
        detail: `Article modifié : ${json.item.name}`,
      });
      return json.item;
    }
  } catch {
    // offline fallback below
  }

  const localItems = readLocalItems();
  const existing = localItems.find((i) => i.id === id);
  if (!existing) throw new Error('Article introuvable.');
  const updated: StockItem = {
    ...existing,
    sku: (input.sku || '').trim().toUpperCase(),
    name: input.name.trim(),
    category: input.category.trim() || 'Général',
    minThreshold: Math.max(0, input.minThreshold || 0),
    unit: input.unit.trim() || 'unité',
    unitPrice: Math.max(0, input.unitPrice || 0),
    taxRate: Math.min(100, Math.max(0, input.taxRate || 0)),
    imageDataUrl: (input.imageDataUrl || '').trim(),
    supplier: (input.supplier || '').trim(),
    location: (input.location || '').trim(),
    updatedAt: Date.now(),
  };
  writeLocalItems(localItems.map((i) => (i.id === id ? updated : i)));
  return updated;
}

export async function deleteStockItem(id: string): Promise<void> {
  const workspaceId = getOrCreateProfileDeviceId();
  try {
    await fetch(
      `${getBaseUrl()}/api/services/stock/items/${encodeURIComponent(id)}?workspaceId=${encodeURIComponent(workspaceId)}`,
      { method: 'DELETE' }
    );
  } catch {
    // ignore offline error and remove locally
  }
  writeLocalItems(readLocalItems().filter((i) => i.id !== id));
  writeLocalMovements(readLocalMovements().filter((m) => m.itemId !== id));
}

export async function recordStockMovement(
  itemId: string,
  payload: { type: StockMovementType; quantity: number; reason?: string }
): Promise<{ item: StockItem; movement: StockMovement }> {
  const workspaceId = getOrCreateProfileDeviceId();
  const idempotencyKey = createRequestIdempotencyKey('stock-mov');
  try {
    const res = await fetch(
      `${getBaseUrl()}/api/services/stock/items/${encodeURIComponent(itemId)}/movements`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': idempotencyKey,
        },
        body: JSON.stringify({ ...payload, workspaceId }),
      }
    );
    if (res.ok) {
      const json = (await res.json()) as { item: StockItem; movement: StockMovement };
      writeLocalItems(dedupeById([json.item, ...readLocalItems()]));
      writeLocalMovements(dedupeById([json.movement, ...readLocalMovements()]));
      void emitTelemetryEvent({
        eventType: 'stock_update',
        serviceName: 'stock',
        detail: `Mouvement (${payload.type}) : ${json.item.name}`,
      });
      return json;
    }
    const errJson = (await res.json().catch(() => null)) as { error?: string } | null;
    if (res.status === 400 && errJson?.error) {
      throw new Error(errJson.error);
    }
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('Quantité insuffisante')) {
      throw err;
    }
  }

  const items = readLocalItems();
  const current = items.find((i) => i.id === itemId);
  if (!current) throw new Error('Article introuvable.');
  const previousQty = current.quantity;
  let newQty = previousQty;
  if (payload.type === 'in') newQty = previousQty + payload.quantity;
  else if (payload.type === 'out') {
    if (payload.quantity > previousQty) {
      throw new Error(`Quantité insuffisante en stock (${previousQty} ${current.unit}).`);
    }
    newQty = previousQty - payload.quantity;
  } else {
    newQty = payload.quantity;
  }
  const now = Date.now();
  const item: StockItem = { ...current, quantity: Math.round(newQty * 100) / 100, updatedAt: now };
  const movement: StockMovement = {
    id: `${now}-${Math.random().toString(36).slice(2, 7)}`,
    workspaceId,
    itemId,
    itemName: current.name,
    type: payload.type,
    quantity: payload.quantity,
    previousQty,
    newQty: item.quantity,
    reason:
      (payload.reason || '').trim() ||
      (payload.type === 'in'
        ? 'Entrée stock'
        : payload.type === 'out'
          ? 'Sortie stock'
          : 'Ajustement inventaire'),
    createdAt: now,
  };
  writeLocalItems(items.map((i) => (i.id === itemId ? item : i)));
  writeLocalMovements([movement, ...readLocalMovements()]);
  return { item, movement };
}

export function exportStockToCsv(items: StockItem[]): void {
  const esc = (v: string | number) => {
    const str = String(v ?? '');
    const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
    return `"${safe.replace(/"/g, '""')}"`;
  };
  const headers = [
    'Référence',
    'Article',
    'Catégorie',
    'Quantité',
    'Seuil alerte',
    'Unité',
    'Prix unitaire HT',
    'Impôt / TVA (%)',
    'Prix unitaire TTC',
    'Valeur HT',
    'Fournisseur',
    'Emplacement',
  ];
  const rows = items.map((i) => {
    const tax = Number(i.taxRate) || 0;
    const priceTtc = Math.round(i.unitPrice * (1 + tax / 100) * 100) / 100;
    return [
      i.sku || '-',
      i.name,
      i.category,
      i.quantity,
      i.minThreshold,
      i.unit,
      i.unitPrice,
      tax,
      priceTtc,
      Math.round(i.quantity * i.unitPrice * 100) / 100,
      i.supplier || '-',
      i.location || '-',
    ]
      .map(esc)
      .join(',');
  });
  const blob = new Blob([`\uFEFF${[headers.join(','), ...rows].join('\n')}`], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `nbudget-stock-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

// --- Company Profile (Fiche d'entreprise) ---
export interface StockCompanyProfile {
  workspaceId: string;
  companyName: string;
  legalForm: string;
  registrationNumber: string;
  taxId: string;
  address: string;
  city: string;
  country: string;
  phone: string;
  email: string;
  website: string;
  defaultTaxRate: number;
  paymentTerms: string;
  legalNotes: string;
  logoDataUrl: string;
  updatedAt: number;
}

export type StockCompanyProfileInput = Omit<StockCompanyProfile, 'workspaceId' | 'updatedAt'>;

// --- Suppliers (Fournisseurs) ---
export interface StockSupplier {
  id: string;
  workspaceId: string;
  name: string;
  contactName: string;
  email: string;
  phone: string;
  address: string;
  city: string;
  category: string;
  leadTime: string;
  paymentTerms: string;
  notes: string;
  status: 'active' | 'inactive';
  createdAt: number;
  updatedAt: number;
}

export type StockSupplierInput = Omit<StockSupplier, 'id' | 'workspaceId' | 'createdAt' | 'updatedAt'>;

// --- Clients (Répertoire clients) ---
export interface StockClient {
  id: string;
  workspaceId: string;
  name: string;
  companyName: string;
  email: string;
  phone: string;
  address: string;
  city: string;
  taxId: string;
  notes: string;
  createdAt: number;
  updatedAt: number;
}

export type StockClientInput = Omit<StockClient, 'id' | 'workspaceId' | 'createdAt' | 'updatedAt'>;

// --- Stock Invoices (Facturation, devis, bons de livraison, avoirs) ---
export type StockInvoiceType = 'sale' | 'purchase' | 'quote' | 'delivery' | 'credit_note';
export type StockInvoiceStatus = 'brouillon' | 'envoyee' | 'payee' | 'annulee';

export const INVOICE_TYPE_LABELS: Record<StockInvoiceType, string> = {
  sale: 'Facture vente',
  purchase: 'Facture achat',
  quote: 'Devis',
  delivery: 'Bon de livraison',
  credit_note: 'Avoir',
};

export const INVOICE_TYPE_PREFIX: Record<StockInvoiceType, string> = {
  sale: 'FS',
  purchase: 'FA',
  quote: 'DV',
  delivery: 'BL',
  credit_note: 'AV',
};

export interface StockInvoiceLineItem {
  itemId: string;
  sku: string;
  name: string;
  unit: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
}

export interface StockInvoice {
  id: string;
  workspaceId: string;
  invoiceNumber: string;
  invoiceType: StockInvoiceType;
  status: StockInvoiceStatus;
  supplierId: string;
  clientId: string;
  sourceInvoiceId: string;
  partyName: string;
  partyEmail: string;
  partyPhone: string;
  partyAddress: string;
  issueDate: string;
  dueDate: string;
  items: StockInvoiceLineItem[];
  subtotal: number;
  discountRate: number;
  taxRate: number;
  total: number;
  notes: string;
  stockApplied: boolean;
  walletId: string;
  financeSynced: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface StockInvoiceInput {
  invoiceNumber?: string;
  invoiceType: StockInvoiceType;
  status: StockInvoiceStatus;
  supplierId?: string;
  clientId?: string;
  sourceInvoiceId?: string;
  partyName: string;
  partyEmail?: string;
  partyPhone?: string;
  partyAddress?: string;
  issueDate: string;
  dueDate?: string;
  items: StockInvoiceLineItem[];
  discountRate: number;
  taxRate: number;
  notes?: string;
  applyStock: boolean;
  walletId?: string;
  financeSynced?: boolean;
}

export interface StockBackupPayload {
  version: number;
  exportedAt: string;
  company: StockCompanyProfile | null;
  items: StockItem[];
  movements: StockMovement[];
  suppliers: StockSupplier[];
  clients: StockClient[];
  invoices: StockInvoice[];
}

const LOCAL_COMPANY_KEY = 'nbudget_stock_company_cache_v1';
const LOCAL_SUPPLIERS_KEY = 'nbudget_stock_suppliers_cache_v1';
const LOCAL_CLIENTS_KEY = 'nbudget_stock_clients_cache_v1';
const LOCAL_INVOICES_KEY = 'nbudget_stock_invoices_cache_v1';

function readLocalCompany(): StockCompanyProfile | null {
  try {
    const raw = window.localStorage.getItem(LOCAL_COMPANY_KEY);
    return raw ? (JSON.parse(raw) as StockCompanyProfile) : null;
  } catch {
    return null;
  }
}

function writeLocalCompany(company: StockCompanyProfile): void {
  try {
    window.localStorage.setItem(LOCAL_COMPANY_KEY, JSON.stringify(company));
  } catch {
    // ignore storage errors
  }
}

function readLocalSuppliers(): StockSupplier[] {
  try {
    const raw = window.localStorage.getItem(LOCAL_SUPPLIERS_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as StockSupplier[]) : [];
  } catch {
    return [];
  }
}

function writeLocalSuppliers(suppliers: StockSupplier[]): void {
  try {
    window.localStorage.setItem(LOCAL_SUPPLIERS_KEY, JSON.stringify(suppliers));
  } catch {
    // ignore storage errors
  }
}

function readLocalClients(): StockClient[] {
  try {
    const raw = window.localStorage.getItem(LOCAL_CLIENTS_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as StockClient[]) : [];
  } catch {
    return [];
  }
}

function writeLocalClients(clients: StockClient[]): void {
  try {
    window.localStorage.setItem(LOCAL_CLIENTS_KEY, JSON.stringify(clients));
  } catch {
    // ignore storage errors
  }
}

function readLocalInvoices(): StockInvoice[] {
  try {
    const raw = window.localStorage.getItem(LOCAL_INVOICES_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return (parsed as Partial<StockInvoice>[]).map((inv) => ({
      ...(inv as StockInvoice),
      clientId: inv.clientId || '',
      sourceInvoiceId: inv.sourceInvoiceId || '',
      walletId: inv.walletId || '',
      financeSynced: Boolean(inv.financeSynced),
    }));
  } catch {
    return [];
  }
}

function writeLocalInvoices(invoices: StockInvoice[]): void {
  try {
    window.localStorage.setItem(LOCAL_INVOICES_KEY, JSON.stringify(invoices));
  } catch {
    // ignore storage errors
  }
}

function genLocalId(): string {
  return typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export async function fetchStockExtendedData(): Promise<{
  company: StockCompanyProfile | null;
  suppliers: StockSupplier[];
  clients: StockClient[];
  invoices: StockInvoice[];
}> {
  const workspaceId = getOrCreateProfileDeviceId();
  if (typeof navigator === 'undefined' || navigator.onLine !== false) {
    try {
      const [compRes, supRes, cliRes, invRes] = await Promise.all([
        fetch(`${getBaseUrl()}/api/services/stock/company?workspaceId=${encodeURIComponent(workspaceId)}`),
        fetch(`${getBaseUrl()}/api/services/stock/suppliers?workspaceId=${encodeURIComponent(workspaceId)}`),
        fetch(`${getBaseUrl()}/api/services/stock/clients?workspaceId=${encodeURIComponent(workspaceId)}`),
        fetch(`${getBaseUrl()}/api/services/stock/invoices?workspaceId=${encodeURIComponent(workspaceId)}`),
      ]);
      if (compRes.ok && supRes.ok && invRes.ok) {
        const compJson = (await compRes.json()) as { company?: StockCompanyProfile | null };
        const supJson = (await supRes.json()) as { suppliers?: StockSupplier[] };
        const cliJson = cliRes.ok
          ? ((await cliRes.json()) as { clients?: StockClient[] })
          : { clients: readLocalClients() };
        const invJson = (await invRes.json()) as { invoices?: StockInvoice[] };
        const company = compJson.company || readLocalCompany();
        const suppliers = Array.isArray(supJson.suppliers) ? supJson.suppliers : [];
        const clients = Array.isArray(cliJson.clients) ? cliJson.clients : [];
        const invoices = Array.isArray(invJson.invoices)
          ? invJson.invoices.map((inv) => ({
              ...inv,
              clientId: inv.clientId || '',
              sourceInvoiceId: inv.sourceInvoiceId || '',
              walletId: inv.walletId || '',
              financeSynced: Boolean(inv.financeSynced),
            }))
          : [];
        if (company) writeLocalCompany(company);
        if (suppliers.length > 0 || readLocalSuppliers().length === 0) writeLocalSuppliers(suppliers);
        if (clients.length > 0 || readLocalClients().length === 0) writeLocalClients(clients);
        if (invoices.length > 0 || readLocalInvoices().length === 0) writeLocalInvoices(invoices);
        return {
          company,
          suppliers: suppliers.length > 0 ? suppliers : readLocalSuppliers(),
          clients: clients.length > 0 ? clients : readLocalClients(),
          invoices: invoices.length > 0 ? invoices : readLocalInvoices(),
        };
      }
    } catch {
      // fall back to local cache
    }
  }
  return {
    company: readLocalCompany(),
    suppliers: readLocalSuppliers(),
    clients: readLocalClients(),
    invoices: readLocalInvoices(),
  };
}

export async function saveStockCompanyProfile(
  input: StockCompanyProfileInput
): Promise<StockCompanyProfile> {
  const workspaceId = getOrCreateProfileDeviceId();
  try {
    const res = await fetch(`${getBaseUrl()}/api/services/stock/company`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...input, workspaceId }),
    });
    if (res.ok) {
      const json = (await res.json()) as { company: StockCompanyProfile };
      writeLocalCompany(json.company);
      void emitTelemetryEvent({
        eventType: 'stock_update',
        serviceName: 'stock',
        detail: `Fiche entreprise mise à jour : ${json.company.companyName || 'Entreprise'}`,
      });
      return json.company;
    }
  } catch {
    // offline fallback
  }
  const saved: StockCompanyProfile = { ...input, workspaceId, updatedAt: Date.now() };
  writeLocalCompany(saved);
  return saved;
}

export async function createStockSupplier(input: StockSupplierInput): Promise<StockSupplier> {
  const workspaceId = getOrCreateProfileDeviceId();
  const idempotencyKey = createRequestIdempotencyKey('stock-sup');
  try {
    const res = await fetch(`${getBaseUrl()}/api/services/stock/suppliers`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Idempotency-Key': idempotencyKey,
      },
      body: JSON.stringify({ ...input, workspaceId }),
    });
    if (res.ok) {
      const json = (await res.json()) as { supplier: StockSupplier };
      const next = dedupeById([json.supplier, ...readLocalSuppliers()]);
      writeLocalSuppliers(next);
      void emitTelemetryEvent({
        eventType: 'stock_update',
        serviceName: 'stock',
        detail: `Nouveau fournisseur : ${json.supplier.name}`,
      });
      return json.supplier;
    }
  } catch {
    // offline fallback
  }
  const now = Date.now();
  const supplier: StockSupplier = {
    ...input,
    id: genLocalId(),
    workspaceId,
    createdAt: now,
    updatedAt: now,
  };
  writeLocalSuppliers([supplier, ...readLocalSuppliers()]);
  return supplier;
}

export async function updateStockSupplier(
  id: string,
  input: StockSupplierInput
): Promise<StockSupplier> {
  const workspaceId = getOrCreateProfileDeviceId();
  try {
    const res = await fetch(`${getBaseUrl()}/api/services/stock/suppliers/${encodeURIComponent(id)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...input, workspaceId }),
    });
    if (res.ok) {
      const json = (await res.json()) as { supplier: StockSupplier };
      writeLocalSuppliers(readLocalSuppliers().map((s) => (s.id === id ? json.supplier : s)));
      return json.supplier;
    }
  } catch {
    // offline fallback
  }
  const local = readLocalSuppliers();
  const existing = local.find((s) => s.id === id);
  if (!existing) throw new Error('Fournisseur introuvable.');
  const updated: StockSupplier = { ...existing, ...input, updatedAt: Date.now() };
  writeLocalSuppliers(local.map((s) => (s.id === id ? updated : s)));
  return updated;
}

export async function deleteStockSupplier(id: string): Promise<void> {
  const workspaceId = getOrCreateProfileDeviceId();
  try {
    await fetch(
      `${getBaseUrl()}/api/services/stock/suppliers/${encodeURIComponent(id)}?workspaceId=${encodeURIComponent(workspaceId)}`,
      { method: 'DELETE' }
    );
  } catch {
    // ignore offline error
  }
  writeLocalSuppliers(readLocalSuppliers().filter((s) => s.id !== id));
}

// --- Clients CRUD ---
export async function createStockClient(input: StockClientInput): Promise<StockClient> {
  const workspaceId = getOrCreateProfileDeviceId();
  const idempotencyKey = createRequestIdempotencyKey('stock-cli');
  try {
    const res = await fetch(`${getBaseUrl()}/api/services/stock/clients`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Idempotency-Key': idempotencyKey,
      },
      body: JSON.stringify({ ...input, workspaceId }),
    });
    if (res.ok) {
      const json = (await res.json()) as { client: StockClient };
      writeLocalClients(dedupeById([json.client, ...readLocalClients()]));
      void emitTelemetryEvent({
        eventType: 'stock_update',
        serviceName: 'stock',
        detail: `Nouveau client : ${json.client.name}`,
      });
      return json.client;
    }
  } catch {
    // offline fallback
  }
  const now = Date.now();
  const client: StockClient = {
    ...input,
    id: genLocalId(),
    workspaceId,
    createdAt: now,
    updatedAt: now,
  };
  writeLocalClients([client, ...readLocalClients()]);
  return client;
}

export async function updateStockClient(
  id: string,
  input: StockClientInput
): Promise<StockClient> {
  const workspaceId = getOrCreateProfileDeviceId();
  try {
    const res = await fetch(`${getBaseUrl()}/api/services/stock/clients/${encodeURIComponent(id)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...input, workspaceId }),
    });
    if (res.ok) {
      const json = (await res.json()) as { client: StockClient };
      writeLocalClients(readLocalClients().map((c) => (c.id === id ? json.client : c)));
      return json.client;
    }
  } catch {
    // offline fallback
  }
  const local = readLocalClients();
  const existing = local.find((c) => c.id === id);
  if (!existing) throw new Error('Client introuvable.');
  const updated: StockClient = { ...existing, ...input, updatedAt: Date.now() };
  writeLocalClients(local.map((c) => (c.id === id ? updated : c)));
  return updated;
}

export async function deleteStockClient(id: string): Promise<void> {
  const workspaceId = getOrCreateProfileDeviceId();
  try {
    await fetch(
      `${getBaseUrl()}/api/services/stock/clients/${encodeURIComponent(id)}?workspaceId=${encodeURIComponent(workspaceId)}`,
      { method: 'DELETE' }
    );
  } catch {
    // ignore offline error
  }
  writeLocalClients(readLocalClients().filter((c) => c.id !== id));
}

export async function createStockInvoice(input: StockInvoiceInput): Promise<StockInvoice> {
  const workspaceId = getOrCreateProfileDeviceId();
  const idempotencyKey = createRequestIdempotencyKey('stock-inv');
  try {
    const res = await fetch(`${getBaseUrl()}/api/services/stock/invoices`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Idempotency-Key': idempotencyKey,
      },
      body: JSON.stringify({ ...input, workspaceId }),
    });
    if (res.ok) {
      const json = (await res.json()) as { invoice: StockInvoice };
      const normalized: StockInvoice = {
        ...json.invoice,
        clientId: json.invoice.clientId || '',
        sourceInvoiceId: json.invoice.sourceInvoiceId || '',
        walletId: json.invoice.walletId || '',
        financeSynced: Boolean(json.invoice.financeSynced),
      };
      writeLocalInvoices(dedupeById([normalized, ...readLocalInvoices()]));
      void emitTelemetryEvent({
        eventType: 'stock_update',
        serviceName: 'stock',
        detail: `${INVOICE_TYPE_LABELS[normalized.invoiceType]} créé : ${normalized.invoiceNumber}`,
      });
      return normalized;
    }
  } catch {
    // offline fallback
  }

  const now = Date.now();
  const localInvoices = readLocalInvoices();
  const prefix = INVOICE_TYPE_PREFIX[input.invoiceType] || 'FS';
  const year = new Date().getFullYear();
  const seqRegex = new RegExp(`^${prefix}-${year}-(\\d+)$`, 'i');
  let maxSeq = 0;
  for (const inv of localInvoices) {
    if (inv.invoiceType !== input.invoiceType) continue;
    const match = seqRegex.exec((inv.invoiceNumber || '').trim());
    if (!match) continue;
    const parsed = Number.parseInt(match[1], 10);
    if (Number.isFinite(parsed) && parsed > maxSeq) maxSeq = parsed;
  }
  const invoiceNumber =
    input.invoiceNumber?.trim() || `${prefix}-${year}-${String(maxSeq + 1).padStart(4, '0')}`;
  const subtotal = Math.round(input.items.reduce((s, l) => s + l.lineTotal, 0) * 100) / 100;
  const total =
    Math.round(subtotal * (1 - input.discountRate / 100) * (1 + input.taxRate / 100) * 100) / 100;

  let stockApplied = false;
  const canApplyStock = input.invoiceType !== 'quote';
  const isStockIn = input.invoiceType === 'purchase' || input.invoiceType === 'credit_note';
  if (input.applyStock && canApplyStock) {
    const items = readLocalItems();
    const movs = readLocalMovements();
    const nextItems = items.map((item) => {
      const line = input.items.find((l) => l.itemId === item.id);
      if (!line) return item;
      const previousQty = item.quantity;
      const newQty =
        Math.round(
          (isStockIn ? previousQty + line.quantity : Math.max(0, previousQty - line.quantity)) * 100
        ) / 100;
      movs.unshift({
        id: genLocalId(),
        workspaceId,
        itemId: item.id,
        itemName: item.name,
        type: isStockIn ? 'in' : 'out',
        quantity: line.quantity,
        previousQty,
        newQty,
        reason: `Document ${invoiceNumber}`,
        createdAt: now,
      });
      stockApplied = true;
      return { ...item, quantity: newQty, updatedAt: now };
    });
    if (stockApplied) {
      writeLocalItems(nextItems);
      writeLocalMovements(movs);
    }
  }

  const invoice: StockInvoice = {
    id: genLocalId(),
    workspaceId,
    invoiceNumber,
    invoiceType: input.invoiceType,
    status: input.status,
    supplierId: input.supplierId || '',
    clientId: input.clientId || '',
    sourceInvoiceId: input.sourceInvoiceId || '',
    partyName: input.partyName.trim(),
    partyEmail: (input.partyEmail || '').trim(),
    partyPhone: (input.partyPhone || '').trim(),
    partyAddress: (input.partyAddress || '').trim(),
    issueDate: input.issueDate,
    dueDate: input.dueDate || '',
    items: input.items,
    subtotal,
    discountRate: input.discountRate,
    taxRate: input.taxRate,
    total,
    notes: (input.notes || '').trim(),
    stockApplied,
    walletId: input.walletId || '',
    financeSynced: Boolean(input.financeSynced),
    createdAt: now,
    updatedAt: now,
  };
  writeLocalInvoices([invoice, ...localInvoices]);
  return invoice;
}

export async function updateStockInvoice(
  id: string,
  input: Omit<StockInvoiceInput, 'applyStock' | 'invoiceType' | 'invoiceNumber'>
): Promise<StockInvoice> {
  const workspaceId = getOrCreateProfileDeviceId();
  try {
    const res = await fetch(`${getBaseUrl()}/api/services/stock/invoices/${encodeURIComponent(id)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...input, workspaceId }),
    });
    if (res.ok) {
      const json = (await res.json()) as { invoice: StockInvoice };
      const normalized: StockInvoice = {
        ...json.invoice,
        clientId: json.invoice.clientId || '',
        sourceInvoiceId: json.invoice.sourceInvoiceId || '',
        walletId: json.invoice.walletId || '',
        financeSynced: Boolean(json.invoice.financeSynced),
      };
      writeLocalInvoices(readLocalInvoices().map((i) => (i.id === id ? normalized : i)));
      return normalized;
    }
  } catch {
    // offline fallback
  }
  const local = readLocalInvoices();
  const existing = local.find((i) => i.id === id);
  if (!existing) throw new Error('Document introuvable.');
  const subtotal = Math.round(input.items.reduce((s, l) => s + l.lineTotal, 0) * 100) / 100;
  const total =
    Math.round(subtotal * (1 - input.discountRate / 100) * (1 + input.taxRate / 100) * 100) / 100;
  const updated: StockInvoice = {
    ...existing,
    status: input.status,
    supplierId: input.supplierId ?? existing.supplierId,
    clientId: input.clientId ?? existing.clientId,
    partyName: input.partyName.trim(),
    partyEmail: (input.partyEmail || '').trim(),
    partyPhone: (input.partyPhone || '').trim(),
    partyAddress: (input.partyAddress || '').trim(),
    issueDate: input.issueDate,
    dueDate: input.dueDate || '',
    items: input.items,
    subtotal,
    discountRate: input.discountRate,
    taxRate: input.taxRate,
    total,
    notes: (input.notes || '').trim(),
    updatedAt: Date.now(),
  };
  writeLocalInvoices(local.map((i) => (i.id === id ? updated : i)));
  return updated;
}

export async function updateStockInvoiceStatus(
  id: string,
  status: StockInvoiceStatus
): Promise<StockInvoice> {
  const workspaceId = getOrCreateProfileDeviceId();
  try {
    const res = await fetch(
      `${getBaseUrl()}/api/services/stock/invoices/${encodeURIComponent(id)}/status`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ workspaceId, status }),
      }
    );
    if (res.ok) {
      const json = (await res.json()) as { invoice: StockInvoice };
      writeLocalInvoices(readLocalInvoices().map((i) => (i.id === id ? json.invoice : i)));
      return json.invoice;
    }
  } catch {
    // offline fallback
  }
  const local = readLocalInvoices();
  const existing = local.find((i) => i.id === id);
  if (!existing) throw new Error('Facture introuvable.');
  const updated: StockInvoice = { ...existing, status, updatedAt: Date.now() };
  writeLocalInvoices(local.map((i) => (i.id === id ? updated : i)));
  return updated;
}

export async function markStockInvoiceFinanceSynced(
  id: string,
  walletId: string
): Promise<StockInvoice> {
  const workspaceId = getOrCreateProfileDeviceId();
  try {
    const res = await fetch(
      `${getBaseUrl()}/api/services/stock/invoices/${encodeURIComponent(id)}/mark-finance-synced`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': `finance-sync-${id}-${walletId}`,
        },
        body: JSON.stringify({ workspaceId, walletId }),
      }
    );
    if (res.ok) {
      const json = (await res.json()) as { invoice: StockInvoice };
      writeLocalInvoices(readLocalInvoices().map((i) => (i.id === id ? json.invoice : i)));
      return json.invoice;
    }
  } catch {
    // offline fallback
  }
  const local = readLocalInvoices();
  const existing = local.find((i) => i.id === id);
  if (!existing) throw new Error('Document introuvable.');
  const updated: StockInvoice = { ...existing, walletId, financeSynced: true, updatedAt: Date.now() };
  writeLocalInvoices(local.map((i) => (i.id === id ? updated : i)));
  return updated;
}

export async function deleteStockInvoice(id: string): Promise<void> {
  const workspaceId = getOrCreateProfileDeviceId();
  try {
    await fetch(
      `${getBaseUrl()}/api/services/stock/invoices/${encodeURIComponent(id)}?workspaceId=${encodeURIComponent(workspaceId)}`,
      { method: 'DELETE' }
    );
  } catch {
    // ignore offline error
  }
  writeLocalInvoices(readLocalInvoices().filter((i) => i.id !== id));
}

export async function buildStockBackupPayload(): Promise<StockBackupPayload> {
  const [data, ext] = await Promise.all([fetchStockData(), fetchStockExtendedData()]);
  return {
    version: 2,
    exportedAt: new Date().toISOString(),
    company: ext.company,
    items: data.items,
    movements: data.movements,
    suppliers: ext.suppliers,
    clients: ext.clients,
    invoices: ext.invoices,
  };
}

export async function restoreStockBackupPayload(payload: StockBackupPayload): Promise<{
  items: number;
  suppliers: number;
  clients: number;
  invoices: number;
}> {
  const workspaceId = getOrCreateProfileDeviceId();
  const items = Array.isArray(payload.items) ? payload.items : [];
  const movements = Array.isArray(payload.movements) ? payload.movements : [];
  const suppliers = Array.isArray(payload.suppliers) ? payload.suppliers : [];
  const clients = Array.isArray(payload.clients) ? payload.clients : [];
  const invoices = Array.isArray(payload.invoices) ? payload.invoices : [];
  const company = payload.company || null;

  try {
    await fetch(`${getBaseUrl()}/api/services/stock/backup/restore`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Idempotency-Key': createRequestIdempotencyKey('stock-restore'),
      },
      body: JSON.stringify({
        workspaceId,
        company,
        items,
        suppliers,
        clients,
        invoices,
      }),
    });
  } catch {
    // still hydrate local cache cleanly when offline
  }

  if (company) writeLocalCompany({ ...company, workspaceId });
  writeLocalItems(items.map((i) => ({ ...i, workspaceId })));
  if (movements.length > 0) writeLocalMovements(movements.map((m) => ({ ...m, workspaceId })));
  writeLocalSuppliers(suppliers.map((s) => ({ ...s, workspaceId })));
  writeLocalClients(clients.map((c) => ({ ...c, workspaceId })));
  writeLocalInvoices(
    invoices.map((inv) => ({
      ...inv,
      workspaceId,
      clientId: inv.clientId || '',
      sourceInvoiceId: inv.sourceInvoiceId || '',
      walletId: inv.walletId || '',
      financeSynced: Boolean(inv.financeSynced),
    }))
  );

  return {
    items: items.length,
    suppliers: suppliers.length,
    clients: clients.length,
    invoices: invoices.length,
  };
}

function downloadCsvFile(filename: string, headers: string[], rows: (string | number)[][]): void {
  const esc = (v: string | number) => {
    const str = String(v ?? '');
    const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
    return `"${safe.replace(/"/g, '""')}"`;
  };
  const csv = [headers.join(','), ...rows.map((r) => r.map(esc).join(','))].join('\n');
  const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function exportSuppliersToCsv(suppliers: StockSupplier[]): void {
  downloadCsvFile(
    `nbudget-fournisseurs-${new Date().toISOString().slice(0, 10)}.csv`,
    ['Nom', 'Contact', 'Email', 'Téléphone', 'Ville', 'Catégorie', 'Délai', 'Paiement', 'Statut'],
    suppliers.map((s) => [
      s.name,
      s.contactName || '-',
      s.email || '-',
      s.phone || '-',
      s.city || '-',
      s.category || '-',
      s.leadTime || '-',
      s.paymentTerms || '-',
      s.status === 'active' ? 'Actif' : 'Inactif',
    ])
  );
}

export function exportClientsToCsv(clients: StockClient[]): void {
  downloadCsvFile(
    `nbudget-clients-${new Date().toISOString().slice(0, 10)}.csv`,
    ['Nom', 'Société', 'Email', 'Téléphone', 'Adresse', 'Ville', 'N° Fiscal', 'Notes'],
    clients.map((c) => [
      c.name,
      c.companyName || '-',
      c.email || '-',
      c.phone || '-',
      c.address || '-',
      c.city || '-',
      c.taxId || '-',
      c.notes || '-',
    ])
  );
}

export function exportStockInvoicesToCsv(invoices: StockInvoice[]): void {
  downloadCsvFile(
    `nbudget-documents-stock-${new Date().toISOString().slice(0, 10)}.csv`,
    [
      'Numéro',
      'Type',
      'Tiers',
      'Date émission',
      'Échéance',
      'Sous-total HT',
      'Remise %',
      'TVA %',
      'Total TTC',
      'Statut',
      'Comptabilisé',
    ],
    invoices.map((inv) => [
      inv.invoiceNumber,
      INVOICE_TYPE_LABELS[inv.invoiceType] || inv.invoiceType,
      inv.partyName,
      inv.issueDate,
      inv.dueDate || '-',
      inv.subtotal,
      inv.discountRate,
      inv.taxRate,
      inv.total,
      inv.status,
      inv.financeSynced ? 'Oui' : 'Non',
    ])
  );
}

