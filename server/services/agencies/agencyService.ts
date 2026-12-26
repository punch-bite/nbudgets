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
import {
  StockMovementType,
  applyWorkspaceStockMovement,
  getWorkspaceStockSnapshot,
} from '../stock/stockService.ts';

export type AgencyStockAccessMode = 'read' | 'write';

export interface AgencyWorkspaceRecord {
  id: string;
  ownerDeviceId: string;
  name: string;
  currency: string;
  ownerEmail: string;
  memberCount: number;
  projectCount: number;
  stockAccessEnabled: boolean;
  stockAccessMode: AgencyStockAccessMode;
  stockWorkspaceId: string;
  createdAt: number;
  updatedAt: number;
}

export interface AgencyInvitationRecord {
  id: string;
  workspaceId: string;
  workspaceName: string;
  email: string;
  role: string;
  invitedByDeviceId: string;
  createdAt: number;
}

const memoryWorkspaces = new Map<string, AgencyWorkspaceRecord>();
const memoryInvitations: AgencyInvitationRecord[] = [];

function normalizeStockAccessMode(raw: unknown): AgencyStockAccessMode {
  return raw === 'read' ? 'read' : 'write';
}

function mapAgencyWorkspaceRow(r: {
  id: string;
  owner_device_id: string;
  name: string;
  currency: string;
  owner_email: string;
  member_count: number;
  project_count: number;
  stock_access_enabled?: boolean | null;
  stock_access_mode?: string | null;
  stock_workspace_id?: string | null;
  created_at: Date | string;
  updated_at: Date | string;
}): AgencyWorkspaceRecord {
  const stockWs = isValidUuid(r.stock_workspace_id)
    ? r.stock_workspace_id.trim()
    : r.owner_device_id;
  return {
    id: r.id,
    ownerDeviceId: r.owner_device_id,
    name: r.name,
    currency: r.currency,
    ownerEmail: r.owner_email,
    memberCount: Number(r.member_count) || 1,
    projectCount: Number(r.project_count) || 0,
    stockAccessEnabled: r.stock_access_enabled !== false,
    stockAccessMode: normalizeStockAccessMode(r.stock_access_mode),
    stockWorkspaceId: stockWs,
    createdAt: new Date(r.created_at).getTime(),
    updatedAt: new Date(r.updated_at).getTime(),
  };
}

async function getAgencyWorkspaceById(id: string): Promise<AgencyWorkspaceRecord | null> {
  const cleanId = sanitizeText(id, 128);
  if (!cleanId) return null;

  const pool = getSharedPostgresPool();
  if (pool) {
    try {
      await ensureMicroservicesSchema(pool);
      const res = await pool.query<{
        id: string;
        owner_device_id: string;
        name: string;
        currency: string;
        owner_email: string;
        member_count: number;
        project_count: number;
        stock_access_enabled: boolean;
        stock_access_mode: string;
        stock_workspace_id: string;
        created_at: Date | string;
        updated_at: Date | string;
      }>(`SELECT * FROM agency_workspaces WHERE id = $1 LIMIT 1;`, [cleanId]);
      if (res.rows[0]) {
        return mapAgencyWorkspaceRow(res.rows[0]);
      }
      return null;
    } catch {
      // fall through to memory
    }
  }

  return memoryWorkspaces.get(cleanId) || null;
}

async function isAuthorizedAgencyStockMember(
  agency: AgencyWorkspaceRecord,
  deviceId: string,
  actorEmail: string
): Promise<boolean> {
  if (agency.ownerDeviceId === deviceId) return true;
  const cleanEmail = sanitizeEmail(actorEmail);
  if (!cleanEmail) return false;
  if (agency.ownerEmail && agency.ownerEmail.toLowerCase() === cleanEmail) {
    return true;
  }

  const pool = getSharedPostgresPool();
  if (pool) {
    try {
      await ensureMicroservicesSchema(pool);
      const res = await pool.query<{ count: string }>(
        `SELECT COUNT(*)::text AS count FROM agency_invitations WHERE workspace_id = $1 AND LOWER(email) = $2;`,
        [agency.id, cleanEmail]
      );
      return Number(res.rows[0]?.count || 0) > 0;
    } catch {
      // fall through
    }
  }

  return memoryInvitations.some(
    (inv) => inv.workspaceId === agency.id && inv.email.toLowerCase() === cleanEmail
  );
}

export async function getAgenciesSummaryForAdmin(): Promise<{
  totalWorkspaces: number;
  totalInvitations: number;
  workspaces: AgencyWorkspaceRecord[];
  invitations: AgencyInvitationRecord[];
}> {
  const pool = getSharedPostgresPool();
  if (pool) {
    try {
      await ensureMicroservicesSchema(pool);
      const [wsRes, invCountRes, invRowsRes] = await Promise.all([
        pool.query<{
          id: string;
          owner_device_id: string;
          name: string;
          currency: string;
          owner_email: string;
          member_count: number;
          project_count: number;
          stock_access_enabled: boolean;
          stock_access_mode: string;
          stock_workspace_id: string;
          created_at: Date | string;
          updated_at: Date | string;
        }>(`SELECT * FROM agency_workspaces ORDER BY updated_at DESC LIMIT 200;`),
        pool.query<{ count: string }>(`SELECT COUNT(*)::text AS count FROM agency_invitations;`),
        pool.query<{
          id: string;
          workspace_id: string;
          workspace_name: string;
          email: string;
          role: string;
          invited_by_device_id: string;
          created_at: Date | string;
        }>(`SELECT * FROM agency_invitations ORDER BY created_at DESC LIMIT 120;`),
      ]);
      const workspaces = wsRes.rows.map(mapAgencyWorkspaceRow);
      const invitations: AgencyInvitationRecord[] = invRowsRes.rows.map((r) => ({
        id: r.id,
        workspaceId: r.workspace_id,
        workspaceName: r.workspace_name,
        email: r.email,
        role: r.role,
        invitedByDeviceId: r.invited_by_device_id,
        createdAt: new Date(r.created_at).getTime(),
      }));
      return {
        totalWorkspaces: workspaces.length,
        totalInvitations: Number(invCountRes.rows[0]?.count || invitations.length),
        workspaces,
        invitations,
      };
    } catch {
      // fall through to memory
    }
  }

  const workspaces = Array.from(memoryWorkspaces.values()).sort(
    (a, b) => b.updatedAt - a.updatedAt
  );
  return {
    totalWorkspaces: workspaces.length,
    totalInvitations: memoryInvitations.length,
    workspaces,
    invitations: memoryInvitations.slice(0, 120),
  };
}

export async function updateAgencyStockAccessForAdmin(
  agencyId: string,
  patch: {
    stockAccessEnabled?: boolean;
    stockAccessMode?: AgencyStockAccessMode;
    stockWorkspaceId?: string;
  }
): Promise<AgencyWorkspaceRecord | null> {
  const cleanId = sanitizeText(agencyId, 128);
  if (!cleanId) return null;

  const existing = await getAgencyWorkspaceById(cleanId);
  if (!existing) return null;

  const nextEnabled =
    typeof patch.stockAccessEnabled === 'boolean'
      ? patch.stockAccessEnabled
      : existing.stockAccessEnabled;
  const nextMode: AgencyStockAccessMode = patch.stockAccessMode
    ? normalizeStockAccessMode(patch.stockAccessMode)
    : existing.stockAccessMode;
  const nextStockWs =
    typeof patch.stockWorkspaceId === 'string' && isValidUuid(patch.stockWorkspaceId)
      ? patch.stockWorkspaceId.trim()
      : existing.stockWorkspaceId || existing.ownerDeviceId;

  const pool = getSharedPostgresPool();
  if (pool) {
    try {
      await ensureMicroservicesSchema(pool);
      const res = await pool.query<{
        id: string;
        owner_device_id: string;
        name: string;
        currency: string;
        owner_email: string;
        member_count: number;
        project_count: number;
        stock_access_enabled: boolean;
        stock_access_mode: string;
        stock_workspace_id: string;
        created_at: Date | string;
        updated_at: Date | string;
      }>(
        `
          UPDATE agency_workspaces
          SET stock_access_enabled = $2,
              stock_access_mode = $3,
              stock_workspace_id = $4,
              updated_at = NOW()
          WHERE id = $1
          RETURNING *;
        `,
        [cleanId, nextEnabled, nextMode, nextStockWs]
      );
      if (res.rows[0]) {
        return mapAgencyWorkspaceRow(res.rows[0]);
      }
      return null;
    } catch {
      return null;
    }
  }

  const updated: AgencyWorkspaceRecord = {
    ...existing,
    stockAccessEnabled: nextEnabled,
    stockAccessMode: nextMode,
    stockWorkspaceId: nextStockWs,
    updatedAt: Date.now(),
  };
  memoryWorkspaces.set(cleanId, updated);
  return updated;
}

export function createAgencyServiceRouter(): Router {
  const router = express.Router();

  router.use((_req, _res, next) => {
    recordServiceRequest('agencies');
    next();
  });

  router.get('/health', async (_req, res) => {
    const summary = await getAgenciesSummaryForAdmin();
    res.json({
      ok: true,
      service: 'agencies',
      storage: getStorageMode(),
      workspaces: summary.totalWorkspaces,
      invitations: summary.totalInvitations,
    });
  });

  router.get('/workspaces', async (req, res) => {
    const ownerDeviceId = req.query.deviceId;
    if (!isValidUuid(ownerDeviceId)) {
      res.status(400).json({ ok: false, error: 'Identifiant appareil invalide.' });
      return;
    }

    const pool = getSharedPostgresPool();
    if (pool) {
      try {
        await ensureMicroservicesSchema(pool);
        const result = await pool.query<{
          id: string;
          owner_device_id: string;
          name: string;
          currency: string;
          owner_email: string;
          member_count: number;
          project_count: number;
          stock_access_enabled: boolean;
          stock_access_mode: string;
          stock_workspace_id: string;
          created_at: Date | string;
          updated_at: Date | string;
        }>(
          `SELECT * FROM agency_workspaces WHERE owner_device_id = $1 ORDER BY updated_at DESC LIMIT 100;`,
          [ownerDeviceId.trim()]
        );
        res.json({
          ok: true,
          workspaces: result.rows.map(mapAgencyWorkspaceRow),
        });
        return;
      } catch {
        res.status(500).json({ ok: false, error: 'Lecture des agences impossible.' });
        return;
      }
    }

    const list = Array.from(memoryWorkspaces.values())
      .filter((w) => w.ownerDeviceId === ownerDeviceId.trim())
      .sort((a, b) => b.updatedAt - a.updatedAt);
    res.json({ ok: true, workspaces: list });
  });

  router.post('/workspaces', async (req, res) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
      string,
      unknown
    >;
    const id = sanitizeText(body.id, 128);
    const ownerDeviceId = body.ownerDeviceId;
    const name = sanitizeText(body.name, 120);
    const currency = sanitizeText(body.currency || 'EUR', 10).toUpperCase() || 'EUR';
    const ownerEmail = sanitizeEmail(body.ownerEmail);
    const memberCount = Math.round(sanitizeNumber(body.memberCount, 1, 1, 5000));
    const projectCount = Math.round(sanitizeNumber(body.projectCount, 0, 0, 5000));
    const requestedStockWs = isValidUuid(body.stockWorkspaceId)
      ? body.stockWorkspaceId.trim()
      : '';

    if (!id || !/^[a-zA-Z0-9_-]{3,128}$/.test(id)) {
      res.status(400).json({ ok: false, error: 'Identifiant agence invalide.' });
      return;
    }
    if (!isValidUuid(ownerDeviceId)) {
      res.status(400).json({ ok: false, error: 'Identifiant appareil invalide.' });
      return;
    }
    if (!name) {
      res.status(400).json({ ok: false, error: 'Nom d’agence requis.' });
      return;
    }

    const cleanDeviceId = ownerDeviceId.trim();
    const initialStockWs = requestedStockWs || cleanDeviceId;

    const pool = getSharedPostgresPool();
    if (pool) {
      try {
        await ensureMicroservicesSchema(pool);
        const result = await pool.query<{
          id: string;
          owner_device_id: string;
          name: string;
          currency: string;
          owner_email: string;
          member_count: number;
          project_count: number;
          stock_access_enabled: boolean;
          stock_access_mode: string;
          stock_workspace_id: string;
          created_at: Date | string;
          updated_at: Date | string;
        }>(
          `
            INSERT INTO agency_workspaces (
              id, owner_device_id, name, currency, owner_email, member_count, project_count,
              stock_access_enabled, stock_access_mode, stock_workspace_id, updated_at
            )
            VALUES ($1, $2, $3, $4, $5, $6, $7, TRUE, 'write', $8, NOW())
            ON CONFLICT (id) DO UPDATE SET
              name = EXCLUDED.name,
              currency = EXCLUDED.currency,
              owner_email = CASE WHEN EXCLUDED.owner_email <> '' THEN EXCLUDED.owner_email ELSE agency_workspaces.owner_email END,
              member_count = EXCLUDED.member_count,
              project_count = EXCLUDED.project_count,
              stock_workspace_id = CASE
                WHEN agency_workspaces.stock_workspace_id = '' THEN EXCLUDED.stock_workspace_id
                ELSE agency_workspaces.stock_workspace_id
              END,
              updated_at = NOW()
            WHERE agency_workspaces.owner_device_id = EXCLUDED.owner_device_id
            RETURNING *;
          `,
          [id, cleanDeviceId, name, currency, ownerEmail, memberCount, projectCount, initialStockWs]
        );
        if (result.rowCount === 0) {
          res.status(403).json({ ok: false, error: 'Accès refusé à cet espace agence.' });
          return;
        }
        res.json({
          ok: true,
          workspace: mapAgencyWorkspaceRow(result.rows[0]),
        });
        return;
      } catch {
        res.status(500).json({ ok: false, error: 'Enregistrement agence impossible.' });
        return;
      }
    }

    const existing = memoryWorkspaces.get(id);
    if (existing && existing.ownerDeviceId !== cleanDeviceId) {
      res.status(403).json({ ok: false, error: 'Accès refusé à cet espace agence.' });
      return;
    }
    const now = Date.now();
    const record: AgencyWorkspaceRecord = {
      id,
      ownerDeviceId: cleanDeviceId,
      name,
      currency,
      ownerEmail: ownerEmail || existing?.ownerEmail || '',
      memberCount,
      projectCount,
      stockAccessEnabled: existing ? existing.stockAccessEnabled : true,
      stockAccessMode: existing ? existing.stockAccessMode : 'write',
      stockWorkspaceId: existing?.stockWorkspaceId || initialStockWs,
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    };
    memoryWorkspaces.set(id, record);
    res.json({ ok: true, workspace: record });
  });

  // Agency <-> Stock Management bridge: read agency-linked stock service data
  router.get('/workspaces/:id/stock-data', async (req, res) => {
    const id = sanitizeText(req.params.id, 128);
    const deviceId = req.query.deviceId;
    const fallbackWorkspaceId = req.query.fallbackWorkspaceId;

    if (!id || !/^[a-zA-Z0-9_-]{3,128}$/.test(id)) {
      res.status(400).json({ ok: false, error: 'Identifiant agence invalide.' });
      return;
    }
    if (!isValidUuid(deviceId)) {
      res.status(400).json({ ok: false, error: 'Identifiant appareil invalide.' });
      return;
    }

    const agency = await getAgencyWorkspaceById(id);
    if (agency && !agency.stockAccessEnabled) {
      res.status(403).json({
        ok: false,
        accessRevoked: true,
        policy: {
          stockAccessEnabled: false,
          stockAccessMode: agency.stockAccessMode,
          stockWorkspaceId: agency.stockWorkspaceId || agency.ownerDeviceId,
        },
        error: 'L’accès aux données de Gestion de Stock est suspendu par l’administration pour cette agence.',
      });
      return;
    }

    const targetStockWorkspaceId =
      (agency?.stockWorkspaceId && isValidUuid(agency.stockWorkspaceId)
        ? agency.stockWorkspaceId.trim()
        : '') ||
      (agency?.ownerDeviceId && isValidUuid(agency.ownerDeviceId)
        ? agency.ownerDeviceId.trim()
        : '') ||
      (isValidUuid(fallbackWorkspaceId) ? fallbackWorkspaceId.trim() : deviceId.trim());

    const stock = await getWorkspaceStockSnapshot(targetStockWorkspaceId);
    res.json({
      ok: true,
      policy: {
        stockAccessEnabled: agency ? agency.stockAccessEnabled : true,
        stockAccessMode: agency ? agency.stockAccessMode : 'write',
        stockWorkspaceId: targetStockWorkspaceId,
      },
      stock,
    });
  });

  // Agency <-> Stock Management bridge: record stock movement when write access is enabled
  router.post('/workspaces/:id/stock-movements', async (req, res) => {
    const id = sanitizeText(req.params.id, 128);
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
      string,
      unknown
    >;
    const deviceId = body.deviceId;
    const actorEmail = sanitizeEmail(body.actorEmail);
    const itemId = sanitizeText(body.itemId, 64);
    const rawType = sanitizeText(body.type, 24);
    const type: StockMovementType | null =
      rawType === 'in' || rawType === 'out' || rawType === 'adjustment' ? rawType : null;
    const quantity = sanitizeNumber(body.quantity, -1, 0, 1e9);
    const reason = sanitizeText(body.reason, 160);

    if (!id || !/^[a-zA-Z0-9_-]{3,128}$/.test(id)) {
      res.status(400).json({ ok: false, error: 'Identifiant agence invalide.' });
      return;
    }
    if (!isValidUuid(deviceId) || !itemId || !type || quantity < 0) {
      res.status(400).json({ ok: false, error: 'Paramètres du mouvement stock invalides.' });
      return;
    }

    const agency = await getAgencyWorkspaceById(id);
    if (!agency) {
      res.status(404).json({ ok: false, error: 'Espace agence introuvable.' });
      return;
    }
    if (!agency.stockAccessEnabled) {
      res.status(403).json({
        ok: false,
        accessRevoked: true,
        error: 'L’accès au service Stock est désactivé pour cette agence.',
      });
      return;
    }
    if (agency.stockAccessMode !== 'write') {
      res.status(403).json({
        ok: false,
        readOnly: true,
        error: 'Cette agence dispose uniquement d’un accès en lecture seule au Stock.',
      });
      return;
    }

    const authorized = await isAuthorizedAgencyStockMember(agency, deviceId.trim(), actorEmail);
    if (!authorized) {
      res.status(403).json({
        ok: false,
        error: 'Autorisation insuffisante pour modifier le stock de cette agence.',
      });
      return;
    }

    const targetStockWorkspaceId = agency.stockWorkspaceId || agency.ownerDeviceId;
    const result = await applyWorkspaceStockMovement({
      workspaceId: targetStockWorkspaceId,
      itemId,
      type,
      quantity,
      reason: reason || `Agence ${agency.name}`,
    });

    if (!result.ok) {
      res.status(result.status).json({ ok: false, error: result.error });
      return;
    }
    res.status(201).json({ ok: true, item: result.item, movement: result.movement });
  });

  router.post('/invitations', async (req, res) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
      string,
      unknown
    >;
    const workspaceId = sanitizeText(body.workspaceId, 128);
    const workspaceName = sanitizeText(body.workspaceName, 120);
    const email = sanitizeEmail(body.email);
    const role = sanitizeText(body.role || 'member', 32);
    const invitedByDeviceId = body.invitedByDeviceId;

    if (!workspaceId || !workspaceName || !email || !isValidUuid(invitedByDeviceId)) {
      res.status(400).json({ ok: false, error: 'Données d’invitation invalides.' });
      return;
    }

    const invId = crypto.randomUUID();
    const pool = getSharedPostgresPool();
    if (pool) {
      try {
        await ensureMicroservicesSchema(pool);
        await pool.query(
          `
            INSERT INTO agency_invitations (id, workspace_id, workspace_name, email, role, invited_by_device_id)
            VALUES ($1, $2, $3, $4, $5, $6);
          `,
          [invId, workspaceId, workspaceName, email, role, invitedByDeviceId.trim()]
        );
        res.status(201).json({ ok: true, id: invId });
        return;
      } catch {
        res.status(500).json({ ok: false, error: 'Enregistrement invitation impossible.' });
        return;
      }
    }

    memoryInvitations.unshift({
      id: invId,
      workspaceId,
      workspaceName,
      email,
      role,
      invitedByDeviceId: invitedByDeviceId.trim(),
      createdAt: Date.now(),
    });
    if (memoryInvitations.length > 500) {
      memoryInvitations.length = 500;
    }
    res.status(201).json({ ok: true, id: invId });
  });

  router.delete('/workspaces/:id', async (req, res) => {
    const id = sanitizeText(req.params.id, 128);
    const ownerDeviceId = req.query.deviceId;
    if (!id || !isValidUuid(ownerDeviceId)) {
      res.status(400).json({ ok: false, error: 'Paramètres invalides.' });
      return;
    }

    const pool = getSharedPostgresPool();
    if (pool) {
      try {
        await ensureMicroservicesSchema(pool);
        const del = await pool.query(
          `DELETE FROM agency_workspaces WHERE id = $1 AND owner_device_id = $2;`,
          [id, ownerDeviceId.trim()]
        );
        if ((del.rowCount || 0) === 0) {
          res.status(404).json({ ok: false, error: 'Agence introuvable.' });
          return;
        }
        res.json({ ok: true });
        return;
      } catch {
        res.status(500).json({ ok: false, error: 'Suppression impossible.' });
        return;
      }
    }

    const existing = memoryWorkspaces.get(id);
    if (!existing || existing.ownerDeviceId !== ownerDeviceId.trim()) {
      res.status(404).json({ ok: false, error: 'Agence introuvable.' });
      return;
    }
    memoryWorkspaces.delete(id);
    res.json({ ok: true });
  });

  return router;
}
