import { useEffect, useState } from 'react';
import {
  Bell,
  CheckCircle2,
  Fingerprint,
  HardDrive,
  Mic,
  ShieldCheck,
  Smartphone,
  Timer,
  Vibrate,
  Wifi,
} from 'lucide-react';
import {
  ANDROID_APP_IDENTITY,
  ANDROID_CAPABILITIES,
  ANDROID_PERMISSIONS,
  ANDROID_REGULATION_COMMITMENTS,
  AndroidPermissionItem,
  AndroidPermissionStatus,
  readAndroidPermissionsSnapshot,
} from '../utils/androidAppSpec';
import { requestNotificationPermission } from '../utils/alarm';
import { NBudgetLogo } from './NBudgetLogo';

interface AndroidAppInfoPanelProps {
  compact?: boolean;
  onPermissionFeedback?: (message: string) => void;
}

const PERMISSION_ICONS: Record<AndroidPermissionItem['id'], typeof ShieldCheck> = {
  storage: HardDrive,
  notifications: Bell,
  alarms: Timer,
  microphone: Mic,
  biometric: Fingerprint,
  network: Wifi,
  vibrate: Vibrate,
};

function getStatusDisplay(status: AndroidPermissionStatus): {
  label: string;
  toneClass: string;
} {
  switch (status) {
    case 'granted':
      return {
        label: 'Autorisée',
        toneClass: 'text-[#047857] dark:text-[#34D399]',
      };
    case 'active':
      return {
        label: 'Active',
        toneClass: 'text-[#047857] dark:text-[#34D399]',
      };
    case 'denied':
      return {
        label: 'Bloquée',
        toneClass: 'text-[#BE123C] dark:text-[#FDA4AF]',
      };
    case 'unavailable':
      return {
        label: 'Selon appareil',
        toneClass: 'text-[#8E8E96] dark:text-[#71717A]',
      };
    default:
      return {
        label: 'Sur demande',
        toneClass: 'text-[#6E6E77] dark:text-[#A1A1AA]',
      };
  }
}

export function AndroidAppInfoPanel({
  compact = false,
  onPermissionFeedback,
}: AndroidAppInfoPanelProps) {
  const [statuses, setStatuses] = useState<
    Record<AndroidPermissionItem['id'], AndroidPermissionStatus>
  >({
    storage: 'active',
    notifications: 'prompt',
    alarms: 'active',
    microphone: 'prompt',
    biometric: 'active',
    network: 'active',
    vibrate: 'active',
  });
  const [requestingNotif, setRequestingNotif] = useState(false);

  const refreshPermissions = async () => {
    const next = await readAndroidPermissionsSnapshot();
    setStatuses(next);
  };

  useEffect(() => {
    let active = true;
    void readAndroidPermissionsSnapshot().then((next) => {
      if (active) setStatuses(next);
    });
    return () => {
      active = false;
    };
  }, []);

  const handleRequestNotifications = async () => {
    setRequestingNotif(true);
    try {
      const result = await requestNotificationPermission();
      await refreshPermissions();
      if (result === 'granted') {
        onPermissionFeedback?.('Notifications autorisées sur cet appareil.');
      } else if (result === 'denied') {
        onPermissionFeedback?.(
          'Notifications bloquées. Activez-les dans les paramètres de votre téléphone.'
        );
      } else {
        onPermissionFeedback?.('Notifications non disponibles sur ce navigateur.');
      }
    } finally {
      setRequestingNotif(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Android-style App Identity Card */}
      <div className="flex flex-col gap-3 rounded-lg bg-[#F5F5F8] p-4 dark:bg-[#1E1E24] sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3.5">
          <NBudgetLogo
            size={48}
            className="shrink-0 shadow-[0_8px_20px_-8px_rgba(17,17,19,0.35)]"
          />
          <div className="min-w-0">
            <div className="text-[15px] font-bold tracking-[-0.02em] text-[#111113] dark:text-[#F4F4F5]">
              {ANDROID_APP_IDENTITY.name}
            </div>
            <div className="mt-0.5 text-[11.5px] font-semibold text-[#047857] tabular-nums dark:text-[#34D399]">
              Version {ANDROID_APP_IDENTITY.version} (Build {ANDROID_APP_IDENTITY.versionCode})
            </div>
            <div className="mt-0.5 truncate text-[11px] text-[#6E6E77] dark:text-[#A1A1AA]">
              {ANDROID_APP_IDENTITY.publisher} · {ANDROID_APP_IDENTITY.category}
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-0.5 text-[11px] text-[#6E6E77] dark:text-[#A1A1AA] sm:text-right">
          <span className="font-mono text-[10.5px] text-[#27272A] dark:text-[#D4D4D8]">
            {ANDROID_APP_IDENTITY.packageId}
          </span>
          <span>{ANDROID_APP_IDENTITY.compatibility}</span>
        </div>
      </div>

      {/* Official Android Store / Package Description */}
      <section className="space-y-1.5">
        <h3 className="flex items-center gap-1.5 text-[12.5px] font-semibold tracking-tight text-[#111113] dark:text-[#F4F4F5]">
          <Smartphone className="h-3.5 w-3.5 text-[#6E6E77] dark:text-[#A1A1AA]" />
          <span>Description de l’application</span>
        </h3>
        <p className="text-[12px] leading-relaxed text-[#3F3F46] dark:text-[#D4D4D8]">
          {ANDROID_APP_IDENTITY.description}
        </p>
      </section>

      {/* Android Permissions Regulation */}
      <section className="space-y-2">
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="flex items-center gap-1.5 text-[12.5px] font-semibold tracking-tight text-[#111113] dark:text-[#F4F4F5]">
            <ShieldCheck className="h-3.5 w-3.5 text-[#047857] dark:text-[#34D399]" />
            <span>Autorisations &amp; réglementation mobile</span>
          </h3>
          <span className="text-[10.5px] text-[#8E8E96] tabular-nums dark:text-[#71717A]">
            {ANDROID_PERMISSIONS.length} autorisations déclarées
          </span>
        </div>

        <div className="divide-y divide-black/[0.06] rounded-lg bg-[#FAFAFC] dark:divide-white/[0.07] dark:bg-[#1A1A20]">
          {ANDROID_PERMISSIONS.map((perm) => {
            const Icon = PERMISSION_ICONS[perm.id];
            const status = statuses[perm.id];
            const statusMeta = getStatusDisplay(status);
            return (
              <div key={perm.id} className="flex items-start gap-3 p-3 sm:p-3.5">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-white text-[#27272A] shadow-[0_1px_4px_rgba(0,0,0,0.06)] dark:bg-[#24242C] dark:text-[#E4E4E7] dark:shadow-none">
                  <Icon className="h-4 w-4" strokeWidth={1.9} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="text-[12px] font-semibold text-[#111113] dark:text-[#F4F4F5]">
                      {perm.title}
                    </span>
                    <div className="flex items-center gap-2 text-[10.5px] font-medium">
                      <span className="text-[#8E8E96] dark:text-[#71717A]">
                        {perm.importance}
                      </span>
                      <span aria-hidden="true" className="text-[#D4D4D8] dark:text-[#3F3F46]">
                        ·
                      </span>
                      <span className={statusMeta.toneClass}>{statusMeta.label}</span>
                    </div>
                  </div>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-[#52525B] dark:text-[#A1A1AA]">
                    {perm.purpose}
                  </p>
                  {!compact && (
                    <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[10.5px] text-[#6E6E77] dark:text-[#8E8E96]">
                        {perm.scopeLabel} · {perm.privacyNote}
                      </span>
                      {perm.id === 'notifications' && status === 'prompt' && (
                        <button
                          type="button"
                          disabled={requestingNotif}
                          onClick={() => void handleRequestNotifications()}
                          className="nb-btn-accent rounded px-2.5 py-1 text-[10.5px] font-semibold disabled:opacity-50"
                        >
                          {requestingNotif ? 'Activation…' : 'Autoriser'}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Capabilities */}
      <section className="space-y-2">
        <h3 className="text-[12.5px] font-semibold tracking-tight text-[#111113] dark:text-[#F4F4F5]">
          Capacités intégrées
        </h3>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {ANDROID_CAPABILITIES.map((cap) => (
            <div
              key={cap.id}
              className="flex items-start gap-2.5 rounded-md bg-[#F5F5F8] p-3 dark:bg-[#1E1E24]"
            >
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#047857] dark:text-[#34D399]" />
              <div className="min-w-0">
                <div className="text-[11.5px] font-semibold text-[#111113] dark:text-[#F4F4F5]">
                  {cap.title}
                </div>
                {!compact && (
                  <p className="mt-0.5 text-[10.5px] leading-snug text-[#6E6E77] dark:text-[#A1A1AA]">
                    {cap.detail}
                  </p>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Regulation Commitments */}
      {!compact && (
        <section className="space-y-1.5 rounded-lg bg-[#E7F4ED] p-3.5 text-[#0D2E1E] dark:bg-[#13221C] dark:text-[#ECFDF5]">
          <h3 className="text-[12px] font-semibold">
            Engagements de conformité Android &amp; confidentialité
          </h3>
          <ul className="space-y-1 text-[11px] leading-relaxed opacity-90">
            {ANDROID_REGULATION_COMMITMENTS.map((line) => (
              <li key={line}>· {line}</li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
