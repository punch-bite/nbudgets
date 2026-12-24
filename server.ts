import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import {
  getUserProfileFromPostgres,
  isPostgresConfigured,
  isValidDeviceId,
  sanitizeProfileEmail,
  sanitizeProfileName,
  upsertUserProfileInPostgres,
} from './server/postgresProfile.ts';

async function startServer() {
  const app = express();
  const port = Number(process.env.PORT) || 3000;

  app.set('trust proxy', 1);
  app.use(express.json({ limit: '32kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      postgresConfigured: isPostgresConfigured(),
    });
  });

  app.get('/api/profile', async (req, res) => {
    if (!isPostgresConfigured()) {
      res.status(503).json({
        ok: false,
        configured: false,
        error: 'Base de données PostgreSQL non configurée.',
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
    if (!isPostgresConfigured()) {
      res.status(503).json({
        ok: false,
        configured: false,
        error: 'Base de données PostgreSQL non configurée.',
      });
      return;
    }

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
    console.log(`N Budget server listening on http://0.0.0.0:${port}`);
  });
}

void startServer();
