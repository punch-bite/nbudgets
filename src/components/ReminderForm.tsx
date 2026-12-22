import { FormEvent, useEffect, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Banknote,
  Calendar,
  Check,
  Clock,
  CreditCard,
  Smartphone,
  Trash2,
  Volume2,
} from 'lucide-react';
import {
  CATEGORIES,
  CURRENCY_MAP,
  CurrencyCode,
  ExpenseCategory,
  PAYMENT_METHODS,
  PaymentMethod,
  ReminderFrequency,
  ReminderTask,
} from '../types/expense';
import { getTodayKey, parseAmountInput } from '../utils/format';
import {
  getFrequencyLabel,
  playAlarmChime,
} from '../utils/alarm';
import { CategoryIcon } from './CategoryIcon';

export interface ReminderFormValues {
  title: string;
  category: string;
  paymentMethod: PaymentMethod;
  estimatedAmount?: number;
  time: string;
  frequency: ReminderFrequency;
  date?: string;
  enabled: boolean;
  note?: string;
  idempotencyKey?: string;
}

interface ReminderFormProps {
  currency: CurrencyCode;
  initialReminder?: ReminderTask | null;
  onSubmit: (values: ReminderFormValues) => void;
  onCancel?: () => void;
  onDelete?: (id: string) => void;
}

const MAX_TITLE_LENGTH = 60;
const MAX_NOTE_LENGTH = 200;

function PaymentIcon({ method }: { method: PaymentMethod }) {
  switch (method) {
    case PaymentMethod.Carte:
      return <CreditCard className="h-4 w-4 shrink-0" strokeWidth={1.9} />;
    case PaymentMethod.Especes:
      return <Banknote className="h-4 w-4 shrink-0" strokeWidth={1.9} />;
    case PaymentMethod.MobileMoney:
      return <Smartphone className="h-4 w-4 shrink-0" strokeWidth={1.9} />;
    case PaymentMethod.Virement:
      return <ArrowLeftRight className="h-4 w-4 shrink-0" strokeWidth={1.9} />;
  }
}

function getShortPaymentText(method: PaymentMethod): string {
  switch (method) {
    case PaymentMethod.Carte:
      return 'Carte';
    case PaymentMethod.Especes:
      return 'Espèces';
    case PaymentMethod.MobileMoney:
      return 'Mobile';
    case PaymentMethod.Virement:
      return 'Virem.';
  }
}

const FREQUENCIES: ReminderFrequency[] = [
  ReminderFrequency.Quotidien,
  ReminderFrequency.Semaine,
  ReminderFrequency.Mensuel,
  ReminderFrequency.Unique,
];

export function ReminderForm({
  currency,
  initialReminder,
  onSubmit,
  onCancel,
  onDelete,
}: ReminderFormProps) {
  const currencyMeta = CURRENCY_MAP[currency] || CURRENCY_MAP.EUR;
  const today = getTodayKey();

  const [title, setTitle] = useState(initialReminder?.title || '');
  const [category, setCategory] = useState<string>(
    initialReminder?.category || ExpenseCategory.Alimentation
  );
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(
    initialReminder?.paymentMethod || PaymentMethod.Especes
  );
  const [amountRaw, setAmountRaw] = useState(
    initialReminder?.estimatedAmount
      ? String(initialReminder.estimatedAmount).replace('.', ',')
      : ''
  );
  const [time, setTime] = useState(initialReminder?.time || '12:30');
  const [frequency, setFrequency] = useState<ReminderFrequency>(
    initialReminder?.frequency || ReminderFrequency.Quotidien
  );
  const [date, setDate] = useState(initialReminder?.date || today);
  const [enabled, setEnabled] = useState(initialReminder?.enabled ?? true);
  const [note, setNote] = useState(initialReminder?.note || '');
  const [error, setError] = useState('');
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const submittingRef = useRef(false);
  const sessionKeyRef = useRef<string>(
    `rem_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`
  );

  useEffect(() => {
    if (initialReminder) {
      setTitle(initialReminder.title);
      setCategory(initialReminder.category);
      setPaymentMethod(initialReminder.paymentMethod);
      setAmountRaw(
        initialReminder.estimatedAmount
          ? String(initialReminder.estimatedAmount).replace('.', ',')
          : ''
      );
      setTime(initialReminder.time);
      setFrequency(initialReminder.frequency);
      setDate(initialReminder.date || today);
      setEnabled(initialReminder.enabled);
      setNote(initialReminder.note || '');
      setError('');
      setConfirmingDelete(false);
    }
  }, [initialReminder, today]);

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (submittingRef.current) return;

    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setError('Indiquez un titre pour ce rappel.');
      return;
    }

    if (!/^\d{2}:\d{2}$/.test(time)) {
      setError('Heure invalide.');
      return;
    }

    let estimatedAmount: number | undefined;
    if (amountRaw.trim()) {
      const parsed = parseAmountInput(amountRaw);
      if (!Number.isFinite(parsed) || parsed <= 0) {
        setError('Montant estimé invalide.');
        return;
      }
      estimatedAmount =
        currencyMeta.decimals === 0
          ? Math.round(parsed)
          : Math.round(parsed * 100) / 100;
    }

    if (
      (frequency === ReminderFrequency.Unique || frequency === ReminderFrequency.Mensuel) &&
      !/^\d{4}-\d{2}-\d{2}$/.test(date)
    ) {
      setError('Date invalide.');
      return;
    }

    submittingRef.current = true;
    const key = sessionKeyRef.current;

    onSubmit({
      title: trimmedTitle.slice(0, MAX_TITLE_LENGTH),
      category,
      paymentMethod,
      estimatedAmount,
      time,
      frequency,
      date:
        frequency === ReminderFrequency.Unique || frequency === ReminderFrequency.Mensuel
          ? date
          : undefined,
      enabled,
      note: note.trim() ? note.trim().slice(0, MAX_NOTE_LENGTH) : undefined,
      idempotencyKey: key,
    });

    if (!initialReminder) {
      sessionKeyRef.current = `rem_${Date.now().toString(36)}_${Math.random()
        .toString(36)
        .slice(2, 8)}`;
    }
    window.setTimeout(() => {
      submittingRef.current = false;
    }, 350);
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4 sm:space-y-5" noValidate>
      {/* Title */}
      <div>
        <label
          htmlFor="reminder-title"
          className="mb-1.5 block text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]"
        >
          Tâche ou habitude
        </label>
        <input
          id="reminder-title"
          type="text"
          maxLength={MAX_TITLE_LENGTH}
          placeholder="Ex : Déjeuner, Transport matin, Loyer..."
          value={title}
          onChange={(e) => {
            setTitle(e.target.value);
            if (error) setError('');
          }}
          className="h-11 w-full rounded-md bg-[#F2F2F5] px-4 text-[12.5px] text-[#111113] placeholder:text-[#8E8E96] transition-colors focus:bg-[#E9E9EE] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#111113]/15 dark:bg-[#1F1F26] dark:text-[#F4F4F5] dark:placeholder:text-[#63636D] dark:focus:bg-[#272730] dark:focus-visible:ring-[#F4F4F5]/15"
        />
      </div>

      {/* Alarm Time & Estimated Amount */}
      <div className="grid grid-cols-2 gap-3">
        <div className="min-w-0">
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <label
              htmlFor="reminder-time"
              className="inline-flex items-center gap-1.5 whitespace-nowrap text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]"
            >
              <Clock className="h-3.5 w-3.5 shrink-0" />
              <span>Heure</span>
            </label>
            <button
              type="button"
              onClick={playAlarmChime}
              aria-label="Tester la sonnerie"
              title="Tester la sonnerie"
              className="inline-flex items-center gap-1 whitespace-nowrap text-[10.5px] font-medium text-[#059669] hover:underline dark:text-[#34D399]"
            >
              <Volume2 className="h-3 w-3 shrink-0" />
              <span>Son</span>
            </button>
          </div>
          <input
            id="reminder-time"
            type="time"
            value={time}
            onChange={(e) => setTime(e.target.value)}
            className="h-11 w-full rounded-md bg-[#F2F2F5] px-3.5 font-mono text-[12.5px] font-semibold text-[#111113] tabular-nums transition-colors focus:bg-[#E9E9EE] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#111113]/15 dark:bg-[#1F1F26] dark:text-[#F4F4F5] dark:focus:bg-[#272730] dark:focus-visible:ring-[#F4F4F5]/15"
          />
        </div>

        <div className="min-w-0">
          <label
            htmlFor="reminder-amount"
            className="mb-1.5 block whitespace-nowrap text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]"
          >
            Budget prévu
          </label>
          <div className="relative flex items-center">
            <input
              id="reminder-amount"
              type="text"
              inputMode="decimal"
              placeholder="Optionnel"
              value={amountRaw}
              onChange={(e) => {
                setAmountRaw(e.target.value.replace(/[^0-9.,]/g, ''));
                if (error) setError('');
              }}
              className="h-11 w-full rounded-md bg-[#F2F2F5] pl-3.5 pr-14 font-mono text-[12.5px] text-[#111113] tabular-nums placeholder:font-sans placeholder:text-[#8E8E96] transition-colors focus:bg-[#E9E9EE] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#111113]/15 dark:bg-[#1F1F26] dark:text-[#F4F4F5] dark:placeholder:text-[#63636D] dark:focus:bg-[#272730] dark:focus-visible:ring-[#F4F4F5]/15"
              autoComplete="off"
            />
            <span className="pointer-events-none absolute right-3.5 whitespace-nowrap text-[10.5px] font-semibold text-[#6E6E77] dark:text-[#A1A1AA]">
              {currencyMeta.symbol}
            </span>
          </div>
        </div>
      </div>

      {/* Frequency */}
      <div>
        <span className="mb-1.5 block text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
          Répétition
        </span>
        <div className="grid grid-cols-4 gap-1 rounded-md bg-[#F2F2F5] p-1 dark:bg-[#1B1B20]">
          {FREQUENCIES.map((freq) => {
            const active = frequency === freq;
            return (
              <button
                key={freq}
                type="button"
                onClick={() => setFrequency(freq)}
                className={`flex h-9 items-center justify-center whitespace-nowrap rounded px-1.5 text-[11px] font-medium transition-all ${
                  active
                    ? 'bg-white text-[#111113] shadow-[0_1px_2px_rgba(0,0,0,0.06)] dark:bg-[#2A2A32] dark:text-[#F4F4F5]'
                    : 'text-[#6E6E77] hover:text-[#111113] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]'
                }`}
              >
                {getFrequencyLabel(freq, true)}
              </button>
            );
          })}
        </div>
      </div>

      {(frequency === ReminderFrequency.Unique || frequency === ReminderFrequency.Mensuel) && (
        <div>
          <label
            htmlFor="reminder-date"
            className="mb-1.5 flex items-center gap-1 whitespace-nowrap text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]"
          >
            <Calendar className="h-3.5 w-3.5 shrink-0" />
            <span>
              {frequency === ReminderFrequency.Unique ? 'Date prévue' : 'Date de référence mensuelle'}
            </span>
          </label>
          <input
            id="reminder-date"
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="h-11 w-full rounded-md bg-[#F2F2F5] px-3.5 text-[12px] font-medium text-[#111113] tabular-nums transition-colors focus:bg-[#E9E9EE] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#111113]/15 dark:bg-[#1F1F26] dark:text-[#F4F4F5] dark:focus:bg-[#272730] dark:focus-visible:ring-[#F4F4F5]/15"
          />
        </div>
      )}

      {/* Category */}
      <div>
        <span className="mb-1.5 block text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
          Catégorie
        </span>
        <div className="grid grid-cols-4 gap-1.5 sm:gap-2">
          {CATEGORIES.map((cat) => {
            const isSelected = category === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCategory(cat.id)}
                className={`flex min-h-[54px] flex-col items-center justify-center gap-1 rounded-md px-1.5 py-1.5 text-center transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111113] dark:focus-visible:ring-[#F4F4F5] sm:min-h-[42px] sm:flex-row sm:justify-start sm:gap-2 sm:px-2.5 ${
                  isSelected
                    ? 'bg-[#111113] text-white dark:bg-[#F4F4F5] dark:text-[#0C0C0E]'
                    : 'bg-[#F2F2F5] text-[#27272A] hover:bg-[#E7E7EC] dark:bg-[#1F1F26] dark:text-[#E4E4E7] dark:hover:bg-[#272730]'
                }`}
              >
                <span
                  className="flex h-5 w-5 shrink-0 items-center justify-center"
                  style={isSelected ? undefined : { color: cat.color }}
                >
                  <CategoryIcon category={cat.id} className="h-[17px] w-[17px] sm:h-4 sm:w-4" strokeWidth={2} />
                </span>
                <span className="max-w-full truncate whitespace-nowrap text-[10.5px] font-medium sm:text-[11px]">
                  {cat.shortLabel}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Payment Method */}
      <div>
        <span className="mb-1.5 block text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
          Paiement par défaut
        </span>
        <div className="grid grid-cols-4 gap-1 rounded-md bg-[#F2F2F5] p-1 dark:bg-[#1B1B20]">
          {PAYMENT_METHODS.map((method) => {
            const isSelected = paymentMethod === method.id;
            return (
              <button
                key={method.id}
                type="button"
                onClick={() => setPaymentMethod(method.id)}
                className={`flex min-h-[44px] flex-col items-center justify-center gap-1 rounded px-1.5 transition-all duration-150 sm:min-h-[38px] sm:flex-row sm:gap-1.5 ${
                  isSelected
                    ? 'bg-white text-[#111113] shadow-[0_1px_2px_rgba(0,0,0,0.06)] dark:bg-[#2A2A32] dark:text-[#F4F4F5]'
                    : 'text-[#6E6E77] hover:text-[#111113] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]'
                }`}
              >
                <PaymentIcon method={method.id} />
                <span className="whitespace-nowrap text-[10px] font-medium sm:text-[10.5px]">
                  {getShortPaymentText(method.id)}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Note */}
      <div>
        <label
          htmlFor="reminder-note"
          className="mb-1.5 block text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]"
        >
          Note
        </label>
        <input
          id="reminder-note"
          type="text"
          maxLength={MAX_NOTE_LENGTH}
          placeholder="Message affiché lors du rappel..."
          value={note}
          onChange={(e) => setNote(e.target.value)}
          className="h-11 w-full rounded-md bg-[#F2F2F5] px-4 text-[12px] text-[#111113] placeholder:text-[#8E8E96] transition-colors focus:bg-[#E9E9EE] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#111113]/15 dark:bg-[#1F1F26] dark:text-[#F4F4F5] dark:placeholder:text-[#63636D] dark:focus:bg-[#272730] dark:focus-visible:ring-[#F4F4F5]/15"
        />
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-md bg-[#FFF1F2] px-3.5 py-2.5 text-[12px] font-medium text-[#BE123C] dark:bg-[#4C0519]/45 dark:text-[#FDA4AF]"
        >
          {error}
        </div>
      )}

      <div className="flex gap-2.5 pt-1">
        <button
          type="submit"
          className="nb-btn-accent flex h-12 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-md px-5 text-[12.5px] font-semibold transition-all active:scale-[0.985]"
        >
          <Check className="h-4 w-4 shrink-0" strokeWidth={2.2} />
          <span>{initialReminder ? 'Enregistrer' : 'Programmer'}</span>
        </button>

        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="flex h-12 shrink-0 items-center justify-center whitespace-nowrap rounded-md bg-[#F2F2F5] px-4 text-[12px] font-medium text-[#3F3F46] hover:bg-[#E7E7EC] dark:bg-[#22222A] dark:text-[#E4E4E7] dark:hover:bg-[#2B2B34]"
          >
            Annuler
          </button>
        )}
      </div>

      {initialReminder && onDelete && (
        <div className="pt-2">
          {confirmingDelete ? (
            <div className="flex items-center justify-between gap-2 rounded-md bg-[#FFF1F2] px-3.5 py-2.5 dark:bg-[#4C0519]/40">
              <span className="whitespace-nowrap text-[12px] font-medium text-[#BE123C] dark:text-[#FDA4AF]">
                Supprimer ce rappel ?
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmingDelete(false)}
                  className="h-9 whitespace-nowrap rounded bg-white px-3.5 text-xs font-medium text-[#3F3F46] dark:bg-[#222228] dark:text-[#E4E4E7]"
                >
                  Non
                </button>
                <button
                  type="button"
                  onClick={() => onDelete(initialReminder.id)}
                  className="h-9 whitespace-nowrap rounded bg-[#E11D48] px-3.5 text-xs font-semibold text-white hover:bg-[#BE123C]"
                >
                  Oui
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmingDelete(true)}
              className="flex h-10 w-full items-center justify-center gap-2 whitespace-nowrap rounded-md bg-[#FFF1F2]/70 text-[12px] font-medium text-[#E11D48] transition-colors hover:bg-[#FFF1F2] dark:bg-[#4C0519]/25 dark:text-[#FB7185] dark:hover:bg-[#4C0519]/40"
            >
              <Trash2 className="h-4 w-4 shrink-0" />
              <span>Supprimer</span>
            </button>
          )}
        </div>
      )}
    </form>
  );
}
