import { ChangeEvent, useRef, useState } from 'react';
import { Contact, FileUp } from 'lucide-react';
import {
  PickedContact,
  isContactPickerSupported,
  pickContactsFromVcfFile,
  pickDeviceContacts,
} from '../../utils/contactsPicker';

interface ContactImportButtonProps {
  label?: string;
  multiple?: boolean;
  compact?: boolean;
  className?: string;
  onPicked: (contacts: PickedContact[]) => void;
  onError?: (message: string) => void;
}

export function ContactImportButton({
  label = 'Répertoire',
  multiple = false,
  compact = false,
  className = '',
  onPicked,
  onError,
}: ContactImportButtonProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const supported = isContactPickerSupported();

  const handleNativePick = async () => {
    setBusy(true);
    try {
      const contacts = await pickDeviceContacts({ multiple });
      if (contacts.length > 0) {
        onPicked(contacts);
      }
    } catch (err) {
      if (err instanceof Error && err.message === 'UNSUPPORTED') {
        fileRef.current?.click();
      } else {
        // User cancelled or permission dismissed — stay silent if AbortError
        const name = err && typeof err === 'object' && 'name' in err ? String((err as { name?: unknown }).name) : '';
        if (name !== 'AbortError') {
          onError?.('Impossible d’ouvrir le répertoire. Vous pouvez importer un fichier contact (.vcf).');
        }
      }
    } finally {
      setBusy(false);
    }
  };

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setBusy(true);
    try {
      const contacts = await pickContactsFromVcfFile(file);
      if (contacts.length === 0) {
        onError?.('Aucun contact valide trouvé dans ce fichier (.vcf).');
      } else {
        onPicked(multiple ? contacts : [contacts[0]]);
      }
    } catch {
      onError?.('Lecture du fichier contact (.vcf) impossible.');
    } finally {
      setBusy(false);
      event.target.value = '';
    }
  };

  return (
    <div className={`inline-flex items-center gap-1 ${className}`}>
      <input
        ref={fileRef}
        type="file"
        accept=".vcf,text/vcard,text/x-vcard"
        className="hidden"
        onChange={(e) => void handleFileChange(e)}
      />
      <button
        type="button"
        disabled={busy}
        onClick={() => (supported ? void handleNativePick() : fileRef.current?.click())}
        title={
          supported
            ? 'Récupérer depuis le répertoire contacts du téléphone'
            : 'Importer un contact (.vcf) depuis votre téléphone ou Google Contacts'
        }
        className={`inline-flex items-center justify-center gap-1.5 rounded-md border border-black/[0.06] bg-white font-medium text-[#111113] transition-colors hover:bg-[#FAFAFC] disabled:opacity-50 dark:border-white/[0.06] dark:bg-[#141418] dark:text-[#F4F4F5] dark:hover:bg-[#1C1C22] ${
          compact ? 'h-8 px-2.5 text-[11px]' : 'h-9 px-2.5 text-[11.5px]'
        }`}
      >
        <Contact className="h-3.5 w-3.5 text-[#047857] dark:text-[#34D399]" />
        <span className={compact ? '' : 'hidden sm:inline'}>{busy ? 'Ouverture…' : label}</span>
      </button>
      {supported && !compact && (
        <button
          type="button"
          disabled={busy}
          onClick={() => fileRef.current?.click()}
          title="Importer un fichier contact (.vcf)"
          aria-label="Importer un fichier contact (.vcf)"
          className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-black/[0.06] bg-white text-[#52525B] transition-colors hover:bg-[#FAFAFC] disabled:opacity-50 dark:border-white/[0.06] dark:bg-[#141418] dark:text-[#A1A1AA]"
        >
          <FileUp className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}
