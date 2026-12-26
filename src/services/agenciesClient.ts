import { isNativeApp } from '../utils/native';
import { getOrCreateProfileDeviceId } from '../utils/profileSync';
import {
  StockClient,
  StockCompanyProfile,
  StockInvoice,
  StockItem,
  StockMovement,
  StockMovementType,
  StockSummary,
  StockSupplier,
  computeStockSummary,
  fetchStockData,
  fetchStockExtendedData,
  recordStockMovement,
} from './stockClient';
import { emitTelemetryEvent } from './telemetryClient';

export interface AgencyWorkspaceMeta {
  id: string;
  ownerDeviceId: string;
  name: string;
  currency: string;
  ownerEmail: string;
  memberCount: number;
  projectCount: number;
  stockAccessEnabled?: boolean;
  stockAccessMode?: 'read' | 'write';
  stockWorkspaceId?: string;
  createdAt: number;
  updatedAt: number;
}

export interface AgencyStockPolicy {
  stockAccessEnabled: boolean;
  stockAccessMode: 'read' | 'write';
  stockWorkspaceId: string;
}

export interface AgencyStockSnapshot {
  workspaceId: string;
  summary: StockSummary;
  items: StockItem[];
  movements: StockMovement[];
  suppliers: StockSupplier[];
  clients: StockClient[];
  invoices: StockInvoice[];
  company: StockCompanyProfile | null;
}

export interface AgencyStockBridgeResponse {
  ok: boolean;
  accessRevoked?: boolean;
  error?: string;
  source: 'server' | 'local' | 'empty';
  policy: AgencyStockPolicy;
  stock: AgencyStockSnapshot | null;
}

function getBaseUrl(): string {
  if (!isNativeApp()) return '';
  const envOrigin = (import.meta.env.VITE_VERCEL_APP_URL as string | undefined)?.trim();
  const base =
    envOrigin && envOrigin.startsWith('https://') ? envOrigin : 'https://nbudgets.vercel.app';
  return base.replace(/\/+$/, '');
}

export async function syncAgencyWorkspaceToService(input: {
  id: string;
  name: string;
  currency: string;
  ownerEmail: string;
  memberCount: number;
  projectCount: number;
}): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return false;
  }
  try {
    const ownerDeviceId = getOrCreateProfileDeviceId();
    const res = await fetch(`${getBaseUrl()}/api/services/agencies/workspaces`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...input,
        ownerDeviceId,
        stockWorkspaceId: ownerDeviceId,
      }),
    });
    if (res.ok) {
      void emitTelemetryEvent({
        eventType: 'agency_sync',
        serviceName: 'agencies',
        userEmail: input.ownerEmail,
        detail: `Agence synchronisée : ${input.name}`,
      });
    }
    return res.ok;
  } catch {
    return false;
  }
}

export async function recordAgencyInvitationToService(input: {
  workspaceId: string;
  workspaceName: string;
  email: string;
  role: string;
}): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return false;
  }
  try {
    const invitedByDeviceId = getOrCreateProfileDeviceId();
    const res = await fetch(`${getBaseUrl()}/api/services/agencies/invitations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...input,
        invitedByDeviceId,
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

async function loadLocalDeviceStockSnapshot(deviceId: string): Promise<AgencyStockSnapshot> {
  const [data, ext] = await Promise.all([fetchStockData(), fetchStockExtendedData()]);
  return {
    workspaceId: deviceId,
    summary: data.summary,
    items: data.items,
    movements: data.movements,
    suppliers: ext.suppliers,
    clients: ext.clients,
    invoices: ext.invoices,
    company: ext.company,
  };
}

export async function fetchAgencyStockData(
  agencyId: string,
  fallbackWorkspaceId?: string
): Promise<AgencyStockBridgeResponse> {
  const deviceId = getOrCreateProfileDeviceId();
  const targetFallback = fallbackWorkspaceId || deviceId;

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    const local = await loadLocalDeviceStockSnapshot(deviceId);
    return {
      ok: true,
      source: 'local',
      policy: {
        stockAccessEnabled: true,
        stockAccessMode: 'write',
        stockWorkspaceId: deviceId,
      },
      stock: local,
    };
  }

  try {
    const params = new URLSearchParams({
      deviceId,
      fallbackWorkspaceId: targetFallback,
    });
    const res = await fetch(
      `${getBaseUrl()}/api/services/agencies/workspaces/${encodeURIComponent(agencyId)}/stock-data?${params.toString()}`
    );
    const json = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      accessRevoked?: boolean;
      error?: string;
      policy?: AgencyStockPolicy;
      stock?: AgencyStockSnapshot;
    };

    if (res.status === 403 && json.accessRevoked) {
      return {
        ok: false,
        accessRevoked: true,
        error:
          json.error ||
          'L’accès aux données du service de Gestion de Stock est désactivé pour cette agence.',
        source: 'server',
        policy: json.policy || {
          stockAccessEnabled: false,
          stockAccessMode: 'read',
          stockWorkspaceId: targetFallback,
        },
        stock: null,
      };
    }

    if (res.ok && json.ok && json.stock) {
      const policy = json.policy || {
        stockAccessEnabled: true,
        stockAccessMode: 'write' as const,
        stockWorkspaceId: json.stock.workspaceId || targetFallback,
      };

      // When inspecting the owner's own Stock workspace and server memory restarted cleanly,
      // supplement with cached local device Stock entries if the server has 0 items.
      if (
        json.stock.items.length === 0 &&
        policy.stockWorkspaceId === deviceId
      ) {
        const local = await loadLocalDeviceStockSnapshot(deviceId);
        if (local.items.length > 0 || local.invoices.length > 0 || local.suppliers.length > 0) {
          return {
            ok: true,
            source: 'local',
            policy,
            stock: {
              ...local,
              summary: computeStockSummary(local.items),
            },
          };
        }
      }

      return {
        ok: true,
        source: 'server',
        policy,
        stock: json.stock,
      };
    }
  } catch {
    // fall through to local snapshot
  }

  const local = await loadLocalDeviceStockSnapshot(deviceId);
  return {
    ok: true,
    source: local.items.length > 0 ? 'local' : 'empty',
    policy: {
      stockAccessEnabled: true,
      stockAccessMode: 'write',
      stockWorkspaceId: deviceId,
    },
    stock: local,
  };
}

export async function recordAgencyStockMovement(input: {
  agencyId: string;
  actorEmail?: string;
  itemId: string;
  type: StockMovementType;
  quantity: number;
  reason?: string;
  stockWorkspaceId?: string;
}): Promise<{ item: StockItem; movement: StockMovement }> {
  const deviceId = getOrCreateProfileDeviceId();

  if (typeof navigator !== 'undefined' && navigator.onLine !== false) {
    const res = await fetch(
      `${getBaseUrl()}/api/services/agencies/workspaces/${encodeURIComponent(input.agencyId)}/stock-movements`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          deviceId,
          actorEmail: input.actorEmail || '',
          itemId: input.itemId,
          type: input.type,
          quantity: input.quantity,
          reason: input.reason || '',
        }),
      }
    );
    const json = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      error?: string;
      item?: StockItem;
      movement?: StockMovement;
    };
    if (res.ok && json.item && json.movement) {
      return { item: json.item, movement: json.movement };
    }
    if (res.status === 403 || res.status === 400) {
      throw new Error(json.error || 'Action refusée sur le stock de cette agence.');
    }
  }

  // Fallback to direct local/stock service if the agency links to this device's stock
  if (!input.stockWorkspaceId || input.stockWorkspaceId === deviceId) {
    return recordStockMovement(input.itemId, {
      type: input.type,
      quantity: input.quantity,
      reason: input.reason || 'Mouvement depuis Agence',
    });
  }

  throw new Error('Connexion au serveur requise pour modifier le stock partagé.');
}
