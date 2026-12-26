import crypto from 'crypto';
import { NextFunction, Request, Response } from 'express';
import { APP_VERSION } from '../../shared/version.ts';

export type FirewallBlockCategory =
  | 'xss'
  | 'sqli'
  | 'traversal'
  | 'prototype_pollution'
  | 'scanner'
  | 'method'
  | 'payload_size'
  | 'rate_limit';

export interface FirewallBlockedEvent {
  id: string;
  timestamp: number;
  category: FirewallBlockCategory;
  rule: string;
  method: string;
  path: string;
  clientIpMasked: string;
}

export interface FirewallMetricsSnapshot {
  enabled: boolean;
  mode: 'enforce';
  startedAt: number;
  uptimeSeconds: number;
  rulesCount: number;
  totalInspected: number;
  blockedRequests: number;
  rateLimitedRequests: number;
  blockedByCategory: Record<FirewallBlockCategory, number>;
  rateLimits: {
    readPerMin: number;
    writePerMin: number;
    authPerMin: number;
  };
  recentBlocked: FirewallBlockedEvent[];
}

const ALLOWED_METHODS = new Set(['GET', 'HEAD', 'OPTIONS', 'POST', 'PUT', 'PATCH', 'DELETE']);
const POISON_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const IMAGE_DATA_KEYS = new Set(['imageDataUrl', 'logoDataUrl', 'avatarDataUrl']);

const SCANNER_UA_SIGNATURES = [
  'sqlmap',
  'nikto',
  'acunetix',
  'nessus',
  'masscan',
  'zgrab',
  'gobuster',
  'dirbuster',
  'wpscan',
  'hydra',
];

const XSS_TOKENS = [
  '<script',
  '</script',
  'javascript:',
  'vbscript:',
  '<iframe',
  '<object',
  '<embed',
  'onerror=',
  'onload=',
  'onmouseover=',
  'onfocus=',
  'document.cookie',
];

const SQLI_TOKENS = [
  'union select',
  'union all select',
  "' or '1'='1",
  "' or 1=1",
  '" or "1"="1',
  '; drop table',
  '; delete from',
  '; truncate table',
  'xp_cmdshell',
  'information_schema',
  'waitfor delay',
  'benchmark(',
  'pg_sleep(',
];

const TRAVERSAL_TOKENS = ['../', '..\\', '%2e%2e', '%252e', '\0', '%00'];

const RATE_WINDOW_MS = 60_000;
const RATE_LIMIT_READ = 240;
const RATE_LIMIT_WRITE = 90;
const RATE_LIMIT_AUTH = 25;
const MAX_URL_LENGTH = 2048;
const MAX_RECENT_EVENTS = 40;
const MAX_INSPECT_STRING = 2048;

interface RateBucket {
  count: number;
  resetAt: number;
}

const rateBuckets = new Map<string, RateBucket>();
let lastBucketCleanupAt = Date.now();

const firewallStats = {
  startedAt: Date.now(),
  totalInspected: 0,
  blockedRequests: 0,
  rateLimitedRequests: 0,
  blockedByCategory: {
    xss: 0,
    sqli: 0,
    traversal: 0,
    prototype_pollution: 0,
    scanner: 0,
    method: 0,
    payload_size: 0,
    rate_limit: 0,
  } as Record<FirewallBlockCategory, number>,
  recentBlocked: [] as FirewallBlockedEvent[],
};

function sanitizeLogText(value: string, maxLen = 120): string {
  let out = '';
  for (let i = 0; i < value.length && out.length < maxLen; i++) {
    const code = value.charCodeAt(i);
    if (code >= 32 && code !== 127) {
      out += value[i];
    }
  }
  return out;
}

function getRawClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  const raw =
    typeof forwarded === 'string'
      ? forwarded.split(',')[0].trim()
      : Array.isArray(forwarded) && forwarded.length > 0
        ? forwarded[0].trim()
        : req.ip || req.socket.remoteAddress || 'unknown';
  return raw.replace(/^::ffff:/, '').slice(0, 64) || 'unknown';
}

function maskClientIp(ip: string): string {
  if (!ip || ip === 'unknown') return 'anonyme';
  if (ip.includes('.')) {
    const parts = ip.split('.');
    if (parts.length === 4) {
      return `${parts[0]}.${parts[1]}.${parts[2]}.xxx`;
    }
  }
  if (ip.includes(':')) {
    const parts = ip.split(':').filter(Boolean);
    return `${parts.slice(0, 3).join(':')}::xxx`;
  }
  return 'client';
}

function recordBlockedEvent(
  req: Request,
  category: FirewallBlockCategory,
  rule: string
): void {
  firewallStats.blockedRequests += 1;
  if (category === 'rate_limit') {
    firewallStats.rateLimitedRequests += 1;
  }
  firewallStats.blockedByCategory[category] =
    (firewallStats.blockedByCategory[category] || 0) + 1;

  const pathOnly = sanitizeLogText((req.originalUrl || req.url || '/').split('?')[0], 96);
  const evt: FirewallBlockedEvent = {
    id: crypto.randomUUID(),
    timestamp: Date.now(),
    category,
    rule: sanitizeLogText(rule, 64),
    method: sanitizeLogText(req.method.toUpperCase(), 12),
    path: pathOnly,
    clientIpMasked: maskClientIp(getRawClientIp(req)),
  };

  firewallStats.recentBlocked.unshift(evt);
  if (firewallStats.recentBlocked.length > MAX_RECENT_EVENTS) {
    firewallStats.recentBlocked.length = MAX_RECENT_EVENTS;
  }
}

function pruneRateBucketsIfNeeded(now: number): void {
  if (now - lastBucketCleanupAt < 60_000 && rateBuckets.size < 2000) return;
  lastBucketCleanupAt = now;
  for (const [key, bucket] of rateBuckets.entries()) {
    if (now > bucket.resetAt) {
      rateBuckets.delete(key);
    }
  }
}

function checkRateLimit(
  ip: string,
  scope: 'auth' | 'write' | 'read',
  limit: number
): { allowed: boolean; remaining: number; resetSec: number } {
  const now = Date.now();
  pruneRateBucketsIfNeeded(now);

  const key = `${scope}:${ip}`;
  let bucket = rateBuckets.get(key);
  if (!bucket || now > bucket.resetAt) {
    bucket = { count: 1, resetAt: now + RATE_WINDOW_MS };
    rateBuckets.set(key, bucket);
    return {
      allowed: true,
      remaining: Math.max(0, limit - 1),
      resetSec: Math.ceil(RATE_WINDOW_MS / 1000),
    };
  }

  bucket.count += 1;
  const resetSec = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
  if (bucket.count > limit) {
    return { allowed: false, remaining: 0, resetSec };
  }
  return {
    allowed: true,
    remaining: Math.max(0, limit - bucket.count),
    resetSec,
  };
}

function normalizeForScan(raw: string): string {
  const slice = raw.length > MAX_INSPECT_STRING ? raw.slice(0, MAX_INSPECT_STRING) : raw;
  return slice.toLowerCase().replace(/\s+/g, ' ');
}

function detectStringThreat(
  raw: string,
  checkSqlAndTraversal: boolean
): { category: FirewallBlockCategory; rule: string } | null {
  if (!raw) return null;
  if (raw.includes('\0')) {
    return { category: 'traversal', rule: 'Null byte detected' };
  }

  const lower = normalizeForScan(raw);
  const compact = lower.replace(/\s+/g, '');

  for (const token of XSS_TOKENS) {
    if (lower.includes(token) || compact.includes(token)) {
      return { category: 'xss', rule: `XSS signature (${token})` };
    }
  }

  if (checkSqlAndTraversal) {
    for (const token of TRAVERSAL_TOKENS) {
      if (lower.includes(token)) {
        return { category: 'traversal', rule: `Path traversal (${token})` };
      }
    }
    for (const token of SQLI_TOKENS) {
      if (lower.includes(token)) {
        return { category: 'sqli', rule: `SQL injection pattern` };
      }
    }
  } else {
    // High-confidence SQLi checks on body strings (skip natural language apostrophes)
    for (const token of SQLI_TOKENS) {
      if (lower.includes(token)) {
        return { category: 'sqli', rule: `SQL injection payload` };
      }
    }
  }

  return null;
}

function isSafeImageDataUri(value: string): boolean {
  if (!value) return true;
  if (value.length > 420_000) return false;
  const head = value.slice(0, 64).toLowerCase();
  if (
    !head.startsWith('data:image/png;base64,') &&
    !head.startsWith('data:image/jpeg;base64,') &&
    !head.startsWith('data:image/jpg;base64,') &&
    !head.startsWith('data:image/webp;base64,') &&
    !head.startsWith('data:image/gif;base64,')
  ) {
    return false;
  }
  const lowerHead = value.slice(0, 512).toLowerCase();
  return !lowerHead.includes('<script') && !lowerHead.includes('javascript:');
}

function inspectStructuredValue(
  value: unknown,
  checkSqlAndTraversal: boolean
): { category: FirewallBlockCategory; rule: string } | null {
  const stack: { val: unknown; keyName: string; depth: number }[] = [
    { val: value, keyName: '', depth: 0 },
  ];
  let inspectedNodes = 0;

  while (stack.length > 0 && inspectedNodes < 600) {
    const current = stack.pop()!;
    inspectedNodes += 1;
    if (current.depth > 8 || current.val == null) continue;

    if (typeof current.val === 'string') {
      if (IMAGE_DATA_KEYS.has(current.keyName)) {
        if (!isSafeImageDataUri(current.val)) {
          return { category: 'xss', rule: `Invalid image payload (${current.keyName})` };
        }
        continue;
      }
      const threat = detectStringThreat(current.val, checkSqlAndTraversal);
      if (threat) return threat;
      continue;
    }

    if (Array.isArray(current.val)) {
      const len = Math.min(current.val.length, 250);
      for (let i = 0; i < len; i++) {
        stack.push({ val: current.val[i], keyName: current.keyName, depth: current.depth + 1 });
      }
      continue;
    }

    if (typeof current.val === 'object') {
      const obj = current.val as Record<string, unknown>;
      const ownKeys = Object.getOwnPropertyNames(obj);
      for (let i = 0; i < ownKeys.length && i < 200; i++) {
        const k = ownKeys[i];
        if (POISON_KEYS.has(k)) {
          return { category: 'prototype_pollution', rule: `Forbidden key (${k})` };
        }
        stack.push({ val: obj[k], keyName: k, depth: current.depth + 1 });
      }
    }
  }

  return null;
}

/**
 * Global security response headers compatible with AI Studio iframe & Capacitor shells.
 */
export function securityHeadersMiddleware(_req: Request, res: Response, next: NextFunction): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-DNS-Prefetch-Control', 'off');
  res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  res.setHeader('Permissions-Policy', 'camera=(self), microphone=(self), geolocation=()');
  res.setHeader('X-App-Version', APP_VERSION);
  next();
}

/**
 * Pre-parser API firewall: HTTP method whitelist, URL traversal guard, scanner filter,
 * payload size limit, and per-IP sliding-window rate limiter.
 */
export function apiFirewallPreMiddleware(req: Request, res: Response, next: NextFunction): void {
  firewallStats.totalInspected += 1;

  const method = req.method.toUpperCase();
  if (!ALLOWED_METHODS.has(method)) {
    recordBlockedEvent(req, 'method', `Method ${method} not allowed`);
    res.status(405).json({ ok: false, error: 'Méthode HTTP bloquée par le pare-feu.' });
    return;
  }

  const ua = String(req.headers['user-agent'] || '').toLowerCase().slice(0, 256);
  if (ua) {
    for (const sig of SCANNER_UA_SIGNATURES) {
      if (ua.includes(sig)) {
        recordBlockedEvent(req, 'scanner', `Blocked automated scanner (${sig})`);
        res.status(403).json({ ok: false, error: 'Requête bloquée par le pare-feu.' });
        return;
      }
    }
  }

  const rawUrl = req.originalUrl || req.url || '/';
  if (rawUrl.length > MAX_URL_LENGTH) {
    recordBlockedEvent(req, 'traversal', 'URI length exceeds limit');
    res.status(414).json({ ok: false, error: 'URL trop longue.' });
    return;
  }

  const lowerUrl = rawUrl.toLowerCase();
  for (const token of TRAVERSAL_TOKENS) {
    if (lowerUrl.includes(token)) {
      recordBlockedEvent(req, 'traversal', `URL traversal (${token})`);
      res.status(403).json({ ok: false, error: 'Chemin de requête refusé par le pare-feu.' });
      return;
    }
  }

  if (
    lowerUrl.includes('__proto__') ||
    lowerUrl.includes('constructor[') ||
    lowerUrl.includes('prototype[')
  ) {
    recordBlockedEvent(req, 'prototype_pollution', 'Prototype key in URL');
    res.status(403).json({ ok: false, error: 'Paramètre de requête refusé par le pare-feu.' });
    return;
  }

  const pathOnly = lowerUrl.split('?')[0];
  const isStockUploadRoute =
    pathOnly.startsWith('/api/services/stock') || pathOnly.startsWith('/api/v1/services/stock');
  const maxBodyBytes = isStockUploadRoute ? 512 * 1024 : 128 * 1024;
  const rawContentLength = Number(req.headers['content-length'] || 0);
  if (Number.isFinite(rawContentLength) && rawContentLength > maxBodyBytes) {
    recordBlockedEvent(req, 'payload_size', `Body exceeds ${Math.round(maxBodyBytes / 1024)}KB`);
    res.status(413).json({ ok: false, error: 'Charge utile trop volumineuse.' });
    return;
  }

  const ip = getRawClientIp(req);
  const isAdminAuth =
    pathOnly.includes('/services/admin/auth/login') ||
    pathOnly.includes('/services/admin/auth/setup');
  const isWrite = method === 'POST' || method === 'PUT' || method === 'PATCH' || method === 'DELETE';

  const scope: 'auth' | 'write' | 'read' = isAdminAuth ? 'auth' : isWrite ? 'write' : 'read';
  const limit =
    scope === 'auth' ? RATE_LIMIT_AUTH : scope === 'write' ? RATE_LIMIT_WRITE : RATE_LIMIT_READ;

  const rate = checkRateLimit(ip, scope, limit);
  res.setHeader('X-RateLimit-Limit', String(limit));
  res.setHeader('X-RateLimit-Remaining', String(rate.remaining));
  res.setHeader('X-RateLimit-Reset', String(rate.resetSec));

  if (!rate.allowed) {
    recordBlockedEvent(req, 'rate_limit', `Rate limit exceeded (${scope})`);
    res.setHeader('Retry-After', String(rate.resetSec));
    res.status(429).json({
      ok: false,
      error: `Trop de requêtes. Réessayez dans ${rate.resetSec} s.`,
    });
    return;
  }

  next();
}

/**
 * Post-JSON-parser WAF inspection on query parameters and parsed request bodies.
 */
export function apiFirewallInspectMiddleware(req: Request, res: Response, next: NextFunction): void {
  const queryThreat = inspectStructuredValue(req.query, true);
  if (queryThreat) {
    recordBlockedEvent(req, queryThreat.category, queryThreat.rule);
    res.status(403).json({ ok: false, error: 'Paramètre bloqué par le pare-feu applicatif.' });
    return;
  }

  if (req.body !== undefined) {
    const bodyThreat = inspectStructuredValue(req.body, false);
    if (bodyThreat) {
      recordBlockedEvent(req, bodyThreat.category, bodyThreat.rule);
      res.status(403).json({ ok: false, error: 'Contenu bloqué par le pare-feu applicatif.' });
      return;
    }
  }

  next();
}

export function getPublicFirewallStatus(): {
  enabled: boolean;
  mode: 'enforce';
  rulesCount: number;
} {
  return {
    enabled: true,
    mode: 'enforce',
    rulesCount: 8,
  };
}

export function getFirewallMetricsSnapshot(): FirewallMetricsSnapshot {
  return {
    enabled: true,
    mode: 'enforce',
    startedAt: firewallStats.startedAt,
    uptimeSeconds: Math.max(0, Math.round((Date.now() - firewallStats.startedAt) / 1000)),
    rulesCount: 8,
    totalInspected: firewallStats.totalInspected,
    blockedRequests: firewallStats.blockedRequests,
    rateLimitedRequests: firewallStats.rateLimitedRequests,
    blockedByCategory: { ...firewallStats.blockedByCategory },
    rateLimits: {
      readPerMin: RATE_LIMIT_READ,
      writePerMin: RATE_LIMIT_WRITE,
      authPerMin: RATE_LIMIT_AUTH,
    },
    recentBlocked: firewallStats.recentBlocked.map((evt) => ({ ...evt })),
  };
}
