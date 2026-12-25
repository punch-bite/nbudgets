import { ChangeEvent, FormEvent, useEffect, useRef, useState } from 'react';
import { Building2, Check, CloudDownload, CloudUpload, Download, Trash2, Upload } from 'lucide-react';
import {
  StockBackupPayload,
  StockCompanyProfile,
  buildStockBackupPayload,
  restoreStockBackupPayload,
  saveStockCompanyProfile,
} from '../../services/stockClient';
import {
  downloadStockBackupFromDrive,
  downloadStockBackupJsonFile,
  uploadStockBackupToDrive,
} from '../../utils/googleDriveStock';

interface StockCompanyPanelProps {
  company: StockCompanyProfile | null;
  onSaved: (next: StockCompanyProfile) => void;
  onRestored?: () => Promise<void>;
  onNotify?: (message: string) => void;
}

function resizeImageToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Lecture du fichier impossible.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Format d’image non pris en charge.'));
      img.onload = () => {
        const maxDim = 220;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Traitement image indisponible.'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL('image/png', 0.85);
        if (dataUrl.length > 155_000) {
          reject(new Error('Logo trop volumineux. Choisissez une image plus légère.'));
          return;
        }
        resolve(dataUrl);
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

export function StockCompanyPanel({ company, onSaved, onRestored, onNotify }: StockCompanyPanelProps) {
  const [companyName, setCompanyName] = useState(company?.companyName || '');
  const [legalForm, setLegalForm] = useState(company?.legalForm || '');
  const [registrationNumber, setRegistrationNumber] = useState(company?.registrationNumber || '');
  const [taxId, setTaxId] = useState(company?.taxId || '');
  const [address, setAddress] = useState(company?.address || '');
  const [city, setCity] = useState(company?.city || '');
  const [country, setCountry] = useState(company?.country || '');
  const [phone, setPhone] = useState(company?.phone || '');
  const [email, setEmail] = useState(company?.email || '');
  const [website, setWebsite] = useState(company?.website || '');
  const [defaultTaxRate, setDefaultTaxRate] = useState(
    company?.defaultTaxRate !== undefined ? String(company.defaultTaxRate) : '0'
  );
  const [paymentTerms, setPaymentTerms] = useState(company?.paymentTerms || '');
  const [legalNotes, setLegalNotes] = useState(company?.legalNotes || '');
  const [logoDataUrl, setLogoDataUrl] = useState(company?.logoDataUrl || '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [savedNotice, setSavedNotice] = useState(false);
  const [backupBusy, setBackupBusy] = useState<string | null>(null);
  const [backupMsg, setBackupMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const jsonInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setCompanyName(company?.companyName || '');
    setLegalForm(company?.legalForm || '');
    setRegistrationNumber(company?.registrationNumber || '');
    setTaxId(company?.taxId || '');
    setAddress(company?.address || '');
    setCity(company?.city || '');
    setCountry(company?.country || '');
    setPhone(company?.phone || '');
    setEmail(company?.email || '');
    setWebsite(company?.website || '');
    setDefaultTaxRate(company?.defaultTaxRate !== undefined ? String(company.defaultTaxRate) : '0');
    setPaymentTerms(company?.paymentTerms || '');
    setLegalNotes(company?.legalNotes || '');
    setLogoDataUrl(company?.logoDataUrl || '');
  }, [company]);

  const handleLogoChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setError('');
    try {
      const dataUrl = await resizeImageToDataUrl(file);
      setLogoDataUrl(dataUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Import du logo impossible.');
    } finally {
      event.target.value = '';
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!companyName.trim()) {
      setError('Indiquez la raison sociale ou le nom de votre entreprise.');
      return;
    }
    const tax = Number(defaultTaxRate.replace(',', '.')) || 0;
    if (tax < 0 || tax > 100) {
      setError('Le taux de TVA doit être compris entre 0 et 100 %.');
      return;
    }

    setSaving(true);
    setError('');
    try {
      const saved = await saveStockCompanyProfile({
        companyName: companyName.trim(),
        legalForm: legalForm.trim(),
        registrationNumber: registrationNumber.trim(),
        taxId: taxId.trim(),
        address: address.trim(),
        city: city.trim(),
        country: country.trim(),
        phone: phone.trim(),
        email: email.trim().toLowerCase(),
        website: website.trim(),
        defaultTaxRate: Math.round(tax * 100) / 100,
        paymentTerms: paymentTerms.trim(),
        legalNotes: legalNotes.trim(),
        logoDataUrl,
      });
      onSaved(saved);
      setSavedNotice(true);
      onNotify?.('Fiche d’entreprise enregistrée.');
      window.setTimeout(() => setSavedNotice(false), 2600);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Enregistrement impossible.');
    } finally {
      setSaving(false);
    }
  };

  const handleDriveBackup = async () => {
    setBackupBusy('drive-up');
    setBackupMsg(null);
    try {
      const payload = await buildStockBackupPayload();
      await uploadStockBackupToDrive(payload);
      setBackupMsg({
        kind: 'ok',
        text: `Sauvegardé sur Google Drive (${payload.items.length} articles, ${payload.invoices.length} docs).`,
      });
      onNotify?.('Stock et entreprise sauvegardés sur Google Drive.');
    } catch (err) {
      setBackupMsg({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Sauvegarde Google Drive impossible.',
      });
    } finally {
      setBackupBusy(null);
    }
  };

  const handleDriveRestore = async () => {
    setBackupBusy('drive-down');
    setBackupMsg(null);
    try {
      const payload = await downloadStockBackupFromDrive();
      const restored = await restoreStockBackupPayload(payload);
      if (payload.company) onSaved(payload.company);
      await onRestored?.();
      setBackupMsg({
        kind: 'ok',
        text: `Restauré depuis Drive : ${restored.items} articles, ${restored.clients} clients, ${restored.invoices} docs.`,
      });
      onNotify?.('Sauvegarde Google Drive restaurée.');
    } catch (err) {
      setBackupMsg({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Restauration Google Drive impossible.',
      });
    } finally {
      setBackupBusy(null);
    }
  };

  const handleDownloadJson = async () => {
    setBackupBusy('json-down');
    setBackupMsg(null);
    try {
      const payload = await buildStockBackupPayload();
      downloadStockBackupJsonFile(payload);
      setBackupMsg({ kind: 'ok', text: 'Votre copie de sauvegarde est enregistrée.' });
      onNotify?.('Copie de sauvegarde téléchargée.');
    } catch {
      setBackupMsg({ kind: 'err', text: 'Impossible d’enregistrer la copie pour le moment.' });
    } finally {
      setBackupBusy(null);
    }
  };

  const handleImportJson = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setBackupBusy('json-up');
    setBackupMsg(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Partial<StockBackupPayload>;
      const payload: StockBackupPayload = {
        version: typeof parsed.version === 'number' ? parsed.version : 1,
        exportedAt: typeof parsed.exportedAt === 'string' ? parsed.exportedAt : new Date().toISOString(),
        company: parsed.company || null,
        items: Array.isArray(parsed.items) ? parsed.items : [],
        movements: Array.isArray(parsed.movements) ? parsed.movements : [],
        suppliers: Array.isArray(parsed.suppliers) ? parsed.suppliers : [],
        clients: Array.isArray(parsed.clients) ? parsed.clients : [],
        invoices: Array.isArray(parsed.invoices) ? parsed.invoices : [],
      };
      const restored = await restoreStockBackupPayload(payload);
      if (payload.company) onSaved(payload.company);
      await onRestored?.();
      setBackupMsg({
        kind: 'ok',
        text: `Importé : ${restored.items} articles, ${restored.suppliers} fournisseurs, ${restored.clients} clients, ${restored.invoices} docs.`,
      });
      onNotify?.('Votre sauvegarde a bien été restaurée.');
    } catch {
      setBackupMsg({ kind: 'err', text: 'Ce fichier ne peut pas être lu. Vérifiez votre copie.' });
    } finally {
      setBackupBusy(null);
      event.target.value = '';
    }
  };

  const initials = (companyName.trim() || 'EB')
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('');

  return (
    <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-3">
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="space-y-3.5 rounded-md border border-black/[0.06] bg-white p-4 dark:border-white/[0.06] dark:bg-[#141418] lg:col-span-2"
        noValidate
      >
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-black/[0.06] pb-3 dark:border-white/[0.06]">
          <div>
            <h2 className="text-[13.5px] font-semibold text-[#111113] dark:text-[#F4F4F5]">
              Fiche d’entreprise
            </h2>
            <p className="mt-0.5 text-[11.5px] text-[#6E6E77] dark:text-[#A1A1AA]">
              Ces informations apparaissent en haut de vos factures.
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(e) => void handleLogoChange(e)}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-black/[0.06] bg-[#FAFAFC] px-2.5 text-[11.5px] font-medium text-[#111113] hover:bg-[#F2F2F5] dark:border-white/[0.06] dark:bg-[#1E1E26] dark:text-[#F4F4F5]"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>{logoDataUrl ? 'Changer le logo' : 'Ajouter un logo'}</span>
            </button>
            {logoDataUrl && (
              <button
                type="button"
                onClick={() => setLogoDataUrl('')}
                aria-label="Retirer le logo"
                className="flex h-8 w-8 items-center justify-center rounded-md text-[#DC2626] hover:bg-[#FFF1F2] dark:text-[#FB7185] dark:hover:bg-[#4C0519]/40"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="sm:col-span-2">
            <label className="mb-1 block text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
              Raison sociale / Nom de l’entreprise *
            </label>
            <input
              type="text"
              required
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
              placeholder="Ex. Atelier Horizon SARL"
              className="h-9 w-full rounded-md bg-[#F2F2F5] px-3 text-[13px] text-[#111113] focus:outline-none focus:ring-2 focus:ring-[#111113] dark:bg-[#1E1E24] dark:text-[#F4F4F5]"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
              Forme juridique
            </label>
            <input
              type="text"
              value={legalForm}
              onChange={(e) => setLegalForm(e.target.value)}
              placeholder="SARL, SAS, EI…"
              className="h-9 w-full rounded-md bg-[#F2F2F5] px-3 text-[12.5px] text-[#111113] focus:outline-none dark:bg-[#1E1E24] dark:text-[#F4F4F5]"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
              RCCM / SIRET
            </label>
            <input
              type="text"
              value={registrationNumber}
              onChange={(e) => setRegistrationNumber(e.target.value)}
              placeholder="Ex. 901 234 567 00012"
              className="h-9 w-full rounded-md bg-[#F2F2F5] px-3 font-mono text-[12px] text-[#111113] focus:outline-none dark:bg-[#1E1E24] dark:text-[#F4F4F5]"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
              N° TVA / NIF / IFU
            </label>
            <input
              type="text"
              value={taxId}
              onChange={(e) => setTaxId(e.target.value)}
              placeholder="Optionnel"
              className="h-9 w-full rounded-md bg-[#F2F2F5] px-3 font-mono text-[12px] text-[#111113] focus:outline-none dark:bg-[#1E1E24] dark:text-[#F4F4F5]"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
              TVA par défaut (%)
            </label>
            <input
              type="number"
              step="any"
              min="0"
              max="100"
              value={defaultTaxRate}
              onChange={(e) => setDefaultTaxRate(e.target.value)}
              className="h-9 w-full rounded-md bg-[#F2F2F5] px-3 font-mono text-[13px] tabular-nums text-[#111113] focus:outline-none dark:bg-[#1E1E24] dark:text-[#F4F4F5]"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="sm:col-span-3">
            <label className="mb-1 block text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
              Adresse du siège
            </label>
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Rue, quartier, boîte postale"
              className="h-9 w-full rounded-md bg-[#F2F2F5] px-3 text-[12.5px] text-[#111113] focus:outline-none dark:bg-[#1E1E24] dark:text-[#F4F4F5]"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
              Ville
            </label>
            <input
              type="text"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              placeholder="Ex. Abidjan, Paris…"
              className="h-9 w-full rounded-md bg-[#F2F2F5] px-3 text-[12.5px] text-[#111113] focus:outline-none dark:bg-[#1E1E24] dark:text-[#F4F4F5]"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
              Pays
            </label>
            <input
              type="text"
              value={country}
              onChange={(e) => setCountry(e.target.value)}
              placeholder="Ex. Côte d’Ivoire"
              className="h-9 w-full rounded-md bg-[#F2F2F5] px-3 text-[12.5px] text-[#111113] focus:outline-none dark:bg-[#1E1E24] dark:text-[#F4F4F5]"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
              Téléphone
            </label>
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+225 07 00 00 00 00"
              className="h-9 w-full rounded-md bg-[#F2F2F5] px-3 text-[12.5px] text-[#111113] focus:outline-none dark:bg-[#1E1E24] dark:text-[#F4F4F5]"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
              E-mail professionnel
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="contact@entreprise.com"
              className="h-9 w-full rounded-md bg-[#F2F2F5] px-3 text-[12.5px] text-[#111113] focus:outline-none dark:bg-[#1E1E24] dark:text-[#F4F4F5]"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
              Site web
            </label>
            <input
              type="text"
              value={website}
              onChange={(e) => setWebsite(e.target.value)}
              placeholder="www.entreprise.com"
              className="h-9 w-full rounded-md bg-[#F2F2F5] px-3 text-[12.5px] text-[#111113] focus:outline-none dark:bg-[#1E1E24] dark:text-[#F4F4F5]"
            />
          </div>
        </div>

        <div>
          <label className="mb-1 block text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
            Conditions de paiement par défaut
          </label>
          <input
            type="text"
            value={paymentTerms}
            onChange={(e) => setPaymentTerms(e.target.value)}
            placeholder="Ex. Paiement à 30 jours par virement ou mobile money."
            className="h-9 w-full rounded-md bg-[#F2F2F5] px-3 text-[12.5px] text-[#111113] focus:outline-none dark:bg-[#1E1E24] dark:text-[#F4F4F5]"
          />
        </div>

        <div>
          <label className="mb-1 block text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
            Mentions légales / pied de facture
          </label>
          <textarea
            rows={2}
            value={legalNotes}
            onChange={(e) => setLegalNotes(e.target.value)}
            placeholder="Ex. Marchandises livrées et vérifiées. Merci pour votre confiance."
            className="w-full rounded-md bg-[#F2F2F5] px-3 py-2 text-[12.5px] text-[#111113] focus:outline-none dark:bg-[#1E1E24] dark:text-[#F4F4F5]"
          />
        </div>

        {error && (
          <p className="rounded-md bg-[#FFF1F2] px-3 py-2 text-[11.5px] font-medium text-[#BE123C] dark:bg-[#4C0519]/40 dark:text-[#FDA4AF]">
            {error}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
          <div className="text-[11px] text-[#6E6E77] dark:text-[#A1A1AA]">
            {company?.updatedAt
              ? `Dernière mise à jour : ${new Date(company.updatedAt).toLocaleString('fr-FR', {
                  day: '2-digit',
                  month: 'short',
                  hour: '2-digit',
                  minute: '2-digit',
                })}`
              : 'Aucune fiche enregistrée pour le moment.'}
          </div>
          <button
            type="submit"
            disabled={saving}
            className="nb-btn-accent inline-flex h-9 items-center gap-1.5 rounded-md px-3.5 text-[12px] font-semibold disabled:opacity-50"
          >
            {savedNotice ? <Check className="h-3.5 w-3.5" /> : <Building2 className="h-3.5 w-3.5" />}
            <span>{saving ? 'Enregistrement…' : savedNotice ? 'Enregistrée' : 'Enregistrer la fiche'}</span>
          </button>
        </div>
      </form>

      {/* Live Invoice Header Preview */}
      <aside className="space-y-3 rounded-md border border-black/[0.06] bg-white p-4 dark:border-white/[0.06] dark:bg-[#141418]">
        <div className="text-[11px] font-semibold text-[#8E8E96]">
          Aperçu en-tête facture
        </div>
        <div className="rounded-md border border-black/[0.06] bg-[#FAFAFC] p-3.5 text-[#111113]">
          <div className="flex items-start gap-2.5">
            {logoDataUrl ? (
              <img
                src={logoDataUrl}
                alt="Logo entreprise"
                className="h-11 w-11 shrink-0 rounded-md border border-black/[0.06] bg-white object-contain p-1"
              />
            ) : (
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md bg-[#111113] text-[13px] font-bold text-white">
                {initials || 'NB'}
              </div>
            )}
            <div className="min-w-0 flex-1">
              <div className="truncate text-[13.5px] font-bold tracking-tight">
                {companyName.trim() || 'Nom de votre entreprise'}
              </div>
              {legalForm.trim() && (
                <div className="text-[10.5px] font-medium text-[#52525B]">{legalForm.trim()}</div>
              )}
              {(address.trim() || city.trim() || country.trim()) && (
                <div className="mt-1 text-[10.5px] leading-snug text-[#6E6E77]">
                  {[address.trim(), [city.trim(), country.trim()].filter(Boolean).join(', ')]
                    .filter(Boolean)
                    .join(' · ')}
                </div>
              )}
              {(phone.trim() || email.trim()) && (
                <div className="mt-0.5 text-[10.5px] text-[#6E6E77]">
                  {[phone.trim(), email.trim()].filter(Boolean).join(' · ')}
                </div>
              )}
              {(registrationNumber.trim() || taxId.trim()) && (
                <div className="mt-1 font-mono text-[10px] text-[#52525B]">
                  {[
                    registrationNumber.trim() ? `RCCM/SIRET : ${registrationNumber.trim()}` : '',
                    taxId.trim() ? `NIF/TVA : ${taxId.trim()}` : '',
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </div>
              )}
            </div>
          </div>
          <div className="mt-3 border-t border-black/[0.06] pt-2 text-[10.5px] text-[#6E6E77]">
            TVA par défaut : <strong className="font-mono text-[#111113]">{defaultTaxRate || '0'} %</strong>
            {paymentTerms.trim() && <div className="mt-1">{paymentTerms.trim()}</div>}
          </div>
        </div>
        <p className="text-[11px] leading-relaxed text-[#6E6E77] dark:text-[#A1A1AA]">
          Astuce : ajoutez un logo PNG ou JPG clair pour un rendu net sur vos factures imprimées en A4 PDF.
        </p>

        {/* Google Drive & File Backup */}
        <div className="min-w-0 space-y-2 border-t border-black/[0.06] pt-3.5 dark:border-white/[0.06]">
          <div className="text-[12px] font-semibold text-[#111113] dark:text-[#F4F4F5]">
            Sauvegarde des données
          </div>
          <p className="text-[11px] leading-relaxed text-[#6E6E77] dark:text-[#A1A1AA]">
            Gardez une copie de vos articles, clients, fournisseurs, factures et infos d’entreprise sur Google Drive ou sur votre appareil.
          </p>

          <button
            type="button"
            disabled={backupBusy !== null}
            onClick={() => void handleDriveBackup()}
            className="nb-btn-accent inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-md px-3 text-[11.5px] font-semibold disabled:opacity-50"
          >
            <CloudUpload className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">
              {backupBusy === 'drive-up' ? 'Sauvegarde…' : 'Sauvegarder sur Drive'}
            </span>
          </button>

          <button
            type="button"
            disabled={backupBusy !== null}
            onClick={() => void handleDriveRestore()}
            className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-md border border-black/[0.06] bg-[#FAFAFC] px-3 text-[11.5px] font-medium text-[#111113] hover:bg-[#F2F2F5] disabled:opacity-50 dark:border-white/[0.06] dark:bg-[#1E1E26] dark:text-[#F4F4F5]"
          >
            <CloudDownload className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">
              {backupBusy === 'drive-down' ? 'Récupération…' : 'Récupérer depuis Drive'}
            </span>
          </button>

          <div className="grid grid-cols-2 gap-1.5 pt-0.5">
            <button
              type="button"
              disabled={backupBusy !== null}
              onClick={() => void handleDownloadJson()}
              className="inline-flex h-8 min-w-0 items-center justify-center gap-1 rounded-md border border-black/[0.06] bg-white px-2 text-[11px] font-medium text-[#52525B] hover:bg-[#FAFAFC] disabled:opacity-50 dark:border-white/[0.06] dark:bg-[#1B1B22] dark:text-[#D4D4D8]"
            >
              <Download className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">Copier ici</span>
            </button>
            <input
              ref={jsonInputRef}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={(e) => void handleImportJson(e)}
            />
            <button
              type="button"
              disabled={backupBusy !== null}
              onClick={() => jsonInputRef.current?.click()}
              className="inline-flex h-8 min-w-0 items-center justify-center gap-1 rounded-md border border-black/[0.06] bg-white px-2 text-[11px] font-medium text-[#52525B] hover:bg-[#FAFAFC] disabled:opacity-50 dark:border-white/[0.06] dark:bg-[#1B1B22] dark:text-[#D4D4D8]"
            >
              <Upload className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">Importer</span>
            </button>
          </div>

          {backupMsg && (
            <p
              className={`break-words rounded-md px-2.5 py-2 text-[11px] font-medium ${
                backupMsg.kind === 'ok'
                  ? 'bg-[#E7F4ED] text-[#047857] dark:bg-[#13221C] dark:text-[#34D399]'
                  : 'bg-[#FFF1F2] text-[#BE123C] dark:bg-[#4C0519]/40 dark:text-[#FDA4AF]'
              }`}
            >
              {backupMsg.text}
            </p>
          )}
        </div>
      </aside>
    </div>
  );
}
