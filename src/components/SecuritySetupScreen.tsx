import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, Check, Delete, Fingerprint, Lock, ShieldCheck } from 'lucide-react';
import {
  BiometricLockConfig,
  BiometricSupportStatus,
  checkBiometricSupport,
  enrollBiometric,
} from '../utils/biometric';
import { PinLockConfig, isValidPinFormat, savePinLock } from '../utils/security';
import { ANDROID_APP_IDENTITY } from '../utils/androidAppSpec';
import { NBudgetLogo } from './NBudgetLogo';

interface SecuritySetupScreenProps {
  onPinConfigured: (config: PinLockConfig) => void;
  onBiometricConfigured: (config: BiometricLockConfig) => void;
}

const KEYPAD_ROWS = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
];

export function SecuritySetupScreen({
  onPinConfigured,
  onBiometricConfigured,
}: SecuritySetupScreenProps) {
  const [method, setMethod] = useState<'pin' | 'biometric'>('pin');
  const [pinStep, setPinStep] = useState<'create' | 'confirm'>('create');
  const [pinDraft, setPinDraft] = useState('');
  const [confirmDraft, setConfirmDraft] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const [biometricSupport, setBiometricSupport] = useState<BiometricSupportStatus | null>(null);

  useEffect(() => {
    let mounted = true;
    void checkBiometricSupport().then((status) => {
      if (mounted) setBiometricSupport(status);
    });
    return () => {
      mounted = false;
    };
  }, []);

  const currentValue = pinStep === 'create' ? pinDraft : confirmDraft;
  const targetDotsCount = pinStep === 'confirm' ? pinDraft.length : 6;

  const commitPin = useCallback(
    async (candidatePin: string) => {
      if (!isValidPinFormat(candidatePin)) {
        setError('Le code PIN doit contenir entre 4 et 6 chiffres.');
        return;
      }
      setBusy(true);
      setError('');
      try {
        const saved = await savePinLock(candidatePin);
        setPinDraft('');
        setConfirmDraft('');
        onPinConfigured(saved);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Impossible d’enregistrer le code PIN.');
      } finally {
        setBusy(false);
      }
    },
    [onPinConfigured]
  );

  const handleContinueToConfirm = useCallback(() => {
    if (busy || pinStep !== 'create') return;
    if (!isValidPinFormat(pinDraft)) {
      setError('Saisissez au moins 4 chiffres (max. 6).');
      return;
    }
    setError('');
    setConfirmDraft('');
    setPinStep('confirm');
  }, [busy, pinDraft, pinStep]);

  const handleDigit = useCallback(
    (digit: string) => {
      if (busy || method !== 'pin') return;
      setError('');

      if (pinStep === 'create') {
        if (pinDraft.length >= 6) return;
        const next = pinDraft + digit;
        setPinDraft(next);
        if (next.length === 6) {
          setConfirmDraft('');
          setPinStep('confirm');
        }
        return;
      }

      if (confirmDraft.length >= pinDraft.length) return;
      const nextConfirm = confirmDraft + digit;
      setConfirmDraft(nextConfirm);
      if (nextConfirm.length === pinDraft.length) {
        if (nextConfirm === pinDraft) {
          void commitPin(nextConfirm);
        } else {
          setConfirmDraft('');
          setError('Les deux codes ne correspondent pas. Réessayez.');
        }
      }
    },
    [busy, commitPin, confirmDraft, method, pinDraft, pinStep]
  );

  const handleBackspace = useCallback(() => {
    if (busy || method !== 'pin') return;
    setError('');
    if (pinStep === 'create') {
      setPinDraft((prev) => prev.slice(0, -1));
    } else {
      setConfirmDraft((prev) => prev.slice(0, -1));
    }
  }, [busy, method, pinStep]);

  useEffect(() => {
    if (method !== 'pin') return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (/^\d$/.test(event.key)) {
        event.preventDefault();
        handleDigit(event.key);
      } else if (event.key === 'Backspace') {
        event.preventDefault();
        handleBackspace();
      } else if (event.key === 'Enter' && pinStep === 'create' && pinDraft.length >= 4) {
        event.preventDefault();
        handleContinueToConfirm();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleBackspace, handleContinueToConfirm, handleDigit, method, pinDraft.length, pinStep]);

  const handleEnrollBiometric = async () => {
    setError('');
    setBusy(true);
    try {
      const config = await enrollBiometric();
      onBiometricConfigured(config);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Impossible d’activer la biométrie sur cet appareil.'
      );
    } finally {
      setBusy(false);
    }
  };

  const switchMethod = (next: 'pin' | 'biometric') => {
    if (busy) return;
    setMethod(next);
    setError('');
  };

  return (
    <div
      className="fixed inset-0 z-[90] flex flex-col items-center justify-center overflow-y-auto bg-[#F2F2F5] pl-[calc(1.25rem+env(safe-area-inset-left))] pr-[calc(1.25rem+env(safe-area-inset-right))] pt-[calc(1.5rem+env(safe-area-inset-top))] pb-[calc(1.5rem+env(safe-area-inset-bottom))] dark:bg-[#0C0C0E]"
      role="dialog"
      aria-modal="true"
      aria-label="Configurer la sécurité d’accès à N Budget"
    >
      <div className="flex w-full max-w-[340px] flex-col items-center text-center">
        <NBudgetLogo
          size={48}
          className="mb-3 shadow-[0_12px_28px_-10px_rgba(17,17,19,0.4)]"
        />
        <div className="mb-2.5 flex flex-col items-center leading-tight">
          <span className="text-[13.5px] font-bold tracking-[-0.02em] text-[#111113] dark:text-[#F4F4F5]">
            {ANDROID_APP_IDENTITY.name}
          </span>
          <span className="mt-0.5 text-[10.5px] font-medium text-[#8E8E96] tabular-nums dark:text-[#71717A]">
            Version {ANDROID_APP_IDENTITY.version}
          </span>
        </div>

        <div className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
          <ShieldCheck className="nb-text-accent h-3.5 w-3.5 shrink-0" />
          <span>Accès sécurisé requis</span>
        </div>

        <h1 className="mt-1 text-balance text-[19px] font-bold tracking-[-0.03em] text-[#111113] dark:text-[#F4F4F5]">
          Protégez votre budget
        </h1>
        <p className="mt-1 text-[11.5px] leading-relaxed text-[#6E6E77] dark:text-[#A1A1AA]">
          Choisissez votre code PIN ou la biométrie avant d’ouvrir l’application.
        </p>

        {/* Choice Selector: PIN vs Biometrics */}
        <div
          role="tablist"
          aria-label="Méthode de verrouillage"
          className="mt-4 grid w-full grid-cols-2 gap-1 rounded-md bg-[#E5E5EC] p-1 dark:bg-[#19191F]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={method === 'pin'}
            onClick={() => switchMethod('pin')}
            className={`flex h-10 items-center justify-center gap-1.5 whitespace-nowrap rounded text-[12px] font-semibold transition-all ${
              method === 'pin'
                ? 'bg-white text-[#111113] shadow-[0_1px_3px_rgba(0,0,0,0.08)] dark:bg-[#2A2A33] dark:text-[#F4F4F5]'
                : 'text-[#6E6E77] hover:text-[#111113] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]'
            }`}
          >
            <Lock className="h-3.5 w-3.5 shrink-0" />
            <span>Code PIN</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={method === 'biometric'}
            onClick={() => switchMethod('biometric')}
            className={`flex h-10 items-center justify-center gap-1.5 whitespace-nowrap rounded text-[12px] font-semibold transition-all ${
              method === 'biometric'
                ? 'bg-white text-[#111113] shadow-[0_1px_3px_rgba(0,0,0,0.08)] dark:bg-[#2A2A33] dark:text-[#F4F4F5]'
                : 'text-[#6E6E77] hover:text-[#111113] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]'
            }`}
          >
            <Fingerprint className="h-3.5 w-3.5 shrink-0" />
            <span>Biométrie</span>
          </button>
        </div>

        {method === 'pin' ? (
          <div className="mt-4 w-full">
            <div className="flex items-center justify-center gap-2 text-[12px] font-semibold text-[#111113] dark:text-[#F4F4F5]">
              {pinStep === 'confirm' && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setPinStep('create');
                    setPinDraft('');
                    setConfirmDraft('');
                    setError('');
                  }}
                  aria-label="Modifier le code saisi"
                  className="flex h-7 w-7 items-center justify-center rounded text-[#6E6E77] hover:bg-black/5 hover:text-[#111113] dark:text-[#A1A1AA] dark:hover:bg-white/10 dark:hover:text-[#F4F4F5]"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                </button>
              )}
              <span>
                {pinStep === 'create'
                  ? 'Créez votre code PIN (4 à 6 chiffres)'
                  : `Confirmez votre code (${pinDraft.length} chiffres)`}
              </span>
            </div>

            <div
              className="mt-4 flex items-center justify-center gap-2.5"
              aria-label={`${currentValue.length} chiffres saisis`}
            >
              {Array.from({ length: targetDotsCount }).map((_, index) => {
                const filled = index < currentValue.length;
                const optionalSlot = pinStep === 'create' && index >= 4;
                return (
                  <span
                    key={index}
                    className={`h-3.5 w-3.5 rounded-full transition-all duration-150 ${
                      filled
                        ? 'nb-fill-accent scale-110'
                        : optionalSlot
                          ? 'border border-dashed border-[#C4C4CF] bg-transparent dark:border-[#3A3A46]'
                          : 'bg-[#D4D4DC] dark:bg-[#2A2A34]'
                    }`}
                  />
                );
              })}
            </div>

            <div className="mt-3 flex min-h-5 items-center justify-center px-1">
              {error ? (
                <span
                  role="alert"
                  className="text-[11px] font-medium leading-snug text-[#E11D48] dark:text-[#FB7185]"
                >
                  {error}
                </span>
              ) : (
                <span className="text-[11px] text-[#8E8E96] dark:text-[#71717A]">
                  {pinStep === 'create'
                    ? 'Stocké localement avec empreinte cryptographique'
                    : 'Saisissez à nouveau le même code pour valider'}
                </span>
              )}
            </div>

            {pinStep === 'create' && (
              <button
                type="button"
                disabled={busy || pinDraft.length < 4}
                onClick={handleContinueToConfirm}
                className="nb-btn-accent mt-3 flex h-11 w-full items-center justify-center gap-2 rounded-md px-4 text-[12.5px] font-semibold transition-opacity disabled:opacity-35"
              >
                <Check className="h-4 w-4 shrink-0" />
                <span className="whitespace-nowrap">
                  {pinDraft.length >= 4
                    ? `Valider (${pinDraft.length} chiffres)`
                    : 'Valider le code PIN'}
                </span>
              </button>
            )}

            <div className="mt-3.5 grid w-full grid-cols-3 gap-2.5">
              {KEYPAD_ROWS.flat().map((num) => (
                <button
                  key={num}
                  type="button"
                  disabled={busy}
                  onClick={() => handleDigit(num)}
                  className="flex h-[52px] items-center justify-center rounded-md bg-white font-mono text-[18px] font-semibold text-[#111113] shadow-[0_2px_10px_-6px_rgba(17,17,19,0.1)] transition-all hover:bg-[#FAFAFC] active:scale-[0.96] disabled:opacity-40 dark:bg-[#16161A] dark:text-[#F4F4F5] dark:shadow-none dark:hover:bg-[#1F1F27]"
                >
                  {num}
                </button>
              ))}

              <div aria-hidden="true" />

              <button
                type="button"
                disabled={busy}
                onClick={() => handleDigit('0')}
                className="flex h-[52px] items-center justify-center rounded-md bg-white font-mono text-[18px] font-semibold text-[#111113] shadow-[0_2px_10px_-6px_rgba(17,17,19,0.1)] transition-all hover:bg-[#FAFAFC] active:scale-[0.96] disabled:opacity-40 dark:bg-[#16161A] dark:text-[#F4F4F5] dark:shadow-none dark:hover:bg-[#1F1F27]"
              >
                0
              </button>

              <button
                type="button"
                aria-label="Effacer le dernier chiffre"
                disabled={busy || currentValue.length === 0}
                onClick={handleBackspace}
                className="flex h-[52px] items-center justify-center rounded-md bg-[#E7E7EE] text-[#3F3F46] transition-all hover:bg-[#DCDCE5] active:scale-[0.96] disabled:opacity-35 dark:bg-[#1E1E26] dark:text-[#D4D4D8] dark:hover:bg-[#272732]"
              >
                <Delete className="h-5 w-5" strokeWidth={1.9} />
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-5 w-full space-y-4 rounded-lg bg-white p-5 text-center shadow-[0_4px_20px_-10px_rgba(17,17,19,0.12)] dark:bg-[#16161A] dark:shadow-none">
            <div className="nb-bg-accent-soft nb-text-accent mx-auto flex h-14 w-14 items-center justify-center rounded-lg">
              <Fingerprint className="h-7 w-7" strokeWidth={1.8} />
            </div>

            <div className="space-y-1.5">
              <h2 className="text-[14px] font-bold text-[#111113] dark:text-[#F4F4F5]">
                Empreinte digitale ou Face ID
              </h2>
              <p className="text-[11.5px] leading-relaxed text-[#6E6E77] dark:text-[#A1A1AA]">
                {biometricSupport === null
                  ? 'Vérification du capteur de votre appareil…'
                  : biometricSupport.supported
                    ? 'Enregistrez le capteur biométrique de cet appareil pour ouvrir N Budget en un geste.'
                    : biometricSupport.reason ||
                      'Aucun capteur biométrique disponible dans cet environnement.'}
              </p>
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-md bg-[#FFF1F2] px-3 py-2 text-[11px] font-medium leading-snug text-[#E11D48] dark:bg-[#4C0519]/40 dark:text-[#FB7185]"
              >
                {error}
              </div>
            )}

            {biometricSupport?.supported ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleEnrollBiometric()}
                className="nb-btn-accent flex h-12 w-full items-center justify-center gap-2 rounded-md px-4 text-[13px] font-semibold transition-opacity disabled:opacity-45"
              >
                <Fingerprint className="h-4 w-4 shrink-0" />
                <span className="whitespace-nowrap">
                  {busy ? 'Enregistrement…' : 'Activer la biométrie'}
                </span>
              </button>
            ) : (
              <button
                type="button"
                disabled={biometricSupport === null}
                onClick={() => switchMethod('pin')}
                className="nb-btn-accent flex h-12 w-full items-center justify-center gap-2 rounded-md px-4 text-[13px] font-semibold transition-opacity disabled:opacity-45"
              >
                <Lock className="h-4 w-4 shrink-0" />
                <span className="whitespace-nowrap">Configurer un code PIN</span>
              </button>
            )}

            <button
              type="button"
              disabled={busy}
              onClick={() => switchMethod('pin')}
              className="inline-flex h-10 items-center justify-center text-[11.5px] font-medium text-[#6E6E77] transition-colors hover:text-[#111113] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]"
            >
              Ou utiliser un code PIN à 4–6 chiffres
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
