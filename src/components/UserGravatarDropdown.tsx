import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Layers, Lock, Moon, Settings, Sun, User } from 'lucide-react';
import { UserProfile } from '../types/expense';
import { getUserProfileLocal, initLocalHiveDb } from '../utils/hiveDb';
import { computeGravatarUrl } from '../utils/profileSync';
import {
  MicroserviceScope,
  PROFILE_UPDATED_EVENT,
  buildSettingsPath,
  useUnifiedPrefs,
} from '../utils/unifiedTheme';
import { navigateToApp } from './AppSwitcher';
import { useSecurity } from './SecurityProvider';

interface UserGravatarDropdownProps {
  /** Path to return to when exiting Settings or Profile */
  currentPath?: string;
  /** Optional target scope to pre-select in Settings */
  settingsTarget?: MicroserviceScope;
  /** Show compact avatar-only button on tight headers */
  compact?: boolean;
  className?: string;
}

export function UserGravatarDropdown({
  currentPath = '/',
  settingsTarget = 'global',
  compact = false,
  className = '',
}: UserGravatarDropdownProps) {
  const { hasSecurity, lockApp } = useSecurity();
  const { theme, toggleTheme } = useUnifiedPrefs();
  const [open, setOpen] = useState(false);
  const [profile, setProfile] = useState<UserProfile>({ name: '', email: '', updatedAt: 0 });
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    const loadProfile = async () => {
      try {
        await initLocalHiveDb();
        const stored = await getUserProfileLocal();
        if (active && stored) {
          setProfile(stored);
        }
      } catch {
        // Silent fallback to initials
      }
    };

    const onProfileEvent = (ev: Event) => {
      const detail = (ev as CustomEvent<UserProfile | undefined>).detail;
      if (detail && active) {
        setProfile(detail);
      } else {
        void loadProfile();
      }
    };

    const onStorage = (ev: StorageEvent) => {
      if (ev.key === 'nbudget_user_profile_v1') {
        void loadProfile();
      }
    };

    void loadProfile();
    window.addEventListener(PROFILE_UPDATED_EVENT, onProfileEvent);
    window.addEventListener('storage', onStorage);
    return () => {
      active = false;
      window.removeEventListener(PROFILE_UPDATED_EVENT, onProfileEvent);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    setAvatarFailed(false);
    if (!profile.email) {
      setAvatarUrl(null);
      return;
    }
    void computeGravatarUrl(profile.email, 96).then((url) => {
      if (!cancelled) {
        setAvatarUrl(url);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [profile.email]);

  useEffect(() => {
    if (!open) return;
    const onOutsideClick = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onOutsideClick);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onOutsideClick);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const displayName = profile.name.trim() || 'Mon compte';
  const displayEmail = profile.email.trim() || 'Aucun e-mail enregistré';
  const initials = profile.name.trim()
    ? profile.name
        .trim()
        .split(/\s+/)
        .map((part) => part[0])
        .join('')
        .slice(0, 2)
        .toUpperCase()
    : profile.email.trim()
      ? profile.email.trim()[0].toUpperCase()
      : '';

  const showImage = Boolean(avatarUrl && !avatarFailed);

  const renderAvatarCircle = (sizeClass: string, textClass: string) => (
    <span
      className={`relative flex ${sizeClass} shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#111113] font-semibold text-white dark:bg-[#2A2A34] dark:text-[#F4F4F5]`}
    >
      {showImage ? (
        <img
          src={avatarUrl!}
          alt={displayName}
          referrerPolicy="no-referrer"
          onError={() => setAvatarFailed(true)}
          className="h-full w-full object-cover"
        />
      ) : initials ? (
        <span className={textClass}>{initials}</span>
      ) : (
        <User className="h-4 w-4" strokeWidth={1.9} />
      )}
    </span>
  );

  return (
    <div className={`relative inline-flex shrink-0 text-left ${className}`} ref={dropdownRef}>
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label="Menu du compte"
        className={`flex min-h-[40px] items-center gap-2 rounded-full bg-white text-[#111113] shadow-[0_1px_2px_rgba(0,0,0,0.06)] transition-colors hover:bg-[#FAFAFC] focus-visible:outline-2 focus-visible:outline-offset-2 dark:bg-[#1A1A20] dark:text-[#F4F4F5] dark:shadow-none dark:hover:bg-[#23232B] ${
          compact ? 'p-1' : 'p-1 pr-2.5'
        }`}
      >
        {renderAvatarCircle('h-8 w-8', 'text-[11px]')}
        {!compact && (
          <>
            <span className="hidden max-w-[110px] truncate text-[12px] font-semibold sm:inline">
              {displayName}
            </span>
            <ChevronDown
              className={`hidden h-3.5 w-3.5 shrink-0 text-[#6E6E77] transition-transform duration-150 dark:text-[#A1A1AA] sm:block ${
                open ? 'rotate-180' : ''
              }`}
            />
          </>
        )}
      </button>

      {open && (
        <div
          role="menu"
          className="nb-subtab-enter absolute right-0 top-[calc(100%+8px)] z-50 w-64 origin-top-right rounded-2xl border border-black/[0.08] bg-white p-1.5 shadow-[0_12px_32px_-12px_rgba(17,17,19,0.18)] dark:border-white/[0.09] dark:bg-[#121216] dark:shadow-[0_16px_38px_-12px_rgba(0,0,0,0.65)]"
        >
          <div className="flex items-center gap-3 border-b border-black/[0.06] px-2.5 pb-3 pt-2 dark:border-white/[0.07]">
            {renderAvatarCircle('h-10 w-10', 'text-[12.5px]')}
            <div className="min-w-0 flex-1">
              <p className="truncate font-[var(--font-display)] text-[13.5px] font-bold text-[#111113] dark:text-[#F4F4F5]">
                {displayName}
              </p>
              <p className="truncate text-[11.5px] text-[#6E6E77] dark:text-[#A1A1AA]">
                {displayEmail}
              </p>
            </div>
          </div>

          <div className="space-y-0.5 py-1.5">
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                navigateToApp('/services');
              }}
              className={`flex min-h-[44px] w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-[12.5px] transition-colors ${
                currentPath === '/services'
                  ? 'nb-bg-accent-soft nb-text-accent font-semibold'
                  : 'font-medium text-[#27272A] hover:bg-[#F5F5F8] dark:text-[#E4E4E7] dark:hover:bg-[#1B1B22]'
              }`}
            >
              <Layers
                className={`h-4 w-4 shrink-0 ${
                  currentPath === '/services' ? 'nb-text-accent' : 'text-[#6E6E77] dark:text-[#A1A1AA]'
                }`}
                strokeWidth={1.75}
              />
              <span className="truncate">Services</span>
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                navigateToApp('/profile');
              }}
              className={`flex min-h-[44px] w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-[12.5px] transition-colors ${
                currentPath === '/profile'
                  ? 'nb-bg-accent-soft nb-text-accent font-semibold'
                  : 'font-medium text-[#27272A] hover:bg-[#F5F5F8] dark:text-[#E4E4E7] dark:hover:bg-[#1B1B22]'
              }`}
            >
              <User
                className={`h-4 w-4 shrink-0 ${
                  currentPath === '/profile' ? 'nb-text-accent' : 'text-[#6E6E77] dark:text-[#A1A1AA]'
                }`}
                strokeWidth={1.75}
              />
              <span className="truncate">Profil</span>
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                navigateToApp(buildSettingsPath(settingsTarget, currentPath));
              }}
              className="flex min-h-[44px] w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-[12.5px] font-medium text-[#27272A] transition-colors hover:bg-[#F5F5F8] dark:text-[#E4E4E7] dark:hover:bg-[#1B1B22]"
            >
              <Settings className="h-4 w-4 shrink-0 text-[#6E6E77] dark:text-[#A1A1AA]" strokeWidth={1.75} />
              <span className="truncate">Paramètres</span>
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                void toggleTheme();
              }}
              className="flex min-h-[44px] w-full items-center justify-between gap-2.5 rounded-xl px-2.5 py-2 text-left text-[12.5px] font-medium text-[#27272A] transition-colors hover:bg-[#F5F5F8] dark:text-[#E4E4E7] dark:hover:bg-[#1B1B22]"
            >
              <span className="flex min-w-0 items-center gap-2.5">
                {theme === 'dark' ? (
                  <Sun className="h-4 w-4 shrink-0 text-[#6E6E77] dark:text-[#A1A1AA]" strokeWidth={1.75} />
                ) : (
                  <Moon className="h-4 w-4 shrink-0 text-[#6E6E77] dark:text-[#A1A1AA]" strokeWidth={1.75} />
                )}
                <span className="truncate">{theme === 'dark' ? 'Thème clair' : 'Thème sombre'}</span>
              </span>
            </button>
          </div>

          {hasSecurity && (
            <div className="border-t border-black/[0.06] pt-1.5 dark:border-white/[0.07]">
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  lockApp();
                }}
                className="flex min-h-[44px] w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-[12.5px] font-medium text-[#BE123C] transition-colors hover:bg-[#BE123C]/10 dark:text-[#FB7185]"
              >
                <Lock className="h-4 w-4 shrink-0" />
                <span className="truncate">Verrouiller</span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
