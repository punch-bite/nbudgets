import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Building2,
  CheckCircle2,
  ExternalLink,
  FileText,
  Lock,
  Package,
  RefreshCw,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Unlock,
  XCircle,
} from 'lucide-react';
import {
  AdminAgenciesPayload,
  AdminAgencyWorkspaceRecord,
  AdminStockPayload,
} from '../services/adminClient';

function formatMoneyEur(value: number): string {
  return new Intl.NumberFormat('fr-FR', {
    style: 'currency',
    currency: 'EUR',
    maximumFractionDigits: 2,
  }).format(Number.isFinite(value) ? value : 0);
}

function formatDateTime(ts: number): string {
  if (!ts) return '-';
  return new Date(ts).toLocaleString('fr-FR', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

interface AdminAgenciesPanelProps {
  data: AdminAgenciesPayload;
  busyAgencyId: string | null;
  onToggleStockAccess: (agency: AdminAgencyWorkspaceRecord) => void;
  onChangeStockMode: (agency: AdminAgencyWorkspaceRecord, mode: 'read' | 'write') => void;
  onChangeStockWorkspace: (agency: AdminAgencyWorkspaceRecord, workspaceId: string) => void;
  onInspectWorkspaceStock: (workspaceId: string) => void;
}

export function AdminAgenciesPanel({
  data,
  busyAgencyId,
  onToggleStockAccess,
  onChangeStockMode,
  onChangeStockWorkspace,
  onInspectWorkspaceStock,
}: AdminAgenciesPanelProps) {
  const [search, setSearch] = useState('');

  const filteredWorkspaces = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return data.workspaces;
    return data.workspaces.filter(
      (ws) =>
        ws.name.toLowerCase().includes(q) ||
        ws.ownerEmail.toLowerCase().includes(q) ||
        ws.id.toLowerCase().includes(q)
    );
  }, [data.workspaces, search]);

  const totalMembers = useMemo(
    () => data.workspaces.reduce((sum, w) => sum + (w.memberCount || 1), 0),
    [data.workspaces]
  );

  return (
    <div className="space-y-5">
      {/* KPI strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-lg border border-black/[0.07] bg-white p-4 dark:border-white/[0.08] dark:bg-[#14171D]">
          <div className="text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
            Agences enregistrées
          </div>
          <div className="mt-1.5 font-mono text-[22px] font-bold tabular-nums">
            {data.totalWorkspaces}
          </div>
        </div>
        <div className="rounded-lg border border-black/[0.07] bg-white p-4 dark:border-white/[0.08] dark:bg-[#14171D]">
          <div className="text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
            Accès Stock autorisés
          </div>
          <div className="mt-1.5 font-mono text-[22px] font-bold text-[#047857] tabular-nums dark:text-[#34D399]">
            {data.connectedToStockCount}
            <span className="ml-1 text-[13px] font-normal text-[#8E8E96]">
              / {data.totalWorkspaces}
            </span>
          </div>
        </div>
        <div className="rounded-lg border border-black/[0.07] bg-white p-4 dark:border-white/[0.08] dark:bg-[#14171D]">
          <div className="text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
            Membres actifs
          </div>
          <div className="mt-1.5 font-mono text-[22px] font-bold tabular-nums">
            {totalMembers}
          </div>
        </div>
        <div className="rounded-lg border border-black/[0.07] bg-white p-4 dark:border-white/[0.08] dark:bg-[#14171D]">
          <div className="text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
            Invitations suivies
          </div>
          <div className="mt-1.5 font-mono text-[22px] font-bold tabular-nums">
            {data.totalInvitations}
          </div>
        </div>
      </div>

      {/* Filter bar */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-[14px] font-semibold">
            Permissions d’accès Agences ↔ Gestion de Stock
          </h2>
          <p className="text-[12px] text-[#6E6E77] dark:text-[#A1A1AA]">
            Contrôlez quelles agences peuvent consulter ou enregistrer des mouvements sur le service Stock.
          </p>
        </div>
        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8E8E96]" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Rechercher agence ou e-mail…"
            className="h-10 w-full rounded-md border border-black/[0.08] bg-white pl-9 pr-3 text-[12.5px] focus:outline-none focus:ring-2 focus:ring-[#111113] dark:border-white/[0.1] dark:bg-[#14171D]"
          />
        </div>
      </div>

      {/* Agency access cards */}
      {filteredWorkspaces.length === 0 ? (
        <div className="rounded-lg border border-black/[0.07] bg-white px-5 py-12 text-center dark:border-white/[0.08] dark:bg-[#14171D]">
          <Building2 className="mx-auto h-6 w-6 text-[#8E8E96]" />
          <p className="mt-2.5 text-[13px] font-semibold">Aucune agence synchronisée</p>
          <p className="mt-1 text-[12px] text-[#6E6E77] dark:text-[#A1A1AA]">
            Dès qu’un utilisateur ouvre le module Agences, son espace apparaît ici avec ses droits d’accès au Stock.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredWorkspaces.map((ws) => {
            const busy = busyAgencyId === ws.id;
            const targetWsId = ws.stockWorkspaceId || ws.ownerDeviceId;
            const alerts = ws.stockStats.lowStockCount + ws.stockStats.outOfStockCount;
            const selectableStockWorkspaces = Array.from(
              new Set([ws.ownerDeviceId, targetWsId, ...data.stockWorkspaces.map((s) => s.workspaceId)])
            ).filter(Boolean);

            return (
              <article
                key={ws.id}
                className="rounded-lg border border-black/[0.07] bg-white p-4 dark:border-white/[0.08] dark:bg-[#14171D] sm:p-5"
              >
                <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <h3 className="truncate text-[14.5px] font-semibold">{ws.name}</h3>
                      <span
                        className={`inline-flex items-center gap-1 text-[11.5px] font-semibold ${
                          ws.stockAccessEnabled
                            ? 'text-[#047857] dark:text-[#34D399]'
                            : 'text-[#DC2626] dark:text-[#FB7185]'
                        }`}
                      >
                        {ws.stockAccessEnabled ? (
                          <>
                            <ShieldCheck className="h-3.5 w-3.5" />
                            <span>Stock autorisé</span>
                          </>
                        ) : (
                          <>
                            <Lock className="h-3.5 w-3.5" />
                            <span>Stock suspendu</span>
                          </>
                        )}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[12px] text-[#6E6E77] dark:text-[#A1A1AA]">
                      <span>{ws.ownerEmail || 'E-mail non renseigné'}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {ws.memberCount} membre{ws.memberCount > 1 ? 's' : ''}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {ws.projectCount} projet{ws.projectCount > 1 ? 's' : ''}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>Devise {ws.currency}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono text-[11px] tabular-nums">
                        MàJ {formatDateTime(ws.updatedAt)}
                      </span>
                    </div>

                    {/* Linked Stock telemetry */}
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-1 text-[12px]">
                      <span className="inline-flex items-center gap-1.5 text-[#3F3F46] dark:text-[#D4D4D8]">
                        <Package className="h-3.5 w-3.5 text-[#047857] dark:text-[#34D399]" />
                        <strong className="font-mono tabular-nums">{ws.stockStats.itemsCount}</strong>{' '}
                        article{ws.stockStats.itemsCount > 1 ? 's' : ''}
                      </span>
                      <span className="font-mono text-[#3F3F46] tabular-nums dark:text-[#D4D4D8]">
                        {ws.stockStats.totalUnits} unités · {formatMoneyEur(ws.stockStats.totalValue)}
                      </span>
                      {alerts > 0 && (
                        <span className="inline-flex items-center gap-1 font-semibold text-[#D97706] dark:text-[#FBBF24]">
                          <AlertTriangle className="h-3.5 w-3.5" />
                          <span className="font-mono tabular-nums">{alerts} alerte{alerts > 1 ? 's' : ''}</span>
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Controls */}
                  <div className="flex flex-wrap items-center gap-2 border-t border-black/[0.06] pt-3 dark:border-white/[0.07] lg:border-t-0 lg:pt-0">
                    {selectableStockWorkspaces.length > 1 && (
                      <select
                        aria-label={`Espace stock lié pour ${ws.name}`}
                        value={targetWsId}
                        disabled={busy}
                        onChange={(e) => onChangeStockWorkspace(ws, e.target.value)}
                        className="h-9 max-w-[190px] rounded-md border border-black/[0.08] bg-[#FAFAFC] px-2.5 font-mono text-[11.5px] focus:outline-none dark:border-white/[0.1] dark:bg-[#1B1F27]"
                      >
                        {selectableStockWorkspaces.map((wsId) => {
                          const match = data.stockWorkspaces.find((s) => s.workspaceId === wsId);
                          return (
                            <option key={wsId} value={wsId}>
                              Stock {wsId.slice(0, 8)}… ({match?.itemsCount ?? 0} art.)
                            </option>
                          );
                        })}
                      </select>
                    )}

                    <select
                      aria-label={`Droits stock pour ${ws.name}`}
                      value={ws.stockAccessMode}
                      disabled={busy || !ws.stockAccessEnabled}
                      onChange={(e) =>
                        onChangeStockMode(ws, e.target.value === 'read' ? 'read' : 'write')
                      }
                      className="h-9 rounded-md border border-black/[0.08] bg-[#FAFAFC] px-2.5 text-[12px] font-medium focus:outline-none disabled:opacity-50 dark:border-white/[0.1] dark:bg-[#1B1F27]"
                    >
                      <option value="write">Lecture &amp; écriture</option>
                      <option value="read">Lecture seule</option>
                    </select>

                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onToggleStockAccess(ws)}
                      className={`inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-md px-3 text-[12px] font-semibold transition-colors disabled:opacity-50 ${
                        ws.stockAccessEnabled
                          ? 'border border-[#DC2626]/25 bg-[#FFF1F2] text-[#BE123C] hover:bg-[#FFE4E6] dark:border-[#FB7185]/25 dark:bg-[#4C0519]/40 dark:text-[#FDA4AF]'
                          : 'bg-[#047857] text-white hover:bg-[#065F46] dark:bg-[#10B981] dark:text-[#052E16]'
                      }`}
                    >
                      {ws.stockAccessEnabled ? (
                        <>
                          <Lock className="h-3.5 w-3.5" />
                          <span>Suspendre</span>
                        </>
                      ) : (
                        <>
                          <Unlock className="h-3.5 w-3.5" />
                          <span>Autoriser</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => onInspectWorkspaceStock(targetWsId)}
                      className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-md border border-black/[0.08] bg-white px-3 text-[12px] font-medium hover:bg-[#FAFAFC] dark:border-white/[0.1] dark:bg-[#1B1F27] dark:hover:bg-[#232833]"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      <span>Voir stock</span>
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Invitations table */}
      {data.invitations.length > 0 && (
        <section className="overflow-hidden rounded-lg border border-black/[0.07] bg-white dark:border-white/[0.08] dark:bg-[#14171D]">
          <div className="border-b border-black/[0.06] px-4 py-3 dark:border-white/[0.07]">
            <h3 className="text-[13.5px] font-semibold">Dernières invitations d’agence</h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[600px] border-collapse text-left text-[12px]">
              <thead>
                <tr className="border-b border-black/[0.06] text-[11px] font-semibold text-[#6E6E77] dark:border-white/[0.07] dark:text-[#A1A1AA]">
                  <th className="px-4 py-2.5">Agence</th>
                  <th className="px-4 py-2.5">Collaborateur invité</th>
                  <th className="px-4 py-2.5">Rôle</th>
                  <th className="px-4 py-2.5 text-right">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
                {data.invitations.slice(0, 20).map((inv) => (
                  <tr key={inv.id}>
                    <td className="px-4 py-2.5 font-semibold">{inv.workspaceName}</td>
                    <td className="px-4 py-2.5 text-[#52525B] dark:text-[#D4D4D8]">{inv.email}</td>
                    <td className="px-4 py-2.5 capitalize text-[#6E6E77] dark:text-[#A1A1AA]">
                      {inv.role}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-[11px] text-[#6E6E77] tabular-nums dark:text-[#A1A1AA]">
                      {formatDateTime(inv.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}

interface AdminStockPanelProps {
  data: AdminStockPayload;
  workspaceFilter: string;
  statusFilter: 'all' | 'alerts' | 'out' | 'low';
  searchQuery: string;
  onWorkspaceFilterChange: (workspaceId: string) => void;
  onStatusFilterChange: (status: 'all' | 'alerts' | 'out' | 'low') => void;
  onSearchQueryChange: (q: string) => void;
}

export function AdminStockPanel({
  data,
  workspaceFilter,
  statusFilter,
  searchQuery,
  onWorkspaceFilterChange,
  onStatusFilterChange,
  onSearchQueryChange,
}: AdminStockPanelProps) {
  const [subView, setSubView] = useState<'items' | 'movements' | 'invoices'>('items');

  const alertsCount = data.summary.lowStockCount + data.summary.outOfStockCount;

  return (
    <div className="space-y-5">
      {/* KPI strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <div className="rounded-lg border border-black/[0.07] bg-white p-4 dark:border-white/[0.08] dark:bg-[#14171D]">
          <div className="text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
            Articles suivis
          </div>
          <div className="mt-1.5 font-mono text-[22px] font-bold tabular-nums">
            {data.summary.totalItems}
          </div>
        </div>
        <div className="rounded-lg border border-black/[0.07] bg-white p-4 dark:border-white/[0.08] dark:bg-[#14171D]">
          <div className="text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
            Unités en stock
          </div>
          <div className="mt-1.5 font-mono text-[22px] font-bold tabular-nums">
            {data.summary.totalUnits}
          </div>
        </div>
        <div className="rounded-lg border border-black/[0.07] bg-white p-4 dark:border-white/[0.08] dark:bg-[#14171D]">
          <div className="text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
            Valorisation
          </div>
          <div className="mt-1.5 truncate font-mono text-[20px] font-bold text-[#047857] tabular-nums dark:text-[#34D399]">
            {formatMoneyEur(data.summary.totalValue)}
          </div>
        </div>
        <div className="rounded-lg border border-black/[0.07] bg-white p-4 dark:border-white/[0.08] dark:bg-[#14171D]">
          <div className="text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
            Alertes stock faible
          </div>
          <div className="mt-1.5 font-mono text-[22px] font-bold text-[#D97706] tabular-nums dark:text-[#FBBF24]">
            {data.summary.lowStockCount}
          </div>
        </div>
        <div className="rounded-lg border border-black/[0.07] bg-white p-4 dark:border-white/[0.08] dark:bg-[#14171D]">
          <div className="text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
            Ruptures
          </div>
          <div className="mt-1.5 font-mono text-[22px] font-bold text-[#DC2626] tabular-nums dark:text-[#FB7185]">
            {data.summary.outOfStockCount}
          </div>
        </div>
      </div>

      {/* Meta strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-black/[0.07] bg-white px-4 py-3 text-[12px] text-[#52525B] dark:border-white/[0.08] dark:bg-[#14171D] dark:text-[#A1A1AA]">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span>
            Mouvements :{' '}
            <strong className="font-mono text-[#111113] tabular-nums dark:text-[#F4F4F5]">
              {data.summary.totalMovements}
            </strong>
          </span>
          <span>
            Fournisseurs :{' '}
            <strong className="font-mono text-[#111113] tabular-nums dark:text-[#F4F4F5]">
              {data.summary.totalSuppliers}
            </strong>
          </span>
          <span>
            Clients :{' '}
            <strong className="font-mono text-[#111113] tabular-nums dark:text-[#F4F4F5]">
              {data.summary.totalClients}
            </strong>
          </span>
          <span>
            Documents &amp; factures :{' '}
            <strong className="font-mono text-[#111113] tabular-nums dark:text-[#F4F4F5]">
              {data.summary.totalInvoices}
            </strong>
          </span>
        </div>
        <span className="font-mono text-[11px]">
          {data.workspaces.length} espace{data.workspaces.length > 1 ? 's' : ''} actif
          {data.workspaces.length > 1 ? 's' : ''}
        </span>
      </div>

      {/* Filters & Sub-view switcher */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-md border border-black/[0.07] bg-white p-1 dark:border-white/[0.08] dark:bg-[#14171D]">
            {(
              [
                ['items', `Catalogue (${data.items.length})`],
                ['movements', `Mouvements (${data.movements.length})`],
                ['invoices', `Documents (${data.invoices.length})`],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setSubView(key)}
                className={`h-8 whitespace-nowrap rounded px-3 text-[12px] font-medium transition-colors ${
                  subView === key
                    ? 'bg-[#111113] text-white dark:bg-[#F4F4F5] dark:text-[#0C0C0E]'
                    : 'text-[#6E6E77] hover:text-[#111113] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {subView === 'items' && (
            <div className="inline-flex rounded-md border border-black/[0.07] bg-white p-1 dark:border-white/[0.08] dark:bg-[#14171D]">
              {(
                [
                  ['all', 'Tous'],
                  ['alerts', `Alertes (${alertsCount})`],
                  ['out', 'Ruptures'],
                ] as const
              ).map(([st, label]) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => onStatusFilterChange(st)}
                  className={`h-8 whitespace-nowrap rounded px-2.5 text-[11.5px] font-medium ${
                    statusFilter === st
                      ? 'bg-[#047857] text-white dark:bg-[#10B981] dark:text-[#052E16]'
                      : 'text-[#6E6E77] dark:text-[#A1A1AA]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filtrer par espace Stock"
            value={workspaceFilter}
            onChange={(e) => onWorkspaceFilterChange(e.target.value)}
            className="h-10 rounded-md border border-black/[0.08] bg-white px-3 text-[12px] font-medium focus:outline-none dark:border-white/[0.1] dark:bg-[#14171D]"
          >
            <option value="">Tous les espaces Stock</option>
            {data.workspaces.map((ws) => (
              <option key={ws.workspaceId} value={ws.workspaceId}>
                {ws.workspaceId.slice(0, 8)}… ({ws.itemsCount} art.
                {ws.linkedAgencies && ws.linkedAgencies.length > 0
                  ? ` · ${ws.linkedAgencies.join(', ')}`
                  : ''}
                )
              </option>
            ))}
          </select>

          {subView === 'items' && (
            <div className="relative min-w-[200px] flex-1 sm:w-64 sm:flex-none">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8E8E96]" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => onSearchQueryChange(e.target.value)}
                placeholder="Rechercher SKU, article, fournisseur…"
                className="h-10 w-full rounded-md border border-black/[0.08] bg-white pl-9 pr-3 text-[12.5px] focus:outline-none focus:ring-2 focus:ring-[#111113] dark:border-white/[0.1] dark:bg-[#14171D]"
              />
            </div>
          )}
        </div>
      </div>

      {/* Catalogue Table */}
      {subView === 'items' && (
        <div className="overflow-x-auto rounded-lg border border-black/[0.07] bg-white dark:border-white/[0.08] dark:bg-[#14171D]">
          <table className="w-full min-w-[780px] border-collapse text-left text-[12.5px]">
            <thead>
              <tr className="border-b border-black/[0.06] text-[11px] font-semibold text-[#6E6E77] dark:border-white/[0.07] dark:text-[#A1A1AA]">
                <th className="px-4 py-3">Article &amp; SKU</th>
                <th className="px-4 py-3">Catégorie</th>
                <th className="px-4 py-3">Fournisseur / Lieu</th>
                <th className="px-4 py-3 text-right">Stock / Seuil</th>
                <th className="px-4 py-3 text-right">Prix &amp; Valeur</th>
                <th className="px-4 py-3">État</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
              {data.items.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-4 py-12 text-center text-[#6E6E77] dark:text-[#A1A1AA]"
                  >
                    Aucun article de stock trouvé pour ces critères.
                  </td>
                </tr>
              ) : (
                data.items.map((item) => {
                  const isOut = item.quantity <= 0;
                  const isLow = !isOut && item.minThreshold > 0 && item.quantity <= item.minThreshold;
                  return (
                    <tr key={item.id} className="hover:bg-[#FAFAFC] dark:hover:bg-[#191D25]">
                      <td className="px-4 py-3">
                        <div className="font-semibold">{item.name}</div>
                        <div className="font-mono text-[10.5px] text-[#6E6E77] dark:text-[#A1A1AA]">
                          {item.sku || 'Sans SKU'} · Espace {item.workspaceId.slice(0, 8)}…
                        </div>
                      </td>
                      <td className="px-4 py-3 text-[#52525B] dark:text-[#D4D4D8]">
                        {item.category}
                      </td>
                      <td className="px-4 py-3 text-[#6E6E77] dark:text-[#A1A1AA]">
                        <div>{item.supplier || '-'}</div>
                        {item.location && (
                          <div className="text-[11px]">{item.location}</div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">
                        <span className="font-semibold">
                          {item.quantity} {item.unit}
                        </span>
                        <span className="block text-[10.5px] text-[#8E8E96]">
                          Seuil : {item.minThreshold}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">
                        <span className="font-semibold">
                          {formatMoneyEur(item.quantity * item.unitPrice)}
                        </span>
                        <span className="block text-[10.5px] text-[#8E8E96]">
                          {formatMoneyEur(item.unitPrice)} / u
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        {isOut ? (
                          <span className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-[#DC2626] dark:text-[#FB7185]">
                            <XCircle className="h-3.5 w-3.5" />
                            <span>Rupture</span>
                          </span>
                        ) : isLow ? (
                          <span className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-[#D97706] dark:text-[#FBBF24]">
                            <AlertTriangle className="h-3.5 w-3.5" />
                            <span>Stock faible</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-[#047857] dark:text-[#34D399]">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            <span>Disponible</span>
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Movements Table */}
      {subView === 'movements' && (
        <div className="overflow-x-auto rounded-lg border border-black/[0.07] bg-white dark:border-white/[0.08] dark:bg-[#14171D]">
          <table className="w-full min-w-[700px] border-collapse text-left text-[12.5px]">
            <thead>
              <tr className="border-b border-black/[0.06] text-[11px] font-semibold text-[#6E6E77] dark:border-white/[0.07] dark:text-[#A1A1AA]">
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Article</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3 text-right">Quantité</th>
                <th className="px-4 py-3 text-right">Avant → Après</th>
                <th className="px-4 py-3">Motif</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
              {data.movements.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-4 py-12 text-center text-[#6E6E77] dark:text-[#A1A1AA]"
                  >
                    Aucun mouvement enregistré.
                  </td>
                </tr>
              ) : (
                data.movements.map((mov) => (
                  <tr key={mov.id}>
                    <td className="px-4 py-3 font-mono text-[11.5px] text-[#6E6E77] tabular-nums dark:text-[#A1A1AA]">
                      {formatDateTime(mov.createdAt)}
                    </td>
                    <td className="px-4 py-3 font-semibold">{mov.itemName}</td>
                    <td className="px-4 py-3">
                      {mov.type === 'in' ? (
                        <span className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-[#047857] dark:text-[#34D399]">
                          <ArrowUpRight className="h-3.5 w-3.5" />
                          <span>Entrée</span>
                        </span>
                      ) : mov.type === 'out' ? (
                        <span className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-[#DC2626] dark:text-[#FB7185]">
                          <ArrowDownRight className="h-3.5 w-3.5" />
                          <span>Sortie</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-[#2563EB] dark:text-[#60A5FA]">
                          <SlidersHorizontal className="h-3.5 w-3.5" />
                          <span>Ajustement</span>
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums">
                      {mov.quantity}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-[11.5px] text-[#6E6E77] tabular-nums dark:text-[#A1A1AA]">
                      {mov.previousQty} → {mov.newQty}
                    </td>
                    <td className="px-4 py-3 text-[#52525B] dark:text-[#D4D4D8]">
                      {mov.reason || '-'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Invoices Table */}
      {subView === 'invoices' && (
        <div className="overflow-x-auto rounded-lg border border-black/[0.07] bg-white dark:border-white/[0.08] dark:bg-[#14171D]">
          <table className="w-full min-w-[700px] border-collapse text-left text-[12.5px]">
            <thead>
              <tr className="border-b border-black/[0.06] text-[11px] font-semibold text-[#6E6E77] dark:border-white/[0.07] dark:text-[#A1A1AA]">
                <th className="px-4 py-3">Document</th>
                <th className="px-4 py-3">Tiers</th>
                <th className="px-4 py-3">Émission</th>
                <th className="px-4 py-3">Statut</th>
                <th className="px-4 py-3 text-right">Total TTC</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
              {data.invoices.length === 0 ? (
                <tr>
                  <td
                    colSpan={5}
                    className="px-4 py-12 text-center text-[#6E6E77] dark:text-[#A1A1AA]"
                  >
                    Aucun document commercial enregistré.
                  </td>
                </tr>
              ) : (
                data.invoices.map((inv) => (
                  <tr key={inv.id}>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1.5 font-mono font-semibold">
                        <FileText className="h-3.5 w-3.5 text-[#6E6E77]" />
                        <span>{inv.invoiceNumber}</span>
                      </div>
                    </td>
                    <td className="px-4 py-3">{inv.partyName}</td>
                    <td className="px-4 py-3 font-mono text-[11.5px] text-[#6E6E77] tabular-nums dark:text-[#A1A1AA]">
                      {inv.issueDate}
                    </td>
                    <td className="px-4 py-3 capitalize text-[#52525B] dark:text-[#D4D4D8]">
                      {inv.status}
                      {inv.financeSynced ? ' · Finances' : ''}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums">
                      {formatMoneyEur(inv.total)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {data.items.length === 0 && data.movements.length === 0 && (
        <div className="flex items-center gap-2 rounded-lg border border-black/[0.07] bg-white px-4 py-3 text-[12px] text-[#6E6E77] dark:border-white/[0.08] dark:bg-[#14171D] dark:text-[#A1A1AA]">
          <RefreshCw className="h-3.5 w-3.5 shrink-0" />
          <span>
            Les articles créés dans Gestion de Stock remontent automatiquement ici dès synchronisation serveur.
          </span>
        </div>
      )}
    </div>
  );
}
