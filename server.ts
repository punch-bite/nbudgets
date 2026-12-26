import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import express, { NextFunction, Request, Response } from 'express';
import { createServer as createViteServer } from 'vite';
import {
  apiFirewallInspectMiddleware,
  apiFirewallPreMiddleware,
  getPublicFirewallStatus,
  securityHeadersMiddleware,
} from './server/middleware/firewall.ts';
import { apiVersioningMiddleware } from './server/middleware/versioning.ts';
import {
  getUserProfileFromPostgres,
  isPostgresConfigured,
  isValidDeviceId,
  sanitizeProfileEmail,
  sanitizeProfileName,
  upsertUserProfileInPostgres,
} from './server/postgresProfile.ts';
import { createAdminServiceRouter } from './server/services/admin/adminService.ts';
import { createAgencyServiceRouter } from './server/services/agencies/agencyService.ts';
import {
  getServiceMetricsSnapshot,
  getStorageMode,
  recordServiceRequest,
} from './server/services/shared/storage.ts';
import { createStockServiceRouter } from './server/services/stock/stockService.ts';
import {
  createTelemetryServiceRouter,
  recordTelemetrySignal,
} from './server/services/telemetry/telemetryService.ts';
import {
  API_CURRENT_VERSION,
  API_SUPPORTED_VERSIONS,
  APP_VERSION,
  APP_VERSION_CODE,
  buildVersionManifest,
} from './shared/version.ts';

async function startServer() {
  const app = express();
  const port = Number(process.env.PORT) || 3000;

  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Global security headers & API firewall + v1 versioning pipeline
  app.use(securityHeadersMiddleware);
  app.use('/api', apiFirewallPreMiddleware);
  app.use(apiVersioningMiddleware);

  // Larger JSON allowance only for stock image/logo uploads; strict 128KB elsewhere
  app.use('/api/services/stock', express.json({ limit: '512kb' }));
  app.use(express.json({ limit: '128kb' }));
  app.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (err && typeof err === 'object' && 'type' in err && (err as { type?: string }).type === 'entity.too.large') {
      res.status(413).json({ ok: false, error: 'Charge utile trop volumineuse.' });
      return;
    }
    if (err instanceof SyntaxError && err && typeof err === 'object' && 'status' in err && (err as { status?: number }).status === 400) {
      res.status(400).json({ ok: false, error: 'Format JSON invalide.' });
      return;
    }
    next(err);
  });
  app.use('/api', apiFirewallInspectMiddleware);

  // Version & release discovery endpoint (available at /api/version and /api/v1/version)
  app.get('/api/version', (_req, res) => {
    res.json({
      ok: true,
      ...buildVersionManifest(),
      firewall: getPublicFirewallStatus(),
    });
  });

  // Gateway health & microservice discovery endpoint
  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      gateway: 'nbudget-api-gateway',
      version: APP_VERSION,
      versionCode: APP_VERSION_CODE,
      apiVersion: API_CURRENT_VERSION,
      supportedApiVersions: API_SUPPORTED_VERSIONS,
      firewall: getPublicFirewallStatus(),
      storage: getStorageMode(),
      postgresConfigured: isPostgresConfigured(),
      services: getServiceMetricsSnapshot().map((s) => ({
        id: s.id,
        prefix: s.prefix,
        status: s.status,
      })),
    });
  });

  // Microservice 1: Profile & Identity
  app.get('/api/profile', async (req, res) => {
    recordServiceRequest('profile');
    if (!isPostgresConfigured()) {
      res.status(503).json({
        ok: false,
        configured: false,
        error: 'Synchronisation du profil non configurée.',
      });
      return;
    }

    const deviceId = req.query.deviceId;
    if (!isValidDeviceId(deviceId)) {
      res.status(400).json({ ok: false, error: 'Identifiant appareil invalide.' });
      return;
    }

    try {
      const profile = await getUserProfileFromPostgres(deviceId);
      res.json({ ok: true, configured: true, profile });
    } catch {
      res.status(500).json({
        ok: false,
        error: 'Erreur lors de la lecture du profil.',
      });
    }
  });

  app.post('/api/profile', async (req, res) => {
    recordServiceRequest('profile');
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
      string,
      unknown
    >;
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

    // Mirror profile identity into telemetry so Admin always tracks named users
    void recordTelemetrySignal({
      deviceId,
      eventType: 'login_profile',
      serviceName: 'profile',
      userName: name,
      userEmail: email,
      ipAddress: String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim(),
      detail: 'Profil utilisateur enregistré',
    });

    if (!isPostgresConfigured()) {
      res.status(200).json({
        ok: true,
        configured: false,
        profile: { deviceId, name, email, updatedAt: Date.now() },
      });
      return;
    }

    try {
      const profile = await upsertUserProfileInPostgres({
        deviceId,
        name,
        email,
      });
      res.json({ ok: true, configured: true, profile });
    } catch {
      res.status(500).json({
        ok: false,
        error: 'Erreur lors de l’enregistrement du profil.',
      });
    }
  });

  // Microservice 2: Agences (isolated team workspaces & invitations)
  app.use('/api/services/agencies', createAgencyServiceRouter());

  // Microservice 3: Gestion de Stock (catalog, thresholds & movements)
  app.use('/api/services/stock', createStockServiceRouter());

  // Microservice 4: Télémétrie (connections, downloads, device inventory)
  app.use('/api/services/telemetry', createTelemetryServiceRouter());

  // Microservice 5: Administration (protected control plane)
  app.use('/api/services/admin', createAdminServiceRouter());

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('/confidentialite', (_req, res) => {
      res.sendFile(path.join(distDir, 'confidentialite.html'));
    });
    app.get('/mentions-legales', (_req, res) => {
      res.sendFile(path.join(distDir, 'mentions-legales.html'));
    });
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) {
        next();
        return;
      }
      const indexPath = path.join(distDir, 'index.html');
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(404).send('Build manquant.');
      }
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`N Budget API Gateway listening on http://0.0.0.0:${port}`);
  });
}

void startServer();
