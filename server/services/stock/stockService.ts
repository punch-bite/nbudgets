import crypto from 'crypto';
import express, { Router } from 'express';
import {
  ensureMicroservicesSchema,
  getSharedPostgresPool,
  getStorageMode,
  isValidUuid,
  recordServiceRequest,
  sanitizeEmail,
  sanitizeNumber,
  sanitizeText,
} from '../shared/storage.ts';

export type StockMovementType = 'in' | 'out' | 'adjustment';

export interface StockItemRecord {
  id: string;
  workspaceId: string;
  sku: string;
  name: string;
  category: string;
  quantity: number;
  minThreshold: number;
  unit: string;
  unitPrice: number;
  taxRate: number;
  imageDataUrl: string;
  supplier: string;
  location: string;
  createdAt: number;
  updatedAt: number;
}

export interface StockMovementRecord {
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

export interface StockCompanyProfileRecord {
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

export interface StockSupplierRecord {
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

export interface StockClientRecord {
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

export type StockInvoiceType = 'sale' | 'purchase' | 'quote' | 'delivery' | 'credit_note';
export type StockInvoiceStatus = 'brouillon' | 'envoyee' | 'payee' | 'annulee';

export interface StockInvoiceLineItem {
  itemId: string;
  sku: string;
  name: string;
  unit: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
}

export interface StockInvoiceRecord {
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

const memoryItems = new Map<string, StockItemRecord>();
const memoryMovements: StockMovementRecord[] = [];
const memoryCompanyProfiles = new Map<string, StockCompanyProfileRecord>();
const memorySuppliers = new Map<string, StockSupplierRecord>();
const memoryClients = new Map<string, StockClientRecord>();
const memoryInvoices = new Map<string, StockInvoiceRecord>();

function computeSummary(items: StockItemRecord[]): StockSummary {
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

function mapItemRow(r: Record<string, unknown>): StockItemRecord {
  return {
    id: String(r.id),
    workspaceId: String(r.workspace_id),
    sku: String(r.sku || ''),
    name: String(r.name),
    category: String(r.category || 'Général'),
    quantity: Number(r.quantity) || 0,
    minThreshold: Number(r.min_threshold) || 0,
    unit: String(r.unit || 'unité'),
    unitPrice: Number(r.unit_price) || 0,
    taxRate: Number(r.tax_rate) || 0,
    imageDataUrl: String(r.image_data_url || ''),
    supplier: String(r.supplier || ''),
    location: String(r.location || ''),
    createdAt: new Date(String(r.created_at)).getTime(),
    updatedAt: new Date(String(r.updated_at)).getTime(),
  };
}

function mapMovementRow(r: Record<string, unknown>): StockMovementRecord {
  const rawType = String(r.type);
  const type: StockMovementType =
    rawType === 'in' || rawType === 'out' || rawType === 'adjustment' ? rawType : 'adjustment';
  return {
    id: String(r.id),
    workspaceId: String(r.workspace_id),
    itemId: String(r.item_id),
    itemName: String(r.item_name),
    type,
    quantity: Number(r.quantity) || 0,
    previousQty: Number(r.previous_qty) || 0,
    newQty: Number(r.new_qty) || 0,
    reason: String(r.reason || ''),
    createdAt: new Date(String(r.created_at)).getTime(),
  };
}

function sanitizeLogoDataUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (!/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(trimmed)) {
    return '';
  }
  return trimmed.length <= 220_000 ? trimmed : '';
}

function mapCompanyRow(r: Record<string, unknown>): StockCompanyProfileRecord {
  return {
    workspaceId: String(r.workspace_id),
    companyName: String(r.company_name || ''),
    legalForm: String(r.legal_form || ''),
    registrationNumber: String(r.registration_number || ''),
    taxId: String(r.tax_id || ''),
    address: String(r.address || ''),
    city: String(r.city || ''),
    country: String(r.country || ''),
    phone: String(r.phone || ''),
    email: String(r.email || ''),
    website: String(r.website || ''),
    defaultTaxRate: Number(r.default_tax_rate) || 0,
    paymentTerms: String(r.payment_terms || ''),
    legalNotes: String(r.legal_notes || ''),
    logoDataUrl: String(r.logo_data_url || ''),
    updatedAt: new Date(String(r.updated_at)).getTime(),
  };
}

function mapSupplierRow(r: Record<string, unknown>): StockSupplierRecord {
  return {
    id: String(r.id),
    workspaceId: String(r.workspace_id),
    name: String(r.name),
    contactName: String(r.contact_name || ''),
    email: String(r.email || ''),
    phone: String(r.phone || ''),
    address: String(r.address || ''),
    city: String(r.city || ''),
    category: String(r.category || ''),
    leadTime: String(r.lead_time || ''),
    paymentTerms: String(r.payment_terms || ''),
    notes: String(r.notes || ''),
    status: String(r.status) === 'inactive' ? 'inactive' : 'active',
    createdAt: new Date(String(r.created_at)).getTime(),
    updatedAt: new Date(String(r.updated_at)).getTime(),
  };
}

function sanitizeInvoiceLines(raw: unknown): StockInvoiceLineItem[] {
  if (!Array.isArray(raw)) return [];
  const lines: StockInvoiceLineItem[] = [];
  for (const entry of raw.slice(0, 100)) {
    if (!entry || typeof entry !== 'object') continue;
    const obj = entry as Record<string, unknown>;
    const name = sanitizeText(obj.name, 120);
    if (!name) continue;
    const quantity = sanitizeNumber(obj.quantity, 0, 0.01, 1e9);
    const unitPrice = sanitizeNumber(obj.unitPrice, 0, 0, 1e11);
    const lineTotal = Math.round(quantity * unitPrice * 100) / 100;
    lines.push({
      itemId: sanitizeText(obj.itemId, 64),
      sku: sanitizeText(obj.sku, 48).toUpperCase(),
      name,
      unit: sanitizeText(obj.unit || 'unité', 24) || 'unité',
      quantity,
      unitPrice,
      lineTotal,
    });
  }
  return lines;
}

function computeInvoiceTotals(
  items: StockInvoiceLineItem[],
  discountRate: number,
  taxRate: number
): { subtotal: number; total: number } {
  const subtotal =
    Math.round(items.reduce((sum, line) => sum + line.lineTotal, 0) * 100) / 100;
  const afterDiscount = subtotal * (1 - discountRate / 100);
  const total = Math.round(afterDiscount * (1 + taxRate / 100) * 100) / 100;
  return { subtotal, total };
}

function normalizeInvoiceType(raw: unknown): StockInvoiceType {
  const s = String(raw || '');
  if (
    s === 'sale' ||
    s === 'purchase' ||
    s === 'quote' ||
    s === 'delivery' ||
    s === 'credit_note'
  ) {
    return s;
  }
  return 'sale';
}

function getInvoicePrefix(type: StockInvoiceType): string {
  switch (type) {
    case 'purchase':
      return 'FA';
    case 'quote':
      return 'DV';
    case 'delivery':
      return 'BL';
    case 'credit_note':
      return 'AV';
    default:
      return 'FS';
  }
}

function mapClientRow(r: Record<string, unknown>): StockClientRecord {
  return {
    id: String(r.id),
    workspaceId: String(r.workspace_id),
    name: String(r.name || ''),
    companyName: String(r.company_name || ''),
    email: String(r.email || ''),
    phone: String(r.phone || ''),
    address: String(r.address || ''),
    city: String(r.city || ''),
    taxId: String(r.tax_id || ''),
    notes: String(r.notes || ''),
    createdAt: new Date(String(r.created_at)).getTime(),
    updatedAt: new Date(String(r.updated_at)).getTime(),
  };
}

function mapInvoiceRow(r: Record<string, unknown>): StockInvoiceRecord {
  let parsedItems: StockInvoiceLineItem[] = [];
  try {
    parsedItems = sanitizeInvoiceLines(JSON.parse(String(r.items_json || '[]')));
  } catch {
    parsedItems = [];
  }
  const invoiceType = normalizeInvoiceType(r.invoice_type);
  const rawStatus = String(r.status);
  const status: StockInvoiceStatus =
    rawStatus === 'brouillon' ||
    rawStatus === 'envoyee' ||
    rawStatus === 'payee' ||
    rawStatus === 'annulee'
      ? rawStatus
      : 'envoyee';
  return {
    id: String(r.id),
    workspaceId: String(r.workspace_id),
    invoiceNumber: String(r.invoice_number),
    invoiceType,
    status,
    supplierId: String(r.supplier_id || ''),
    clientId: String(r.client_id || ''),
    sourceInvoiceId: String(r.source_invoice_id || ''),
    partyName: String(r.party_name || ''),
    partyEmail: String(r.party_email || ''),
    partyPhone: String(r.party_phone || ''),
    partyAddress: String(r.party_address || ''),
    issueDate: String(r.issue_date || ''),
    dueDate: String(r.due_date || ''),
    items: parsedItems,
    subtotal: Number(r.subtotal) || 0,
    discountRate: Number(r.discount_rate) || 0,
    taxRate: Number(r.tax_rate) || 0,
    total: Number(r.total) || 0,
    notes: String(r.notes || ''),
    stockApplied: Boolean(r.stock_applied),
    walletId: String(r.wallet_id || ''),
    financeSynced: Boolean(r.finance_synced),
    createdAt: new Date(String(r.created_at)).getTime(),
    updatedAt: new Date(String(r.updated_at)).getTime(),
  };
}

export async function getGlobalStockStatsForAdmin(): Promise<StockSummary & { totalMovements: number }> {
  const pool = getSharedPostgresPool();
  if (pool) {
    try {
      await ensureMicroservicesSchema(pool);
      const [itemsRes, movRes] = await Promise.all([
        pool.query(`SELECT * FROM stock_items LIMIT 1000;`),
        pool.query<{ count: string }>(`SELECT COUNT(*)::text AS count FROM stock_movements;`),
      ]);
      const summary = computeSummary(itemsRes.rows.map((r) => mapItemRow(r as Record<string, unknown>)));
      return {
        ...summary,
        totalMovements: Number(movRes.rows[0]?.count || 0),
      };
    } catch {
      // fall through to memory
    }
  }
  const summary = computeSummary(Array.from(memoryItems.values()));
  return {
    ...summary,
    totalMovements: memoryMovements.length,
  };
}

export interface StockWorkspaceSnapshot {
  workspaceId: string;
  summary: StockSummary;
  items: StockItemRecord[];
  movements: StockMovementRecord[];
  suppliers: StockSupplierRecord[];
  clients: StockClientRecord[];
  invoices: StockInvoiceRecord[];
  company: StockCompanyProfileRecord | null;
}

export async function getWorkspaceStockSnapshot(
  workspaceId: string
): Promise<StockWorkspaceSnapshot> {
  const cleanWorkspaceId = workspaceId.trim();
  const pool = getSharedPostgresPool();
  if (pool) {
    try {
      await ensureMicroservicesSchema(pool);
      const [itemsRes, movRes, supRes, cliRes, invRes, compRes] = await Promise.all([
        pool.query(
          `SELECT * FROM stock_items WHERE workspace_id = $1 ORDER BY updated_at DESC LIMIT 500;`,
          [cleanWorkspaceId]
        ),
        pool.query(
          `SELECT * FROM stock_movements WHERE workspace_id = $1 ORDER BY created_at DESC LIMIT 200;`,
          [cleanWorkspaceId]
        ),
        pool.query(
          `SELECT * FROM stock_suppliers WHERE workspace_id = $1 ORDER BY name ASC LIMIT 300;`,
          [cleanWorkspaceId]
        ),
        pool.query(
          `SELECT * FROM stock_clients WHERE workspace_id = $1 ORDER BY name ASC LIMIT 300;`,
          [cleanWorkspaceId]
        ),
        pool.query(
          `SELECT * FROM stock_invoices WHERE workspace_id = $1 ORDER BY created_at DESC LIMIT 200;`,
          [cleanWorkspaceId]
        ),
        pool.query(
          `SELECT * FROM stock_company_profiles WHERE workspace_id = $1 LIMIT 1;`,
          [cleanWorkspaceId]
        ),
      ]);
      const items = itemsRes.rows.map((r) => mapItemRow(r as Record<string, unknown>));
      return {
        workspaceId: cleanWorkspaceId,
        summary: computeSummary(items),
        items,
        movements: movRes.rows.map((r) => mapMovementRow(r as Record<string, unknown>)),
        suppliers: supRes.rows.map((r) => mapSupplierRow(r as Record<string, unknown>)),
        clients: cliRes.rows.map((r) => mapClientRow(r as Record<string, unknown>)),
        invoices: invRes.rows.map((r) => mapInvoiceRow(r as Record<string, unknown>)),
        company: compRes.rows[0] ? mapCompanyRow(compRes.rows[0] as Record<string, unknown>) : null,
      };
    } catch {
      // fall through to memory
    }
  }

  const items = Array.from(memoryItems.values())
    .filter((i) => i.workspaceId === cleanWorkspaceId)
    .sort((a, b) => b.updatedAt - a.updatedAt);
  const movements = memoryMovements
    .filter((m) => m.workspaceId === cleanWorkspaceId)
    .slice(0, 200);
  const suppliers = Array.from(memorySuppliers.values())
    .filter((s) => s.workspaceId === cleanWorkspaceId)
    .sort((a, b) => a.name.localeCompare(b.name, 'fr'));
  const clients = Array.from(memoryClients.values())
    .filter((c) => c.workspaceId === cleanWorkspaceId)
    .sort((a, b) => a.name.localeCompare(b.name, 'fr'));
  const invoices = Array.from(memoryInvoices.values())
    .filter((inv) => inv.workspaceId === cleanWorkspaceId)
    .sort((a, b) => b.createdAt - a.createdAt);
  const company = memoryCompanyProfiles.get(cleanWorkspaceId) || null;

  return {
    workspaceId: cleanWorkspaceId,
    summary: computeSummary(items),
    items,
    movements,
    suppliers,
    clients,
    invoices,
    company,
  };
}

export async function applyWorkspaceStockMovement(input: {
  workspaceId: string;
  itemId: string;
  type: StockMovementType;
  quantity: number;
  reason?: string;
}): Promise<{
  ok: true;
  item: StockItemRecord;
  movement: StockMovementRecord;
} | { ok: false; status: number; error: string }> {
  const { workspaceId, itemId, type } = input;
  const qty = Math.max(0, Math.min(1e9, input.quantity));
  const reason = sanitizeText(input.reason || '', 160);

  if (!itemId || !workspaceId || qty < 0 || (type !== 'adjustment' && qty <= 0)) {
    return { ok: false, status: 400, error: 'Mouvement de stock invalide.' };
  }

  const pool = getSharedPostgresPool();
  if (pool) {
    const client = await pool.connect();
    try {
      await ensureMicroservicesSchema(pool);
      await client.query('BEGIN');
      const found = await client.query(
        `SELECT * FROM stock_items WHERE id = $1 AND workspace_id = $2 FOR UPDATE;`,
        [itemId, workspaceId]
      );
      if ((found.rowCount || 0) === 0) {
        await client.query('ROLLBACK');
        return { ok: false, status: 404, error: 'Article introuvable.' };
      }
      const current = mapItemRow(found.rows[0] as Record<string, unknown>);
      const previousQty = current.quantity;
      let newQty = previousQty;
      if (type === 'in') newQty = previousQty + qty;
      else if (type === 'out') {
        if (qty > previousQty) {
          await client.query('ROLLBACK');
          return {
            ok: false,
            status: 400,
            error: `Quantité insuffisante en stock (${previousQty} ${current.unit}).`,
          };
        }
        newQty = previousQty - qty;
      } else {
        newQty = qty;
      }
      newQty = Math.round(newQty * 100) / 100;

      const updatedRes = await client.query(
        `UPDATE stock_items SET quantity = $3, updated_at = NOW() WHERE id = $1 AND workspace_id = $2 RETURNING *;`,
        [itemId, workspaceId, newQty]
      );
      const movId = crypto.randomUUID();
      const movRes = await client.query(
        `
          INSERT INTO stock_movements (id, workspace_id, item_id, item_name, type, quantity, previous_qty, new_qty, reason)
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
          RETURNING *;
        `,
        [
          movId,
          workspaceId,
          itemId,
          current.name,
          type,
          qty,
          previousQty,
          newQty,
          reason || (type === 'in' ? 'Entrée stock (agence)' : type === 'out' ? 'Sortie stock (agence)' : 'Ajustement (agence)'),
        ]
      );
      await client.query('COMMIT');
      return {
        ok: true,
        item: mapItemRow(updatedRes.rows[0] as Record<string, unknown>),
        movement: mapMovementRow(movRes.rows[0] as Record<string, unknown>),
      };
    } catch {
      await client.query('ROLLBACK').catch(() => undefined);
      return { ok: false, status: 500, error: 'Enregistrement du mouvement impossible.' };
    } finally {
      client.release();
    }
  }

  const current = memoryItems.get(itemId);
  if (!current || current.workspaceId !== workspaceId) {
    return { ok: false, status: 404, error: 'Article introuvable.' };
  }
  const previousQty = current.quantity;
  let newQty = previousQty;
  if (type === 'in') newQty = previousQty + qty;
  else if (type === 'out') {
    if (qty > previousQty) {
      return {
        ok: false,
        status: 400,
        error: `Quantité insuffisante en stock (${previousQty} ${current.unit}).`,
      };
    }
    newQty = previousQty - qty;
  } else {
    newQty = qty;
  }
  newQty = Math.round(newQty * 100) / 100;

  const now = Date.now();
  const updatedItem: StockItemRecord = { ...current, quantity: newQty, updatedAt: now };
  memoryItems.set(itemId, updatedItem);
  const movement: StockMovementRecord = {
    id: crypto.randomUUID(),
    workspaceId,
    itemId,
    itemName: current.name,
    type,
    quantity: qty,
    previousQty,
    newQty,
    reason:
      reason ||
      (type === 'in' ? 'Entrée stock (agence)' : type === 'out' ? 'Sortie stock (agence)' : 'Ajustement (agence)'),
    createdAt: now,
  };
  memoryMovements.unshift(movement);
  if (memoryMovements.length > 1000) memoryMovements.length = 1000;
  return { ok: true, item: updatedItem, movement };
}

export async function getGlobalStockDetailsForAdmin(workspaceFilter = ''): Promise<{
  summary: StockSummary & { totalMovements: number; totalSuppliers: number; totalClients: number; totalInvoices: number };
  workspaces: {
    workspaceId: string;
    itemsCount: number;
    totalUnits: number;
    totalValue: number;
    lowStockCount: number;
    outOfStockCount: number;
    updatedAt: number;
  }[];
  items: Omit<StockItemRecord, 'imageDataUrl'>[];
  movements: StockMovementRecord[];
  invoices: Pick<
    StockInvoiceRecord,
    'id' | 'workspaceId' | 'invoiceNumber' | 'invoiceType' | 'status' | 'partyName' | 'issueDate' | 'total' | 'financeSynced' | 'createdAt'
  >[];
}> {
  const cleanFilter = sanitizeText(workspaceFilter, 64);
  const pool = getSharedPostgresPool();

  let allItems: StockItemRecord[] = [];
  let movements: StockMovementRecord[] = [];
  let allInvoices: StockInvoiceRecord[] = [];
  let totalMovements = 0;
  let totalSuppliers = 0;
  let totalClients = 0;
  let totalInvoices = 0;

  if (pool) {
    try {
      await ensureMicroservicesSchema(pool);
      const [itemsRes, movRes, movCntRes, supCntRes, cliCntRes, invRes, invCntRes] = await Promise.all([
        pool.query(`SELECT * FROM stock_items ORDER BY updated_at DESC LIMIT 800;`),
        pool.query(`SELECT * FROM stock_movements ORDER BY created_at DESC LIMIT 200;`),
        pool.query<{ count: string }>(`SELECT COUNT(*)::text AS count FROM stock_movements;`),
        pool.query<{ count: string }>(`SELECT COUNT(*)::text AS count FROM stock_suppliers;`),
        pool.query<{ count: string }>(`SELECT COUNT(*)::text AS count FROM stock_clients;`),
        pool.query(`SELECT * FROM stock_invoices ORDER BY created_at DESC LIMIT 150;`),
        pool.query<{ count: string }>(`SELECT COUNT(*)::text AS count FROM stock_invoices;`),
      ]);
      allItems = itemsRes.rows.map((r) => mapItemRow(r as Record<string, unknown>));
      movements = movRes.rows.map((r) => mapMovementRow(r as Record<string, unknown>));
      totalMovements = Number(movCntRes.rows[0]?.count || movements.length);
      totalSuppliers = Number(supCntRes.rows[0]?.count || 0);
      totalClients = Number(cliCntRes.rows[0]?.count || 0);
      allInvoices = invRes.rows.map((r) => mapInvoiceRow(r as Record<string, unknown>));
      totalInvoices = Number(invCntRes.rows[0]?.count || allInvoices.length);
    } catch {
      allItems = Array.from(memoryItems.values());
      movements = memoryMovements.slice(0, 200);
      totalMovements = memoryMovements.length;
      totalSuppliers = memorySuppliers.size;
      totalClients = memoryClients.size;
      allInvoices = Array.from(memoryInvoices.values());
      totalInvoices = memoryInvoices.size;
    }
  } else {
    allItems = Array.from(memoryItems.values()).sort((a, b) => b.updatedAt - a.updatedAt);
    movements = memoryMovements.slice(0, 200);
    totalMovements = memoryMovements.length;
    totalSuppliers = memorySuppliers.size;
    totalClients = memoryClients.size;
    allInvoices = Array.from(memoryInvoices.values()).sort((a, b) => b.createdAt - a.createdAt);
    totalInvoices = memoryInvoices.size;
  }

  const byWorkspace = new Map<string, StockItemRecord[]>();
  for (const item of allItems) {
    const arr = byWorkspace.get(item.workspaceId) || [];
    arr.push(item);
    byWorkspace.set(item.workspaceId, arr);
  }
  const workspaces = Array.from(byWorkspace.entries())
    .map(([workspaceId, list]) => {
      const s = computeSummary(list);
      const updatedAt = list.reduce((max, it) => Math.max(max, it.updatedAt), 0);
      return {
        workspaceId,
        itemsCount: s.totalItems,
        totalUnits: s.totalUnits,
        totalValue: s.totalValue,
        lowStockCount: s.lowStockCount,
        outOfStockCount: s.outOfStockCount,
        updatedAt,
      };
    })
    .sort((a, b) => b.updatedAt - a.updatedAt);

  const filteredItems = cleanFilter
    ? allItems.filter((i) => i.workspaceId === cleanFilter)
    : allItems;
  const filteredMovements = cleanFilter
    ? movements.filter((m) => m.workspaceId === cleanFilter)
    : movements;
  const filteredInvoices = cleanFilter
    ? allInvoices.filter((inv) => inv.workspaceId === cleanFilter)
    : allInvoices;

  const summary = computeSummary(filteredItems);
  return {
    summary: {
      ...summary,
      totalMovements: cleanFilter ? filteredMovements.length : totalMovements,
      totalSuppliers,
      totalClients,
      totalInvoices: cleanFilter ? filteredInvoices.length : totalInvoices,
    },
    workspaces,
    items: filteredItems.slice(0, 300).map(({ imageDataUrl: _omitImg, ...rest }) => rest),
    movements: filteredMovements.slice(0, 120),
    invoices: filteredInvoices.slice(0, 100).map((inv) => ({
      id: inv.id,
      workspaceId: inv.workspaceId,
      invoiceNumber: inv.invoiceNumber,
      invoiceType: inv.invoiceType,
      status: inv.status,
      partyName: inv.partyName,
      issueDate: inv.issueDate,
      total: inv.total,
      financeSynced: inv.financeSynced,
      createdAt: inv.createdAt,
    })),
  };
}

function resolveWorkspaceId(raw: unknown): string | null {
  if (isValidUuid(raw)) return raw.trim();
  return null;
}

const IDEMPOTENCY_TTL_MS = 10 * 60 * 1000;
const IDEMPOTENCY_MAX_ENTRIES = 2000;

interface CachedIdempotentResponse {
  status: number;
  body: unknown;
  expiresAt: number;
}

const idempotencyResponseCache = new Map<string, CachedIdempotentResponse>();
const idempotencyInFlight = new Set<string>();

function pruneIdempotencyCache(now: number): void {
  if (idempotencyResponseCache.size < IDEMPOTENCY_MAX_ENTRIES) return;
  for (const [key, entry] of idempotencyResponseCache.entries()) {
    if (entry.expiresAt <= now) {
      idempotencyResponseCache.delete(key);
    }
  }
  while (idempotencyResponseCache.size >= IDEMPOTENCY_MAX_ENTRIES) {
    const oldest = idempotencyResponseCache.keys().next().value;
    if (!oldest) break;
    idempotencyResponseCache.delete(oldest);
  }
}

function computeNextInvoiceNumber(
  existingNumbers: string[],
  prefix: string,
  year: number
): string {
  const matcher = new RegExp(`^${prefix}-${year}-(\\d+)$`, 'i');
  let maxSeq = 0;
  for (const num of existingNumbers) {
    const match = matcher.exec(num.trim());
    if (!match) continue;
    const parsed = Number.parseInt(match[1], 10);
    if (Number.isFinite(parsed) && parsed > maxSeq) {
      maxSeq = parsed;
    }
  }
  return `${prefix}-${year}-${String(maxSeq + 1).padStart(4, '0')}`;
}

export function createStockServiceRouter(): Router {
  const router = express.Router();

  router.use((req, res, next) => {
    recordServiceRequest('stock');

    if (req.method !== 'POST') {
      next();
      return;
    }
    const rawKey = req.header('Idempotency-Key') || req.header('X-Idempotency-Key') || '';
    const trimmedKey = sanitizeText(rawKey, 128);
    if (!trimmedKey) {
      next();
      return;
    }

    const cacheKey = `${req.method}:${req.path}:${trimmedKey}`;
    const now = Date.now();
    const cached = idempotencyResponseCache.get(cacheKey);
    if (cached && cached.expiresAt > now) {
      res.setHeader('X-Idempotent-Replay', 'true');
      res.status(cached.status).json(cached.body);
      return;
    }
    if (cached) {
      idempotencyResponseCache.delete(cacheKey);
    }
    if (idempotencyInFlight.has(cacheKey)) {
      res.status(409).json({
        ok: false,
        error: 'Requête déjà en cours de traitement.',
      });
      return;
    }

    idempotencyInFlight.add(cacheKey);
    const originalJson = res.json.bind(res);
    res.json = (body: unknown) => {
      idempotencyInFlight.delete(cacheKey);
      if (res.statusCode >= 200 && res.statusCode < 500 && res.statusCode !== 409) {
        pruneIdempotencyCache(Date.now());
        idempotencyResponseCache.set(cacheKey, {
          status: res.statusCode,
          body,
          expiresAt: Date.now() + IDEMPOTENCY_TTL_MS,
        });
      }
      return originalJson(body);
    };
    res.on('close', () => {
      idempotencyInFlight.delete(cacheKey);
    });
    next();
  });

  router.get('/health', async (_req, res) => {
    const stats = await getGlobalStockStatsForAdmin();
    res.json({
      ok: true,
      service: 'stock',
      storage: getStorageMode(),
      items: stats.totalItems,
      movements: stats.totalMovements,
    });
  });

  router.get('/items', async (req, res) => {
    const workspaceId = resolveWorkspaceId(req.query.workspaceId);
    if (!workspaceId) {
      res.status(400).json({ ok: false, error: 'Identifiant d’espace invalide.' });
      return;
    }

    const pool = getSharedPostgresPool();
    if (pool) {
      try {
        await ensureMicroservicesSchema(pool);
        const result = await pool.query(
          `SELECT * FROM stock_items WHERE workspace_id = $1 ORDER BY updated_at DESC LIMIT 500;`,
          [workspaceId]
        );
        const items = result.rows.map((r) => mapItemRow(r as Record<string, unknown>));
        res.json({ ok: true, items, summary: computeSummary(items) });
        return;
      } catch {
        res.status(500).json({ ok: false, error: 'Lecture du stock impossible.' });
        return;
      }
    }

    const items = Array.from(memoryItems.values())
      .filter((item) => item.workspaceId === workspaceId)
      .sort((a, b) => b.updatedAt - a.updatedAt);
    res.json({ ok: true, items, summary: computeSummary(items) });
  });

  router.post('/items', async (req, res) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
      string,
      unknown
    >;
    const workspaceId = resolveWorkspaceId(body.workspaceId);
    const name = sanitizeText(body.name, 120);
    if (!workspaceId || !name) {
      res.status(400).json({ ok: false, error: 'Nom d’article et espace requis.' });
      return;
    }

    const id = crypto.randomUUID();
    const sku = sanitizeText(body.sku, 48).toUpperCase();
    const category = sanitizeText(body.category || 'Général', 60) || 'Général';
    const quantity = sanitizeNumber(body.quantity, 0, 0, 1e9);
    const minThreshold = sanitizeNumber(body.minThreshold, 0, 0, 1e9);
    const unit = sanitizeText(body.unit || 'unité', 24) || 'unité';
    const unitPrice = sanitizeNumber(body.unitPrice, 0, 0, 1e11);
    const taxRate = sanitizeNumber(body.taxRate, 0, 0, 100);
    const imageDataUrl = sanitizeLogoDataUrl(body.imageDataUrl);
    const supplier = sanitizeText(body.supplier, 100);
    const location = sanitizeText(body.location, 100);

    const pool = getSharedPostgresPool();
    if (pool) {
      try {
        await ensureMicroservicesSchema(pool);
        const result = await pool.query(
          `
            INSERT INTO stock_items (id, workspace_id, sku, name, category, quantity, min_threshold, unit, unit_price, tax_rate, image_data_url, supplier, location)
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
            RETURNING *;
          `,
          [
            id,
            workspaceId,
            sku,
            name,
            category,
            quantity,
            minThreshold,
            unit,
            unitPrice,
            taxRate,
            imageDataUrl,
            supplier,
            location,
          ]
        );
        const item = mapItemRow(result.rows[0] as Record<string, unknown>);
        if (quantity > 0) {
          await pool.query(
            `
              INSERT INTO stock_movements (id, workspace_id, item_id, item_name, type, quantity, previous_qty, new_qty, reason)
              VALUES ($1, $2, $3, $4, 'in', $5, 0, $5, 'Stock initial');
            `,
            [crypto.randomUUID(), workspaceId, item.id, item.name, quantity]
          );
        }
        res.status(201).json({ ok: true, item });
        return;
      } catch {
        res.status(500).json({ ok: false, error: 'Création d’article impossible.' });
        return;
      }
    }

    const now = Date.now();
    const item: StockItemRecord = {
      id,
      workspaceId,
      sku,
      name,
      category,
      quantity,
      minThreshold,
      unit,
      unitPrice,
      taxRate,
      imageDataUrl,
      supplier,
      location,
      createdAt: now,
      updatedAt: now,
    };
    memoryItems.set(id, item);
    if (quantity > 0) {
      memoryMovements.unshift({
        id: crypto.randomUUID(),
        workspaceId,
        itemId: id,
        itemName: name,
        type: 'in',
        quantity,
        previousQty: 0,
        newQty: quantity,
        reason: 'Stock initial',
        createdAt: now,
      });
    }
    res.status(201).json({ ok: true, item });
  });

  router.put('/items/:id', async (req, res) => {
    const id = sanitizeText(req.params.id, 64);
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
      string,
      unknown
    >;
    const workspaceId = resolveWorkspaceId(body.workspaceId);
    const name = sanitizeText(body.name, 120);
    if (!id || !workspaceId || !name) {
      res.status(400).json({ ok: false, error: 'Données article invalides.' });
      return;
    }

    const sku = sanitizeText(body.sku, 48).toUpperCase();
    const category = sanitizeText(body.category || 'Général', 60) || 'Général';
    const minThreshold = sanitizeNumber(body.minThreshold, 0, 0, 1e9);
    const unit = sanitizeText(body.unit || 'unité', 24) || 'unité';
    const unitPrice = sanitizeNumber(body.unitPrice, 0, 0, 1e11);
    const taxRate = sanitizeNumber(body.taxRate, 0, 0, 100);
    const imageDataUrl = sanitizeLogoDataUrl(body.imageDataUrl);
    const supplier = sanitizeText(body.supplier, 100);
    const location = sanitizeText(body.location, 100);

    const pool = getSharedPostgresPool();
    if (pool) {
      try {
        await ensureMicroservicesSchema(pool);
        const result = await pool.query(
          `
            UPDATE stock_items
            SET sku = $3, name = $4, category = $5, min_threshold = $6, unit = $7, unit_price = $8, tax_rate = $9, image_data_url = $10, supplier = $11, location = $12, updated_at = NOW()
            WHERE id = $1 AND workspace_id = $2
            RETURNING *;
          `,
          [
            id,
            workspaceId,
            sku,
            name,
            category,
            minThreshold,
            unit,
            unitPrice,
            taxRate,
            imageDataUrl,
            supplier,
            location,
          ]
        );
        if ((result.rowCount || 0) === 0) {
          res.status(404).json({ ok: false, error: 'Article introuvable.' });
          return;
        }
        res.json({ ok: true, item: mapItemRow(result.rows[0] as Record<string, unknown>) });
        return;
      } catch {
        res.status(500).json({ ok: false, error: 'Mise à jour article impossible.' });
        return;
      }
    }

    const existing = memoryItems.get(id);
    if (!existing || existing.workspaceId !== workspaceId) {
      res.status(404).json({ ok: false, error: 'Article introuvable.' });
      return;
    }
    const updated: StockItemRecord = {
      ...existing,
      sku,
      name,
      category,
      minThreshold,
      unit,
      unitPrice,
      taxRate,
      imageDataUrl,
      supplier,
      location,
      updatedAt: Date.now(),
    };
    memoryItems.set(id, updated);
    res.json({ ok: true, item: updated });
  });

  router.delete('/items/:id', async (req, res) => {
    const id = sanitizeText(req.params.id, 64);
    const workspaceId = resolveWorkspaceId(req.query.workspaceId);
    if (!id || !workspaceId) {
      res.status(400).json({ ok: false, error: 'Paramètres invalides.' });
      return;
    }

    const pool = getSharedPostgresPool();
    if (pool) {
      try {
        await ensureMicroservicesSchema(pool);
        const del = await pool.query(
          `DELETE FROM stock_items WHERE id = $1 AND workspace_id = $2;`,
          [id, workspaceId]
        );
        if ((del.rowCount || 0) === 0) {
          res.status(404).json({ ok: false, error: 'Article introuvable.' });
          return;
        }
        await pool.query(`DELETE FROM stock_movements WHERE item_id = $1 AND workspace_id = $2;`, [
          id,
          workspaceId,
        ]);
        res.json({ ok: true });
        return;
      } catch {
        res.status(500).json({ ok: false, error: 'Suppression impossible.' });
        return;
      }
    }

    const existing = memoryItems.get(id);
    if (!existing || existing.workspaceId !== workspaceId) {
      res.status(404).json({ ok: false, error: 'Article introuvable.' });
      return;
    }
    memoryItems.delete(id);
    for (let i = memoryMovements.length - 1; i >= 0; i--) {
      if (memoryMovements[i].itemId === id && memoryMovements[i].workspaceId === workspaceId) {
        memoryMovements.splice(i, 1);
      }
    }
    res.json({ ok: true });
  });

  router.post('/items/:id/movements', async (req, res) => {
    const id = sanitizeText(req.params.id, 64);
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
      string,
      unknown
    >;
    const workspaceId = resolveWorkspaceId(body.workspaceId);
    const rawType = sanitizeText(body.type, 24);
    const type: StockMovementType | null =
      rawType === 'in' || rawType === 'out' || rawType === 'adjustment' ? rawType : null;
    const qty = sanitizeNumber(body.quantity, -1, 0, 1e9);
    const reason = sanitizeText(body.reason, 160);

    if (!id || !workspaceId || !type || qty < 0 || (type !== 'adjustment' && qty <= 0)) {
      res.status(400).json({ ok: false, error: 'Mouvement de stock invalide.' });
      return;
    }

    const pool = getSharedPostgresPool();
    if (pool) {
      const client = await pool.connect();
      try {
        await ensureMicroservicesSchema(pool);
        await client.query('BEGIN');
        const found = await client.query(
          `SELECT * FROM stock_items WHERE id = $1 AND workspace_id = $2 FOR UPDATE;`,
          [id, workspaceId]
        );
        if ((found.rowCount || 0) === 0) {
          await client.query('ROLLBACK');
          res.status(404).json({ ok: false, error: 'Article introuvable.' });
          return;
        }
        const current = mapItemRow(found.rows[0] as Record<string, unknown>);
        const previousQty = current.quantity;
        let newQty = previousQty;
        if (type === 'in') newQty = previousQty + qty;
        else if (type === 'out') {
          if (qty > previousQty) {
            await client.query('ROLLBACK');
            res.status(400).json({
              ok: false,
              error: `Quantité insuffisante en stock (${previousQty} ${current.unit}).`,
            });
            return;
          }
          newQty = previousQty - qty;
        } else {
          newQty = qty;
        }
        newQty = Math.round(newQty * 100) / 100;

        const updatedRes = await client.query(
          `UPDATE stock_items SET quantity = $3, updated_at = NOW() WHERE id = $1 AND workspace_id = $2 RETURNING *;`,
          [id, workspaceId, newQty]
        );
        const movId = crypto.randomUUID();
        const movRes = await client.query(
          `
            INSERT INTO stock_movements (id, workspace_id, item_id, item_name, type, quantity, previous_qty, new_qty, reason)
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
            RETURNING *;
          `,
          [
            movId,
            workspaceId,
            id,
            current.name,
            type,
            qty,
            previousQty,
            newQty,
            reason || (type === 'in' ? 'Entrée stock' : type === 'out' ? 'Sortie stock' : 'Ajustement inventaire'),
          ]
        );
        await client.query('COMMIT');
        res.status(201).json({
          ok: true,
          item: mapItemRow(updatedRes.rows[0] as Record<string, unknown>),
          movement: mapMovementRow(movRes.rows[0] as Record<string, unknown>),
        });
        return;
      } catch {
        await client.query('ROLLBACK').catch(() => undefined);
        res.status(500).json({ ok: false, error: 'Enregistrement du mouvement impossible.' });
        return;
      } finally {
        client.release();
      }
    }

    const current = memoryItems.get(id);
    if (!current || current.workspaceId !== workspaceId) {
      res.status(404).json({ ok: false, error: 'Article introuvable.' });
      return;
    }
    const previousQty = current.quantity;
    let newQty = previousQty;
    if (type === 'in') newQty = previousQty + qty;
    else if (type === 'out') {
      if (qty > previousQty) {
        res.status(400).json({
          ok: false,
          error: `Quantité insuffisante en stock (${previousQty} ${current.unit}).`,
        });
        return;
      }
      newQty = previousQty - qty;
    } else {
      newQty = qty;
    }
    newQty = Math.round(newQty * 100) / 100;

    const now = Date.now();
    const updatedItem: StockItemRecord = { ...current, quantity: newQty, updatedAt: now };
    memoryItems.set(id, updatedItem);
    const movement: StockMovementRecord = {
      id: crypto.randomUUID(),
      workspaceId,
      itemId: id,
      itemName: current.name,
      type,
      quantity: qty,
      previousQty,
      newQty,
      reason:
        reason ||
        (type === 'in' ? 'Entrée stock' : type === 'out' ? 'Sortie stock' : 'Ajustement inventaire'),
      createdAt: now,
    };
    memoryMovements.unshift(movement);
    if (memoryMovements.length > 1000) memoryMovements.length = 1000;
    res.status(201).json({ ok: true, item: updatedItem, movement });
  });

  router.get('/movements', async (req, res) => {
    const workspaceId = resolveWorkspaceId(req.query.workspaceId);
    if (!workspaceId) {
      res.status(400).json({ ok: false, error: 'Identifiant d’espace invalide.' });
      return;
    }

    const pool = getSharedPostgresPool();
    if (pool) {
      try {
        await ensureMicroservicesSchema(pool);
        const result = await pool.query(
          `SELECT * FROM stock_movements WHERE workspace_id = $1 ORDER BY created_at DESC LIMIT 200;`,
          [workspaceId]
        );
        res.json({
          ok: true,
          movements: result.rows.map((r) => mapMovementRow(r as Record<string, unknown>)),
        });
        return;
      } catch {
        res.status(500).json({ ok: false, error: 'Lecture de l’historique impossible.' });
        return;
      }
    }

    const movements = memoryMovements
      .filter((m) => m.workspaceId === workspaceId)
      .slice(0, 200);
    res.json({ ok: true, movements });
  });

  router.get('/summary', async (req, res) => {
    const workspaceId = resolveWorkspaceId(req.query.workspaceId);
    if (!workspaceId) {
      res.status(400).json({ ok: false, error: 'Identifiant d’espace invalide.' });
      return;
    }

    const pool = getSharedPostgresPool();
    if (pool) {
      try {
        await ensureMicroservicesSchema(pool);
        const result = await pool.query(`SELECT * FROM stock_items WHERE workspace_id = $1;`, [
          workspaceId,
        ]);
        const items = result.rows.map((r) => mapItemRow(r as Record<string, unknown>));
        res.json({ ok: true, summary: computeSummary(items) });
        return;
      } catch {
        res.status(500).json({ ok: false, error: 'Calcul du résumé impossible.' });
        return;
      }
    }

    const items = Array.from(memoryItems.values()).filter((i) => i.workspaceId === workspaceId);
    res.json({ ok: true, summary: computeSummary(items) });
  });

  // --- Company Profile (Fiche d'entreprise) ---
  router.get('/company', async (req, res) => {
    const workspaceId = resolveWorkspaceId(req.query.workspaceId);
    if (!workspaceId) {
      res.status(400).json({ ok: false, error: 'Identifiant d’espace invalide.' });
      return;
    }

    const pool = getSharedPostgresPool();
    if (pool) {
      try {
        await ensureMicroservicesSchema(pool);
        const result = await pool.query(
          `SELECT * FROM stock_company_profiles WHERE workspace_id = $1 LIMIT 1;`,
          [workspaceId]
        );
        const company = result.rows[0]
          ? mapCompanyRow(result.rows[0] as Record<string, unknown>)
          : null;
        res.json({ ok: true, company });
        return;
      } catch {
        res.status(500).json({ ok: false, error: 'Lecture de la fiche entreprise impossible.' });
        return;
      }
    }

    res.json({ ok: true, company: memoryCompanyProfiles.get(workspaceId) || null });
  });

  router.put('/company', async (req, res) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
      string,
      unknown
    >;
    const workspaceId = resolveWorkspaceId(body.workspaceId);
    if (!workspaceId) {
      res.status(400).json({ ok: false, error: 'Identifiant d’espace invalide.' });
      return;
    }

    const company: StockCompanyProfileRecord = {
      workspaceId,
      companyName: sanitizeText(body.companyName, 140),
      legalForm: sanitizeText(body.legalForm, 60),
      registrationNumber: sanitizeText(body.registrationNumber, 80),
      taxId: sanitizeText(body.taxId, 80),
      address: sanitizeText(body.address, 200),
      city: sanitizeText(body.city, 80),
      country: sanitizeText(body.country, 80),
      phone: sanitizeText(body.phone, 40),
      email: sanitizeEmail(body.email),
      website: sanitizeText(body.website, 160),
      defaultTaxRate: sanitizeNumber(body.defaultTaxRate, 0, 0, 100),
      paymentTerms: sanitizeText(body.paymentTerms, 200),
      legalNotes: sanitizeText(body.legalNotes, 500),
      logoDataUrl: sanitizeLogoDataUrl(body.logoDataUrl),
      updatedAt: Date.now(),
    };

    const pool = getSharedPostgresPool();
    if (pool) {
      try {
        await ensureMicroservicesSchema(pool);
        const result = await pool.query(
          `
            INSERT INTO stock_company_profiles (
              workspace_id, company_name, legal_form, registration_number, tax_id,
              address, city, country, phone, email, website,
              default_tax_rate, payment_terms, legal_notes, logo_data_url, updated_at
            )
            VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,NOW())
            ON CONFLICT (workspace_id) DO UPDATE SET
              company_name = EXCLUDED.company_name,
              legal_form = EXCLUDED.legal_form,
              registration_number = EXCLUDED.registration_number,
              tax_id = EXCLUDED.tax_id,
              address = EXCLUDED.address,
              city = EXCLUDED.city,
              country = EXCLUDED.country,
              phone = EXCLUDED.phone,
              email = EXCLUDED.email,
              website = EXCLUDED.website,
              default_tax_rate = EXCLUDED.default_tax_rate,
              payment_terms = EXCLUDED.payment_terms,
              legal_notes = EXCLUDED.legal_notes,
              logo_data_url = EXCLUDED.logo_data_url,
              updated_at = NOW()
            RETURNING *;
          `,
          [
            company.workspaceId,
            company.companyName,
            company.legalForm,
            company.registrationNumber,
            company.taxId,
            company.address,
            company.city,
            company.country,
            company.phone,
            company.email,
            company.website,
            company.defaultTaxRate,
            company.paymentTerms,
            company.legalNotes,
            company.logoDataUrl,
          ]
        );
        res.json({ ok: true, company: mapCompanyRow(result.rows[0] as Record<string, unknown>) });
        return;
      } catch {
        res.status(500).json({ ok: false, error: 'Enregistrement de la fiche entreprise impossible.' });
        return;
      }
    }

    memoryCompanyProfiles.set(workspaceId, company);
    res.json({ ok: true, company });
  });

  // --- Suppliers (Fournisseurs) ---
  router.get('/suppliers', async (req, res) => {
    const workspaceId = resolveWorkspaceId(req.query.workspaceId);
    if (!workspaceId) {
      res.status(400).json({ ok: false, error: 'Identifiant d’espace invalide.' });
      return;
    }

    const pool = getSharedPostgresPool();
    if (pool) {
      try {
        await ensureMicroservicesSchema(pool);
        const result = await pool.query(
          `SELECT * FROM stock_suppliers WHERE workspace_id = $1 ORDER BY name ASC LIMIT 500;`,
          [workspaceId]
        );
        res.json({
          ok: true,
          suppliers: result.rows.map((r) => mapSupplierRow(r as Record<string, unknown>)),
        });
        return;
      } catch {
        res.status(500).json({ ok: false, error: 'Lecture des fournisseurs impossible.' });
        return;
      }
    }

    const suppliers = Array.from(memorySuppliers.values())
      .filter((s) => s.workspaceId === workspaceId)
      .sort((a, b) => a.name.localeCompare(b.name, 'fr'));
    res.json({ ok: true, suppliers });
  });

  router.post('/suppliers', async (req, res) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
      string,
      unknown
    >;
    const workspaceId = resolveWorkspaceId(body.workspaceId);
    const name = sanitizeText(body.name, 140);
    if (!workspaceId || !name) {
      res.status(400).json({ ok: false, error: 'Nom du fournisseur et espace requis.' });
      return;
    }

    const now = Date.now();
    const supplier: StockSupplierRecord = {
      id: crypto.randomUUID(),
      workspaceId,
      name,
      contactName: sanitizeText(body.contactName, 100),
      email: sanitizeEmail(body.email),
      phone: sanitizeText(body.phone, 40),
      address: sanitizeText(body.address, 200),
      city: sanitizeText(body.city, 80),
      category: sanitizeText(body.category, 80),
      leadTime: sanitizeText(body.leadTime, 60),
      paymentTerms: sanitizeText(body.paymentTerms, 120),
      notes: sanitizeText(body.notes, 400),
      status: body.status === 'inactive' ? 'inactive' : 'active',
      createdAt: now,
      updatedAt: now,
    };

    const pool = getSharedPostgresPool();
    if (pool) {
      try {
        await ensureMicroservicesSchema(pool);
        const result = await pool.query(
          `
            INSERT INTO stock_suppliers (
              id, workspace_id, name, contact_name, email, phone, address, city,
              category, lead_time, payment_terms, notes, status
            )
            VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
            RETURNING *;
          `,
          [
            supplier.id,
            supplier.workspaceId,
            supplier.name,
            supplier.contactName,
            supplier.email,
            supplier.phone,
            supplier.address,
            supplier.city,
            supplier.category,
            supplier.leadTime,
            supplier.paymentTerms,
            supplier.notes,
            supplier.status,
          ]
        );
        res.status(201).json({
          ok: true,
          supplier: mapSupplierRow(result.rows[0] as Record<string, unknown>),
        });
        return;
      } catch {
        res.status(500).json({ ok: false, error: 'Création du fournisseur impossible.' });
        return;
      }
    }

    memorySuppliers.set(supplier.id, supplier);
    res.status(201).json({ ok: true, supplier });
  });

  router.put('/suppliers/:id', async (req, res) => {
    const id = sanitizeText(req.params.id, 64);
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
      string,
      unknown
    >;
    const workspaceId = resolveWorkspaceId(body.workspaceId);
    const name = sanitizeText(body.name, 140);
    if (!id || !workspaceId || !name) {
      res.status(400).json({ ok: false, error: 'Données fournisseur invalides.' });
      return;
    }

    const contactName = sanitizeText(body.contactName, 100);
    const email = sanitizeEmail(body.email);
    const phone = sanitizeText(body.phone, 40);
    const address = sanitizeText(body.address, 200);
    const city = sanitizeText(body.city, 80);
    const category = sanitizeText(body.category, 80);
    const leadTime = sanitizeText(body.leadTime, 60);
    const paymentTerms = sanitizeText(body.paymentTerms, 120);
    const notes = sanitizeText(body.notes, 400);
    const status: 'active' | 'inactive' = body.status === 'inactive' ? 'inactive' : 'active';

    const pool = getSharedPostgresPool();
    if (pool) {
      try {
        await ensureMicroservicesSchema(pool);
        const result = await pool.query(
          `
            UPDATE stock_suppliers
            SET name = $3, contact_name = $4, email = $5, phone = $6, address = $7, city = $8,
                category = $9, lead_time = $10, payment_terms = $11, notes = $12, status = $13, updated_at = NOW()
            WHERE id = $1 AND workspace_id = $2
            RETURNING *;
          `,
          [id, workspaceId, name, contactName, email, phone, address, city, category, leadTime, paymentTerms, notes, status]
        );
        if ((result.rowCount || 0) === 0) {
          res.status(404).json({ ok: false, error: 'Fournisseur introuvable.' });
          return;
        }
        res.json({
          ok: true,
          supplier: mapSupplierRow(result.rows[0] as Record<string, unknown>),
        });
        return;
      } catch {
        res.status(500).json({ ok: false, error: 'Mise à jour fournisseur impossible.' });
        return;
      }
    }

    const existing = memorySuppliers.get(id);
    if (!existing || existing.workspaceId !== workspaceId) {
      res.status(404).json({ ok: false, error: 'Fournisseur introuvable.' });
      return;
    }
    const updated: StockSupplierRecord = {
      ...existing,
      name,
      contactName,
      email,
      phone,
      address,
      city,
      category,
      leadTime,
      paymentTerms,
      notes,
      status,
      updatedAt: Date.now(),
    };
    memorySuppliers.set(id, updated);
    res.json({ ok: true, supplier: updated });
  });

  router.delete('/suppliers/:id', async (req, res) => {
    const id = sanitizeText(req.params.id, 64);
    const workspaceId = resolveWorkspaceId(req.query.workspaceId);
    if (!id || !workspaceId) {
      res.status(400).json({ ok: false, error: 'Paramètres invalides.' });
      return;
    }

    const pool = getSharedPostgresPool();
    if (pool) {
      try {
        await ensureMicroservicesSchema(pool);
        const del = await pool.query(
          `DELETE FROM stock_suppliers WHERE id = $1 AND workspace_id = $2;`,
          [id, workspaceId]
        );
        if ((del.rowCount || 0) === 0) {
          res.status(404).json({ ok: false, error: 'Fournisseur introuvable.' });
          return;
        }
        res.json({ ok: true });
        return;
      } catch {
        res.status(500).json({ ok: false, error: 'Suppression fournisseur impossible.' });
        return;
      }
    }

    const existing = memorySuppliers.get(id);
    if (!existing || existing.workspaceId !== workspaceId) {
      res.status(404).json({ ok: false, error: 'Fournisseur introuvable.' });
      return;
    }
    memorySuppliers.delete(id);
    res.json({ ok: true });
  });

  // --- Clients (Répertoire clients) ---
  router.get('/clients', async (req, res) => {
    const workspaceId = resolveWorkspaceId(req.query.workspaceId);
    if (!workspaceId) {
      res.status(400).json({ ok: false, error: 'Identifiant d’espace invalide.' });
      return;
    }

    const pool = getSharedPostgresPool();
    if (pool) {
      try {
        await ensureMicroservicesSchema(pool);
        const result = await pool.query(
          `SELECT * FROM stock_clients WHERE workspace_id = $1 ORDER BY name ASC LIMIT 500;`,
          [workspaceId]
        );
        res.json({
          ok: true,
          clients: result.rows.map((r) => mapClientRow(r as Record<string, unknown>)),
        });
        return;
      } catch {
        res.status(500).json({ ok: false, error: 'Lecture des clients impossible.' });
        return;
      }
    }

    const clients = Array.from(memoryClients.values())
      .filter((c) => c.workspaceId === workspaceId)
      .sort((a, b) => a.name.localeCompare(b.name, 'fr'));
    res.json({ ok: true, clients });
  });

  router.post('/clients', async (req, res) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const workspaceId = resolveWorkspaceId(body.workspaceId);
    const name = sanitizeText(body.name, 140);
    if (!workspaceId || !name) {
      res.status(400).json({ ok: false, error: 'Nom du client et espace requis.' });
      return;
    }
    const now = Date.now();
    const clientRec: StockClientRecord = {
      id: crypto.randomUUID(),
      workspaceId,
      name,
      companyName: sanitizeText(body.companyName, 140),
      email: sanitizeEmail(body.email),
      phone: sanitizeText(body.phone, 40),
      address: sanitizeText(body.address, 200),
      city: sanitizeText(body.city, 80),
      taxId: sanitizeText(body.taxId, 80),
      notes: sanitizeText(body.notes, 400),
      createdAt: now,
      updatedAt: now,
    };

    const pool = getSharedPostgresPool();
    if (pool) {
      try {
        await ensureMicroservicesSchema(pool);
        const result = await pool.query(
          `
            INSERT INTO stock_clients (
              id, workspace_id, name, company_name, email, phone, address, city, tax_id, notes
            )
            VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
            RETURNING *;
          `,
          [
            clientRec.id,
            clientRec.workspaceId,
            clientRec.name,
            clientRec.companyName,
            clientRec.email,
            clientRec.phone,
            clientRec.address,
            clientRec.city,
            clientRec.taxId,
            clientRec.notes,
          ]
        );
        res.status(201).json({
          ok: true,
          client: mapClientRow(result.rows[0] as Record<string, unknown>),
        });
        return;
      } catch {
        res.status(500).json({ ok: false, error: 'Création client impossible.' });
        return;
      }
    }

    memoryClients.set(clientRec.id, clientRec);
    res.status(201).json({ ok: true, client: clientRec });
  });

  router.put('/clients/:id', async (req, res) => {
    const id = sanitizeText(req.params.id, 64);
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const workspaceId = resolveWorkspaceId(body.workspaceId);
    const name = sanitizeText(body.name, 140);
    if (!id || !workspaceId || !name) {
      res.status(400).json({ ok: false, error: 'Données client invalides.' });
      return;
    }
    const companyName = sanitizeText(body.companyName, 140);
    const email = sanitizeEmail(body.email);
    const phone = sanitizeText(body.phone, 40);
    const address = sanitizeText(body.address, 200);
    const city = sanitizeText(body.city, 80);
    const taxId = sanitizeText(body.taxId, 80);
    const notes = sanitizeText(body.notes, 400);

    const pool = getSharedPostgresPool();
    if (pool) {
      try {
        await ensureMicroservicesSchema(pool);
        const result = await pool.query(
          `
            UPDATE stock_clients
            SET name = $3, company_name = $4, email = $5, phone = $6, address = $7, city = $8, tax_id = $9, notes = $10, updated_at = NOW()
            WHERE id = $1 AND workspace_id = $2
            RETURNING *;
          `,
          [id, workspaceId, name, companyName, email, phone, address, city, taxId, notes]
        );
        if ((result.rowCount || 0) === 0) {
          res.status(404).json({ ok: false, error: 'Client introuvable.' });
          return;
        }
        res.json({ ok: true, client: mapClientRow(result.rows[0] as Record<string, unknown>) });
        return;
      } catch {
        res.status(500).json({ ok: false, error: 'Mise à jour client impossible.' });
        return;
      }
    }

    const existing = memoryClients.get(id);
    if (!existing || existing.workspaceId !== workspaceId) {
      res.status(404).json({ ok: false, error: 'Client introuvable.' });
      return;
    }
    const updated: StockClientRecord = {
      ...existing,
      name,
      companyName,
      email,
      phone,
      address,
      city,
      taxId,
      notes,
      updatedAt: Date.now(),
    };
    memoryClients.set(id, updated);
    res.json({ ok: true, client: updated });
  });

  router.delete('/clients/:id', async (req, res) => {
    const id = sanitizeText(req.params.id, 64);
    const workspaceId = resolveWorkspaceId(req.query.workspaceId);
    if (!id || !workspaceId) {
      res.status(400).json({ ok: false, error: 'Paramètres invalides.' });
      return;
    }
    const pool = getSharedPostgresPool();
    if (pool) {
      try {
        await ensureMicroservicesSchema(pool);
        const del = await pool.query(
          `DELETE FROM stock_clients WHERE id = $1 AND workspace_id = $2;`,
          [id, workspaceId]
        );
        if ((del.rowCount || 0) === 0) {
          res.status(404).json({ ok: false, error: 'Client introuvable.' });
          return;
        }
        res.json({ ok: true });
        return;
      } catch {
        res.status(500).json({ ok: false, error: 'Suppression client impossible.' });
        return;
      }
    }
    const existing = memoryClients.get(id);
    if (!existing || existing.workspaceId !== workspaceId) {
      res.status(404).json({ ok: false, error: 'Client introuvable.' });
      return;
    }
    memoryClients.delete(id);
    res.json({ ok: true });
  });

  // --- Stock Invoices, Quotes, Delivery Notes & Credit Notes ---
  router.get('/invoices', async (req, res) => {
    const workspaceId = resolveWorkspaceId(req.query.workspaceId);
    if (!workspaceId) {
      res.status(400).json({ ok: false, error: 'Identifiant d’espace invalide.' });
      return;
    }

    const pool = getSharedPostgresPool();
    if (pool) {
      try {
        await ensureMicroservicesSchema(pool);
        const result = await pool.query(
          `SELECT * FROM stock_invoices WHERE workspace_id = $1 ORDER BY created_at DESC LIMIT 300;`,
          [workspaceId]
        );
        res.json({
          ok: true,
          invoices: result.rows.map((r) => mapInvoiceRow(r as Record<string, unknown>)),
        });
        return;
      } catch {
        res.status(500).json({ ok: false, error: 'Lecture des documents impossible.' });
        return;
      }
    }

    const invoices = Array.from(memoryInvoices.values())
      .filter((inv) => inv.workspaceId === workspaceId)
      .sort((a, b) => b.createdAt - a.createdAt);
    res.json({ ok: true, invoices });
  });

  router.post('/invoices', async (req, res) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const workspaceId = resolveWorkspaceId(body.workspaceId);
    const partyName = sanitizeText(body.partyName, 140);
    const items = sanitizeInvoiceLines(body.items);
    if (!workspaceId || !partyName || items.length === 0) {
      res.status(400).json({
        ok: false,
        error: 'Espace, tiers (client/fournisseur) et au moins une ligne sont requis.',
      });
      return;
    }

    const invoiceType = normalizeInvoiceType(body.invoiceType);
    const rawStatus = sanitizeText(body.status, 20);
    const status: StockInvoiceStatus =
      rawStatus === 'brouillon' ||
      rawStatus === 'envoyee' ||
      rawStatus === 'payee' ||
      rawStatus === 'annulee'
        ? rawStatus
        : 'envoyee';
    const discountRate = sanitizeNumber(body.discountRate, 0, 0, 100);
    const taxRate = sanitizeNumber(body.taxRate, 0, 0, 100);
    const { subtotal, total } = computeInvoiceTotals(items, discountRate, taxRate);
    const issueDate = sanitizeText(body.issueDate, 20) || new Date().toISOString().slice(0, 10);
    const dueDate = sanitizeText(body.dueDate, 20);
    const supplierId = sanitizeText(body.supplierId, 64);
    const clientId = sanitizeText(body.clientId, 64);
    const sourceInvoiceId = sanitizeText(body.sourceInvoiceId, 64);
    const partyEmail = sanitizeEmail(body.partyEmail);
    const partyPhone = sanitizeText(body.partyPhone, 40);
    const partyAddress = sanitizeText(body.partyAddress, 240);
    const notes = sanitizeText(body.notes, 500);
    const walletId = sanitizeText(body.walletId, 64);
    const financeSynced = Boolean(body.financeSynced);
    const canApplyStock = invoiceType !== 'quote';
    const applyStock = Boolean(body.applyStock) && canApplyStock;
    const isStockIn = invoiceType === 'purchase' || invoiceType === 'credit_note';
    const year = new Date().getFullYear();
    const prefix = getInvoicePrefix(invoiceType);
    const id = crypto.randomUUID();
    const customNumber = sanitizeText(body.invoiceNumber, 40);

    const pool = getSharedPostgresPool();
    if (pool) {
      const client = await pool.connect();
      try {
        await ensureMicroservicesSchema(pool);
        await client.query('BEGIN');

        let invoiceNumber = customNumber;
        if (!invoiceNumber) {
          const existingRes = await client.query<{ invoice_number: string }>(
            `SELECT invoice_number FROM stock_invoices WHERE workspace_id = $1 AND invoice_type = $2;`,
            [workspaceId, invoiceType]
          );
          invoiceNumber = computeNextInvoiceNumber(
            existingRes.rows.map((r) => r.invoice_number),
            prefix,
            year
          );
        }

        let stockApplied = false;
        if (applyStock) {
          for (const line of items) {
            if (!line.itemId) continue;
            const found = await client.query(
              `SELECT * FROM stock_items WHERE id = $1 AND workspace_id = $2 FOR UPDATE;`,
              [line.itemId, workspaceId]
            );
            if ((found.rowCount || 0) === 0) continue;
            const current = mapItemRow(found.rows[0] as Record<string, unknown>);
            const nextQty = isStockIn
              ? current.quantity + line.quantity
              : Math.max(0, current.quantity - line.quantity);
            const roundedQty = Math.round(nextQty * 100) / 100;
            await client.query(
              `UPDATE stock_items SET quantity = $3, updated_at = NOW() WHERE id = $1 AND workspace_id = $2;`,
              [line.itemId, workspaceId, roundedQty]
            );
            await client.query(
              `
                INSERT INTO stock_movements (id, workspace_id, item_id, item_name, type, quantity, previous_qty, new_qty, reason)
                VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9);
              `,
              [
                crypto.randomUUID(),
                workspaceId,
                line.itemId,
                current.name,
                isStockIn ? 'in' : 'out',
                line.quantity,
                current.quantity,
                roundedQty,
                `Document ${invoiceNumber}`,
              ]
            );
            stockApplied = true;
          }
        }

        const inserted = await client.query(
          `
            INSERT INTO stock_invoices (
              id, workspace_id, invoice_number, invoice_type, status, supplier_id, client_id, source_invoice_id,
              party_name, party_email, party_phone, party_address, issue_date, due_date,
              items_json, subtotal, discount_rate, tax_rate, total, notes, stock_applied, wallet_id, finance_synced
            )
            VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23)
            RETURNING *;
          `,
          [
            id,
            workspaceId,
            invoiceNumber,
            invoiceType,
            status,
            supplierId,
            clientId,
            sourceInvoiceId,
            partyName,
            partyEmail,
            partyPhone,
            partyAddress,
            issueDate,
            dueDate,
            JSON.stringify(items),
            subtotal,
            discountRate,
            taxRate,
            total,
            notes,
            stockApplied,
            walletId,
            financeSynced,
          ]
        );
        await client.query('COMMIT');
        res.status(201).json({
          ok: true,
          invoice: mapInvoiceRow(inserted.rows[0] as Record<string, unknown>),
        });
        return;
      } catch {
        await client.query('ROLLBACK').catch(() => undefined);
        res.status(500).json({ ok: false, error: 'Création du document impossible.' });
        return;
      } finally {
        client.release();
      }
    }

    const existingNumbers = Array.from(memoryInvoices.values())
      .filter((i) => i.workspaceId === workspaceId && i.invoiceType === invoiceType)
      .map((i) => i.invoiceNumber);
    const invoiceNumber =
      customNumber || computeNextInvoiceNumber(existingNumbers, prefix, year);

    const now = Date.now();
    let stockApplied = false;
    if (applyStock) {
      for (const line of items) {
        if (!line.itemId) continue;
        const current = memoryItems.get(line.itemId);
        if (!current || current.workspaceId !== workspaceId) continue;
        const previousQty = current.quantity;
        const newQty =
          Math.round(
            (isStockIn ? previousQty + line.quantity : Math.max(0, previousQty - line.quantity)) * 100
          ) / 100;
        memoryItems.set(line.itemId, { ...current, quantity: newQty, updatedAt: now });
        memoryMovements.unshift({
          id: crypto.randomUUID(),
          workspaceId,
          itemId: line.itemId,
          itemName: current.name,
          type: isStockIn ? 'in' : 'out',
          quantity: line.quantity,
          previousQty,
          newQty,
          reason: `Document ${invoiceNumber}`,
          createdAt: now,
        });
        stockApplied = true;
      }
    }

    const invoice: StockInvoiceRecord = {
      id,
      workspaceId,
      invoiceNumber,
      invoiceType,
      status,
      supplierId,
      clientId,
      sourceInvoiceId,
      partyName,
      partyEmail,
      partyPhone,
      partyAddress,
      issueDate,
      dueDate,
      items,
      subtotal,
      discountRate,
      taxRate,
      total,
      notes,
      stockApplied,
      walletId,
      financeSynced,
      createdAt: now,
      updatedAt: now,
    };
    memoryInvoices.set(id, invoice);
    res.status(201).json({ ok: true, invoice });
  });

  // Edit an existing invoice, quote, delivery note, or credit note
  router.put('/invoices/:id', async (req, res) => {
    const id = sanitizeText(req.params.id, 64);
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const workspaceId = resolveWorkspaceId(body.workspaceId);
    const partyName = sanitizeText(body.partyName, 140);
    const items = sanitizeInvoiceLines(body.items);
    if (!id || !workspaceId || !partyName || items.length === 0) {
      res.status(400).json({ ok: false, error: 'Données de document invalides.' });
      return;
    }
    const rawStatus = sanitizeText(body.status, 20);
    const status: StockInvoiceStatus =
      rawStatus === 'brouillon' ||
      rawStatus === 'envoyee' ||
      rawStatus === 'payee' ||
      rawStatus === 'annulee'
        ? rawStatus
        : 'envoyee';
    const discountRate = sanitizeNumber(body.discountRate, 0, 0, 100);
    const taxRate = sanitizeNumber(body.taxRate, 0, 0, 100);
    const { subtotal, total } = computeInvoiceTotals(items, discountRate, taxRate);
    const issueDate = sanitizeText(body.issueDate, 20) || new Date().toISOString().slice(0, 10);
    const dueDate = sanitizeText(body.dueDate, 20);
    const supplierId = sanitizeText(body.supplierId, 64);
    const clientId = sanitizeText(body.clientId, 64);
    const partyEmail = sanitizeEmail(body.partyEmail);
    const partyPhone = sanitizeText(body.partyPhone, 40);
    const partyAddress = sanitizeText(body.partyAddress, 240);
    const notes = sanitizeText(body.notes, 500);

    const pool = getSharedPostgresPool();
    if (pool) {
      try {
        await ensureMicroservicesSchema(pool);
        const result = await pool.query(
          `
            UPDATE stock_invoices
            SET status = $3, supplier_id = $4, client_id = $5, party_name = $6,
                party_email = $7, party_phone = $8, party_address = $9,
                issue_date = $10, due_date = $11, items_json = $12,
                subtotal = $13, discount_rate = $14, tax_rate = $15, total = $16,
                notes = $17, updated_at = NOW()
            WHERE id = $1 AND workspace_id = $2
            RETURNING *;
          `,
          [
            id,
            workspaceId,
            status,
            supplierId,
            clientId,
            partyName,
            partyEmail,
            partyPhone,
            partyAddress,
            issueDate,
            dueDate,
            JSON.stringify(items),
            subtotal,
            discountRate,
            taxRate,
            total,
            notes,
          ]
        );
        if ((result.rowCount || 0) === 0) {
          res.status(404).json({ ok: false, error: 'Document introuvable.' });
          return;
        }
        res.json({ ok: true, invoice: mapInvoiceRow(result.rows[0] as Record<string, unknown>) });
        return;
      } catch {
        res.status(500).json({ ok: false, error: 'Mise à jour du document impossible.' });
        return;
      }
    }

    const existing = memoryInvoices.get(id);
    if (!existing || existing.workspaceId !== workspaceId) {
      res.status(404).json({ ok: false, error: 'Document introuvable.' });
      return;
    }
    const updated: StockInvoiceRecord = {
      ...existing,
      status,
      supplierId,
      clientId,
      partyName,
      partyEmail,
      partyPhone,
      partyAddress,
      issueDate,
      dueDate,
      items,
      subtotal,
      discountRate,
      taxRate,
      total,
      notes,
      updatedAt: Date.now(),
    };
    memoryInvoices.set(id, updated);
    res.json({ ok: true, invoice: updated });
  });

  router.patch('/invoices/:id/status', async (req, res) => {
    const id = sanitizeText(req.params.id, 64);
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const workspaceId = resolveWorkspaceId(body.workspaceId);
    const rawStatus = sanitizeText(body.status, 20);
    const status: StockInvoiceStatus | null =
      rawStatus === 'brouillon' ||
      rawStatus === 'envoyee' ||
      rawStatus === 'payee' ||
      rawStatus === 'annulee'
        ? rawStatus
        : null;
    if (!id || !workspaceId || !status) {
      res.status(400).json({ ok: false, error: 'Statut de facture invalide.' });
      return;
    }

    const pool = getSharedPostgresPool();
    if (pool) {
      try {
        await ensureMicroservicesSchema(pool);
        const result = await pool.query(
          `UPDATE stock_invoices SET status = $3, updated_at = NOW() WHERE id = $1 AND workspace_id = $2 RETURNING *;`,
          [id, workspaceId, status]
        );
        if ((result.rowCount || 0) === 0) {
          res.status(404).json({ ok: false, error: 'Facture introuvable.' });
          return;
        }
        res.json({ ok: true, invoice: mapInvoiceRow(result.rows[0] as Record<string, unknown>) });
        return;
      } catch {
        res.status(500).json({ ok: false, error: 'Mise à jour du statut impossible.' });
        return;
      }
    }

    const existing = memoryInvoices.get(id);
    if (!existing || existing.workspaceId !== workspaceId) {
      res.status(404).json({ ok: false, error: 'Facture introuvable.' });
      return;
    }
    const updated: StockInvoiceRecord = { ...existing, status, updatedAt: Date.now() };
    memoryInvoices.set(id, updated);
    res.json({ ok: true, invoice: updated });
  });

  router.post('/invoices/:id/mark-finance-synced', async (req, res) => {
    const id = sanitizeText(req.params.id, 64);
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const workspaceId = resolveWorkspaceId(body.workspaceId);
    const walletId = sanitizeText(body.walletId, 64);
    if (!id || !workspaceId) {
      res.status(400).json({ ok: false, error: 'Paramètres invalides.' });
      return;
    }

    const pool = getSharedPostgresPool();
    if (pool) {
      try {
        await ensureMicroservicesSchema(pool);
        const result = await pool.query(
          `UPDATE stock_invoices SET wallet_id = $3, finance_synced = TRUE, updated_at = NOW() WHERE id = $1 AND workspace_id = $2 RETURNING *;`,
          [id, workspaceId, walletId]
        );
        if ((result.rowCount || 0) === 0) {
          res.status(404).json({ ok: false, error: 'Facture introuvable.' });
          return;
        }
        res.json({ ok: true, invoice: mapInvoiceRow(result.rows[0] as Record<string, unknown>) });
        return;
      } catch {
        res.status(500).json({ ok: false, error: 'Mise à jour impossible.' });
        return;
      }
    }

    const existing = memoryInvoices.get(id);
    if (!existing || existing.workspaceId !== workspaceId) {
      res.status(404).json({ ok: false, error: 'Facture introuvable.' });
      return;
    }
    const updated: StockInvoiceRecord = {
      ...existing,
      walletId,
      financeSynced: true,
      updatedAt: Date.now(),
    };
    memoryInvoices.set(id, updated);
    res.json({ ok: true, invoice: updated });
  });

  router.delete('/invoices/:id', async (req, res) => {
    const id = sanitizeText(req.params.id, 64);
    const workspaceId = resolveWorkspaceId(req.query.workspaceId);
    if (!id || !workspaceId) {
      res.status(400).json({ ok: false, error: 'Paramètres invalides.' });
      return;
    }

    const pool = getSharedPostgresPool();
    if (pool) {
      try {
        await ensureMicroservicesSchema(pool);
        const del = await pool.query(
          `DELETE FROM stock_invoices WHERE id = $1 AND workspace_id = $2;`,
          [id, workspaceId]
        );
        if ((del.rowCount || 0) === 0) {
          res.status(404).json({ ok: false, error: 'Facture introuvable.' });
          return;
        }
        res.json({ ok: true });
        return;
      } catch {
        res.status(500).json({ ok: false, error: 'Suppression facture impossible.' });
        return;
      }
    }

    const existing = memoryInvoices.get(id);
    if (!existing || existing.workspaceId !== workspaceId) {
      res.status(404).json({ ok: false, error: 'Facture introuvable.' });
      return;
    }
    memoryInvoices.delete(id);
    res.json({ ok: true });
  });

  // Restore full stock backup (e.g. from Google Drive JSON) into the workspace store
  router.post('/backup/restore', async (req, res) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const workspaceId = resolveWorkspaceId(body.workspaceId);
    if (!workspaceId) {
      res.status(400).json({ ok: false, error: 'Identifiant d’espace invalide.' });
      return;
    }

    const items = Array.isArray(body.items) ? body.items.slice(0, 500) : [];
    const suppliers = Array.isArray(body.suppliers) ? body.suppliers.slice(0, 500) : [];
    const clients = Array.isArray(body.clients) ? body.clients.slice(0, 500) : [];
    const invoices = Array.isArray(body.invoices) ? body.invoices.slice(0, 500) : [];
    const companyRaw = body.company && typeof body.company === 'object' ? (body.company as Record<string, unknown>) : null;
    const now = Date.now();

    const pool = getSharedPostgresPool();
    if (pool) {
      try {
        await ensureMicroservicesSchema(pool);
        if (companyRaw) {
          await pool.query(
            `
              INSERT INTO stock_company_profiles (
                workspace_id, company_name, legal_form, registration_number, tax_id,
                address, city, country, phone, email, website,
                default_tax_rate, payment_terms, legal_notes, logo_data_url, updated_at
              )
              VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,NOW())
              ON CONFLICT (workspace_id) DO UPDATE SET
                company_name = EXCLUDED.company_name,
                legal_form = EXCLUDED.legal_form,
                registration_number = EXCLUDED.registration_number,
                tax_id = EXCLUDED.tax_id,
                address = EXCLUDED.address,
                city = EXCLUDED.city,
                country = EXCLUDED.country,
                phone = EXCLUDED.phone,
                email = EXCLUDED.email,
                website = EXCLUDED.website,
                default_tax_rate = EXCLUDED.default_tax_rate,
                payment_terms = EXCLUDED.payment_terms,
                legal_notes = EXCLUDED.legal_notes,
                logo_data_url = EXCLUDED.logo_data_url,
                updated_at = NOW();
            `,
            [
              workspaceId,
              sanitizeText(companyRaw.companyName, 140),
              sanitizeText(companyRaw.legalForm, 60),
              sanitizeText(companyRaw.registrationNumber, 80),
              sanitizeText(companyRaw.taxId, 80),
              sanitizeText(companyRaw.address, 200),
              sanitizeText(companyRaw.city, 80),
              sanitizeText(companyRaw.country, 80),
              sanitizeText(companyRaw.phone, 40),
              sanitizeEmail(companyRaw.email),
              sanitizeText(companyRaw.website, 160),
              sanitizeNumber(companyRaw.defaultTaxRate, 0, 0, 100),
              sanitizeText(companyRaw.paymentTerms, 200),
              sanitizeText(companyRaw.legalNotes, 500),
              sanitizeLogoDataUrl(companyRaw.logoDataUrl),
            ]
          );
        }

        for (const raw of items) {
          if (!raw || typeof raw !== 'object') continue;
          const o = raw as Record<string, unknown>;
          const id = sanitizeText(o.id, 64) || crypto.randomUUID();
          const name = sanitizeText(o.name, 120);
          if (!name) continue;
          await pool.query(
            `
              INSERT INTO stock_items (id, workspace_id, sku, name, category, quantity, min_threshold, unit, unit_price, tax_rate, image_data_url, supplier, location)
              VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
              ON CONFLICT (id) DO UPDATE SET
                sku = EXCLUDED.sku, name = EXCLUDED.name, category = EXCLUDED.category,
                quantity = EXCLUDED.quantity, min_threshold = EXCLUDED.min_threshold,
                unit = EXCLUDED.unit, unit_price = EXCLUDED.unit_price,
                tax_rate = EXCLUDED.tax_rate, image_data_url = EXCLUDED.image_data_url,
                supplier = EXCLUDED.supplier, location = EXCLUDED.location, updated_at = NOW();
            `,
            [
              id,
              workspaceId,
              sanitizeText(o.sku, 48).toUpperCase(),
              name,
              sanitizeText(o.category || 'Général', 60) || 'Général',
              sanitizeNumber(o.quantity, 0, 0, 1e9),
              sanitizeNumber(o.minThreshold, 0, 0, 1e9),
              sanitizeText(o.unit || 'unité', 24) || 'unité',
              sanitizeNumber(o.unitPrice, 0, 0, 1e11),
              sanitizeNumber(o.taxRate, 0, 0, 100),
              sanitizeLogoDataUrl(o.imageDataUrl),
              sanitizeText(o.supplier, 100),
              sanitizeText(o.location, 100),
            ]
          );
        }

        for (const raw of suppliers) {
          if (!raw || typeof raw !== 'object') continue;
          const o = raw as Record<string, unknown>;
          const id = sanitizeText(o.id, 64) || crypto.randomUUID();
          const name = sanitizeText(o.name, 140);
          if (!name) continue;
          await pool.query(
            `
              INSERT INTO stock_suppliers (id, workspace_id, name, contact_name, email, phone, address, city, category, lead_time, payment_terms, notes, status)
              VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
              ON CONFLICT (id) DO UPDATE SET
                name = EXCLUDED.name, contact_name = EXCLUDED.contact_name, email = EXCLUDED.email,
                phone = EXCLUDED.phone, address = EXCLUDED.address, city = EXCLUDED.city,
                category = EXCLUDED.category, lead_time = EXCLUDED.lead_time,
                payment_terms = EXCLUDED.payment_terms, notes = EXCLUDED.notes,
                status = EXCLUDED.status, updated_at = NOW();
            `,
            [
              id,
              workspaceId,
              name,
              sanitizeText(o.contactName, 100),
              sanitizeEmail(o.email),
              sanitizeText(o.phone, 40),
              sanitizeText(o.address, 200),
              sanitizeText(o.city, 80),
              sanitizeText(o.category, 80),
              sanitizeText(o.leadTime, 60),
              sanitizeText(o.paymentTerms, 120),
              sanitizeText(o.notes, 400),
              o.status === 'inactive' ? 'inactive' : 'active',
            ]
          );
        }

        for (const raw of clients) {
          if (!raw || typeof raw !== 'object') continue;
          const o = raw as Record<string, unknown>;
          const id = sanitizeText(o.id, 64) || crypto.randomUUID();
          const name = sanitizeText(o.name, 140);
          if (!name) continue;
          await pool.query(
            `
              INSERT INTO stock_clients (id, workspace_id, name, company_name, email, phone, address, city, tax_id, notes)
              VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
              ON CONFLICT (id) DO UPDATE SET
                name = EXCLUDED.name, company_name = EXCLUDED.company_name, email = EXCLUDED.email,
                phone = EXCLUDED.phone, address = EXCLUDED.address, city = EXCLUDED.city,
                tax_id = EXCLUDED.tax_id, notes = EXCLUDED.notes, updated_at = NOW();
            `,
            [
              id,
              workspaceId,
              name,
              sanitizeText(o.companyName, 140),
              sanitizeEmail(o.email),
              sanitizeText(o.phone, 40),
              sanitizeText(o.address, 200),
              sanitizeText(o.city, 80),
              sanitizeText(o.taxId, 80),
              sanitizeText(o.notes, 400),
            ]
          );
        }

        for (const raw of invoices) {
          if (!raw || typeof raw !== 'object') continue;
          const o = raw as Record<string, unknown>;
          const id = sanitizeText(o.id, 64) || crypto.randomUUID();
          const lines = sanitizeInvoiceLines(o.items);
          const partyName = sanitizeText(o.partyName, 140);
          if (!partyName || lines.length === 0) continue;
          const discountRate = sanitizeNumber(o.discountRate, 0, 0, 100);
          const taxRate = sanitizeNumber(o.taxRate, 0, 0, 100);
          const totals = computeInvoiceTotals(lines, discountRate, taxRate);
          const rawStatus = sanitizeText(o.status, 20);
          const st: StockInvoiceStatus =
            rawStatus === 'brouillon' ||
            rawStatus === 'envoyee' ||
            rawStatus === 'payee' ||
            rawStatus === 'annulee'
              ? rawStatus
              : 'envoyee';
          await pool.query(
            `
              INSERT INTO stock_invoices (
                id, workspace_id, invoice_number, invoice_type, status, supplier_id, client_id, source_invoice_id,
                party_name, party_email, party_phone, party_address, issue_date, due_date,
                items_json, subtotal, discount_rate, tax_rate, total, notes, stock_applied, wallet_id, finance_synced
              )
              VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23)
              ON CONFLICT (id) DO NOTHING;
            `,
            [
              id,
              workspaceId,
              sanitizeText(o.invoiceNumber, 40) || `FS-${new Date().getFullYear()}-0001`,
              normalizeInvoiceType(o.invoiceType),
              st,
              sanitizeText(o.supplierId, 64),
              sanitizeText(o.clientId, 64),
              sanitizeText(o.sourceInvoiceId, 64),
              partyName,
              sanitizeEmail(o.partyEmail),
              sanitizeText(o.partyPhone, 40),
              sanitizeText(o.partyAddress, 240),
              sanitizeText(o.issueDate, 20) || new Date().toISOString().slice(0, 10),
              sanitizeText(o.dueDate, 20),
              JSON.stringify(lines),
              totals.subtotal,
              discountRate,
              taxRate,
              totals.total,
              sanitizeText(o.notes, 500),
              Boolean(o.stockApplied),
              sanitizeText(o.walletId, 64),
              Boolean(o.financeSynced),
            ]
          );
        }
        res.json({ ok: true, restored: { items: items.length, suppliers: suppliers.length, clients: clients.length, invoices: invoices.length } });
        return;
      } catch {
        res.status(500).json({ ok: false, error: 'Restauration impossible.' });
        return;
      }
    }

    if (companyRaw) {
      memoryCompanyProfiles.set(workspaceId, {
        workspaceId,
        companyName: sanitizeText(companyRaw.companyName, 140),
        legalForm: sanitizeText(companyRaw.legalForm, 60),
        registrationNumber: sanitizeText(companyRaw.registrationNumber, 80),
        taxId: sanitizeText(companyRaw.taxId, 80),
        address: sanitizeText(companyRaw.address, 200),
        city: sanitizeText(companyRaw.city, 80),
        country: sanitizeText(companyRaw.country, 80),
        phone: sanitizeText(companyRaw.phone, 40),
        email: sanitizeEmail(companyRaw.email),
        website: sanitizeText(companyRaw.website, 160),
        defaultTaxRate: sanitizeNumber(companyRaw.defaultTaxRate, 0, 0, 100),
        paymentTerms: sanitizeText(companyRaw.paymentTerms, 200),
        legalNotes: sanitizeText(companyRaw.legalNotes, 500),
        logoDataUrl: sanitizeLogoDataUrl(companyRaw.logoDataUrl),
        updatedAt: now,
      });
    }
    for (const raw of items) {
      if (!raw || typeof raw !== 'object') continue;
      const o = raw as Record<string, unknown>;
      const id = sanitizeText(o.id, 64) || crypto.randomUUID();
      const name = sanitizeText(o.name, 120);
      if (!name) continue;
      memoryItems.set(id, {
        id,
        workspaceId,
        sku: sanitizeText(o.sku, 48).toUpperCase(),
        name,
        category: sanitizeText(o.category || 'Général', 60) || 'Général',
        quantity: sanitizeNumber(o.quantity, 0, 0, 1e9),
        minThreshold: sanitizeNumber(o.minThreshold, 0, 0, 1e9),
        unit: sanitizeText(o.unit || 'unité', 24) || 'unité',
        unitPrice: sanitizeNumber(o.unitPrice, 0, 0, 1e11),
        taxRate: sanitizeNumber(o.taxRate, 0, 0, 100),
        imageDataUrl: sanitizeLogoDataUrl(o.imageDataUrl),
        supplier: sanitizeText(o.supplier, 100),
        location: sanitizeText(o.location, 100),
        createdAt: now,
        updatedAt: now,
      });
    }
    for (const raw of suppliers) {
      if (!raw || typeof raw !== 'object') continue;
      const o = raw as Record<string, unknown>;
      const id = sanitizeText(o.id, 64) || crypto.randomUUID();
      const name = sanitizeText(o.name, 140);
      if (!name) continue;
      memorySuppliers.set(id, {
        id,
        workspaceId,
        name,
        contactName: sanitizeText(o.contactName, 100),
        email: sanitizeEmail(o.email),
        phone: sanitizeText(o.phone, 40),
        address: sanitizeText(o.address, 200),
        city: sanitizeText(o.city, 80),
        category: sanitizeText(o.category, 80),
        leadTime: sanitizeText(o.leadTime, 60),
        paymentTerms: sanitizeText(o.paymentTerms, 120),
        notes: sanitizeText(o.notes, 400),
        status: o.status === 'inactive' ? 'inactive' : 'active',
        createdAt: now,
        updatedAt: now,
      });
    }
    for (const raw of clients) {
      if (!raw || typeof raw !== 'object') continue;
      const o = raw as Record<string, unknown>;
      const id = sanitizeText(o.id, 64) || crypto.randomUUID();
      const name = sanitizeText(o.name, 140);
      if (!name) continue;
      memoryClients.set(id, {
        id,
        workspaceId,
        name,
        companyName: sanitizeText(o.companyName, 140),
        email: sanitizeEmail(o.email),
        phone: sanitizeText(o.phone, 40),
        address: sanitizeText(o.address, 200),
        city: sanitizeText(o.city, 80),
        taxId: sanitizeText(o.taxId, 80),
        notes: sanitizeText(o.notes, 400),
        createdAt: now,
        updatedAt: now,
      });
    }
    for (const raw of invoices) {
      if (!raw || typeof raw !== 'object') continue;
      const o = raw as Record<string, unknown>;
      const id = sanitizeText(o.id, 64) || crypto.randomUUID();
      const lines = sanitizeInvoiceLines(o.items);
      const partyName = sanitizeText(o.partyName, 140);
      if (!partyName || lines.length === 0) continue;
      const discountRate = sanitizeNumber(o.discountRate, 0, 0, 100);
      const taxRate = sanitizeNumber(o.taxRate, 0, 0, 100);
      const totals = computeInvoiceTotals(lines, discountRate, taxRate);
      const rawStatus = sanitizeText(o.status, 20);
      const st: StockInvoiceStatus =
        rawStatus === 'brouillon' ||
        rawStatus === 'envoyee' ||
        rawStatus === 'payee' ||
        rawStatus === 'annulee'
          ? rawStatus
          : 'envoyee';
      memoryInvoices.set(id, {
        id,
        workspaceId,
        invoiceNumber: sanitizeText(o.invoiceNumber, 40) || `FS-${new Date().getFullYear()}-0001`,
        invoiceType: normalizeInvoiceType(o.invoiceType),
        status: st,
        supplierId: sanitizeText(o.supplierId, 64),
        clientId: sanitizeText(o.clientId, 64),
        sourceInvoiceId: sanitizeText(o.sourceInvoiceId, 64),
        partyName,
        partyEmail: sanitizeEmail(o.partyEmail),
        partyPhone: sanitizeText(o.partyPhone, 40),
        partyAddress: sanitizeText(o.partyAddress, 240),
        issueDate: sanitizeText(o.issueDate, 20) || new Date().toISOString().slice(0, 10),
        dueDate: sanitizeText(o.dueDate, 20),
        items: lines,
        subtotal: totals.subtotal,
        discountRate,
        taxRate,
        total: totals.total,
        notes: sanitizeText(o.notes, 500),
        stockApplied: Boolean(o.stockApplied),
        walletId: sanitizeText(o.walletId, 64),
        financeSynced: Boolean(o.financeSynced),
        createdAt: now,
        updatedAt: now,
      });
    }
    res.json({
      ok: true,
      restored: {
        items: items.length,
        suppliers: suppliers.length,
        clients: clients.length,
        invoices: invoices.length,
      },
    });
  });

  return router;
}
