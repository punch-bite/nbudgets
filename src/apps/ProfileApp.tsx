import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Building2,
  CheckCircle2,
  ChevronRight,
  Globe,
  Key,
  Layers,
  LayoutGrid,
  Lock,
  Mail,
  Moon,
  MoreHorizontal,
  RefreshCw,
  Server,
  Settings,
  Shield,
  Smartphone,
  Sun,
  User,
  UserCheck,
  Wallet,
} from 'lucide-react';
import { navigateToApp } from '../components/AppSwitcher';
import { BottomSheetModal } from '../components/BottomSheetModal';
import { ProfileLogo } from '../components/MicroserviceLogos';
import { useSecurity } from '../components/SecurityProvider';
import { UserProfile } from '../types/expense';
import {
  getUserProfileLocal,
  initLocalHiveDb,
  setUserProfileLocal,
} from '../utils/hiveDb';
import { getOrCreateProfileDeviceId, fetchUserProfileRemote, syncUserProfileRemote } from '../utils/profileSync';
import {
  buildSettingsPath,
  buildFinancesPath,
  useUnifiedPrefs,
} from '../utils/unifiedTheme';

export function ProfileApp() {
  const { hasSecurity, lockApp, pinConfig, biometricConfig } = useSecurity();
  const { theme, currency, accentPalette, toggleTheme, changeCurrency } = useUnifiedPrefs();

  const [userProfile, setUserProfile] = useState<UserProfile>({
    name: '',
    email: '',
    updatedAt: 0,
  });
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);

  const deviceId = useMemo(() => getOrCreateProfileDeviceId(), []);

  // Load local profile on mount
  useEffect(() => {
    let active = true;
    async function loadProfile() {
      try {
        await initLocalHiveDb();
        const local = await getUserProfileLocal();
        if (active && local) {
          setUserProfile(local);
        }
      } catch (err) {
        console.error('Failed to load profile:', err);
      } finally {
        if (active) setLoading(false);
      }
    }
    void loadProfile();
    return () => {
      active = false;
    };
  }, []);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSyncing(true);
    setErrorMsg('');
    setSaveSuccess(false);

    try {
      const next: UserProfile = {
        name: userProfile.name.trim(),
        email: userProfile.email.trim(),
        updatedAt: Date.now(),
      };

      setUserProfile(next);
      await setUserProfileLocal(next);

      if (next.email) {
        await syncUserProfileRemote(next);
      }

      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 3500);
    } catch (err: any) {
      console.error('Failed to sync profile:', err);
      setErrorMsg(err?.message || 'Erreur lors de la synchronisation du profil.');
    } finally {
      setSyncing(false);
    }
  };

  const handleRemoteRefresh = async () => {
    setSyncing(true);
    setErrorMsg('');
    try {
      const remote = await fetchUserProfileRemote();
      if (remote) {
        setUserProfile(remote);
        await setUserProfileLocal(remote);
        setSaveSuccess(true);
        setTimeout(() => setSaveSuccess(false), 3500);
      } else {
        setErrorMsg('Aucun profil distant trouvé pour cet appareil.');
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Erreur de récupération distante.');
    } finally {
      setSyncing(false);
    }
  };

  const backTarget = '/profile';

  return (
    <div
      data-accent={accentPalette}
      className={`min-h-screen bg-[#F4F4F7] text-[#111113] antialiased selection:bg-black/10 dark:bg-[#0D0D10] dark:text-[#F4F4F5] dark:selection:bg-white/20 ${theme}`}
    >
      {/* Top Header */}
      <header className="sticky top-0 z-30 border-b border-black/[0.06] bg-white/85 backdrop-blur-md dark:border-white/[0.08] dark:bg-[#141418]/85">
        <div className="mx-auto flex h-14 max-w-[1440px] items-center justify-between px-3 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => navigateToApp('/services')}
              aria-label="Retour aux services"
              className="flex h-9 w-9 items-center justify-center rounded-md bg-[#F2F2F5] text-[#52525B] transition-colors hover:bg-[#E4E4E7] dark:bg-[#1C1C22] dark:text-[#A1A1AA] dark:hover:bg-[#2A2A32]"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <div className="flex items-center gap-2.5">
              <ProfileLogo size={32} variant="tile" />
              <div>
                <h1 className="font-[var(--font-display)] text-[14px] font-bold tracking-[-0.01em] sm:text-[16px]">
                  Profil Utilisateur
                </h1>
                <p className="text-[11px] text-[#6E6E77] dark:text-[#A1A1AA]">
                  Identité, sécurité &amp; synchronisation
                </p>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => void handleRemoteRefresh()}
              disabled={syncing}
              aria-label="Synchroniser"
              className="flex h-9 w-9 items-center justify-center rounded-md bg-[#F2F2F5] text-[#52525B] transition-colors hover:bg-[#E4E4E7] dark:bg-[#1C1C22] dark:text-[#A1A1AA] dark:hover:bg-[#2A2A32]"
            >
              <RefreshCw className={`h-4 w-4 ${syncing ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={() => void toggleTheme()}
              aria-label="Basculer le thème"
              className="flex h-9 w-9 items-center justify-center rounded-md bg-[#F2F2F5] text-[#52525B] transition-colors hover:bg-[#E4E4E7] dark:bg-[#1C1C22] dark:text-[#A1A1AA] dark:hover:bg-[#2A2A32]"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1200px] px-4 py-6 pb-28 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Main Form Column */}
          <div className="space-y-6 lg:col-span-8">
            <div className="rounded-xl bg-white p-6 shadow-[0_1px_3px_rgba(0,0,0,0.04)] dark:bg-[#16161A] dark:shadow-none">
              <div className="mb-6 flex items-center justify-between border-b border-black/[0.06] pb-4 dark:border-white/[0.08]">
                <div className="flex items-center gap-3">
                  <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#111113] text-white font-[var(--font-display)] text-lg font-bold dark:bg-[#2A2A32]">
                    {userProfile.name ? userProfile.name.slice(0, 2).toUpperCase() : <User className="h-6 w-6" />}
                  </div>
                  <div>
                    <h2 className="font-[var(--font-display)] text-base font-bold">
                      {userProfile.name || 'Utilisateur non nommé'}
                    </h2>
                    <p className="text-xs text-[#6E6E77] dark:text-[#A1A1AA]">
                      {userProfile.email || 'Aucune adresse e-mail liée'}
                    </p>
                  </div>
                </div>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#059669]/10 px-3 py-1 font-mono text-xs font-semibold text-[#059669] dark:bg-[#34D399]/10 dark:text-[#34D399]">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>Synchronisé</span>
                </span>
              </div>

              {saveSuccess && (
                <div className="mb-4 flex items-center gap-2 rounded-lg bg-[#059669]/10 p-3 text-xs font-medium text-[#059669] dark:bg-[#34D399]/10 dark:text-[#34D399]">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>Profil mis à jour et synchronisé avec succès sur tous les microservices.</span>
                </div>
              )}

              {errorMsg && (
                <div className="mb-4 flex items-center gap-2 rounded-lg bg-[#E11D48]/10 p-3 text-xs font-medium text-[#E11D48] dark:bg-[#FB7185]/10 dark:text-[#FB7185]">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <form onSubmit={handleSaveProfile} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[#6E6E77] dark:text-[#A1A1AA]">
                    Nom complet
                  </label>
                  <div className="mt-1.5 relative">
                    <User className="absolute left-3.5 top-3 h-4 w-4 text-[#8E8E96]" />
                    <input
                      type="text"
                      value={userProfile.name}
                      onChange={(e) => setUserProfile({ ...userProfile, name: e.target.value })}
                      placeholder="Ex: Jean Dupont"
                      className="min-h-[44px] w-full rounded-lg border border-black/10 bg-[#FAFAFC] pl-10 pr-3 text-sm font-medium text-[#111113] focus:border-black focus:outline-none dark:border-white/10 dark:bg-[#1C1C22] dark:text-[#F4F4F5] dark:focus:border-white"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[#6E6E77] dark:text-[#A1A1AA]">
                    Adresse e-mail (Clé de synchronisation)
                  </label>
                  <div className="mt-1.5 relative">
                    <Mail className="absolute left-3.5 top-3 h-4 w-4 text-[#8E8E96]" />
                    <input
                      type="email"
                      value={userProfile.email}
                      onChange={(e) => setUserProfile({ ...userProfile, email: e.target.value })}
                      placeholder="jean.dupont@entreprise.com"
                      className="min-h-[44px] w-full rounded-lg border border-black/10 bg-[#FAFAFC] pl-10 pr-3 text-sm font-medium text-[#111113] focus:border-black focus:outline-none dark:border-white/10 dark:bg-[#1C1C22] dark:text-[#F4F4F5] dark:focus:border-white"
                    />
                  </div>
                  <p className="mt-1 text-[11px] text-[#8E8E96]">
                    L’e-mail permet de lier et synchroniser votre profil entre vos différents navigateurs et appareils.
                  </p>
                </div>

                <div className="pt-2 flex items-center justify-end gap-3">
                  <button
                    type="submit"
                    disabled={syncing}
                    className="nb-btn-accent inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg px-5 text-sm font-semibold transition-opacity disabled:opacity-50"
                  >
                    <UserCheck className="h-4 w-4" />
                    <span>{syncing ? 'Synchronisation...' : 'Enregistrer et synchroniser'}</span>
                  </button>
                </div>
              </form>
            </div>

            {/* Connected Services & Sync Status Card */}
            <div className="rounded-xl bg-white p-6 shadow-[0_1px_3px_rgba(0,0,0,0.04)] dark:bg-[#16161A] dark:shadow-none">
              <h3 className="mb-4 font-[var(--font-display)] text-sm font-bold uppercase tracking-wider text-[#6E6E77] dark:text-[#A1A1AA]">
                État de la synchronisation inter-microservices
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {[
                  { name: 'Budget & Opérations', status: 'Actif', path: '/budget' },
                  { name: 'Agences Drive', status: 'Sécurisé', path: '/agences' },
                  { name: 'Stock & Facturation', status: 'Synchronisé', path: '/stock' },
                  { name: 'Finances', status: 'Connecté', path: buildFinancesPath('global', backTarget) },
                ].map((svc) => (
                  <div
                    key={svc.name}
                    onClick={() => navigateToApp(svc.path)}
                    className="flex cursor-pointer items-center justify-between rounded-lg bg-[#F7F7FA] p-3 transition-colors hover:bg-black/[0.04] dark:bg-[#1C1C22] dark:hover:bg-white/[0.04]"
                  >
                    <span className="text-xs font-semibold">{svc.name}</span>
                    <span className="font-mono text-[11px] text-[#059669] dark:text-[#34D399]">
                      {svc.status}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Sidebar Column: Device & Security */}
          <div className="space-y-6 lg:col-span-4">
            <div className="rounded-xl bg-white p-6 shadow-[0_1px_3px_rgba(0,0,0,0.04)] dark:bg-[#16161A] dark:shadow-none">
              <div className="mb-4 flex items-center gap-2">
                <Smartphone className="h-4 w-4 text-[#6E6E77]" />
                <h3 className="font-[var(--font-display)] text-sm font-bold">Appareil &amp; Session</h3>
              </div>
              <div className="space-y-3 text-xs">
                <div className="flex justify-between py-1.5 border-b border-black/[0.04] dark:border-white/[0.04]">
                  <span className="text-[#6E6E77]">ID Appareil</span>
                  <span className="font-mono">{deviceId.slice(0, 12)}...</span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-black/[0.04] dark:border-white/[0.04]">
                  <span className="text-[#6E6E77]">Sécurité PIN</span>
                  <span className="font-semibold">{pinConfig ? 'Activé' : 'Désactivé'}</span>
                </div>
                <div className="flex justify-between py-1.5">
                  <span className="text-[#6E6E77]">Biométrie</span>
                  <span className="font-semibold">{biometricConfig ? 'Configurée' : 'Non configurée'}</span>
                </div>
              </div>
            </div>

            <div className="rounded-xl bg-white p-6 shadow-[0_1px_3px_rgba(0,0,0,0.04)] dark:bg-[#16161A] dark:shadow-none">
              <div className="mb-4 flex items-center gap-2">
                <Shield className="h-4 w-4 text-[#6E6E77]" />
                <h3 className="font-[var(--font-display)] text-sm font-bold">Sécurité globale</h3>
              </div>
              <p className="text-xs text-[#6E6E77] dark:text-[#A1A1AA] mb-4">
                Verrouillez l’accès à tous les microservices ou gérez votre code PIN de protection.
              </p>
              {hasSecurity && (
                <button
                  type="button"
                  onClick={lockApp}
                  className="w-full min-h-[40px] rounded-lg bg-[#111113] text-xs font-semibold text-white dark:bg-[#F4F4F5] dark:text-[#111113]"
                >
                  Verrouiller l’application
                </button>
              )}
            </div>
          </div>
        </div>
      </main>

      {/* Mobile Bottom Tab Bar */}
      <nav
        aria-label="Navigation mobile"
        className="no-print fixed bottom-0 left-0 right-0 z-40 grid min-h-16 grid-cols-5 bg-white/94 pb-[max(0.5rem,env(safe-area-inset-bottom))] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right))] shadow-[0_-4px_20px_-8px_rgba(17,17,19,0.08)] backdrop-blur-md dark:bg-[#141418]/94 dark:shadow-[0_-4px_24px_-8px_rgba(0,0,0,0.45)] lg:hidden"
      >
        {[
          {
            key: 'dashboard',
            label: 'Synthèse',
            icon: LayoutGrid,
            active: false,
            onClick: () => navigateToApp('/'),
          },
          {
            key: 'services',
            label: 'Services',
            icon: Layers,
            active: false,
            onClick: () => navigateToApp('/services'),
          },
          {
            key: 'budget',
            label: 'Budget',
            icon: Wallet,
            active: false,
            onClick: () => navigateToApp('/budget'),
          },
          {
            key: 'profile',
            label: 'Profil',
            icon: User,
            active: true,
            onClick: () => navigateToApp('/profile'),
          },
          {
            key: 'plus',
            label: 'Plus',
            icon: MoreHorizontal,
            active: moreMenuOpen,
            onClick: () => setMoreMenuOpen((prev) => !prev),
          },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.key}
              type="button"
              onClick={item.onClick}
              style={item.active ? { color: 'var(--nb-accent-text)' } : undefined}
              className={`flex min-h-[44px] flex-col items-center justify-center gap-0.5 transition-colors ${
                item.active
                  ? 'text-[#111113] dark:text-[#F4F4F5]'
                  : 'text-[#A1A1AA] hover:text-[#3F3F46] dark:text-[#71717A]'
              }`}
            >
              <Icon className="h-5 w-5" strokeWidth={item.active ? 2.2 : 1.8} />
              <span className="text-[10px] font-medium">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Mobile Overflow Sheet */}
      <BottomSheetModal
        open={moreMenuOpen}
        onClose={() => setMoreMenuOpen(false)}
        title="Tous les microservices"
      >
        <div className="space-y-4">
          <div className="space-y-1.5">
            <div className="overflow-hidden rounded-lg bg-[#F7F7FA] dark:bg-[#1C1C22]">
              {[
                { title: 'Budget', subtitle: 'Opérations et enveloppes', icon: Wallet, path: '/budget' },
                { title: 'Agences', subtitle: 'Google Drive', icon: Building2, path: '/agences' },
                { title: 'Stock', subtitle: 'Catalogue et factures', icon: Server, path: '/stock' },
                { title: 'Profil', subtitle: 'Identité et synchronisation', icon: User, path: '/profile' },
                { title: 'Paramètres', subtitle: 'Thème et réglages', icon: Settings, path: buildSettingsPath('global', backTarget) },
              ].map((entry, idx) => {
                const EntryIcon = entry.icon;
                return (
                  <button
                    key={entry.path}
                    type="button"
                    onClick={() => {
                      setMoreMenuOpen(false);
                      navigateToApp(entry.path);
                    }}
                    className={`flex min-h-[52px] w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left transition-colors hover:bg-black/[0.03] dark:hover:bg-white/[0.04] ${
                      idx > 0 ? 'border-t border-black/[0.05] dark:border-white/[0.06]' : ''
                    }`}
                  >
                    <span className="flex items-center gap-3">
                      <span className="flex h-9 w-9 items-center justify-center rounded-md bg-white text-[#111113] dark:bg-[#25252D] dark:text-[#F4F4F5]">
                        <EntryIcon className="h-4 w-4" />
                      </span>
                      <span>
                        <span className="block text-[13px] font-semibold">{entry.title}</span>
                        <span className="block text-[11px] text-[#6E6E77] dark:text-[#A1A1AA]">{entry.subtitle}</span>
                      </span>
                    </span>
                    <ChevronRight className="h-4 w-4 text-[#A1A1AA]" />
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </BottomSheetModal>
    </div>
  );
}
