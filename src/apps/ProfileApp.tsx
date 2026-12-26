import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Boxes,
  Building2,
  CheckCircle2,
  ChevronRight,
  Landmark,
  Layers,
  LayoutGrid,
  Lock,
  Mail,
  MoreHorizontal,
  RefreshCw,
  Shield,
  Smartphone,
  User,
  UserCheck,
  Wallet,
} from 'lucide-react';
import { APP_VERSION } from '../../shared/version';
import { navigateBack, navigateToApp } from '../components/AppSwitcher';
import { BottomSheetModal } from '../components/BottomSheetModal';
import { GlobalSuiteLogo, ProfileLogo } from '../components/MicroserviceLogos';
import { useSecurity } from '../components/SecurityProvider';
import { UserGravatarDropdown } from '../components/UserGravatarDropdown';
import { ProfilePageWireframe } from '../components/Wireframe';
import { UserProfile } from '../types/expense';
import {
  getUserProfileLocal,
  initLocalHiveDb,
  setUserProfileLocal,
} from '../utils/hiveDb';
import {
  computeGravatarUrl,
  fetchUserProfileRemote,
  getOrCreateProfileDeviceId,
  syncUserProfileRemote,
} from '../utils/profileSync';
import {
  PROFILE_UPDATED_EVENT,
  buildFinancesPath,
  useUnifiedPrefs,
} from '../utils/unifiedTheme';

function getInitials(name: string, email: string): string {
  const cleanName = name.trim();
  if (cleanName) {
    const parts = cleanName.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
    }
    return cleanName.slice(0, 2).toUpperCase();
  }
  const cleanEmail = email.trim();
  if (cleanEmail) {
    return cleanEmail.slice(0, 2).toUpperCase();
  }
  return '';
}

export function ProfileApp() {
  const { hasSecurity, lockApp, pinConfig, biometricConfig } = useSecurity();
  const { accent } = useUnifiedPrefs();

  const [userProfile, setUserProfile] = useState<UserProfile>({
    name: '',
    email: '',
    updatedAt: 0,
  });
  const [gravatarUrl, setGravatarUrl] = useState<string | null>(null);
  const [gravatarError, setGravatarError] = useState(false);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);

  const deviceId = useMemo(() => getOrCreateProfileDeviceId(), []);
  const initials = useMemo(
    () => getInitials(userProfile.name, userProfile.email),
    [userProfile.name, userProfile.email]
  );

  // Compute SHA-256 Gravatar URL when email changes
  useEffect(() => {
    let active = true;
    setGravatarError(false);
    const email = userProfile.email.trim();
    if (!email) {
      setGravatarUrl(null);
      return;
    }
    void computeGravatarUrl(email, 160).then((url) => {
      if (active) setGravatarUrl(url);
    });
    return () => {
      active = false;
    };
  }, [userProfile.email]);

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

  // Stay in sync when updated elsewhere in the suite
  useEffect(() => {
    const onProfileUpdate = (ev: Event) => {
      const detail = (ev as CustomEvent<UserProfile | undefined>).detail;
      if (detail) {
        setUserProfile(detail);
      } else {
        void getUserProfileLocal().then((local) => {
          if (local) setUserProfile(local);
        });
      }
    };
    window.addEventListener(PROFILE_UPDATED_EVENT, onProfileUpdate);
    return () => window.removeEventListener(PROFILE_UPDATED_EVENT, onProfileUpdate);
  }, []);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (syncing) return;
    setSyncing(true);
    setErrorMsg('');
    setSaveSuccess('');

    try {
      const next: UserProfile = {
        name: userProfile.name.trim(),
        email: userProfile.email.trim(),
        updatedAt: Date.now(),
      };

      setUserProfile(next);
      await setUserProfileLocal(next);

      if (next.email) {
        await syncUserProfileRemote(next, { force: true });
      }

      setSaveSuccess('Profil enregistré et synchronisé sur tous vos espaces.');
      window.setTimeout(() => setSaveSuccess(''), 3500);
    } catch (err: any) {
      console.error('Failed to sync profile:', err);
      setErrorMsg(err?.message || 'Impossible de synchroniser le profil pour le moment.');
    } finally {
      setSyncing(false);
    }
  };

  const handleRemoteRefresh = useCallback(async () => {
    if (syncing) return;
    setSyncing(true);
    setErrorMsg('');
    setSaveSuccess('');
    try {
      const remote = await fetchUserProfileRemote();
      if (remote) {
        setUserProfile(remote);
        await setUserProfileLocal(remote);
        setSaveSuccess('Profil récupéré et mis à jour.');
        window.setTimeout(() => setSaveSuccess(''), 3500);
      } else {
        setErrorMsg('Aucun profil distant trouvé pour cet appareil.');
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Impossible de récupérer le profil distant.');
    } finally {
      setSyncing(false);
    }
  }, [syncing]);

  const formattedLastSync = useMemo(() => {
    if (!userProfile.updatedAt) return 'Pas encore synchronisé';
    try {
      return new Intl.DateTimeFormat('fr-FR', {
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date(userProfile.updatedAt));
    } catch {
      return 'À jour';
    }
  }, [userProfile.updatedAt]);

  const backTarget = '/profile';

  return (
    <div
      data-accent={accent}
      className="flex min-h-dvh w-full overflow-x-clip bg-[#F2F2F5] text-[#111113] antialiased selection:bg-black/10 dark:bg-[#0C0C0E] dark:text-[#F4F4F5] dark:selection:bg-white/20"
    >
      {/* Desktop Minimalist Sidebar */}
      <aside className="no-print hidden lg:sticky lg:top-0 lg:flex lg:h-dvh lg:w-60 lg:shrink-0 lg:flex-col lg:bg-white/95 lg:backdrop-blur-md dark:lg:bg-[#141418]">
        <div className="flex h-16 min-w-0 items-center gap-2.5 px-5">
          <GlobalSuiteLogo size={28} />
          <div className="min-w-0 leading-tight">
            <div className="truncate font-[var(--font-display)] text-[14.5px] font-bold tracking-[-0.02em]">
              N Suite
            </div>
            <div className="text-[10px] font-medium text-[#8E8E96] tabular-nums dark:text-[#71717A]">
              Version {APP_VERSION}
            </div>
          </div>
        </div>

        <nav className="flex-1 space-y-1 px-3 py-2" aria-label="Navigation principale">
          {[
            {
              id: 'dashboard',
              label: 'Vue d’ensemble',
              icon: LayoutGrid,
              active: false,
              onClick: () => navigateToApp('/'),
            },
            {
              id: 'services',
              label: 'Services',
              icon: Layers,
              active: false,
              onClick: () => navigateToApp('/services'),
            },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={item.onClick}
                className="nb-nav-item flex min-h-[40px] w-full items-center gap-3 rounded-lg px-3 text-[13px] font-medium text-[#62626B] transition-colors hover:bg-[#F2F2F5] hover:text-[#111113] dark:text-[#A1A1AA] dark:hover:bg-[#1E1E24] dark:hover:text-[#F4F4F5]"
              >
                <Icon className="h-4 w-4 shrink-0" strokeWidth={1.85} />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}

          <div className="mt-5 space-y-1 border-t border-black/[0.06] pt-4 dark:border-white/[0.07]">
            <p className="px-3 pb-1 text-[11px] font-medium text-[#8E8E96] dark:text-[#71717A]">
              Espaces
            </p>
            {[
              { id: 'budget', label: 'Budget', icon: Wallet, path: '/budget', active: false },
              { id: 'agences', label: 'Agences', icon: Building2, path: '/agences', active: false },
              { id: 'stock', label: 'Stock', icon: Boxes, path: '/stock', active: false },
              {
                id: 'finances',
                label: 'Finances',
                icon: Landmark,
                path: buildFinancesPath('global', backTarget),
                active: false,
              },
              { id: 'profile', label: 'Profil', icon: User, path: '/profile', active: true },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigateToApp(item.path)}
                  className={`nb-nav-item flex min-h-[40px] w-full items-center gap-3 rounded-lg px-3 text-[13px] font-medium transition-colors ${
                    item.active
                      ? 'nb-bg-accent-soft nb-text-accent font-semibold'
                      : 'text-[#62626B] hover:bg-[#F2F2F5] hover:text-[#111113] dark:text-[#A1A1AA] dark:hover:bg-[#1E1E24] dark:hover:text-[#F4F4F5]'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" strokeWidth={item.active ? 2.2 : 1.85} />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </div>
        </nav>

        {hasSecurity && (
          <div className="p-3">
            <button
              type="button"
              onClick={lockApp}
              className="flex min-h-[40px] w-full items-center justify-center gap-2 rounded-lg bg-[#F2F2F5] text-[12px] font-semibold text-[#111113] transition-colors hover:bg-[#E7E7EC] dark:bg-[#1C1C22] dark:text-[#F4F4F5] dark:hover:bg-[#25252E]"
            >
              <Lock className="h-3.5 w-3.5 shrink-0" />
              <span>Verrouiller</span>
            </button>
          </div>
        )}
      </aside>

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Clean Unified Header */}
        <header className="no-print sticky top-0 z-30 border-b border-black/[0.06] bg-[#F2F2F5]/90 pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] pt-[env(safe-area-inset-top)] backdrop-blur-md dark:border-white/[0.07] dark:bg-[#0C0C0E]/90">
          <div className="mx-auto flex h-[56px] max-w-[1440px] items-center justify-between gap-4 px-4 sm:px-6 lg:h-16 lg:px-8">
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="shrink-0 lg:hidden">
                <ProfileLogo size={28} variant="tile" />
              </div>
              <div className="min-w-0 leading-none">
                <h1 className="truncate font-[var(--font-display)] text-[17px] font-bold tracking-[-0.02em] sm:text-[20px]">
                  Profil
                </h1>
                <div className="mt-0.5 text-[10px] font-medium text-[#8E8E96] tabular-nums dark:text-[#71717A] lg:hidden">
                  Version {APP_VERSION}
                </div>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={() => navigateBack('/')}
                aria-label="Retour"
                title="Retour"
                className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full bg-white text-[#52525B] shadow-[0_1px_2px_rgba(0,0,0,0.05)] transition-colors hover:text-[#111113] dark:bg-[#1A1A20] dark:text-[#A1A1AA] dark:shadow-none dark:hover:text-[#F4F4F5]"
              >
                <ArrowLeft className="h-[18px] w-[18px]" strokeWidth={2} />
              </button>
              <button
                type="button"
                onClick={() => void handleRemoteRefresh()}
                disabled={syncing}
                aria-label="Actualiser le profil"
                className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-[#52525B] shadow-[0_1px_2px_rgba(0,0,0,0.05)] transition-colors hover:text-[#111113] disabled:opacity-60 dark:bg-[#1A1A20] dark:text-[#A1A1AA] dark:shadow-none dark:hover:text-[#F4F4F5]"
              >
                <RefreshCw className={`h-[16px] w-[16px] ${syncing ? 'animate-spin' : ''}`} />
              </button>
              <UserGravatarDropdown currentPath="/profile" settingsTarget="profile" />
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1200px] flex-1 px-4 py-5 pb-28 sm:px-6 lg:px-8 lg:py-6 lg:pb-10">
          {loading ? (
            <ProfilePageWireframe />
          ) : (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:gap-5">
            {/* Main Form Column */}
            <div className="space-y-4 lg:col-span-8">
              <section className="rounded-md border border-black/[0.07] bg-white p-5 sm:p-6 dark:border-white/[0.08] dark:bg-[#121216]">
                <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-black/[0.07] pb-4 dark:border-white/[0.08]">
                  <div className="flex min-w-0 items-center gap-3.5">
                    {gravatarUrl && !gravatarError ? (
                      <img
                        src={gravatarUrl}
                        alt={userProfile.name || 'Avatar Gravatar'}
                        onError={() => setGravatarError(true)}
                        className="h-12 w-12 shrink-0 rounded-full object-cover ring-1 ring-black/10 dark:ring-white/15"
                      />
                    ) : (
                      <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#111113] font-[var(--font-display)] text-base font-bold text-white dark:bg-[#2A2A32]">
                        {initials || <User className="h-5 w-5" />}
                      </div>
                    )}
                    <div className="min-w-0">
                      <h2 className="truncate font-[var(--font-display)] text-[15px] font-bold">
                        {userProfile.name.trim() || 'Compte personnel'}
                      </h2>
                      <p className="truncate text-[12px] text-[#6E6E77] dark:text-[#A1A1AA]">
                        {userProfile.email.trim() || 'Ajoutez une adresse e-mail pour synchroniser'}
                      </p>
                    </div>
                  </div>
                  <span className="inline-flex shrink-0 items-center gap-1.5 text-[12px] font-medium text-[#059669] dark:text-[#34D399]">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                    <span className="tabular-nums">{formattedLastSync}</span>
                  </span>
                </div>

                {saveSuccess && (
                  <div
                    role="status"
                    className="mb-4 flex items-center gap-2 rounded-lg bg-[#059669]/10 px-3.5 py-2.5 text-[12.5px] font-medium text-[#059669] dark:bg-[#34D399]/10 dark:text-[#34D399]"
                  >
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span>{saveSuccess}</span>
                  </div>
                )}

                {errorMsg && (
                  <div
                    role="alert"
                    className="mb-4 flex items-center gap-2 rounded-lg bg-[#E11D48]/10 px-3.5 py-2.5 text-[12.5px] font-medium text-[#E11D48] dark:bg-[#FB7185]/10 dark:text-[#FB7185]"
                  >
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                    <span>{errorMsg}</span>
                  </div>
                )}

                <form onSubmit={handleSaveProfile} className="space-y-4">
                  <div>
                    <label
                      htmlFor="profile-name"
                      className="block text-[12px] font-medium text-[#62626B] dark:text-[#A1A1AA]"
                    >
                      Nom complet
                    </label>
                    <div className="relative mt-1.5">
                      <User className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-[#8E8E96]" />
                      <input
                        id="profile-name"
                        type="text"
                        value={userProfile.name}
                        onChange={(e) => setUserProfile({ ...userProfile, name: e.target.value })}
                        placeholder="Ex. Camille Martin"
                        className="min-h-[44px] w-full rounded-lg border border-black/10 bg-[#FAFAFC] pl-10 pr-3 text-[14px] font-medium text-[#111113] transition-colors focus:border-black/40 focus:outline-none dark:border-white/10 dark:bg-[#1C1C22] dark:text-[#F4F4F5] dark:focus:border-white/40"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="profile-email"
                      className="block text-[12px] font-medium text-[#62626B] dark:text-[#A1A1AA]"
                    >
                      Adresse e-mail
                    </label>
                    <div className="relative mt-1.5">
                      <Mail className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-[#8E8E96]" />
                      <input
                        id="profile-email"
                        type="email"
                        value={userProfile.email}
                        onChange={(e) => setUserProfile({ ...userProfile, email: e.target.value })}
                        placeholder="camille@entreprise.com"
                        className="min-h-[44px] w-full rounded-lg border border-black/10 bg-[#FAFAFC] pl-10 pr-3 text-[14px] font-medium text-[#111113] transition-colors focus:border-black/40 focus:outline-none dark:border-white/10 dark:bg-[#1C1C22] dark:text-[#F4F4F5] dark:focus:border-white/40"
                      />
                    </div>
                    <p className="mt-1.5 text-[11.5px] leading-relaxed text-[#7A7A85] dark:text-[#8E8E98]">
                      Votre photo Gravatar et vos informations se synchronisent automatiquement sur vos différents appareils à partir de cette adresse.
                    </p>
                  </div>

                  <div className="flex items-center justify-end pt-1">
                    <button
                      type="submit"
                      disabled={syncing}
                      className="nb-btn-accent inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg px-5 text-[13.5px] font-semibold transition-opacity disabled:opacity-50"
                    >
                      <UserCheck className="h-4 w-4 shrink-0" />
                      <span>{syncing ? 'Enregistrement…' : 'Enregistrer'}</span>
                    </button>
                  </div>
                </form>
              </section>

              {/* Connected Services */}
              <section className="overflow-hidden rounded-md border border-black/[0.07] bg-white dark:border-white/[0.08] dark:bg-[#121216]">
                <div className="border-b border-black/[0.07] px-5 py-3.5 dark:border-white/[0.08]">
                  <h3 className="font-[var(--font-display)] text-[13.5px] font-bold tracking-[-0.01em]">
                    Espaces liés à votre profil
                  </h3>
                </div>
                <div className="grid grid-cols-2 divide-x divide-y divide-black/[0.07] dark:divide-white/[0.08]">
                  {[
                    { name: 'Budget', status: 'Actif', path: '/budget' },
                    { name: 'Agences', status: 'Drive', path: '/agences' },
                    { name: 'Stock', status: 'Synchronisé', path: '/stock' },
                    {
                      name: 'Finances',
                      status: 'Connecté',
                      path: buildFinancesPath('global', backTarget),
                    },
                  ].map((svc) => (
                    <button
                      key={svc.name}
                      type="button"
                      onClick={() => navigateToApp(svc.path)}
                      className="flex min-h-[52px] items-center justify-between gap-2 px-4 py-3 text-left transition-colors hover:bg-[#F7F7F9] dark:hover:bg-[#18181D]"
                    >
                      <span className="truncate text-[13px] font-semibold">{svc.name}</span>
                      <span className="shrink-0 text-[11px] font-medium text-[#059669] dark:text-[#34D399]">
                        {svc.status}
                      </span>
                    </button>
                  ))}
                </div>
              </section>
            </div>

            {/* Sidebar Column: Device & Security */}
            <div className="space-y-4 lg:col-span-4">
              <section className="rounded-md border border-black/[0.07] bg-white p-5 dark:border-white/[0.08] dark:bg-[#121216]">
                <div className="mb-3.5 flex items-center gap-2">
                  <Smartphone className="h-4 w-4 text-[#6E6E77] dark:text-[#A1A1AA]" strokeWidth={1.6} />
                  <h3 className="font-[var(--font-display)] text-[13.5px] font-bold tracking-[-0.01em]">
                    Cet appareil
                  </h3>
                </div>
                <dl className="divide-y divide-black/[0.06] text-[12.5px] dark:divide-white/[0.07]">
                  <div className="flex items-center justify-between gap-2 py-2.5">
                    <dt className="text-[#6E6E77] dark:text-[#A1A1AA]">Identifiant</dt>
                    <dd className="truncate font-mono text-[11.5px] tabular-nums">
                      {deviceId.slice(0, 12)}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-2 py-2.5">
                    <dt className="text-[#6E6E77] dark:text-[#A1A1AA]">Code PIN</dt>
                    <dd className="font-semibold">{pinConfig ? 'Activé' : 'Désactivé'}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-2 py-2.5">
                    <dt className="text-[#6E6E77] dark:text-[#A1A1AA]">Biométrie</dt>
                    <dd className="font-semibold">
                      {biometricConfig ? 'Configurée' : 'Non configurée'}
                    </dd>
                  </div>
                </dl>
              </section>

              <section className="rounded-md border border-black/[0.07] bg-white p-5 dark:border-white/[0.08] dark:bg-[#121216]">
                <div className="mb-2.5 flex items-center gap-2">
                  <Shield className="h-4 w-4 text-[#6E6E77] dark:text-[#A1A1AA]" strokeWidth={1.6} />
                  <h3 className="font-[var(--font-display)] text-[13.5px] font-bold tracking-[-0.01em]">
                    Confidentialité
                  </h3>
                </div>
                <p className="text-[12.5px] leading-relaxed text-[#6E6E77] dark:text-[#A1A1AA]">
                  Le code PIN et la biométrie protègent l’ensemble de vos espaces. Vous pouvez les modifier dans vos paramètres depuis votre avatar.
                </p>
                {hasSecurity && (
                  <button
                    type="button"
                    onClick={lockApp}
                    className="mt-4 flex min-h-[40px] w-full items-center justify-center gap-2 rounded-md bg-[#111113] text-[12.5px] font-semibold text-white transition-opacity hover:opacity-90 dark:bg-[#F4F4F5] dark:text-[#111113]"
                  >
                    <Lock className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                    <span>Verrouiller maintenant</span>
                  </button>
                )}
              </section>
            </div>
          </div>
          )}
        </main>
      </div>

      {/* Mobile Bottom Tab Bar */}
      <nav
        aria-label="Navigation mobile"
        className="no-print fixed bottom-0 left-0 right-0 z-40 grid min-h-16 grid-cols-5 bg-white/94 pb-[max(0.5rem,env(safe-area-inset-bottom))] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] shadow-[0_-4px_20px_-8px_rgba(17,17,19,0.08)] backdrop-blur-md dark:bg-[#141418]/94 dark:shadow-[0_-4px_24px_-8px_rgba(0,0,0,0.45)] lg:hidden"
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
                  : 'text-[#8E8E96] hover:text-[#3F3F46] dark:text-[#71717A]'
              }`}
            >
              <Icon className="h-5 w-5" strokeWidth={item.active ? 2.2 : 1.8} />
              <span className="truncate text-[10px] font-medium">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Mobile Overflow Sheet — Paramètres intentionally accessible only via Gravatar dropdown */}
      <BottomSheetModal
        open={moreMenuOpen}
        onClose={() => setMoreMenuOpen(false)}
        title="Vos services"
      >
        <div className="overflow-hidden rounded-xl bg-[#F5F5F8] dark:bg-[#1C1C22]">
          {[
            { title: 'Budget', subtitle: 'Dépenses et projets', icon: Wallet, path: '/budget' },
            { title: 'Agences', subtitle: 'Dossiers Google Drive', icon: Building2, path: '/agences' },
            { title: 'Stock', subtitle: 'Articles et factures', icon: Boxes, path: '/stock' },
            {
              title: 'Finances',
              subtitle: 'Comptes et épargne',
              icon: Landmark,
              path: buildFinancesPath('global', backTarget),
            },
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
                className={`flex min-h-[54px] w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left transition-colors hover:bg-black/[0.03] dark:hover:bg-white/[0.04] ${
                  idx > 0 ? 'border-t border-black/[0.05] dark:border-white/[0.06]' : ''
                }`}
              >
                <span className="flex min-w-0 items-center gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white text-[#111113] dark:bg-[#25252D] dark:text-[#F4F4F5]">
                    <EntryIcon className="h-4 w-4" />
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-[13px] font-semibold">{entry.title}</span>
                    <span className="block truncate text-[11.5px] text-[#6E6E77] dark:text-[#A1A1AA]">
                      {entry.subtitle}
                    </span>
                  </span>
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-[#A1A1AA]" />
              </button>
            );
          })}
        </div>
      </BottomSheetModal>
    </div>
  );
}
