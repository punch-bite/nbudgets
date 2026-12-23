import { CURRENCY_MAP, CurrencyCode } from '../types/expense';

const DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_BASE = 'https://www.googleapis.com/upload/drive/v3';
const AGENCY_FOLDER_PREFIX = 'N Budget — Agence ';
const MANIFEST_FILENAME = 'agency-manifest.json';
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
  const q = `'${folderId}' in parents and name != '${MANIFEST_FILENAME}' and trashed=false`;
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

export async function inviteAgencyMember(
  token: string,
  agency: AgencyDriveFolder,
  email: string,
  role: 'writer' | 'reader'
): Promise<AgencyDriveFolder> {
  const cleanEmail = normalizeEmail(email);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    throw new DriveApiError('Adresse e-mail Google invalide.', 400);
  }

  const permRes = await driveFetch(
    `${DRIVE_API_BASE}/files/${encodeURIComponent(agency.folderId)}/permissions?sendNotificationEmail=true&fields=id,role,emailAddress&supportsAllDrives=true`,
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
        permissionId: perm.id,
      },
    ],
  };

  return saveManifest(token, agency, nextManifest);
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

export async function deleteAgencyFolder(token: string, folderId: string): Promise<void> {
  await driveFetch(
    `${DRIVE_API_BASE}/files/${encodeURIComponent(folderId)}?supportsAllDrives=true`,
    token,
    { method: 'DELETE' }
  );
}
