import { FormEvent, useEffect, useMemo, useState } from 'react';
import { Mail, Sparkles, User, UserCheck } from 'lucide-react';
import { UserProfile } from '../types/expense';
import { isValidUserEmail } from '../utils/hiveDb';
import { computeGravatarUrl } from '../utils/profileSync';
import { sanitizePlainText } from '../utils/security';
import { BottomSheetModal } from './BottomSheetModal';

interface UserProfileModalProps {
  open: boolean;
  mode: 'prompt' | 'edit';
  initialProfile: UserProfile;
  onSave: (values: { name: string; email: string }) => void;
  onClose: () => void;
}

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

export function UserProfileModal({
  open,
  mode,
  initialProfile,
  onSave,
  onClose,
}: UserProfileModalProps) {
  const [name, setName] = useState(initialProfile.name || '');
  const [email, setEmail] = useState(initialProfile.email || '');
  const [error, setError] = useState('');
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [avatarError, setAvatarError] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName(initialProfile.name || '');
    setEmail(initialProfile.email || '');
    setError('');
  }, [open, initialProfile.name, initialProfile.email]);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setAvatarError(false);
    const trimmed = email.trim();
    if (!isValidUserEmail(trimmed)) {
      setAvatarUrl(null);
      return;
    }
    void computeGravatarUrl(trimmed, 128).then((url) => {
      if (active) setAvatarUrl(url);
    });
    return () => {
      active = false;
    };
  }, [open, email]);

  const initials = useMemo(() => getInitials(name, email), [name, email]);
  const showAvatar = Boolean(avatarUrl && !avatarError);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const cleanName = sanitizePlainText(name, 80);
    const cleanEmail = sanitizePlainText(email, 160).toLowerCase();

    if (!isValidUserEmail(cleanEmail)) {
      setError('Veuillez saisir une adresse e-mail valide (ex. nom@domaine.com).');
      return;
    }

    onSave({ name: cleanName, email: cleanEmail });
  };

  const isPromptMode = mode === 'prompt';

  return (
    <BottomSheetModal
      open={open}
      onClose={onClose}
      title={isPromptMode ? 'Faisons connaissance' : 'Modifier votre profil'}
    >
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        {/* Live Identity Preview Header */}
        <div className="flex items-center gap-3.5 rounded-2xl border border-black/[0.07] bg-[#FAFAFC] p-3.5 dark:border-white/[0.08] dark:bg-[#18181E]">
          {showAvatar ? (
            <img
              src={avatarUrl!}
              alt={name.trim() || 'Avatar'}
              referrerPolicy="no-referrer"
              onError={() => setAvatarError(true)}
              className="h-12 w-12 shrink-0 rounded-xl object-cover ring-1 ring-black/10 dark:ring-white/15"
            />
          ) : (
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#111113] font-[var(--font-display)] text-sm font-bold text-white dark:bg-[#272731] dark:text-[#F4F4F5]">
              {initials || <User className="h-5 w-5" strokeWidth={1.8} />}
            </div>
          )}

          <div className="min-w-0 flex-1">
            <p className="truncate font-[var(--font-display)] text-[14px] font-bold text-[#111113] dark:text-[#F4F4F5]">
              {name.trim() || 'Votre espace personnel'}
            </p>
            <p className="mt-0.5 flex items-center gap-1.5 truncate text-[12px] text-[#6E6E77] dark:text-[#A1A1AA]">
              <Sparkles className="h-3 w-3 shrink-0 text-[#059669] dark:text-[#34D399]" />
              <span className="truncate">
                {email.trim() || 'Photo Gravatar synchronisée automatiquement'}
              </span>
            </p>
          </div>
        </div>

        <p className="text-[12.5px] leading-relaxed text-[#6E6E77] dark:text-[#A1A1AA]">
          {isPromptMode
            ? 'Renseignez votre nom et votre adresse e-mail pour personnaliser votre espace et retrouver votre photo Gravatar.'
            : 'Mettez à jour votre nom et votre adresse e-mail sur l’ensemble de vos espaces.'}
        </p>

        <div className="space-y-3.5">
          <div>
            <label
              htmlFor="nb-profile-name"
              className="mb-1.5 block text-[12px] font-medium text-[#52525B] dark:text-[#A1A1AA]"
            >
              Nom complet
            </label>
            <div className="relative">
              <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8E8E96] dark:text-[#71717A]" />
              <input
                id="nb-profile-name"
                type="text"
                autoComplete="name"
                maxLength={80}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ex. Camille Martin"
                className="min-h-[44px] w-full rounded-xl border border-black/10 bg-[#FAFAFC] pl-10 pr-3 text-[13.5px] font-medium text-[#111113] transition-colors placeholder:text-[#A1A1AA] focus:border-black/40 focus:bg-white focus:outline-none dark:border-white/10 dark:bg-[#191920] dark:text-[#F4F4F5] dark:placeholder:text-[#52525B] dark:focus:border-white/40 dark:focus:bg-[#1E1E26]"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="nb-profile-email"
              className="mb-1.5 block text-[12px] font-medium text-[#52525B] dark:text-[#A1A1AA]"
            >
              Adresse e-mail <span className="text-[#E11D48]">*</span>
            </label>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8E8E96] dark:text-[#71717A]" />
              <input
                id="nb-profile-email"
                type="email"
                inputMode="email"
                autoComplete="email"
                autoFocus={isPromptMode}
                required
                maxLength={160}
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (error) setError('');
                }}
                placeholder="exemple@domaine.com"
                className="min-h-[44px] w-full rounded-xl border border-black/10 bg-[#FAFAFC] pl-10 pr-3 text-[13.5px] font-medium text-[#111113] transition-colors placeholder:text-[#A1A1AA] focus:border-black/40 focus:bg-white focus:outline-none dark:border-white/10 dark:bg-[#191920] dark:text-[#F4F4F5] dark:placeholder:text-[#52525B] dark:focus:border-white/40 dark:focus:bg-[#1E1E26]"
              />
            </div>
          </div>
        </div>

        {error && (
          <p
            role="alert"
            className="rounded-xl bg-[#FEE2E2] px-3.5 py-2.5 text-[12px] font-medium text-[#B91C1C] dark:bg-[#3A171C] dark:text-[#FCA5A5]"
          >
            {error}
          </p>
        )}

        <div className="flex items-center justify-end gap-2.5 border-t border-black/[0.06] pt-3 dark:border-white/[0.07]">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] rounded-xl px-4 text-[12.5px] font-medium text-[#6E6E77] transition-colors hover:bg-[#F2F2F5] hover:text-[#111113] dark:text-[#A1A1AA] dark:hover:bg-[#1E1E24] dark:hover:text-[#F4F4F5]"
          >
            {isPromptMode ? 'Plus tard' : 'Annuler'}
          </button>
          <button
            type="submit"
            className="nb-btn-accent inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-5 text-[13px] font-semibold transition-opacity hover:opacity-95"
          >
            <UserCheck className="h-4 w-4 shrink-0" />
            <span>{isPromptMode ? 'Enregistrer et continuer' : 'Enregistrer'}</span>
          </button>
        </div>
      </form>
    </BottomSheetModal>
  );
}
