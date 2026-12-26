import { CURRENCY_MAP, CurrencyCode } from '../types/expense';

const DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_BASE = 'https://www.googleapis.com/upload/drive/v3';
const AGENCY_FOLDER_PREFIX = 'N Budget — Agence ';
const MANIFEST_FILENAME = 'agency-manifest.json';
export const AGENCY_STOCK_FILENAME = 'nbudget-stock-agency.json';
const MAX_BUDGET_AMOUNT = 1_000_000_000_000;

export type AgencyMemberRole = 'owner' | 'writer' | 'reader';

export interface AgencyMember {
  email: string;
  role: AgencyMemberRole;
  addedAt: string;
  permissionId?: string;
}

export interface AgencyBudgetSettings {
  globalMonthly?: number;
  byCategory: Record<string, number>;
  currency: CurrencyCode;
  updatedAt: string;
  updatedBy?: string;
}

export type AgencyProjectStatus = 'actif' | 'termine' | 'archive';

export interface AgencyProjectTask {
  id: string;
  title: string;
  estimatedCost?: number;
  done: boolean;
}

export interface AgencyProject {
  id: string;
  name: string;
  description?: string;
  budgetLimit: number;
  color: string;
  status: AgencyProjectStatus;
  ownerEmail?: string;
  deadline?: string;
  tasks: AgencyProjectTask[];
  createdAt: string;
  updatedAt: string;
}

export type AgencyPooledPeriod = 'mensuel' | 'trimestriel' | 'annuel' | 'libre';

export interface AgencyContribution {
  id: string;
  memberEmail: string;
  amount: number;
  date: string;
  note?: string;
}

export interface AgencyPooledBudget {
  id: string;
  name: string;
  description?: string;
  targetAmount: number;
  currency: CurrencyCode;
  period: AgencyPooledPeriod;
  color: string;
  deadline?: string;
  memberEmails: string[];
  contributions: AgencyContribution[];
  createdAt: string;
  updatedAt: string;
}

export interface AgencyExpense {
  id: string;
  label: string;
  amount: number;
  category: string;
  date: string;
  paidByEmail?: string;
  projectId?: string;
  pooledBudgetId?: string;
  note?: string;
  createdAt: string;
}

export interface AgencyActivityItem {
  id: string;
  actor: string;
  action: string;
  at: string;
}

export interface AgencyManifest {
  version: 1;
  id: string;
  name: string;
  description: string;
  code: string;
  ownerEmail: string;
  ownerName: string;
  createdAt: string;
  updatedAt: string;
  members: AgencyMember[];
  budgets?: AgencyBudgetSettings;
  projects?: AgencyProject[];
  pooledBudgets?: AgencyPooledBudget[];
  expenses?: AgencyExpense[];
  activity?: AgencyActivityItem[];
}

export interface AgencyDriveFolder {
  folderId: string;
  folderName: string;
  webViewLink?: string;
  manifestFileId?: string;
  manifest: AgencyManifest;
  myRole: AgencyMemberRole;
  isOwner: boolean;
}

export interface AgencyFileItem {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  modifiedTime: string;
  createdTime: string;
  webViewLink?: string;
  ownerEmail?: string;
  ownerName?: string;
  lastModifyingEmail?: string;
  lastModifyingName?: string;
}

export interface DrivePermissionEntry {
  id: string;
  type: string;
  role: string;
  emailAddress?: string;
  displayName?: string;
}

export class DriveApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'DriveApiError';
    this.status = status;
  }
}

export function isAuthExpiredError(err: unknown): boolean {
  return err instanceof DriveApiError && err.status === 401;
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function slugifyAgencyName(value: string): string {
  return (
    value
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'agence'
  );
}

export function generateAgencyCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  const bytes = new Uint8Array(6);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
    for (let i = 0; i < 6; i++) {
      suffix += chars[bytes[i] % chars.length];
    }
  } else {
    for (let i = 0; i < 6; i++) {
      suffix += chars[Math.floor(Math.random() * chars.length)];
    }
  }
  return `NB-AG-${suffix}`;
}

export function extractFolderIdFromInput(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const urlMatch = trimmed.match(/\/folders\/([a-zA-Z0-9_-]+)/);
  if (urlMatch?.[1]) return urlMatch[1];
  const idParamMatch = trimmed.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if (idParamMatch?.[1]) return idParamMatch[1];
  if (/^[a-zA-Z0-9_-]{10,}$/.test(trimmed)) return trimmed;
  return '';
}

async function driveFetch(
  url: string,
  token: string,
  init: RequestInit = {}
): Promise<Response> {
  const headers = new Headers(init.headers || {});
  headers.set('Authorization', `Bearer ${token}`);
  const response = await fetch(url, { ...init, headers });

  if (response.status === 401) {
    throw new DriveApiError(
      'Votre session Google Drive a expiré. Reconnectez-vous pour continuer.',
      401
    );
  }
  if (!response.ok) {
    let detail = '';
    try {
      const json = (await response.json()) as { error?: { message?: string } };
      detail = json.error?.message || '';
    } catch {
      // ignore non-json error body
    }
    throw new DriveApiError(
      detail || `Erreur Google Drive (${response.status})`,
      response.status
    );
  }
  return response;
}

function buildMultipartBody(
  metadata: Record<string, unknown>,
  content: string,
  contentType = 'application/json'
): { body: string; contentTypeHeader: string } {
  const boundary = `nbudget_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  const body =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: ${contentType}; charset=UTF-8\r\n\r\n` +
    `${content}\r\n` +
    `--${boundary}--`;
  return {
    body,
    contentTypeHeader: `multipart/related; boundary=${boundary}`,
  };
}

interface RawDriveFile {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  modifiedTime?: string;
  createdTime?: string;
  webViewLink?: string;
  appProperties?: Record<string, string>;
  owners?: { emailAddress?: string; displayName?: string }[];
  lastModifyingUser?: { emailAddress?: string; displayName?: string };
}

function sanitizeAgencyBudgets(raw: unknown): AgencyBudgetSettings | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as Record<string, unknown>;
  const globalMonthly =
    typeof obj.globalMonthly === 'number' &&
    Number.isFinite(obj.globalMonthly) &&
    obj.globalMonthly > 0 &&
    obj.globalMonthly <= MAX_BUDGET_AMOUNT
      ? obj.globalMonthly
      : undefined;

  const byCategory: Record<string, number> = {};
  if (obj.byCategory && typeof obj.byCategory === 'object') {
    for (const [k, v] of Object.entries(obj.byCategory as Record<string, unknown>)) {
      const cleanKey = k.trim().slice(0, 80);
      if (
        cleanKey &&
        typeof v === 'number' &&
        Number.isFinite(v) &&
        v > 0 &&
        v <= MAX_BUDGET_AMOUNT
      ) {
        byCategory[cleanKey] = v;
      }
    }
  }

  const currency: CurrencyCode =
    typeof obj.currency === 'string' && obj.currency in CURRENCY_MAP
      ? (obj.currency as CurrencyCode)
      : 'EUR';

  if (globalMonthly === undefined && Object.keys(byCategory).length === 0) {
    return undefined;
  }

  return {
    globalMonthly,
    byCategory,
    currency,
    updatedAt:
      typeof obj.updatedAt === 'string' ? obj.updatedAt : new Date().toISOString(),
    updatedBy: typeof obj.updatedBy === 'string' ? obj.updatedBy.trim().slice(0, 120) : undefined,
  };
}

const DATE_KEY_RE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const HEX_RE = /^#[0-9a-fA-F]{6}$/;
const VALID_PROJECT_STATUS = new Set<string>(['actif', 'termine', 'archive']);
const VALID_POOLED_PERIOD = new Set<string>(['mensuel', 'trimestriel', 'annuel', 'libre']);

function cleanStr(val: unknown, maxLen: number): string {
  return typeof val === 'string'
    ? val.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, maxLen)
    : '';
}

function sanitizeAgencyProjects(raw: unknown): AgencyProject[] {
  if (!Array.isArray(raw)) return [];
  const out: AgencyProject[] = [];
  for (const item of raw.slice(0, 100)) {
    if (!item || typeof item !== 'object') continue;
    const p = item as Record<string, unknown>;
    const id = cleanStr(p.id, 80);
    const name = cleanStr(p.name, 70);
    const limit = typeof p.budgetLimit === 'number' && Number.isFinite(p.budgetLimit) ? p.budgetLimit : 0;
    if (!id || !name || limit <= 0 || limit > MAX_BUDGET_AMOUNT) continue;

    const tasks: AgencyProjectTask[] = [];
    if (Array.isArray(p.tasks)) {
      for (const rawTask of p.tasks.slice(0, 60)) {
        if (!rawTask || typeof rawTask !== 'object') continue;
        const t = rawTask as Record<string, unknown>;
        const tid = cleanStr(t.id, 80);
        const title = cleanStr(t.title, 80);
        if (!tid || !title) continue;
        const est =
          typeof t.estimatedCost === 'number' &&
          Number.isFinite(t.estimatedCost) &&
          t.estimatedCost > 0 &&
          t.estimatedCost <= MAX_BUDGET_AMOUNT
            ? t.estimatedCost
            : undefined;
        tasks.push({ id: tid, title, estimatedCost: est, done: Boolean(t.done) });
      }
    }

    const status =
      typeof p.status === 'string' && VALID_PROJECT_STATUS.has(p.status)
        ? (p.status as AgencyProjectStatus)
        : 'actif';
    const deadline =
      typeof p.deadline === 'string' && DATE_KEY_RE.test(p.deadline) ? p.deadline : undefined;
    const nowIso = new Date().toISOString();

    out.push({
      id,
      name,
      description: cleanStr(p.description, 220) || undefined,
      budgetLimit: limit,
      color: typeof p.color === 'string' && HEX_RE.test(p.color) ? p.color : '#059669',
      status,
      ownerEmail: cleanStr(p.ownerEmail, 120).toLowerCase() || undefined,
      deadline,
      tasks,
      createdAt: cleanStr(p.createdAt, 40) || nowIso,
      updatedAt: cleanStr(p.updatedAt, 40) || nowIso,
    });
  }
  return out;
}

function sanitizeAgencyPooledBudgets(raw: unknown): AgencyPooledBudget[] {
  if (!Array.isArray(raw)) return [];
  const out: AgencyPooledBudget[] = [];
  for (const item of raw.slice(0, 60)) {
    if (!item || typeof item !== 'object') continue;
    const b = item as Record<string, unknown>;
    const id = cleanStr(b.id, 80);
    const name = cleanStr(b.name, 70);
    const target =
      typeof b.targetAmount === 'number' && Number.isFinite(b.targetAmount) ? b.targetAmount : 0;
    if (!id || !name || target <= 0 || target > MAX_BUDGET_AMOUNT) continue;

    const contributions: AgencyContribution[] = [];
    if (Array.isArray(b.contributions)) {
      for (const rawC of b.contributions.slice(0, 300)) {
        if (!rawC || typeof rawC !== 'object') continue;
        const c = rawC as Record<string, unknown>;
        const cid = cleanStr(c.id, 80);
        const memberEmail = cleanStr(c.memberEmail, 120).toLowerCase();
        const amount =
          typeof c.amount === 'number' && Number.isFinite(c.amount) ? c.amount : 0;
        const date =
          typeof c.date === 'string' && DATE_KEY_RE.test(c.date)
            ? c.date
            : new Date().toISOString().slice(0, 10);
        if (!cid || !memberEmail || amount <= 0 || amount > MAX_BUDGET_AMOUNT) continue;
        contributions.push({
          id: cid,
          memberEmail,
          amount,
          date,
          note: cleanStr(c.note, 140) || undefined,
        });
      }
    }

    const memberEmails = Array.isArray(b.memberEmails)
      ? Array.from(
          new Set(
            b.memberEmails
              .map((em) => cleanStr(em, 120).toLowerCase())
              .filter(Boolean)
              .slice(0, 50)
          )
        )
      : [];

    const period =
      typeof b.period === 'string' && VALID_POOLED_PERIOD.has(b.period)
        ? (b.period as AgencyPooledPeriod)
        : 'mensuel';
    const currency: CurrencyCode =
      typeof b.currency === 'string' && b.currency in CURRENCY_MAP
        ? (b.currency as CurrencyCode)
        : 'EUR';
    const deadline =
      typeof b.deadline === 'string' && DATE_KEY_RE.test(b.deadline) ? b.deadline : undefined;
    const nowIso = new Date().toISOString();

    out.push({
      id,
      name,
      description: cleanStr(b.description, 220) || undefined,
      targetAmount: target,
      currency,
      period,
      color: typeof b.color === 'string' && HEX_RE.test(b.color) ? b.color : '#2563EB',
      deadline,
      memberEmails,
      contributions,
      createdAt: cleanStr(b.createdAt, 40) || nowIso,
      updatedAt: cleanStr(b.updatedAt, 40) || nowIso,
    });
  }
  return out;
}

function sanitizeAgencyExpenses(raw: unknown): AgencyExpense[] {
  if (!Array.isArray(raw)) return [];
  const out: AgencyExpense[] = [];
  for (const item of raw.slice(0, 1000)) {
    if (!item || typeof item !== 'object') continue;
    const e = item as Record<string, unknown>;
    const id = cleanStr(e.id, 80);
    const label = cleanStr(e.label, 80);
    const amount = typeof e.amount === 'number' && Number.isFinite(e.amount) ? e.amount : 0;
    const date = typeof e.date === 'string' && DATE_KEY_RE.test(e.date) ? e.date : '';
    if (!id || !label || !date || amount <= 0 || amount > MAX_BUDGET_AMOUNT) continue;
    out.push({
      id,
      label,
      amount,
      category: cleanStr(e.category, 80) || 'autre',
      date,
      paidByEmail: cleanStr(e.paidByEmail, 120).toLowerCase() || undefined,
      projectId: cleanStr(e.projectId, 80) || undefined,
      pooledBudgetId: cleanStr(e.pooledBudgetId, 80) || undefined,
      note: cleanStr(e.note, 200) || undefined,
      createdAt: cleanStr(e.createdAt, 40) || new Date().toISOString(),
    });
  }
  return out;
}

function sanitizeAgencyActivity(raw: unknown): AgencyActivityItem[] {
  if (!Array.isArray(raw)) return [];
  const out: AgencyActivityItem[] = [];
  for (const item of raw.slice(0, 40)) {
    if (!item || typeof item !== 'object') continue;
    const a = item as Record<string, unknown>;
    const id = cleanStr(a.id, 80);
    const actor = cleanStr(a.actor, 120);
    const action = cleanStr(a.action, 200);
    if (!id || !action) continue;
    out.push({
      id,
      actor: actor || 'Membre',
      action,
      at: cleanStr(a.at, 40) || new Date().toISOString(),
    });
  }
  return out;
}

export function createAgencyActivityEntry(actor: string, action: string): AgencyActivityItem {
  return {
    id: `act_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    actor: actor.trim().slice(0, 120) || 'Membre',
    action: action.trim().slice(0, 200),
    at: new Date().toISOString(),
  };
}

async function readManifestInFolder(
  token: string,
  folderId: string
): Promise<{ fileId: string; manifest: AgencyManifest } | null> {
  const q = `'${folderId}' in parents and name='${MANIFEST_FILENAME}' and trashed=false`;
  const url = `${DRIVE_API_BASE}/files?q=${encodeURIComponent(q)}&fields=files(id,name)&pageSize=5&supportsAllDrives=true&includeItemsFromAllDrives=true`;
  const res = await driveFetch(url, token);
  const data = (await res.json()) as { files?: { id: string }[] };
  const fileId = data.files?.[0]?.id;
  if (!fileId) return null;

  const contentRes = await driveFetch(
    `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`,
    token
  );
  const parsed = (await contentRes.json()) as Partial<AgencyManifest>;
  if (!parsed || typeof parsed.name !== 'string' || typeof parsed.id !== 'string') {
    return null;
  }

  return {
    fileId,
    manifest: {
      version: 1,
      id: parsed.id,
      name: parsed.name,
      description: typeof parsed.description === 'string' ? parsed.description : '',
      code: typeof parsed.code === 'string' ? parsed.code : '',
      ownerEmail: typeof parsed.ownerEmail === 'string' ? normalizeEmail(parsed.ownerEmail) : '',
      ownerName: typeof parsed.ownerName === 'string' ? parsed.ownerName : '',
      createdAt: typeof parsed.createdAt === 'string' ? parsed.createdAt : new Date().toISOString(),
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
      members: Array.isArray(parsed.members) ? parsed.members : [],
      budgets: sanitizeAgencyBudgets(parsed.budgets),
      projects: sanitizeAgencyProjects(parsed.projects),
      pooledBudgets: sanitizeAgencyPooledBudgets(parsed.pooledBudgets),
      expenses: sanitizeAgencyExpenses(parsed.expenses),
      activity: sanitizeAgencyActivity(parsed.activity),
    },
  };
}

function resolveUserRole(
  manifest: AgencyManifest,
  folderOwners: { emailAddress?: string }[] | undefined,
  currentUserEmail: string
): { myRole: AgencyMemberRole; isOwner: boolean } {
  const me = normalizeEmail(currentUserEmail);
  const ownerEmail = normalizeEmail(
    manifest.ownerEmail || folderOwners?.[0]?.emailAddress || ''
  );
  if (me && ownerEmail && me === ownerEmail) {
    return { myRole: 'owner', isOwner: true };
  }
  const member = manifest.members.find((m) => normalizeEmail(m.email) === me);
  if (member) {
    return {
      myRole: member.role,
      isOwner: member.role === 'owner',
    };
  }
  return { myRole: 'reader', isOwner: false };
}

function buildFallbackManifest(
  folder: RawDriveFile,
  fallbackOwnerEmail: string
): AgencyManifest {
  const rawName = folder.name.startsWith(AGENCY_FOLDER_PREFIX)
    ? folder.name.slice(AGENCY_FOLDER_PREFIX.length).trim()
    : folder.name;
  const ownerEmail = normalizeEmail(folder.owners?.[0]?.emailAddress || fallbackOwnerEmail);
  return {
    version: 1,
    id: folder.appProperties?.agencyId || folder.id,
    name: rawName || 'Agence',
    description: '',
    code: folder.appProperties?.agencyCode || '',
    ownerEmail,
    ownerName: folder.owners?.[0]?.displayName || '',
    createdAt: folder.createdTime || new Date().toISOString(),
    updatedAt: folder.modifiedTime || new Date().toISOString(),
    members: ownerEmail
      ? [{ email: ownerEmail, role: 'owner', addedAt: folder.createdTime || new Date().toISOString() }]
      : [],
  };
}

export async function listAccessibleAgencies(
  token: string,
  currentUserEmail: string
): Promise<AgencyDriveFolder[]> {
  const q =
    `mimeType='application/vnd.google-apps.folder' and trashed=false ` +
    `and (name contains 'N Budget — Agence' or appProperties has { key='nbudgetType' and value='agency' })`;
  const fields =
    'files(id,name,mimeType,createdTime,modifiedTime,webViewLink,appProperties,owners(emailAddress,displayName))';
  const url = `${DRIVE_API_BASE}/files?q=${encodeURIComponent(q)}&fields=${encodeURIComponent(fields)}&pageSize=50&orderBy=modifiedTime desc&supportsAllDrives=true&includeItemsFromAllDrives=true`;
  const res = await driveFetch(url, token);
  const data = (await res.json()) as { files?: RawDriveFile[] };
  const folders = data.files || [];

  const results: AgencyDriveFolder[] = [];
  for (const folder of folders) {
    try {
      const found = await readManifestInFolder(token, folder.id);
      const manifest = found?.manifest || buildFallbackManifest(folder, currentUserEmail);
      const { myRole, isOwner } = resolveUserRole(manifest, folder.owners, currentUserEmail);
      results.push({
        folderId: folder.id,
        folderName: folder.name,
        webViewLink: folder.webViewLink,
        manifestFileId: found?.fileId,
        manifest,
        myRole,
        isOwner,
      });
    } catch (err) {
      if (isAuthExpiredError(err)) throw err;
      // Skip folders where manifest cannot be read yet
    }
  }

  return results;
}

export async function resolveAgencyByFolderId(
  token: string,
  folderId: string,
  currentUserEmail: string
): Promise<AgencyDriveFolder> {
  const fields =
    'id,name,mimeType,createdTime,modifiedTime,webViewLink,appProperties,owners(emailAddress,displayName)';
  const res = await driveFetch(
    `${DRIVE_API_BASE}/files/${encodeURIComponent(folderId)}?fields=${encodeURIComponent(fields)}&supportsAllDrives=true`,
    token
  );
  const folder = (await res.json()) as RawDriveFile;
  if (folder.mimeType !== 'application/vnd.google-apps.folder') {
    throw new DriveApiError('L’identifiant indiqué ne correspond pas à un dossier Google Drive.', 400);
  }
  const found = await readManifestInFolder(token, folder.id);
  const manifest = found?.manifest || buildFallbackManifest(folder, currentUserEmail);
  const { myRole, isOwner } = resolveUserRole(manifest, folder.owners, currentUserEmail);
  return {
    folderId: folder.id,
    folderName: folder.name,
    webViewLink: folder.webViewLink,
    manifestFileId: found?.fileId,
    manifest,
    myRole,
    isOwner,
  };
}

export async function createAgency(
  token: string,
  params: {
    name: string;
    description: string;
    ownerEmail: string;
    ownerName: string;
  }
): Promise<AgencyDriveFolder> {
  const cleanName = params.name.trim().slice(0, 80);
  const cleanDesc = params.description.trim().slice(0, 200);
  if (!cleanName) {
    throw new DriveApiError('Indiquez un nom d’agence.', 400);
  }

  const nowIso = new Date().toISOString();
  const agencyId = `ag_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  const code = generateAgencyCode();
  const folderName = `${AGENCY_FOLDER_PREFIX}${cleanName}`;

  const createFolderRes = await driveFetch(
    `${DRIVE_API_BASE}/files?fields=id,name,webViewLink`,
    token,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: folderName,
        mimeType: 'application/vnd.google-apps.folder',
        description: cleanDesc || `Dossier partagé N Budget pour l’agence ${cleanName} (code ${code})`,
        appProperties: {
          nbudgetType: 'agency',
          agencyId,
          agencyCode: code,
        },
      }),
    }
  );
  const folder = (await createFolderRes.json()) as {
    id: string;
    name: string;
    webViewLink?: string;
  };

  const manifest: AgencyManifest = {
    version: 1,
    id: agencyId,
    name: cleanName,
    description: cleanDesc,
    code,
    ownerEmail: normalizeEmail(params.ownerEmail),
    ownerName: params.ownerName.trim(),
    createdAt: nowIso,
    updatedAt: nowIso,
    members: [
      {
        email: normalizeEmail(params.ownerEmail),
        role: 'owner',
        addedAt: nowIso,
      },
    ],
  };

  const { body, contentTypeHeader } = buildMultipartBody(
    {
      name: MANIFEST_FILENAME,
      parents: [folder.id],
      mimeType: 'application/json',
      appProperties: {
        nbudgetType: 'manifest',
        agencyId,
      },
    },
    JSON.stringify(manifest, null, 2)
  );

  const manifestRes = await driveFetch(
    `${DRIVE_UPLOAD_BASE}/files?uploadType=multipart&fields=id`,
    token,
    {
      method: 'POST',
      headers: { 'Content-Type': contentTypeHeader },
      body,
    }
  );
  const manifestData = (await manifestRes.json()) as { id: string };

  return {
    folderId: folder.id,
    folderName: folder.name,
    webViewLink: folder.webViewLink,
    manifestFileId: manifestData.id,
    manifest,
    myRole: 'owner',
    isOwner: true,
  };
}

async function saveManifest(
  token: string,
  agency: AgencyDriveFolder,
  nextManifest: AgencyManifest
): Promise<AgencyDriveFolder> {
  const updated: AgencyManifest = {
    ...nextManifest,
    updatedAt: new Date().toISOString(),
  };

  if (agency.manifestFileId) {
    await driveFetch(
      `${DRIVE_UPLOAD_BASE}/files/${encodeURIComponent(agency.manifestFileId)}?uploadType=media&supportsAllDrives=true`,
      token,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json; charset=UTF-8' },
        body: JSON.stringify(updated, null, 2),
      }
    );
    return { ...agency, manifest: updated };
  }

  const { body, contentTypeHeader } = buildMultipartBody(
    {
      name: MANIFEST_FILENAME,
      parents: [agency.folderId],
      mimeType: 'application/json',
      appProperties: {
        nbudgetType: 'manifest',
        agencyId: updated.id,
      },
    },
    JSON.stringify(updated, null, 2)
  );

  const res = await driveFetch(
    `${DRIVE_UPLOAD_BASE}/files?uploadType=multipart&fields=id`,
    token,
    {
      method: 'POST',
      headers: { 'Content-Type': contentTypeHeader },
      body,
    }
  );
  const created = (await res.json()) as { id: string };
  return { ...agency, manifestFileId: created.id, manifest: updated };
}

export async function listAgencyFiles(
  token: string,
  folderId: string
): Promise<AgencyFileItem[]> {
  const q = `'${folderId}' in parents and name != '${MANIFEST_FILENAME}' and name != '${AGENCY_STOCK_FILENAME}' and trashed=false`;
  const fields =
    'files(id,name,mimeType,size,modifiedTime,createdTime,webViewLink,owners(emailAddress,displayName),lastModifyingUser(emailAddress,displayName))';
  const url = `${DRIVE_API_BASE}/files?q=${encodeURIComponent(q)}&fields=${encodeURIComponent(fields)}&pageSize=100&orderBy=modifiedTime desc&supportsAllDrives=true&includeItemsFromAllDrives=true`;
  const res = await driveFetch(url, token);
  const data = (await res.json()) as { files?: RawDriveFile[] };

  return (data.files || []).map((f) => ({
    id: f.id,
    name: f.name,
    mimeType: f.mimeType,
    sizeBytes: Number(f.size || 0),
    modifiedTime: f.modifiedTime || f.createdTime || new Date().toISOString(),
    createdTime: f.createdTime || f.modifiedTime || new Date().toISOString(),
    webViewLink: f.webViewLink,
    ownerEmail: f.owners?.[0]?.emailAddress,
    ownerName: f.owners?.[0]?.displayName,
    lastModifyingEmail: f.lastModifyingUser?.emailAddress,
    lastModifyingName: f.lastModifyingUser?.displayName,
  }));
}

export async function uploadAgencyExport(
  token: string,
  agency: AgencyDriveFolder,
  jsonContent: string,
  label?: string
): Promise<AgencyFileItem> {
  const now = new Date();
  const stamp = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}-${String(now.getHours()).padStart(2, '0')}${String(
    now.getMinutes()
  ).padStart(2, '0')}`;
  const slug = slugifyAgencyName(label?.trim() || agency.manifest.name);
  const fileName = `n-budget-${slug}-${stamp}.json`;

  const { body, contentTypeHeader } = buildMultipartBody(
    {
      name: fileName,
      parents: [agency.folderId],
      mimeType: 'application/json',
      description: `Export N Budget pour l’agence ${agency.manifest.name}`,
      appProperties: {
        nbudgetType: 'export',
        agencyId: agency.manifest.id,
        agencyCode: agency.manifest.code,
      },
    },
    jsonContent
  );

  const fields =
    'id,name,mimeType,size,modifiedTime,createdTime,webViewLink,owners(emailAddress,displayName),lastModifyingUser(emailAddress,displayName)';
  const res = await driveFetch(
    `${DRIVE_UPLOAD_BASE}/files?uploadType=multipart&fields=${encodeURIComponent(fields)}&supportsAllDrives=true`,
    token,
    {
      method: 'POST',
      headers: { 'Content-Type': contentTypeHeader },
      body,
    }
  );
  const f = (await res.json()) as RawDriveFile;
  return {
    id: f.id,
    name: f.name,
    mimeType: f.mimeType,
    sizeBytes: Number(f.size || jsonContent.length),
    modifiedTime: f.modifiedTime || now.toISOString(),
    createdTime: f.createdTime || now.toISOString(),
    webViewLink: f.webViewLink,
    ownerEmail: f.owners?.[0]?.emailAddress,
    ownerName: f.owners?.[0]?.displayName,
    lastModifyingEmail: f.lastModifyingUser?.emailAddress,
    lastModifyingName: f.lastModifyingUser?.displayName,
  };
}

export async function updateAgencyExportFile(
  token: string,
  fileId: string,
  jsonContent: string
): Promise<void> {
  await driveFetch(
    `${DRIVE_UPLOAD_BASE}/files/${encodeURIComponent(fileId)}?uploadType=media&supportsAllDrives=true`,
    token,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json; charset=UTF-8' },
      body: jsonContent,
    }
  );
}

export async function downloadAgencyFileText(token: string, fileId: string): Promise<string> {
  const res = await driveFetch(
    `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`,
    token
  );
  return res.text();
}

export async function deleteAgencyFile(token: string, fileId: string): Promise<void> {
  await driveFetch(
    `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?supportsAllDrives=true`,
    token,
    { method: 'DELETE' }
  );
}

export async function listFolderPermissions(
  token: string,
  folderId: string
): Promise<DrivePermissionEntry[]> {
  const url = `${DRIVE_API_BASE}/files/${encodeURIComponent(folderId)}/permissions?fields=permissions(id,type,role,emailAddress,displayName)&supportsAllDrives=true`;
  const res = await driveFetch(url, token);
  const data = (await res.json()) as { permissions?: DrivePermissionEntry[] };
  return data.permissions || [];
}

export interface InviteAgencyMemberResult {
  agency: AgencyDriveFolder;
  emailSent: boolean;
  alreadyMember: boolean;
}

export async function inviteAgencyMember(
  token: string,
  agency: AgencyDriveFolder,
  email: string,
  role: 'writer' | 'reader'
): Promise<InviteAgencyMemberResult> {
  const cleanEmail = normalizeEmail(email);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    throw new DriveApiError('Adresse e-mail invalide.', 400);
  }

  if (
    agency.manifest.ownerEmail &&
    normalizeEmail(agency.manifest.ownerEmail) === cleanEmail
  ) {
    throw new DriveApiError('Cette adresse correspond déjà au propriétaire de l’agence.', 400);
  }

  // Check existing Drive permissions so re-inviting updates role instead of failing/duplicating
  const existingPerms = await listFolderPermissions(token, agency.folderId).catch((err) => {
    if (isAuthExpiredError(err)) throw err;
    return [] as DrivePermissionEntry[];
  });
  const matchingPerm = existingPerms.find(
    (p) => p.type === 'user' && p.emailAddress && normalizeEmail(p.emailAddress) === cleanEmail
  );

  let permId = matchingPerm?.id || '';
  let emailSent = false;
  let alreadyMember = Boolean(matchingPerm);

  if (matchingPerm) {
    if (matchingPerm.role === 'owner') {
      throw new DriveApiError('Cette adresse est déjà propriétaire du dossier Google Drive.', 400);
    }
    if (matchingPerm.role !== role) {
      await driveFetch(
        `${DRIVE_API_BASE}/files/${encodeURIComponent(agency.folderId)}/permissions/${encodeURIComponent(matchingPerm.id)}?supportsAllDrives=true`,
        token,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ role }),
        }
      );
    }
  } else {
    const emailMsg = agency.manifest.code
      ? `Vous êtes invité(e) à rejoindre l’agence « ${agency.manifest.name} » sur N Budget (code : ${agency.manifest.code}).`
      : `Vous êtes invité(e) à rejoindre l’agence « ${agency.manifest.name} » sur N Budget.`;

    try {
      const permRes = await driveFetch(
        `${DRIVE_API_BASE}/files/${encodeURIComponent(agency.folderId)}/permissions?sendNotificationEmail=true&emailMessage=${encodeURIComponent(emailMsg)}&fields=id,role,emailAddress&supportsAllDrives=true`,
        token,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            type: 'user',
            role,
            emailAddress: cleanEmail,
          }),
        }
      );
      const perm = (await permRes.json()) as { id: string };
      permId = perm.id;
      emailSent = true;
    } catch (err) {
      if (isAuthExpiredError(err)) throw err;
      const status = (err as { status?: number })?.status;
      if (status === 403) {
        throw new DriveApiError(
          'Seul le propriétaire du dossier Google Drive peut inviter des membres.',
          403
        );
      }
      if (status === 400) {
        // Retry once without notification email (required by Drive for some Workspace/alias configurations)
        try {
          const fallbackRes = await driveFetch(
            `${DRIVE_API_BASE}/files/${encodeURIComponent(agency.folderId)}/permissions?sendNotificationEmail=false&fields=id,role,emailAddress&supportsAllDrives=true`,
            token,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                type: 'user',
                role,
                emailAddress: cleanEmail,
              }),
            }
          );
          const perm = (await fallbackRes.json()) as { id: string };
          permId = perm.id;
          emailSent = false;
        } catch (fallbackErr) {
          if (isAuthExpiredError(fallbackErr)) throw fallbackErr;
          throw new DriveApiError(
            `Google Drive refuse le partage avec « ${cleanEmail} » : vérifiez que cette adresse correspond bien à un compte Google (Gmail ou Google Workspace).`,
            400
          );
        }
      } else {
        throw err;
      }
    }
  }

  const existing = agency.manifest.members.filter(
    (m) => normalizeEmail(m.email) !== cleanEmail
  );
  const nextManifest: AgencyManifest = {
    ...agency.manifest,
    members: [
      ...existing,
      {
        email: cleanEmail,
        role,
        addedAt: new Date().toISOString(),
        permissionId: permId || undefined,
      },
    ],
  };

  const updatedAgency = await saveManifest(token, agency, nextManifest);
  return {
    agency: updatedAgency,
    emailSent,
    alreadyMember,
  };
}

export async function removeAgencyMember(
  token: string,
  agency: AgencyDriveFolder,
  email: string,
  permissionId?: string
): Promise<AgencyDriveFolder> {
  const cleanEmail = normalizeEmail(email);
  let targetPermId = permissionId;

  if (!targetPermId) {
    const perms = await listFolderPermissions(token, agency.folderId);
    const match = perms.find(
      (p) => p.emailAddress && normalizeEmail(p.emailAddress) === cleanEmail
    );
    targetPermId = match?.id;
  }

  if (targetPermId) {
    await driveFetch(
      `${DRIVE_API_BASE}/files/${encodeURIComponent(agency.folderId)}/permissions/${encodeURIComponent(targetPermId)}?supportsAllDrives=true`,
      token,
      { method: 'DELETE' }
    );
  }

  const nextManifest: AgencyManifest = {
    ...agency.manifest,
    members: agency.manifest.members.filter(
      (m) => normalizeEmail(m.email) !== cleanEmail
    ),
  };

  return saveManifest(token, agency, nextManifest);
}

export async function updateAgencyBudgets(
  token: string,
  agency: AgencyDriveFolder,
  budgets: AgencyBudgetSettings | undefined
): Promise<AgencyDriveFolder> {
  const sanitized = budgets ? sanitizeAgencyBudgets(budgets) : undefined;
  const nextManifest: AgencyManifest = {
    ...agency.manifest,
    budgets: sanitized,
  };
  return saveManifest(token, agency, nextManifest);
}

export async function updateAgencyManifest(
  token: string,
  agency: AgencyDriveFolder,
  patch: Partial<
    Pick<AgencyManifest, 'projects' | 'pooledBudgets' | 'expenses' | 'budgets' | 'activity'>
  >,
  activityEntry?: AgencyActivityItem
): Promise<AgencyDriveFolder> {
  const nextActivity = activityEntry
    ? [activityEntry, ...(patch.activity ?? agency.manifest.activity ?? [])].slice(0, 40)
    : sanitizeAgencyActivity(patch.activity ?? agency.manifest.activity ?? []);

  const nextManifest: AgencyManifest = {
    ...agency.manifest,
    budgets:
      'budgets' in patch
        ? patch.budgets
          ? sanitizeAgencyBudgets(patch.budgets)
          : undefined
        : agency.manifest.budgets,
    projects:
      'projects' in patch
        ? sanitizeAgencyProjects(patch.projects)
        : agency.manifest.projects || [],
    pooledBudgets:
      'pooledBudgets' in patch
        ? sanitizeAgencyPooledBudgets(patch.pooledBudgets)
        : agency.manifest.pooledBudgets || [],
    expenses:
      'expenses' in patch
        ? sanitizeAgencyExpenses(patch.expenses)
        : agency.manifest.expenses || [],
    activity: nextActivity,
  };
  return saveManifest(token, agency, nextManifest);
}

export async function deleteAgencyFolder(token: string, folderId: string): Promise<void> {
  await driveFetch(
    `${DRIVE_API_BASE}/files/${encodeURIComponent(folderId)}?supportsAllDrives=true`,
    token,
    { method: 'DELETE' }
  );
}

export interface AgencyDriveStockSnapshot {
  version: 1;
  agencyId: string;
  workspaceId: string;
  currency: CurrencyCode;
  exportedAt: string;
  exportedBy: string;
  summary: {
    totalItems: number;
    totalUnits: number;
    totalValue: number;
    lowStockCount: number;
    outOfStockCount: number;
  };
  items: Array<Record<string, unknown>>;
  movements: Array<Record<string, unknown>>;
  suppliers: Array<Record<string, unknown>>;
  clients: Array<Record<string, unknown>>;
  invoices: Array<Record<string, unknown>>;
  company: Record<string, unknown> | null;
}

async function findFileIdInFolderByName(
  token: string,
  folderId: string,
  fileName: string
): Promise<string | null> {
  const q = `'${folderId}' in parents and name = '${fileName}' and trashed=false`;
  const url = `${DRIVE_API_BASE}/files?q=${encodeURIComponent(q)}&fields=files(id,name,modifiedTime)&pageSize=5&supportsAllDrives=true&includeItemsFromAllDrives=true`;
  const res = await driveFetch(url, token);
  const data = (await res.json()) as { files?: { id: string; name: string }[] };
  return data.files?.[0]?.id || null;
}

export async function saveAgencyStockSnapshot(
  token: string,
  agency: AgencyDriveFolder,
  snapshot: AgencyDriveStockSnapshot
): Promise<{ fileId: string; exportedAt: string }> {
  const cleanPayload: AgencyDriveStockSnapshot = {
    ...snapshot,
    version: 1,
    agencyId: agency.manifest.id || agency.folderId,
    exportedAt: snapshot.exportedAt || new Date().toISOString(),
  };
  const jsonContent = JSON.stringify(cleanPayload);
  const existingId = await findFileIdInFolderByName(
    token,
    agency.folderId,
    AGENCY_STOCK_FILENAME
  );

  if (existingId) {
    try {
      await driveFetch(
        `${DRIVE_UPLOAD_BASE}/files/${encodeURIComponent(existingId)}?uploadType=media&supportsAllDrives=true`,
        token,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json; charset=UTF-8' },
          body: jsonContent,
        }
      );
      return { fileId: existingId, exportedAt: cleanPayload.exportedAt };
    } catch (err) {
      if (isAuthExpiredError(err)) throw err;
      const status = (err as { status?: number })?.status;
      if (status !== 403 && status !== 404) throw err;
      // If an existing file belonged to another creator and cannot be overwritten, upload a new copy below
    }
  }

  const { body, contentTypeHeader } = buildMultipartBody(
    {
      name: AGENCY_STOCK_FILENAME,
      parents: [agency.folderId],
      mimeType: 'application/json',
      description: `Données Gestion de Stock partagées pour l’agence ${agency.manifest.name}`,
      appProperties: {
        nbudgetType: 'stock_snapshot',
        agencyId: agency.manifest.id || agency.folderId,
      },
    },
    jsonContent
  );

  const res = await driveFetch(
    `${DRIVE_UPLOAD_BASE}/files?uploadType=multipart&fields=id&supportsAllDrives=true`,
    token,
    {
      method: 'POST',
      headers: { 'Content-Type': contentTypeHeader },
      body,
    }
  );
  const created = (await res.json()) as { id: string };
  return { fileId: created.id, exportedAt: cleanPayload.exportedAt };
}

export async function loadAgencyStockSnapshot(
  token: string,
  folderId: string
): Promise<AgencyDriveStockSnapshot | null> {
  const fileId = await findFileIdInFolderByName(token, folderId, AGENCY_STOCK_FILENAME);
  if (!fileId) return null;

  const res = await driveFetch(
    `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`,
    token
  );
  const parsed = (await res.json()) as Partial<AgencyDriveStockSnapshot>;
  if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.items)) {
    return null;
  }
  return {
    version: 1,
    agencyId: typeof parsed.agencyId === 'string' ? parsed.agencyId : folderId,
    workspaceId: typeof parsed.workspaceId === 'string' ? parsed.workspaceId : '',
    currency:
      typeof parsed.currency === 'string' && parsed.currency in CURRENCY_MAP
        ? (parsed.currency as CurrencyCode)
        : 'EUR',
    exportedAt: typeof parsed.exportedAt === 'string' ? parsed.exportedAt : '',
    exportedBy: typeof parsed.exportedBy === 'string' ? parsed.exportedBy : '',
    summary: parsed.summary || {
      totalItems: parsed.items.length,
      totalUnits: 0,
      totalValue: 0,
      lowStockCount: 0,
      outOfStockCount: 0,
    },
    items: parsed.items,
    movements: Array.isArray(parsed.movements) ? parsed.movements : [],
    suppliers: Array.isArray(parsed.suppliers) ? parsed.suppliers : [],
    clients: Array.isArray(parsed.clients) ? parsed.clients : [],
    invoices: Array.isArray(parsed.invoices) ? parsed.invoices : [],
    company: parsed.company && typeof parsed.company === 'object' ? parsed.company : null,
  };
}

