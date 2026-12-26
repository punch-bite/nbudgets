import { ChangeEvent, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Clock,
  Coins,
  Compass,
  Database,
  Download,
  FileJson,
  FileText,
  Fingerprint,
  Lock,
  Moon,
  Play,
  RefreshCw,
  Scale,
  Share2,
  ShieldCheck,
  Smartphone,
  Sun,
  Trash2,
  Upload,
  User,
} from 'lucide-react';
import { useAppUpdates } from '../hooks/useAppUpdates';
import {
  ACCENT_COLORS,
  AccentColor,
  CURRENCIES,
  CurrencyCode,
  ThemeMode,
  UserProfile,
} from '../types/expense';
import {
  BiometricLockConfig,
  BiometricSupportStatus,
  checkBiometricSupport,
  enrollBiometric,
  removeBiometricLock,
} from '../utils/biometric';
import { LocalStorageEngine, isValidUserEmail } from '../utils/hiveDb';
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
import { ANDROID_APP_IDENTITY } from '../utils/androidAppSpec';
import { AndroidAppInfoPanel } from './AndroidAppInfoPanel';
import { BottomSheetModal } from './BottomSheetModal';
import { NBudgetLogo } from './NBudgetLogo';
import { PWAInstallButton } from './PWAInstallButton';
import { SelectField } from './SelectField';

const MAX_IMPORT_FILE_BYTES = 5 * 1024 * 1024;

interface SettingsViewProps {
  onBack: () => void;
  hideHeader?: boolean;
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
  biometricConfig?: BiometricLockConfig | null;
  onBiometricConfigChange?: (config: BiometricLockConfig | null) => void;
  onLockNow?: () => void;
  securityPrefs?: SecurityPrefs;
  onChangeSecurityPrefs?: (prefs: SecurityPrefs) => void;
  lastBackupAt?: number | null;
  appUpdates?: ReturnType<typeof useAppUpdates>;
  userProfile?: UserProfile;
  onOpenEditProfile?: () => void;
}

export function SettingsView({
  onBack,
  hideHeader = false,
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
  biometricConfig,
  onBiometricConfigChange,
  onLockNow,
  securityPrefs,
  onChangeSecurityPrefs,
  lastBackupAt,
  appUpdates,
  userProfile,
  onOpenEditProfile,
}: SettingsViewProps) {
  const [confirmClear, setConfirmClear] = useState(false);
  const [showServerUrlForm, setShowServerUrlForm] = useState(false);
  const [serverUrlDraft, setServerUrlDraft] = useState(appUpdates?.customServerUrl || '');
  const [serverUrlFeedback, setServerUrlFeedback] = useState('');
  const [pinMode, setPinMode] = useState<'idle' | 'setup' | 'change' | 'disable'>('idle');
  const [pinCurrent, setPinCurrent] = useState('');
  const [pinInput, setPinInput] = useState('');
  const [pinConfirm, setPinConfirm] = useState('');
  const [pinError, setPinError] = useState('');
  const [pinBusy, setPinBusy] = useState(false);
  const [biometricSupport, setBiometricSupport] = useState<BiometricSupportStatus | null>(null);
  const [biometricBusy, setBiometricBusy] = useState(false);
  const [biometricError, setBiometricError] = useState('');
  const [importFeedback, setImportFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [androidInfoOpen, setAndroidInfoOpen] = useState(false);
  const [androidFeedback, setAndroidFeedback] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let mounted = true;
    void checkBiometricSupport().then((status) => {
      if (mounted) setBiometricSupport(status);
    });
    return () => {
      mounted = false;
    };
  }, []);

  const resetPinForm = () => {
    setPinMode('idle');
    setPinCurrent('');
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
      if (pinMode === 'change') {
        if (!pinConfig) return;
        const currentCheck = await verifyPin(pinCurrent, pinConfig);
        if (!currentCheck.ok) {
          setPinError(
            currentCheck.lockoutSeconds > 0
              ? `Trop d’essais. Patientez ${currentCheck.lockoutSeconds} s.`
              : 'Code actuel incorrect.'
          );
          return;
        }
      }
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
    if (!pinConfig || !biometricConfig) return;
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

  const handleEnableBiometric = async () => {
    setBiometricError('');
    if (!biometricSupport?.supported) {
      setBiometricError(
        biometricSupport?.reason || 'Biométrie non disponible sur cet appareil.'
      );
      return;
    }
    setBiometricBusy(true);
    try {
      const bio = await enrollBiometric();
      onBiometricConfigChange?.(bio);
    } catch (err) {
      setBiometricError(
        err instanceof Error ? err.message : 'Impossible d’activer la biométrie.'
      );
    } finally {
      setBiometricBusy(false);
    }
  };

  const handleDisableBiometric = () => {
    if (!pinConfig) {
      setBiometricError('Ajoutez d’abord un code PIN avant de retirer la biométrie.');
      return;
    }
    removeBiometricLock();
    onBiometricConfigChange?.(null);
    setBiometricError('');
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
        message: err instanceof Error ? err.message : 'Ce fichier de sauvegarde n’est pas valide.',
      });
    } finally {
      event.target.value = '';
    }
  };

  const backupTimestamp = lastBackupAt !== undefined ? lastBackupAt : getLastBackupAt();

  return (
    <div className="mx-auto max-w-4xl space-y-4 sm:space-y-5">
      {/* Page Header */}
      {!hideHeader && (
        <div className="flex items-center gap-2.5 px-0.5">
          <button
            type="button"
            onClick={onBack}
            aria-label="Retour au tableau"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md bg-white text-[#111113] shadow-[0_2px_10px_-4px_rgba(17,17,19,0.08)] transition-colors hover:bg-[#FAFAFC] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111113] dark:bg-[#16161A] dark:text-[#F4F4F5] dark:shadow-none dark:hover:bg-[#1F1F26] dark:focus-visible:ring-[#F4F4F5]"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div className="min-w-0">
            <h1 className="nb-text-reveal truncate whitespace-nowrap text-[18px] font-bold tracking-[-0.03em] text-[#111113] dark:text-[#F4F4F5] sm:text-[21px]">
              Paramètres
            </h1>
            <p className="nb-text-reveal-delay hidden text-[12px] text-[#6E6E77] dark:text-[#A1A1AA] sm:block">
              Apparence, devise, sécurité locale, sauvegardes et mises à jour.
            </p>
          </div>
        </div>
      )}

      {/* Responsive 2-Column Page Layout */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:items-start">
        {/* Left Column: Profile, Appearance, Currency, Security & Updates */}
        <div className="space-y-4">
          {/* User Profile (strictly name & email) */}
          {onOpenEditProfile && (
            <section className="nb-card-3d nb-card-enter nb-stagger-1 space-y-3 rounded-lg bg-white p-4 shadow-[0_2px_14px_-6px_rgba(17,17,19,0.06)] dark:bg-[#16161A] dark:shadow-none sm:p-5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <User className="h-4 w-4 text-[#6E6E77] dark:text-[#A1A1AA]" />
                  <h2 className="text-[13px] font-semibold tracking-tight text-[#111113] dark:text-[#F4F4F5]">
                    Profil utilisateur
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={onOpenEditProfile}
                  className={`h-8 shrink-0 rounded px-3 text-[11px] font-semibold transition-colors ${
                    isValidUserEmail(userProfile?.email)
                      ? 'bg-[#F2F2F5] text-[#111113] hover:bg-[#E7E7EC] dark:bg-[#1F1F26] dark:text-[#F4F4F5] dark:hover:bg-[#272730]'
                      : 'nb-btn-accent'
                  }`}
                >
                  {isValidUserEmail(userProfile?.email) ? 'Modifier' : 'Renseigner'}
                </button>
              </div>

              <div className="divide-y divide-black/[0.05] rounded-md bg-[#F7F7FA] px-3.5 dark:divide-white/[0.06] dark:bg-[#1C1C22]">
                <div className="flex items-center justify-between gap-3 py-2.5">
                  <span className="text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
                    Nom
                  </span>
                  <span className="truncate text-[12px] font-semibold text-[#111113] dark:text-[#F4F4F5]">
                    {userProfile?.name ? userProfile.name : 'Non renseigné'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3 py-2.5">
                  <span className="text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
                    Adresse e-mail
                  </span>
                  <span
                    className={`truncate text-[12px] font-semibold ${
                      isValidUserEmail(userProfile?.email)
                        ? 'text-[#111113] dark:text-[#F4F4F5]'
                        : 'text-[#B45309] dark:text-[#FBBF24]'
                    }`}
                  >
                    {isValidUserEmail(userProfile?.email) ? userProfile.email : 'Requise'}
                  </span>
                </div>
              </div>
            </section>
          )}

          {/* Appearance & Currency */}
          <section
            id="settings-section-appearance"
            className="nb-card-3d nb-card-enter nb-stagger-2 space-y-4 rounded-lg bg-white p-4 shadow-[0_2px_14px_-6px_rgba(17,17,19,0.06)] dark:bg-[#16161A] dark:shadow-none sm:p-5"
          >
            <h2 className="text-[13px] font-semibold tracking-tight text-[#111113] dark:text-[#F4F4F5]">
              Apparence &amp; devise
            </h2>

            {/* Theme Switcher */}
            <div>
              <span className="mb-1.5 block text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
                Thème d’affichage
              </span>
              <div className="grid grid-cols-2 gap-1 rounded-md bg-[#F2F2F5] p-1 dark:bg-[#1B1B20]">
                <button
                  type="button"
                  onClick={() => onChangeTheme('light')}
                  className={`flex h-11 items-center justify-center gap-2 whitespace-nowrap rounded text-[12px] font-medium transition-all ${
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
                  className={`flex h-11 items-center justify-center gap-2 whitespace-nowrap rounded text-[12px] font-medium transition-all ${
                    theme === 'dark'
                      ? 'bg-white text-[#111113] shadow-[0_1px_2px_rgba(0,0,0,0.06)] dark:bg-[#2A2A32] dark:text-[#F4F4F5]'
                      : 'text-[#6E6E77] hover:text-[#111113] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]'
                  }`}
                >
                  <Moon className="h-4 w-4 shrink-0" />
                  <span>Sombre</span>
                </button>
              </div>
            </div>

            {/* Accent Color Swatch Selector */}
            {onChangeAccent && (
              <div>
                <span className="mb-1.5 block text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
                  Couleur d’accentuation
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
                        className={`flex min-h-[54px] flex-col items-center justify-center gap-1.5 rounded-md px-1.5 py-2 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111113] dark:focus-visible:ring-[#F4F4F5] ${
                          selected
                            ? 'bg-[#F8F8FA] shadow-[0_1px_4px_rgba(0,0,0,0.08)] ring-1 ring-[#111113]/15 dark:bg-[#25252D] dark:ring-white/25'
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
                                color:
                                  theme === 'dark' && item.id === 'mono' ? '#0C0C0E' : '#FFFFFF',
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

            {/* Currency */}
            <div>
              <label
                htmlFor="settings-currency"
                className="mb-1.5 block text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]"
              >
                Devise principale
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
          </section>

          {/* Security · Local PIN Lock */}
          <section
            id="settings-section-security"
            className="nb-card-3d nb-card-enter nb-stagger-3 space-y-3 rounded-lg bg-white p-4 shadow-[0_2px_14px_-6px_rgba(17,17,19,0.06)] dark:bg-[#16161A] dark:shadow-none sm:p-5"
          >
            <h2 className="text-[13px] font-semibold tracking-tight text-[#111113] dark:text-[#F4F4F5]">
              Sécurité locale
            </h2>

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
                    {pinConfig
                      ? 'Protège l’ouverture de l’application'
                      : 'Ajoutez un code PIN (4–6 chiffres)'}
                  </div>
                </div>
                {pinConfig ? (
                  <div className="flex shrink-0 items-center gap-1.5">
                    {onLockNow && (
                      <button
                        type="button"
                        onClick={onLockNow}
                        className="h-9 whitespace-nowrap rounded bg-white px-2.5 text-[11px] font-semibold text-[#111113] transition-colors hover:bg-[#E7E7EC] dark:bg-[#2A2A33] dark:text-[#F4F4F5]"
                      >
                        Verrouiller
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setPinMode('change');
                        setPinCurrent('');
                        setPinInput('');
                        setPinConfirm('');
                        setPinError('');
                      }}
                      className="h-9 whitespace-nowrap rounded bg-white px-2.5 text-[11px] font-semibold text-[#111113] transition-colors hover:bg-[#E7E7EC] dark:bg-[#2A2A33] dark:text-[#F4F4F5]"
                    >
                      Modifier
                    </button>
                    {biometricConfig && (
                      <button
                        type="button"
                        onClick={() => {
                          setPinMode('disable');
                          setPinInput('');
                          setPinError('');
                        }}
                        className="h-9 whitespace-nowrap rounded bg-[#FFF1F2] px-2.5 text-[11px] font-semibold text-[#E11D48] dark:bg-[#4C0519]/40 dark:text-[#FB7185]"
                      >
                        Retirer
                      </button>
                    )}
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setPinMode('setup');
                      setPinCurrent('');
                      setPinInput('');
                      setPinConfirm('');
                      setPinError('');
                    }}
                    className="nb-btn-accent h-9 shrink-0 whitespace-nowrap rounded px-3.5 text-[11px] font-semibold transition-colors"
                  >
                    Activer
                  </button>
                )}
              </div>
            )}

            {(pinMode === 'setup' || pinMode === 'change') && (
              <div className="space-y-2.5 rounded-md bg-[#F2F2F5] p-3.5 dark:bg-[#1F1F26]">
                <div className="text-[11px] font-semibold text-[#111113] dark:text-[#F4F4F5]">
                  {pinMode === 'change'
                    ? 'Modifier votre code PIN (4 à 6 chiffres)'
                    : 'Créer un code PIN (4 à 6 chiffres)'}
                </div>
                {pinMode === 'change' && (
                  <input
                    type="password"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    maxLength={6}
                    placeholder="Code PIN actuel"
                    value={pinCurrent}
                    onChange={(e) => {
                      setPinCurrent(e.target.value.replace(/\D/g, ''));
                      setPinError('');
                    }}
                    className="h-11 w-full rounded bg-white px-3 font-mono text-[12.5px] text-[#111113] placeholder:font-sans placeholder:text-[#8E8E96] focus:outline-none dark:bg-[#2A2A33] dark:text-[#F4F4F5]"
                    autoComplete="current-password"
                  />
                )}
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="password"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    maxLength={6}
                    placeholder={pinMode === 'change' ? 'Nouveau PIN' : 'Code PIN'}
                    value={pinInput}
                    onChange={(e) => {
                      setPinInput(e.target.value.replace(/\D/g, ''));
                      setPinError('');
                    }}
                    className="h-11 w-full rounded bg-white px-3 font-mono text-[12.5px] text-[#111113] placeholder:font-sans placeholder:text-[#8E8E96] focus:outline-none dark:bg-[#2A2A33] dark:text-[#F4F4F5]"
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
                    className="h-11 w-full rounded bg-white px-3 font-mono text-[12.5px] text-[#111113] placeholder:font-sans placeholder:text-[#8E8E96] focus:outline-none dark:bg-[#2A2A33] dark:text-[#F4F4F5]"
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
                    className="h-10 whitespace-nowrap rounded bg-white px-3.5 text-[11px] font-medium text-[#3F3F46] dark:bg-[#2A2A33] dark:text-[#E4E4E7]"
                  >
                    Annuler
                  </button>
                  <button
                    type="button"
                    disabled={pinBusy}
                    onClick={() => void handleSavePin()}
                    className="nb-btn-accent h-10 whitespace-nowrap rounded px-4 text-[11px] font-semibold disabled:opacity-50"
                  >
                    Enregistrer
                  </button>
                </div>
              </div>
            )}

            {pinMode === 'disable' && (
              <div className="space-y-2.5 rounded-md bg-[#F2F2F5] p-3.5 dark:bg-[#1F1F26]">
                <div className="text-[11px] font-semibold text-[#111113] dark:text-[#F4F4F5]">
                  Confirmez le code actuel pour retirer le PIN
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
                  className="h-11 w-full rounded bg-white px-3 font-mono text-[12.5px] text-[#111113] placeholder:font-sans placeholder:text-[#8E8E96] focus:outline-none dark:bg-[#2A2A33] dark:text-[#F4F4F5]"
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
                    className="h-10 whitespace-nowrap rounded bg-white px-3.5 text-[11px] font-medium text-[#3F3F46] dark:bg-[#2A2A33] dark:text-[#E4E4E7]"
                  >
                    Annuler
                  </button>
                  <button
                    type="button"
                    disabled={pinBusy}
                    onClick={() => void handleDisablePin()}
                    className="h-10 whitespace-nowrap rounded bg-[#E11D48] px-4 text-[11px] font-semibold text-white disabled:opacity-50"
                  >
                    Retirer
                  </button>
                </div>
              </div>
            )}

            {/* Biometric Unlock Card */}
            {pinMode === 'idle' && (
              <div className="space-y-2 rounded-md bg-[#F2F2F5] p-3 dark:bg-[#1F1F26]">
                <div className="flex items-center gap-3">
                  <div
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded ${
                      biometricConfig
                        ? 'bg-[#E7F4ED] text-[#047857] dark:bg-[#13221C] dark:text-[#34D399]'
                        : 'bg-white text-[#52525B] dark:bg-[#2A2A33] dark:text-[#A1A1AA]'
                    }`}
                  >
                    <Fingerprint className="h-4 w-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate whitespace-nowrap text-[12px] font-semibold text-[#111113] dark:text-[#F4F4F5]">
                      {biometricConfig ? 'Biométrie active' : 'Déverrouillage biométrique'}
                    </div>
                    <div className="truncate text-[11px] text-[#6E6E77] dark:text-[#A1A1AA]">
                      {biometricConfig
                        ? 'Face ID, Touch ID ou empreinte digitale'
                        : biometricSupport === null
                          ? 'Vérification du capteur…'
                          : biometricSupport.supported
                            ? 'Face ID, Touch ID ou empreinte digitale'
                            : biometricSupport.reason || 'Non disponible sur cet appareil'}
                    </div>
                  </div>
                  {biometricConfig ? (
                    <div className="flex shrink-0 items-center gap-1.5">
                      {!pinConfig && onLockNow && (
                        <button
                          type="button"
                          onClick={onLockNow}
                          className="h-9 whitespace-nowrap rounded bg-white px-2.5 text-[11px] font-semibold text-[#111113] transition-colors hover:bg-[#E7E7EC] dark:bg-[#2A2A33] dark:text-[#F4F4F5]"
                        >
                          Verrouiller
                        </button>
                      )}
                      {pinConfig && (
                        <button
                          type="button"
                          onClick={handleDisableBiometric}
                          className="h-9 shrink-0 whitespace-nowrap rounded bg-[#FFF1F2] px-2.5 text-[11px] font-semibold text-[#E11D48] dark:bg-[#4C0519]/40 dark:text-[#FB7185]"
                        >
                          Retirer
                        </button>
                      )}
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={biometricBusy || !biometricSupport?.supported}
                      onClick={() => void handleEnableBiometric()}
                      className="nb-btn-accent h-9 shrink-0 whitespace-nowrap rounded px-3.5 text-[11px] font-semibold transition-colors disabled:opacity-40"
                    >
                      {biometricBusy ? 'Activation…' : 'Activer'}
                    </button>
                  )}
                </div>
                {biometricError && (
                  <div
                    role="alert"
                    className="text-[11px] font-medium text-[#E11D48] dark:text-[#FB7185]"
                  >
                    {biometricError}
                  </div>
                )}
              </div>
            )}

            {pinMode === 'idle' && !(pinConfig && biometricConfig) && (
              <p className="px-0.5 text-[11px] text-[#6E6E77] dark:text-[#A1A1AA]">
                Protection requise : conservez au moins un code PIN ou la biométrie active pour sécuriser l’accès.
              </p>
            )}

            {(pinConfig || biometricConfig) && pinMode === 'idle' && securityPrefs && onChangeSecurityPrefs && (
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
          </section>

          {/* App Updates */}
          {appUpdates && (
            <section className="nb-card-3d nb-card-enter nb-stagger-4 space-y-3 rounded-lg bg-white p-4 shadow-[0_2px_14px_-6px_rgba(17,17,19,0.06)] dark:bg-[#16161A] dark:shadow-none sm:p-5">
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="text-[13px] font-semibold tracking-tight text-[#111113] dark:text-[#F4F4F5]">
                  Mises à jour
                </h2>
                <span className="font-mono text-[10.5px] text-[#8E8E96] tabular-nums dark:text-[#71717A]">
                  v{appUpdates.localInfo.version} · API {appUpdates.apiVersion}
                </span>
              </div>

              <div className="space-y-2.5 rounded-md bg-[#F2F2F5] p-3 dark:bg-[#1F1F26]">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="truncate whitespace-nowrap text-[12px] font-semibold text-[#111113] dark:text-[#F4F4F5]">
                      {appUpdates.status === 'checking'
                        ? 'Recherche de nouveautés…'
                        : appUpdates.updateAvailable
                          ? `Nouvelle version (${appUpdates.remoteInfo ? `v${appUpdates.remoteInfo.version}` : 'prête'})`
                          : appUpdates.status === 'up_to_date'
                            ? 'Votre application est à jour'
                            : appUpdates.status === 'offline'
                              ? 'Hors-ligne · Recherche en pause'
                              : appUpdates.status === 'unconfigured'
                                ? 'Service de mise à jour non relié'
                                : 'Application prête'}
                    </div>
                    <div className="mt-0.5 truncate whitespace-nowrap text-[10.5px] text-[#6E6E77] tabular-nums dark:text-[#A1A1AA]">
                      {appUpdates.lastCheckedAt
                        ? `Dernier contrôle : ${new Date(appUpdates.lastCheckedAt).toLocaleTimeString('fr-FR', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}`
                        : appUpdates.effectiveServerOrigin
                          ? appUpdates.effectiveServerOrigin.replace(/^https?:\/\//, '')
                          : 'Vérification automatique régulière'}
                    </div>
                  </div>

                  {appUpdates.updateAvailable && !appUpdates.isNative ? (
                    <button
                      type="button"
                      disabled={appUpdates.isApplying}
                      onClick={() => void appUpdates.applyUpdate()}
                      className="nb-btn-accent inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded px-3 text-[11px] font-semibold transition-colors disabled:opacity-50"
                    >
                      <RefreshCw
                        className={`h-3.5 w-3.5 shrink-0 ${appUpdates.isApplying ? 'animate-spin' : ''}`}
                      />
                      <span>{appUpdates.isApplying ? 'Mise à jour…' : 'Installer'}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={appUpdates.status === 'checking'}
                      onClick={() => void appUpdates.checkForUpdates(true)}
                      className="inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded bg-white px-3 text-[11px] font-semibold text-[#111113] transition-colors hover:bg-[#E7E7EC] disabled:opacity-50 dark:bg-[#2A2A33] dark:text-[#F4F4F5] dark:hover:bg-[#34343F]"
                    >
                      <RefreshCw
                        className={`h-3.5 w-3.5 shrink-0 ${
                          appUpdates.status === 'checking' ? 'animate-spin' : ''
                        }`}
                      />
                      <span>Vérifier</span>
                    </button>
                  )}
                </div>

                {!appUpdates.isNative && (
                  <div className="flex items-center justify-between gap-3 pt-0.5">
                    <div className="min-w-0">
                      <span className="block text-[11px] font-medium text-[#27272A] dark:text-[#E4E4E7]">
                        Mise à jour automatique
                      </span>
                      <span className="block text-[10px] text-[#6E6E77] dark:text-[#A1A1AA]">
                        Installer dès qu’une amélioration est disponible
                      </span>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={appUpdates.autoUpdate}
                      onClick={() => appUpdates.setAutoUpdate(!appUpdates.autoUpdate)}
                      className={`relative flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition-colors ${
                        appUpdates.autoUpdate
                          ? 'nb-fill-accent'
                          : 'bg-[#D4D4D8] dark:bg-[#2E2E38]'
                      }`}
                    >
                      <span
                        className={`h-5 w-5 rounded-full bg-white shadow-sm transition-transform duration-150 ${
                          appUpdates.autoUpdate ? 'translate-x-5' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>
                )}

                {appUpdates.isNative || !appUpdates.effectiveServerOrigin || showServerUrlForm ? (
                  <div className="space-y-1.5 pt-1">
                    <label
                      htmlFor="settings-vercel-url"
                      className="block text-[10.5px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]"
                    >
                      Adresse du service de mise à jour
                    </label>
                    <div className="flex gap-1.5">
                      <input
                        id="settings-vercel-url"
                        type="url"
                        inputMode="url"
                        placeholder="https://nbudgets.vercel.app"
                        value={serverUrlDraft}
                        onChange={(e) => {
                          setServerUrlDraft(e.target.value);
                          setServerUrlFeedback('');
                        }}
                        className="h-10 min-w-0 flex-1 rounded bg-white px-2.5 text-[11.5px] text-[#111113] placeholder:text-[#8E8E96] focus:outline-none dark:bg-[#2A2A33] dark:text-[#F4F4F5]"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const ok = appUpdates.saveServerUrl(serverUrlDraft);
                          if (!ok) {
                            setServerUrlFeedback('Entrez une adresse web sécurisée valide.');
                            return;
                          }
                          setServerUrlFeedback('Enregistré.');
                          void appUpdates.checkForUpdates(true);
                        }}
                        className="nb-btn-accent h-10 shrink-0 whitespace-nowrap rounded px-3.5 text-[11px] font-semibold"
                      >
                        Relier
                      </button>
                    </div>
                    {serverUrlFeedback && (
                      <div className="text-[10.5px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
                        {serverUrlFeedback}
                      </div>
                    )}
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setServerUrlDraft(
                        appUpdates.customServerUrl || appUpdates.effectiveServerOrigin || ''
                      );
                      setShowServerUrlForm(true);
                    }}
                    className="text-[10.5px] font-medium text-[#6E6E77] underline-offset-2 hover:underline dark:text-[#A1A1AA]"
                  >
                    Modifier l’adresse de mise à jour
                  </button>
                )}

                {appUpdates.releaseNotes && appUpdates.releaseNotes.length > 0 && (
                  <div className="border-t border-black/[0.06] pt-2 dark:border-white/[0.07]">
                    <div className="text-[10.5px] font-semibold text-[#52525B] dark:text-[#D4D4D8]">
                      Nouveautés v{appUpdates.localInfo.version}
                    </div>
                    <ul className="mt-1 space-y-0.5 text-[10.5px] text-[#6E6E77] dark:text-[#A1A1AA]">
                      {appUpdates.releaseNotes.map((note) => (
                        <li key={note}>· {note}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </section>
          )}
        </div>

        {/* Right Column: Local Storage, Backup & Export, Shortcuts, Reset */}
        <div className="space-y-4">
          {/* Local Storage & PWA */}
          <section
            id="settings-section-data"
            className="nb-card-3d nb-card-enter nb-stagger-1 space-y-3 rounded-lg bg-white p-4 shadow-[0_2px_14px_-6px_rgba(17,17,19,0.06)] dark:bg-[#16161A] dark:shadow-none sm:p-5"
          >
            <h2 className="text-[13px] font-semibold tracking-tight text-[#111113] dark:text-[#F4F4F5]">
              Stockage &amp; application
            </h2>

            <div className="flex items-center gap-3 rounded-md bg-[#E7F4ED] p-3.5 dark:bg-[#13221C]">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded bg-[#D1EAD9] text-[#047857] dark:bg-[#1D352B] dark:text-[#34D399]">
                <Database className="h-4 w-4" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="truncate whitespace-nowrap text-[12px] font-semibold text-[#111113] dark:text-[#F4F4F5]">
                  Données enregistrées sur cet appareil
                </div>
                <div className="mt-0.5 truncate whitespace-nowrap text-[11px] text-[#6E6E77] tabular-nums dark:text-[#A1A1AA]">
                  {storageEngine === 'indexeddb' ? 'Espace privé de l’appareil' : 'Mémoire de l’appareil'} · {expenseCount}{' '}
                  {expenseCount > 1 ? 'opérations' : 'opération'}
                </div>
              </div>
            </div>

            <PWAInstallButton variant="card" />

            <button
              type="button"
              onClick={() => {
                setAndroidFeedback('');
                setAndroidInfoOpen(true);
              }}
              className="flex min-h-[58px] w-full items-center gap-3 rounded-md bg-[#F2F2F5] p-3 text-left transition-colors hover:bg-[#E7E7EC] dark:bg-[#1F1F26] dark:hover:bg-[#272730]"
            >
              <NBudgetLogo size={36} className="shrink-0" />
              <div className="min-w-0 flex-1">
                <div className="truncate whitespace-nowrap text-[12px] font-semibold text-[#111113] dark:text-[#F4F4F5]">
                  {ANDROID_APP_IDENTITY.name} · Fiche Android
                </div>
                <div className="mt-0.5 truncate whitespace-nowrap text-[11px] text-[#6E6E77] tabular-nums dark:text-[#A1A1AA]">
                  Version {ANDROID_APP_IDENTITY.version} (Build {ANDROID_APP_IDENTITY.versionCode}) · Autorisations &amp; capacités
                </div>
              </div>
              <Smartphone className="h-4 w-4 shrink-0 text-[#6E6E77] dark:text-[#A1A1AA]" />
            </button>

            {onOpenReport && (
              <button
                type="button"
                onClick={onOpenReport}
                className="flex min-h-[56px] w-full items-center gap-3 rounded-md bg-[#F6EFE6] p-3 text-left transition-colors hover:bg-[#EDE2D4] dark:bg-[#221D17] dark:hover:bg-[#2B241D]"
              >
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded bg-[#EADBC7] text-[#92400E] dark:bg-[#33291E] dark:text-[#FCD34D]">
                  <FileText className="h-4 w-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate whitespace-nowrap text-[12px] font-semibold text-[#111113] dark:text-[#F4F4F5]">
                    Facture &amp; rapport annuel
                  </div>
                  <div className="truncate whitespace-nowrap text-[11px] text-[#6E6E77] dark:text-[#A1A1AA]">
                    Factures A4 PDF, aperçus imprimables et tableur
                  </div>
                </div>
              </button>
            )}
          </section>

          {/* Backups & Export */}
          <section className="nb-card-3d nb-card-enter nb-stagger-2 space-y-3 rounded-lg bg-white p-4 shadow-[0_2px_14px_-6px_rgba(17,17,19,0.06)] dark:bg-[#16161A] dark:shadow-none sm:p-5">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="text-[13px] font-semibold tracking-tight text-[#111113] dark:text-[#F4F4F5]">
                Données &amp; sauvegardes
              </h2>
              {!backupTimestamp ? (
                <span className="text-[10.5px] text-[#8E8E96] dark:text-[#71717A]">
                  Aucune sauvegarde
                </span>
              ) : (
                <span className="text-[10.5px] text-[#8E8E96] tabular-nums dark:text-[#71717A]">
                  Sauv. le {new Date(backupTimestamp).toLocaleDateString('fr-FR')}
                </span>
              )}
            </div>

            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={onExportJson}
                disabled={expenseCount === 0}
                className="flex min-h-[64px] flex-col items-center justify-center gap-1.5 rounded-md bg-[#F2F2F5] px-2 text-[#111113] transition-colors hover:bg-[#E7E7EC] disabled:cursor-not-allowed disabled:opacity-40 dark:bg-[#1F1F26] dark:text-[#F4F4F5] dark:hover:bg-[#272730]"
              >
                <FileJson className="h-4 w-4 shrink-0" />
                <span className="whitespace-nowrap text-[10.5px] font-medium">Sauvegarder</span>
              </button>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex min-h-[64px] flex-col items-center justify-center gap-1.5 rounded-md bg-[#F2F2F5] px-2 text-[#111113] transition-colors hover:bg-[#E7E7EC] dark:bg-[#1F1F26] dark:text-[#F4F4F5] dark:hover:bg-[#272730]"
              >
                <Upload className="h-4 w-4 shrink-0" />
                <span className="whitespace-nowrap text-[10.5px] font-medium">Restaurer</span>
              </button>

              <button
                type="button"
                onClick={onExportCsv}
                disabled={expenseCount === 0}
                className="flex min-h-[64px] flex-col items-center justify-center gap-1.5 rounded-md bg-[#F2F2F5] px-2 text-[#111113] transition-colors hover:bg-[#E7E7EC] disabled:cursor-not-allowed disabled:opacity-40 dark:bg-[#1F1F26] dark:text-[#F4F4F5] dark:hover:bg-[#272730]"
              >
                <Download className="h-4 w-4 shrink-0" />
                <span className="whitespace-nowrap text-[10.5px] font-medium">Tableur</span>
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
          </section>

          {/* Share, Legal & Onboarding */}
          <section className="nb-card-3d nb-card-enter nb-stagger-3 space-y-2.5 rounded-lg bg-white p-4 shadow-[0_2px_14px_-6px_rgba(17,17,19,0.06)] dark:bg-[#16161A] dark:shadow-none sm:p-5">
            <h2 className="text-[13px] font-semibold tracking-tight text-[#111113] dark:text-[#F4F4F5]">
              Découvrir &amp; mentions
            </h2>

            {onOpenShare && (
              <button
                type="button"
                onClick={onOpenShare}
                className="nb-bg-accent-soft flex min-h-[54px] w-full items-center gap-3 rounded-md p-3 text-left transition-opacity hover:opacity-90"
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

            {onOpenLegal && (
              <button
                type="button"
                onClick={onOpenLegal}
                className="flex min-h-[50px] w-full items-center gap-3 rounded-md bg-[#F2F2F5] p-3 text-left transition-colors hover:bg-[#E7E7EC] dark:bg-[#1F1F26] dark:hover:bg-[#272730]"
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

            {(onOpenOnboarding || onReplaySplash) && (
              <div className="grid grid-cols-2 gap-2 pt-0.5">
                {onOpenOnboarding && (
                  <button
                    type="button"
                    onClick={onOpenOnboarding}
                    className="flex h-11 items-center justify-center gap-1.5 whitespace-nowrap rounded-md bg-[#E7F4ED] px-3 text-[11px] font-medium text-[#047857] transition-colors hover:bg-[#D5ECDF] dark:bg-[#13221C] dark:text-[#6EE7B7] dark:hover:bg-[#1B3027]"
                  >
                    <Compass className="h-3.5 w-3.5 shrink-0" />
                    <span>Présentation</span>
                  </button>
                )}
                {onReplaySplash && (
                  <button
                    type="button"
                    onClick={onReplaySplash}
                    className="flex h-11 items-center justify-center gap-1.5 whitespace-nowrap rounded-md bg-[#F2F2F5] px-3 text-[11px] font-medium text-[#3F3F46] transition-colors hover:bg-[#E7E7EC] dark:bg-[#1F1F26] dark:text-[#E4E4E7] dark:hover:bg-[#272730]"
                  >
                    <Play className="h-3.5 w-3.5 shrink-0" />
                    <span>Écran d’accueil</span>
                  </button>
                )}
              </div>
            )}
          </section>

          {/* Reset Section */}
          <section className="nb-card-enter nb-stagger-4 rounded-lg bg-white p-4 shadow-[0_2px_14px_-6px_rgba(17,17,19,0.06)] dark:bg-[#16161A] dark:shadow-none sm:p-5">
            {confirmClear ? (
              <div className="flex items-center justify-between gap-2 rounded-md bg-[#FFF1F2] px-3.5 py-2.5 dark:bg-[#4C0519]/40">
                <span className="whitespace-nowrap text-[11.5px] font-medium text-[#BE123C] dark:text-[#FDA4AF]">
                  Tout effacer ({expenseCount}) ?
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setConfirmClear(false)}
                    className="h-10 whitespace-nowrap rounded bg-white px-3.5 text-xs font-medium text-[#3F3F46] dark:bg-[#222228] dark:text-[#E4E4E7]"
                  >
                    Non
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onClearAll();
                      setConfirmClear(false);
                    }}
                    className="h-10 whitespace-nowrap rounded bg-[#E11D48] px-3.5 text-xs font-semibold text-white"
                  >
                    Oui
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                disabled={expenseCount === 0}
                onClick={() => setConfirmClear(true)}
                className="flex h-11 w-full items-center justify-center gap-2 whitespace-nowrap rounded-md bg-[#FFF1F2] px-3 text-[11.5px] font-semibold text-[#E11D48] transition-colors hover:bg-[#FFE4E6] disabled:cursor-not-allowed disabled:opacity-40 dark:bg-[#4C0519]/30 dark:text-[#FB7185] dark:hover:bg-[#4C0519]/45"
              >
                <Trash2 className="h-4 w-4 shrink-0" />
                <span>Effacer toutes les opérations locales</span>
              </button>
            )}
          </section>
        </div>
      </div>

      <BottomSheetModal
        open={androidInfoOpen}
        onClose={() => setAndroidInfoOpen(false)}
        title="Informations sur l’application"
      >
        <div className="space-y-3">
          {androidFeedback && (
            <div
              role="status"
              className="rounded-md bg-[#E7F4ED] px-3 py-2 text-[11.5px] font-medium text-[#047857] dark:bg-[#13221C] dark:text-[#6EE7B7]"
            >
              {androidFeedback}
            </div>
          )}
          <AndroidAppInfoPanel onPermissionFeedback={(msg) => setAndroidFeedback(msg)} />
        </div>
      </BottomSheetModal>
    </div>
  );
}
