import { ChangeEvent, useRef, useState } from 'react';
import {
  Check,
  Clock,
  Coins,
  Compass,
  Database,
  Download,
  FileJson,
  FileText,
  Lock,
  Moon,
  Play,
  Scale,
  Share2,
  ShieldCheck,
  Sun,
  Trash2,
  Upload,
} from 'lucide-react';
import { ACCENT_COLORS, AccentColor, CURRENCIES, CurrencyCode, ThemeMode } from '../types/expense';
import { LocalStorageEngine } from '../utils/hiveDb';
import {
  AutoLockMinutes,
  PinLockConfig,
  SecurityPrefs,
  getLastBackupAt,
  isValidPinFormat,
  removePinLock,
  savePinLock,
  verifyPin,
} from '../utils/security';
import { PWAInstallButton } from './PWAInstallButton';
import { SelectField } from './SelectField';

const MAX_IMPORT_FILE_BYTES = 5 * 1024 * 1024;

interface SettingsModalProps {
  currency: CurrencyCode;
  theme: ThemeMode;
  accent?: AccentColor;
  expenseCount: number;
  storageEngine: LocalStorageEngine;
  onChangeCurrency: (code: CurrencyCode) => void;
  onChangeTheme: (theme: ThemeMode) => void;
  onChangeAccent?: (accent: AccentColor) => void;
  onExportCsv: () => void;
  onExportJson: () => void;
  onImportJson: (fileContent: string) => Promise<number>;
  onClearAll: () => void;
  onReplaySplash?: () => void;
  onOpenOnboarding?: () => void;
  onOpenReport?: () => void;
  onOpenShare?: () => void;
  onOpenLegal?: () => void;
  pinConfig?: PinLockConfig | null;
  onPinConfigChange?: (config: PinLockConfig | null) => void;
  onLockNow?: () => void;
  securityPrefs?: SecurityPrefs;
  onChangeSecurityPrefs?: (prefs: SecurityPrefs) => void;
  lastBackupAt?: number | null;
}

export function SettingsModal({
  currency,
  theme,
  accent = 'green',
  expenseCount,
  storageEngine,
  onChangeCurrency,
  onChangeTheme,
  onChangeAccent,
  onExportCsv,
  onExportJson,
  onImportJson,
  onClearAll,
  onReplaySplash,
  onOpenOnboarding,
  onOpenReport,
  onOpenShare,
  onOpenLegal,
  pinConfig,
  onPinConfigChange,
  onLockNow,
  securityPrefs,
  onChangeSecurityPrefs,
  lastBackupAt,
}: SettingsModalProps) {
  const [confirmClear, setConfirmClear] = useState(false);
  const [pinMode, setPinMode] = useState<'idle' | 'setup' | 'disable'>('idle');
  const [pinInput, setPinInput] = useState('');
  const [pinConfirm, setPinConfirm] = useState('');
  const [pinError, setPinError] = useState('');
  const [pinBusy, setPinBusy] = useState(false);
  const [importFeedback, setImportFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const resetPinForm = () => {
    setPinMode('idle');
    setPinInput('');
    setPinConfirm('');
    setPinError('');
  };

  const handleSavePin = async () => {
    setPinError('');
    if (!isValidPinFormat(pinInput)) {
      setPinError('Entrez 4 à 6 chiffres.');
      return;
    }
    if (pinInput !== pinConfirm) {
      setPinError('Les deux codes ne correspondent pas.');
      return;
    }
    setPinBusy(true);
    try {
      const next = await savePinLock(pinInput);
      onPinConfigChange?.(next);
      resetPinForm();
    } catch (err) {
      setPinError(err instanceof Error ? err.message : 'Impossible d’enregistrer le code.');
    } finally {
      setPinBusy(false);
    }
  };

  const handleDisablePin = async () => {
    if (!pinConfig) return;
    setPinError('');
    setPinBusy(true);
    try {
      const res = await verifyPin(pinInput, pinConfig);
      if (!res.ok) {
        setPinError(
          res.lockoutSeconds > 0
            ? `Trop d’essais. Patientez ${res.lockoutSeconds} s.`
            : 'Code actuel incorrect.'
        );
        return;
      }
      removePinLock();
      onPinConfigChange?.(null);
      resetPinForm();
    } finally {
      setPinBusy(false);
    }
  };

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setImportFeedback(null);
    if (file.size > MAX_IMPORT_FILE_BYTES) {
      setImportFeedback({
        type: 'error',
        message: 'Fichier trop volumineux (max. 5 Mo).',
      });
      event.target.value = '';
      return;
    }
    try {
      const text = await file.text();
      const count = await onImportJson(text);
      setImportFeedback({
        type: 'success',
        message: `${count} ${count > 1 ? 'importées' : 'importée'}.`,
      });
    } catch (err) {
      setImportFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Fichier JSON invalide.',
      });
    } finally {
      event.target.value = '';
    }
  };

  return (
    <div className="space-y-5">
      {/* Local Offline Database Summary */}
      <div className="space-y-2.5">
        <div className="flex items-center gap-3 rounded-md bg-[#E7F4ED] p-3.5 dark:bg-[#13221C]">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded bg-[#D1EAD9] text-[#047857] dark:bg-[#1D352B] dark:text-[#34D399]">
            <Database className="h-4 w-4" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="truncate whitespace-nowrap text-[12px] font-semibold text-[#111113] dark:text-[#F4F4F5]">
              Stockage local sur cet appareil
            </div>
            <div className="mt-0.5 truncate whitespace-nowrap text-[11px] text-[#6E6E77] tabular-nums dark:text-[#A1A1AA]">
              {storageEngine === 'indexeddb' ? 'Base locale' : 'Mémoire locale'} · {expenseCount}{' '}
              {expenseCount > 1 ? 'entrées' : 'entrée'}
            </div>
          </div>
        </div>

        {/* PWA Install Card (Android / iOS / Desktop) */}
        <PWAInstallButton variant="card" />

        {onOpenReport && (
          <button
            type="button"
            onClick={onOpenReport}
            className="flex w-full items-center gap-3 rounded-md bg-[#F6EFE6] p-3 text-left transition-colors hover:bg-[#EDE2D4] dark:bg-[#221D17] dark:hover:bg-[#2B241D]"
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded bg-[#EADBC7] text-[#92400E] dark:bg-[#33291E] dark:text-[#FCD34D]">
              <FileText className="h-4 w-4" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="truncate whitespace-nowrap text-[12px] font-semibold text-[#111113] dark:text-[#F4F4F5]">
                Facture &amp; rapport annuel
              </div>
              <div className="truncate whitespace-nowrap text-[11px] text-[#6E6E77] dark:text-[#A1A1AA]">
                PDF imprimable, HTML et CSV
              </div>
            </div>
          </button>
        )}
      </div>

      {/* Appearance Theme Switcher */}
      <div>
        <span className="mb-1.5 block text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
          Apparence
        </span>
        <div className="grid grid-cols-2 gap-1 rounded-md bg-[#F2F2F5] p-1 dark:bg-[#1B1B20]">
          <button
            type="button"
            onClick={() => onChangeTheme('light')}
            className={`flex h-10 items-center justify-center gap-2 whitespace-nowrap rounded text-[12px] font-medium transition-all ${
              theme === 'light'
                ? 'bg-white text-[#111113] shadow-[0_1px_2px_rgba(0,0,0,0.06)] dark:bg-[#2A2A32] dark:text-[#F4F4F5]'
                : 'text-[#6E6E77] hover:text-[#111113] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]'
            }`}
          >
            <Sun className="h-4 w-4 shrink-0" />
            <span>Clair</span>
          </button>
          <button
            type="button"
            onClick={() => onChangeTheme('dark')}
            className={`flex h-10 items-center justify-center gap-2 whitespace-nowrap rounded text-[12px] font-medium transition-all ${
              theme === 'dark'
                ? 'bg-white text-[#111113] shadow-[0_1px_2px_rgba(0,0,0,0.06)] dark:bg-[#2A2A32] dark:text-[#F4F4F5]'
                : 'text-[#6E6E77] hover:text-[#111113] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]'
            }`}
          >
            <Moon className="h-4 w-4 shrink-0" />
            <span>Sombre</span>
          </button>
        </div>

        {/* Accent Color Swatch Selector */}
        {onChangeAccent && (
          <div className="mt-3.5">
            <span className="mb-1.5 block text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
              Couleur du thème
            </span>
            <div
              className="grid grid-cols-5 gap-1.5"
              role="radiogroup"
              aria-label="Couleur du thème"
            >
              {ACCENT_COLORS.map((item) => {
                const selected = accent === item.id;
                const swatchHex = theme === 'dark' ? item.bright : item.swatch;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    aria-label={item.label}
                    onClick={() => onChangeAccent(item.id)}
                    className={`flex flex-col items-center gap-1.5 rounded-md px-1.5 py-2.5 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111113] dark:focus-visible:ring-[#F4F4F5] ${
                      selected
                        ? 'bg-white shadow-[0_1px_4px_rgba(0,0,0,0.08)] ring-1 ring-[#111113]/15 dark:bg-[#25252D] dark:ring-white/25'
                        : 'bg-[#F2F2F5] hover:bg-[#E7E7EC] dark:bg-[#1B1B20] dark:hover:bg-[#23232A]'
                    }`}
                  >
                    <span
                      className="flex h-6 w-6 items-center justify-center rounded-full transition-transform"
                      style={{ backgroundColor: swatchHex }}
                    >
                      {selected && (
                        <Check
                          className="h-3.5 w-3.5"
                          strokeWidth={2.8}
                          style={{
                            color: theme === 'dark' && item.id === 'mono' ? '#0C0C0E' : '#FFFFFF',
                          }}
                        />
                      )}
                    </span>
                    <span
                      className={`whitespace-nowrap text-[10.5px] font-medium ${
                        selected
                          ? 'text-[#111113] dark:text-[#F4F4F5]'
                          : 'text-[#6E6E77] dark:text-[#A1A1AA]'
                      }`}
                    >
                      {item.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Currency */}
      <div>
        <label
          htmlFor="settings-currency"
          className="mb-1.5 block text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]"
        >
          Devise
        </label>
        <SelectField
          id="settings-currency"
          value={currency}
          onChange={(e) => onChangeCurrency(e.target.value as CurrencyCode)}
          leadingIcon={<Coins className="h-4 w-4" />}
        >
          {CURRENCIES.map((c) => (
            <option key={c.code} value={c.code}>
              {c.label}
            </option>
          ))}
        </SelectField>
      </div>

      {/* Compact Icon Backup Grid */}
      <div className="space-y-2 pt-2">
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">Données</span>
          {(() => {
            const ts = lastBackupAt !== undefined ? lastBackupAt : getLastBackupAt();
            if (!ts) {
              return (
                <span className="text-[10.5px] text-[#8E8E96] dark:text-[#71717A]">
                  Aucune sauvegarde
                </span>
              );
            }
            return (
              <span className="text-[10.5px] text-[#8E8E96] tabular-nums dark:text-[#71717A]">
                Sauv. le {new Date(ts).toLocaleDateString('fr-FR')}
              </span>
            );
          })()}
        </div>
        <div className="grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={onExportJson}
            disabled={expenseCount === 0}
            className="flex min-h-[60px] flex-col items-center justify-center gap-1 rounded-md bg-[#F2F2F5] px-2 text-[#111113] transition-colors hover:bg-[#E7E7EC] disabled:cursor-not-allowed disabled:opacity-40 dark:bg-[#1F1F26] dark:text-[#F4F4F5] dark:hover:bg-[#272730]"
          >
            <FileJson className="h-4 w-4 shrink-0" />
            <span className="whitespace-nowrap text-[10.5px] font-medium">Sauv. JSON</span>
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex min-h-[60px] flex-col items-center justify-center gap-1 rounded-md bg-[#F2F2F5] px-2 text-[#111113] transition-colors hover:bg-[#E7E7EC] dark:bg-[#1F1F26] dark:text-[#F4F4F5] dark:hover:bg-[#272730]"
          >
            <Upload className="h-4 w-4 shrink-0" />
            <span className="whitespace-nowrap text-[10.5px] font-medium">Importer</span>
          </button>

          <button
            type="button"
            onClick={onExportCsv}
            disabled={expenseCount === 0}
            className="flex min-h-[60px] flex-col items-center justify-center gap-1 rounded-md bg-[#F2F2F5] px-2 text-[#111113] transition-colors hover:bg-[#E7E7EC] disabled:cursor-not-allowed disabled:opacity-40 dark:bg-[#1F1F26] dark:text-[#F4F4F5] dark:hover:bg-[#272730]"
          >
            <Download className="h-4 w-4 shrink-0" />
            <span className="whitespace-nowrap text-[10.5px] font-medium">CSV</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleFileChange}
            className="hidden"
          />
        </div>

        {importFeedback && (
          <div
            role="status"
            className={`rounded-md px-3.5 py-2 text-[11px] font-medium ${
              importFeedback.type === 'success'
                ? 'bg-[#E7F4ED] text-[#047857] dark:bg-[#13221C] dark:text-[#6EE7B7]'
                : 'bg-[#FFF1F2] text-[#BE123C] dark:bg-[#4C0519]/40 dark:text-[#FDA4AF]'
            }`}
          >
            {importFeedback.message}
          </div>
        )}
      </div>

      {/* Security · Local PIN Lock */}
      <div className="space-y-2 pt-2">
        <div className="text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
          Sécurité
        </div>

        {pinMode === 'idle' && (
          <div className="flex items-center gap-3 rounded-md bg-[#F2F2F5] p-3 dark:bg-[#1F1F26]">
            <div
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded ${
                pinConfig
                  ? 'bg-[#E7F4ED] text-[#047857] dark:bg-[#13221C] dark:text-[#34D399]'
                  : 'bg-white text-[#52525B] dark:bg-[#2A2A33] dark:text-[#A1A1AA]'
              }`}
            >
              {pinConfig ? <ShieldCheck className="h-4 w-4" /> : <Lock className="h-4 w-4" />}
            </div>
            <div className="min-w-0 flex-1">
              <div className="truncate whitespace-nowrap text-[12px] font-semibold text-[#111113] dark:text-[#F4F4F5]">
                {pinConfig ? 'Verrouillage PIN actif' : 'Code PIN local'}
              </div>
              <div className="truncate whitespace-nowrap text-[11px] text-[#6E6E77] dark:text-[#A1A1AA]">
                {pinConfig ? 'Protège l’ouverture de l’app' : 'Protégez vos dépenses (4–6 chiffres)'}
              </div>
            </div>
            {pinConfig ? (
              <div className="flex shrink-0 items-center gap-1.5">
                {onLockNow && (
                  <button
                    type="button"
                    onClick={onLockNow}
                    className="h-8 rounded bg-white px-2.5 text-[10.5px] font-semibold text-[#111113] transition-colors hover:bg-[#E7E7EC] dark:bg-[#2A2A33] dark:text-[#F4F4F5]"
                  >
                    Verrou.
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setPinMode('disable');
                    setPinInput('');
                    setPinError('');
                  }}
                  className="h-8 rounded bg-[#FFF1F2] px-2.5 text-[10.5px] font-semibold text-[#E11D48] dark:bg-[#4C0519]/40 dark:text-[#FB7185]"
                >
                  Retirer
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setPinMode('setup');
                  setPinInput('');
                  setPinConfirm('');
                  setPinError('');
                }}
                className="nb-btn-accent h-8 shrink-0 rounded px-3 text-[11px] font-semibold transition-colors"
              >
                Activer
              </button>
            )}
          </div>
        )}

        {pinMode === 'setup' && (
          <div className="space-y-2.5 rounded-md bg-[#F2F2F5] p-3.5 dark:bg-[#1F1F26]">
            <div className="text-[11px] font-semibold text-[#111113] dark:text-[#F4F4F5]">
              Créer un code PIN (4 à 6 chiffres)
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="password"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={6}
                placeholder="Code PIN"
                value={pinInput}
                onChange={(e) => {
                  setPinInput(e.target.value.replace(/\D/g, ''));
                  setPinError('');
                }}
                className="h-10 w-full rounded bg-white px-3 font-mono text-[12.5px] text-[#111113] placeholder:font-sans placeholder:text-[#8E8E96] focus:outline-none dark:bg-[#2A2A33] dark:text-[#F4F4F5]"
                autoComplete="new-password"
              />
              <input
                type="password"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={6}
                placeholder="Confirmer"
                value={pinConfirm}
                onChange={(e) => {
                  setPinConfirm(e.target.value.replace(/\D/g, ''));
                  setPinError('');
                }}
                className="h-10 w-full rounded bg-white px-3 font-mono text-[12.5px] text-[#111113] placeholder:font-sans placeholder:text-[#8E8E96] focus:outline-none dark:bg-[#2A2A33] dark:text-[#F4F4F5]"
                autoComplete="new-password"
              />
            </div>
            {pinError && (
              <div className="text-[11px] font-medium text-[#E11D48] dark:text-[#FB7185]">
                {pinError}
              </div>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={resetPinForm}
                className="h-9 rounded bg-white px-3 text-[11px] font-medium text-[#3F3F46] dark:bg-[#2A2A33] dark:text-[#E4E4E7]"
              >
                Annuler
              </button>
              <button
                type="button"
                disabled={pinBusy}
                onClick={() => void handleSavePin()}
                className="nb-btn-accent h-9 rounded px-3.5 text-[11px] font-semibold disabled:opacity-50"
              >
                Enregistrer
              </button>
            </div>
          </div>
        )}

        {pinMode === 'disable' && (
          <div className="space-y-2.5 rounded-md bg-[#F2F2F5] p-3.5 dark:bg-[#1F1F26]">
            <div className="text-[11px] font-semibold text-[#111113] dark:text-[#F4F4F5]">
              Confirmez le code actuel pour désactiver
            </div>
            <input
              type="password"
              inputMode="numeric"
              pattern="[0-9]*"
              maxLength={6}
              placeholder="Code PIN actuel"
              value={pinInput}
              onChange={(e) => {
                setPinInput(e.target.value.replace(/\D/g, ''));
                setPinError('');
              }}
              className="h-10 w-full rounded bg-white px-3 font-mono text-[12.5px] text-[#111113] placeholder:font-sans placeholder:text-[#8E8E96] focus:outline-none dark:bg-[#2A2A33] dark:text-[#F4F4F5]"
              autoComplete="current-password"
            />
            {pinError && (
              <div className="text-[11px] font-medium text-[#E11D48] dark:text-[#FB7185]">
                {pinError}
              </div>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={resetPinForm}
                className="h-9 rounded bg-white px-3 text-[11px] font-medium text-[#3F3F46] dark:bg-[#2A2A33] dark:text-[#E4E4E7]"
              >
                Annuler
              </button>
              <button
                type="button"
                disabled={pinBusy}
                onClick={() => void handleDisablePin()}
                className="h-9 rounded bg-[#E11D48] px-3.5 text-[11px] font-semibold text-white disabled:opacity-50"
              >
                Désactiver
              </button>
            </div>
          </div>
        )}
        {pinConfig && pinMode === 'idle' && securityPrefs && onChangeSecurityPrefs && (
          <div className="space-y-2.5 rounded-md bg-[#F2F2F5] p-3 dark:bg-[#1F1F26]">
            <div>
              <label
                htmlFor="settings-autolock"
                className="mb-1.5 block text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]"
              >
                Verrouillage automatique
              </label>
              <SelectField
                id="settings-autolock"
                compact
                value={String(securityPrefs.autoLockMinutes)}
                onChange={(e) =>
                  onChangeSecurityPrefs({
                    ...securityPrefs,
                    autoLockMinutes: Number(e.target.value) as AutoLockMinutes,
                  })
                }
                leadingIcon={<Clock className="h-3.5 w-3.5" />}
              >
                <option value="0">Jamais</option>
                <option value="1">Après 1 min d’inactivité</option>
                <option value="5">Après 5 min d’inactivité</option>
                <option value="15">Après 15 min d’inactivité</option>
              </SelectField>
            </div>

            <div className="flex items-center justify-between gap-3 pt-0.5">
              <span className="text-[11px] font-medium text-[#27272A] dark:text-[#E4E4E7]">
                Verrouiller en quittant l’onglet
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={securityPrefs.lockOnHide}
                onClick={() =>
                  onChangeSecurityPrefs({
                    ...securityPrefs,
                    lockOnHide: !securityPrefs.lockOnHide,
                  })
                }
                className={`relative flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition-colors ${
                  securityPrefs.lockOnHide
                    ? 'nb-fill-accent'
                    : 'bg-[#D4D4D8] dark:bg-[#2E2E38]'
                }`}
              >
                <span
                  className={`h-5 w-5 rounded-full bg-white shadow-sm transition-transform duration-150 ${
                    securityPrefs.lockOnHide ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Share App Shortcut */}
      {onOpenShare && (
        <button
          type="button"
          onClick={onOpenShare}
          className="nb-bg-accent-soft flex w-full items-center gap-3 rounded-md p-3 text-left transition-opacity hover:opacity-90"
        >
          <div className="nb-btn-accent flex h-8 w-8 shrink-0 items-center justify-center rounded">
            <Share2 className="h-4 w-4" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="truncate whitespace-nowrap text-[12px] font-semibold text-[#111113] dark:text-[#F4F4F5]">
              Partager N Budget
            </div>
            <div className="truncate whitespace-nowrap text-[10.5px] text-[#6E6E77] dark:text-[#A1A1AA]">
              Inviter un proche à découvrir l’application
            </div>
          </div>
        </button>
      )}

      {/* Legal Notices Shortcut */}
      {onOpenLegal && (
        <button
          type="button"
          onClick={onOpenLegal}
          className="flex w-full items-center gap-3 rounded-md bg-[#F2F2F5] p-3 text-left transition-colors hover:bg-[#E7E7EC] dark:bg-[#1F1F26] dark:hover:bg-[#272730]"
        >
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded bg-white text-[#52525B] dark:bg-[#2A2A33] dark:text-[#D4D4D8]">
            <Scale className="h-4 w-4" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="truncate whitespace-nowrap text-[12px] font-semibold text-[#111113] dark:text-[#F4F4F5]">
              Mentions légales &amp; confidentialité
            </div>
          </div>
        </button>
      )}

      {/* Reset & Replay */}
      <div className="space-y-2 pt-2">
        {confirmClear ? (
          <div className="flex items-center justify-between gap-2 rounded-md bg-[#FFF1F2] px-3.5 py-2.5 dark:bg-[#4C0519]/40">
            <span className="whitespace-nowrap text-[11px] font-medium text-[#BE123C] dark:text-[#FDA4AF]">
              Tout effacer ({expenseCount}) ?
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="h-9 whitespace-nowrap rounded bg-white px-3 text-xs font-medium text-[#3F3F46] dark:bg-[#222228] dark:text-[#E4E4E7]"
              >
                Non
              </button>
              <button
                type="button"
                onClick={() => {
                  onClearAll();
                  setConfirmClear(false);
                }}
                className="h-9 whitespace-nowrap rounded bg-[#E11D48] px-3 text-xs font-semibold text-white"
              >
                Oui
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-2">
            {onOpenOnboarding && (
              <button
                type="button"
                onClick={onOpenOnboarding}
                className="flex h-10 items-center justify-center gap-1.5 whitespace-nowrap rounded-md bg-[#E7F4ED] px-2.5 text-[11px] font-medium text-[#047857] transition-colors hover:bg-[#D5ECDF] dark:bg-[#13221C] dark:text-[#6EE7B7] dark:hover:bg-[#1B3027]"
              >
                <Compass className="h-3.5 w-3.5 shrink-0" />
                <span>Guide</span>
              </button>
            )}
            {onReplaySplash && (
              <button
                type="button"
                onClick={onReplaySplash}
                className="flex h-10 items-center justify-center gap-1.5 whitespace-nowrap rounded-md bg-[#F2F2F5] px-2.5 text-[11px] font-medium text-[#3F3F46] transition-colors hover:bg-[#E7E7EC] dark:bg-[#1F1F26] dark:text-[#E4E4E7] dark:hover:bg-[#272730]"
              >
                <Play className="h-3.5 w-3.5 shrink-0" />
                <span>Intro</span>
              </button>
            )}
            <button
              type="button"
              disabled={expenseCount === 0}
              onClick={() => setConfirmClear(true)}
              className={`flex h-10 items-center justify-center gap-1.5 whitespace-nowrap rounded-md bg-[#FFF1F2] px-2.5 text-[11px] font-medium text-[#E11D48] transition-colors hover:bg-[#FFE4E6] disabled:cursor-not-allowed disabled:opacity-40 dark:bg-[#4C0519]/30 dark:text-[#FB7185] dark:hover:bg-[#4C0519]/45 ${
                onReplaySplash && onOpenOnboarding ? '' : onReplaySplash || onOpenOnboarding ? 'col-span-2' : 'col-span-3'
              }`}
            >
              <Trash2 className="h-3.5 w-3.5 shrink-0" />
              <span>Vider</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
