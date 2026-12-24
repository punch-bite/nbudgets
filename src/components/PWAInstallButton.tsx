import { useRef, useState } from 'react';
import {
  CheckCircle2,
  Download,
  MoreVertical,
  PlusSquare,
  Share,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { ANDROID_APP_IDENTITY } from '../utils/androidAppSpec';
import { AndroidAppInfoPanel } from './AndroidAppInfoPanel';
import { BottomSheetModal } from './BottomSheetModal';
import { NBudgetLogo } from './NBudgetLogo';

interface PWAInstallButtonProps {
  variant?: 'icon' | 'sidebar' | 'card';
  className?: string;
}

export function PWAInstallButton({
  variant = 'icon',
  className = '',
}: PWAInstallButtonProps) {
  const { canPromptInstall, isInstalled, isIOS, promptInstall } = usePWAInstall();
  const [guideOpen, setGuideOpen] = useState(false);
  const [modalTab, setModalTab] = useState<'install' | 'android'>('install');
  const promptingRef = useRef(false);

  const handleAction = async () => {
    if (promptingRef.current) return;
    promptingRef.current = true;
    try {
      if (canPromptInstall) {
        const result = await promptInstall();
        if (result === 'unavailable') {
          setModalTab('install');
          setGuideOpen(true);
        }
        return;
      }
      setModalTab('install');
      setGuideOpen(true);
    } finally {
      promptingRef.current = false;
    }
  };

  if (isInstalled) {
    if (variant !== 'card') return null;
    return (
      <div
        className={`flex items-center gap-3 rounded-md bg-[#E7F4ED] p-3 dark:bg-[#13221C] ${className}`}
      >
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded bg-[#D1EAD9] text-[#047857] dark:bg-[#1D352B] dark:text-[#34D399]">
          <CheckCircle2 className="h-4 w-4" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="truncate whitespace-nowrap text-[12px] font-semibold text-[#111113] dark:text-[#F4F4F5]">
            Application installée
          </div>
          <div className="truncate whitespace-nowrap text-[11px] text-[#6E6E77] tabular-nums dark:text-[#A1A1AA]">
            Version {ANDROID_APP_IDENTITY.version} · Écran d’accueil
          </div>
        </div>
      </div>
    );
  }

  return (
    <>
      {variant === 'icon' && (
        <button
          type="button"
          onClick={() => void handleAction()}
          aria-label="Installer l'application"
          title="Installer N Budget"
          className={`flex h-9 w-9 items-center justify-center rounded-md bg-[#111113] text-white transition-colors hover:bg-[#27272A] dark:bg-[#F4F4F5] dark:text-[#0C0C0E] dark:hover:bg-white ${className}`}
        >
          <Download className="h-[16px] w-[16px]" strokeWidth={2.1} />
        </button>
      )}

      {variant === 'sidebar' && (
        <button
          type="button"
          onClick={() => void handleAction()}
          className={`flex h-10 w-full items-center justify-between rounded-md bg-[#F2F2F5] px-3.5 text-[12px] font-medium text-[#111113] transition-colors hover:bg-[#E7E7EC] dark:bg-[#1E1E24] dark:text-[#F4F4F5] dark:hover:bg-[#272730] ${className}`}
        >
          <span className="inline-flex items-center gap-3 whitespace-nowrap">
            <Download className="h-4 w-4 shrink-0" strokeWidth={2} />
            <span>Installer l’app</span>
          </span>
        </button>
      )}

      {variant === 'card' && (
        <div
          className={`flex items-center gap-3 rounded-md bg-[#EAF1FA] p-3 dark:bg-[#151D2B] ${className}`}
        >
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded bg-[#D8E5F6] text-[#1D4ED8] dark:bg-[#1F2D42] dark:text-[#60A5FA]">
            <Smartphone className="h-4 w-4" strokeWidth={2} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="truncate whitespace-nowrap text-[12px] font-semibold text-[#111113] dark:text-[#F4F4F5]">
              Installer N Budget
            </div>
            <div className="truncate whitespace-nowrap text-[11px] text-[#6E6E77] tabular-nums dark:text-[#A1A1AA]">
              Version {ANDROID_APP_IDENTITY.version} · {isIOS ? 'iPhone / iPad' : 'Android & mobile'}
            </div>
          </div>
          <button
            type="button"
            onClick={() => void handleAction()}
            className="inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md bg-[#111113] px-3 text-[11px] font-semibold text-white transition-colors hover:bg-[#27272A] dark:bg-[#F4F4F5] dark:text-[#0C0C0E] dark:hover:bg-white"
          >
            <Download className="h-3.5 w-3.5 shrink-0" />
            <span>{canPromptInstall ? 'Installer' : 'Guide'}</span>
          </button>
        </div>
      )}

      <BottomSheetModal
        open={guideOpen}
        onClose={() => setGuideOpen(false)}
        title="Installer N Budget"
      >
        <div className="space-y-4">
          {/* Android Store-like App Identity Header */}
          <div className="flex items-center gap-3.5 rounded-md bg-[#F2F2F5] p-3.5 dark:bg-[#1F1F26]">
            <NBudgetLogo size={46} />
            <div className="min-w-0 flex-1">
              <div className="text-[14px] font-bold tracking-[-0.02em] text-[#111113] dark:text-[#F4F4F5]">
                {ANDROID_APP_IDENTITY.name}
              </div>
              <div className="mt-0.5 text-[11px] font-semibold text-[#047857] tabular-nums dark:text-[#34D399]">
                Version {ANDROID_APP_IDENTITY.version} · Build {ANDROID_APP_IDENTITY.versionCode}
              </div>
              <div className="mt-0.5 truncate text-[10.5px] text-[#6E6E77] dark:text-[#A1A1AA]">
                {ANDROID_APP_IDENTITY.publisher} · {ANDROID_APP_IDENTITY.category}
              </div>
            </div>
          </div>

          {/* Tabs: Installation vs Fiche Android */}
          <div className="grid grid-cols-2 gap-1 rounded-md bg-[#F2F2F5] p-1 dark:bg-[#1F1F26]">
            <button
              type="button"
              onClick={() => setModalTab('install')}
              className={`flex h-9 items-center justify-center gap-1.5 rounded text-[11.5px] font-semibold transition-colors ${
                modalTab === 'install'
                  ? 'bg-white text-[#111113] shadow-sm dark:bg-[#2A2A34] dark:text-[#F4F4F5]'
                  : 'text-[#6E6E77] hover:text-[#111113] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]'
              }`}
            >
              <Download className="h-3.5 w-3.5" />
              <span>Installation</span>
            </button>
            <button
              type="button"
              onClick={() => setModalTab('android')}
              className={`flex h-9 items-center justify-center gap-1.5 rounded text-[11.5px] font-semibold transition-colors ${
                modalTab === 'android'
                  ? 'bg-white text-[#111113] shadow-sm dark:bg-[#2A2A34] dark:text-[#F4F4F5]'
                  : 'text-[#6E6E77] hover:text-[#111113] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]'
              }`}
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>Autorisations &amp; fiche</span>
            </button>
          </div>

          {modalTab === 'install' ? (
            <>
              <p className="text-[11.5px] leading-relaxed text-[#52525B] dark:text-[#A1A1AA]">
                {ANDROID_APP_IDENTITY.description}
              </p>

              {isIOS ? (
                <div className="space-y-2">
                  <div className="flex items-start gap-3 rounded-md bg-[#F2F2F5] p-3 dark:bg-[#1F1F26]">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded bg-white text-[#111113] dark:bg-[#2A2A32] dark:text-[#F4F4F5]">
                      <Share className="h-3.5 w-3.5" />
                    </span>
                    <div className="text-[12px] leading-snug text-[#27272A] dark:text-[#E4E4E7]">
                      <strong className="font-semibold">1.</strong> Touchez le bouton{' '}
                      <span className="font-semibold">Partager</span> dans la barre Safari.
                    </div>
                  </div>
                  <div className="flex items-start gap-3 rounded-md bg-[#F2F2F5] p-3 dark:bg-[#1F1F26]">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded bg-white text-[#111113] dark:bg-[#2A2A32] dark:text-[#F4F4F5]">
                      <PlusSquare className="h-3.5 w-3.5" />
                    </span>
                    <div className="text-[12px] leading-snug text-[#27272A] dark:text-[#E4E4E7]">
                      <strong className="font-semibold">2.</strong> Sélectionnez{' '}
                      <span className="font-semibold">Sur l’écran d’accueil</span>, puis touchez{' '}
                      <span className="font-semibold">Ajouter</span>.
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="flex items-start gap-3 rounded-md bg-[#F2F2F5] p-3 dark:bg-[#1F1F26]">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded bg-white text-[#111113] dark:bg-[#2A2A32] dark:text-[#F4F4F5]">
                      <MoreVertical className="h-3.5 w-3.5" />
                    </span>
                    <div className="text-[12px] leading-snug text-[#27272A] dark:text-[#E4E4E7]">
                      <strong className="font-semibold">Android :</strong> ouvrez le menu du
                      navigateur puis touchez{' '}
                      <span className="font-semibold">Installer l’application</span> ou{' '}
                      <span className="font-semibold">Ajouter à l’écran d’accueil</span>.
                    </div>
                  </div>
                  <div className="flex items-start gap-3 rounded-md bg-[#F2F2F5] p-3 dark:bg-[#1F1F26]">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded bg-white text-[#111113] dark:bg-[#2A2A32] dark:text-[#F4F4F5]">
                      <Share className="h-3.5 w-3.5" />
                    </span>
                    <div className="text-[12px] leading-snug text-[#27272A] dark:text-[#E4E4E7]">
                      <strong className="font-semibold">iPhone / iPad :</strong> dans Safari,
                      touchez <span className="font-semibold">Partager</span> puis{' '}
                      <span className="font-semibold">Sur l’écran d’accueil</span>.
                    </div>
                  </div>
                </div>
              )}
            </>
          ) : (
            <AndroidAppInfoPanel compact />
          )}

          <button
            type="button"
            onClick={() => setGuideOpen(false)}
            className="flex h-10 w-full items-center justify-center rounded-md bg-[#111113] text-[12px] font-semibold text-white transition-colors hover:bg-[#27272A] dark:bg-[#F4F4F5] dark:text-[#0C0C0E] dark:hover:bg-white"
          >
            Compris
          </button>
        </div>
      </BottomSheetModal>
    </>
  );
}
