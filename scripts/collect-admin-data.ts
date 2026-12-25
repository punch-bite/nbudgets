import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import {
  AdminCollectInputItem,
  getAdminDirectoryRecords,
  runAdminDataCollection,
} from '../server/services/admin/adminCollector.ts';
import {
  getSharedPostgresPool,
  getStorageMode,
} from '../server/services/shared/storage.ts';

function parseArg(prefix: string): string {
  const match = process.argv.find((arg) => arg.startsWith(prefix));
  return match ? match.slice(prefix.length).trim() : '';
}

function loadInputFile(filePath: string): AdminCollectInputItem[] {
  const resolved = path.resolve(process.cwd(), filePath);
  if (!fs.existsSync(resolved)) {
    throw new Error(`Fichier introuvable : ${resolved}`);
  }
  const raw = fs.readFileSync(resolved, 'utf8');
  const parsed = JSON.parse(raw) as unknown;

  if (Array.isArray(parsed)) {
    return parsed as AdminCollectInputItem[];
  }
  if (parsed && typeof parsed === 'object') {
    const obj = parsed as Record<string, unknown>;
    if (Array.isArray(obj.records)) return obj.records as AdminCollectInputItem[];
    if (Array.isArray(obj.users)) return obj.users as AdminCollectInputItem[];
    if (Array.isArray(obj.devices)) return obj.devices as AdminCollectInputItem[];
    // Support single N Budget backup JSON export containing userProfile
    if (obj.userProfile && typeof obj.userProfile === 'object') {
      const profile = obj.userProfile as Record<string, unknown>;
      return [
        {
          userName: typeof profile.name === 'string' ? profile.name : '',
          userEmail: typeof profile.email === 'string' ? profile.email : '',
          deviceModel: 'Export local N Budget',
          source: 'backup_import',
          lastSeenAt: typeof profile.updatedAt === 'number' ? profile.updatedAt : Date.now(),
        },
      ];
    }
  }
  throw new Error(
    'Format JSON non reconnu. Utilisez un tableau d’entrées ou { records | users | devices: [...] }.'
  );
}

async function syncViaAdminApi(
  apiBaseUrl: string,
  items: AdminCollectInputItem[],
  triggerServerCollect: boolean
): Promise<void> {
  const base = apiBaseUrl.replace(/\/+$/, '');
  const passcode = (process.env.ADMIN_PASSCODE || '').trim();
  if (!passcode) {
    throw new Error(
      'Variable ADMIN_PASSCODE manquante. Définissez ADMIN_PASSCODE dans votre environnement pour synchroniser via l’API.'
    );
  }

  const loginRes = await fetch(`${base}/api/services/admin/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password: passcode }),
  });
  const loginJson = (await loginRes.json().catch(() => ({}))) as {
    token?: string;
    error?: string;
  };
  if (!loginRes.ok || !loginJson.token) {
    throw new Error(loginJson.error || `Échec d’authentification admin (${loginRes.status}).`);
  }

  const headers = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${loginJson.token}`,
  };

  try {
    const endpoint = items.length > 0 ? '/api/services/admin/ingest' : '/api/services/admin/sync';
    const res = await fetch(`${base}${endpoint}`, {
      method: 'POST',
      headers,
      body: JSON.stringify(
        items.length > 0 ? { items, triggerServerCollect } : {}
      ),
    });
    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      throw new Error(String(json.error || `Erreur API (${res.status}).`));
    }
    console.log('Synchronisation API administrateur réussie :');
    console.log(JSON.stringify(json, null, 2));
  } finally {
    await fetch(`${base}/api/services/admin/auth/logout`, {
      method: 'POST',
      headers,
    }).catch(() => undefined);
  }
}

async function main(): Promise<void> {
  const inputPath = parseArg('--input=');
  const outputPath = parseArg('--output=');
  const syncApi = parseArg('--sync-api=') || (process.env.ADMIN_SYNC_URL || '').trim();
  const mode = getStorageMode();

  console.log('=== Collecte administrative N Budget ===');
  console.log(`Mode base de données : ${mode}`);

  let extraItems: AdminCollectInputItem[] = [];
  if (inputPath) {
    extraItems = loadInputFile(inputPath);
    console.log(`Entrées chargées depuis ${inputPath} : ${extraItems.length}`);
  }

  if (syncApi) {
    console.log(`Envoi vers la passerelle administrateur : ${syncApi}`);
    await syncViaAdminApi(syncApi, extraItems, true);
    return;
  }

  const report = await runAdminDataCollection(extraItems);
  const records = await getAdminDirectoryRecords();

  console.log('--- Rapport de collecte ---');
  console.log(`Appareils collectés & enregistrés : ${report.upsertedCount}`);
  console.log(`Utilisateurs avec nom             : ${report.namedUsersCount}`);
  console.log(`Adresses e-mail collectées        : ${report.emailsCount}`);
  console.log(`Téléphones / mobiles              : ${report.mobileDevicesCount}`);
  console.log(`Appareils avec app installée      : ${report.downloadedDevicesCount}`);
  console.log(`Sources analysées                 : ${JSON.stringify(report.sources)}`);

  if (mode === 'memory') {
    console.log(
      'Note : Aucune variable DATABASE_URL/PGHOST n’est définie. Les enregistrements en mémoire ne persistent pas entre processus ; utilisez DATABASE_URL ou --sync-api=http://127.0.0.1:3000 pour enregistrer dans le serveur actif.'
    );
  }

  if (outputPath) {
    const resolvedOut = path.resolve(process.cwd(), outputPath);
    fs.writeFileSync(
      resolvedOut,
      JSON.stringify({ report, records }, null, 2),
      'utf8'
    );
    console.log(`Instantané écrit dans : ${resolvedOut}`);
  }

  const pool = getSharedPostgresPool();
  if (pool) {
    await pool.end();
  }
}

main().catch((err) => {
  console.error('Échec du script de collecte :', err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
