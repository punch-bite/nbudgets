import { useCallback, useEffect, useState } from 'react';
import {
  Building2,
  Check,
  Copy,
  FileText,
  FolderKanban,
  Lock,
  Share2,
  Smartphone,
  Wallet,
  WifiOff,
} from 'lucide-react';
import { NBudgetLogo } from './NBudgetLogo';

interface ShareAppModalProps {
  onClose?: () => void;
}

const APP_HIGHLIGHTS = [
  { icon: WifiOff, label: '100 % hors-ligne', sub: 'Finances locales sur appareil' },
  { icon: FolderKanban, label: 'Projets & jalons', sub: 'Enveloppes, coûts & apports' },
  { icon: Building2, label: 'Agences Drive', sub: 'Budgets partagés en équipe' },
  { icon: Wallet, label: 'Multi-portefeuilles', sub: 'Cash, Banque, Mobile Money' },
  { icon: FileText, label: 'Factures PDF A4', sub: 'Bilans annuels, HTML & CSV' },
  { icon: Lock, label: 'PIN & biométrie', sub: 'Profil & données protégées' },
];

export function ShareAppModal({ onClose }: ShareAppModalProps) {
  const [copiedMode, setCopiedMode] = useState<'message' | 'link' | null>(null);
  const shareUrl =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://nbudgets.vercel.app';

  const shareMessage = [
    'Découvre N Budget (Noir Budget) : l’application complète pour gérer tes finances personnelles et tes projets d’équipe, sans friction.',
    '',
    '• Dépenses, revenus, saisie vocale & multi-portefeuilles (Cash, Banque, Mobile Money)',
    '• Projets budgétaires avec suivi des jalons et apports',
    '• Espaces Agences partagés via Google Drive (budgets & projets collectifs)',
    '• Factures & rapports PDF A4, exports CSV/HTML et rappels intelligents',
    '• 100 % hors-ligne en mode personnel · Code PIN & biométrie',
    '',
    `Essayer maintenant : ${shareUrl}`,
  ].join('\n');

  useEffect(() => {
    if (!copiedMode) return;
    const t = window.setTimeout(() => setCopiedMode(null), 2200);
    return () => window.clearTimeout(t);
  }, [copiedMode]);

  const copyText = useCallback(async (text: string, mode: 'message' | 'link') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedMode(mode);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      try {
        document.execCommand('copy');
        setCopiedMode(mode);
      } finally {
        document.body.removeChild(textarea);
      }
    }
  }, []);

  const handleNativeShare = useCallback(async () => {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: 'N Budget — Finances perso, projets & agences',
          text: shareMessage,
          url: shareUrl,
        });
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
      }
    }
    await copyText(shareMessage, 'message');
  }, [copyText, shareMessage, shareUrl]);

  return (
    <div className="space-y-4">
      {/* Showcase Card */}
      <div className="overflow-hidden rounded-lg bg-[linear-gradient(145deg,#1C1C21_0%,#101013_100%)] p-5 text-white">
        <div className="flex items-center gap-3">
          <NBudgetLogo size={42} className="bg-white/[0.1]" />
          <div className="min-w-0">
            <div className="text-[15.5px] font-bold tracking-[-0.03em]">
              N <span className="font-medium text-white/60">Budget</span>
            </div>
            <div className="text-[11px] text-white/60">
              Recommandez l’application autour de vous
            </div>
          </div>
        </div>

        <p className="mt-4 text-[13.5px] leading-relaxed text-white/80">
          Aidez vos proches, collègues ou clients à piloter leur budget quotidien, leurs projets à
          jalons et leurs agences partagées dans une app claire, privée et installable sur mobile.
        </p>

        <div className="mt-4 grid grid-cols-2 gap-2">
          {APP_HIGHLIGHTS.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.label}
                className="flex items-start gap-2 rounded-md bg-white/[0.06] px-3 py-2.5"
              >
                <Icon className="nb-text-accent-bright mt-0.5 h-3.5 w-3.5 shrink-0" />
                <div className="min-w-0">
                  <div className="truncate text-[10.5px] font-semibold text-white">
                    {item.label}
                  </div>
                  <div className="truncate text-[10px] text-white/55">{item.sub}</div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Shareable Message Preview */}
      <div>
        <span className="mb-1.5 block text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
          Message prêt à envoyer (WhatsApp, SMS, réseaux)
        </span>
        <div className="rounded-md bg-[#F4F4F7] p-3.5 text-[11px] leading-relaxed text-[#27272A] whitespace-pre-line dark:bg-[#1E1E24] dark:text-[#D4D4D8]">
          {shareMessage}
        </div>
      </div>

      {/* Actions */}
      <div className="space-y-2">
        <button
          type="button"
          onClick={() => void handleNativeShare()}
          className="nb-btn-accent flex h-11 w-full items-center justify-center gap-2 whitespace-nowrap rounded-md px-4 text-[13.5px] font-semibold transition-all active:scale-[0.985]"
        >
          <Share2 className="h-4 w-4 shrink-0" />
          <span>Partager N Budget</span>
        </button>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => void copyText(shareMessage, 'message')}
            className="flex h-10 items-center justify-center gap-1.5 whitespace-nowrap rounded-md bg-[#F2F2F5] px-3 text-[11.5px] font-semibold text-[#111113] transition-colors hover:bg-[#E7E7EC] dark:bg-[#222228] dark:text-[#F4F4F5] dark:hover:bg-[#2C2C34]"
          >
            {copiedMode === 'message' ? (
              <>
                <Check className="nb-text-accent h-3.5 w-3.5 shrink-0" />
                <span>Message copié</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5 shrink-0" />
                <span>Copier le texte</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => void copyText(shareUrl, 'link')}
            className="flex h-10 items-center justify-center gap-1.5 whitespace-nowrap rounded-md bg-[#F2F2F5] px-3 text-[11.5px] font-semibold text-[#111113] transition-colors hover:bg-[#E7E7EC] dark:bg-[#222228] dark:text-[#F4F4F5] dark:hover:bg-[#2C2C34]"
          >
            {copiedMode === 'link' ? (
              <>
                <Check className="nb-text-accent h-3.5 w-3.5 shrink-0" />
                <span>Lien copié</span>
              </>
            ) : (
              <>
                <Smartphone className="h-3.5 w-3.5 shrink-0" />
                <span>Copier le lien</span>
              </>
            )}
          </button>
        </div>
      </div>

      {onClose && (
        <button
          type="button"
          onClick={onClose}
          className="h-9 w-full rounded-md text-[11.5px] font-medium text-[#6E6E77] transition-colors hover:text-[#111113] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]"
        >
          Fermer
        </button>
      )}
    </div>
  );
}
