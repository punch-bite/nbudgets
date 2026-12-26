import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRightLeft,
  CheckCircle2,
  ChevronDown,
  Clock,
  Copy,
  Download,
  FileText,
  Pencil,
  Plus,
  Printer,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Trash2,
  TrendingDown,
  TrendingUp,
  Wallet,
  X,
} from 'lucide-react';
import {
  INVOICE_TYPE_LABELS,
  StockClient,
  StockCompanyProfile,
  StockInvoice,
  StockInvoiceLineItem,
  StockInvoiceStatus,
  StockInvoiceType,
  StockItem,
  StockSupplier,
  createStockInvoice,
  deleteStockInvoice,
  exportStockInvoicesToCsv,
  markStockInvoiceFinanceSynced,
  updateStockInvoice,
  updateStockInvoiceStatus,
} from '../../services/stockClient';
import { CurrencyCode, WalletAccount } from '../../types/expense';
import { formatCurrency } from '../../utils/format';
import { BottomSheetModal } from '../BottomSheetModal';
import { StockInvoicesWireframe } from '../Wireframe';
import { ContactImportButton } from './ContactImportButton';
import { StockInvoicePrintModal } from './StockInvoicePrintModal';
import { formatInvoiceDateFr } from './invoiceTemplates';

interface StockInvoicesPanelProps {
  invoices: StockInvoice[];
  items: StockItem[];
  suppliers: StockSupplier[];
  clients: StockClient[];
  wallets: WalletAccount[];
  company: StockCompanyProfile | null;
  currency: CurrencyCode;
  loading?: boolean;
  onChanged: () => Promise<void>;
  onRecordFinanceEntry?: (entry: { invoice: StockInvoice; walletId: string }) => void;
  onNotify?: (message: string) => void;
  createTriggerNonce?: number;
}

const STATUS_STYLE: Record<StockInvoiceStatus, string> = {
  brouillon: 'text-[#6E6E77] dark:text-[#A1A1AA]',
  envoyee: 'text-[#D97706] dark:text-[#FBBF24]',
  payee: 'text-[#047857] dark:text-[#34D399]',
  annulee: 'text-[#DC2626] dark:text-[#FB7185]',
};

const TYPE_BADGE_STYLE: Record<StockInvoiceType, string> = {
  sale: 'text-[#047857] dark:text-[#34D399]',
  purchase: 'text-[#2563EB] dark:text-[#60A5FA]',
  quote: 'text-[#7C3AED] dark:text-[#A78BFA]',
  delivery: 'text-[#D97706] dark:text-[#FBBF24]',
  credit_note: 'text-[#DC2626] dark:text-[#FB7185]',
};

interface DraftLine {
  key: string;
  itemId: string;
  sku: string;
  name: string;
  unit: string;
  quantity: string;
  unitPrice: string;
}

function emptyDraftLine(): DraftLine {
  return {
    key: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    itemId: '',
    sku: '',
    name: '',
    unit: 'unité',
    quantity: '1',
    unitPrice: '0',
  };
}

function canSyncToFinance(type: StockInvoiceType): boolean {
  return type === 'sale' || type === 'purchase' || type === 'credit_note';
}

function addDaysToIsoDate(baseIso: string, days: number): string {
  const parts = baseIso.split('-');
  const base =
    parts.length === 3
      ? new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]))
      : new Date();
  if (Number.isNaN(base.getTime())) return '';
  base.setDate(base.getDate() + days);
  const y = base.getFullYear();
  const m = String(base.getMonth() + 1).padStart(2, '0');
  const d = String(base.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function StockInvoicesPanel({
  invoices,
  items,
  suppliers,
  clients,
  wallets,
  company,
  currency,
  loading = false,
  onChanged,
  onRecordFinanceEntry,
  onNotify,
  createTriggerNonce,
}: StockInvoicesPanelProps) {
  const [filterType, setFilterType] = useState<'all' | StockInvoiceType>('all');
  const [filterStatus, setFilterStatus] = useState<'all' | StockInvoiceStatus>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [filterModalOpen, setFilterModalOpen] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [editingInvoice, setEditingInvoice] = useState<StockInvoice | null>(null);
  const [sourceInvoiceId, setSourceInvoiceId] = useState('');
  const [previewInvoice, setPreviewInvoice] = useState<StockInvoice | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<StockInvoice | null>(null);
  const [syncTarget, setSyncTarget] = useState<StockInvoice | null>(null);
  const [syncWalletId, setSyncWalletId] = useState(() => wallets[0]?.id || '');

  const [invoiceType, setInvoiceType] = useState<StockInvoiceType>('sale');
  const [customNumber, setCustomNumber] = useState('');
  const [status, setStatus] = useState<StockInvoiceStatus>('envoyee');
  const [supplierId, setSupplierId] = useState('');
  const [clientId, setClientId] = useState('');
  const [partyName, setPartyName] = useState('');
  const [partyEmail, setPartyEmail] = useState('');
  const [partyPhone, setPartyPhone] = useState('');
  const [partyAddress, setPartyAddress] = useState('');
  const [issueDate, setIssueDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [dueDate, setDueDate] = useState('');
  const [discountRate, setDiscountRate] = useState('0');
  const [taxRate, setTaxRate] = useState(() => String(company?.defaultTaxRate ?? 0));
  const [notes, setNotes] = useState('');
  const [applyStock, setApplyStock] = useState(true);
  const [recordToFinance, setRecordToFinance] = useState(false);
  const [selectedWalletId, setSelectedWalletId] = useState(() => wallets[0]?.id || '');
  const [lines, setLines] = useState<DraftLine[]>([emptyDraftLine()]);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const invoiceById = useMemo(() => {
    const map = new Map<string, StockInvoice>();
    for (const inv of invoices) map.set(inv.id, inv);
    return map;
  }, [invoices]);

  const countsByType = useMemo(() => {
    const counts: Record<'all' | StockInvoiceType, number> = {
      all: invoices.length,
      sale: 0,
      quote: 0,
      delivery: 0,
      purchase: 0,
      credit_note: 0,
    };
    for (const inv of invoices) {
      counts[inv.invoiceType] = (counts[inv.invoiceType] || 0) + 1;
    }
    return counts;
  }, [invoices]);

  const countsByStatus = useMemo(() => {
    const counts: Record<'all' | StockInvoiceStatus, number> = {
      all: invoices.length,
      brouillon: 0,
      envoyee: 0,
      payee: 0,
      annulee: 0,
    };
    for (const inv of invoices) {
      counts[inv.status] = (counts[inv.status] || 0) + 1;
    }
    return counts;
  }, [invoices]);

  const todayKey = new Date().toISOString().slice(0, 10);

  const overdueCount = useMemo(() => {
    return invoices.filter(
      (inv) => Boolean(inv.dueDate) && inv.dueDate < todayKey && inv.status === 'envoyee'
    ).length;
  }, [invoices, todayKey]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return invoices.filter((inv) => {
      if (filterType !== 'all' && inv.invoiceType !== filterType) return false;
      if (filterStatus !== 'all' && inv.status !== filterStatus) return false;
      if (q) {
        const matchInvoice =
          inv.invoiceNumber.toLowerCase().includes(q) ||
          inv.partyName.toLowerCase().includes(q) ||
          (inv.partyEmail || '').toLowerCase().includes(q) ||
          (inv.partyPhone || '').toLowerCase().includes(q) ||
          (inv.notes || '').toLowerCase().includes(q) ||
          inv.items.some(
            (l) =>
              l.name.toLowerCase().includes(q) || (l.sku || '').toLowerCase().includes(q)
          );
        if (!matchInvoice) return false;
      }
      return true;
    });
  }, [invoices, filterStatus, filterType, searchQuery]);

  const activeFilterCount = (filterType !== 'all' ? 1 : 0) + (filterStatus !== 'all' ? 1 : 0);

  const filterSummaryLabel = useMemo(() => {
    const typeLabels: Record<'all' | StockInvoiceType, string> = {
      all: 'Tous',
      sale: 'Ventes',
      quote: 'Devis',
      delivery: 'Livraisons',
      purchase: 'Achats',
      credit_note: 'Avoirs',
    };
    const statusLabels: Record<'all' | StockInvoiceStatus, string> = {
      all: 'Tous',
      brouillon: 'Brouillon',
      envoyee: 'Envoyée',
      payee: 'Payée',
      annulee: 'Annulée',
    };
    const parts: string[] = [];
    if (filterType !== 'all') parts.push(typeLabels[filterType]);
    if (filterStatus !== 'all') parts.push(statusLabels[filterStatus]);
    return parts.length > 0 ? parts.join(' · ') : 'Filtrer';
  }, [filterStatus, filterType]);

  const totals = useMemo(() => {
    let sales = 0;
    let purchases = 0;
    let pending = 0;
    for (const inv of invoices) {
      if (inv.status === 'annulee' || inv.invoiceType === 'quote' || inv.invoiceType === 'delivery') {
        continue;
      }
      if (inv.invoiceType === 'sale') sales += inv.total;
      else if (inv.invoiceType === 'purchase') purchases += inv.total;
      else if (inv.invoiceType === 'credit_note') sales -= inv.total;

      if (inv.status === 'envoyee' && inv.invoiceType === 'sale') {
        pending += inv.total;
      }
    }
    return {
      sales: Math.round(sales * 100) / 100,
      purchases: Math.round(purchases * 100) / 100,
      pending: Math.round(pending * 100) / 100,
    };
  }, [invoices]);

  const draftTotals = useMemo(() => {
    const sub = lines.reduce((sum, l) => {
      const q = Number(l.quantity.replace(',', '.')) || 0;
      const p = Number(l.unitPrice.replace(',', '.')) || 0;
      return sum + q * p;
    }, 0);
    const disc = Math.min(100, Math.max(0, Number(discountRate.replace(',', '.')) || 0));
    const tax = Math.min(100, Math.max(0, Number(taxRate.replace(',', '.')) || 0));
    const discountAmount = Math.round(sub * (disc / 100) * 100) / 100;
    const netHt = Math.max(0, Math.round((sub - discountAmount) * 100) / 100);
    const taxAmount = Math.round(netHt * (tax / 100) * 100) / 100;
    const total = Math.round((netHt + taxAmount) * 100) / 100;
    return {
      subtotal: Math.round(sub * 100) / 100,
      discountAmount,
      netHt,
      taxAmount,
      total,
    };
  }, [lines, discountRate, taxRate]);

  const openCreateModal = (defaultType: StockInvoiceType) => {
    setEditingInvoice(null);
    setSourceInvoiceId('');
    setInvoiceType(defaultType);
    setCustomNumber('');
    setStatus(defaultType === 'quote' ? 'brouillon' : 'envoyee');
    setSupplierId('');
    setClientId('');
    setPartyName('');
    setPartyEmail('');
    setPartyPhone('');
    setPartyAddress('');
    setIssueDate(new Date().toISOString().slice(0, 10));
    setDueDate('');
    setDiscountRate('0');
    setTaxRate(String(company?.defaultTaxRate ?? 0));
    setNotes(company?.paymentTerms || '');
    setApplyStock(defaultType !== 'quote');
    setRecordToFinance(false);
    setSelectedWalletId(wallets[0]?.id || '');
    setLines([emptyDraftLine()]);
    setFormError('');
    setFormOpen(true);
  };

  const lastHandledNonceRef = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (!createTriggerNonce || createTriggerNonce === lastHandledNonceRef.current) return;
    lastHandledNonceRef.current = createTriggerNonce;
    openCreateModal('sale');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [createTriggerNonce]);

  const openEditModal = (inv: StockInvoice) => {
    setEditingInvoice(inv);
    setSourceInvoiceId(inv.sourceInvoiceId || '');
    setInvoiceType(inv.invoiceType);
    setCustomNumber(inv.invoiceNumber);
    setStatus(inv.status);
    setSupplierId(inv.supplierId || '');
    setClientId(inv.clientId || '');
    setPartyName(inv.partyName);
    setPartyEmail(inv.partyEmail || '');
    setPartyPhone(inv.partyPhone || '');
    setPartyAddress(inv.partyAddress || '');
    setIssueDate(inv.issueDate);
    setDueDate(inv.dueDate || '');
    setDiscountRate(String(inv.discountRate));
    setTaxRate(String(inv.taxRate));
    setNotes(inv.notes || '');
    setApplyStock(false);
    setRecordToFinance(false);
    setSelectedWalletId(inv.walletId || wallets[0]?.id || '');
    setLines(
      inv.items.map((l, idx) => ({
        key: `${inv.id}-${idx}`,
        itemId: l.itemId || '',
        sku: l.sku || '',
        name: l.name,
        unit: l.unit || 'unité',
        quantity: String(l.quantity),
        unitPrice: String(l.unitPrice),
      }))
    );
    setFormError('');
    setFormOpen(true);
  };

  const openDuplicateInvoice = (source: StockInvoice) => {
    setEditingInvoice(null);
    setSourceInvoiceId('');
    setInvoiceType(source.invoiceType);
    setCustomNumber('');
    setStatus(source.invoiceType === 'quote' ? 'brouillon' : 'envoyee');
    setSupplierId(source.supplierId || '');
    setClientId(source.clientId || '');
    setPartyName(source.partyName);
    setPartyEmail(source.partyEmail || '');
    setPartyPhone(source.partyPhone || '');
    setPartyAddress(source.partyAddress || '');
    setIssueDate(new Date().toISOString().slice(0, 10));
    setDueDate('');
    setDiscountRate(String(source.discountRate));
    setTaxRate(String(source.taxRate));
    setNotes(source.notes || '');
    setApplyStock(source.invoiceType !== 'quote');
    setRecordToFinance(false);
    setSelectedWalletId(wallets[0]?.id || '');
    setLines(
      source.items.map((l, idx) => ({
        key: `dup-${idx}-${Date.now()}`,
        itemId: l.itemId || '',
        sku: l.sku || '',
        name: l.name,
        unit: l.unit || 'unité',
        quantity: String(l.quantity),
        unitPrice: String(l.unitPrice),
      }))
    );
    setFormError('');
    setFormOpen(true);
  };

  const openConvertToSale = (source: StockInvoice) => {
    setEditingInvoice(null);
    setSourceInvoiceId(source.id);
    setInvoiceType('sale');
    setCustomNumber('');
    setStatus('envoyee');
    setSupplierId('');
    setClientId(source.clientId || '');
    setPartyName(source.partyName);
    setPartyEmail(source.partyEmail || '');
    setPartyPhone(source.partyPhone || '');
    setPartyAddress(source.partyAddress || '');
    setIssueDate(new Date().toISOString().slice(0, 10));
    setDueDate('');
    setDiscountRate(String(source.discountRate));
    setTaxRate(String(source.taxRate));
    setNotes(`Converti depuis ${source.invoiceNumber}${source.notes ? ` · ${source.notes}` : ''}`);
    // Do not deduct stock twice if delivery note already applied stock
    setApplyStock(!source.stockApplied);
    setRecordToFinance(false);
    setSelectedWalletId(wallets[0]?.id || '');
    setLines(
      source.items.map((l, idx) => ({
        key: `conv-${idx}-${Date.now()}`,
        itemId: l.itemId || '',
        sku: l.sku || '',
        name: l.name,
        unit: l.unit || 'unité',
        quantity: String(l.quantity),
        unitPrice: String(l.unitPrice),
      }))
    );
    setFormError('');
    setFormOpen(true);
  };

  const openCreateCreditNote = (source: StockInvoice) => {
    setEditingInvoice(null);
    setSourceInvoiceId(source.id);
    setInvoiceType('credit_note');
    setCustomNumber('');
    setStatus('payee');
    setSupplierId(source.supplierId || '');
    setClientId(source.clientId || '');
    setPartyName(source.partyName);
    setPartyEmail(source.partyEmail || '');
    setPartyPhone(source.partyPhone || '');
    setPartyAddress(source.partyAddress || '');
    setIssueDate(new Date().toISOString().slice(0, 10));
    setDueDate('');
    setDiscountRate(String(source.discountRate));
    setTaxRate(String(source.taxRate));
    setNotes(`Avoir sur ${source.invoiceNumber}`);
    setApplyStock(source.invoiceType === 'sale');
    setRecordToFinance(false);
    setSelectedWalletId(source.walletId || wallets[0]?.id || '');
    setLines(
      source.items.map((l, idx) => ({
        key: `av-${idx}-${Date.now()}`,
        itemId: l.itemId || '',
        sku: l.sku || '',
        name: l.name,
        unit: l.unit || 'unité',
        quantity: String(l.quantity),
        unitPrice: String(l.unitPrice),
      }))
    );
    setFormError('');
    setFormOpen(true);
  };

  const handleSelectSupplier = (id: string) => {
    setSupplierId(id);
    const found = suppliers.find((s) => s.id === id);
    if (found) {
      setPartyName(found.name);
      setPartyEmail(found.email);
      setPartyPhone(found.phone);
      setPartyAddress([found.address, found.city].filter(Boolean).join(', '));
    }
  };

  const handleSelectClient = (id: string) => {
    setClientId(id);
    const found = clients.find((c) => c.id === id);
    if (found) {
      setPartyName(found.companyName ? `${found.name} (${found.companyName})` : found.name);
      setPartyEmail(found.email);
      setPartyPhone(found.phone);
      setPartyAddress([found.address, found.city].filter(Boolean).join(', '));
    }
  };

  const handleLineItemSelect = (key: string, itemId: string) => {
    const found = items.find((i) => i.id === itemId);
    setLines((prev) =>
      prev.map((line) =>
        line.key !== key
          ? line
          : found
            ? {
                ...line,
                itemId: found.id,
                sku: found.sku,
                name: found.name,
                unit: found.unit,
                unitPrice: String(found.unitPrice),
              }
            : { ...line, itemId: '' }
      )
    );
    if (found && (found.taxRate ?? 0) > 0) {
      const currentTax = Number(taxRate.replace(',', '.')) || 0;
      const defaultCompanyTax = company?.defaultTaxRate ?? 0;
      if (currentTax === 0 || currentTax === defaultCompanyTax) {
        setTaxRate(String(found.taxRate));
      }
    }
  };

  const updateLine = (key: string, patch: Partial<DraftLine>) => {
    setLines((prev) => prev.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!partyName.trim()) {
      setFormError(
        invoiceType === 'purchase'
          ? 'Indiquez ou sélectionnez un fournisseur.'
          : 'Indiquez ou sélectionnez un client.'
      );
      return;
    }

    const builtLines: StockInvoiceLineItem[] = [];
    for (const l of lines) {
      const name = l.name.trim();
      const qty = Number(l.quantity.replace(',', '.')) || 0;
      const price = Number(l.unitPrice.replace(',', '.')) || 0;
      if (!name) continue;
      if (qty <= 0 || price < 0) {
        setFormError('Vérifiez les quantités (> 0) et prix unitaires (≥ 0).');
        return;
      }
      builtLines.push({
        itemId: l.itemId,
        sku: l.sku,
        name,
        unit: l.unit.trim() || 'unité',
        quantity: qty,
        unitPrice: price,
        lineTotal: Math.round(qty * price * 100) / 100,
      });
    }

    if (builtLines.length === 0) {
      setFormError('Ajoutez au moins une ligne.');
      return;
    }

    setSaving(true);
    setFormError('');
    try {
      const cleanDiscount = Math.min(100, Math.max(0, Number(discountRate.replace(',', '.')) || 0));
      const cleanTax = Math.min(100, Math.max(0, Number(taxRate.replace(',', '.')) || 0));

      if (editingInvoice) {
        const updated = await updateStockInvoice(editingInvoice.id, {
          status,
          supplierId: invoiceType === 'purchase' ? supplierId : '',
          clientId: invoiceType !== 'purchase' ? clientId : '',
          partyName: partyName.trim(),
          partyEmail: partyEmail.trim().toLowerCase(),
          partyPhone: partyPhone.trim(),
          partyAddress: partyAddress.trim(),
          issueDate,
          dueDate,
          items: builtLines,
          discountRate: cleanDiscount,
          taxRate: cleanTax,
          notes: notes.trim(),
        });
        setFormOpen(false);
        setEditingInvoice(null);
        await onChanged();
        onNotify?.(`${updated.invoiceNumber} mis à jour.`);
        return;
      }

      const shouldSyncFinance =
        recordToFinance && canSyncToFinance(invoiceType) && Boolean(selectedWalletId) && Boolean(onRecordFinanceEntry);

      const created = await createStockInvoice({
        invoiceNumber: customNumber.trim() || undefined,
        invoiceType,
        status,
        supplierId: invoiceType === 'purchase' ? supplierId : '',
        clientId: invoiceType !== 'purchase' ? clientId : '',
        sourceInvoiceId,
        partyName: partyName.trim(),
        partyEmail: partyEmail.trim().toLowerCase(),
        partyPhone: partyPhone.trim(),
        partyAddress: partyAddress.trim(),
        issueDate,
        dueDate,
        items: builtLines,
        discountRate: cleanDiscount,
        taxRate: cleanTax,
        notes: notes.trim(),
        applyStock: invoiceType !== 'quote' && applyStock,
        walletId: shouldSyncFinance ? selectedWalletId : '',
        financeSynced: shouldSyncFinance,
      });

      if (shouldSyncFinance && onRecordFinanceEntry) {
        onRecordFinanceEntry({ invoice: created, walletId: selectedWalletId });
      }

      setFormOpen(false);
      await onChanged();
      onNotify?.(`${INVOICE_TYPE_LABELS[created.invoiceType]} ${created.invoiceNumber} créé.`);
      setPreviewInvoice(created);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Opération impossible.');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmFinanceSync = async () => {
    if (!syncTarget || !syncWalletId || !onRecordFinanceEntry) return;
    onRecordFinanceEntry({ invoice: syncTarget, walletId: syncWalletId });
    await markStockInvoiceFinanceSynced(syncTarget.id, syncWalletId);
    setSyncTarget(null);
    await onChanged();
    onNotify?.(`${syncTarget.invoiceNumber} enregistré dans vos finances.`);
  };

  const handleStatusChange = async (id: string, nextStatus: StockInvoiceStatus) => {
    await updateStockInvoiceStatus(id, nextStatus);
    setPreviewInvoice((prev) => (prev && prev.id === id ? { ...prev, status: nextStatus } : prev));
    onNotify?.('Statut mis à jour.');
    await onChanged();
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    await deleteStockInvoice(deleteTarget.id);
    setDeleteTarget(null);
    onNotify?.('Document supprimé.');
    await onChanged();
  };

  const previewSourceNumber = previewInvoice?.sourceInvoiceId
    ? invoiceById.get(previewInvoice.sourceInvoiceId)?.invoiceNumber
    : undefined;

  const netBalance = Math.round((totals.sales - totals.purchases) * 100) / 100;
  const totalVolume = Math.max(0, totals.sales) + Math.max(0, totals.purchases);
  const salesSharePct =
    totalVolume > 0 ? Math.min(100, Math.max(0, (Math.max(0, totals.sales) / totalVolume) * 100)) : 0;

  const heroSubCards = [
    {
      id: 'sale' as const,
      label: 'Ventes',
      fullLabel: 'Ventes (hors devis)',
      value: totals.sales,
      icon: TrendingUp,
      active: filterType === 'sale' && filterStatus === 'all',
      onClick: () => {
        setFilterStatus('all');
        setFilterType((prev) => (prev === 'sale' ? 'all' : 'sale'));
      },
    },
    {
      id: 'purchase' as const,
      label: 'Achats',
      fullLabel: 'Achats fournisseurs',
      value: totals.purchases,
      icon: TrendingDown,
      active: filterType === 'purchase' && filterStatus === 'all',
      onClick: () => {
        setFilterStatus('all');
        setFilterType((prev) => (prev === 'purchase' ? 'all' : 'purchase'));
      },
    },
    {
      id: 'pending' as const,
      label: 'En attente',
      fullLabel: 'À encaisser',
      value: totals.pending,
      icon: Clock,
      active: filterStatus === 'envoyee',
      onClick: () => {
        setFilterType('all');
        setFilterStatus((prev) => (prev === 'envoyee' ? 'all' : 'envoyee'));
      },
    },
  ];

  if (loading && invoices.length === 0) {
    return <StockInvoicesWireframe />;
  }

  return (
    <div className="space-y-4">
      {/* Signature Flat Dark Hero Band — adapted to active theme (--nb-accent) */}
      <section className="nb-card-enter nb-stagger-1 relative overflow-hidden rounded-md border border-white/[0.08] bg-[linear-gradient(160deg,#16161B_0%,#0E0E12_100%)] text-white">
        {/* Subtle theme-tinted radial accent */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-15"
          style={{
            background:
              'radial-gradient(circle at 92% 8%, var(--nb-accent) 0%, transparent 58%)',
          }}
        />

        {/* Focal Metric Row */}
        <div className="relative flex flex-col gap-5 px-5 py-5 sm:px-6 sm:py-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2 text-[11.5px] font-medium text-white/55">
              <span className="whitespace-nowrap">Solde net facturé</span>
              <span className="whitespace-nowrap text-[11px] text-white/40 tabular-nums">
                · {invoices.length} doc.
              </span>
            </div>

            <div
              title={formatCurrency(netBalance, currency)}
              style={
                netBalance > 0
                  ? { color: 'var(--nb-accent-bright)' }
                  : undefined
              }
              className={`nb-text-reveal-delay mt-2 truncate whitespace-nowrap font-mono text-[28px] font-bold leading-none tracking-[-0.04em] tabular-nums sm:text-[36px] lg:text-[40px] ${
                netBalance < 0 ? 'text-[#FDA4AF]' : netBalance === 0 ? 'text-white' : ''
              }`}
            >
              {formatCurrency(netBalance, currency)}
            </div>

            {totalVolume > 0 && (
              <div className="mt-3 max-w-md">
                <div className="h-[3px] w-full overflow-hidden rounded-full bg-white/10">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{
                      width: `${Math.min(Math.max(salesSharePct, 2), 100)}%`,
                      backgroundColor:
                        netBalance < 0 ? '#FB7185' : 'var(--nb-accent-bright)',
                    }}
                  />
                </div>
              </div>
            )}

            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11.5px]">
              <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-white/70 tabular-nums">
                <CheckCircle2 className="h-3.5 w-3.5 text-white/45" strokeWidth={1.6} />
                <span>Payées</span>
                <strong className="font-mono font-semibold text-white">
                  {countsByStatus.payee}
                </strong>
              </span>
              <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-white/70 tabular-nums">
                <Clock className="h-3.5 w-3.5 text-white/45" strokeWidth={1.6} />
                <span>En attente</span>
                <strong className="font-mono font-semibold text-white">
                  {countsByStatus.envoyee}
                </strong>
              </span>
              {overdueCount > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setFilterType('all');
                    setFilterStatus('envoyee');
                  }}
                  className="inline-flex items-center gap-1.5 whitespace-nowrap font-medium text-[#FBBF24] hover:underline tabular-nums"
                >
                  <AlertCircle className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} />
                  <span>{overdueCount} en retard</span>
                </button>
              )}
              <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-white/70 tabular-nums">
                <FileText className="h-3.5 w-3.5 text-white/45" strokeWidth={1.6} />
                <span>Devis</span>
                <strong className="font-mono font-semibold text-white">
                  {countsByType.quote}
                </strong>
              </span>
              {totalVolume > 0 && (
                <span
                  className="whitespace-nowrap font-mono font-semibold tabular-nums"
                  style={{ color: 'var(--nb-accent-bright)' }}
                >
                  {salesSharePct.toFixed(0)}% ventes
                </span>
              )}
            </div>
          </div>

          {/* Right Quick Filter Switcher (Desktop) */}
          <div
            className="hidden shrink-0 items-center gap-0.5 rounded-md border border-white/[0.08] bg-white/[0.04] p-0.5 lg:inline-flex"
            role="tablist"
            aria-label="Filtre rapide"
          >
            {(
              [
                ['all', 'Tous'],
                ['sale', 'Ventes'],
                ['purchase', 'Achats'],
              ] as const
            ).map(([key, label]) => {
              const active = filterType === key && filterStatus === 'all';
              return (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setFilterStatus('all');
                    setFilterType(key);
                  }}
                  className={`h-7 rounded px-3 text-[11px] font-semibold transition-colors ${
                    active
                      ? 'bg-white text-[#111113]'
                      : 'text-white/60 hover:text-white'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Bottom Hairline-Divided 3-Column Strip */}
        <div
          className="relative grid grid-cols-3 divide-x divide-white/[0.08] border-t border-white/[0.08]"
          role="group"
          aria-label="Synthèse facturation"
        >
          {heroSubCards.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={item.onClick}
                className={`flex min-w-0 flex-col items-start px-3.5 py-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-white sm:px-5 sm:py-3.5 ${
                  item.active ? 'bg-white/[0.09]' : 'hover:bg-white/[0.04]'
                }`}
              >
                <span
                  style={item.active ? { color: 'var(--nb-accent-bright)' } : undefined}
                  className={`flex items-center gap-1.5 whitespace-nowrap text-[10.5px] font-medium sm:text-[11px] ${
                    item.active ? '' : 'text-white/50'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" strokeWidth={1.6} />
                  <span className="sm:hidden">{item.label}</span>
                  <span className="hidden sm:inline">{item.fullLabel}</span>
                </span>
                <span
                  title={formatCurrency(item.value, currency)}
                  className="mt-1 w-full truncate whitespace-nowrap font-mono text-[13px] font-semibold tracking-tight text-white tabular-nums sm:text-[15.5px]"
                >
                  {formatCurrency(item.value, currency, true)}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Toolbar: Search + Filter + Download */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-1 items-center gap-1.5">
          <div className="relative min-w-0 flex-1 sm:max-w-[260px]">
            <Search
              className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#8E8E96]"
              strokeWidth={1.75}
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Rechercher N°, tiers, article…"
              aria-label="Rechercher une facture"
              className="h-9 w-full rounded-md border border-black/[0.08] bg-white pl-8 pr-7 text-[12px] text-[#111113] placeholder:text-[#8E8E96] focus:outline-none focus:ring-2 focus:ring-[var(--nb-accent)] dark:border-white/[0.09] dark:bg-[#121216] dark:text-[#F4F4F5]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Effacer la recherche"
                className="absolute right-2 top-1/2 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded text-[#8E8E96] hover:text-[#111113] dark:hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => setFilterModalOpen(true)}
            aria-expanded={filterModalOpen}
            className={`nb-ring-accent inline-flex h-9 shrink-0 items-center gap-1.5 rounded-md border px-2.5 text-[12px] font-semibold transition-colors sm:px-3 ${
              activeFilterCount > 0
                ? 'nb-bg-accent-soft nb-text-accent border-transparent'
                : 'border-black/[0.08] bg-white text-[#111113] hover:bg-[#FAFAFC] dark:border-white/[0.09] dark:bg-[#121216] dark:text-[#F4F4F5] dark:hover:bg-[#18181D]'
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
            <span className="hidden truncate sm:inline">{filterSummaryLabel}</span>
            <span className="shrink-0 font-mono text-[11px] font-semibold tabular-nums opacity-70">
              {filtered.length}
            </span>
            <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-65" />
          </button>

          {activeFilterCount > 0 && (
            <button
              type="button"
              onClick={() => {
                setFilterType('all');
                setFilterStatus('all');
              }}
              aria-label="Réinitialiser les filtres"
              title="Réinitialiser les filtres"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-black/[0.08] bg-[#F7F7F9] text-[#52525B] transition-colors hover:text-[#111113] dark:border-white/[0.09] dark:bg-[#18181D] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]"
            >
              <X className="h-4 w-4" strokeWidth={1.75} />
            </button>
          )}
        </div>

        <button
          type="button"
          disabled={invoices.length === 0}
          onClick={() => {
            exportStockInvoicesToCsv(invoices);
            onNotify?.('Export documents généré.');
          }}
          aria-label="Exporter en tableur"
          title="Télécharger CSV"
          className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-md border border-black/[0.08] bg-white px-2.5 text-[12px] font-semibold text-[#111113] transition-colors hover:bg-[#FAFAFC] disabled:opacity-45 dark:border-white/[0.09] dark:bg-[#141418] dark:text-[#F4F4F5] dark:hover:bg-[#1C1C22] sm:px-3"
        >
          <Download className="h-3.5 w-3.5 shrink-0" />
          <span className="hidden sm:inline">CSV</span>
        </button>
      </div>

      {/* List */}
      <div className="overflow-hidden rounded-md border border-black/[0.06] bg-white dark:border-white/[0.06] dark:bg-[#141418]">
        {filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-4 py-8 text-center">
            <div className="flex h-10 w-10 items-center justify-center rounded-md bg-[#F2F2F5] text-[#6E6E77] dark:bg-[#1E1E26] dark:text-[#A1A1AA]">
              <FileText className="h-5 w-5" />
            </div>
            <h3 className="mt-3 text-[13.5px] font-semibold text-[#111113] dark:text-[#F4F4F5]">
              {searchQuery || activeFilterCount > 0
                ? 'Aucun document correspondant'
                : 'Pas encore de document'}
            </h3>
            <p className="mt-1 max-w-sm text-[11.5px] text-[#6E6E77] dark:text-[#A1A1AA]">
              {searchQuery || activeFilterCount > 0
                ? 'Modifiez votre recherche ou réinitialisez les filtres.'
                : 'Préparez vos devis, bons de livraison, factures ou avoirs en quelques clics.'}
            </p>
          </div>
        ) : (
          <>
            {/* Mobile compact tactile cards */}
            <div className="divide-y divide-black/[0.05] dark:divide-white/[0.06] sm:hidden">
              {filtered.map((inv) => {
                const canConvert = inv.invoiceType === 'quote' || inv.invoiceType === 'delivery';
                const canCredit = inv.invoiceType === 'sale' || inv.invoiceType === 'purchase';
                const canFinance =
                  !inv.financeSynced &&
                  inv.status !== 'annulee' &&
                  canSyncToFinance(inv.invoiceType) &&
                  Boolean(onRecordFinanceEntry) &&
                  wallets.length > 0;
                const isOverdue = Boolean(
                  inv.dueDate && inv.dueDate < todayKey && inv.status === 'envoyee'
                );
                return (
                  <div key={inv.id} className="space-y-2 p-3">
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setPreviewInvoice(inv)}
                        className="min-w-0 flex-1 text-left"
                      >
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono text-[12.5px] font-bold text-[#111113] underline-offset-2 hover:underline dark:text-[#F4F4F5]">
                            {inv.invoiceNumber}
                          </span>
                          <span
                            className={`text-[10.5px] font-semibold ${TYPE_BADGE_STYLE[inv.invoiceType]}`}
                          >
                            {INVOICE_TYPE_LABELS[inv.invoiceType]}
                          </span>
                          {isOverdue && (
                            <span className="inline-flex items-center gap-0.5 text-[10.5px] font-semibold text-[#D97706] dark:text-[#FBBF24]">
                              <AlertCircle className="h-3 w-3" />
                              En retard
                            </span>
                          )}
                        </div>
                        <div className="truncate text-[12.5px] font-medium text-[#111113] dark:text-[#F4F4F5]">
                          {inv.partyName}
                        </div>
                        <div className="text-[10.5px] text-[#8E8E96]">
                          {formatInvoiceDateFr(inv.issueDate)}
                          {inv.dueDate ? ` → ${formatInvoiceDateFr(inv.dueDate)}` : ''}
                          {inv.stockApplied ? ' · Stock maj' : ''}
                          {inv.financeSynced ? ' · Comptabilisé' : ''}
                        </div>
                      </button>
                      <div className="shrink-0 text-right">
                        <div className="font-mono text-[14px] font-bold tabular-nums text-[#111113] dark:text-[#F4F4F5]">
                          {inv.invoiceType === 'credit_note' ? '−' : ''}
                          {formatCurrency(inv.total, currency)}
                        </div>
                        <select
                          value={inv.status}
                          aria-label={`Statut ${inv.invoiceNumber}`}
                          onChange={(e) =>
                            void handleStatusChange(inv.id, e.target.value as StockInvoiceStatus)
                          }
                          className={`mt-1 rounded bg-[#F2F2F5] px-1.5 py-0.5 text-[10.5px] font-semibold focus:outline-none dark:bg-[#22222A] ${STATUS_STYLE[inv.status]}`}
                        >
                          <option value="brouillon">Brouillon</option>
                          <option value="envoyee">En attente</option>
                          <option value="payee">Payée</option>
                          <option value="annulee">Annulée</option>
                        </select>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setPreviewInvoice(inv)}
                        className="inline-flex h-8 items-center gap-1 rounded bg-[#F2F2F5] px-2.5 text-[11px] font-medium text-[#111113] dark:bg-[#22222A] dark:text-[#F4F4F5]"
                      >
                        <Printer className="h-3.5 w-3.5" />
                        Modèles / PDF
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditModal(inv)}
                        aria-label="Modifier"
                        title="Modifier"
                        className="flex h-8 w-8 items-center justify-center rounded bg-[#F2F2F5] text-[#111113] dark:bg-[#22222A] dark:text-[#F4F4F5]"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => openDuplicateInvoice(inv)}
                        aria-label="Dupliquer"
                        title="Dupliquer"
                        className="flex h-8 w-8 items-center justify-center rounded bg-[#F2F2F5] text-[#111113] dark:bg-[#22222A] dark:text-[#F4F4F5]"
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </button>
                      {canConvert && (
                        <button
                          type="button"
                          onClick={() => openConvertToSale(inv)}
                          className="inline-flex h-8 items-center gap-1 rounded bg-[#E7F4ED] px-2.5 text-[11px] font-semibold text-[#047857] dark:bg-[#13221C] dark:text-[#34D399]"
                        >
                          <ArrowRightLeft className="h-3.5 w-3.5" />
                          Facturer
                        </button>
                      )}
                      {canCredit && (
                        <button
                          type="button"
                          onClick={() => openCreateCreditNote(inv)}
                          className="inline-flex h-8 items-center gap-1 rounded bg-[#FEF3C7] px-2.5 text-[11px] font-semibold text-[#92400E] dark:bg-[#2B2110] dark:text-[#FCD34D]"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          Avoir
                        </button>
                      )}
                      {canFinance && (
                        <button
                          type="button"
                          onClick={() => {
                            setSyncWalletId(wallets[0]?.id || '');
                            setSyncTarget(inv);
                          }}
                          className="inline-flex h-8 items-center gap-1 rounded bg-[#EFF6FF] px-2.5 text-[11px] font-semibold text-[#2563EB] dark:bg-[#1E293B] dark:text-[#60A5FA]"
                        >
                          <Wallet className="h-3.5 w-3.5" />
                          Compta
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(inv)}
                        aria-label="Supprimer"
                        className="ml-auto flex h-8 w-8 items-center justify-center rounded bg-[#FFF1F2] text-[#DC2626] dark:bg-[#4C0519]/40 dark:text-[#FB7185]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop table */}
            <div className="hidden overflow-x-auto sm:block">
              <table className="w-full min-w-[860px] border-collapse text-left text-[12px]">
                <thead>
                  <tr className="border-b border-black/[0.06] bg-[#FAFAFC] text-[11px] font-semibold text-[#6E6E77] dark:border-white/[0.06] dark:bg-[#19191E] dark:text-[#A1A1AA]">
                    <th className="px-3 py-2">N° Document</th>
                    <th className="px-3 py-2">Type</th>
                    <th className="px-3 py-2">Tiers</th>
                    <th className="px-3 py-2">Dates</th>
                    <th className="px-3 py-2 text-right">Total TTC</th>
                    <th className="px-3 py-2">Statut</th>
                    <th className="px-3 py-2 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
                  {filtered.map((inv) => {
                    const canConvert = inv.invoiceType === 'quote' || inv.invoiceType === 'delivery';
                    const canCredit = inv.invoiceType === 'sale' || inv.invoiceType === 'purchase';
                    const canFinance =
                      !inv.financeSynced &&
                      inv.status !== 'annulee' &&
                      canSyncToFinance(inv.invoiceType) &&
                      Boolean(onRecordFinanceEntry) &&
                      wallets.length > 0;
                    const srcNum = inv.sourceInvoiceId
                      ? invoiceById.get(inv.sourceInvoiceId)?.invoiceNumber
                      : '';
                    const isOverdue = Boolean(
                      inv.dueDate && inv.dueDate < todayKey && inv.status === 'envoyee'
                    );
                    return (
                      <tr
                        key={inv.id}
                        className="transition-colors hover:bg-[#FAFAFC] dark:hover:bg-[#1A1A20]"
                      >
                        <td className="px-3 py-2 font-mono font-semibold text-[#111113] dark:text-[#F4F4F5]">
                          <button
                            type="button"
                            onClick={() => setPreviewInvoice(inv)}
                            className="text-left hover:underline"
                            title="Ouvrir l’aperçu et les modèles d’impression"
                          >
                            {inv.invoiceNumber}
                          </button>
                          <div className="mt-0.5 flex flex-wrap gap-x-2 font-sans text-[10px] font-medium">
                            {inv.stockApplied && (
                              <span className="text-[#047857] dark:text-[#34D399]">Stock maj</span>
                            )}
                            {inv.financeSynced && (
                              <span className="inline-flex items-center gap-0.5 text-[#2563EB] dark:text-[#60A5FA]">
                                <CheckCircle2 className="h-3 w-3" />
                                Comptabilisé
                              </span>
                            )}
                            {srcNum && <span className="text-[#8E8E96]">← {srcNum}</span>}
                          </div>
                        </td>
                        <td className="px-3 py-2">
                          <span
                            className={`text-[11px] font-semibold ${TYPE_BADGE_STYLE[inv.invoiceType]}`}
                          >
                            {INVOICE_TYPE_LABELS[inv.invoiceType]}
                          </span>
                        </td>
                        <td className="px-3 py-2 font-medium text-[#111113] dark:text-[#F4F4F5]">
                          {inv.partyName}
                          <div className="text-[10.5px] font-normal text-[#8E8E96]">
                            {inv.items.length} ligne{inv.items.length > 1 ? 's' : ''}
                            {inv.partyPhone ? ` · ${inv.partyPhone}` : ''}
                          </div>
                        </td>
                        <td className="px-3 py-2 text-[11px] text-[#6E6E77] tabular-nums dark:text-[#A1A1AA]">
                          <div className="font-medium text-[#111113] dark:text-[#E4E4E7]">
                            {formatInvoiceDateFr(inv.issueDate)}
                          </div>
                          {inv.dueDate && (
                            <div
                              className={`mt-0.5 flex items-center gap-1 text-[10px] ${
                                isOverdue
                                  ? 'font-semibold text-[#D97706] dark:text-[#FBBF24]'
                                  : 'text-[#8E8E96]'
                              }`}
                            >
                              {isOverdue && <AlertCircle className="h-3 w-3 shrink-0" />}
                              <span>
                                {isOverdue ? 'En retard · ' : 'Éch. '}
                                {formatInvoiceDateFr(inv.dueDate)}
                              </span>
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2 text-right font-mono font-semibold tabular-nums text-[#111113] dark:text-[#F4F4F5]">
                          {inv.invoiceType === 'credit_note' ? '−' : ''}
                          {formatCurrency(inv.total, currency)}
                        </td>
                        <td className="px-3 py-2">
                          <select
                            value={inv.status}
                            aria-label={`Statut ${inv.invoiceNumber}`}
                            onChange={(e) =>
                              void handleStatusChange(inv.id, e.target.value as StockInvoiceStatus)
                            }
                            className={`rounded bg-[#F2F2F5] px-2 py-1 text-[11px] font-semibold focus:outline-none dark:bg-[#22222A] ${STATUS_STYLE[inv.status]}`}
                          >
                            <option value="brouillon">Brouillon</option>
                            <option value="envoyee">En attente</option>
                            <option value="payee">Payée</option>
                            <option value="annulee">Annulée</option>
                          </select>
                        </td>
                        <td className="px-3 py-2">
                          <div className="flex items-center justify-end gap-1">
                            {canConvert && (
                              <button
                                type="button"
                                onClick={() => openConvertToSale(inv)}
                                title="Convertir en facture de vente"
                                className="flex h-7 w-7 items-center justify-center rounded text-[#047857] hover:bg-[#E7F4ED] dark:text-[#34D399] dark:hover:bg-[#13221C]"
                              >
                                <ArrowRightLeft className="h-3.5 w-3.5" />
                              </button>
                            )}
                            {canCredit && (
                              <button
                                type="button"
                                onClick={() => openCreateCreditNote(inv)}
                                title="Créer un avoir"
                                className="flex h-7 w-7 items-center justify-center rounded text-[#D97706] hover:bg-[#FEF3C7] dark:text-[#FBBF24] dark:hover:bg-[#2B2110]"
                              >
                                <RotateCcw className="h-3.5 w-3.5" />
                              </button>
                            )}
                            {canFinance && (
                              <button
                                type="button"
                                onClick={() => {
                                  setSyncWalletId(wallets[0]?.id || '');
                                  setSyncTarget(inv);
                                }}
                                title="Comptabiliser vers un portefeuille"
                                className="flex h-7 w-7 items-center justify-center rounded text-[#2563EB] hover:bg-[#EFF6FF] dark:text-[#60A5FA] dark:hover:bg-[#1E293B]"
                              >
                                <Wallet className="h-3.5 w-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openEditModal(inv)}
                              title="Modifier"
                              className="flex h-7 w-7 items-center justify-center rounded text-[#52525B] hover:bg-[#F2F2F5] dark:text-[#A1A1AA] dark:hover:bg-[#22222A]"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => openDuplicateInvoice(inv)}
                              title="Dupliquer ce document"
                              className="flex h-7 w-7 items-center justify-center rounded text-[#52525B] hover:bg-[#F2F2F5] dark:text-[#A1A1AA] dark:hover:bg-[#22222A]"
                            >
                              <Copy className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setPreviewInvoice(inv)}
                              title="Aperçu / Modèles / Imprimer PDF"
                              className="flex h-7 w-7 items-center justify-center rounded text-[#111113] hover:bg-[#F2F2F5] dark:text-[#F4F4F5] dark:hover:bg-[#22222A]"
                            >
                              <Printer className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(inv)}
                              title="Supprimer"
                              className="flex h-7 w-7 items-center justify-center rounded text-[#DC2626] hover:bg-[#FFF1F2] dark:text-[#FB7185] dark:hover:bg-[#4C0519]/40"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {/* Create / Edit Document Modal */}
      <BottomSheetModal
        open={formOpen}
        size="xl"
        onClose={() => {
          setFormOpen(false);
          setEditingInvoice(null);
        }}
        title={
          editingInvoice
            ? `Modifier ${editingInvoice.invoiceNumber}`
            : `Nouveau · ${INVOICE_TYPE_LABELS[invoiceType]}`
        }
      >
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4" noValidate>
          {!editingInvoice && (
            <div className="grid grid-cols-5 gap-1 rounded-md bg-[#F2F2F5] p-1 dark:bg-[#1E1E24]">
              {(
                [
                  ['sale', 'Vente'],
                  ['quote', 'Devis'],
                  ['delivery', 'BL'],
                  ['purchase', 'Achat'],
                  ['credit_note', 'Avoir'],
                ] as const
              ).map(([t, label]) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => {
                    setInvoiceType(t);
                    setApplyStock(t !== 'quote');
                  }}
                  className={`h-8 rounded text-[11px] font-semibold transition-colors ${
                    invoiceType === t
                      ? 'bg-white text-[#111113] shadow-sm dark:bg-[#2A2A34] dark:text-[#F4F4F5]'
                      : 'text-[#6E6E77] dark:text-[#A1A1AA]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          )}

          {/* Counterparty Quick Selector + Optional Custom Invoice Number */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
            {invoiceType === 'purchase' && suppliers.length > 0 && (
              <div className={editingInvoice ? 'sm:col-span-12' : 'sm:col-span-7'}>
                <label className="mb-1 block text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
                  Choisir un fournisseur enregistré
                </label>
                <select
                  value={supplierId}
                  onChange={(e) => handleSelectSupplier(e.target.value)}
                  className="h-10 w-full rounded-md bg-[#F2F2F5] px-3 text-[12.5px] text-[#111113] focus:outline-none dark:bg-[#1E1E24] dark:text-[#F4F4F5]"
                >
                  <option value="">Saisie libre</option>
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {invoiceType !== 'purchase' && clients.length > 0 && (
              <div className={editingInvoice ? 'sm:col-span-12' : 'sm:col-span-7'}>
                <label className="mb-1 block text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
                  Choisir un client enregistré
                </label>
                <select
                  value={clientId}
                  onChange={(e) => handleSelectClient(e.target.value)}
                  className="h-10 w-full rounded-md bg-[#F2F2F5] px-3 text-[12.5px] text-[#111113] focus:outline-none dark:bg-[#1E1E24] dark:text-[#F4F4F5]"
                >
                  <option value="">Saisie libre</option>
                  {clients.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.companyName ? `${c.name} (${c.companyName})` : c.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {!editingInvoice && (
              <div
                className={
                  (invoiceType === 'purchase' && suppliers.length > 0) ||
                  (invoiceType !== 'purchase' && clients.length > 0)
                    ? 'sm:col-span-5'
                    : 'sm:col-span-12'
                }
              >
                <label className="mb-1 block text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
                  N° document (optionnel)
                </label>
                <input
                  type="text"
                  value={customNumber}
                  onChange={(e) => setCustomNumber(e.target.value)}
                  placeholder="Auto (ex. FS-2026-0001)"
                  className="h-10 w-full rounded-md bg-[#F2F2F5] px-3 font-mono text-[12px] text-[#111113] focus:outline-none dark:bg-[#1E1E24] dark:text-[#F4F4F5]"
                />
              </div>
            )}
          </div>

          {/* Separate Party Identity, Phone, Email, Address */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <div className="mb-1 flex items-center justify-between gap-2">
                <label className="text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
                  {invoiceType === 'purchase' ? 'Nom du fournisseur *' : 'Nom du client *'}
                </label>
                <ContactImportButton
                  compact
                  label="Répertoire"
                  onPicked={(picked) => {
                    const c = picked[0];
                    if (!c) return;
                    const display =
                      invoiceType === 'purchase'
                        ? c.companyName || c.name
                        : c.companyName
                          ? `${c.name} (${c.companyName})`
                          : c.name;
                    if (display) setPartyName(display);
                    if (c.email) setPartyEmail(c.email);
                    if (c.phone) setPartyPhone(c.phone);
                    if (c.address || c.city) {
                      setPartyAddress([c.address, c.city].filter(Boolean).join(', '));
                    }
                    setFormError('');
                    onNotify?.('Coordonnées ajoutées depuis vos contacts.');
                  }}
                  onError={(msg) => setFormError(msg)}
                />
              </div>
              <input
                type="text"
                required
                value={partyName}
                onChange={(e) => setPartyName(e.target.value)}
                placeholder={invoiceType === 'purchase' ? 'Ex. Grossiste Central' : 'Ex. Société Nova'}
                className="h-10 w-full rounded-md bg-[#F2F2F5] px-3 text-[12.5px] text-[#111113] focus:outline-none focus:ring-2 focus:ring-[#111113] dark:bg-[#1E1E24] dark:text-[#F4F4F5]"
              />
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
                Téléphone
              </label>
              <input
                type="tel"
                value={partyPhone}
                onChange={(e) => setPartyPhone(e.target.value)}
                placeholder="+225 07 00 00 00"
                className="h-10 w-full rounded-md bg-[#F2F2F5] px-3 text-[12.5px] text-[#111113] focus:outline-none dark:bg-[#1E1E24] dark:text-[#F4F4F5]"
              />
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
                E-mail
              </label>
              <input
                type="email"
                value={partyEmail}
                onChange={(e) => setPartyEmail(e.target.value)}
                placeholder="facturation@client.com"
                className="h-10 w-full rounded-md bg-[#F2F2F5] px-3 text-[12.5px] text-[#111113] focus:outline-none dark:bg-[#1E1E24] dark:text-[#F4F4F5]"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
                Adresse de facturation / livraison
              </label>
              <input
                type="text"
                value={partyAddress}
                onChange={(e) => setPartyAddress(e.target.value)}
                placeholder="Rue, quartier, ville…"
                className="h-10 w-full rounded-md bg-[#F2F2F5] px-3 text-[12.5px] text-[#111113] focus:outline-none dark:bg-[#1E1E24] dark:text-[#F4F4F5]"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
                Date d’émission
              </label>
              <input
                type="date"
                value={issueDate}
                onChange={(e) => setIssueDate(e.target.value)}
                className="h-10 w-full rounded-md bg-[#F2F2F5] px-2.5 text-[12px] text-[#111113] focus:outline-none dark:bg-[#1E1E24] dark:text-[#F4F4F5]"
              />
            </div>
            <div>
              <div className="mb-1 flex items-center justify-between gap-1">
                <label className="text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
                  {invoiceType === 'quote' ? 'Valable jusqu’au' : 'Échéance'}
                </label>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setDueDate(addDaysToIsoDate(issueDate, 15))}
                    className="rounded bg-[#ECECF1] px-1.5 py-0.5 font-mono text-[9.5px] font-semibold text-[#52525B] hover:text-[#111113] dark:bg-[#262630] dark:text-[#A1A1AA] dark:hover:text-white"
                  >
                    +15j
                  </button>
                  <button
                    type="button"
                    onClick={() => setDueDate(addDaysToIsoDate(issueDate, 30))}
                    className="rounded bg-[#ECECF1] px-1.5 py-0.5 font-mono text-[9.5px] font-semibold text-[#52525B] hover:text-[#111113] dark:bg-[#262630] dark:text-[#A1A1AA] dark:hover:text-white"
                  >
                    +30j
                  </button>
                </div>
              </div>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="h-10 w-full rounded-md bg-[#F2F2F5] px-2.5 text-[12px] text-[#111113] focus:outline-none dark:bg-[#1E1E24] dark:text-[#F4F4F5]"
              />
            </div>
            <div className="col-span-2 sm:col-span-1">
              <label className="mb-1 block text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
                Statut
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as StockInvoiceStatus)}
                className="h-10 w-full rounded-md bg-[#F2F2F5] px-2.5 text-[12px] text-[#111113] focus:outline-none dark:bg-[#1E1E24] dark:text-[#F4F4F5]"
              >
                <option value="brouillon">Brouillon</option>
                <option value="envoyee">En attente</option>
                <option value="payee">Payée</option>
                <option value="annulee">Annulée</option>
              </select>
            </div>
          </div>

          {/* Line items */}
          <div className="space-y-2.5 border-t border-black/[0.06] pt-3 dark:border-white/[0.07]">
            <div className="flex items-center justify-between">
              <span className="text-[11.5px] font-semibold text-[#111113] dark:text-[#F4F4F5]">
                Lignes du document ({lines.length})
              </span>
              <button
                type="button"
                onClick={() => setLines((prev) => [...prev, emptyDraftLine()])}
                className="inline-flex h-8 items-center gap-1 rounded px-2 text-[11.5px] font-semibold text-[#047857] hover:bg-[#E7F4ED]/60 dark:text-[#34D399] dark:hover:bg-[#13221C]"
              >
                <Plus className="h-3.5 w-3.5" />
                Ajouter une ligne
              </button>
            </div>

            {lines.map((line, idx) => {
              const qtyNum = Number(line.quantity.replace(',', '.')) || 0;
              const priceNum = Number(line.unitPrice.replace(',', '.')) || 0;
              const lineTotal = Math.round(qtyNum * priceNum * 100) / 100;
              const linkedStockItem = line.itemId ? items.find((i) => i.id === line.itemId) : undefined;
              const showStockWarn =
                !editingInvoice &&
                applyStock &&
                (invoiceType === 'sale' || invoiceType === 'delivery') &&
                Boolean(linkedStockItem) &&
                qtyNum > (linkedStockItem?.quantity ?? 0);

              return (
                <div
                  key={line.key}
                  className="space-y-2 rounded-md border border-black/[0.06] bg-[#FAFAFC] p-2.5 dark:border-white/[0.07] dark:bg-[#1B1B22]"
                >
                  <div className="flex items-center gap-2">
                    <span className="w-5 shrink-0 font-mono text-[10.5px] font-semibold text-[#8E8E96] tabular-nums">
                      #{idx + 1}
                    </span>
                    <select
                      value={line.itemId}
                      onChange={(e) => handleLineItemSelect(line.key, e.target.value)}
                      className="h-9 min-w-0 flex-1 rounded bg-white px-2.5 text-[12px] text-[#111113] dark:bg-[#121217] dark:text-[#F4F4F5]"
                    >
                      <option value="">Article libre (ou choisir dans le stock)</option>
                      {items.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.name} ({item.quantity} {item.unit})
                        </option>
                      ))}
                    </select>
                    {lines.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setLines((prev) => prev.filter((l) => l.key !== line.key))}
                        aria-label="Retirer la ligne"
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded text-[#DC2626] hover:bg-[#FFF1F2] dark:text-[#FB7185] dark:hover:bg-[#4C0519]/40"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-12 gap-2">
                    <div className="col-span-12 sm:col-span-5">
                      <input
                        type="text"
                        placeholder="Désignation *"
                        value={line.name}
                        onChange={(e) => updateLine(line.key, { name: e.target.value })}
                        className="h-9 w-full rounded bg-white px-2.5 text-[12px] text-[#111113] dark:bg-[#121217] dark:text-[#F4F4F5]"
                      />
                    </div>
                    <div className="col-span-4 sm:col-span-2">
                      <input
                        type="number"
                        step="any"
                        min="0.01"
                        placeholder="Qté"
                        value={line.quantity}
                        onChange={(e) => updateLine(line.key, { quantity: e.target.value })}
                        className="h-9 w-full rounded bg-white px-2 font-mono text-[12px] tabular-nums text-[#111113] dark:bg-[#121217] dark:text-[#F4F4F5]"
                      />
                    </div>
                    <div className="col-span-4 sm:col-span-2">
                      <input
                        type="text"
                        placeholder="Unité"
                        value={line.unit}
                        onChange={(e) => updateLine(line.key, { unit: e.target.value })}
                        className="h-9 w-full rounded bg-white px-2 text-[11.5px] text-[#52525B] dark:bg-[#121217] dark:text-[#D4D4D8]"
                      />
                    </div>
                    <div className="col-span-4 sm:col-span-3">
                      <input
                        type="number"
                        step="any"
                        min="0"
                        placeholder="PU HT"
                        value={line.unitPrice}
                        onChange={(e) => updateLine(line.key, { unitPrice: e.target.value })}
                        className="h-9 w-full rounded bg-white px-2 font-mono text-[12px] tabular-nums text-[#111113] dark:bg-[#121217] dark:text-[#F4F4F5]"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    {showStockWarn && linkedStockItem ? (
                      <span className="inline-flex items-center gap-1 font-medium text-[#D97706] dark:text-[#FBBF24]">
                        <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                        Stock dispo : {linkedStockItem.quantity} {linkedStockItem.unit}
                      </span>
                    ) : (
                      <span className="font-mono text-[10.5px] text-[#8E8E96]">
                        {line.sku ? `Réf. ${line.sku}` : ''}
                      </span>
                    )}
                    <span className="ml-auto font-mono font-semibold tabular-nums text-[#111113] dark:text-[#F4F4F5]">
                      Ligne HT : {formatCurrency(lineTotal, currency)}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
                Remise globale (%)
              </label>
              <input
                type="number"
                step="any"
                min="0"
                max="100"
                value={discountRate}
                onChange={(e) => setDiscountRate(e.target.value)}
                className="h-9 w-full rounded-md bg-[#F2F2F5] px-3 font-mono text-[12.5px] tabular-nums text-[#111113] dark:bg-[#1E1E24] dark:text-[#F4F4F5]"
              />
            </div>
            <div>
              <div className="mb-1 flex items-center justify-between gap-1">
                <label className="text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
                  TVA (%)
                </label>
                <div className="flex items-center gap-1">
                  {['0', '5.5', '10', '18', '20'].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setTaxRate(preset)}
                      className={`rounded px-1.5 py-0.5 font-mono text-[9.5px] font-semibold transition-colors ${
                        taxRate === preset
                          ? 'bg-[#111113] text-white dark:bg-white dark:text-[#111113]'
                          : 'bg-[#ECECF1] text-[#52525B] hover:text-[#111113] dark:bg-[#262630] dark:text-[#A1A1AA] dark:hover:text-white'
                      }`}
                    >
                      {preset}%
                    </button>
                  ))}
                </div>
              </div>
              <input
                type="number"
                step="any"
                min="0"
                max="100"
                value={taxRate}
                onChange={(e) => setTaxRate(e.target.value)}
                className="h-9 w-full rounded-md bg-[#F2F2F5] px-3 font-mono text-[12.5px] tabular-nums text-[#111113] dark:bg-[#1E1E24] dark:text-[#F4F4F5]"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
              Notes / conditions de règlement
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Conditions de règlement, livraison, RIB…"
              className="h-9 w-full rounded-md bg-[#F2F2F5] px-3 text-[12px] text-[#111113] dark:bg-[#1E1E24] dark:text-[#F4F4F5]"
            />
          </div>

          {!editingInvoice && invoiceType !== 'quote' && (
            <label className="flex cursor-pointer items-center gap-2.5 rounded-md bg-[#F5F5F8] px-3 py-2.5 text-[12px] text-[#111113] dark:bg-[#1E1E24] dark:text-[#F4F4F5]">
              <input
                type="checkbox"
                checked={applyStock}
                onChange={(e) => setApplyStock(e.target.checked)}
                className="h-4 w-4 rounded accent-[#047857]"
              />
              <span>
                {invoiceType === 'purchase' || invoiceType === 'credit_note'
                  ? 'Ajouter ces quantités au stock (+ entrée)'
                  : 'Retirer ces quantités du stock (− sortie)'}
              </span>
            </label>
          )}

          {!editingInvoice &&
            canSyncToFinance(invoiceType) &&
            onRecordFinanceEntry &&
            wallets.length > 0 && (
              <div className="space-y-2 rounded-md border border-[#2563EB]/20 bg-[#EFF6FF]/60 p-3 dark:border-[#60A5FA]/20 dark:bg-[#1E293B]/40">
                <label className="flex cursor-pointer items-center gap-2.5 text-[12px] font-medium text-[#111113] dark:text-[#F4F4F5]">
                  <input
                    type="checkbox"
                    checked={recordToFinance}
                    onChange={(e) => setRecordToFinance(e.target.checked)}
                    className="h-4 w-4 rounded accent-[#2563EB]"
                  />
                  <span>
                    Enregistrer aussi dans mes finances (
                    {invoiceType === 'sale' ? 'revenu' : 'dépense'})
                  </span>
                </label>
                {recordToFinance && (
                  <select
                    value={selectedWalletId}
                    onChange={(e) => setSelectedWalletId(e.target.value)}
                    className="h-9 w-full rounded-md bg-white px-2.5 text-[12px] font-medium text-[#111113] dark:bg-[#121217] dark:text-[#F4F4F5]"
                  >
                    {wallets.map((w) => (
                      <option key={w.id} value={w.id}>
                        Portefeuille : {w.name}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            )}

          {/* Full Breakdown Totals Bar */}
          <div className="rounded-md bg-[#111113] px-4 py-3 text-white dark:bg-[#22222C]">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-white/70">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono tabular-nums">
                <span>HT : {formatCurrency(draftTotals.subtotal, currency)}</span>
                {draftTotals.discountAmount > 0 && (
                  <span>Remise : −{formatCurrency(draftTotals.discountAmount, currency)}</span>
                )}
                {draftTotals.discountAmount > 0 && (
                  <span>Net HT : {formatCurrency(draftTotals.netHt, currency)}</span>
                )}
                {draftTotals.taxAmount > 0 && (
                  <span>TVA : {formatCurrency(draftTotals.taxAmount, currency)}</span>
                )}
              </div>
              <div className="ml-auto flex items-baseline gap-2">
                <span className="text-[11px] text-white/60">Total TTC</span>
                <span className="font-mono text-[17px] font-bold tabular-nums text-white">
                  {formatCurrency(draftTotals.total, currency)}
                </span>
              </div>
            </div>
          </div>

          {formError && (
            <p className="rounded-md bg-[#FFF1F2] px-3 py-2 text-[11.5px] font-medium text-[#BE123C] dark:bg-[#4C0519]/40 dark:text-[#FDA4AF]">
              {formError}
            </p>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                setFormOpen(false);
                setEditingInvoice(null);
              }}
              className="h-10 rounded-md px-3.5 text-[12px] font-medium text-[#6E6E77] hover:bg-[#F2F2F5] dark:text-[#A1A1AA]"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={saving}
              className="nb-btn-accent h-10 rounded-md px-4 text-[12.5px] font-semibold disabled:opacity-50"
            >
              {saving
                ? 'Enregistrement…'
                : editingInvoice
                  ? 'Enregistrer les modifications'
                  : 'Créer & prévisualiser'}
            </button>
          </div>
        </form>
      </BottomSheetModal>

      {/* Wallet picker for 1-click Finance sync */}
      <BottomSheetModal
        open={Boolean(syncTarget)}
        onClose={() => setSyncTarget(null)}
        title="Comptabiliser vers mes finances"
      >
        {syncTarget && (
          <div className="space-y-4">
            <p className="text-[12.5px] text-[#52525B] dark:text-[#A1A1AA]">
              Choisissez le portefeuille dans lequel enregistrer{' '}
              <strong className="font-mono text-[#111113] dark:text-[#F4F4F5]">
                {syncTarget.invoiceNumber}
              </strong>{' '}
              ({formatCurrency(syncTarget.total, currency)} ·{' '}
              {syncTarget.invoiceType === 'sale' ? 'Revenu' : 'Dépense'}).
            </p>
            <select
              value={syncWalletId}
              onChange={(e) => setSyncWalletId(e.target.value)}
              className="h-11 w-full rounded-md bg-[#F2F2F5] px-3 text-[13px] font-medium text-[#111113] focus:outline-none dark:bg-[#1E1E24] dark:text-[#F4F4F5]"
            >
              {wallets.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSyncTarget(null)}
                className="h-10 rounded-md px-3.5 text-[12px] font-medium text-[#6E6E77] hover:bg-[#F2F2F5] dark:text-[#A1A1AA]"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmFinanceSync()}
                className="nb-btn-accent h-10 rounded-md px-4 text-[12.5px] font-semibold"
              >
                Valider
              </button>
            </div>
          </div>
        )}
      </BottomSheetModal>

      <StockInvoicePrintModal
        invoice={previewInvoice}
        company={company}
        currency={currency}
        sourceInvoiceNumber={previewSourceNumber}
        onClose={() => setPreviewInvoice(null)}
        onEdit={(inv) => openEditModal(inv)}
        onDuplicate={(inv) => openDuplicateInvoice(inv)}
        onStatusChange={handleStatusChange}
      />

      <BottomSheetModal
        open={filterModalOpen}
        onClose={() => setFilterModalOpen(false)}
        title="Filtrer les factures"
      >
        <div className="space-y-5">
          <div className="space-y-2">
            <p className="text-[11.5px] font-semibold text-[#6E6E77] dark:text-[#A1A1AA]">
              Type de document
            </p>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  ['all', 'Tous'],
                  ['sale', 'Ventes'],
                  ['quote', 'Devis'],
                  ['delivery', 'Livraisons'],
                  ['purchase', 'Achats'],
                  ['credit_note', 'Avoirs'],
                ] as const
              ).map(([id, label]) => {
                const active = filterType === id;
                const count = countsByType[id];
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setFilterType(id)}
                    className={`flex min-h-[44px] items-center justify-between gap-2 rounded-lg border px-3 text-[12.5px] font-medium transition-colors ${
                      active
                        ? 'border-[#B45309] bg-[#B45309] text-white dark:border-[#D97706] dark:bg-[#D97706] dark:text-[#111113]'
                        : 'border-black/[0.06] bg-[#F7F7FA] text-[#111113] hover:bg-[#EFEFF4] dark:border-white/[0.08] dark:bg-[#1C1C22] dark:text-[#F4F4F5] dark:hover:bg-[#24242C]'
                    }`}
                  >
                    <span className="truncate">{label}</span>
                    <span
                      className={`font-mono text-[11px] tabular-nums ${
                        active ? 'opacity-85' : 'text-[#6E6E77] dark:text-[#A1A1AA]'
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-[11.5px] font-semibold text-[#6E6E77] dark:text-[#A1A1AA]">
              Statut
            </p>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  ['all', 'Tous les statuts'],
                  ['brouillon', 'Brouillon'],
                  ['envoyee', 'Envoyée'],
                  ['payee', 'Payée'],
                  ['annulee', 'Annulée'],
                ] as const
              ).map(([id, label]) => {
                const active = filterStatus === id;
                const count = countsByStatus[id];
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setFilterStatus(id)}
                    className={`flex min-h-[44px] items-center justify-between gap-2 rounded-lg border px-3 text-[12.5px] font-medium transition-colors ${
                      id === 'all' ? 'col-span-2' : ''
                    } ${
                      active
                        ? 'border-[#B45309] bg-[#B45309] text-white dark:border-[#D97706] dark:bg-[#D97706] dark:text-[#111113]'
                        : 'border-black/[0.06] bg-[#F7F7FA] text-[#111113] hover:bg-[#EFEFF4] dark:border-white/[0.08] dark:bg-[#1C1C22] dark:text-[#F4F4F5] dark:hover:bg-[#24242C]'
                    }`}
                  >
                    <span className="truncate">{label}</span>
                    <span
                      className={`font-mono text-[11px] tabular-nums ${
                        active ? 'opacity-85' : 'text-[#6E6E77] dark:text-[#A1A1AA]'
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 border-t border-black/[0.06] pt-3 dark:border-white/[0.08]">
            <button
              type="button"
              disabled={activeFilterCount === 0}
              onClick={() => {
                setFilterType('all');
                setFilterStatus('all');
              }}
              className="h-10 rounded-lg px-3.5 text-[12.5px] font-medium text-[#6E6E77] transition-colors hover:bg-[#F2F2F5] hover:text-[#111113] disabled:opacity-40 dark:text-[#A1A1AA] dark:hover:bg-[#1E1E24] dark:hover:text-[#F4F4F5]"
            >
              Réinitialiser
            </button>
            <button
              type="button"
              onClick={() => setFilterModalOpen(false)}
              className="h-10 rounded-lg bg-[#B45309] px-4 text-[12.5px] font-semibold text-white transition-colors hover:bg-[#92400E] dark:bg-[#D97706] dark:text-[#111113] dark:hover:bg-[#F59E0B]"
            >
              Voir {filtered.length} document{filtered.length > 1 ? 's' : ''}
            </button>
          </div>
        </div>
      </BottomSheetModal>

      <BottomSheetModal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Supprimer ce document ?"
      >
        {deleteTarget && (
          <div className="space-y-4">
            <p className="text-[12.5px] text-[#52525B] dark:text-[#A1A1AA]">
              Le document{' '}
              <strong className="font-mono text-[#111113] dark:text-[#F4F4F5]">
                {deleteTarget.invoiceNumber}
              </strong>{' '}
              sera supprimé définitivement. Les mouvements de stock déjà validés restent tracés.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="h-10 rounded-md px-3.5 text-[12px] font-medium text-[#6E6E77] hover:bg-[#F2F2F5] dark:text-[#A1A1AA]"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDelete()}
                className="h-10 rounded-md bg-[#E11D48] px-4 text-[12px] font-semibold text-white hover:bg-[#BE123C]"
              >
                Supprimer
              </button>
            </div>
          </div>
        )}
      </BottomSheetModal>
    </div>
  );
}
