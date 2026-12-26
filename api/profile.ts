import type { IncomingMessage, ServerResponse } from 'http';
import {
  getUserProfileFromPostgres,
  isPostgresConfigured,
  isValidDeviceId,
  sanitizeProfileEmail,
  sanitizeProfileName,
  upsertUserProfileInPostgres,
} from '../server/postgresProfile.ts';

import { API_CURRENT_VERSION, APP_VERSION } from '../shared/version.ts';

interface VercelRequest extends IncomingMessage {
  query?: Record<string, string | string[] | undefined>;
  body?: unknown;
}

interface VercelResponse extends ServerResponse {
  status: (code: number) => VercelResponse;
  json: (payload: unknown) => void;
}

async function readBody(req: VercelRequest): Promise<Record<string, unknown>> {
  if (req.body && typeof req.body === 'object') {
    return req.body as Record<string, unknown>;
  }
  if (typeof req.body === 'string') {
    try {
      const parsed: unknown = JSON.parse(req.body);
      return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
    } catch {
      return {};
    }
  }
  const chunks: Buffer[] = [];
  let totalBytes = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk));
    totalBytes += buf.length;
    if (totalBytes > 32 * 1024) break;
    chunks.push(buf);
  }
  if (chunks.length === 0) return {};
  try {
    const parsed: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-App-Version', APP_VERSION);
  res.setHeader('X-API-Version', API_CURRENT_VERSION);

  if (!isPostgresConfigured()) {
    res.status(503).json({
      ok: false,
      configured: false,
      error: 'Synchronisation du profil non configurée.',
    });
    return;
  }

  if (req.method === 'GET') {
    const rawId = req.query?.deviceId;
    const deviceId = Array.isArray(rawId) ? rawId[0] : rawId;
    if (!isValidDeviceId(deviceId)) {
      res.status(400).json({ ok: false, error: 'Identifiant appareil invalide.' });
      return;
    }

    try {
      const profile = await getUserProfileFromPostgres(deviceId);
      res.status(200).json({ ok: true, configured: true, profile });
    } catch {
      res.status(500).json({
        ok: false,
        error: 'Erreur lors de la lecture du profil.',
      });
    }
    return;
  }

  if (req.method === 'POST') {
    const body = await readBody(req);
    const deviceId = body.deviceId;
    const name = sanitizeProfileName(body.name);
    const email = sanitizeProfileEmail(body.email);

    if (!isValidDeviceId(deviceId)) {
      res.status(400).json({ ok: false, error: 'Identifiant appareil invalide.' });
      return;
    }
    if (!email) {
      res.status(400).json({ ok: false, error: 'Adresse e-mail invalide.' });
      return;
    }

    try {
      const profile = await upsertUserProfileInPostgres({
        deviceId,
        name,
        email,
      });
      res.status(200).json({ ok: true, configured: true, profile });
    } catch {
      res.status(500).json({
        ok: false,
        error: 'Erreur lors de l’enregistrement du profil.',
      });
    }
    return;
  }

  res.status(405).json({ ok: false, error: 'Méthode non autorisée.' });
}
