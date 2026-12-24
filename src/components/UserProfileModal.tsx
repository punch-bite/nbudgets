import { FormEvent, useEffect, useState } from 'react';
import { Mail, User } from 'lucide-react';
import { UserProfile } from '../types/expense';
import { isValidUserEmail } from '../utils/hiveDb';
import { sanitizePlainText } from '../utils/security';
import { BottomSheetModal } from './BottomSheetModal';

interface UserProfileModalProps {
  open: boolean;
  mode: 'prompt' | 'edit';
  initialProfile: UserProfile;
  onSave: (values: { name: string; email: string }) => void;
  onClose: () => void;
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

  useEffect(() => {
    if (!open) return;
    setName(initialProfile.name || '');
    setEmail(initialProfile.email || '');
    setError('');
  }, [open, initialProfile.name, initialProfile.email]);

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
      title={isPromptMode ? 'Complétez votre profil' : 'Profil utilisateur'}
    >
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <p className="text-[12.5px] leading-relaxed text-[#6E6E77] dark:text-[#A1A1AA]">
          {isPromptMode
            ? 'Veuillez renseigner votre adresse e-mail pour cette connexion. Votre application et vos données restent entièrement accessibles.'
            : 'Renseignez uniquement votre nom et votre adresse e-mail.'}
        </p>

        <div className="space-y-3">
          <div>
            <label
              htmlFor="nb-profile-name"
              className="mb-1.5 block text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]"
            >
              Nom
            </label>
            <div className="relative">
              <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8E8E96] dark:text-[#71717A]" />
              <input
                id="nb-profile-name"
                type="text"
                autoComplete="name"
                maxLength={80}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Votre nom"
                className="h-11 w-full rounded-md bg-[#F2F2F5] pl-9 pr-3 text-[13px] text-[#111113] placeholder:text-[#A1A1AA] focus:outline-none focus:ring-2 focus:ring-[#111113] dark:bg-[#1E1E24] dark:text-[#F4F4F5] dark:placeholder:text-[#52525B] dark:focus:ring-[#F4F4F5]"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="nb-profile-email"
              className="mb-1.5 block text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]"
            >
              Adresse e-mail <span className="text-[#E11D48]">*</span>
            </label>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8E8E96] dark:text-[#71717A]" />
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
                className="h-11 w-full rounded-md bg-[#F2F2F5] pl-9 pr-3 text-[13px] text-[#111113] placeholder:text-[#A1A1AA] focus:outline-none focus:ring-2 focus:ring-[#111113] dark:bg-[#1E1E24] dark:text-[#F4F4F5] dark:placeholder:text-[#52525B] dark:focus:ring-[#F4F4F5]"
              />
            </div>
          </div>
        </div>

        {error && (
          <p className="rounded-md bg-[#FEE2E2] px-3 py-2 text-[11.5px] font-medium text-[#B91C1C] dark:bg-[#3A171C] dark:text-[#FCA5A5]">
            {error}
          </p>
        )}

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="h-11 rounded-md px-3.5 text-[12px] font-medium text-[#6E6E77] transition-colors hover:bg-[#F2F2F5] hover:text-[#111113] dark:text-[#A1A1AA] dark:hover:bg-[#1E1E24] dark:hover:text-[#F4F4F5]"
          >
            {isPromptMode ? 'Plus tard' : 'Annuler'}
          </button>
          <button
            type="submit"
            className="nb-btn-accent h-11 rounded-md px-4 text-[12.5px] font-semibold transition-opacity hover:opacity-95"
          >
            {isPromptMode ? 'Enregistrer et continuer' : 'Enregistrer'}
          </button>
        </div>
      </form>
    </BottomSheetModal>
  );
}
