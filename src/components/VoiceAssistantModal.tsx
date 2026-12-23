import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Bell,
  Calendar,
  Check,
  Clock,
  CreditCard,
  FolderKanban,
  Mic,
  Repeat,
  Square,
  Tag,
  Volume2,
  VolumeX,
  Wallet,
} from 'lucide-react';
import {
  BudgetProject,
  CURRENCY_MAP,
  CurrencyCode,
  CustomCategory,
  DEFAULT_WALLETS,
  PAYMENT_METHODS,
  PaymentMethod,
  ReminderFrequency,
  WalletAccount,
  getAllCategories,
  inferWalletIdFromPayment,
} from '../types/expense';
import { getFrequencyLabel } from '../utils/alarm';
import { getCurrentTimeString, getTodayKey, parseAmountInput } from '../utils/format';
import {
  BrowserSpeechRecognition,
  getSpeechErrorMessage,
  getSpeechRecognitionCtor,
  isSpeechRecognitionSupported,
  isSpeechSynthesisSupported,
  loadTtsEnabled,
  saveTtsEnabled,
  speakFrench,
  stopSpeaking,
} from '../utils/speech';
import { VoiceEntryKind, parseVoiceCommand } from '../utils/voiceParser';
import { BottomSheetModal } from './BottomSheetModal';
import { ExpenseFormValues } from './ExpenseForm';
import { ReminderFormValues } from './ReminderForm';
import { SelectField } from './SelectField';

interface VoiceAssistantModalProps {
  open: boolean;
  onClose: () => void;
  currency: CurrencyCode;
  customCategories?: CustomCategory[];
  wallets?: WalletAccount[];
  projects?: BudgetProject[];
  initialKind?: VoiceEntryKind;
  onAddExpense: (values: ExpenseFormValues) => void;
  onAddReminder: (values: ReminderFormValues) => void;
}

const FREQUENCIES: ReminderFrequency[] = [
  ReminderFrequency.Unique,
  ReminderFrequency.Quotidien,
  ReminderFrequency.Semaine,
  ReminderFrequency.Mensuel,
];

export function VoiceAssistantModal({
  open,
  onClose,
  currency,
  customCategories = [],
  wallets = DEFAULT_WALLETS,
  projects = [],
  initialKind,
  onAddExpense,
  onAddReminder,
}: VoiceAssistantModalProps) {
  const currencyMeta = CURRENCY_MAP[currency] || CURRENCY_MAP.EUR;
  const recognitionSupported = useMemo(() => isSpeechRecognitionSupported(), []);
  const ttsSupported = useMemo(() => isSpeechSynthesisSupported(), []);
  const allCategories = useMemo(
    () => getAllCategories(customCategories),
    [customCategories]
  );
  const activeProjects = useMemo(
    () => projects.filter((p) => p.status === 'actif'),
    [projects]
  );

  const [ttsEnabled, setTtsEnabled] = useState<boolean>(() => loadTtsEnabled());
  const [listening, setListening] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [speechError, setSpeechError] = useState('');

  const [kind, setKind] = useState<VoiceEntryKind>(initialKind || 'expense');
  const [label, setLabel] = useState('');
  const [amountRaw, setAmountRaw] = useState('');
  const [category, setCategory] = useState<string>(allCategories[0]?.id || 'alimentation');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(PaymentMethod.Carte);
  const [walletId, setWalletId] = useState<string>(() =>
    inferWalletIdFromPayment(PaymentMethod.Carte, wallets)
  );
  const [projectId, setProjectId] = useState<string>('');
  const [date, setDate] = useState<string>(() => getTodayKey());
  const [time, setTime] = useState<string>('09:00');
  const [frequency, setFrequency] = useState<ReminderFrequency>(ReminderFrequency.Unique);
  const [formError, setFormError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const recognitionRunIdRef = useRef<number>(0);
  const latestTranscriptRef = useRef<string>('');
  const isSubmittingRef = useRef<boolean>(false);
  const sessionKeyRef = useRef<string>('');
  const lastSpokenTranscriptRef = useRef<string>('');

  const applyParsedCommand = useCallback(
    (text: string, speakSummary = false) => {
      const trimmed = text.trim();
      if (!trimmed) return;
      const parsed = parseVoiceCommand(trimmed, {
        currency,
        customCategories,
        wallets,
        projects,
      });

      setKind(parsed.kind);
      setLabel(parsed.label);
      setAmountRaw(
        typeof parsed.amount === 'number' && parsed.amount > 0
          ? String(parsed.amount).replace('.', ',')
          : ''
      );
      setCategory(parsed.category);
      setPaymentMethod(parsed.paymentMethod);
      setWalletId(parsed.walletId);
      setProjectId(parsed.projectId || '');
      setDate(parsed.date);
      setTime(parsed.time);
      setFrequency(parsed.frequency);
      setFormError('');

      if (speakSummary && ttsEnabled && ttsSupported) {
        const spokenKind =
          parsed.kind === 'income'
            ? 'Revenu détecté'
            : parsed.kind === 'task'
              ? 'Tâche détectée'
              : 'Dépense détectée';
        const spokenAmount =
          typeof parsed.amount === 'number' && parsed.amount > 0
            ? `, ${String(parsed.amount).replace('.', ',')} ${currencyMeta.symbol}`
            : '';
        const spokenTime =
          parsed.kind === 'task' ? `, à ${parsed.time.replace(':', ' heures ')}` : '';
        speakFrench(`${spokenKind} : ${parsed.label}${spokenAmount}${spokenTime}.`);
      }
    },
    [currency, currencyMeta.symbol, customCategories, projects, ttsEnabled, ttsSupported, wallets]
  );

  // Reset modal state cleanly whenever opened/closed
  useEffect(() => {
    if (!open) {
      recognitionRunIdRef.current += 1;
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {
          // ignore
        }
        recognitionRef.current = null;
      }
      isSubmittingRef.current = false;
      setIsSubmitting(false);
      setListening(false);
      return;
    }

    sessionKeyRef.current = `voice_${Date.now().toString(36)}_${Math.random()
      .toString(36)
      .slice(2, 8)}`;
    isSubmittingRef.current = false;
    setIsSubmitting(false);
    lastSpokenTranscriptRef.current = '';
    setTranscript('');
    latestTranscriptRef.current = '';
    setSpeechError('');
    setFormError('');
    setKind(initialKind || 'expense');
    setLabel('');
    setAmountRaw('');
    setCategory(allCategories[0]?.id || 'alimentation');
    setPaymentMethod(PaymentMethod.Carte);
    setWalletId(inferWalletIdFromPayment(PaymentMethod.Carte, wallets));
    setProjectId('');
    setDate(getTodayKey());
    setTime(initialKind === 'task' ? '09:00' : getCurrentTimeString());
    setFrequency(ReminderFrequency.Unique);
  }, [open, initialKind, allCategories, wallets]);

  useEffect(() => {
    return () => {
      recognitionRunIdRef.current += 1;
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {
          // ignore
        }
      }
      stopSpeaking();
    };
  }, []);

  const handleToggleTts = () => {
    const next = !ttsEnabled;
    setTtsEnabled(next);
    saveTtsEnabled(next);
    if (!next) {
      stopSpeaking();
    } else if (ttsSupported) {
      speakFrench('Synthèse vocale activée.');
    }
  };

  const handleStopListening = () => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
    }
    setListening(false);
  };

  const handleStartListening = () => {
    if (listening) {
      handleStopListening();
      return;
    }

    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setSpeechError(
        'La dictée micro directe n’est pas prise en charge sur ce navigateur. Saisissez ou collez votre phrase ci-dessous.'
      );
      return;
    }

    if (recognitionRef.current) {
      try {
        recognitionRef.current.abort();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    }

    stopSpeaking();
    setSpeechError('');
    setFormError('');
    lastSpokenTranscriptRef.current = '';

    const runId = ++recognitionRunIdRef.current;
    let silenceTimer: number | null = null;

    const resetSilenceTimer = () => {
      if (silenceTimer !== null) window.clearTimeout(silenceTimer);
      silenceTimer = window.setTimeout(() => {
        if (recognitionRef.current && recognitionRunIdRef.current === runId) {
          try {
            recognitionRef.current.stop();
          } catch {
            // ignore
          }
        }
      }, 7000);
    };

    try {
      const rec = new Ctor();
      rec.lang = 'fr-FR';
      rec.continuous = true;
      rec.interimResults = true;
      rec.maxAlternatives = 1;

      rec.onstart = () => {
        if (recognitionRunIdRef.current !== runId) return;
        setListening(true);
        resetSilenceTimer();
      };

      rec.onresult = (event) => {
        if (recognitionRunIdRef.current !== runId) return;
        resetSilenceTimer();
        let combined = '';
        for (let i = 0; i < event.results.length; i++) {
          combined += event.results[i][0]?.transcript || '';
          if (i < event.results.length - 1) combined += ' ';
        }
        const cleaned = combined.trim();
        if (cleaned !== latestTranscriptRef.current) {
          latestTranscriptRef.current = cleaned;
          setTranscript(cleaned);
          applyParsedCommand(cleaned, false);
        }
      };

      rec.onerror = (event) => {
        if (recognitionRunIdRef.current !== runId) return;
        if (silenceTimer !== null) window.clearTimeout(silenceTimer);
        const msg = getSpeechErrorMessage(event.error);
        if (msg) setSpeechError(msg);
        setListening(false);
      };

      rec.onend = () => {
        if (recognitionRunIdRef.current !== runId) return;
        if (silenceTimer !== null) window.clearTimeout(silenceTimer);
        setListening(false);
        recognitionRef.current = null;
        const finalText = latestTranscriptRef.current.trim();
        if (finalText && lastSpokenTranscriptRef.current !== finalText) {
          lastSpokenTranscriptRef.current = finalText;
          applyParsedCommand(finalText, true);
        }
      };

      recognitionRef.current = rec;
      rec.start();
    } catch {
      if (silenceTimer !== null) window.clearTimeout(silenceTimer);
      setListening(false);
      setSpeechError('Impossible de démarrer le microphone sur cet appareil.');
    }
  };

  const handleTranscriptChange = (value: string) => {
    setTranscript(value);
    latestTranscriptRef.current = value;
    if (value.trim()) {
      applyParsedCommand(value, false);
    }
  };

  const handleFillExample = (example: string) => {
    stopSpeaking();
    setSpeechError('');
    setTranscript(example);
    latestTranscriptRef.current = example;
    applyParsedCommand(example, true);
  };

  const handleReadPreviewAloud = () => {
    if (!ttsSupported) return;
    const cleanLabel = label.trim() || 'Sans libellé';
    const parsedAmt = amountRaw.trim() ? parseAmountInput(amountRaw) : NaN;
    const amtText =
      Number.isFinite(parsedAmt) && parsedAmt > 0
        ? `, ${String(parsedAmt).replace('.', ',')} ${currencyMeta.symbol}`
        : '';

    if (kind === 'task') {
      speakFrench(`Tâche : ${cleanLabel}${amtText}, prévue à ${time.replace(':', ' heures ')}.`);
    } else if (kind === 'income') {
      speakFrench(`Revenu : ${cleanLabel}${amtText}.`);
    } else {
      speakFrench(`Dépense : ${cleanLabel}${amtText}.`);
    }
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (isSubmittingRef.current) return;

    const cleanLabel = label.trim();
    if (!cleanLabel) {
      setFormError('Indiquez un libellé ou dictez une phrase.');
      return;
    }

    if (kind === 'task') {
      if (!/^\d{2}:\d{2}$/.test(time)) {
        setFormError('Heure invalide.');
        return;
      }

      let estimatedAmount: number | undefined;
      if (amountRaw.trim()) {
        const parsed = parseAmountInput(amountRaw);
        if (!Number.isFinite(parsed) || parsed <= 0) {
          setFormError('Montant estimé invalide.');
          return;
        }
        estimatedAmount =
          currencyMeta.decimals === 0
            ? Math.round(parsed)
            : Math.round(parsed * 100) / 100;
      }

      isSubmittingRef.current = true;
      setIsSubmitting(true);

      onAddReminder({
        title: cleanLabel.slice(0, 60),
        category,
        paymentMethod,
        estimatedAmount,
        time,
        frequency,
        date:
          frequency === ReminderFrequency.Unique || frequency === ReminderFrequency.Mensuel
            ? date
            : undefined,
        enabled: true,
        note: transcript.trim() ? `Dictée : ${transcript.trim().slice(0, 140)}` : undefined,
        idempotencyKey: sessionKeyRef.current,
      });

      if (ttsEnabled && ttsSupported) {
        speakFrench(`Tâche programmée : ${cleanLabel} à ${time.replace(':', ' heures ')}.`);
      }
      onClose();
      return;
    }

    const parsedAmount = parseAmountInput(amountRaw);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setFormError('Montant requis et supérieur à zéro.');
      return;
    }

    isSubmittingRef.current = true;
    setIsSubmitting(true);

    const roundedAmount =
      currencyMeta.decimals === 0
        ? Math.round(parsedAmount)
        : Math.round(parsedAmount * 100) / 100;

    onAddExpense({
      type: kind === 'income' ? 'income' : 'expense',
      amount: roundedAmount,
      label: cleanLabel.slice(0, 80),
      category,
      paymentMethod,
      walletId: walletId || inferWalletIdFromPayment(paymentMethod, wallets),
      projectId: projectId || undefined,
      date,
      time: getCurrentTimeString(),
      note: transcript.trim() ? `Dictée : ${transcript.trim().slice(0, 180)}` : undefined,
      idempotencyKey: sessionKeyRef.current,
    });

    if (ttsEnabled && ttsSupported) {
      speakFrench(
        kind === 'income'
          ? `Revenu ajouté : ${cleanLabel}, ${String(roundedAmount).replace('.', ',')} ${currencyMeta.symbol}.`
          : `Dépense ajoutée : ${cleanLabel}, ${String(roundedAmount).replace('.', ',')} ${currencyMeta.symbol}.`
      );
    }
    onClose();
  };

  const isIncome = kind === 'income';
  const isTask = kind === 'task';

  return (
    <BottomSheetModal open={open} onClose={onClose} title="Saisie & synthèse vocale">
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        {/* Top Controls: Voice Synthesis Toggle & Spoken Replay */}
        {ttsSupported && (
          <div className="flex items-center justify-between gap-2 rounded-md bg-[#F2F2F5] px-3.5 py-2.5 dark:bg-[#1B1B22]">
            <button
              type="button"
              onClick={handleToggleTts}
              className="inline-flex min-h-[36px] items-center gap-2 text-[11.5px] font-semibold text-[#111113] dark:text-[#F4F4F5]"
            >
              {ttsEnabled ? (
                <Volume2 className="h-4 w-4 shrink-0 text-[#059669] dark:text-[#34D399]" />
              ) : (
                <VolumeX className="h-4 w-4 shrink-0 text-[#8E8E96] dark:text-[#71717A]" />
              )}
              <span>{ttsEnabled ? 'Synthèse vocale active' : 'Synthèse vocale muette'}</span>
            </button>

            <button
              type="button"
              onClick={handleReadPreviewAloud}
              disabled={!label.trim()}
              className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded bg-white px-3 text-[11px] font-semibold text-[#111113] transition-colors hover:bg-[#E7E7EC] disabled:cursor-not-allowed disabled:opacity-40 dark:bg-[#2A2A32] dark:text-[#F4F4F5] dark:hover:bg-[#34343E]"
            >
              <Volume2 className="h-3.5 w-3.5" />
              <span>Écouter</span>
            </button>
          </div>
        )}

        {/* Microphone Capture Stage */}
        <div className="flex flex-col items-center rounded-lg bg-[#111113] px-4 py-5 text-center text-white dark:bg-[#1B1B22]">
          <button
            type="button"
            onClick={handleStartListening}
            aria-label={listening ? 'Arrêter la dictée' : 'Démarrer la dictée vocale'}
            className={`flex h-16 w-16 items-center justify-center rounded-full transition-all active:scale-95 ${
              listening
                ? 'bg-[#E11D48] text-white ring-4 ring-[#E11D48]/35'
                : 'nb-btn-accent shadow-[0_8px_24px_-6px_rgba(16,185,129,0.45)]'
            }`}
          >
            {listening ? (
              <Square className="h-6 w-6 fill-current" />
            ) : (
              <Mic className="h-7 w-7" strokeWidth={2.1} />
            )}
          </button>

          <p className="mt-3 text-[12.5px] font-semibold text-white">
            {listening
              ? 'Écoute en cours… parlez naturellement'
              : recognitionSupported
                ? 'Touchez le micro pour dicter'
                : 'Saisie vocale par texte'}
          </p>
          <p className="mt-1 text-[11px] text-white/60">
            Dépense, revenu ou tâche avec montant, date, heure et paiement.
          </p>
        </div>

        {speechError && (
          <div
            role="status"
            className="rounded-md bg-[#FFFBEB] px-3.5 py-2.5 text-[11.5px] font-medium text-[#92400E] dark:bg-[#2A200E] dark:text-[#FDE68A]"
          >
            {speechError}
          </div>
        )}

        {/* Dictated / Editable Transcript */}
        <div>
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <label
              htmlFor="voice-transcript"
              className="text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]"
            >
              Phrase dictée ou saisie
            </label>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => handleFillExample('Dépense 24,50 € courses par carte')}
                className="rounded bg-[#F2F2F5] px-2 py-1 text-[10px] font-semibold text-[#3F3F46] hover:bg-[#E7E7EC] dark:bg-[#22222A] dark:text-[#D4D4D8]"
              >
                Ex. Dépense
              </button>
              <button
                type="button"
                onClick={() => handleFillExample('Revenu 1500 € salaire virement')}
                className="rounded bg-[#F2F2F5] px-2 py-1 text-[10px] font-semibold text-[#3F3F46] hover:bg-[#E7E7EC] dark:bg-[#22222A] dark:text-[#D4D4D8]"
              >
                Ex. Revenu
              </button>
              <button
                type="button"
                onClick={() => handleFillExample('Tâche payer le loyer 850 € demain à 9h')}
                className="rounded bg-[#F2F2F5] px-2 py-1 text-[10px] font-semibold text-[#3F3F46] hover:bg-[#E7E7EC] dark:bg-[#22222A] dark:text-[#D4D4D8]"
              >
                Ex. Tâche
              </button>
            </div>
          </div>

          <textarea
            id="voice-transcript"
            rows={2}
            value={transcript}
            onChange={(e) => handleTranscriptChange(e.target.value)}
            placeholder="Ex : Dépense 18 € déjeuner carte · Revenu 1200 € salaire · Tâche payer facture 45 € demain à 10h"
            className="w-full resize-none rounded-md bg-[#F2F2F5] px-3.5 py-2.5 text-[13px] text-[#111113] placeholder:text-[#8E8E96] focus:bg-[#E9E9EE] focus:outline-none dark:bg-[#1F1F26] dark:text-[#F4F4F5] dark:placeholder:text-[#63636D]"
          />
        </div>

        {/* Parsed Type Segmented Toggle */}
        <div className="grid grid-cols-3 gap-1 rounded-md bg-[#F2F2F5] p-1 dark:bg-[#1B1B20]">
          <button
            type="button"
            onClick={() => setKind('expense')}
            className={`flex h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded text-[11px] font-semibold transition-all ${
              kind === 'expense'
                ? 'bg-white text-[#111113] shadow-[0_1px_2px_rgba(0,0,0,0.06)] dark:bg-[#2A2A32] dark:text-[#F4F4F5]'
                : 'text-[#6E6E77] hover:text-[#111113] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]'
            }`}
          >
            <ArrowUpRight className="h-3.5 w-3.5 shrink-0" />
            <span>Dépense</span>
          </button>

          <button
            type="button"
            onClick={() => setKind('income')}
            className={`flex h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded text-[11px] font-semibold transition-all ${
              kind === 'income'
                ? 'bg-[#059669] text-white shadow-[0_1px_2px_rgba(5,150,105,0.28)] dark:bg-[#10B981] dark:text-[#0C0C0E]'
                : 'text-[#6E6E77] hover:text-[#111113] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]'
            }`}
          >
            <ArrowDownLeft className="h-3.5 w-3.5 shrink-0" />
            <span>Revenu</span>
          </button>

          <button
            type="button"
            onClick={() => setKind('task')}
            className={`flex h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded text-[11px] font-semibold transition-all ${
              kind === 'task'
                ? 'bg-[#111113] text-white shadow-[0_1px_2px_rgba(0,0,0,0.12)] dark:bg-[#F4F4F5] dark:text-[#0C0C0E]'
                : 'text-[#6E6E77] hover:text-[#111113] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]'
            }`}
          >
            <Bell className="h-3.5 w-3.5 shrink-0" />
            <span>Tâche</span>
          </button>
        </div>

        {/* Parsed Fields (Editable) */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
          <div className="sm:col-span-7">
            <label
              htmlFor="voice-label"
              className="mb-1.5 block text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]"
            >
              {isTask ? 'Intitulé de la tâche' : 'Libellé'}
            </label>
            <input
              id="voice-label"
              type="text"
              maxLength={80}
              value={label}
              onChange={(e) => {
                setLabel(e.target.value);
                if (formError) setFormError('');
              }}
              placeholder={isTask ? 'Ex : Payer le loyer' : 'Ex : Courses, Salaire...'}
              className="h-11 w-full rounded-md bg-[#F2F2F5] px-3.5 text-[12.5px] text-[#111113] placeholder:text-[#8E8E96] focus:bg-[#E9E9EE] focus:outline-none dark:bg-[#1F1F26] dark:text-[#F4F4F5] dark:placeholder:text-[#63636D]"
            />
          </div>

          <div className="sm:col-span-5">
            <label
              htmlFor="voice-amount"
              className="mb-1.5 block text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]"
            >
              {isTask ? 'Budget prévu (opt.)' : 'Montant'}
            </label>
            <div className="relative flex items-center">
              <input
                id="voice-amount"
                type="text"
                inputMode="decimal"
                value={amountRaw}
                onChange={(e) => {
                  setAmountRaw(e.target.value.replace(/[^0-9.,]/g, ''));
                  if (formError) setFormError('');
                }}
                placeholder={currencyMeta.decimals === 0 ? '0' : '0,00'}
                className="h-11 w-full rounded-md bg-[#F2F2F5] pl-3.5 pr-12 font-mono text-[14px] font-bold text-[#111113] tabular-nums placeholder:text-[#8E8E96] focus:bg-[#E9E9EE] focus:outline-none dark:bg-[#1F1F26] dark:text-[#F4F4F5] dark:placeholder:text-[#63636D]"
              />
              <span className="pointer-events-none absolute right-3 text-[11px] font-semibold text-[#6E6E77] dark:text-[#A1A1AA]">
                {currencyMeta.symbol}
              </span>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label
              htmlFor="voice-category"
              className="mb-1.5 block text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]"
            >
              Catégorie
            </label>
            <SelectField
              id="voice-category"
              compact
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              leadingIcon={<Tag className="h-3.5 w-3.5" />}
            >
              {allCategories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.label}
                </option>
              ))}
            </SelectField>
          </div>

          <div>
            <label
              htmlFor="voice-payment"
              className="mb-1.5 block text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]"
            >
              Mode de paiement
            </label>
            <SelectField
              id="voice-payment"
              compact
              value={paymentMethod}
              onChange={(e) => {
                const next = e.target.value as PaymentMethod;
                setPaymentMethod(next);
                setWalletId(inferWalletIdFromPayment(next, wallets));
              }}
              leadingIcon={<CreditCard className="h-3.5 w-3.5" />}
            >
              {PAYMENT_METHODS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </SelectField>
          </div>

          <div>
            <label
              htmlFor="voice-date"
              className="mb-1.5 block text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]"
            >
              {isTask ? 'Date prévue' : 'Date'}
            </label>
            <div className="relative flex items-center">
              <Calendar className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-[#8E8E96]" />
              <input
                id="voice-date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="h-10 w-full rounded-md bg-[#F2F2F5] pl-9 pr-3 text-[12px] font-medium text-[#111113] tabular-nums focus:bg-[#E9E9EE] focus:outline-none dark:bg-[#1F1F26] dark:text-[#F4F4F5]"
              />
            </div>
          </div>

          {isTask ? (
            <div>
              <label
                htmlFor="voice-time"
                className="mb-1.5 block text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]"
              >
                Heure du rappel
              </label>
              <div className="relative flex items-center">
                <Clock className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-[#8E8E96]" />
                <input
                  id="voice-time"
                  type="time"
                  value={time}
                  onChange={(e) => setTime(e.target.value)}
                  className="h-10 w-full rounded-md bg-[#F2F2F5] pl-9 pr-3 font-mono text-[12px] font-semibold text-[#111113] tabular-nums focus:bg-[#E9E9EE] focus:outline-none dark:bg-[#1F1F26] dark:text-[#F4F4F5]"
                />
              </div>
            </div>
          ) : (
            wallets.length > 0 && (
              <div>
                <label
                  htmlFor="voice-wallet"
                  className="mb-1.5 block text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]"
                >
                  Portefeuille
                </label>
                <SelectField
                  id="voice-wallet"
                  compact
                  value={walletId}
                  onChange={(e) => setWalletId(e.target.value)}
                  leadingIcon={<Wallet className="h-3.5 w-3.5" />}
                >
                  {wallets.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
                </SelectField>
              </div>
            )
          )}
        </div>

        {isTask ? (
          <div>
            <label
              htmlFor="voice-frequency"
              className="mb-1.5 block text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]"
            >
              Répétition
            </label>
            <SelectField
              id="voice-frequency"
              compact
              value={frequency}
              onChange={(e) => setFrequency(e.target.value as ReminderFrequency)}
              leadingIcon={<Repeat className="h-3.5 w-3.5" />}
            >
              {FREQUENCIES.map((freq) => (
                <option key={freq} value={freq}>
                  {getFrequencyLabel(freq, false)}
                </option>
              ))}
            </SelectField>
          </div>
        ) : (
          activeProjects.length > 0 && (
            <div>
              <label
                htmlFor="voice-project"
                className="mb-1.5 block text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]"
              >
                Projet lié (optionnel)
              </label>
              <SelectField
                id="voice-project"
                compact
                value={projectId}
                onChange={(e) => setProjectId(e.target.value)}
                leadingIcon={<FolderKanban className="h-3.5 w-3.5" />}
              >
                <option value="">Aucun projet</option>
                {activeProjects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </SelectField>
            </div>
          )
        )}

        {formError && (
          <div
            role="alert"
            className="rounded-md bg-[#FFF1F2] px-3.5 py-2.5 text-[12px] font-medium text-[#BE123C] dark:bg-[#4C0519]/45 dark:text-[#FDA4AF]"
          >
            {formError}
          </div>
        )}

        <div className="flex gap-2.5 pt-1">
          <button
            type="submit"
            disabled={isSubmitting}
            className={`flex h-12 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-md px-5 text-[12.5px] font-semibold transition-all active:scale-[0.985] disabled:cursor-not-allowed disabled:opacity-60 ${
              isIncome
                ? 'bg-[#059669] text-white hover:bg-[#047857] dark:bg-[#10B981] dark:text-[#0C0C0E]'
                : 'nb-btn-accent'
            }`}
          >
            <Check className="h-4 w-4 shrink-0" strokeWidth={2.2} />
            <span>
              {isTask
                ? 'Programmer la tâche'
                : isIncome
                  ? 'Ajouter le revenu'
                  : 'Ajouter la dépense'}
            </span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="flex h-12 shrink-0 items-center justify-center whitespace-nowrap rounded-md bg-[#F2F2F5] px-4 text-[12px] font-medium text-[#3F3F46] hover:bg-[#E7E7EC] dark:bg-[#22222A] dark:text-[#E4E4E7] dark:hover:bg-[#2B2B34]"
          >
            Annuler
          </button>
        </div>
      </form>
    </BottomSheetModal>
  );
}
