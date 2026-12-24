import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Delete, Fingerprint, Lock } from 'lucide-react';
import { BiometricLockConfig, verifyBiometric } from '../utils/biometric';
import {
  PinLockConfig,
  getRemainingLockoutSeconds,
  verifyPin,
} from '../utils/security';
import { ANDROID_APP_IDENTITY } from '../utils/androidAppSpec';
import { NBudgetLogo } from './NBudgetLogo';

interface LockScreenProps {
  config?: PinLockConfig | null;
  biometricConfig?: BiometricLockConfig | null;
  onUnlock: () => void;
  onResetApp?: () => Promise<void> | void;
}

const KEYPAD_ROWS = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
];

export function LockScreen({ config, biometricConfig, onUnlock, onResetApp }: LockScreenProps) {
  const [digits, setDigits] = useState('');
  const [error, setError] = useState('');
  const [checking, setChecking] = useState(false);
  const [biometricBusy, setBiometricBusy] = useState(false);
  const [showResetFlow, setShowResetFlow] = useState(false);
  const [confirmWord, setConfirmWord] = useState('');
  const [resetting, setResetting] = useState(false);
  const [lockoutSeconds, setLockoutSeconds] = useState<number>(() =>
    getRemainingLockoutSeconds()
  );

  useEffect(() => {
    if (lockoutSeconds <= 0) return;
    const timer = window.setInterval(() => {
      const remaining = getRemainingLockoutSeconds();
      setLockoutSeconds(remaining);
      if (remaining === 0) {
        setError('');
      }
    }, 500);
    return () => window.clearInterval(timer);
  }, [lockoutSeconds]);

  const submitPin = useCallback(
    async (value: string) => {
      if (!config) return;
      setChecking(true);
      try {
        const res = await verifyPin(value, config);
        if (res.ok) {
          onUnlock();
          return;
        }
        setDigits('');
        if (res.lockoutSeconds > 0) {
          setLockoutSeconds(res.lockoutSeconds);
          setError(`Trop d’essais. Patientez ${res.lockoutSeconds} s.`);
        } else {
          setError(
            `Code incorrect · ${res.attemptsLeft} ${res.attemptsLeft > 1 ? 'essais restants' : 'essai restant'}`
          );
        }
      } finally {
        setChecking(false);
      }
    },
    [config, onUnlock]
  );

  const handleBiometricUnlock = useCallback(async () => {
    if (!biometricConfig || biometricBusy || checking || lockoutSeconds > 0 || showResetFlow) {
      return;
    }
    setBiometricBusy(true);
    setError('');
    try {
      const res = await verifyBiometric(biometricConfig);
      if (res.ok) {
        onUnlock();
        return;
      }
      if (res.message) {
        setError(res.message);
      }
    } finally {
      setBiometricBusy(false);
    }
  }, [biometricBusy, biometricConfig, checking, lockoutSeconds, onUnlock, showResetFlow]);

  const handleDigit = useCallback(
    (d: string) => {
      if (!config || checking || biometricBusy || lockoutSeconds > 0 || showResetFlow) return;
      if (digits.length >= config.length) return;
      const next = digits + d;
      setDigits(next);
      setError('');
      if (next.length === config.length) {
        void submitPin(next);
      }
    },
    [biometricBusy, checking, config, digits, lockoutSeconds, showResetFlow, submitPin]
  );

  const handleBackspace = useCallback(() => {
    if (!config || checking || biometricBusy || lockoutSeconds > 0 || showResetFlow) return;
    setDigits((prev) => prev.slice(0, -1));
    setError('');
  }, [biometricBusy, checking, config, lockoutSeconds, showResetFlow]);

  useEffect(() => {
    if (!config) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (showResetFlow) return;
      if (/^\d$/.test(event.key)) {
        event.preventDefault();
        handleDigit(event.key);
      } else if (event.key === 'Backspace') {
        event.preventDefault();
        handleBackspace();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [config, handleBackspace, handleDigit, showResetFlow]);

  const handleConfirmReset = async () => {
    if (!onResetApp || confirmWord.trim().toUpperCase() !== 'EFFACER') return;
    setResetting(true);
    try {
      await onResetApp();
    } finally {
      setResetting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[90] flex flex-col items-center justify-center overflow-y-auto bg-[#F2F2F5] pl-[calc(1.5rem+env(safe-area-inset-left))] pr-[calc(1.5rem+env(safe-area-inset-right))] pt-[calc(2rem+env(safe-area-inset-top))] pb-[calc(2rem+env(safe-area-inset-bottom))] dark:bg-[#0C0C0E]"
      role="dialog"
      aria-modal="true"
      aria-label="Déverrouiller N Budget"
    >
      <div className="flex w-full max-w-[310px] flex-col items-center text-center">
        <NBudgetLogo size={52} className="mb-3 shadow-[0_12px_28px_-10px_rgba(17,17,19,0.4)]" />
        <div className="mb-3 flex flex-col items-center leading-tight">
          <span className="text-[14px] font-bold tracking-[-0.02em] text-[#111113] dark:text-[#F4F4F5]">
            {ANDROID_APP_IDENTITY.name}
          </span>
          <span className="mt-0.5 text-[10.5px] font-medium text-[#8E8E96] tabular-nums dark:text-[#71717A]">
            Version {ANDROID_APP_IDENTITY.version}
          </span>
        </div>

        {!showResetFlow ? (
          <>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
              <Lock className="h-3.5 w-3.5 shrink-0" />
              <span>Accès protégé</span>
            </div>
            <h1 className="mt-1 text-[18px] font-bold tracking-[-0.03em] text-[#111113] dark:text-[#F4F4F5]">
              {config ? 'Entrez votre code PIN' : 'Vérification biométrique'}
            </h1>

            {config && (
              <div
                className="mt-6 flex items-center justify-center gap-3"
                aria-label={`${digits.length} sur ${config.length} chiffres saisis`}
              >
                {Array.from({ length: config.length }).map((_, index) => {
                  const filled = index < digits.length;
                  return (
                    <span
                      key={index}
                      className={`h-3.5 w-3.5 rounded-full transition-all duration-150 ${
                        filled
                          ? 'nb-fill-accent scale-110'
                          : 'bg-[#D4D4DC] dark:bg-[#2A2A34]'
                      }`}
                    />
                  );
                })}
              </div>
            )}

            <div className="mt-4 flex min-h-5 items-center justify-center px-1">
              {error ? (
                <span
                  role="alert"
                  className="text-[11px] font-medium leading-snug text-[#E11D48] dark:text-[#FB7185]"
                >
                  {lockoutSeconds > 0
                    ? `Patientez ${lockoutSeconds} s avant de réessayer`
                    : error}
                </span>
              ) : lockoutSeconds > 0 ? (
                <span className="whitespace-nowrap text-[11px] font-medium text-[#E11D48] dark:text-[#FB7185]">
                  Patientez {lockoutSeconds} s avant de réessayer
                </span>
              ) : (
                <span className="text-[11px] text-[#8E8E96] dark:text-[#71717A]">
                  {config && biometricConfig
                    ? 'Saisissez votre code PIN ou utilisez la biométrie'
                    : biometricConfig
                      ? 'Touchez le capteur biométrique pour ouvrir N Budget'
                      : 'Données stockées localement sur cet appareil'}
                </span>
              )}
            </div>

            {biometricConfig && (
              <button
                type="button"
                disabled={checking || biometricBusy || lockoutSeconds > 0}
                onClick={() => void handleBiometricUnlock()}
                className={`${
                  config
                    ? 'nb-bg-accent-soft nb-text-accent mt-4 h-11'
                    : 'nb-btn-accent mt-6 h-12 shadow-[0_10px_24px_-10px_rgba(17,17,19,0.28)]'
                } flex w-full items-center justify-center gap-2 rounded-md px-4 text-[12.5px] font-semibold transition-opacity hover:opacity-90 active:scale-[0.98] disabled:opacity-45`}
              >
                <Fingerprint className="h-4 w-4 shrink-0" strokeWidth={2} />
                <span className="whitespace-nowrap">
                  {biometricBusy ? 'Vérification biométrique…' : 'Déverrouiller par biométrie'}
                </span>
              </button>
            )}

            {config && (
              <div className={`${biometricConfig ? 'mt-4' : 'mt-6'} grid w-full grid-cols-3 gap-2.5`}>
                {KEYPAD_ROWS.flat().map((num) => (
                  <button
                    key={num}
                    type="button"
                    disabled={checking || biometricBusy || lockoutSeconds > 0}
                    onClick={() => handleDigit(num)}
                    className="flex h-14 items-center justify-center rounded-md bg-white font-mono text-[18px] font-semibold text-[#111113] shadow-[0_2px_10px_-6px_rgba(17,17,19,0.1)] transition-all hover:bg-[#FAFAFC] active:scale-[0.96] disabled:opacity-40 dark:bg-[#16161A] dark:text-[#F4F4F5] dark:shadow-none dark:hover:bg-[#1F1F27]"
                  >
                    {num}
                  </button>
                ))}

                <div aria-hidden="true" />

                <button
                  type="button"
                  disabled={checking || biometricBusy || lockoutSeconds > 0}
                  onClick={() => handleDigit('0')}
                  className="flex h-14 items-center justify-center rounded-md bg-white font-mono text-[18px] font-semibold text-[#111113] shadow-[0_2px_10px_-6px_rgba(17,17,19,0.1)] transition-all hover:bg-[#FAFAFC] active:scale-[0.96] disabled:opacity-40 dark:bg-[#16161A] dark:text-[#F4F4F5] dark:shadow-none dark:hover:bg-[#1F1F27]"
                >
                  0
                </button>

                <button
                  type="button"
                  aria-label="Effacer le dernier chiffre"
                  disabled={checking || biometricBusy || lockoutSeconds > 0 || digits.length === 0}
                  onClick={handleBackspace}
                  className="flex h-14 items-center justify-center rounded-md bg-[#E7E7EE] text-[#3F3F46] transition-all hover:bg-[#DCDCE5] active:scale-[0.96] disabled:opacity-35 dark:bg-[#1E1E26] dark:text-[#D4D4D8] dark:hover:bg-[#272732]"
                >
                  <Delete className="h-5 w-5" strokeWidth={1.9} />
                </button>
              </div>
            )}

            {onResetApp && (
              <button
                type="button"
                onClick={() => {
                  setShowResetFlow(true);
                  setConfirmWord('');
                }}
                className="mt-6 text-[11px] font-medium text-[#6E6E77] transition-colors hover:text-[#E11D48] dark:text-[#8E8E96] dark:hover:text-[#FB7185]"
              >
                {config ? 'Code PIN oublié ?' : 'Accès bloqué ? Réinitialiser'}
              </button>
            )}
          </>
        ) : (
          <div className="w-full space-y-4 rounded-lg bg-white p-5 text-left shadow-[0_6px_28px_-12px_rgba(17,17,19,0.18)] dark:bg-[#16161A] dark:shadow-none">
            <div className="flex items-start gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-[#FFF1F2] text-[#E11D48] dark:bg-[#4C0519]/50 dark:text-[#FB7185]">
                <AlertTriangle className="h-4 w-4" />
              </span>
              <div>
                <h2 className="text-[13.5px] font-bold text-[#111113] dark:text-[#F4F4F5]">
                  Réinitialisation sécurisée
                </h2>
                <p className="mt-1 text-[11px] leading-relaxed text-[#6E6E77] dark:text-[#A1A1AA]">
                  Sans votre code PIN, vos données locales restent protégées. Réinitialiser
                  supprimera définitivement vos opérations, portefeuilles, budgets, rappels,
                  factures et votre code PIN sur cet appareil.
                </p>
              </div>
            </div>

            <div>
              <label
                htmlFor="pin-reset-confirm"
                className="mb-1.5 block text-[11px] font-medium text-[#52525B] dark:text-[#D4D4D8]"
              >
                Tapez <strong className="font-mono text-[#E11D48]">EFFACER</strong> pour confirmer
              </label>
              <input
                id="pin-reset-confirm"
                type="text"
                value={confirmWord}
                onChange={(e) => setConfirmWord(e.target.value)}
                placeholder="EFFACER"
                autoComplete="off"
                className="h-10 w-full rounded-md bg-[#F2F2F5] px-3.5 font-mono text-[12px] font-semibold uppercase text-[#111113] focus:outline-none dark:bg-[#1F1F26] dark:text-[#F4F4F5]"
              />
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setShowResetFlow(false);
                  setConfirmWord('');
                }}
                className="h-10 flex-1 rounded-md bg-[#F2F2F5] text-[12px] font-medium text-[#3F3F46] dark:bg-[#222228] dark:text-[#E4E4E7]"
              >
                Annuler
              </button>
              <button
                type="button"
                disabled={resetting || confirmWord.trim().toUpperCase() !== 'EFFACER'}
                onClick={() => void handleConfirmReset()}
                className="h-10 flex-1 rounded-md bg-[#E11D48] text-[12px] font-semibold text-white transition-opacity disabled:cursor-not-allowed disabled:opacity-40"
              >
                {resetting ? 'Effacement...' : 'Réinitialiser'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
