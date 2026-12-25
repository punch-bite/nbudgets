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

export interface AgencyWorkspaceRecord {
  id: string;
  ownerDeviceId: string;
  name: string;
  currency: string;
  ownerEmail: string;
  memberCount: number;
  projectCount: number;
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

export async function getAgenciesSummaryForAdmin(): Promise<{
  totalWorkspaces: number;
  totalInvitations: number;
  workspaces: AgencyWorkspaceRecord[];
}> {
  const pool = getSharedPostgresPool();
  if (pool) {
    try {
      await ensureMicroservicesSchema(pool);
      const [wsRes, invRes] = await Promise.all([
        pool.query<{
          id: string;
          owner_device_id: string;
          name: string;
          currency: string;
          owner_email: string;
          member_count: number;
          project_count: number;
          created_at: Date | string;
          updated_at: Date | string;
        }>(`SELECT * FROM agency_workspaces ORDER BY updated_at DESC LIMIT 200;`),
        pool.query<{ count: string }>(`SELECT COUNT(*)::text AS count FROM agency_invitations;`),
      ]);
      const workspaces: AgencyWorkspaceRecord[] = wsRes.rows.map((r) => ({
        id: r.id,
        ownerDeviceId: r.owner_device_id,
        name: r.name,
        currency: r.currency,
        ownerEmail: r.owner_email,
        memberCount: Number(r.member_count) || 1,
        projectCount: Number(r.project_count) || 0,
        createdAt: new Date(r.created_at).getTime(),
        updatedAt: new Date(r.updated_at).getTime(),
      }));
      return {
        totalWorkspaces: workspaces.length,
        totalInvitations: Number(invRes.rows[0]?.count || 0),
        workspaces,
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
  };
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
          created_at: Date | string;
          updated_at: Date | string;
        }>(
          `SELECT * FROM agency_workspaces WHERE owner_device_id = $1 ORDER BY updated_at DESC LIMIT 100;`,
          [ownerDeviceId.trim()]
        );
        res.json({
          ok: true,
          workspaces: result.rows.map((r) => ({
            id: r.id,
            ownerDeviceId: r.owner_device_id,
            name: r.name,
            currency: r.currency,
            ownerEmail: r.owner_email,
            memberCount: Number(r.member_count) || 1,
            projectCount: Number(r.project_count) || 0,
            createdAt: new Date(r.created_at).getTime(),
            updatedAt: new Date(r.updated_at).getTime(),
          })),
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
          created_at: Date | string;
          updated_at: Date | string;
        }>(
          `
            INSERT INTO agency_workspaces (id, owner_device_id, name, currency, owner_email, member_count, project_count, updated_at)
            VALUES ($1, $2, $3, $4, $5, $6, $7, NOW())
            ON CONFLICT (id) DO UPDATE SET
              name = EXCLUDED.name,
              currency = EXCLUDED.currency,
              owner_email = CASE WHEN EXCLUDED.owner_email <> '' THEN EXCLUDED.owner_email ELSE agency_workspaces.owner_email END,
              member_count = EXCLUDED.member_count,
              project_count = EXCLUDED.project_count,
              updated_at = NOW()
            WHERE agency_workspaces.owner_device_id = EXCLUDED.owner_device_id
            RETURNING *;
          `,
          [id, ownerDeviceId.trim(), name, currency, ownerEmail, memberCount, projectCount]
        );
        if (result.rowCount === 0) {
          res.status(403).json({ ok: false, error: 'Accès refusé à cet espace agence.' });
          return;
        }
        const r = result.rows[0];
        res.json({
          ok: true,
          workspace: {
            id: r.id,
            ownerDeviceId: r.owner_device_id,
            name: r.name,
            currency: r.currency,
            ownerEmail: r.owner_email,
            memberCount: Number(r.member_count) || 1,
            projectCount: Number(r.project_count) || 0,
            createdAt: new Date(r.created_at).getTime(),
            updatedAt: new Date(r.updated_at).getTime(),
          },
        });
        return;
      } catch {
        res.status(500).json({ ok: false, error: 'Enregistrement agence impossible.' });
        return;
      }
    }

    const existing = memoryWorkspaces.get(id);
    if (existing && existing.ownerDeviceId !== ownerDeviceId.trim()) {
      res.status(403).json({ ok: false, error: 'Accès refusé à cet espace agence.' });
      return;
    }
    const now = Date.now();
    const record: AgencyWorkspaceRecord = {
      id,
      ownerDeviceId: ownerDeviceId.trim(),
      name,
      currency,
      ownerEmail: ownerEmail || existing?.ownerEmail || '',
      memberCount,
      projectCount,
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    };
    memoryWorkspaces.set(id, record);
    res.json({ ok: true, workspace: record });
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
