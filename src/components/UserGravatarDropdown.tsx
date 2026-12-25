import { useEffect, useState, useRef } from 'react';
import {
  User,
  Settings,
  Shield,
  LogOut,
  ChevronDown,
  Lock,
  ExternalLink,
} from 'lucide-react';
import { navigateToApp } from './AppSwitcher';
import { UserProfile } from '../types/expense';
import { getUserProfileLocal, initLocalHiveDb } from '../utils/hiveDb';
import { useSecurity } from './SecurityProvider';
import { buildSettingsPath } from '../utils/unifiedTheme';

interface UserGravatarDropdownProps {
  currentPath?: string;
  className?: string;
}

export function UserGravatarDropdown({ currentPath = '/', className = '' }: UserGravatarDropdownProps) {
  const { hasSecurity, lockApp } = useSecurity();
  const [open, setOpen] = useState(false);
  const [profile, setProfile] = useState<UserProfile>({ name: '', email: '', updatedAt: 0 });
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        await initLocalHiveDb();
        const p = await getUserProfileLocal();
        if (active && p) setProfile(p);
      } catch (err) {
        console.error('Failed to load profile for gravatar:', err);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, []);

  // Close on outside click
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const initials = profile.name
    ? profile.name
        .split(' ')
        .map((n) => n[0])
        .join('')
        .slice(0, 2)
        .toUpperCase()
    : profile.email
      ? profile.email[0].toUpperCase()
      : 'U';

  return (
    <div className={`relative inline-block text-left ${className}`} ref={dropdownRef}>
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-label="Menu utilisateur et paramètres"
        className="flex items-center gap-2 rounded-full bg-[#111113] p-1 pr-2.5 text-white shadow-[0_2px_6px_rgba(17,17,19,0.15)] transition-transform hover:scale-[1.02] active:scale-[0.98] dark:bg-[#2A2A32] dark:text-[#F4F4F5]"
      >
        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-white text-[11px] font-bold text-[#111113] dark:bg-[#16161A] dark:text-[#F4F4F5]">
          {profile.name || profile.email ? initials : <User className="h-3.5 w-3.5" />}
        </span>
        <span className="hidden sm:inline-block max-w-[100px] truncate text-xs font-semibold">
          {profile.name || 'Mon Compte'}
        </span>
        <ChevronDown className={`h-3 w-3 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-64 origin-top-right rounded-xl bg-white p-2 shadow-[0_10px_30px_rgba(0,0,0,0.12)] ring-1 ring-black/5 dark:bg-[#16161A] dark:ring-white/10 z-50 nb-page-enter">
          <div className="border-b border-black/[0.06] px-3 pb-3 pt-2 dark:border-white/[0.08]">
            <p className="truncate text-xs font-bold text-[#111113] dark:text-[#F4F4F5]">
              {profile.name || 'Utilisateur'}
            </p>
            <p className="truncate text-[11px] text-[#6E6E77] dark:text-[#A1A1AA]">
              {profile.email || 'Aucun e-mail configuré'}
            </p>
          </div>

          <div className="py-1 space-y-0.5">
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                navigateToApp('/profile');
              }}
              className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium text-[#3F3F46] transition-colors hover:bg-black/[0.04] dark:text-[#D4D4D8] dark:hover:bg-white/[0.05]"
            >
              <User className="h-4 w-4 text-[#8E8E96]" />
              <span>Profil Utilisateur</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setOpen(false);
                navigateToApp(buildSettingsPath('global', currentPath));
              }}
              className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium text-[#3F3F46] transition-colors hover:bg-black/[0.04] dark:text-[#D4D4D8] dark:hover:bg-white/[0.05]"
            >
              <Settings className="h-4 w-4 text-[#8E8E96]" />
              <span>Paramètres généraux</span>
            </button>
          </div>

          {hasSecurity && (
            <div className="border-t border-black/[0.06] pt-1 mt-1 dark:border-white/[0.08]">
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  lockApp();
                }}
                className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium text-[#E11D48] transition-colors hover:bg-[#E11D48]/10 dark:text-[#FB7185]"
              >
                <Lock className="h-4 w-4" />
                <span>Verrouiller l’application</span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
