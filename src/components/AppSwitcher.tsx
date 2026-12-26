import {
  Boxes,
  Building2,
  Landmark,
  Layers,
  LayoutGrid,
  User,
  Wallet,
} from 'lucide-react';

export type MicroserviceAppId =
  | 'hub'
  | 'services'
  | 'budget'
  | 'agences'
  | 'stock'
  | 'finances'
  | 'parametres'
  | 'profile';

export function navigateToApp(path: string): void {
  if (typeof window === 'undefined') return;
  const currentFull = `${window.location.pathname}${window.location.search}`;
  if (currentFull === path) return;
  window.history.pushState({ nbInternal: true }, '', path);
  window.dispatchEvent(new PopStateEvent('popstate'));
  window.scrollTo({ top: 0, behavior: 'auto' });
}

export function navigateBack(fallback = '/services'): void {
  if (typeof window === 'undefined') return;
  const state = window.history.state as { nbInternal?: boolean } | null;
  if (state?.nbInternal && window.history.length > 1) {
    window.history.back();
    return;
  }
  navigateToApp(fallback);
}

interface AppEntry {
  id: 'budget' | 'agences' | 'stock' | 'finances' | 'profile';
  label: string;
  shortLabel: string;
  path: string;
  icon: typeof Wallet;
}

export const MICROSERVICE_APPS: AppEntry[] = [
  {
    id: 'budget',
    label: 'Budget',
    shortLabel: 'Budget',
    path: '/budget',
    icon: Wallet,
  },
  {
    id: 'agences',
    label: 'Agences',
    shortLabel: 'Agences',
    path: '/agences',
    icon: Building2,
  },
  {
    id: 'stock',
    label: 'Stock',
    shortLabel: 'Stock',
    path: '/stock',
    icon: Boxes,
  },
  {
    id: 'finances',
    label: 'Finances',
    shortLabel: 'Finances',
    path: '/finances',
    icon: Landmark,
  },
  {
    id: 'profile',
    label: 'Profil',
    shortLabel: 'Profil',
    path: '/profile',
    icon: User,
  },
];

interface AppSwitcherProps {
  current: MicroserviceAppId;
  variant?: 'sidebar' | 'compact' | 'cards';
  className?: string;
}

export function AppSwitcher({
  current,
  variant = 'sidebar',
  className = '',
}: AppSwitcherProps) {
  if (variant === 'compact') {
    return (
      <div
        role="tablist"
        aria-label="Services"
        className={`grid w-full min-w-0 grid-cols-5 gap-1 rounded-lg bg-[#F2F2F5] p-1 dark:bg-[#1C1C22] ${className}`}
      >
        {MICROSERVICE_APPS.map((app) => {
          const Icon = app.icon;
          const active = app.id === current;
          return (
            <button
              key={app.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => navigateToApp(app.path)}
              className={`inline-flex min-h-[38px] min-w-0 flex-col items-center justify-center gap-0.5 overflow-hidden rounded-md px-1 py-1 text-[10px] font-semibold transition-colors focus-visible:outline-none ${
                active
                  ? 'nb-btn-accent'
                  : 'text-[#62626B] hover:text-[#111113] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]'
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" strokeWidth={active ? 2.2 : 1.85} />
              <span className="max-w-full truncate">{app.shortLabel}</span>
            </button>
          );
        })}
      </div>
    );
  }

  if (variant === 'cards') {
    return (
      <div className={`space-y-2 ${className}`}>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => navigateToApp('/')}
            className={`flex min-h-[44px] min-w-0 items-center justify-center gap-2 rounded-lg px-3 text-[12px] font-semibold transition-colors ${
              current === 'hub'
                ? 'nb-btn-accent'
                : 'bg-[#F2F2F5] text-[#111113] hover:bg-[#E7E7EC] dark:bg-[#1C1C22] dark:text-[#F4F4F5] dark:hover:bg-[#26262E]'
            }`}
          >
            <LayoutGrid className="h-4 w-4 shrink-0" />
            <span className="truncate">Accueil</span>
          </button>
          <button
            type="button"
            onClick={() => navigateToApp('/services')}
            className={`flex min-h-[44px] min-w-0 items-center justify-center gap-2 rounded-lg px-3 text-[12px] font-semibold transition-colors ${
              current === 'services'
                ? 'nb-btn-accent'
                : 'bg-[#F2F2F5] text-[#111113] hover:bg-[#E7E7EC] dark:bg-[#1C1C22] dark:text-[#F4F4F5] dark:hover:bg-[#26262E]'
            }`}
          >
            <Layers className="h-4 w-4 shrink-0" />
            <span className="truncate">Services</span>
          </button>
        </div>

        <div className="grid w-full min-w-0 grid-cols-3 gap-2 sm:grid-cols-5">
          {MICROSERVICE_APPS.map((app) => {
            const Icon = app.icon;
            const active = app.id === current;
            return (
              <button
                key={app.id}
                type="button"
                onClick={() => navigateToApp(app.path)}
                className={`flex min-h-[60px] min-w-0 flex-col items-center justify-center gap-1.5 overflow-hidden rounded-lg p-2 text-center transition-colors focus-visible:outline-none ${
                  active
                    ? 'nb-btn-accent'
                    : 'bg-[#F7F7FA] text-[#111113] hover:bg-[#EFEFF4] dark:bg-[#1C1C22] dark:text-[#F4F4F5] dark:hover:bg-[#25252E]'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" strokeWidth={2.05} />
                <span className="max-w-full truncate text-[11px] font-semibold">
                  {app.shortLabel}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className={`min-w-0 space-y-2 px-3 pb-2 ${className}`}>
      <div className="grid grid-cols-2 gap-1.5">
        <button
          type="button"
          onClick={() => navigateToApp('/')}
          className={`flex min-h-[38px] min-w-0 items-center justify-center gap-1.5 rounded-md px-2 text-[11.5px] font-semibold transition-colors ${
            current === 'hub'
              ? 'nb-btn-accent'
              : 'bg-[#F2F2F5] text-[#52525B] hover:text-[#111113] dark:bg-[#1C1C22] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]'
          }`}
        >
          <LayoutGrid className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">Accueil</span>
        </button>
        <button
          type="button"
          onClick={() => navigateToApp('/services')}
          className={`flex min-h-[38px] min-w-0 items-center justify-center gap-1.5 rounded-md px-2 text-[11.5px] font-semibold transition-colors ${
            current === 'services'
              ? 'nb-btn-accent'
              : 'bg-[#F2F2F5] text-[#52525B] hover:text-[#111113] dark:bg-[#1C1C22] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]'
          }`}
        >
          <Layers className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">Services</span>
        </button>
      </div>

      <div className="grid w-full min-w-0 grid-cols-5 gap-1 rounded-lg bg-[#F2F2F5] p-1 dark:bg-[#1C1C22]">
        {MICROSERVICE_APPS.map((app) => {
          const Icon = app.icon;
          const active = app.id === current;
          return (
            <button
              key={app.id}
              type="button"
              title={app.label}
              onClick={() => navigateToApp(app.path)}
              aria-current={active ? 'page' : undefined}
              className={`flex min-h-[42px] min-w-0 flex-col items-center justify-center gap-0.5 overflow-hidden rounded-md px-0.5 py-1 text-[9.5px] font-semibold transition-colors focus-visible:outline-none ${
                active
                  ? 'nb-btn-accent'
                  : 'text-[#62626B] hover:text-[#111113] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]'
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" strokeWidth={active ? 2.2 : 1.9} />
              <span className="max-w-full truncate">{app.shortLabel}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
