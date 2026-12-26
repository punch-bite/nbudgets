import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Boxes,
  Building2,
  Check,
  CheckCircle2,
  ChevronRight,
  Copy,
  Fingerprint,
  KeyRound,
  Landmark,
  Layers,
  LayoutGrid,
  Lock,
  Mail,
  MoreHorizontal,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Smartphone,
  Sparkles,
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

  const [savedProfile, setSavedProfile] = useState<UserProfile>({
    name: '',
    email: '',
    updatedAt: 0,
  });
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
  const [copiedDeviceId, setCopiedDeviceId] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);

  const deviceId = useMemo(() => getOrCreateProfileDeviceId(), []);
  const initials = useMemo(
    () => getInitials(userProfile.name, userProfile.email),
    [userProfile.name, userProfile.email]
  );

  const hasUnsavedChanges = useMemo(
    () =>
      userProfile.name.trim() !== savedProfile.name.trim() ||
      userProfile.email.trim().toLowerCase() !== savedProfile.email.trim().toLowerCase(),
    [userProfile.name, userProfile.email, savedProfile.name, savedProfile.email]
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
    void computeGravatarUrl(email, 240).then((url) => {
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
          setSavedProfile(local);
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
        setSavedProfile(detail);
      } else {
        void getUserProfileLocal().then((local) => {
          if (local) {
            setUserProfile(local);
            setSavedProfile(local);
          }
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
      setSavedProfile(next);
      await setUserProfileLocal(next);

      if (next.email) {
        await syncUserProfileRemote(next, { force: true });
      }

      setSaveSuccess('Vos informations ont bien été enregistrées et synchronisées.');
      window.setTimeout(() => setSaveSuccess(''), 3600);
    } catch (err: any) {
      console.error('Failed to sync profile:', err);
      setErrorMsg(
        err?.message || 'Impossible d’enregistrer votre profil pour le moment.'
      );
    } finally {
      setSyncing(false);
    }
  };

  const handleResetDraft = () => {
    setUserProfile(savedProfile);
    setErrorMsg('');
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
        setSavedProfile(remote);
        await setUserProfileLocal(remote);
        setSaveSuccess('Votre profil distant a été récupéré.');
        window.setTimeout(() => setSaveSuccess(''), 3600);
      } else {
        setErrorMsg('Aucun profil distant trouvé pour cet appareil.');
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Impossible de contacter le service de synchronisation.');
    } finally {
      setSyncing(false);
    }
  }, [syncing]);

  const handleCopyDeviceId = useCallback(async () => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(deviceId);
        setCopiedDeviceId(true);
        window.setTimeout(() => setCopiedDeviceId(false), 2200);
      }
    } catch {
      // Clipboard unavailable in restricted context
    }
  }, [deviceId]);

  const formattedLastSync = useMemo(() => {
    if (!savedProfile.updatedAt) return 'Pas encore synchronisé';
    try {
      return new Intl.DateTimeFormat('fr-FR', {
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date(savedProfile.updatedAt));
    } catch {
      return 'À jour';
    }
  }, [savedProfile.updatedAt]);

  const protectionSummary = useMemo(() => {
    if (pinConfig && biometricConfig) return 'PIN et biométrie actifs';
    if (pinConfig) return 'Code PIN activé';
    if (biometricConfig) return 'Biométrie active';
    return 'Non configurée';
  }, [pinConfig, biometricConfig]);

  const showGravatarPhoto = Boolean(gravatarUrl && !gravatarError);
  const displayName = userProfile.name.trim() || 'Votre espace personnel';
  const displayEmail =
    userProfile.email.trim() || 'Ajoutez une adresse e-mail pour synchroniser vos données';
  const backTarget = '/profile';

  return (
    <div
      data-accent={accent}
      className="flex min-h-dvh w-full overflow-x-clip bg-[#F2F2F5] text-[#111113] antialiased selection:bg-black/10 dark:bg-[#0C0C0E] dark:text-[#F4F4F5] dark:selection:bg-white/20"
    >
      {/* Desktop Minimalist Sidebar */}
      <aside className="no-print hidden lg:sticky lg:top-0 lg:flex lg:h-dvh lg:w-60 lg:shrink-0 lg:flex-col lg:border-r lg:border-black/[0.06] lg:bg-white/95 lg:backdrop-blur-md dark:lg:border-white/[0.07] dark:lg:bg-[#141418]">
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
              label: 'Accueil',
              icon: LayoutGrid,
              onClick: () => navigateToApp('/'),
            },
            {
              id: 'services',
              label: 'Services',
              icon: Layers,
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
        {/* Top App Bar */}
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
                title="Actualiser le profil"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white text-[#52525B] shadow-[0_1px_2px_rgba(0,0,0,0.05)] transition-colors hover:text-[#111113] disabled:opacity-60 dark:bg-[#1A1A20] dark:text-[#A1A1AA] dark:shadow-none dark:hover:text-[#F4F4F5] sm:w-auto sm:gap-2 sm:px-3.5"
              >
                <RefreshCw className={`h-[16px] w-[16px] shrink-0 ${syncing ? 'animate-spin' : ''}`} />
                <span className="hidden text-[12px] font-semibold sm:inline">Actualiser</span>
              </button>
              <UserGravatarDropdown currentPath="/profile" settingsTarget="profile" />
            </div>
          </div>
        </header>

        <main className="nb-page-enter mx-auto w-full max-w-[1160px] flex-1 px-4 py-5 pb-28 sm:px-6 lg:px-8 lg:py-7 lg:pb-12">
          {loading ? (
            <ProfilePageWireframe />
          ) : (
            <div className="space-y-5">
              {/* Signature Editorial Identity Hero */}
              <section className="nb-card-enter overflow-hidden rounded-2xl border border-black/[0.07] bg-white dark:border-white/[0.08] dark:bg-[#121216]">
                {/* Architectural Figma Grid Cover Banner */}
                <div className="relative h-24 overflow-hidden border-b border-black/[0.05] bg-[#FAFAFC] dark:border-white/[0.06] dark:bg-[#17171D] sm:h-28">
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 opacity-50 dark:opacity-35"
                    style={{
                      backgroundImage:
                        'radial-gradient(circle at 85% 18%, var(--nb-accent) 0%, transparent 46%), radial-gradient(circle at 12% 90%, var(--nb-accent-soft) 0%, transparent 52%)',
                    }}
                  />
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 opacity-[0.35] dark:opacity-[0.18]"
                    style={{
                      backgroundImage:
                        'linear-gradient(to right, rgba(120,120,135,0.14) 1px, transparent 1px), linear-gradient(to bottom, rgba(120,120,135,0.14) 1px, transparent 1px)',
                      backgroundSize: '28px 28px',
                    }}
                  />
                  <div className="relative flex h-full items-start justify-end px-4 py-3 sm:px-6 sm:py-3.5">
                    {hasSecurity && (
                      <button
                        type="button"
                        onClick={lockApp}
                        aria-label="Verrouiller la session"
                        title="Verrouiller la session"
                        className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-lg border border-black/[0.08] bg-white/85 px-2.5 text-[12px] font-semibold text-[#111113] backdrop-blur-md transition-colors hover:bg-white dark:border-white/[0.1] dark:bg-[#121216]/85 dark:text-[#F4F4F5] dark:hover:bg-[#1D1D24]"
                      >
                        <Lock className="h-3.5 w-3.5 shrink-0" />
                        <span className="hidden sm:inline">Verrouiller</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Portrait + Name & Metadata */}
                <div className="px-5 pb-5 sm:px-6 sm:pb-6">
                  <div className="-mt-11 flex flex-col gap-4 sm:-mt-12 sm:flex-row sm:items-end sm:justify-between">
                    <div className="flex min-w-0 items-end gap-4">
                      <div className="relative shrink-0">
                        {showGravatarPhoto ? (
                          <img
                            src={gravatarUrl!}
                            alt={displayName}
                            referrerPolicy="no-referrer"
                            onError={() => setGravatarError(true)}
                            className="h-[84px] w-[84px] rounded-2xl object-cover ring-4 ring-white dark:ring-[#121216] sm:h-[96px] sm:w-[96px]"
                          />
                        ) : (
                          <div className="flex h-[84px] w-[84px] items-center justify-center rounded-2xl bg-[#111113] font-[var(--font-display)] text-2xl font-bold text-white ring-4 ring-white dark:bg-[#24242E] dark:text-[#F4F4F5] dark:ring-[#121216] sm:h-[96px] sm:w-[96px] sm:text-[28px]">
                            {initials || <User className="h-8 w-8" strokeWidth={1.7} />}
                          </div>
                        )}
                      </div>

                      <div className="min-w-0 pb-0.5">
                        <h2 className="truncate font-[var(--font-display)] text-[21px] font-bold tracking-[-0.025em] text-[#111113] dark:text-[#F4F4F5] sm:text-[25px]">
                          {displayName}
                        </h2>
                        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12.5px] text-[#62626B] dark:text-[#A1A1AA]">
                          <span className="truncate">{displayEmail}</span>
                          <span aria-hidden="true" className="text-[#B4B4BE] dark:text-[#52525B]">
                            ·
                          </span>
                          <span className="inline-flex shrink-0 items-center gap-1.5 font-medium text-[#047857] dark:text-[#6EE7B7]">
                            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                            <span className="tabular-nums">{formattedLastSync}</span>
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2 sm:pb-0.5">
                      <button
                        type="button"
                        onClick={() => void handleCopyDeviceId()}
                        aria-label="Copier l’identifiant de l’appareil"
                        title="Copier l’identifiant de l’appareil"
                        className="inline-flex min-h-[40px] shrink-0 items-center gap-2 rounded-xl border border-black/[0.08] bg-[#FAFAFC] px-3 text-[12px] font-semibold text-[#27272A] transition-colors hover:bg-[#F2F2F5] dark:border-white/[0.09] dark:bg-[#191920] dark:text-[#E4E4E7] dark:hover:bg-[#22222B]"
                      >
                        {copiedDeviceId ? (
                          <Check className="h-3.5 w-3.5 shrink-0 text-[#059669] dark:text-[#34D399]" />
                        ) : (
                          <Copy className="h-3.5 w-3.5 shrink-0 text-[#6E6E77] dark:text-[#A1A1AA]" />
                        )}
                        <span className="font-mono text-[11.5px] tabular-nums">
                          {copiedDeviceId ? 'Copié' : deviceId.slice(0, 8)}
                        </span>
                      </button>
                    </div>
                  </div>
                </div>

                {/* Unboxed Hairline-Divided Identity Strip */}
                <div className="grid grid-cols-1 divide-y divide-black/[0.07] border-t border-black/[0.07] dark:divide-white/[0.08] dark:border-white/[0.08] sm:grid-cols-3 sm:divide-x sm:divide-y-0">
                  <div className="flex items-center justify-between gap-3 px-5 py-3.5 sm:block sm:px-6">
                    <p className="text-[11px] font-medium text-[#7A7A85] dark:text-[#8E8E98]">
                      Photo de profil
                    </p>
                    <p className="mt-0.5 flex items-center gap-1.5 text-[13px] font-semibold text-[#111113] dark:text-[#F4F4F5]">
                      <Sparkles className="h-3.5 w-3.5 shrink-0 text-[#059669] dark:text-[#34D399]" />
                      <span>{showGravatarPhoto ? 'Gravatar actif' : 'Initiales affichées'}</span>
                    </p>
                  </div>

                  <div className="flex items-center justify-between gap-3 px-5 py-3.5 sm:block sm:px-6">
                    <p className="text-[11px] font-medium text-[#7A7A85] dark:text-[#8E8E98]">
                      Protection d’accès
                    </p>
                    <p className="mt-0.5 flex items-center gap-1.5 text-[13px] font-semibold text-[#111113] dark:text-[#F4F4F5]">
                      <ShieldCheck
                        className={`h-3.5 w-3.5 shrink-0 ${
                          hasSecurity
                            ? 'text-[#059669] dark:text-[#34D399]'
                            : 'text-[#8E8E96] dark:text-[#71717A]'
                        }`}
                      />
                      <span>{protectionSummary}</span>
                    </p>
                  </div>

                  <div className="flex items-center justify-between gap-3 px-5 py-3.5 sm:block sm:px-6">
                    <p className="text-[11px] font-medium text-[#7A7A85] dark:text-[#8E8E98]">
                      Espaces connectés
                    </p>
                    <p className="mt-0.5 text-[13px] font-semibold tabular-nums text-[#111113] dark:text-[#F4F4F5]">
                      4 espaces prêts
                    </p>
                  </div>
                </div>
              </section>

              {/* Main 7/5 Auto-Layout Columns */}
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
                {/* Left Primary Column */}
                <div className="space-y-5 lg:col-span-7">
                  {/* Personal Details Editor */}
                  <section className="nb-card-enter nb-stagger-1 rounded-2xl border border-black/[0.07] bg-white dark:border-white/[0.08] dark:bg-[#121216]">
                    <div className="flex items-center justify-between gap-3 border-b border-black/[0.07] px-5 py-4 dark:border-white/[0.08] sm:px-6">
                      <div>
                        <h3 className="font-[var(--font-display)] text-[15px] font-bold tracking-[-0.015em]">
                          Vos coordonnées
                        </h3>
                        <p className="mt-0.5 text-[12px] text-[#6E6E77] dark:text-[#A1A1AA]">
                          Ces informations personnalisent votre accueil et vos exports.
                        </p>
                      </div>
                      {hasUnsavedChanges && (
                        <span className="shrink-0 text-[11.5px] font-semibold text-[#D97706] dark:text-[#FBBF24]">
                          Modifications en attente
                        </span>
                      )}
                    </div>

                    <div className="p-5 sm:p-6">
                      {saveSuccess && (
                        <div
                          role="status"
                          className="mb-4 flex items-center gap-2.5 rounded-xl bg-[#059669]/10 px-3.5 py-2.5 text-[12.5px] font-medium text-[#047857] dark:bg-[#34D399]/10 dark:text-[#6EE7B7]"
                        >
                          <CheckCircle2 className="h-4 w-4 shrink-0" />
                          <span>{saveSuccess}</span>
                        </div>
                      )}

                      {errorMsg && (
                        <div
                          role="alert"
                          className="mb-4 flex items-center gap-2.5 rounded-xl bg-[#E11D48]/10 px-3.5 py-2.5 text-[12.5px] font-medium text-[#BE123C] dark:bg-[#FB7185]/10 dark:text-[#FDA4AF]"
                        >
                          <AlertTriangle className="h-4 w-4 shrink-0" />
                          <span>{errorMsg}</span>
                        </div>
                      )}

                      <form onSubmit={handleSaveProfile} className="space-y-4">
                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                          <div>
                            <label
                              htmlFor="profile-name"
                              className="block text-[12px] font-medium text-[#52525B] dark:text-[#A1A1AA]"
                            >
                              Nom complet
                            </label>
                            <div className="relative mt-1.5">
                              <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8E8E96]" />
                              <input
                                id="profile-name"
                                type="text"
                                autoComplete="name"
                                value={userProfile.name}
                                onChange={(e) =>
                                  setUserProfile({ ...userProfile, name: e.target.value })
                                }
                                placeholder="Ex. Camille Martin"
                                className="min-h-[44px] w-full rounded-xl border border-black/10 bg-[#FAFAFC] pl-10 pr-3 text-[13.5px] font-medium text-[#111113] transition-colors placeholder:text-[#A1A1AA] focus:border-black/40 focus:bg-white focus:outline-none dark:border-white/10 dark:bg-[#191920] dark:text-[#F4F4F5] dark:placeholder:text-[#52525B] dark:focus:border-white/40 dark:focus:bg-[#1E1E26]"
                              />
                            </div>
                          </div>

                          <div>
                            <label
                              htmlFor="profile-email"
                              className="block text-[12px] font-medium text-[#52525B] dark:text-[#A1A1AA]"
                            >
                              Adresse e-mail
                            </label>
                            <div className="relative mt-1.5">
                              <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8E8E96]" />
                              <input
                                id="profile-email"
                                type="email"
                                inputMode="email"
                                autoComplete="email"
                                value={userProfile.email}
                                onChange={(e) =>
                                  setUserProfile({ ...userProfile, email: e.target.value })
                                }
                                placeholder="camille@entreprise.com"
                                className="min-h-[44px] w-full rounded-xl border border-black/10 bg-[#FAFAFC] pl-10 pr-3 text-[13.5px] font-medium text-[#111113] transition-colors placeholder:text-[#A1A1AA] focus:border-black/40 focus:bg-white focus:outline-none dark:border-white/10 dark:bg-[#191920] dark:text-[#F4F4F5] dark:placeholder:text-[#52525B] dark:focus:border-white/40 dark:focus:bg-[#1E1E26]"
                              />
                            </div>
                          </div>
                        </div>

                        <p className="text-[12px] leading-relaxed text-[#7A7A85] dark:text-[#8E8E98]">
                          Votre adresse e-mail sert à récupérer automatiquement votre photo Gravatar et à garder ce profil à jour entre vos appareils.
                        </p>

                        <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-black/[0.06] pt-4 dark:border-white/[0.07]">
                          {hasUnsavedChanges && (
                            <button
                              type="button"
                              onClick={handleResetDraft}
                              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-black/[0.08] px-4 text-[13px] font-medium text-[#52525B] transition-colors hover:bg-[#F5F5F8] hover:text-[#111113] dark:border-white/[0.1] dark:text-[#A1A1AA] dark:hover:bg-[#1D1D24] dark:hover:text-[#F4F4F5]"
                            >
                              <RotateCcw className="h-4 w-4 shrink-0" />
                              <span>Annuler</span>
                            </button>
                          )}
                          <button
                            type="submit"
                            disabled={syncing}
                            className="nb-btn-accent inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-5 text-[13.5px] font-semibold transition-opacity disabled:opacity-50"
                          >
                            <UserCheck className="h-4 w-4 shrink-0" />
                            <span>{syncing ? 'Enregistrement…' : 'Enregistrer'}</span>
                          </button>
                        </div>
                      </form>
                    </div>
                  </section>

                  {/* Connected Workspaces */}
                  <section className="nb-card-enter nb-stagger-2 overflow-hidden rounded-2xl border border-black/[0.07] bg-white dark:border-white/[0.08] dark:bg-[#121216]">
                    <div className="flex items-center justify-between border-b border-black/[0.07] px-5 py-4 dark:border-white/[0.08] sm:px-6">
                      <div>
                        <h3 className="font-[var(--font-display)] text-[15px] font-bold tracking-[-0.015em]">
                          Vos espaces connectés
                        </h3>
                        <p className="mt-0.5 text-[12px] text-[#6E6E77] dark:text-[#A1A1AA]">
                          Accédez en un geste à chacun de vos outils N Suite.
                        </p>
                      </div>
                    </div>

                    <div className="divide-y divide-black/[0.06] dark:divide-white/[0.07]">
                      {[
                        {
                          name: 'Budget',
                          subtitle: 'Dépenses, revenus et projets',
                          status: 'Actif',
                          icon: Wallet,
                          path: '/budget',
                        },
                        {
                          name: 'Agences',
                          subtitle: 'Dossiers partagés Google Drive',
                          status: 'Drive',
                          icon: Building2,
                          path: '/agences',
                        },
                        {
                          name: 'Stock',
                          subtitle: 'Inventaire, clients et factures',
                          status: 'Synchronisé',
                          icon: Boxes,
                          path: '/stock',
                        },
                        {
                          name: 'Finances',
                          subtitle: 'Comptes, plafonds et épargne',
                          status: 'Connecté',
                          icon: Landmark,
                          path: buildFinancesPath('global', backTarget),
                        },
                      ].map((svc) => {
                        const Icon = svc.icon;
                        return (
                          <button
                            key={svc.name}
                            type="button"
                            onClick={() => navigateToApp(svc.path)}
                            className="group flex min-h-[60px] w-full items-center justify-between gap-3 px-5 py-3 text-left transition-colors hover:bg-[#F7F7FA] dark:hover:bg-[#18181E] sm:px-6"
                          >
                            <span className="flex min-w-0 items-center gap-3.5">
                              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#F2F2F6] text-[#111113] transition-colors group-hover:bg-white dark:bg-[#1E1E26] dark:text-[#F4F4F5] dark:group-hover:bg-[#272731]">
                                <Icon className="h-[18px] w-[18px]" strokeWidth={1.8} />
                              </span>
                              <span className="min-w-0">
                                <span className="block truncate text-[13.5px] font-semibold text-[#111113] dark:text-[#F4F4F5]">
                                  {svc.name}
                                </span>
                                <span className="block truncate text-[12px] text-[#6E6E77] dark:text-[#A1A1AA]">
                                  {svc.subtitle}
                                </span>
                              </span>
                            </span>

                            <span className="flex shrink-0 items-center gap-2">
                              <span className="hidden text-[11.5px] font-medium text-[#047857] dark:text-[#6EE7B7] sm:inline">
                                {svc.status}
                              </span>
                              <ChevronRight className="h-4 w-4 text-[#A1A1AA] transition-transform group-hover:translate-x-0.5 dark:text-[#71717A]" />
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </section>
                </div>

                {/* Right Secondary Column: Device, Protection & Remote Sync */}
                <div className="space-y-5 lg:col-span-5">
                  <section className="nb-card-enter nb-stagger-2 rounded-2xl border border-black/[0.07] bg-white p-5 dark:border-white/[0.08] dark:bg-[#121216] sm:p-6">
                    <div className="mb-3 flex items-center gap-2.5">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#F2F2F6] text-[#111113] dark:bg-[#1E1E26] dark:text-[#F4F4F5]">
                        <Smartphone className="h-4 w-4" strokeWidth={1.75} />
                      </span>
                      <div>
                        <h3 className="font-[var(--font-display)] text-[14.5px] font-bold tracking-[-0.015em]">
                          Appareil et accès
                        </h3>
                        <p className="text-[11.5px] text-[#7A7A85] dark:text-[#8E8E98]">
                          État de cet appareil et verrous configurés
                        </p>
                      </div>
                    </div>

                    <dl className="divide-y divide-black/[0.06] text-[13px] dark:divide-white/[0.07]">
                      <div className="flex min-h-[48px] items-center justify-between gap-3 py-2.5">
                        <dt className="text-[#6E6E77] dark:text-[#A1A1AA]">Identifiant</dt>
                        <dd className="flex min-w-0 items-center gap-2">
                          <span className="truncate font-mono text-[12px] tabular-nums text-[#111113] dark:text-[#F4F4F5]">
                            {deviceId.slice(0, 12)}
                          </span>
                          <button
                            type="button"
                            onClick={() => void handleCopyDeviceId()}
                            aria-label="Copier l’identifiant"
                            title="Copier l’identifiant"
                            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[#6E6E77] transition-colors hover:bg-[#F2F2F5] hover:text-[#111113] dark:text-[#A1A1AA] dark:hover:bg-[#1E1E26] dark:hover:text-[#F4F4F5]"
                          >
                            {copiedDeviceId ? (
                              <Check className="h-3.5 w-3.5 text-[#059669] dark:text-[#34D399]" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )}
                          </button>
                        </dd>
                      </div>

                      <div className="flex min-h-[48px] items-center justify-between gap-3 py-2.5">
                        <dt className="flex items-center gap-2 text-[#6E6E77] dark:text-[#A1A1AA]">
                          <KeyRound className="h-3.5 w-3.5 shrink-0" />
                          <span>Code PIN</span>
                        </dt>
                        <dd
                          className={`flex items-center gap-1.5 font-semibold ${
                            pinConfig
                              ? 'text-[#047857] dark:text-[#6EE7B7]'
                              : 'text-[#6E6E77] dark:text-[#A1A1AA]'
                          }`}
                        >
                          {pinConfig && <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />}
                          <span>{pinConfig ? 'Activé' : 'Désactivé'}</span>
                        </dd>
                      </div>

                      <div className="flex min-h-[48px] items-center justify-between gap-3 py-2.5">
                        <dt className="flex items-center gap-2 text-[#6E6E77] dark:text-[#A1A1AA]">
                          <Fingerprint className="h-3.5 w-3.5 shrink-0" />
                          <span>Biométrie</span>
                        </dt>
                        <dd
                          className={`flex items-center gap-1.5 font-semibold ${
                            biometricConfig
                              ? 'text-[#047857] dark:text-[#6EE7B7]'
                              : 'text-[#6E6E77] dark:text-[#A1A1AA]'
                          }`}
                        >
                          {biometricConfig && <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />}
                          <span>{biometricConfig ? 'Configurée' : 'Non configurée'}</span>
                        </dd>
                      </div>
                    </dl>
                  </section>

                  <section className="nb-card-enter nb-stagger-3 rounded-2xl border border-black/[0.07] bg-white p-5 dark:border-white/[0.08] dark:bg-[#121216] sm:p-6">
                    <div className="mb-3 flex items-center gap-2.5">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#F2F2F6] text-[#111113] dark:bg-[#1E1E26] dark:text-[#F4F4F5]">
                        <ShieldCheck className="h-4 w-4" strokeWidth={1.75} />
                      </span>
                      <div>
                        <h3 className="font-[var(--font-display)] text-[14.5px] font-bold tracking-[-0.015em]">
                          Confidentialité et sauvegarde
                        </h3>
                        <p className="text-[11.5px] text-[#7A7A85] dark:text-[#8E8E98]">
                          Vos réglages restent entre vos mains
                        </p>
                      </div>
                    </div>

                    <p className="text-[12.5px] leading-relaxed text-[#62626B] dark:text-[#A1A1AA]">
                      Votre code PIN et votre biométrie protègent l’ensemble de vos espaces. Vous pouvez ajuster ces réglages à tout moment depuis les paramètres dans le menu de votre avatar.
                    </p>

                    <div className="mt-4 flex flex-col gap-2">
                      {hasSecurity && (
                        <button
                          type="button"
                          onClick={lockApp}
                          className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[#111113] px-4 text-[13px] font-semibold text-white transition-opacity hover:opacity-90 dark:bg-[#F4F4F5] dark:text-[#111113]"
                        >
                          <Lock className="h-4 w-4 shrink-0" strokeWidth={1.85} />
                          <span>Verrouiller maintenant</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => void handleRemoteRefresh()}
                        disabled={syncing}
                        className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-black/[0.08] bg-[#FAFAFC] px-4 text-[13px] font-medium text-[#27272A] transition-colors hover:bg-[#F2F2F5] disabled:opacity-60 dark:border-white/[0.09] dark:bg-[#191920] dark:text-[#E4E4E7] dark:hover:bg-[#22222B]"
                      >
                        <RefreshCw className={`h-4 w-4 shrink-0 ${syncing ? 'animate-spin' : ''}`} />
                        <span>Récupérer depuis un autre appareil</span>
                      </button>
                    </div>
                  </section>
                </div>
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
            label: 'Accueil',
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
              aria-label={item.label}
              title={item.label}
              style={item.active ? { color: 'var(--nb-accent-text)' } : undefined}
              className={`flex min-h-[44px] flex-col items-center justify-center gap-0.5 transition-colors ${
                item.active
                  ? 'text-[#111113] dark:text-[#F4F4F5]'
                  : 'text-[#8E8E96] hover:text-[#3F3F46] dark:text-[#71717A]'
              }`}
            >
              <Icon
                className="h-5 w-5"
                strokeWidth={item.active ? 2.2 : 1.8}
              />
              <span className="max-w-full truncate text-[10px] font-medium leading-tight">
                {item.label}
              </span>
            </button>
          );
        })}
      </nav>

      {/* Mobile Overflow Sheet — Paramètres intentionally accessible only via Gravatar dropdown */}
      <BottomSheetModal
        open={moreMenuOpen}
        onClose={() => setMoreMenuOpen(false)}
        title="Vos espaces"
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
