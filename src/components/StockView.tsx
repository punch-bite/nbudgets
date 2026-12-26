import { ChangeEvent, FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowLeft,
  ArrowRightLeft,
  ArrowUpRight,
  BellPlus,
  Boxes,
  Building2,
  Download,
  FileText,
  ImagePlus,
  Package,
  Pencil,
  Plus,
  RefreshCw,
  ScanBarcode,
  Search,
  SlidersHorizontal,
  Trash2,
  Truck,
  Upload,
  Users,
  X,
} from 'lucide-react';
import {
  StockClient,
  StockCompanyProfile,
  StockInvoice,
  StockItem,
  StockMovement,
  StockMovementType,
  StockSummary,
  StockSupplier,
  createStockItem,
  deleteStockItem,
  exportStockToCsv,
  fetchStockData,
  fetchStockExtendedData,
  recordStockMovement,
  updateStockItem,
} from '../services/stockClient';
import { CurrencyCode, WalletAccount } from '../types/expense';
import { formatCurrency } from '../utils/format';
import { BottomSheetModal } from './BottomSheetModal';
import { StockClientsPanel } from './stock/StockClientsPanel';
import { StockCompanyPanel } from './stock/StockCompanyPanel';
import { StockInvoicesPanel } from './stock/StockInvoicesPanel';
import { StockScannerModal } from './stock/StockScannerModal';
import { StockSuppliersPanel } from './stock/StockSuppliersPanel';
import { TableWireframe, WireframeRegion } from './Wireframe';

export type StockStatusFilter = 'all' | 'ok' | 'low' | 'out';
export type StockSubTab =
  | 'catalogue'
  | 'mouvements'
  | 'fournisseurs'
  | 'clients'
  | 'factures'
  | 'entreprise';

interface StockViewProps {
  currency: CurrencyCode;
  wallets?: WalletAccount[];
  onBack: () => void;
  onNotify?: (message: string) => void;
  onRecordFinanceEntry?: (entry: { invoice: StockInvoice; walletId: string }) => void;
  onCreateRestockReminder?: (items: StockItem[]) => void;
  activeSubTab?: StockSubTab;
  onSubTabChange?: (tab: StockSubTab) => void;
  hideHeader?: boolean;
  hideSubTabBar?: boolean;
  hideKpiStrip?: boolean;
  initialStatusFilter?: StockStatusFilter;
  triggerAction?: { type: 'new-item' | 'scan' | 'new-invoice'; nonce: number } | null;
  onDataChanged?: () => void;
}

const DEFAULT_CATEGORIES = [
  'Général',
  'Matières premières',
  'Produits finis',
  'Consommables',
  'Matériel',
  'Pièces détachées',
];

const DEFAULT_UNITS = ['unité', 'kg', 'g', 'L', 'm', 'boîte', 'lot', 'carton'];
const TAX_RATE_PRESETS = [0, 5.5, 10, 18, 20];

function resizeArticleImageToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Lecture de l’image impossible.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Format d’image non pris en charge.'));
      img.onload = () => {
        const maxDim = 360;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Traitement image indisponible.'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const mime = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
        let dataUrl = canvas.toDataURL(mime, 0.84);
        if (dataUrl.length > 210_000) {
          dataUrl = canvas.toDataURL('image/jpeg', 0.72);
        }
        if (dataUrl.length > 215_000) {
          reject(new Error('Image trop volumineuse. Choisissez une photo plus légère.'));
          return;
        }
        resolve(dataUrl);
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

function getStockStatus(item: StockItem): 'ok' | 'low' | 'out' {
  if (item.quantity <= 0) return 'out';
  if (item.minThreshold > 0 && item.quantity <= item.minThreshold) return 'low';
  return 'ok';
}

export function StockView({
  currency,
  wallets = [],
  onBack,
  onNotify,
  onRecordFinanceEntry,
  onCreateRestockReminder,
  activeSubTab,
  onSubTabChange,
  hideHeader = false,
  hideSubTabBar = false,
  hideKpiStrip = false,
  initialStatusFilter = 'all',
  triggerAction = null,
  onDataChanged,
}: StockViewProps) {
  const [items, setItems] = useState<StockItem[]>([]);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [summary, setSummary] = useState<StockSummary>({
    totalItems: 0,
    totalUnits: 0,
    totalValue: 0,
    lowStockCount: 0,
    outOfStockCount: 0,
  });
  const [company, setCompany] = useState<StockCompanyProfile | null>(null);
  const [suppliers, setSuppliers] = useState<StockSupplier[]>([]);
  const [clients, setClients] = useState<StockClient[]>([]);
  const [invoices, setInvoices] = useState<StockInvoice[]>([]);
  const [loading, setLoading] = useState(true);
  const [internalSubTab, setInternalSubTab] = useState<StockSubTab>(activeSubTab ?? 'catalogue');
  const subTab = activeSubTab ?? internalSubTab;
  const onSubTabChangeRef = useRef(onSubTabChange);
  useEffect(() => {
    onSubTabChangeRef.current = onSubTabChange;
  }, [onSubTabChange]);

  const onDataChangedRef = useRef(onDataChanged);
  useEffect(() => {
    onDataChangedRef.current = onDataChanged;
  }, [onDataChanged]);

  const setSubTab = useCallback((tab: StockSubTab) => {
    setInternalSubTab(tab);
    onSubTabChangeRef.current?.(tab);
  }, []);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StockStatusFilter>(initialStatusFilter);
  const [scannerOpen, setScannerOpen] = useState(false);

  // Item modal state
  const [itemModalOpen, setItemModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<StockItem | null>(null);
  const [formSku, setFormSku] = useState('');
  const [formName, setFormName] = useState('');
  const [formCategory, setFormCategory] = useState('Général');
  const [formQty, setFormQty] = useState('0');
  const [formThreshold, setFormThreshold] = useState('5');
  const [formUnit, setFormUnit] = useState('unité');
  const [formPrice, setFormPrice] = useState('0');
  const [formTaxRate, setFormTaxRate] = useState('0');
  const [formImageDataUrl, setFormImageDataUrl] = useState('');
  const [formSupplier, setFormSupplier] = useState('');
  const [formLocation, setFormLocation] = useState('');
  const [formError, setFormError] = useState('');
  const [savingItem, setSavingItem] = useState(false);
  const [previewItem, setPreviewItem] = useState<StockItem | null>(null);
  const itemImageInputRef = useRef<HTMLInputElement>(null);

  // Movement modal state
  const [movTarget, setMovTarget] = useState<StockItem | null>(null);
  const [movType, setMovType] = useState<StockMovementType>('in');
  const [movQty, setMovQty] = useState('1');
  const [movReason, setMovReason] = useState('');
  const [movError, setMovError] = useState('');
  const [savingMov, setSavingMov] = useState(false);

  // Delete confirmation state
  const [deleteTarget, setDeleteTarget] = useState<StockItem | null>(null);

  const fetchAll = useCallback(async (notifyParent: boolean) => {
    setLoading(true);
    try {
      const [data, ext] = await Promise.all([fetchStockData(), fetchStockExtendedData()]);
      setItems(data.items);
      setMovements(data.movements);
      setSummary(data.summary);
      setCompany(ext.company);
      setSuppliers(ext.suppliers);
      setClients(ext.clients);
      setInvoices(ext.invoices);
      if (notifyParent) {
        onDataChangedRef.current?.();
      }
    } finally {
      setLoading(false);
    }
  }, []);

  const loadData = useCallback(async () => {
    await fetchAll(true);
  }, [fetchAll]);

  useEffect(() => {
    void fetchAll(false);
  }, [fetchAll]);

  useEffect(() => {
    if (initialStatusFilter) {
      setStatusFilter(initialStatusFilter);
    }
  }, [initialStatusFilter]);

  useEffect(() => {
    if (!triggerAction) return;
    if (triggerAction.type === 'scan') {
      setScannerOpen(true);
    } else if (triggerAction.type === 'new-item') {
      setEditingItem(null);
      setFormSku('');
      setFormName('');
      setFormCategory('Général');
      setFormQty('0');
      setFormThreshold('5');
      setFormUnit('unité');
      setFormPrice('0');
      setFormTaxRate(company?.defaultTaxRate ? String(company.defaultTaxRate) : '0');
      setFormImageDataUrl('');
      setFormSupplier('');
      setFormLocation('');
      setFormError('');
      setItemModalOpen(true);
    }
  }, [triggerAction, company?.defaultTaxRate]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      const status = getStockStatus(item);
      if (statusFilter !== 'all' && status !== statusFilter) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.sku.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.supplier.toLowerCase().includes(q) ||
        item.location.toLowerCase().includes(q)
      );
    });
  }, [items, search, statusFilter]);

  const openCreateModal = (prefillSku?: string) => {
    setEditingItem(null);
    setFormSku(prefillSku || '');
    setFormName('');
    setFormCategory('Général');
    setFormQty('0');
    setFormThreshold('5');
    setFormUnit('unité');
    setFormPrice('0');
    setFormTaxRate(company?.defaultTaxRate ? String(company.defaultTaxRate) : '0');
    setFormImageDataUrl('');
    setFormSupplier('');
    setFormLocation('');
    setFormError('');
    setItemModalOpen(true);
  };

  const openEditModal = (item: StockItem) => {
    setEditingItem(item);
    setFormSku(item.sku);
    setFormName(item.name);
    setFormCategory(item.category);
    setFormQty(String(item.quantity));
    setFormThreshold(String(item.minThreshold));
    setFormUnit(item.unit);
    setFormPrice(String(item.unitPrice));
    setFormTaxRate(String(item.taxRate ?? 0));
    setFormImageDataUrl(item.imageDataUrl || '');
    setFormSupplier(item.supplier);
    setFormLocation(item.location);
    setFormError('');
    setItemModalOpen(true);
  };

  const handleArticleImageChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setFormError('');
    try {
      const dataUrl = await resizeArticleImageToDataUrl(file);
      setFormImageDataUrl(dataUrl);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Import de l’image impossible.');
    } finally {
      event.target.value = '';
    }
  };

  const handleSaveItem = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const cleanName = formName.trim();
    if (!cleanName) {
      setFormError('Le nom de l’article est obligatoire.');
      return;
    }
    const qty = Number(formQty.replace(',', '.')) || 0;
    const threshold = Number(formThreshold.replace(',', '.')) || 0;
    const price = Number(formPrice.replace(',', '.')) || 0;
    const taxRate = Number(formTaxRate.replace(',', '.')) || 0;
    if (qty < 0 || threshold < 0 || price < 0) {
      setFormError('Les valeurs numériques doivent être positives.');
      return;
    }
    if (taxRate < 0 || taxRate > 100) {
      setFormError('Le taux d’impôt / TVA doit être compris entre 0 et 100 %.');
      return;
    }

    setSavingItem(true);
    setFormError('');
    try {
      if (editingItem) {
        await updateStockItem(editingItem.id, {
          sku: formSku,
          name: cleanName,
          category: formCategory,
          minThreshold: threshold,
          unit: formUnit,
          unitPrice: price,
          taxRate: Math.round(taxRate * 100) / 100,
          imageDataUrl: formImageDataUrl,
          supplier: formSupplier,
          location: formLocation,
        });
        onNotify?.('Article mis à jour.');
      } else {
        await createStockItem({
          sku: formSku,
          name: cleanName,
          category: formCategory,
          quantity: qty,
          minThreshold: threshold,
          unit: formUnit,
          unitPrice: price,
          taxRate: Math.round(taxRate * 100) / 100,
          imageDataUrl: formImageDataUrl,
          supplier: formSupplier,
          location: formLocation,
        });
        onNotify?.('Article ajouté au stock.');
      }
      setItemModalOpen(false);
      await loadData();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Enregistrement impossible.');
    } finally {
      setSavingItem(false);
    }
  };

  const openMovementModal = (item: StockItem, defaultType: StockMovementType = 'in') => {
    setMovTarget(item);
    setMovType(defaultType);
    setMovQty(defaultType === 'adjustment' ? String(item.quantity) : '1');
    setMovReason('');
    setMovError('');
  };

  const handleSaveMovement = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!movTarget) return;
    const parsedQty = Number(movQty.replace(',', '.'));
    if (!Number.isFinite(parsedQty) || parsedQty < 0 || (movType !== 'adjustment' && parsedQty <= 0)) {
      setMovError('Saisissez une quantité valide.');
      return;
    }
    setSavingMov(true);
    setMovError('');
    try {
      await recordStockMovement(movTarget.id, {
        type: movType,
        quantity: parsedQty,
        reason: movReason,
      });
      onNotify?.(
        movType === 'in'
          ? 'Entrée de stock enregistrée.'
          : movType === 'out'
            ? 'Sortie de stock enregistrée.'
            : 'Quantité ajustée.'
      );
      setMovTarget(null);
      await loadData();
    } catch (err) {
      setMovError(err instanceof Error ? err.message : 'Mouvement impossible.');
    } finally {
      setSavingMov(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    await deleteStockItem(deleteTarget.id);
    setDeleteTarget(null);
    onNotify?.('Article supprimé du stock.');
    await loadData();
  };

  const alertItems = useMemo(
    () => items.filter((item) => getStockStatus(item) !== 'ok'),
    [items]
  );

  const alertCount = summary.lowStockCount + summary.outOfStockCount;

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      {/* Top Bar */}
      {!hideHeader && (
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            onClick={onBack}
            aria-label="Retour"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-black/[0.07] bg-white text-[#111113] transition-colors hover:bg-[#FAFAFC] dark:border-white/[0.09] dark:bg-[#16161A] dark:text-[#F4F4F5] dark:hover:bg-[#1F1F26]"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div className="min-w-0">
            <h1 className="truncate whitespace-nowrap text-[19px] font-bold tracking-[-0.03em] text-[#111113] dark:text-[#F4F4F5] sm:text-[22px]">
              Votre stock
            </h1>
            <p className="hidden truncate text-[12px] text-[#6E6E77] dark:text-[#A1A1AA] sm:block">
              Vos articles, vos clients, vos fournisseurs et vos factures.
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={() => void loadData()}
            aria-label="Actualiser"
            title="Actualiser"
            className="flex h-10 w-10 items-center justify-center rounded-md border border-black/[0.07] bg-white text-[#52525B] transition-colors hover:text-[#111113] dark:border-white/[0.09] dark:bg-[#16161A] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            onClick={() => setScannerOpen(true)}
            aria-label="Scanner un code-barres"
            title="Scanner un code-barres"
            className="inline-flex h-10 w-10 items-center justify-center gap-1.5 whitespace-nowrap rounded-md border border-black/[0.07] bg-white text-[12px] font-medium text-[#111113] transition-colors hover:bg-[#FAFAFC] dark:border-white/[0.09] dark:bg-[#16161A] dark:text-[#F4F4F5] dark:hover:bg-[#1F1F26] sm:w-auto sm:px-3"
          >
            <ScanBarcode className="h-4 w-4 text-[#047857] dark:text-[#34D399]" />
            <span className="hidden sm:inline">Scanner</span>
          </button>
          <button
            type="button"
            disabled={items.length === 0}
            onClick={() => {
              exportStockToCsv(items);
              onNotify?.('Export tableur généré.');
            }}
            className="hidden h-10 items-center gap-1.5 whitespace-nowrap rounded-md border border-black/[0.07] bg-white px-3.5 text-[12px] font-medium text-[#111113] transition-colors hover:bg-[#FAFAFC] disabled:opacity-45 dark:border-white/[0.09] dark:bg-[#16161A] dark:text-[#F4F4F5] dark:hover:bg-[#1F1F26] sm:inline-flex"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Tableur</span>
          </button>
          <button
            type="button"
            onClick={() => openCreateModal()}
            aria-label="Nouvel article"
            title="Nouvel article"
            className="nb-btn-accent inline-flex h-10 w-10 items-center justify-center gap-1.5 whitespace-nowrap rounded-md text-[12.5px] font-semibold sm:w-auto sm:px-4"
          >
            <Plus className="h-4 w-4" />
            <span className="hidden sm:inline">Nouvel article</span>
          </button>
        </div>
      </div>
      )}

      {/* KPI Strip */}
      {!hideKpiStrip && (
      <div className="no-print grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="min-w-0 overflow-hidden rounded-lg border border-black/[0.07] bg-white p-4 dark:border-white/[0.08] dark:bg-[#16161A]">
          <div className="truncate text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
            Articles
          </div>
          <div className="mt-1.5 truncate font-mono text-[22px] font-bold tracking-tight text-[#111113] tabular-nums dark:text-[#F4F4F5] sm:text-[24px]">
            {summary.totalItems}
          </div>
        </div>
        <div className="min-w-0 overflow-hidden rounded-lg border border-black/[0.07] bg-white p-4 dark:border-white/[0.08] dark:bg-[#16161A]">
          <div className="truncate text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
            En stock
          </div>
          <div className="mt-1.5 truncate font-mono text-[22px] font-bold tracking-tight text-[#111113] tabular-nums dark:text-[#F4F4F5] sm:text-[24px]">
            {summary.totalUnits.toLocaleString('fr-FR')}
          </div>
        </div>
        <div className="min-w-0 overflow-hidden rounded-lg border border-black/[0.07] bg-white p-4 dark:border-white/[0.08] dark:bg-[#16161A]">
          <div className="truncate text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
            Valeur du stock
          </div>
          <div
            title={formatCurrency(summary.totalValue, currency)}
            className="mt-1.5 truncate font-mono text-[18px] font-bold tracking-tight text-[#047857] tabular-nums dark:text-[#34D399] sm:text-[23px]"
          >
            {formatCurrency(summary.totalValue, currency)}
          </div>
        </div>
        <div className="min-w-0 overflow-hidden rounded-lg border border-black/[0.07] bg-white p-4 dark:border-white/[0.08] dark:bg-[#16161A]">
          <div className="flex items-center justify-between gap-2">
            <span className="truncate text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
              À recommander
            </span>
            {alertCount > 0 && (
              <span className="nb-stock-alert-badge inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold text-[#DC2626] bg-[#FFF1F2] dark:bg-[#4C0519]/45 dark:text-[#FB7185]">
                <AlertTriangle className="nb-stock-alert-icon h-3 w-3 shrink-0" />
                Alerte
              </span>
            )}
          </div>
          <div
            className={`mt-1.5 truncate font-mono text-[22px] font-bold tracking-tight tabular-nums sm:text-[24px] ${
              alertCount > 0
                ? 'text-[#DC2626] dark:text-[#FB7185]'
                : 'text-[#111113] dark:text-[#F4F4F5]'
            }`}
          >
            {alertCount}
          </div>
        </div>
      </div>
      )}

      {/* Automatic Low / Out-of-Stock Alert Banner */}
      {alertItems.length > 0 && (
        <div className="no-print flex flex-col justify-between gap-2.5 rounded-md border border-[#DC2626]/20 bg-[#FFF1F2]/75 px-3.5 py-2.5 dark:border-[#FB7185]/25 dark:bg-[#4C0519]/25 sm:flex-row sm:items-center">
          <div className="flex min-w-0 items-start gap-2.5">
            <span className="nb-stock-alert-ring mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[#DC2626] dark:text-[#FB7185]">
              <AlertTriangle className="nb-stock-alert-icon h-4 w-4 shrink-0" />
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5 text-[12px] font-semibold text-[#9F1239] dark:text-[#FDA4AF]">
                {summary.outOfStockCount > 0 && (
                  <span className="nb-stock-alert-badge inline-flex items-center rounded border border-[#DC2626]/25 bg-white/80 px-1.5 py-0.5 text-[10.5px] font-semibold text-[#DC2626] dark:border-[#FB7185]/30 dark:bg-black/30 dark:text-[#FB7185]">
                    {summary.outOfStockCount} rupture{summary.outOfStockCount > 1 ? 's' : ''}
                  </span>
                )}
                {summary.lowStockCount > 0 && (
                  <span className="nb-stock-alert-badge inline-flex items-center rounded border border-[#D97706]/30 bg-[#FEF3C7]/85 px-1.5 py-0.5 text-[10.5px] font-semibold text-[#B45309] dark:border-[#FBBF24]/30 dark:bg-[#451A03]/45 dark:text-[#FBBF24]">
                    {summary.lowStockCount} stock{summary.lowStockCount > 1 ? 's' : ''} bas
                  </span>
                )}
              </div>
              <p className="mt-0.5 truncate text-[11px] text-[#881337]/85 dark:text-[#FECDD3]/80">
                {alertItems
                  .slice(0, 4)
                  .map((i) => `${i.name} (${i.quantity} ${i.unit})`)
                  .join(', ')}
                {alertItems.length > 4 ? ` +${alertItems.length - 4}` : ''}
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setSubTab('catalogue');
                setStatusFilter(summary.outOfStockCount > 0 ? 'out' : 'low');
              }}
              className="h-7 rounded-md bg-white/90 px-2.5 text-[11px] font-semibold text-[#9F1239] hover:bg-white dark:bg-black/30 dark:text-[#FDA4AF]"
            >
              Voir
            </button>
            {onCreateRestockReminder && (
              <button
                type="button"
                onClick={() => onCreateRestockReminder(alertItems)}
                aria-label="Programmer un rappel"
                title="Programmer un rappel"
                className="inline-flex h-7 w-8 items-center justify-center gap-1.5 rounded-md bg-[#E11D48] text-[11px] font-semibold text-white hover:bg-[#BE123C] sm:w-auto sm:px-2.5"
              >
                <BellPlus className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Programmer un rappel</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Subtabs + Filters */}
      <div className="no-print flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        {!hideSubTabBar ? (
        <div className="inline-flex overflow-x-auto rounded-md border border-black/[0.06] bg-white p-0.5 dark:border-white/[0.06] dark:bg-[#141418]">
          {(
            [
              { id: 'catalogue', label: 'Catalogue', count: items.length, icon: Package },
              { id: 'mouvements', label: 'Mouvements', count: movements.length, icon: ArrowRightLeft },
              { id: 'clients', label: 'Clients', count: clients.length, icon: Users },
              { id: 'fournisseurs', label: 'Fournisseurs', count: suppliers.length, icon: Truck },
              { id: 'factures', label: 'Facturation', count: invoices.length, icon: FileText },
              { id: 'entreprise', label: 'Entreprise', count: null, icon: Building2 },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = subTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSubTab(item.id)}
                aria-label={item.count !== null ? `${item.label} (${item.count})` : item.label}
                title={item.count !== null ? `${item.label} (${item.count})` : item.label}
                className={`inline-flex h-8 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded px-2.5 text-[11.5px] font-medium transition-colors ${
                  active
                    ? 'bg-[#111113] text-white dark:bg-[#F4F4F5] dark:text-[#0C0C0E]'
                    : 'text-[#6E6E77] hover:text-[#111113] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" strokeWidth={1.9} />
                <span className="hidden sm:inline">{item.label}</span>
                {item.count !== null && (
                  <span className="font-mono text-[10.5px] tabular-nums opacity-75">
                    <span className="hidden sm:inline">({item.count})</span>
                    <span className="sm:hidden">{item.count}</span>
                  </span>
                )}
              </button>
            );
          })}
        </div>
        ) : (
          <div />
        )}

        {subTab === 'catalogue' && (
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[200px] flex-1 sm:flex-initial">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#8E8E96]" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Chercher un article ou un code…"
                className="nb-ring-accent h-10 w-full rounded-lg bg-white pl-8 pr-3 text-[12px] text-[#111113] shadow-[0_1px_2px_rgba(0,0,0,0.03)] placeholder:text-[#A1A1AA] focus:outline-none dark:bg-[#16161A] dark:text-[#F4F4F5] dark:shadow-none"
              />
            </div>

            <div className="inline-flex rounded-md border border-black/[0.06] bg-white p-0.5 dark:border-white/[0.06] dark:bg-[#141418]">
              {(
                [
                  ['all', 'Tous'],
                  ['ok', 'OK'],
                  ['low', 'Bas'],
                  ['out', 'Rupture'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setStatusFilter(id)}
                  className={`h-8 whitespace-nowrap rounded px-2.5 text-[11px] font-medium transition-colors ${
                    statusFilter === id
                      ? 'bg-[#F2F2F5] text-[#111113] dark:bg-[#26262F] dark:text-[#F4F4F5]'
                      : 'text-[#6E6E77] hover:text-[#111113] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Main Content Area */}
      {subTab === 'catalogue' ? (
        <div className="overflow-hidden rounded-md border border-black/[0.06] bg-white dark:border-white/[0.06] dark:bg-[#141418]">
          {loading && items.length === 0 ? (
            <WireframeRegion label="Chargement du catalogue">
              <TableWireframe rows={6} cols={6} />
            </WireframeRegion>
          ) : filteredItems.length === 0 ? (
            <div className="flex flex-col items-center justify-center px-4 py-8 text-center">
              <div className="flex h-10 w-10 items-center justify-center rounded-md bg-[#F2F2F5] text-[#6E6E77] dark:bg-[#1E1E26] dark:text-[#A1A1AA]">
                <Boxes className="h-5 w-5" />
              </div>
              <h2 className="mt-3 text-[13.5px] font-semibold text-[#111113] dark:text-[#F4F4F5]">
                {items.length === 0
                  ? 'Votre rayon est encore vide'
                  : 'Rien ne correspond à votre recherche'}
              </h2>
              <p className="mt-1 max-w-sm text-[11.5px] text-[#6E6E77] dark:text-[#A1A1AA]">
                {items.length === 0
                  ? 'Ajoutez vos premiers articles pour suivre vos quantités et vos seuils.'
                  : 'Essayez un autre mot ou changez de filtre.'}
              </p>
              {items.length === 0 && (
                <button
                  type="button"
                  onClick={() => openCreateModal()}
                  className="nb-btn-accent mt-4 inline-flex h-9 items-center gap-1.5 rounded-md px-3.5 text-[12px] font-semibold"
                >
                  <Plus className="h-4 w-4" />
                  <span>Ajouter mon premier article</span>
                </button>
              )}
            </div>
          ) : (
            <>
              {/* Mobile compact tactile cards */}
              <div className="divide-y divide-black/[0.05] dark:divide-white/[0.06] sm:hidden">
                {filteredItems.map((item) => {
                  const status = getStockStatus(item);
                  const totalVal = item.quantity * item.unitPrice;
                  return (
                    <div key={item.id} className="space-y-2 p-3">
                      <div className="flex items-start justify-between gap-2.5">
                        <div className="flex min-w-0 flex-1 items-center gap-2.5">
                          {item.imageDataUrl ? (
                            <button
                              type="button"
                              onClick={() => setPreviewItem(item)}
                              className="h-10 w-10 shrink-0 overflow-hidden rounded-md border border-black/[0.08] bg-[#F7F7F9] dark:border-white/[0.09] dark:bg-[#18181D]"
                              aria-label={`Voir l’image de ${item.name}`}
                            >
                              <img
                                src={item.imageDataUrl}
                                alt={item.name}
                                className="h-full w-full object-cover"
                              />
                            </button>
                          ) : (
                            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-black/[0.07] bg-[#F7F7F9] text-[#8E8E96] dark:border-white/[0.08] dark:bg-[#18181D] dark:text-[#71717A]">
                              <Package className="h-4 w-4" strokeWidth={1.6} />
                            </div>
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-[13px] font-semibold text-[#111113] dark:text-[#F4F4F5]">
                              {item.name}
                            </div>
                            <div className="truncate text-[11px] text-[#6E6E77] dark:text-[#A1A1AA]">
                              {[
                                item.sku,
                                item.category,
                                (item.taxRate || 0) > 0 ? `Impôt ${item.taxRate}%` : '',
                                item.supplier,
                              ]
                                .filter(Boolean)
                                .join(' · ') || '-'}
                            </div>
                          </div>
                        </div>
                        <div className="shrink-0 text-right">
                          <div className="font-mono text-[13px] font-bold tabular-nums text-[#111113] dark:text-[#F4F4F5]">
                            {item.quantity.toLocaleString('fr-FR')} {item.unit}
                          </div>
                          {status === 'out' ? (
                            <span className="nb-stock-alert-badge mt-0.5 inline-flex items-center gap-1 rounded border border-[#DC2626]/25 bg-[#FFF1F2] px-1.5 py-0.5 text-[10px] font-semibold text-[#DC2626] dark:border-[#FB7185]/30 dark:bg-[#4C0519]/40 dark:text-[#FB7185]">
                              <AlertTriangle className="nb-stock-alert-icon h-3 w-3 shrink-0" />
                              Rupture
                            </span>
                          ) : status === 'low' ? (
                            <span className="nb-stock-alert-badge mt-0.5 inline-flex items-center gap-1 rounded border border-[#D97706]/30 bg-[#FEF3C7]/85 px-1.5 py-0.5 text-[10px] font-semibold text-[#B45309] dark:border-[#FBBF24]/30 dark:bg-[#451A03]/45 dark:text-[#FBBF24]">
                              <AlertTriangle className="nb-stock-alert-icon h-3 w-3 shrink-0" />
                              Stock bas
                            </span>
                          ) : (
                            <span className="font-mono text-[10.5px] text-[#8E8E96] tabular-nums">
                              {formatCurrency(totalVal, currency)}
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openMovementModal(item, 'in')}
                          className="inline-flex h-8 flex-1 items-center justify-center gap-1 rounded bg-[#E7F4ED] text-[11px] font-semibold text-[#047857] dark:bg-[#13221C] dark:text-[#34D399]"
                        >
                          <ArrowDownLeft className="h-3.5 w-3.5" />
                          Entrée
                        </button>
                        <button
                          type="button"
                          onClick={() => openMovementModal(item, 'out')}
                          className="inline-flex h-8 flex-1 items-center justify-center gap-1 rounded bg-[#FEF3C7] text-[11px] font-semibold text-[#92400E] dark:bg-[#2B2110] dark:text-[#FCD34D]"
                        >
                          <ArrowUpRight className="h-3.5 w-3.5" />
                          Sortie
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditModal(item)}
                          aria-label="Modifier"
                          className="flex h-8 w-8 items-center justify-center rounded bg-[#F2F2F5] text-[#52525B] dark:bg-[#22222A] dark:text-[#A1A1AA]"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(item)}
                          aria-label="Supprimer"
                          className="flex h-8 w-8 items-center justify-center rounded bg-[#FFF1F2] text-[#DC2626] dark:bg-[#4C0519]/40 dark:text-[#FB7185]"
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
                <table className="w-full min-w-[740px] border-collapse text-left text-[12px]">
                  <thead>
                    <tr className="border-b border-black/[0.06] bg-[#FAFAFC] text-[11px] font-semibold text-[#6E6E77] dark:border-white/[0.06] dark:bg-[#19191E] dark:text-[#A1A1AA]">
                      <th className="px-3 py-2">Article</th>
                      <th className="px-3 py-2">Catégorie</th>
                      <th className="px-3 py-2 text-right">Quantité</th>
                      <th className="px-3 py-2 text-right">Prix / Impôt</th>
                      <th className="px-3 py-2 text-right">Valeur HT</th>
                      <th className="px-3 py-2">État</th>
                      <th className="px-3 py-2 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
                    {filteredItems.map((item) => {
                      const status = getStockStatus(item);
                      const totalVal = item.quantity * item.unitPrice;
                      const taxPct = Number(item.taxRate) || 0;
                      const priceTtc = item.unitPrice * (1 + taxPct / 100);
                      return (
                        <tr
                          key={item.id}
                          className="transition-colors hover:bg-[#FAFAFC] dark:hover:bg-[#1A1A20]"
                        >
                          <td className="px-3 py-2">
                            <div className="flex items-center gap-2.5">
                              {item.imageDataUrl ? (
                                <button
                                  type="button"
                                  onClick={() => setPreviewItem(item)}
                                  className="h-9 w-9 shrink-0 overflow-hidden rounded-md border border-black/[0.08] bg-[#F7F7F9] dark:border-white/[0.09] dark:bg-[#18181D]"
                                  aria-label={`Agrandir l’image de ${item.name}`}
                                >
                                  <img
                                    src={item.imageDataUrl}
                                    alt={item.name}
                                    className="h-full w-full object-cover"
                                  />
                                </button>
                              ) : (
                                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-black/[0.07] bg-[#F7F7F9] text-[#8E8E96] dark:border-white/[0.08] dark:bg-[#18181D] dark:text-[#71717A]">
                                  <Package className="h-4 w-4" strokeWidth={1.6} />
                                </div>
                              )}
                              <div className="min-w-0">
                                <div className="font-semibold text-[#111113] dark:text-[#F4F4F5]">
                                  {item.name}
                                </div>
                                <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10.5px] text-[#6E6E77] dark:text-[#A1A1AA]">
                                  {item.sku && <span className="font-mono">{item.sku}</span>}
                                  {item.sku && (item.supplier || item.location) && (
                                    <span aria-hidden="true">·</span>
                                  )}
                                  {item.supplier && <span>{item.supplier}</span>}
                                  {item.location && (
                                    <>
                                      {item.supplier && <span aria-hidden="true">·</span>}
                                      <span>{item.location}</span>
                                    </>
                                  )}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="px-3 py-2 text-[#52525B] dark:text-[#D4D4D8]">
                            {item.category}
                          </td>
                          <td className="px-3 py-2 text-right font-mono font-semibold text-[#111113] tabular-nums dark:text-[#F4F4F5]">
                            {item.quantity.toLocaleString('fr-FR')} {item.unit}
                            {item.minThreshold > 0 && (
                              <div className="text-[10px] font-normal text-[#8E8E96]">
                                min. {item.minThreshold}
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-2 text-right font-mono text-[#52525B] tabular-nums dark:text-[#D4D4D8]">
                            <div>{formatCurrency(item.unitPrice, currency)}</div>
                            {taxPct > 0 && (
                              <div className="text-[10px] text-[#8E8E96] dark:text-[#71717A]">
                                Impôt {taxPct}% · TTC {formatCurrency(priceTtc, currency)}
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-2 text-right font-mono font-semibold text-[#111113] tabular-nums dark:text-[#F4F4F5]">
                            {formatCurrency(totalVal, currency)}
                          </td>
                          <td className="px-3 py-2">
                            {status === 'out' ? (
                              <span className="nb-stock-alert-badge inline-flex items-center gap-1 rounded border border-[#DC2626]/25 bg-[#FFF1F2] px-2 py-0.5 text-[11px] font-semibold text-[#DC2626] dark:border-[#FB7185]/30 dark:bg-[#4C0519]/40 dark:text-[#FB7185]">
                                <AlertTriangle className="nb-stock-alert-icon h-3.5 w-3.5 shrink-0" />
                                Rupture
                              </span>
                            ) : status === 'low' ? (
                              <span className="nb-stock-alert-badge inline-flex items-center gap-1 rounded border border-[#D97706]/30 bg-[#FEF3C7]/85 px-2 py-0.5 text-[11px] font-semibold text-[#B45309] dark:border-[#FBBF24]/30 dark:bg-[#451A03]/45 dark:text-[#FBBF24]">
                                <AlertTriangle className="nb-stock-alert-icon h-3.5 w-3.5 shrink-0" />
                                Stock bas
                              </span>
                            ) : (
                              <span className="text-[11px] font-semibold text-[#047857] dark:text-[#34D399]">
                                Disponible
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-2">
                            <div className="flex items-center justify-end gap-1">
                              <button
                                type="button"
                                onClick={() => openMovementModal(item, 'in')}
                                title="Entrée de stock"
                                className="flex h-7 w-7 items-center justify-center rounded text-[#047857] hover:bg-[#E7F4ED] dark:text-[#34D399] dark:hover:bg-[#13221C]"
                              >
                                <ArrowDownLeft className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => openMovementModal(item, 'out')}
                                title="Sortie de stock"
                                className="flex h-7 w-7 items-center justify-center rounded text-[#D97706] hover:bg-[#FEF3C7] dark:text-[#FBBF24] dark:hover:bg-[#2B2110]"
                              >
                                <ArrowUpRight className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => openMovementModal(item, 'adjustment')}
                                title="Ajustement inventaire"
                                className="flex h-7 w-7 items-center justify-center rounded text-[#52525B] hover:bg-[#F2F2F5] dark:text-[#A1A1AA] dark:hover:bg-[#22222A]"
                              >
                                <SlidersHorizontal className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => openEditModal(item)}
                                title="Modifier"
                                className="flex h-7 w-7 items-center justify-center rounded text-[#52525B] hover:bg-[#F2F2F5] dark:text-[#A1A1AA] dark:hover:bg-[#22222A]"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteTarget(item)}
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
      ) : subTab === 'mouvements' ? (
        <div className="overflow-hidden rounded-md border border-black/[0.06] bg-white dark:border-white/[0.06] dark:bg-[#141418]">
          {loading && movements.length === 0 ? (
            <WireframeRegion label="Chargement des mouvements">
              <TableWireframe rows={6} cols={5} />
            </WireframeRegion>
          ) : movements.length === 0 ? (
            <div className="flex flex-col items-center justify-center px-4 py-8 text-center">
              <Package className="h-7 w-7 text-[#8E8E96]" />
              <p className="mt-2.5 text-[13px] font-medium text-[#111113] dark:text-[#F4F4F5]">
                Pas encore de mouvement
              </p>
              <p className="mt-1 text-[11.5px] text-[#6E6E77] dark:text-[#A1A1AA]">
                Vos entrées, sorties et ajustements s’afficheront ici.
              </p>
            </div>
          ) : (
            <>
              {/* Mobile compact cards */}
              <div className="divide-y divide-black/[0.05] dark:divide-white/[0.06] sm:hidden">
                {movements.map((mov) => (
                  <div key={mov.id} className="flex items-center justify-between gap-3 p-3">
                    <div className="min-w-0">
                      <div className="truncate text-[12.5px] font-semibold text-[#111113] dark:text-[#F4F4F5]">
                        {mov.itemName}
                      </div>
                      <div className="truncate text-[11px] text-[#6E6E77] dark:text-[#A1A1AA]">
                        {mov.reason || '-'}
                      </div>
                      <div className="mt-0.5 font-mono text-[10.5px] text-[#8E8E96]">
                        {new Date(mov.createdAt).toLocaleString('fr-FR', {
                          day: '2-digit',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}{' '}
                        · {mov.previousQty} → {mov.newQty}
                      </div>
                    </div>
                    <div
                      className={`shrink-0 font-mono text-[13px] font-bold tabular-nums ${
                        mov.type === 'in'
                          ? 'text-[#047857] dark:text-[#34D399]'
                          : mov.type === 'out'
                            ? 'text-[#D97706] dark:text-[#FBBF24]'
                            : 'text-[#2563EB] dark:text-[#60A5FA]'
                      }`}
                    >
                      {mov.type === 'in' ? '+' : mov.type === 'out' ? '−' : '='}
                      {mov.quantity}
                    </div>
                  </div>
                ))}
              </div>

              {/* Desktop table */}
              <div className="hidden overflow-x-auto sm:block">
                <table className="w-full min-w-[640px] border-collapse text-left text-[12px]">
                  <thead>
                    <tr className="border-b border-black/[0.06] bg-[#FAFAFC] text-[11px] font-semibold text-[#6E6E77] dark:border-white/[0.06] dark:bg-[#19191E] dark:text-[#A1A1AA]">
                      <th className="px-3 py-2">Date</th>
                      <th className="px-3 py-2">Article</th>
                      <th className="px-3 py-2">Type</th>
                      <th className="px-3 py-2 text-right">Variation</th>
                      <th className="px-3 py-2 text-right">Nouveau solde</th>
                      <th className="px-3 py-2">Motif</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
                    {movements.map((mov) => (
                      <tr key={mov.id} className="transition-colors hover:bg-[#FAFAFC] dark:hover:bg-[#1A1A20]">
                        <td className="px-3 py-2 font-mono text-[11px] text-[#6E6E77] tabular-nums dark:text-[#A1A1AA]">
                          {new Date(mov.createdAt).toLocaleString('fr-FR', {
                            day: '2-digit',
                            month: 'short',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </td>
                        <td className="px-3 py-2 font-semibold text-[#111113] dark:text-[#F4F4F5]">
                          {mov.itemName}
                        </td>
                        <td className="px-3 py-2">
                          <span
                            className={`text-[11px] font-semibold ${
                              mov.type === 'in'
                                ? 'text-[#047857] dark:text-[#34D399]'
                                : mov.type === 'out'
                                  ? 'text-[#D97706] dark:text-[#FBBF24]'
                                  : 'text-[#2563EB] dark:text-[#60A5FA]'
                            }`}
                          >
                            {mov.type === 'in'
                              ? 'Entrée'
                              : mov.type === 'out'
                                ? 'Sortie'
                                : 'Ajustement'}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-right font-mono font-semibold tabular-nums text-[#111113] dark:text-[#F4F4F5]">
                          {mov.type === 'in' ? '+' : mov.type === 'out' ? '-' : '='}
                          {mov.quantity}
                        </td>
                        <td className="px-3 py-2 text-right font-mono text-[#52525B] tabular-nums dark:text-[#D4D4D8]">
                          {mov.previousQty} → {mov.newQty}
                        </td>
                        <td className="px-3 py-2 text-[#6E6E77] dark:text-[#A1A1AA]">
                          {mov.reason || '-'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      ) : subTab === 'clients' ? (
        <StockClientsPanel
          clients={clients}
          invoices={invoices}
          currency={currency}
          onChanged={loadData}
          onNotify={onNotify}
        />
      ) : subTab === 'fournisseurs' ? (
        <StockSuppliersPanel
          suppliers={suppliers}
          items={items}
          invoices={invoices}
          currency={currency}
          onChanged={loadData}
          onNotify={onNotify}
        />
      ) : subTab === 'factures' ? (
        <StockInvoicesPanel
          invoices={invoices}
          items={items}
          suppliers={suppliers}
          clients={clients}
          wallets={wallets}
          company={company}
          currency={currency}
          loading={loading}
          onChanged={loadData}
          onRecordFinanceEntry={onRecordFinanceEntry}
          onNotify={onNotify}
          createTriggerNonce={
            triggerAction?.type === 'new-invoice' ? triggerAction.nonce : undefined
          }
        />
      ) : (
        <StockCompanyPanel
          company={company}
          onSaved={(next) => setCompany(next)}
          onRestored={loadData}
          onNotify={onNotify}
        />
      )}

      {/* Create / Edit Item Modal */}
      <BottomSheetModal
        open={itemModalOpen}
        onClose={() => setItemModalOpen(false)}
        title={editingItem ? 'Modifier l’article' : 'Nouvel article de stock'}
      >
        <form onSubmit={(e) => void handleSaveItem(e)} className="space-y-3.5" noValidate>
          {/* Image Upload Section */}
          <div className="flex items-center gap-3.5 rounded-md border border-black/[0.07] bg-[#F7F7F9] p-3 dark:border-white/[0.08] dark:bg-[#18181D]">
            {formImageDataUrl ? (
              <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-md border border-black/[0.08] bg-white dark:border-white/[0.09] dark:bg-[#121216]">
                <img
                  src={formImageDataUrl}
                  alt={formName || 'Aperçu de l’article'}
                  className="h-full w-full object-cover"
                />
              </div>
            ) : (
              <button
                type="button"
                onClick={() => itemImageInputRef.current?.click()}
                className="flex h-16 w-16 shrink-0 items-center justify-center rounded-md border border-dashed border-black/[0.14] bg-white text-[#8E8E96] transition-colors hover:text-[#111113] dark:border-white/[0.16] dark:bg-[#121216] dark:text-[#71717A] dark:hover:text-[#F4F4F5]"
                aria-label="Ajouter une image"
              >
                <ImagePlus className="h-5 w-5" strokeWidth={1.6} />
              </button>
            )}
            <div className="min-w-0 flex-1">
              <div className="text-[12px] font-semibold text-[#111113] dark:text-[#F4F4F5]">
                Image de l’article
              </div>
              <p className="mt-0.5 text-[10.5px] text-[#6E6E77] dark:text-[#A1A1AA]">
                Photo produit PNG, JPG ou WebP (redimensionnée automatiquement).
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <input
                  ref={itemImageInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(e) => void handleArticleImageChange(e)}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => itemImageInputRef.current?.click()}
                  className="inline-flex h-8 items-center gap-1.5 rounded-md border border-black/[0.08] bg-white px-2.5 text-[11px] font-semibold text-[#111113] transition-colors hover:bg-[#FAFAFC] dark:border-white/[0.09] dark:bg-[#121216] dark:text-[#F4F4F5] dark:hover:bg-[#1E1E24]"
                >
                  <Upload className="h-3.5 w-3.5" strokeWidth={1.75} />
                  <span>{formImageDataUrl ? 'Changer' : 'Choisir une image'}</span>
                </button>
                {formImageDataUrl && (
                  <button
                    type="button"
                    onClick={() => setFormImageDataUrl('')}
                    className="inline-flex h-8 items-center gap-1 rounded-md border border-black/[0.08] bg-white px-2.5 text-[11px] font-medium text-[#DC2626] transition-colors hover:bg-[#FFF1F2] dark:border-white/[0.09] dark:bg-[#121216] dark:text-[#FB7185] dark:hover:bg-[#4C0519]/30"
                  >
                    <X className="h-3.5 w-3.5" strokeWidth={1.75} />
                    <span>Retirer</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
                Nom de l’article *
              </label>
              <input
                type="text"
                required
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                placeholder="Ex. Cartouche d’encre noire"
                className="h-10 w-full rounded-md bg-[#F2F2F5] px-3 text-[13px] text-[#111113] focus:outline-none focus:ring-2 focus:ring-[#111113] dark:bg-[#1E1E24] dark:text-[#F4F4F5]"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
                Code article
              </label>
              <input
                type="text"
                value={formSku}
                onChange={(e) => setFormSku(e.target.value)}
                placeholder="ART-001"
                className="h-10 w-full rounded-md bg-[#F2F2F5] px-3 font-mono text-[12.5px] uppercase text-[#111113] focus:outline-none dark:bg-[#1E1E24] dark:text-[#F4F4F5]"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
                Catégorie
              </label>
              <input
                list="stock-categories-list"
                value={formCategory}
                onChange={(e) => setFormCategory(e.target.value)}
                className="h-10 w-full rounded-md bg-[#F2F2F5] px-3 text-[12.5px] text-[#111113] focus:outline-none dark:bg-[#1E1E24] dark:text-[#F4F4F5]"
              />
              <datalist id="stock-categories-list">
                {DEFAULT_CATEGORIES.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
                Unité
              </label>
              <input
                list="stock-units-list"
                value={formUnit}
                onChange={(e) => setFormUnit(e.target.value)}
                className="h-10 w-full rounded-md bg-[#F2F2F5] px-3 text-[12.5px] text-[#111113] focus:outline-none dark:bg-[#1E1E24] dark:text-[#F4F4F5]"
              />
              <datalist id="stock-units-list">
                {DEFAULT_UNITS.map((u) => (
                  <option key={u} value={u} />
                ))}
              </datalist>
            </div>
          </div>

          <div className={`grid gap-3 ${editingItem ? 'grid-cols-3' : 'grid-cols-2 sm:grid-cols-4'}`}>
            {!editingItem && (
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
                  Stock initial
                </label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={formQty}
                  onChange={(e) => setFormQty(e.target.value)}
                  className="h-10 w-full rounded-md bg-[#F2F2F5] px-3 font-mono text-[13px] text-[#111113] tabular-nums focus:outline-none dark:bg-[#1E1E24] dark:text-[#F4F4F5]"
                />
              </div>
            )}
            <div>
              <label className="mb-1 block text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
                Seuil d’alerte
              </label>
              <input
                type="number"
                step="any"
                min="0"
                value={formThreshold}
                onChange={(e) => setFormThreshold(e.target.value)}
                className="h-10 w-full rounded-md bg-[#F2F2F5] px-3 font-mono text-[13px] text-[#111113] tabular-nums focus:outline-none dark:bg-[#1E1E24] dark:text-[#F4F4F5]"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
                Prix unitaire HT
              </label>
              <input
                type="number"
                step="any"
                min="0"
                value={formPrice}
                onChange={(e) => setFormPrice(e.target.value)}
                className="h-10 w-full rounded-md bg-[#F2F2F5] px-3 font-mono text-[13px] text-[#111113] tabular-nums focus:outline-none dark:bg-[#1E1E24] dark:text-[#F4F4F5]"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
                Impôt / TVA (%)
              </label>
              <input
                type="number"
                step="any"
                min="0"
                max="100"
                value={formTaxRate}
                onChange={(e) => setFormTaxRate(e.target.value)}
                placeholder="0"
                className="h-10 w-full rounded-md bg-[#F2F2F5] px-3 font-mono text-[13px] text-[#111113] tabular-nums focus:outline-none dark:bg-[#1E1E24] dark:text-[#F4F4F5]"
              />
            </div>
          </div>

          {/* Tax Presets & Live TTC Preview */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-black/[0.07] bg-[#F7F7F9] px-3 py-2 dark:border-white/[0.08] dark:bg-[#18181D]">
            <div className="flex flex-wrap items-center gap-1">
              <span className="mr-1 text-[10.5px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
                Taux rapides :
              </span>
              {TAX_RATE_PRESETS.map((rate) => {
                const active = (Number(formTaxRate.replace(',', '.')) || 0) === rate;
                return (
                  <button
                    key={rate}
                    type="button"
                    onClick={() => setFormTaxRate(String(rate))}
                    className={`h-6 rounded px-2 font-mono text-[10.5px] font-semibold transition-colors ${
                      active
                        ? 'nb-btn-accent'
                        : 'border border-black/[0.08] bg-white text-[#52525B] hover:text-[#111113] dark:border-white/[0.09] dark:bg-[#121216] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]'
                    }`}
                  >
                    {rate}%
                  </button>
                );
              })}
            </div>
            <div className="font-mono text-[11px] font-semibold text-[#111113] tabular-nums dark:text-[#F4F4F5]">
              Prix TTC :{' '}
              {formatCurrency(
                (Number(formPrice.replace(',', '.')) || 0) *
                  (1 + (Number(formTaxRate.replace(',', '.')) || 0) / 100),
                currency
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
                Fournisseur
              </label>
              <input
                type="text"
                list="stock-suppliers-list"
                value={formSupplier}
                onChange={(e) => setFormSupplier(e.target.value)}
                placeholder="Choisir ou saisir un fournisseur"
                className="h-10 w-full rounded-md bg-[#F2F2F5] px-3 text-[12.5px] text-[#111113] focus:outline-none dark:bg-[#1E1E24] dark:text-[#F4F4F5]"
              />
              <datalist id="stock-suppliers-list">
                {suppliers.map((s) => (
                  <option key={s.id} value={s.name} />
                ))}
              </datalist>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
                Emplacement
              </label>
              <input
                type="text"
                value={formLocation}
                onChange={(e) => setFormLocation(e.target.value)}
                placeholder="Ex. Entrepôt A · Rayon 2"
                className="h-10 w-full rounded-md bg-[#F2F2F5] px-3 text-[12.5px] text-[#111113] focus:outline-none dark:bg-[#1E1E24] dark:text-[#F4F4F5]"
              />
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
              onClick={() => setItemModalOpen(false)}
              className="h-10 rounded-md px-3.5 text-[12px] font-medium text-[#6E6E77] hover:bg-[#F2F2F5] dark:text-[#A1A1AA] dark:hover:bg-[#1E1E24]"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={savingItem}
              className="nb-btn-accent h-10 rounded-md px-4 text-[12.5px] font-semibold disabled:opacity-50"
            >
              {savingItem ? 'Enregistrement…' : editingItem ? 'Mettre à jour' : 'Ajouter'}
            </button>
          </div>
        </form>
      </BottomSheetModal>

      {/* Stock Movement Modal */}
      <BottomSheetModal
        open={Boolean(movTarget)}
        onClose={() => setMovTarget(null)}
        title={movTarget ? `Mouvement · ${movTarget.name}` : 'Mouvement'}
      >
        {movTarget && (
          <form onSubmit={(e) => void handleSaveMovement(e)} className="space-y-3.5" noValidate>
            <div className="rounded-md bg-[#F5F5F8] px-3.5 py-2.5 text-[12px] text-[#52525B] dark:bg-[#1E1E24] dark:text-[#D4D4D8]">
              Stock actuel :{' '}
              <strong className="font-mono text-[#111113] tabular-nums dark:text-[#F4F4F5]">
                {movTarget.quantity} {movTarget.unit}
              </strong>
            </div>

            <div className="grid grid-cols-3 gap-1 rounded-md bg-[#F2F2F5] p-1 dark:bg-[#1E1E24]">
              {(
                [
                  ['in', 'Entrée'],
                  ['out', 'Sortie'],
                  ['adjustment', 'Ajustement'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setMovType(id);
                    setMovQty(id === 'adjustment' ? String(movTarget.quantity) : '1');
                  }}
                  className={`h-9 rounded text-[12px] font-semibold transition-colors ${
                    movType === id
                      ? 'bg-white text-[#111113] shadow-sm dark:bg-[#2A2A34] dark:text-[#F4F4F5]'
                      : 'text-[#6E6E77] dark:text-[#A1A1AA]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
                {movType === 'adjustment' ? 'Nouvelle quantité réelle' : 'Quantité'}
              </label>
              <input
                type="number"
                step="any"
                min="0"
                required
                value={movQty}
                onChange={(e) => setMovQty(e.target.value)}
                className="h-11 w-full rounded-md bg-[#F2F2F5] px-3 font-mono text-[14px] font-semibold text-[#111113] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#111113] dark:bg-[#1E1E24] dark:text-[#F4F4F5]"
              />
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
                Motif / commentaire
              </label>
              <input
                type="text"
                value={movReason}
                onChange={(e) => setMovReason(e.target.value)}
                placeholder="Ex. Réapprovisionnement, vente, inventaire…"
                className="h-10 w-full rounded-md bg-[#F2F2F5] px-3 text-[12.5px] text-[#111113] focus:outline-none dark:bg-[#1E1E24] dark:text-[#F4F4F5]"
              />
            </div>

            {movError && (
              <p className="rounded-md bg-[#FFF1F2] px-3 py-2 text-[11.5px] font-medium text-[#BE123C] dark:bg-[#4C0519]/40 dark:text-[#FDA4AF]">
                {movError}
              </p>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setMovTarget(null)}
                className="h-10 rounded-md px-3.5 text-[12px] font-medium text-[#6E6E77] hover:bg-[#F2F2F5] dark:text-[#A1A1AA] dark:hover:bg-[#1E1E24]"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={savingMov}
                className="nb-btn-accent h-10 rounded-md px-4 text-[12.5px] font-semibold disabled:opacity-50"
              >
                {savingMov ? 'Validation…' : 'Valider le mouvement'}
              </button>
            </div>
          </form>
        )}
      </BottomSheetModal>

      {/* Delete Confirmation Modal */}
      <BottomSheetModal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Supprimer cet article ?"
      >
        {deleteTarget && (
          <div className="space-y-4">
            <p className="text-[12.5px] text-[#52525B] dark:text-[#A1A1AA]">
              L’article <strong className="text-[#111113] dark:text-[#F4F4F5]">{deleteTarget.name}</strong>{' '}
              et son historique de mouvements seront supprimés définitivement.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="h-10 rounded-md px-3.5 text-[12px] font-medium text-[#6E6E77] hover:bg-[#F2F2F5] dark:text-[#A1A1AA] dark:hover:bg-[#1E1E24]"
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

      {/* Image Preview Modal */}
      <BottomSheetModal
        open={Boolean(previewItem)}
        onClose={() => setPreviewItem(null)}
        title={previewItem?.name || 'Aperçu'}
      >
        {previewItem?.imageDataUrl && (
          <div className="space-y-3">
            <div className="overflow-hidden rounded-md border border-black/[0.08] bg-[#F7F7F9] dark:border-white/[0.09] dark:bg-[#18181D]">
              <img
                src={previewItem.imageDataUrl}
                alt={previewItem.name}
                className="mx-auto max-h-72 w-full object-contain"
              />
            </div>
            <div className="flex items-center justify-between text-[12px] text-[#6E6E77] dark:text-[#A1A1AA]">
              <span>
                {[previewItem.sku, previewItem.category].filter(Boolean).join(' · ') || 'Article'}
              </span>
              <span className="font-mono font-semibold text-[#111113] tabular-nums dark:text-[#F4F4F5]">
                {formatCurrency(previewItem.unitPrice, currency)}
                {(previewItem.taxRate || 0) > 0 ? ` · Impôt ${previewItem.taxRate}%` : ''}
              </span>
            </div>
          </div>
        )}
      </BottomSheetModal>

      {/* Barcode / QR Scanner Modal */}
      <StockScannerModal
        open={scannerOpen}
        items={items}
        onClose={() => setScannerOpen(false)}
        onMovementDone={loadData}
        onCreateWithSku={(sku) => openCreateModal(sku)}
        onNotify={onNotify}
      />
    </div>
  );
}
