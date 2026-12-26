import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowLeftRight,
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  CloudUpload,
  FileSpreadsheet,
  FileText,
  Lock,
  Package,
  RefreshCw,
  Search,
  Truck,
  Users,
  XCircle,
} from 'lucide-react';
import {
  AgencyStockPolicy,
  AgencyStockSnapshot,
  fetchAgencyStockData,
  recordAgencyStockMovement,
} from '../services/agenciesClient';
import {
  INVOICE_TYPE_LABELS,
  StockClient,
  StockCompanyProfile,
  StockInvoice,
  StockItem,
  StockMovement,
  StockMovementType,
  StockSupplier,
  computeStockSummary,
} from '../services/stockClient';
import { CurrencyCode } from '../types/expense';
import { formatCurrency } from '../utils/format';
import {
  AgencyDriveFolder,
  AgencyDriveStockSnapshot,
  isAuthExpiredError,
  loadAgencyStockSnapshot,
  saveAgencyStockSnapshot,
} from '../utils/googleDriveAgency';
import { navigateToApp } from './AppSwitcher';
import { BottomSheetModal } from './BottomSheetModal';
import { SelectField } from './SelectField';
import { ListCardWireframe, WireframeBlock, WireframeRegion } from './Wireframe';

interface AgencyStockSectionProps {
  agency: AgencyDriveFolder;
  accessToken: string | null;
  authExpired: boolean;
  currentUserEmail: string;
  canWrite: boolean;
  currency: CurrencyCode;
  onNotify: (msg: string) => void;
  onAuthExpired?: () => void;
  onSummaryChange?: (info: {
    enabled: boolean;
    totalItems: number;
    totalValue: number;
    alertsCount: number;
    mode: 'read' | 'write';
  }) => void;
}

type StockSubTab = 'inventory' | 'movements' | 'partners';
type InventoryStatusFilter = 'all' | 'alerts' | 'out';

function escapeCsvCell(value: string | number): string {
  const raw = String(value ?? '');
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

function formatDateTimeFr(value: number | string): string {
  const d = typeof value === 'number' ? new Date(value) : new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('fr-FR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

function hasSnapshotData(snap: AgencyStockSnapshot | null): boolean {
  if (!snap) return false;
  return (
    snap.items.length > 0 ||
    snap.movements.length > 0 ||
    snap.invoices.length > 0 ||
    snap.suppliers.length > 0 ||
    snap.clients.length > 0
  );
}

export function AgencyStockSection({
  agency,
  accessToken,
  authExpired,
  currentUserEmail,
  canWrite,
  currency,
  onNotify,
  onAuthExpired,
  onSummaryChange,
}: AgencyStockSectionProps) {
  const agencyId = agency.manifest.id || agency.folderId;

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [publishingDrive, setPublishingDrive] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [accessRevoked, setAccessRevoked] = useState(false);
  const [source, setSource] = useState<'server' | 'local' | 'drive' | 'empty'>('empty');
  const [driveMeta, setDriveMeta] = useState<{ exportedAt: string; exportedBy: string } | null>(
    null
  );
  const [policy, setPolicy] = useState<AgencyStockPolicy>({
    stockAccessEnabled: true,
    stockAccessMode: 'write',
    stockWorkspaceId: '',
  });
  const [snapshot, setSnapshot] = useState<AgencyStockSnapshot | null>(null);

  const [subTab, setSubTab] = useState<StockSubTab>('inventory');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<InventoryStatusFilter>('all');

  // Movement modal state
  const [movementItem, setMovementItem] = useState<StockItem | null>(null);
  const [mvType, setMvType] = useState<StockMovementType>('in');
  const [mvQty, setMvQty] = useState('1');
  const [mvReason, setMvReason] = useState('');
  const [mvError, setMvError] = useState<string | null>(null);
  const [savingMovement, setSavingMovement] = useState(false);

  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const loadStock = useCallback(
    async (silent = false) => {
      if (silent) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError(null);

      try {
        const res = await fetchAgencyStockData(agencyId, agencyId);
        if (!mountedRef.current) return;

        setPolicy(res.policy);
        if (res.accessRevoked) {
          setAccessRevoked(true);
          setSnapshot(null);
          setSource('server');
          setDriveMeta(null);
          onSummaryChange?.({
            enabled: false,
            totalItems: 0,
            totalValue: 0,
            alertsCount: 0,
            mode: res.policy.stockAccessMode,
          });
          return;
        }

        setAccessRevoked(false);
        let activeSnapshot = res.stock;
        let activeSource: 'server' | 'local' | 'drive' | 'empty' = res.source;
        let nextDriveMeta: { exportedAt: string; exportedBy: string } | null = null;

        if (!hasSnapshotData(activeSnapshot) && accessToken && !authExpired) {
          try {
            const driveSnap = await loadAgencyStockSnapshot(accessToken, agency.folderId);
            if (!mountedRef.current) return;
            if (driveSnap && driveSnap.items.length > 0) {
              const items = driveSnap.items as unknown as StockItem[];
              activeSnapshot = {
                workspaceId: driveSnap.workspaceId || res.policy.stockWorkspaceId || agencyId,
                summary: computeStockSummary(items),
                items,
                movements: (driveSnap.movements || []) as unknown as StockMovement[],
                suppliers: (driveSnap.suppliers || []) as unknown as StockSupplier[],
                clients: (driveSnap.clients || []) as unknown as StockClient[],
                invoices: (driveSnap.invoices || []) as unknown as StockInvoice[],
                company: (driveSnap.company || null) as unknown as StockCompanyProfile | null,
              };
              activeSource = 'drive';
              nextDriveMeta = {
                exportedAt: driveSnap.exportedAt,
                exportedBy: driveSnap.exportedBy,
              };
            }
          } catch (driveErr) {
            if (isAuthExpiredError(driveErr)) {
              onAuthExpired?.();
            }
          }
        }

        setSnapshot(activeSnapshot);
        setSource(activeSource);
        setDriveMeta(nextDriveMeta);

        const summary = activeSnapshot?.summary || computeStockSummary([]);
        onSummaryChange?.({
          enabled: true,
          totalItems: summary.totalItems,
          totalValue: summary.totalValue,
          alertsCount: summary.lowStockCount + summary.outOfStockCount,
          mode: res.policy.stockAccessMode,
        });
      } catch (err) {
        if (!mountedRef.current) return;
        setError(
          err instanceof Error && err.message
            ? err.message
            : 'Impossible de charger les données de Gestion de Stock.'
        );
      } finally {
        if (mountedRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [agencyId, agency.folderId, accessToken, authExpired, onAuthExpired, onSummaryChange]
  );

  useEffect(() => {
    void loadStock(false);
  }, [loadStock]);

  const summary = useMemo(
    () => snapshot?.summary || computeStockSummary(snapshot?.items || []),
    [snapshot]
  );

  const filteredItems = useMemo(() => {
    const items = snapshot?.items || [];
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (statusFilter === 'out' && item.quantity > 0) return false;
      if (
        statusFilter === 'alerts' &&
        !(item.quantity <= 0 || (item.minThreshold > 0 && item.quantity <= item.minThreshold))
      ) {
        return false;
      }
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.sku.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.supplier.toLowerCase().includes(q) ||
        item.location.toLowerCase().includes(q)
      );
    });
  }, [snapshot?.items, searchQuery, statusFilter]);

  const filteredMovements = useMemo(() => {
    const list = snapshot?.movements || [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (m) =>
        m.itemName.toLowerCase().includes(q) ||
        m.reason.toLowerCase().includes(q)
    );
  }, [snapshot?.movements, searchQuery]);

  const canModifyStock =
    canWrite &&
    !accessRevoked &&
    policy.stockAccessEnabled &&
    policy.stockAccessMode === 'write' &&
    source !== 'drive';

  const handlePublishToDrive = async () => {
    if (!accessToken || authExpired || !snapshot) return;
    setPublishingDrive(true);
    setError(null);
    try {
      const compactItems = snapshot.items.map((item) => ({
        ...item,
        imageDataUrl:
          item.imageDataUrl && item.imageDataUrl.length <= 120_000 ? item.imageDataUrl : undefined,
      }));
      const payload: AgencyDriveStockSnapshot = {
        version: 1,
        agencyId,
        workspaceId: snapshot.workspaceId,
        currency,
        exportedAt: new Date().toISOString(),
        exportedBy: currentUserEmail || agency.manifest.ownerEmail || 'Membre',
        summary,
        items: compactItems as unknown as Array<Record<string, unknown>>,
        movements: snapshot.movements.slice(0, 150) as unknown as Array<Record<string, unknown>>,
        suppliers: snapshot.suppliers as unknown as Array<Record<string, unknown>>,
        clients: snapshot.clients as unknown as Array<Record<string, unknown>>,
        invoices: snapshot.invoices.slice(0, 150) as unknown as Array<Record<string, unknown>>,
        company: snapshot.company as unknown as Record<string, unknown> | null,
      };
      await saveAgencyStockSnapshot(accessToken, agency, payload);
      if (!mountedRef.current) return;
      onNotify('Données de stock partagées dans le dossier Drive de l’agence');
    } catch (err) {
      if (!mountedRef.current) return;
      if (isAuthExpiredError(err)) {
        onAuthExpired?.();
        return;
      }
      setError(
        err instanceof Error && err.message
          ? err.message
          : 'Impossible de publier l’instantané du stock sur Google Drive.'
      );
    } finally {
      if (mountedRef.current) setPublishingDrive(false);
    }
  };

  const handleExportCsv = () => {
    if (!snapshot || snapshot.items.length === 0) return;
    const headers = [
      'SKU',
      'Article',
      'Catégorie',
      'Quantité',
      'Unité',
      'Seuil alerte',
      'Prix unitaire',
      'Valeur totale',
      'Fournisseur',
      'Emplacement',
      'Statut',
    ];
    const rows = snapshot.items.map((item) => {
      const status =
        item.quantity <= 0
          ? 'Rupture'
          : item.minThreshold > 0 && item.quantity <= item.minThreshold
            ? 'Stock faible'
            : 'Disponible';
      return [
        escapeCsvCell(item.sku || '—'),
        escapeCsvCell(item.name),
        escapeCsvCell(item.category),
        escapeCsvCell(item.quantity),
        escapeCsvCell(item.unit),
        escapeCsvCell(item.minThreshold),
        escapeCsvCell(item.unitPrice.toFixed(2)),
        escapeCsvCell((item.quantity * item.unitPrice).toFixed(2)),
        escapeCsvCell(item.supplier || '—'),
        escapeCsvCell(item.location || '—'),
        escapeCsvCell(status),
      ].join(';');
    });

    const csv = `\uFEFF${headers.map(escapeCsvCell).join(';')}\n${rows.join('\n')}`;
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    const safeName = agency.manifest.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    link.download = `stock-agence-${safeName || 'nbudget'}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    onNotify('Inventaire de l’agence exporté en CSV');
  };

  const openMovementModal = (item: StockItem, presetType: StockMovementType = 'in') => {
    setMovementItem(item);
    setMvType(presetType);
    setMvQty(presetType === 'adjustment' ? String(item.quantity) : '1');
    setMvReason(`Mouvement depuis agence ${agency.manifest.name}`);
    setMvError(null);
  };

  const handleSubmitMovement = async (e: FormEvent) => {
    e.preventDefault();
    if (!movementItem) return;
    const parsedQty = Number(mvQty.replace(',', '.'));
    if (!Number.isFinite(parsedQty) || parsedQty < 0 || (mvType !== 'adjustment' && parsedQty <= 0)) {
      setMvError('Veuillez indiquer une quantité valide.');
      return;
    }

    setSavingMovement(true);
    setMvError(null);
    try {
      const result = await recordAgencyStockMovement({
        agencyId,
        actorEmail: currentUserEmail,
        itemId: movementItem.id,
        type: mvType,
        quantity: parsedQty,
        reason: mvReason.trim() || `Mouvement agence (${agency.manifest.name})`,
        stockWorkspaceId: policy.stockWorkspaceId || snapshot?.workspaceId,
      });

      if (!mountedRef.current) return;
      setSnapshot((prev) => {
        if (!prev) return prev;
        const nextItems = prev.items.map((it) => (it.id === result.item.id ? result.item : it));
        const nextSummary = computeStockSummary(nextItems);
        onSummaryChange?.({
          enabled: true,
          totalItems: nextSummary.totalItems,
          totalValue: nextSummary.totalValue,
          alertsCount: nextSummary.lowStockCount + nextSummary.outOfStockCount,
          mode: policy.stockAccessMode,
        });
        return {
          ...prev,
          summary: nextSummary,
          items: nextItems,
          movements: [result.movement, ...prev.movements].slice(0, 200),
        };
      });
      setMovementItem(null);
      onNotify(`Stock mis à jour pour « ${result.item.name} »`);
    } catch (err) {
      if (!mountedRef.current) return;
      setMvError(
        err instanceof Error && err.message
          ? err.message
          : 'Impossible d’enregistrer ce mouvement.'
      );
    } finally {
      if (mountedRef.current) setSavingMovement(false);
    }
  };

  if (loading) {
    return (
      <WireframeRegion label="Chargement du stock de l’agence" className="space-y-4">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <WireframeBlock className="h-20 w-full !rounded-md" />
          <WireframeBlock className="h-20 w-full !rounded-md" />
          <WireframeBlock className="h-20 w-full !rounded-md" />
          <WireframeBlock className="h-20 w-full !rounded-md" />
        </div>
        <ListCardWireframe rows={4} withAvatar rounded="xl" />
      </WireframeRegion>
    );
  }

  if (accessRevoked) {
    return (
      <section className="rounded-xl border border-black/[0.06] bg-white px-6 py-12 text-center dark:border-white/[0.07] dark:bg-[#141418]">
        <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-[#FEF2F2] text-[#B91C1C] dark:bg-[#2A1515] dark:text-[#FCA5A5]">
          <Lock className="h-5 w-5" />
        </div>
        <h3 className="mt-3.5 text-[15px] font-semibold text-[#111113] dark:text-[#F4F4F5]">
          Accès au service Gestion de Stock suspendu
        </h3>
        <p className="mx-auto mt-1.5 max-w-md text-[12.5px] leading-relaxed text-[#71717A] dark:text-[#A1A1AA]">
          L’espace Administration a désactivé la passerelle vers la Gestion de Stock pour cette
          agence. Contactez un administrateur si votre équipe doit consulter l’inventaire.
        </p>
        <div className="mt-5 flex justify-center">
          <button
            type="button"
            onClick={() => void loadStock(true)}
            disabled={refreshing}
            className="inline-flex h-10 items-center gap-2 rounded-md border border-black/[0.08] px-4 text-[12.5px] font-medium text-[#111113] transition-colors hover:bg-[#FAFAFC] disabled:opacity-50 dark:border-white/[0.1] dark:text-[#F4F4F5] dark:hover:bg-[#1E1E24]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            <span>Vérifier l’autorisation</span>
          </button>
        </div>
      </section>
    );
  }

  const alertsTotal = summary.lowStockCount + summary.outOfStockCount;
  const itemsCount = snapshot?.items.length || 0;
  const movementsCount = snapshot?.movements.length || 0;
  const partnersCount =
    (snapshot?.suppliers.length || 0) +
    (snapshot?.clients.length || 0) +
    (snapshot?.invoices.length || 0);

  return (
    <div className="space-y-5">
      {/* Header strip + Actions */}
      <div className="flex flex-col gap-3 rounded-xl border border-black/[0.06] bg-white p-4 dark:border-white/[0.07] dark:bg-[#141418] sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-[14.5px] font-semibold tracking-tight text-[#111113] dark:text-[#F4F4F5]">
              Stock partagé de l’agence
            </h3>
            <span
              className={`inline-flex items-center gap-1 text-[11px] font-medium ${
                canModifyStock
                  ? 'text-[#059669] dark:text-[#34D399]'
                  : 'text-[#71717A] dark:text-[#A1A1AA]'
              }`}
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>
                {policy.stockAccessMode === 'write' && canWrite
                  ? source === 'drive'
                    ? 'Lecture instantané Drive'
                    : 'Lecture & écriture'
                  : 'Lecture seule'}
              </span>
            </span>
          </div>
          <p className="mt-1 text-[11.5px] text-[#71717A] dark:text-[#A1A1AA]">
            {source === 'server' && 'Synchronisé en direct avec le microservice Gestion de Stock.'}
            {source === 'local' && 'Alimenté par les données Gestion de Stock de cet appareil.'}
            {source === 'drive' &&
              driveMeta &&
              `Instantané Google Drive publié par ${driveMeta.exportedBy || 'un membre'} le ${formatDateTimeFr(driveMeta.exportedAt)}.`}
            {source === 'empty' &&
              'Aucun article synchronisé pour l’instant sur cette agence.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => void loadStock(true)}
            disabled={refreshing}
            className="inline-flex h-9 items-center gap-1.5 rounded-md border border-black/[0.08] bg-white px-3 text-[12px] font-medium text-[#111113] transition-colors hover:bg-[#FAFAFC] disabled:opacity-50 dark:border-white/[0.08] dark:bg-[#19191F] dark:text-[#F4F4F5] dark:hover:bg-[#22222A]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            <span>Actualiser</span>
          </button>

          {canWrite && accessToken && !authExpired && hasSnapshotData(snapshot) && source !== 'drive' && (
            <button
              type="button"
              onClick={() => void handlePublishToDrive()}
              disabled={publishingDrive}
              className="inline-flex h-9 items-center gap-1.5 rounded-md border border-black/[0.08] bg-white px-3 text-[12px] font-medium text-[#111113] transition-colors hover:bg-[#FAFAFC] disabled:opacity-50 dark:border-white/[0.08] dark:bg-[#19191F] dark:text-[#F4F4F5] dark:hover:bg-[#22222A]"
            >
              <CloudUpload className="h-3.5 w-3.5" />
              <span>{publishingDrive ? 'Partage…' : 'Partager sur Drive'}</span>
            </button>
          )}

          {itemsCount > 0 && (
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex h-9 items-center gap-1.5 rounded-md border border-black/[0.08] bg-white px-3 text-[12px] font-medium text-[#52525B] transition-colors hover:bg-[#FAFAFC] hover:text-[#111113] dark:border-white/[0.08] dark:bg-[#19191F] dark:text-[#A1A1AA] dark:hover:bg-[#22222A] dark:hover:text-[#F4F4F5]"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              <span>CSV</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => navigateToApp('/stock')}
            className="nb-btn-accent inline-flex h-9 items-center gap-1.5 rounded-md px-3 text-[12px] font-semibold"
          >
            <span>Ouvrir Stock</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-lg border border-[#EF4444]/20 bg-[#FEF2F2] px-4 py-3 text-[12.5px] text-[#B91C1C] dark:bg-[#2A1515] dark:text-[#FCA5A5]">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Hairline KPI Strip */}
      <div className="overflow-hidden rounded-md border border-black/[0.06] bg-white dark:border-white/[0.06] dark:bg-[#141418]">
        <div className="grid grid-cols-2 divide-x divide-y divide-black/[0.06] dark:divide-white/[0.06] lg:grid-cols-4 lg:divide-y-0">
          <div className="p-3.5">
            <p className="text-[11px] text-[#71717A] dark:text-[#A1A1AA]">Articles au catalogue</p>
            <p className="mt-1 font-mono text-[17px] font-bold tracking-tight tabular-nums text-[#111113] dark:text-[#F4F4F5]">
              {summary.totalItems}
            </p>
            <p className="mt-0.5 text-[10.5px] text-[#8E8E96]">
              {snapshot?.suppliers.length || 0} fournisseur
              {(snapshot?.suppliers.length || 0) > 1 ? 's' : ''}
            </p>
          </div>
          <div className="p-3.5">
            <p className="text-[11px] text-[#71717A] dark:text-[#A1A1AA]">Unités en stock</p>
            <p className="mt-1 font-mono text-[17px] font-bold tracking-tight tabular-nums text-[#111113] dark:text-[#F4F4F5]">
              {summary.totalUnits}
            </p>
            <p className="mt-0.5 text-[10.5px] text-[#8E8E96]">
              {movementsCount} mouvement{movementsCount > 1 ? 's' : ''}
            </p>
          </div>
          <div className="p-3.5">
            <p className="text-[11px] text-[#71717A] dark:text-[#A1A1AA]">Valeur valorisée</p>
            <p className="mt-1 truncate font-mono text-[17px] font-bold tracking-tight tabular-nums text-[#111113] dark:text-[#F4F4F5]">
              {formatCurrency(summary.totalValue, currency)}
            </p>
            <p className="mt-0.5 text-[10.5px] text-[#8E8E96]">
              {snapshot?.invoices.length || 0} facture{(snapshot?.invoices.length || 0) > 1 ? 's' : ''}
            </p>
          </div>
          <div className="p-3.5">
            <p className="text-[11px] text-[#71717A] dark:text-[#A1A1AA]">Alertes de stock</p>
            <p
              className={`mt-1 font-mono text-[17px] font-bold tracking-tight tabular-nums ${
                alertsTotal > 0
                  ? 'text-[#D97706] dark:text-[#FBBF24]'
                  : 'text-[#059669] dark:text-[#34D399]'
              }`}
            >
              {alertsTotal}
            </p>
            <p className="mt-0.5 text-[10.5px] text-[#8E8E96]">
              {summary.lowStockCount} faible{summary.lowStockCount > 1 ? 's' : ''} ·{' '}
              {summary.outOfStockCount} rupture{summary.outOfStockCount > 1 ? 's' : ''}
            </p>
          </div>
        </div>
      </div>

      {/* Empty State */}
      {!hasSnapshotData(snapshot) ? (
        <section className="rounded-xl border border-black/[0.06] bg-white px-6 py-12 text-center dark:border-white/[0.07] dark:bg-[#141418]">
          <Package className="mx-auto h-7 w-7 text-[#A1A1AA]" strokeWidth={1.6} />
          <h4 className="mt-3 text-[14.5px] font-semibold text-[#111113] dark:text-[#F4F4F5]">
            Aucun article de stock lié pour le moment
          </h4>
          <p className="mx-auto mt-1.5 max-w-md text-[12.5px] leading-relaxed text-[#71717A] dark:text-[#A1A1AA]">
            Ajoutez vos articles dans le microservice Gestion de Stock puis revenez ici, ou demandez
            au propriétaire de cliquer sur « Partager sur Drive » pour publier l’inventaire de
            l’équipe.
          </p>
          <div className="mt-5 flex justify-center">
            <button
              type="button"
              onClick={() => navigateToApp('/stock')}
              className="nb-btn-accent inline-flex h-10 items-center gap-2 rounded-md px-4 text-[12.5px] font-semibold"
            >
              <Package className="h-4 w-4" />
              <span>Configurer le stock</span>
            </button>
          </div>
        </section>
      ) : (
        <section className="rounded-xl border border-black/[0.06] bg-white dark:border-white/[0.07] dark:bg-[#141418]">
          {/* Sub-tabs & search bar */}
          <div className="flex flex-col gap-3 border-b border-black/[0.06] p-4 dark:border-white/[0.06] sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-5 overflow-x-auto text-[12.5px]">
              {(
                [
                  { id: 'inventory' as const, label: `Inventaire (${itemsCount})` },
                  { id: 'movements' as const, label: `Mouvements (${movementsCount})` },
                  { id: 'partners' as const, label: `Factures & Tiers (${partnersCount})` },
                ] as const
              ).map((tab) => {
                const active = subTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setSubTab(tab.id)}
                    className={`shrink-0 whitespace-nowrap pb-1 font-medium transition-colors ${
                      active
                        ? 'nb-text-accent border-b-2 border-current font-semibold'
                        : 'border-b-2 border-transparent text-[#71717A] hover:text-[#111113] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {subTab !== 'partners' && (
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative min-w-[200px] flex-1 sm:w-56 sm:flex-none">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#A1A1AA]" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Rechercher un article, SKU…"
                    className="h-9 w-full rounded-md border border-black/[0.08] bg-[#FAFAFC] pl-8 pr-3 text-[12px] text-[#111113] placeholder:text-[#A1A1AA] focus:border-[#111113]/25 focus:outline-none dark:border-white/[0.09] dark:bg-[#1A1A20] dark:text-[#F4F4F5]"
                  />
                </div>
                {subTab === 'inventory' && (
                  <div className="inline-flex rounded-md border border-black/[0.08] p-0.5 text-[11.5px] dark:border-white/[0.08]">
                    {(
                      [
                        ['all', 'Tous'],
                        ['alerts', 'Alertes'],
                        ['out', 'Ruptures'],
                      ] as const
                    ).map(([val, label]) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => setStatusFilter(val)}
                        className={`rounded px-2.5 py-1 font-medium transition-colors ${
                          statusFilter === val
                            ? 'bg-[#111113] text-white dark:bg-[#F4F4F5] dark:text-[#111113]'
                            : 'text-[#71717A] hover:text-[#111113] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Inventory list */}
          {subTab === 'inventory' && (
            <div className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
              {filteredItems.length === 0 ? (
                <div className="py-10 text-center text-[12.5px] text-[#71717A] dark:text-[#A1A1AA]">
                  Aucun article ne correspond à votre recherche.
                </div>
              ) : (
                filteredItems.map((item) => {
                  const isOut = item.quantity <= 0;
                  const isLow = !isOut && item.minThreshold > 0 && item.quantity <= item.minThreshold;
                  return (
                    <div
                      key={item.id}
                      className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        {item.imageDataUrl ? (
                          <img
                            src={item.imageDataUrl}
                            alt={item.name}
                            className="h-10 w-10 shrink-0 rounded-md border border-black/[0.06] object-cover dark:border-white/[0.08]"
                          />
                        ) : (
                          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-[#F4F4F6] text-[#71717A] dark:bg-[#1E1E24] dark:text-[#A1A1AA]">
                            <Package className="h-4 w-4" />
                          </span>
                        )}
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="truncate text-[13px] font-semibold text-[#111113] dark:text-[#F4F4F5]">
                              {item.name}
                            </p>
                            {item.sku && (
                              <span className="font-mono text-[10.5px] text-[#8E8E96]">
                                {item.sku}
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 truncate text-[11.5px] text-[#71717A] dark:text-[#A1A1AA]">
                            {item.category || 'Général'}
                            {item.supplier ? ` · ${item.supplier}` : ''}
                            {item.location ? ` · ${item.location}` : ''}
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-3 sm:justify-end">
                        <div className="text-left sm:text-right">
                          <div className="flex items-center gap-1.5 sm:justify-end">
                            {isOut ? (
                              <span className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-[#DC2626] dark:text-[#F87171]">
                                <XCircle className="h-3.5 w-3.5" />
                                <span>Rupture</span>
                              </span>
                            ) : isLow ? (
                              <span className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-[#D97706] dark:text-[#FBBF24]">
                                <span className="relative flex h-2 w-2" aria-hidden="true">
                                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#F59E0B] opacity-75" />
                                  <span className="relative inline-flex h-2 w-2 rounded-full bg-[#D97706]" />
                                </span>
                                <span>Stock faible</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[11.5px] font-medium text-[#059669] dark:text-[#34D399]">
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                <span>Disponible</span>
                              </span>
                            )}
                            <span className="font-mono text-[13px] font-bold tabular-nums text-[#111113] dark:text-[#F4F4F5]">
                              {item.quantity} {item.unit || 'u'}
                            </span>
                          </div>
                          <p className="mt-0.5 font-mono text-[11px] tabular-nums text-[#8E8E96]">
                            {formatCurrency(item.unitPrice, currency)} / {item.unit || 'u'} · Seuil{' '}
                            {item.minThreshold}
                          </p>
                        </div>

                        {canModifyStock && (
                          <button
                            type="button"
                            onClick={() => openMovementModal(item, 'in')}
                            className="inline-flex h-9 items-center gap-1.5 rounded-md border border-black/[0.08] bg-white px-2.5 text-[11.5px] font-medium text-[#111113] transition-colors hover:bg-[#FAFAFC] dark:border-white/[0.09] dark:bg-[#19191F] dark:text-[#F4F4F5] dark:hover:bg-[#23232C]"
                          >
                            <ArrowLeftRight className="h-3.5 w-3.5" />
                            <span>Mouvement</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {/* Movements list */}
          {subTab === 'movements' && (
            <div className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
              {filteredMovements.length === 0 ? (
                <div className="py-10 text-center text-[12.5px] text-[#71717A] dark:text-[#A1A1AA]">
                  Aucun mouvement de stock enregistré.
                </div>
              ) : (
                filteredMovements.slice(0, 60).map((mv) => (
                  <div
                    key={mv.id}
                    className="flex flex-wrap items-center justify-between gap-3 p-4"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span
                        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-md ${
                          mv.type === 'in'
                            ? 'bg-[#ECFDF5] text-[#059669] dark:bg-[#12261E] dark:text-[#34D399]'
                            : mv.type === 'out'
                              ? 'bg-[#FEF2F2] text-[#DC2626] dark:bg-[#2A1515] dark:text-[#F87171]'
                              : 'bg-[#F4F4F6] text-[#52525B] dark:bg-[#1E1E24] dark:text-[#A1A1AA]'
                        }`}
                      >
                        {mv.type === 'in' ? (
                          <ArrowUpRight className="h-4 w-4" />
                        ) : mv.type === 'out' ? (
                          <ArrowDownRight className="h-4 w-4" />
                        ) : (
                          <ArrowLeftRight className="h-4 w-4" />
                        )}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-[13px] font-medium text-[#111113] dark:text-[#F4F4F5]">
                          {mv.itemName}
                        </p>
                        <p className="mt-0.5 truncate text-[11px] text-[#71717A] dark:text-[#A1A1AA]">
                          {formatDateTimeFr(mv.createdAt)}
                          {mv.reason ? ` · ${mv.reason}` : ''}
                        </p>
                      </div>
                    </div>

                    <div className="text-right font-mono tabular-nums">
                      <p
                        className={`text-[12.5px] font-semibold ${
                          mv.type === 'in'
                            ? 'text-[#059669] dark:text-[#34D399]'
                            : mv.type === 'out'
                              ? 'text-[#DC2626] dark:text-[#F87171]'
                              : 'text-[#111113] dark:text-[#F4F4F5]'
                        }`}
                      >
                        {mv.type === 'in' ? '+' : mv.type === 'out' ? '−' : '='}
                        {mv.quantity}
                      </p>
                      <p className="text-[10.5px] text-[#8E8E96]">
                        {mv.previousQty} → {mv.newQty}
                      </p>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {/* Invoices, Suppliers & Clients */}
          {subTab === 'partners' && (
            <div className="grid grid-cols-1 divide-y divide-black/[0.06] dark:divide-white/[0.06] lg:grid-cols-3 lg:divide-x lg:divide-y-0">
              <div className="p-4">
                <div className="flex items-center gap-2 text-[12.5px] font-semibold text-[#111113] dark:text-[#F4F4F5]">
                  <FileText className="h-4 w-4 text-[#71717A]" />
                  <span>Factures ({snapshot?.invoices.length || 0})</span>
                </div>
                {(snapshot?.invoices.length || 0) === 0 ? (
                  <p className="mt-3 text-[12px] text-[#71717A] dark:text-[#A1A1AA]">
                    Aucune facture enregistrée.
                  </p>
                ) : (
                  <ul className="mt-3 divide-y divide-black/[0.05] dark:divide-white/[0.05]">
                    {snapshot!.invoices.slice(0, 12).map((inv) => (
                      <li key={inv.id} className="flex items-center justify-between gap-2 py-2 text-[12px]">
                        <div className="min-w-0">
                          <p className="truncate font-medium text-[#111113] dark:text-[#F4F4F5]">
                            {inv.invoiceNumber || inv.id} · {inv.partyName || 'Tiers'}
                          </p>
                          <p className="text-[10.5px] text-[#8E8E96]">
                            {INVOICE_TYPE_LABELS[inv.invoiceType] || 'Document'} ·{' '}
                            {inv.status === 'payee'
                              ? 'Payée'
                              : inv.status === 'annulee'
                                ? 'Annulée'
                                : inv.status === 'envoyee'
                                  ? 'Envoyée'
                                  : 'Brouillon'}
                          </p>
                        </div>
                        <span className="shrink-0 font-mono font-semibold tabular-nums text-[#111113] dark:text-[#F4F4F5]">
                          {formatCurrency(inv.total, currency)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="p-4">
                <div className="flex items-center gap-2 text-[12.5px] font-semibold text-[#111113] dark:text-[#F4F4F5]">
                  <Truck className="h-4 w-4 text-[#71717A]" />
                  <span>Fournisseurs ({snapshot?.suppliers.length || 0})</span>
                </div>
                {(snapshot?.suppliers.length || 0) === 0 ? (
                  <p className="mt-3 text-[12px] text-[#71717A] dark:text-[#A1A1AA]">
                    Aucun fournisseur enregistré.
                  </p>
                ) : (
                  <ul className="mt-3 divide-y divide-black/[0.05] dark:divide-white/[0.05]">
                    {snapshot!.suppliers.slice(0, 12).map((sup) => (
                      <li key={sup.id} className="py-2 text-[12px]">
                        <p className="truncate font-medium text-[#111113] dark:text-[#F4F4F5]">
                          {sup.name}
                        </p>
                        <p className="truncate text-[10.5px] text-[#8E8E96]">
                          {[sup.email, sup.phone].filter(Boolean).join(' · ') || 'Coordonnées non renseignées'}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="p-4">
                <div className="flex items-center gap-2 text-[12.5px] font-semibold text-[#111113] dark:text-[#F4F4F5]">
                  <Users className="h-4 w-4 text-[#71717A]" />
                  <span>Clients ({snapshot?.clients.length || 0})</span>
                </div>
                {(snapshot?.clients.length || 0) === 0 ? (
                  <p className="mt-3 text-[12px] text-[#71717A] dark:text-[#A1A1AA]">
                    Aucun client enregistré.
                  </p>
                ) : (
                  <ul className="mt-3 divide-y divide-black/[0.05] dark:divide-white/[0.05]">
                    {snapshot!.clients.slice(0, 12).map((cli) => (
                      <li key={cli.id} className="py-2 text-[12px]">
                        <p className="truncate font-medium text-[#111113] dark:text-[#F4F4F5]">
                          {cli.name}
                        </p>
                        <p className="truncate text-[10.5px] text-[#8E8E96]">
                          {[cli.email, cli.phone].filter(Boolean).join(' · ') || 'Coordonnées non renseignées'}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Quick Movement Modal */}
      <BottomSheetModal
        open={Boolean(movementItem)}
        onClose={() => {
          if (!savingMovement) setMovementItem(null);
        }}
        title={movementItem ? `Mouvement · ${movementItem.name}` : 'Mouvement de stock'}
      >
        {movementItem && (
          <form onSubmit={(e) => void handleSubmitMovement(e)} className="space-y-4">
            <p className="text-[12px] text-[#71717A] dark:text-[#A1A1AA]">
              Quantité actuelle :{' '}
              <span className="font-mono font-semibold text-[#111113] dark:text-[#F4F4F5]">
                {movementItem.quantity} {movementItem.unit || 'u'}
              </span>
            </p>

            <div className="grid grid-cols-2 gap-3">
              <label className="block space-y-1">
                <span className="text-[11.5px] font-medium text-[#52525B] dark:text-[#A1A1AA]">
                  Type d’opération
                </span>
                <SelectField
                  compact
                  value={mvType}
                  onChange={(e) => setMvType(e.target.value as StockMovementType)}
                >
                  <option value="in">Entrée (+)</option>
                  <option value="out">Sortie (−)</option>
                  <option value="adjustment">Ajustement (=)</option>
                </SelectField>
              </label>

              <label className="block space-y-1">
                <span className="text-[11.5px] font-medium text-[#52525B] dark:text-[#A1A1AA]">
                  {mvType === 'adjustment' ? 'Nouvelle quantité' : 'Quantité'}
                </span>
                <input
                  type="number"
                  min={mvType === 'adjustment' ? '0' : '1'}
                  step="any"
                  required
                  value={mvQty}
                  onChange={(e) => setMvQty(e.target.value)}
                  className="h-10 w-full rounded-md bg-[#F2F2F5] px-3 font-mono text-[13px] tabular-nums text-[#111113] focus:outline-none focus:ring-2 focus:ring-[#111113]/20 dark:bg-[#1F1F26] dark:text-[#F4F4F5]"
                />
              </label>
            </div>

            <label className="block space-y-1">
              <span className="text-[11.5px] font-medium text-[#52525B] dark:text-[#A1A1AA]">
                Motif
              </span>
              <input
                type="text"
                maxLength={140}
                value={mvReason}
                onChange={(e) => setMvReason(e.target.value)}
                placeholder="Ex. Livraison chantier ou réassort"
                className="h-10 w-full rounded-md bg-[#F2F2F5] px-3 text-[12.5px] text-[#111113] placeholder:text-[#A1A1AA] focus:outline-none focus:ring-2 focus:ring-[#111113]/20 dark:bg-[#1F1F26] dark:text-[#F4F4F5]"
              />
            </label>

            {mvError && (
              <div className="flex items-start gap-2 rounded-md bg-[#FEF2F2] px-3 py-2 text-[12px] text-[#B91C1C] dark:bg-[#2A1515] dark:text-[#FCA5A5]">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{mvError}</span>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={savingMovement}
                onClick={() => setMovementItem(null)}
                className="h-10 rounded-md bg-[#F2F2F5] px-4 text-[12.5px] font-medium text-[#52525B] dark:bg-[#222228] dark:text-[#A1A1AA]"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={savingMovement}
                className="nb-btn-accent h-10 rounded-md px-4 text-[12.5px] font-semibold disabled:opacity-50"
              >
                {savingMovement ? 'Validation…' : 'Valider'}
              </button>
            </div>
          </form>
        )}
      </BottomSheetModal>
    </div>
  );
}
