import { FormEvent, useCallback, useEffect, useState } from 'react';
import { WireframeBlock, WireframeRegion } from '../components/Wireframe';
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  Building2,
  Database,
  Download,
  Laptop,
  LayoutDashboard,
  LogOut,
  Package,
  RefreshCw,
  Search,
  Server,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Tablet,
  Users,
} from 'lucide-react';
import {
  AdminAgenciesPayload,
  AdminAgencyWorkspaceRecord,
  AdminAuthStatus,
  AdminDeviceRecord,
  AdminDownloadsPayload,
  AdminEventRecord,
  AdminOverviewPayload,
  AdminServicesPayload,
  AdminStockPayload,
  clearAdminToken,
  downloadAdminCsvExport,
  fetchAdminAgencies,
  fetchAdminAuthStatus,
  fetchAdminDevices,
  fetchAdminDownloads,
  fetchAdminEvents,
  fetchAdminOverview,
  fetchAdminServices,
  fetchAdminStock,
  fetchAdminUsers,
  loginAdmin,
  logoutAdmin,
  setupAdminPassword,
  syncAdminDatabase,
  updateAdminAgencyStockAccess,
} from '../services/adminClient';
import { APP_VERSION } from '../../shared/version';
import { NBudgetLogo } from '../components/NBudgetLogo';
import { AdminAgenciesPanel, AdminStockPanel } from './AdminAgenciesStockPanels';

type AdminTab =
  | 'overview'
  | 'agencies'
  | 'stock'
  | 'users'
  | 'devices'
  | 'downloads'
  | 'telemetry'
  | 'services';

interface AdminAppProps {
  onExitToApp: () => void;
}

const EVENT_LABELS: Record<string, string> = {
  session_start: 'Connexion',
  login_profile: 'Profil enregistré',
  app_install: 'Installation app',
  app_download: 'Téléchargement',
  service_open: 'Ouverture module',
  agency_sync: 'Synchro agence',
  stock_update: 'Mouvement stock',
  report_export: 'Export rapport',
};

function formatDateTime(ts: number): string {
  if (!ts) return '-';
  return new Date(ts).toLocaleString('fr-FR', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function DeviceIcon({ type }: { type: 'mobile' | 'tablet' | 'desktop' }) {
  if (type === 'tablet') return <Tablet className="h-4 w-4 text-[#52525B] dark:text-[#A1A1AA]" />;
  if (type === 'desktop') return <Laptop className="h-4 w-4 text-[#52525B] dark:text-[#A1A1AA]" />;
  return <Smartphone className="h-4 w-4 text-[#047857] dark:text-[#34D399]" />;
}

export function AdminApp({ onExitToApp }: AdminAppProps) {
  const [authStatus, setAuthStatus] = useState<AdminAuthStatus | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [authError, setAuthError] = useState('');
  const [authBusy, setAuthBusy] = useState(false);

  const [tab, setTab] = useState<AdminTab>('overview');
  const [loadingData, setLoadingData] = useState(false);
  const [syncingDb, setSyncingDb] = useState(false);
  const [overview, setOverview] = useState<AdminOverviewPayload | null>(null);
  const [users, setUsers] = useState<AdminDeviceRecord[]>([]);
  const [devices, setDevices] = useState<AdminDeviceRecord[]>([]);
  const [downloads, setDownloads] = useState<AdminDownloadsPayload | null>(null);
  const [events, setEvents] = useState<AdminEventRecord[]>([]);
  const [servicesPayload, setServicesPayload] = useState<AdminServicesPayload | null>(null);
  const [agenciesPayload, setAgenciesPayload] = useState<AdminAgenciesPayload | null>(null);
  const [stockPayload, setStockPayload] = useState<AdminStockPayload | null>(null);
  const [busyAgencyId, setBusyAgencyId] = useState<string | null>(null);

  const [userSearch, setUserSearch] = useState('');
  const [deviceFilter, setDeviceFilter] = useState<'' | 'mobile' | 'tablet' | 'desktop'>('');
  const [eventFilter, setEventFilter] = useState('');
  const [stockWorkspaceFilter, setStockWorkspaceFilter] = useState('');
  const [stockStatusFilter, setStockStatusFilter] = useState<'all' | 'alerts' | 'out' | 'low'>('all');
  const [stockSearch, setStockSearch] = useState('');
  const [toast, setToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 2800);
  };

  const checkAuth = useCallback(async () => {
    setAuthLoading(true);
    try {
      const status = await fetchAdminAuthStatus();
      setAuthStatus(status);
    } catch {
      setAuthError('Service administrateur momentanément indisponible.');
    } finally {
      setAuthLoading(false);
    }
  }, []);

  useEffect(() => {
    void checkAuth();
  }, [checkAuth]);

  const loadTabData = useCallback(
    async (targetTab: AdminTab = tab) => {
      setLoadingData(true);
      try {
        if (targetTab === 'overview') {
          setOverview(await fetchAdminOverview());
        } else if (targetTab === 'agencies') {
          setAgenciesPayload(await fetchAdminAgencies());
        } else if (targetTab === 'stock') {
          setStockPayload(
            await fetchAdminStock({
              workspaceId: stockWorkspaceFilter,
              q: stockSearch,
              status: stockStatusFilter,
            })
          );
        } else if (targetTab === 'users') {
          setUsers(await fetchAdminUsers(userSearch));
        } else if (targetTab === 'devices') {
          setDevices(await fetchAdminDevices(deviceFilter));
        } else if (targetTab === 'downloads') {
          setDownloads(await fetchAdminDownloads());
        } else if (targetTab === 'telemetry') {
          setEvents(await fetchAdminEvents(eventFilter));
        } else if (targetTab === 'services') {
          setServicesPayload(await fetchAdminServices());
        }
      } catch (err) {
        if (err instanceof Error && err.message === 'SESSION_EXPIRED') {
          clearAdminToken();
          setAuthStatus((prev) => (prev ? { ...prev, authenticated: false } : prev));
        } else {
          showToast('Erreur de chargement des données.');
        }
      } finally {
        setLoadingData(false);
      }
    },
    [deviceFilter, eventFilter, stockSearch, stockStatusFilter, stockWorkspaceFilter, tab, userSearch]
  );

  useEffect(() => {
    if (!authStatus?.authenticated) return;
    void loadTabData(tab);
  }, [authStatus?.authenticated, loadTabData, tab]);

  const handleAuthSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setAuthError('');
    if (authStatus?.needsSetup) {
      if (password.trim().length < 8) {
        setAuthError('Le mot de passe doit contenir au moins 8 caractères.');
        return;
      }
      if (password !== confirmPassword) {
        setAuthError('Les deux mots de passe ne correspondent pas.');
        return;
      }
      setAuthBusy(true);
      try {
        await setupAdminPassword(password);
        setPassword('');
        setConfirmPassword('');
        setAuthStatus({
          configured: true,
          needsSetup: false,
          source: 'claimed',
          authenticated: true,
        });
      } catch (err) {
        setAuthError(err instanceof Error ? err.message : 'Configuration impossible.');
      } finally {
        setAuthBusy(false);
      }
      return;
    }

    setAuthBusy(true);
    try {
      await loginAdmin(password);
      setPassword('');
      setAuthStatus((prev) => (prev ? { ...prev, authenticated: true } : prev));
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Mot de passe incorrect.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleLogout = async () => {
    await logoutAdmin();
    setOverview(null);
    setUsers([]);
    setDevices([]);
    setDownloads(null);
    setEvents([]);
    setServicesPayload(null);
    setAgenciesPayload(null);
    setStockPayload(null);
    setAuthStatus((prev) => (prev ? { ...prev, authenticated: false } : prev));
  };

  const handleAgencyStockPatch = async (
    agency: AdminAgencyWorkspaceRecord,
    patch: {
      stockAccessEnabled?: boolean;
      stockAccessMode?: 'read' | 'write';
      stockWorkspaceId?: string;
    },
    successMsg: string
  ) => {
    setBusyAgencyId(agency.id);
    try {
      await updateAdminAgencyStockAccess(agency.id, patch);
      showToast(successMsg);
      setAgenciesPayload(await fetchAdminAgencies());
    } catch (err) {
      if (err instanceof Error && err.message === 'SESSION_EXPIRED') {
        clearAdminToken();
        setAuthStatus((prev) => (prev ? { ...prev, authenticated: false } : prev));
      } else {
        showToast(err instanceof Error ? err.message : 'Action impossible pour le moment.');
      }
    } finally {
      setBusyAgencyId(null);
    }
  };

  const handleExport = async () => {
    try {
      await downloadAdminCsvExport();
      showToast('Rapport exporté avec succès.');
    } catch {
      showToast('Export impossible pour le moment.');
    }
  };

  const handleSyncDatabase = async () => {
    setSyncingDb(true);
    try {
      const report = await syncAdminDatabase();
      showToast(
        `Base synchronisée : ${report.upsertedCount} appareil(s), ${report.emailsCount} e-mail(s).`
      );
      await loadTabData(tab);
    } catch (err) {
      if (err instanceof Error && err.message === 'SESSION_EXPIRED') {
        clearAdminToken();
        setAuthStatus((prev) => (prev ? { ...prev, authenticated: false } : prev));
      } else {
        showToast('Synchronisation impossible pour le moment.');
      }
    } finally {
      setSyncingDb(false);
    }
  };

  if (authLoading) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[#F4F5F7] p-4 dark:bg-[#0B0D10]">
        <WireframeRegion
          label="Chargement de la console administrateur"
          className="w-full max-w-[400px] space-y-4 rounded-xl border border-black/[0.08] bg-white p-6 shadow-sm dark:border-white/[0.08] dark:bg-[#14171D] sm:p-7"
        >
          <div className="flex items-center gap-3">
            <WireframeBlock className="h-9 w-9 !rounded-lg" />
            <div className="flex-1 space-y-1.5">
              <WireframeBlock className="h-4 w-36" />
              <WireframeBlock className="h-3 w-48 max-w-full opacity-65" />
            </div>
          </div>
          <WireframeBlock className="h-11 w-full !rounded-lg" />
          <WireframeBlock className="h-11 w-full !rounded-lg" />
        </WireframeRegion>
      </div>
    );
  }

  if (!authStatus?.authenticated) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center bg-[#F4F5F7] p-4 dark:bg-[#0B0D10]">
        <div className="w-full max-w-[400px] rounded-xl border border-black/[0.08] bg-white p-6 shadow-sm dark:border-white/[0.08] dark:bg-[#14171D] sm:p-7">
          <div className="flex items-center gap-3">
            <NBudgetLogo size={42} />
            <div className="min-w-0">
              <h1 className="truncate text-[16px] font-bold tracking-[-0.02em] text-[#111113] dark:text-[#F4F4F5]">
                N Budget · Espace privé
              </h1>
              <p className="text-[11.5px] text-[#6E6E77] dark:text-[#A1A1AA]">
                {authStatus?.needsSetup
                  ? 'Créez votre mot de passe pour sécuriser cet espace'
                  : 'Accès réservé · Suivi des visites et des appareils'}
              </p>
            </div>
          </div>

          <form onSubmit={(e) => void handleAuthSubmit(e)} className="mt-6 space-y-4">
            {authStatus?.needsSetup && (
              <div className="rounded-md bg-[#EAF1FA] p-3 text-[11.5px] leading-relaxed text-[#1E3A5F] dark:bg-[#151D2B] dark:text-[#BFDBFE]">
                Aucun mot de passe administrateur n’est encore défini. Créez le vôtre maintenant
                pour verrouiller l’accès à cette console.
              </div>
            )}

            <div>
              <label
                htmlFor="admin-password"
                className="mb-1.5 block text-[11.5px] font-medium text-[#52525B] dark:text-[#D4D4D8]"
              >
                {authStatus?.needsSetup
                  ? 'Nouveau mot de passe administrateur (8+ caractères)'
                  : 'Mot de passe administrateur'}
              </label>
              <input
                id="admin-password"
                type="password"
                autoComplete={authStatus?.needsSetup ? 'new-password' : 'current-password'}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••••••"
                className="h-11 w-full rounded-md border border-black/[0.1] bg-[#FAFAFC] px-3 text-[13px] text-[#111113] focus:outline-none focus:ring-2 focus:ring-[#111113] dark:border-white/[0.12] dark:bg-[#1B1F27] dark:text-[#F4F4F5] dark:focus:ring-[#F4F4F5]"
              />
            </div>

            {authStatus?.needsSetup && (
              <div>
                <label
                  htmlFor="admin-password-confirm"
                  className="mb-1.5 block text-[11.5px] font-medium text-[#52525B] dark:text-[#D4D4D8]"
                >
                  Confirmer le mot de passe
                </label>
                <input
                  id="admin-password-confirm"
                  type="password"
                  autoComplete="new-password"
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="••••••••••••"
                  className="h-11 w-full rounded-md border border-black/[0.1] bg-[#FAFAFC] px-3 text-[13px] text-[#111113] focus:outline-none focus:ring-2 focus:ring-[#111113] dark:border-white/[0.12] dark:bg-[#1B1F27] dark:text-[#F4F4F5] dark:focus:ring-[#F4F4F5]"
                />
              </div>
            )}

            {authError && (
              <p className="rounded-md bg-[#FFF1F2] px-3 py-2 text-[11.5px] font-medium text-[#BE123C] dark:bg-[#4C0519]/40 dark:text-[#FDA4AF]">
                {authError}
              </p>
            )}

            <button
              type="submit"
              disabled={authBusy}
              className="flex h-11 w-full items-center justify-center gap-2 rounded-md bg-[#111113] text-[13px] font-semibold text-white transition-opacity hover:opacity-95 disabled:opacity-50 dark:bg-[#F4F4F5] dark:text-[#0C0C0E]"
            >
              <ShieldCheck className="h-4 w-4" />
              <span>
                {authBusy
                  ? 'Vérification…'
                  : authStatus?.needsSetup
                    ? 'Activer l’espace administrateur'
                    : 'Se connecter'}
              </span>
            </button>
          </form>

          <button
            type="button"
            onClick={onExitToApp}
            className="mt-4 flex h-10 w-full items-center justify-center gap-1.5 rounded-md text-[12px] font-medium text-[#6E6E77] hover:bg-[#F2F2F5] hover:text-[#111113] dark:text-[#A1A1AA] dark:hover:bg-[#1E222B] dark:hover:text-[#F4F4F5]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Retour à N Budget</span>
          </button>
        </div>
      </div>
    );
  }

  const navItems: { id: AdminTab; label: string; icon: typeof LayoutDashboard }[] = [
    { id: 'overview', label: 'Vue d’ensemble', icon: LayoutDashboard },
    { id: 'agencies', label: 'Agences & Accès', icon: Building2 },
    { id: 'stock', label: 'Gestion de Stock', icon: Package },
    { id: 'users', label: 'Utilisateurs', icon: Users },
    { id: 'devices', label: 'Appareils', icon: Smartphone },
    { id: 'downloads', label: 'Téléchargements', icon: Download },
    { id: 'telemetry', label: 'Activité', icon: Activity },
    { id: 'services', label: 'Services', icon: Server },
  ];

  const maxDaily = Math.max(
    1,
    ...(overview?.dailyActivity.map((d) => Math.max(d.connections, d.downloads)) || [1])
  );

  return (
    <div className="min-h-dvh bg-[#F4F5F7] text-[#111113] dark:bg-[#0B0D10] dark:text-[#F4F4F5] lg:flex">
      {/* Admin Sidebar */}
      <aside className="flex flex-col border-b border-black/[0.07] bg-white dark:border-white/[0.07] dark:bg-[#111419] lg:sticky lg:top-0 lg:h-dvh lg:w-64 lg:shrink-0 lg:border-b-0 lg:border-r">
        <div className="flex h-16 items-center justify-between px-5">
          <div className="flex items-center gap-2.5">
            <NBudgetLogo size={28} />
            <div className="leading-tight">
              <div className="text-[13.5px] font-bold tracking-[-0.02em]">N Budget Admin</div>
              <div className="text-[10px] font-medium text-[#8E8E96] tabular-nums dark:text-[#71717A]">
                Version {APP_VERSION} · Console de contrôle
              </div>
            </div>
          </div>
        </div>

        <nav className="flex gap-1 overflow-x-auto px-3 pb-3 lg:flex-1 lg:flex-col lg:space-y-1 lg:overflow-visible lg:py-2">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`flex h-10 shrink-0 items-center gap-2.5 whitespace-nowrap rounded-md px-3 text-[12.5px] font-medium transition-colors lg:w-full ${
                  active
                    ? 'bg-[#111113] text-white dark:bg-[#F4F4F5] dark:text-[#0C0C0E]'
                    : 'text-[#52525B] hover:bg-[#F2F2F5] hover:text-[#111113] dark:text-[#A1A1AA] dark:hover:bg-[#1A1F27] dark:hover:text-[#F4F4F5]'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="hidden space-y-1.5 border-t border-black/[0.06] p-3 dark:border-white/[0.07] lg:block">
          <button
            type="button"
            onClick={onExitToApp}
            className="flex h-9 w-full items-center gap-2.5 rounded-md px-3 text-[12px] font-medium text-[#52525B] hover:bg-[#F2F2F5] dark:text-[#A1A1AA] dark:hover:bg-[#1A1F27]"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Ouvrir N Budget</span>
          </button>
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="flex h-9 w-full items-center gap-2.5 rounded-md px-3 text-[12px] font-medium text-[#DC2626] hover:bg-[#FFF1F2] dark:text-[#FB7185] dark:hover:bg-[#4C0519]/30"
          >
            <LogOut className="h-4 w-4" />
            <span>Déconnexion</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 items-center justify-between border-b border-black/[0.07] bg-white px-4 dark:border-white/[0.07] dark:bg-[#111419] sm:px-6">
          <div className="flex min-w-0 items-center gap-2 text-[12.5px]">
            <span className="text-[#8E8E96]">Administration</span>
            <span className="text-[#D4D4D8] dark:text-[#3F3F46]">/</span>
            <span className="truncate font-semibold">
              {navItems.find((n) => n.id === tab)?.label}
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              disabled={syncingDb}
              onClick={() => void handleSyncDatabase()}
              title="Collecter et enregistrer tous les profils et appareils dans la base administrative"
              className="inline-flex h-9 items-center gap-1.5 rounded-md border border-[#047857]/25 bg-[#ECFDF5] px-3 text-[12px] font-semibold text-[#047857] hover:bg-[#D1FAE5] disabled:opacity-60 dark:border-[#34D399]/25 dark:bg-[#0D231B] dark:text-[#6EE7B7] dark:hover:bg-[#133226]"
            >
              <Database className={`h-3.5 w-3.5 ${syncingDb ? 'animate-pulse' : ''}`} />
              <span className="hidden sm:inline">
                {syncingDb ? 'Collecte…' : 'Synchroniser'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => void loadTabData(tab)}
              className="inline-flex h-9 items-center gap-1.5 rounded-md border border-black/[0.08] bg-white px-3 text-[12px] font-medium text-[#111113] hover:bg-[#FAFAFC] dark:border-white/[0.1] dark:bg-[#181C23] dark:text-[#F4F4F5]"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loadingData ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Actualiser</span>
            </button>
            <button
              type="button"
              onClick={() => void handleExport()}
              className="inline-flex h-9 items-center gap-1.5 rounded-md bg-[#111113] px-3 text-[12px] font-semibold text-white hover:opacity-90 dark:bg-[#F4F4F5] dark:text-[#0C0C0E]"
            >
              <Download className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Exporter</span>
            </button>
            <button
              type="button"
              onClick={() => void handleLogout()}
              aria-label="Déconnexion"
              className="flex h-9 w-9 items-center justify-center rounded-md border border-black/[0.08] text-[#DC2626] dark:border-white/[0.1] lg:hidden"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1360px] flex-1 space-y-5 p-4 sm:p-6">
          {/* OVERVIEW */}
          {tab === 'overview' && overview && (
            <>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                {[
                  { label: 'Utilisateurs', value: overview.kpis.totalUsers },
                  { label: 'Appareils', value: overview.kpis.totalDevices },
                  { label: 'Actifs (24 h)', value: overview.kpis.active24h },
                  { label: 'Connexions', value: overview.kpis.totalConnections },
                  { label: 'Téléchargements', value: overview.kpis.totalDownloads },
                  { label: 'Agences', value: overview.kpis.agencyWorkspaces },
                ].map((kpi) => (
                  <div
                    key={kpi.label}
                    className="min-w-0 overflow-hidden rounded-lg border border-black/[0.07] bg-white p-3.5 dark:border-white/[0.08] dark:bg-[#14171D] sm:p-4"
                  >
                    <div className="truncate text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
                      {kpi.label}
                    </div>
                    <div className="mt-1.5 truncate font-mono text-[22px] font-bold tracking-tight tabular-nums sm:text-[24px]">
                      {kpi.value}
                    </div>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
                <section className="min-w-0 overflow-hidden rounded-lg border border-black/[0.07] bg-white p-4 dark:border-white/[0.08] dark:bg-[#14171D] sm:p-5 lg:col-span-2">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h2 className="text-[14px] font-semibold">
                      Visites et téléchargements (7 jours)
                    </h2>
                    <span className="truncate text-[11px] text-[#6E6E77] dark:text-[#A1A1AA]">
                      {overview.storage === 'postgres' ? 'Base PostgreSQL' : 'Sauvegarde serveur'}
                    </span>
                  </div>
                  <div className="mt-6 grid grid-cols-7 gap-3">
                    {overview.dailyActivity.map((day) => {
                      const connH = Math.max(4, Math.round((day.connections / maxDaily) * 120));
                      const dlH = Math.max(
                        day.downloads > 0 ? 6 : 0,
                        Math.round((day.downloads / maxDaily) * 120)
                      );
                      return (
                        <div key={day.label} className="flex flex-col items-center gap-2">
                          <div className="flex h-[126px] items-end gap-1">
                            <div
                              title={`${day.connections} connexions`}
                              style={{ height: `${connH}px` }}
                              className="w-3 rounded-t bg-[#111113] dark:bg-[#F4F4F5] sm:w-4"
                            />
                            {dlH > 0 && (
                              <div
                                title={`${day.downloads} téléchargements`}
                                style={{ height: `${dlH}px` }}
                                className="w-3 rounded-t bg-[#059669] sm:w-4"
                              />
                            )}
                          </div>
                          <div className="text-[10.5px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
                            {day.label}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>

                <section className="rounded-lg border border-black/[0.07] bg-white p-5 dark:border-white/[0.08] dark:bg-[#14171D]">
                  <h2 className="text-[14px] font-semibold">Répartition des appareils</h2>
                  <div className="mt-4 space-y-3">
                    {Object.entries(overview.platformBreakdown).map(([plat, count]) => {
                      const pct =
                        overview.kpis.totalDevices > 0
                          ? Math.round((count / overview.kpis.totalDevices) * 100)
                          : 0;
                      return (
                        <div key={plat} className="space-y-1">
                          <div className="flex items-center justify-between text-[12px]">
                            <span className="font-medium">{plat}</span>
                            <span className="font-mono text-[#6E6E77] tabular-nums dark:text-[#A1A1AA]">
                              {count} · {pct}%
                            </span>
                          </div>
                          <div className="h-2 overflow-hidden rounded-full bg-[#F2F2F5] dark:bg-[#222630]">
                            <div
                              style={{ width: `${pct}%` }}
                              className="h-full rounded-full bg-[#059669]"
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  <div className="mt-5 border-t border-black/[0.06] pt-4 text-[12px] text-[#6E6E77] dark:border-white/[0.07] dark:text-[#A1A1AA]">
                    Module Stock :{' '}
                    <strong className="font-mono text-[#111113] dark:text-[#F4F4F5]">
                      {overview.kpis.stockItems}
                    </strong>{' '}
                    articles ·{' '}
                    <strong className="font-mono text-[#D97706] dark:text-[#FBBF24]">
                      {overview.kpis.stockLowAlerts}
                    </strong>{' '}
                    alertes
                  </div>
                </section>
              </div>

              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <section className="rounded-lg border border-black/[0.07] bg-white p-5 dark:border-white/[0.08] dark:bg-[#14171D]">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Building2 className="h-4 w-4 text-[#059669] dark:text-[#34D399]" />
                      <h2 className="text-[14px] font-semibold">Passerelle Agences &amp; Stock</h2>
                    </div>
                    <button
                      type="button"
                      onClick={() => setTab('agencies')}
                      className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-[#047857] hover:underline dark:text-[#34D399]"
                    >
                      <span>Gérer les accès</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div className="mt-4 grid grid-cols-3 gap-3 text-[12px]">
                    <div className="rounded border border-black/[0.05] bg-[#FAFAFC] p-3 dark:border-white/[0.06] dark:bg-[#1A1D24]">
                      <div className="text-[10.5px] text-[#6E6E77] dark:text-[#A1A1AA]">
                        Agences actives
                      </div>
                      <div className="mt-1 font-mono text-[17px] font-bold tabular-nums">
                        {overview.kpis.agencyWorkspaces}
                      </div>
                    </div>
                    <div className="rounded border border-black/[0.05] bg-[#FAFAFC] p-3 dark:border-white/[0.06] dark:bg-[#1A1D24]">
                      <div className="text-[10.5px] text-[#6E6E77] dark:text-[#A1A1AA]">
                        Stock autorisé
                      </div>
                      <div className="mt-1 font-mono text-[17px] font-bold text-[#047857] tabular-nums dark:text-[#34D399]">
                        {overview.kpis.agencyStockConnected ?? overview.kpis.agencyWorkspaces}
                      </div>
                    </div>
                    <div className="rounded border border-black/[0.05] bg-[#FAFAFC] p-3 dark:border-white/[0.06] dark:bg-[#1A1D24]">
                      <div className="text-[10.5px] text-[#6E6E77] dark:text-[#A1A1AA]">
                        Invitations
                      </div>
                      <div className="mt-1 font-mono text-[17px] font-bold tabular-nums">
                        {overview.kpis.agencyInvitations}
                      </div>
                    </div>
                  </div>
                </section>

                <section className="rounded-lg border border-black/[0.07] bg-white p-5 dark:border-white/[0.08] dark:bg-[#14171D]">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Package className="h-4 w-4 text-[#059669] dark:text-[#34D399]" />
                      <h2 className="text-[14px] font-semibold">Supervision Gestion de Stock</h2>
                    </div>
                    <button
                      type="button"
                      onClick={() => setTab('stock')}
                      className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-[#047857] hover:underline dark:text-[#34D399]"
                    >
                      <span>Ouvrir le stock</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div className="mt-4 grid grid-cols-3 gap-3 text-[12px]">
                    <div className="rounded border border-black/[0.05] bg-[#FAFAFC] p-3 dark:border-white/[0.06] dark:bg-[#1A1D24]">
                      <div className="text-[10.5px] text-[#6E6E77] dark:text-[#A1A1AA]">
                        Articles
                      </div>
                      <div className="mt-1 font-mono text-[17px] font-bold tabular-nums">
                        {overview.kpis.stockItems}
                      </div>
                    </div>
                    <div className="rounded border border-black/[0.05] bg-[#FAFAFC] p-3 dark:border-white/[0.06] dark:bg-[#1A1D24]">
                      <div className="text-[10.5px] text-[#6E6E77] dark:text-[#A1A1AA]">
                        Valorisation
                      </div>
                      <div className="mt-1 truncate font-mono text-[15px] font-bold text-[#047857] tabular-nums dark:text-[#34D399]">
                        {new Intl.NumberFormat('fr-FR', {
                          style: 'currency',
                          currency: 'EUR',
                          maximumFractionDigits: 0,
                        }).format(overview.kpis.stockTotalValue || 0)}
                      </div>
                    </div>
                    <div className="rounded border border-black/[0.05] bg-[#FAFAFC] p-3 dark:border-white/[0.06] dark:bg-[#1A1D24]">
                      <div className="text-[10.5px] text-[#6E6E77] dark:text-[#A1A1AA]">
                        Alertes stock
                      </div>
                      <div className="mt-1 font-mono text-[17px] font-bold text-[#D97706] tabular-nums dark:text-[#FBBF24]">
                        {overview.kpis.stockLowAlerts}
                      </div>
                    </div>
                  </div>
                </section>
              </div>

              {(overview.firewall || overview.versioning) && (
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                  {overview.firewall && (
                    <section className="rounded-lg border border-black/[0.07] bg-white p-5 dark:border-white/[0.08] dark:bg-[#14171D]">
                      <div className="flex items-center justify-between gap-2">
                        <h2 className="flex items-center gap-2 text-[14px] font-semibold">
                          <ShieldCheck className="h-4 w-4 text-[#059669] dark:text-[#34D399]" />
                          <span>Pare-feu applicatif</span>
                        </h2>
                        <span className="text-[11px] font-semibold text-[#047857] dark:text-[#34D399]">
                          Actif ({overview.firewall.rulesCount} règles)
                        </span>
                      </div>
                      <div className="mt-4 grid grid-cols-3 gap-3 text-[12px]">
                        <div className="rounded border border-black/[0.05] bg-[#FAFAFC] p-3 dark:border-white/[0.06] dark:bg-[#1A1D24]">
                          <div className="text-[10.5px] text-[#6E6E77] dark:text-[#A1A1AA]">
                            Inspectées
                          </div>
                          <div className="mt-1 font-mono text-[17px] font-bold tabular-nums">
                            {overview.firewall.totalInspected}
                          </div>
                        </div>
                        <div className="rounded border border-black/[0.05] bg-[#FAFAFC] p-3 dark:border-white/[0.06] dark:bg-[#1A1D24]">
                          <div className="text-[10.5px] text-[#6E6E77] dark:text-[#A1A1AA]">
                            Bloquées
                          </div>
                          <div className="mt-1 font-mono text-[17px] font-bold text-[#DC2626] tabular-nums dark:text-[#FB7185]">
                            {overview.firewall.blockedRequests}
                          </div>
                        </div>
                        <div className="rounded border border-black/[0.05] bg-[#FAFAFC] p-3 dark:border-white/[0.06] dark:bg-[#1A1D24]">
                          <div className="text-[10.5px] text-[#6E6E77] dark:text-[#A1A1AA]">
                            Débit limité
                          </div>
                          <div className="mt-1 font-mono text-[17px] font-bold text-[#D97706] tabular-nums dark:text-[#FBBF24]">
                            {overview.firewall.rateLimitedRequests}
                          </div>
                        </div>
                      </div>
                    </section>
                  )}

                  {overview.versioning && (
                    <section className="rounded-lg border border-black/[0.07] bg-white p-5 dark:border-white/[0.08] dark:bg-[#14171D]">
                      <div className="flex items-center justify-between gap-2">
                        <h2 className="text-[14px] font-semibold">Versionnement &amp; Mise à jour</h2>
                        <span className="font-mono text-[11.5px] font-semibold text-[#111113] dark:text-[#F4F4F5]">
                          v{overview.versioning.version} · API {overview.versioning.apiVersion}
                        </span>
                      </div>
                      <p className="mt-1.5 text-[11.5px] text-[#6E6E77] dark:text-[#A1A1AA]">
                        Build {overview.versioning.versionCode} · Canal {overview.versioning.channel} · Publiée le{' '}
                        {overview.versioning.releaseDate}
                      </p>
                      <ul className="mt-3 space-y-1 text-[11.5px] text-[#3F3F46] dark:text-[#D4D4D8]">
                        {overview.versioning.releaseNotes.slice(0, 3).map((note) => (
                          <li key={note} className="truncate">
                            · {note}
                          </li>
                        ))}
                      </ul>
                    </section>
                  )}
                </div>
              )}
            </>
          )}

          {/* AGENCIES & STOCK ACCESS */}
          {tab === 'agencies' && agenciesPayload && (
            <AdminAgenciesPanel
              data={agenciesPayload}
              busyAgencyId={busyAgencyId}
              onToggleStockAccess={(ag) =>
                void handleAgencyStockPatch(
                  ag,
                  { stockAccessEnabled: !ag.stockAccessEnabled },
                  !ag.stockAccessEnabled
                    ? `Accès au Stock activé pour « ${ag.name} ».`
                    : `Accès au Stock suspendu pour « ${ag.name} ».`
                )
              }
              onChangeStockMode={(ag, mode) =>
                void handleAgencyStockPatch(
                  ag,
                  { stockAccessMode: mode },
                  mode === 'write'
                    ? `« ${ag.name} » peut consulter et modifier le Stock.`
                    : `« ${ag.name} » est passée en lecture seule sur le Stock.`
                )
              }
              onChangeStockWorkspace={(ag, workspaceId) =>
                void handleAgencyStockPatch(
                  ag,
                  { stockWorkspaceId: workspaceId },
                  `Espace Stock lié mis à jour pour « ${ag.name} ».`
                )
              }
              onInspectWorkspaceStock={(workspaceId) => {
                setStockWorkspaceFilter(workspaceId);
                setTab('stock');
              }}
            />
          )}

          {/* STOCK SUPERVISION */}
          {tab === 'stock' && stockPayload && (
            <AdminStockPanel
              data={stockPayload}
              workspaceFilter={stockWorkspaceFilter}
              statusFilter={stockStatusFilter}
              searchQuery={stockSearch}
              onWorkspaceFilterChange={setStockWorkspaceFilter}
              onStatusFilterChange={setStockStatusFilter}
              onSearchQueryChange={setStockSearch}
            />
          )}

          {/* USERS */}
          {tab === 'users' && (
            <div className="space-y-4">
              <div className="relative max-w-sm">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8E8E96]" />
                <input
                  type="search"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder="Rechercher nom, e-mail, téléphone…"
                  className="h-10 w-full rounded-md border border-black/[0.08] bg-white pl-9 pr-3 text-[12.5px] focus:outline-none focus:ring-2 focus:ring-[#111113] dark:border-white/[0.1] dark:bg-[#14171D]"
                />
              </div>

              <div className="overflow-x-auto rounded-lg border border-black/[0.07] bg-white dark:border-white/[0.08] dark:bg-[#14171D]">
                <table className="w-full min-w-[780px] border-collapse text-left text-[12.5px]">
                  <thead>
                    <tr className="border-b border-black/[0.06] text-[11px] font-semibold text-[#6E6E77] dark:border-white/[0.07] dark:text-[#A1A1AA]">
                      <th className="px-4 py-3">Utilisateur</th>
                      <th className="px-4 py-3">Téléphone / Appareil</th>
                      <th className="px-4 py-3">Système &amp; Version</th>
                      <th className="px-4 py-3 text-right">Connexions</th>
                      <th className="px-4 py-3">Installé</th>
                      <th className="px-4 py-3">Dernière connexion</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
                    {users.length === 0 ? (
                      <tr>
                        <td
                          colSpan={6}
                          className="px-4 py-12 text-center text-[12.5px] text-[#6E6E77] dark:text-[#A1A1AA]"
                        >
                          Aucun utilisateur enregistré pour le moment.
                        </td>
                      </tr>
                    ) : (
                      users.map((u) => (
                        <tr key={u.deviceId} className="hover:bg-[#FAFAFC] dark:hover:bg-[#191D25]">
                          <td className="px-4 py-3">
                            <div className="font-semibold">
                              {u.userName || 'Utilisateur anonyme'}
                            </div>
                            <div className="text-[11px] text-[#6E6E77] dark:text-[#A1A1AA]">
                              {u.userEmail || 'E-mail non renseigné'}
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2">
                              <DeviceIcon type={u.deviceType} />
                              <span>{u.deviceModel}</span>
                            </div>
                          </td>
                          <td className="px-4 py-3 text-[#52525B] dark:text-[#D4D4D8]">
                            {u.osName} · v{u.appVersion}
                          </td>
                          <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums">
                            {u.connectionsCount}
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`text-[11.5px] font-semibold ${
                                u.downloaded
                                  ? 'text-[#047857] dark:text-[#34D399]'
                                  : 'text-[#8E8E96]'
                              }`}
                            >
                              {u.downloaded ? 'Oui' : 'Web'}
                            </span>
                          </td>
                          <td className="px-4 py-3 font-mono text-[11.5px] text-[#6E6E77] tabular-nums dark:text-[#A1A1AA]">
                            {formatDateTime(u.lastSeenAt)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* DEVICES */}
          {tab === 'devices' && (
            <div className="space-y-4">
              <div className="inline-flex rounded-md border border-black/[0.06] bg-white p-1 dark:border-white/[0.08] dark:bg-[#14171D]">
                {(
                  [
                    ['', 'Tous'],
                    ['mobile', 'Téléphones'],
                    ['tablet', 'Tablettes'],
                    ['desktop', 'Ordinateurs'],
                  ] as const
                ).map(([val, label]) => (
                  <button
                    key={val || 'all'}
                    type="button"
                    onClick={() => setDeviceFilter(val)}
                    className={`h-8 rounded px-3 text-[12px] font-medium ${
                      deviceFilter === val
                        ? 'bg-[#111113] text-white dark:bg-[#F4F4F5] dark:text-[#0C0C0E]'
                        : 'text-[#6E6E77] dark:text-[#A1A1AA]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="overflow-x-auto rounded-lg border border-black/[0.07] bg-white dark:border-white/[0.08] dark:bg-[#14171D]">
                <table className="w-full min-w-[820px] border-collapse text-left text-[12.5px]">
                  <thead>
                    <tr className="border-b border-black/[0.06] text-[11px] font-semibold text-[#6E6E77] dark:border-white/[0.07] dark:text-[#A1A1AA]">
                      <th className="px-4 py-3">Modèle / Appareil</th>
                      <th className="px-4 py-3">OS &amp; Navigateur</th>
                      <th className="px-4 py-3">Mode</th>
                      <th className="px-4 py-3">Écran / Fuseau</th>
                      <th className="px-4 py-3">Utilisateur lié</th>
                      <th className="px-4 py-3 text-right">Accès</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
                    {devices.length === 0 ? (
                      <tr>
                        <td
                          colSpan={6}
                          className="px-4 py-12 text-center text-[#6E6E77] dark:text-[#A1A1AA]"
                        >
                          Aucun appareil détecté pour ce filtre.
                        </td>
                      </tr>
                    ) : (
                      devices.map((d) => (
                        <tr key={d.deviceId} className="hover:bg-[#FAFAFC] dark:hover:bg-[#191D25]">
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2 font-semibold">
                              <DeviceIcon type={d.deviceType} />
                              <span>{d.deviceModel}</span>
                            </div>
                            <div className="mt-0.5 font-mono text-[10.5px] text-[#8E8E96]">
                              {d.deviceId.slice(0, 8)}…
                            </div>
                          </td>
                          <td className="px-4 py-3 text-[#52525B] dark:text-[#D4D4D8]">
                            {d.osName} · {d.browserName}
                          </td>
                          <td className="px-4 py-3 uppercase text-[11px] font-semibold text-[#047857] dark:text-[#34D399]">
                            {d.appMode}
                          </td>
                          <td className="px-4 py-3 font-mono text-[11.5px] text-[#6E6E77] tabular-nums dark:text-[#A1A1AA]">
                            {d.screenSize || '-'} · {d.timezone || '-'}
                          </td>
                          <td className="px-4 py-3">
                            {d.userName || d.userEmail || 'Non identifié'}
                          </td>
                          <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums">
                            {d.connectionsCount}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* DOWNLOADS */}
          {tab === 'downloads' && downloads && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="rounded-lg border border-black/[0.07] bg-white p-4 dark:border-white/[0.08] dark:bg-[#14171D]">
                  <div className="text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
                    Appareils ayant installé l’app
                  </div>
                  <div className="mt-1.5 font-mono text-[26px] font-bold text-[#047857] tabular-nums dark:text-[#34D399]">
                    {downloads.totalDownloadedDevices}
                  </div>
                </div>
                <div className="rounded-lg border border-black/[0.07] bg-white p-4 dark:border-white/[0.08] dark:bg-[#14171D]">
                  <div className="text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
                    Par version
                  </div>
                  <div className="mt-2 space-y-1 text-[12px]">
                    {Object.entries(downloads.byVersion).length === 0 ? (
                      <span className="text-[#8E8E96]">Aucune installation enregistrée</span>
                    ) : (
                      Object.entries(downloads.byVersion).map(([ver, cnt]) => (
                        <div key={ver} className="flex justify-between font-mono tabular-nums">
                          <span>v{ver}</span>
                          <strong>{cnt}</strong>
                        </div>
                      ))
                    )}
                  </div>
                </div>
                <div className="rounded-lg border border-black/[0.07] bg-white p-4 dark:border-white/[0.08] dark:bg-[#14171D]">
                  <div className="text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
                    Par plateforme
                  </div>
                  <div className="mt-2 space-y-1 text-[12px]">
                    {Object.entries(downloads.byPlatform).length === 0 ? (
                      <span className="text-[#8E8E96]">En attente de données</span>
                    ) : (
                      Object.entries(downloads.byPlatform).map(([plat, cnt]) => (
                        <div key={plat} className="flex justify-between font-mono tabular-nums">
                          <span>{plat}</span>
                          <strong>{cnt}</strong>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>

              <div className="overflow-x-auto rounded-lg border border-black/[0.07] bg-white dark:border-white/[0.08] dark:bg-[#14171D]">
                <table className="w-full min-w-[640px] border-collapse text-left text-[12.5px]">
                  <thead>
                    <tr className="border-b border-black/[0.06] text-[11px] font-semibold text-[#6E6E77] dark:border-white/[0.07] dark:text-[#A1A1AA]">
                      <th className="px-4 py-3">Date</th>
                      <th className="px-4 py-3">Appareil</th>
                      <th className="px-4 py-3">Plateforme</th>
                      <th className="px-4 py-3">Version</th>
                      <th className="px-4 py-3">Utilisateur</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
                    {downloads.events.length === 0 ? (
                      <tr>
                        <td
                          colSpan={5}
                          className="px-4 py-12 text-center text-[#6E6E77] dark:text-[#A1A1AA]"
                        >
                          Aucun téléchargement ni installation enregistré pour le moment.
                        </td>
                      </tr>
                    ) : (
                      downloads.events.map((evt) => (
                        <tr key={evt.id}>
                          <td className="px-4 py-3 font-mono text-[11.5px] text-[#6E6E77] tabular-nums dark:text-[#A1A1AA]">
                            {formatDateTime(evt.createdAt)}
                          </td>
                          <td className="px-4 py-3 font-semibold">{evt.deviceModel}</td>
                          <td className="px-4 py-3">{evt.platform}</td>
                          <td className="px-4 py-3 font-mono">v{evt.appVersion}</td>
                          <td className="px-4 py-3">
                            {evt.userName || evt.userEmail || 'Anonyme'}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TELEMETRY EVENTS */}
          {tab === 'telemetry' && (
            <div className="space-y-4">
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setEventFilter('')}
                  className={`h-8 rounded px-3 text-[11.5px] font-medium ${
                    eventFilter === ''
                      ? 'bg-[#111113] text-white dark:bg-[#F4F4F5] dark:text-[#0C0C0E]'
                      : 'border border-black/[0.08] bg-white text-[#52525B] dark:border-white/[0.1] dark:bg-[#14171D] dark:text-[#A1A1AA]'
                  }`}
                >
                  Tous
                </button>
                {Object.entries(EVENT_LABELS).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setEventFilter(key)}
                    className={`h-8 rounded px-3 text-[11.5px] font-medium ${
                      eventFilter === key
                        ? 'bg-[#111113] text-white dark:bg-[#F4F4F5] dark:text-[#0C0C0E]'
                        : 'border border-black/[0.08] bg-white text-[#52525B] dark:border-white/[0.1] dark:bg-[#14171D] dark:text-[#A1A1AA]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="overflow-x-auto rounded-lg border border-black/[0.07] bg-white dark:border-white/[0.08] dark:bg-[#14171D]">
                <table className="w-full min-w-[760px] border-collapse text-left text-[12.5px]">
                  <thead>
                    <tr className="border-b border-black/[0.06] text-[11px] font-semibold text-[#6E6E77] dark:border-white/[0.07] dark:text-[#A1A1AA]">
                      <th className="px-4 py-3">Horodatage</th>
                      <th className="px-4 py-3">Événement</th>
                      <th className="px-4 py-3">Microservice</th>
                      <th className="px-4 py-3">Utilisateur</th>
                      <th className="px-4 py-3">Appareil</th>
                      <th className="px-4 py-3">Détail</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
                    {events.length === 0 ? (
                      <tr>
                        <td
                          colSpan={6}
                          className="px-4 py-12 text-center text-[#6E6E77] dark:text-[#A1A1AA]"
                        >
                          Aucun événement enregistré.
                        </td>
                      </tr>
                    ) : (
                      events.map((evt) => (
                        <tr key={evt.id}>
                          <td className="px-4 py-3 font-mono text-[11.5px] text-[#6E6E77] tabular-nums dark:text-[#A1A1AA]">
                            {formatDateTime(evt.createdAt)}
                          </td>
                          <td className="px-4 py-3 font-semibold">
                            {EVENT_LABELS[evt.eventType] || evt.eventType}
                          </td>
                          <td className="px-4 py-3 font-mono text-[11.5px] text-[#047857] dark:text-[#34D399]">
                            {evt.serviceName}
                          </td>
                          <td className="px-4 py-3">
                            {evt.userName || evt.userEmail || 'Anonyme'}
                          </td>
                          <td className="px-4 py-3 text-[#52525B] dark:text-[#D4D4D8]">
                            {evt.deviceModel || '-'}
                          </td>
                          <td className="px-4 py-3 text-[#6E6E77] dark:text-[#A1A1AA]">
                            {evt.detail || '-'}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* MICROSERVICES */}
          {tab === 'services' && servicesPayload && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
                {servicesPayload.services.map((svc) => (
                  <div
                    key={svc.id}
                    className="flex min-w-0 flex-col justify-between overflow-hidden rounded-lg border border-black/[0.07] bg-white p-5 dark:border-white/[0.08] dark:bg-[#14171D]"
                  >
                    <div className="min-w-0">
                      <div className="flex min-w-0 items-center justify-between gap-2">
                        <h3 className="truncate text-[14px] font-semibold">{svc.name}</h3>
                        <span className="shrink-0 text-[11px] font-semibold text-[#047857] dark:text-[#34D399]">
                          En ligne
                        </span>
                      </div>
                      <p className="mt-1.5 break-words text-[12px] leading-relaxed text-[#6E6E77] dark:text-[#A1A1AA]">
                        {svc.description}
                      </p>
                    </div>
                    <div className="mt-4 flex min-w-0 items-center justify-between gap-2 border-t border-black/[0.06] pt-3 font-mono text-[11px] dark:border-white/[0.07]">
                      <span className="min-w-0 truncate text-[#6E6E77] dark:text-[#A1A1AA]">
                        {svc.prefix}
                      </span>
                      <strong className="shrink-0 tabular-nums">{svc.requestCount} visites</strong>
                    </div>
                  </div>
                ))}
              </div>
              <div className="break-words rounded-lg border border-black/[0.07] bg-white p-4 text-[12px] text-[#52525B] dark:border-white/[0.08] dark:bg-[#14171D] dark:text-[#A1A1AA]">
                En ligne depuis{' '}
                <strong className="font-mono text-[#111113] dark:text-[#F4F4F5]">
                  {servicesPayload.uptimeSeconds}s
                </strong>{' '}
                · Agences :{' '}
                <strong className="font-mono text-[#111113] dark:text-[#F4F4F5]">
                  {servicesPayload.agenciesSummary.workspaces}
                </strong>{' '}
                · Mouvements de stock :{' '}
                <strong className="font-mono text-[#111113] dark:text-[#F4F4F5]">
                  {servicesPayload.stockSummary.totalMovements}
                </strong>
                {servicesPayload.versioning && (
                  <>
                    {' '}
                    · Version :{' '}
                    <strong className="font-mono text-[#111113] dark:text-[#F4F4F5]">
                      v{servicesPayload.versioning.version} ({servicesPayload.versioning.apiVersion})
                    </strong>
                  </>
                )}
              </div>

              {servicesPayload.firewall && (
                <section className="rounded-lg border border-black/[0.07] bg-white p-5 dark:border-white/[0.08] dark:bg-[#14171D]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <ShieldAlert className="h-4 w-4 text-[#059669] dark:text-[#34D399]" />
                      <h3 className="text-[14px] font-semibold">
                        Journal du pare-feu &amp; limitation de débit
                      </h3>
                    </div>
                    <span className="font-mono text-[11px] text-[#6E6E77] dark:text-[#A1A1AA]">
                      Lecture {servicesPayload.firewall.rateLimits.readPerMin}/min · Écriture{' '}
                      {servicesPayload.firewall.rateLimits.writePerMin}/min · Auth{' '}
                      {servicesPayload.firewall.rateLimits.authPerMin}/min
                    </span>
                  </div>

                  {servicesPayload.firewall.recentBlocked.length === 0 ? (
                    <p className="mt-3 text-[12px] text-[#6E6E77] dark:text-[#A1A1AA]">
                      Aucune requête suspecte interceptée depuis le démarrage du serveur.
                    </p>
                  ) : (
                    <div className="mt-3 overflow-x-auto border-t border-black/[0.06] dark:border-white/[0.07]">
                      <table className="w-full min-w-[600px] border-collapse text-left text-[12px]">
                        <thead>
                          <tr className="border-b border-black/[0.06] text-[10.5px] font-semibold text-[#6E6E77] dark:border-white/[0.07] dark:text-[#A1A1AA]">
                            <th className="py-2.5 pr-3">Heure</th>
                            <th className="py-2.5 pr-3">Catégorie</th>
                            <th className="py-2.5 pr-3">Méthode &amp; Chemin</th>
                            <th className="py-2.5 pr-3">Règle</th>
                            <th className="py-2.5 text-right">Client</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
                          {servicesPayload.firewall.recentBlocked.slice(0, 12).map((evt) => (
                            <tr key={evt.id}>
                              <td className="py-2 pr-3 font-mono text-[11px] text-[#6E6E77] tabular-nums dark:text-[#A1A1AA]">
                                {formatDateTime(evt.timestamp)}
                              </td>
                              <td className="py-2 pr-3 font-semibold uppercase text-[10.5px] text-[#DC2626] dark:text-[#FB7185]">
                                {evt.category}
                              </td>
                              <td className="py-2 pr-3 font-mono text-[11px]">
                                {evt.method} {evt.path}
                              </td>
                              <td className="py-2 pr-3 text-[#52525B] dark:text-[#D4D4D8]">
                                {evt.rule}
                              </td>
                              <td className="py-2 text-right font-mono text-[11px] text-[#6E6E77] dark:text-[#A1A1AA]">
                                {evt.clientIpMasked}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>
              )}
            </div>
          )}
        </main>
      </div>

      {toast && (
        <div className="fixed bottom-4 left-1/2 z-50 max-w-[calc(100vw-2rem)] -translate-x-1/2 break-words rounded-md bg-[#111113] px-4 py-2.5 text-center text-[12px] font-medium text-white shadow-lg dark:bg-[#F4F4F5] dark:text-[#0C0C0E] sm:left-auto sm:right-4 sm:translate-x-0">
          {toast}
        </div>
      )}
    </div>
  );
}
