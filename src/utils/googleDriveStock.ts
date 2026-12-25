import { StockBackupPayload } from '../services/stockClient';
import { clearCachedAccessToken, getAccessToken, googleSignIn } from './googleAuth';

const DRIVE_BACKUP_FILE_NAME = 'nbudget-stock-backup.json';
const DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_BASE = 'https://www.googleapis.com/upload/drive/v3';

interface DriveFileMeta {
  id: string;
  name: string;
  modifiedTime?: string;
}

async function ensureToken(forceNew = false): Promise<string> {
  if (!forceNew) {
    const existing = getAccessToken();
    if (existing) return existing;
  }
  const result = await googleSignIn();
  return result.accessToken;
}

async function findExistingBackupFile(token: string): Promise<DriveFileMeta | null> {
  const q = encodeURIComponent(`name = '${DRIVE_BACKUP_FILE_NAME}' and trashed = false`);
  const url = `${DRIVE_API_BASE}/files?q=${q}&orderBy=modifiedTime%20desc&pageSize=1&fields=files(id,name,modifiedTime)`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (res.status === 401) {
    clearCachedAccessToken();
    throw new Error('AUTH_EXPIRED');
  }
  if (!res.ok) {
    throw new Error('Impossible de rechercher la sauvegarde sur Google Drive.');
  }
  const data = (await res.json()) as { files?: DriveFileMeta[] };
  return data.files?.[0] || null;
}

export async function uploadStockBackupToDrive(
  payload: StockBackupPayload
): Promise<{ fileId: string; modifiedTime: string }> {
  let token = await ensureToken(false);
  let existing: DriveFileMeta | null = null;

  try {
    existing = await findExistingBackupFile(token);
  } catch (err) {
    if (err instanceof Error && err.message === 'AUTH_EXPIRED') {
      token = await ensureToken(true);
      existing = await findExistingBackupFile(token);
    } else {
      throw err;
    }
  }

  const boundary = 'nbudget_stock_boundary_v2';
  const metadata = existing
    ? { name: DRIVE_BACKUP_FILE_NAME, mimeType: 'application/json' }
    : {
        name: DRIVE_BACKUP_FILE_NAME,
        mimeType: 'application/json',
        description: 'Sauvegarde N Budget — Stock, clients, fournisseurs, facturation et entreprise.',
      };

  const body =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: application/json\r\n\r\n` +
    `${JSON.stringify(payload, null, 2)}\r\n` +
    `--${boundary}--`;

  const uploadUrl = existing
    ? `${DRIVE_UPLOAD_BASE}/files/${encodeURIComponent(existing.id)}?uploadType=multipart&fields=id,modifiedTime`
    : `${DRIVE_UPLOAD_BASE}/files?uploadType=multipart&fields=id,modifiedTime`;

  const res = await fetch(uploadUrl, {
    method: existing ? 'PATCH' : 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': `multipart/related; boundary=${boundary}`,
    },
    body,
  });

  if (res.status === 401) {
    clearCachedAccessToken();
    throw new Error('Votre session Google a expiré. Cliquez à nouveau pour vous reconnecter.');
  }
  if (!res.ok) {
    throw new Error('Échec de l’envoi de la sauvegarde sur Google Drive.');
  }

  const saved = (await res.json()) as { id?: string; modifiedTime?: string };
  return {
    fileId: saved.id || existing?.id || '',
    modifiedTime: saved.modifiedTime || new Date().toISOString(),
  };
}

export async function downloadStockBackupFromDrive(): Promise<StockBackupPayload> {
  let token = await ensureToken(false);
  let existing: DriveFileMeta | null = null;

  try {
    existing = await findExistingBackupFile(token);
  } catch (err) {
    if (err instanceof Error && err.message === 'AUTH_EXPIRED') {
      token = await ensureToken(true);
      existing = await findExistingBackupFile(token);
    } else {
      throw err;
    }
  }

  if (!existing) {
    throw new Error('Aucune sauvegarde trouvée sur votre Google Drive.');
  }

  const res = await fetch(`${DRIVE_API_BASE}/files/${encodeURIComponent(existing.id)}?alt=media`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (res.status === 401) {
    clearCachedAccessToken();
    throw new Error('Votre session Google a expiré. Cliquez à nouveau pour vous reconnecter.');
  }
  if (!res.ok) {
    throw new Error('Impossible de télécharger la sauvegarde Google Drive.');
  }

  const parsed = (await res.json()) as Partial<StockBackupPayload>;
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Le fichier de sauvegarde Google Drive est invalide.');
  }

  return {
    version: typeof parsed.version === 'number' ? parsed.version : 1,
    exportedAt: typeof parsed.exportedAt === 'string' ? parsed.exportedAt : new Date().toISOString(),
    company: parsed.company || null,
    items: Array.isArray(parsed.items) ? parsed.items : [],
    movements: Array.isArray(parsed.movements) ? parsed.movements : [],
    suppliers: Array.isArray(parsed.suppliers) ? parsed.suppliers : [],
    clients: Array.isArray(parsed.clients) ? parsed.clients : [],
    invoices: Array.isArray(parsed.invoices) ? parsed.invoices : [],
  };
}

export function downloadStockBackupJsonFile(payload: StockBackupPayload): void {
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `nbudget-stock-sauvegarde-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
