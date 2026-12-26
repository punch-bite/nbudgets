import { NextFunction, Request, Response } from 'express';
import {
  API_CURRENT_VERSION,
  API_SUPPORTED_VERSIONS,
  APP_VERSION,
} from '../../shared/version.ts';

const SUPPORTED_SET: ReadonlySet<string> = new Set(API_SUPPORTED_VERSIONS);
const VERSION_PREFIX_RE = /^\/api\/(v[0-9]+)(\/.*)?$/i;

/**
 * Normalizes versioned API paths (/api/v1/* -> /api/*), validates requested API versions,
 * and attaches standard version headers on every /api/* response.
 */
export function apiVersioningMiddleware(req: Request, res: Response, next: NextFunction): void {
  if (req.path !== '/api' && !req.path.startsWith('/api/')) {
    next();
    return;
  }

  let activeVersion = API_CURRENT_VERSION;

  const headerVersion =
    typeof req.headers['accept-version'] === 'string'
      ? req.headers['accept-version'].trim().toLowerCase()
      : '';
  if (headerVersion) {
    if (!SUPPORTED_SET.has(headerVersion)) {
      res.status(400).json({
        ok: false,
        error: `Version API non supportée (${headerVersion}).`,
        currentVersion: API_CURRENT_VERSION,
        supportedVersions: API_SUPPORTED_VERSIONS,
      });
      return;
    }
    activeVersion = headerVersion;
  }

  const match = VERSION_PREFIX_RE.exec(req.originalUrl.split('?')[0]);
  if (match) {
    const pathVersion = match[1].toLowerCase();
    if (!SUPPORTED_SET.has(pathVersion)) {
      res.status(404).json({
        ok: false,
        error: `Version API inconnue (${pathVersion}).`,
        currentVersion: API_CURRENT_VERSION,
        supportedVersions: API_SUPPORTED_VERSIONS,
      });
      return;
    }
    activeVersion = pathVersion;
    const remainder = match[2] || '';
    const queryIdx = req.url.indexOf('?');
    const qs = queryIdx >= 0 ? req.url.slice(queryIdx) : '';
    req.url = `/api${remainder}${qs}`;
  }

  res.setHeader('X-App-Version', APP_VERSION);
  res.setHeader('X-API-Version', activeVersion);
  res.setHeader('API-Supported-Versions', API_SUPPORTED_VERSIONS.join(', '));
  res.setHeader('Cache-Control', 'no-store');
  next();
}
