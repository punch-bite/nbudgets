import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Banknote,
  Calendar,
  Check,
  Clock,
  CreditCard,
  FolderKanban,
  Smartphone,
  Trash2,
  Wallet,
} from 'lucide-react';
import {
  BudgetProject,
  CURRENCY_MAP,
  CurrencyCode,
  CustomCategory,
  DEFAULT_WALLETS,
  EntryType,
  Expense,
  ExpenseCategory,
  PAYMENT_METHODS,
  PaymentMethod,
  WalletAccount,
  getAllCategories,
  inferWalletIdFromPayment,
} from '../types/expense';
import {
  getCurrentTimeString,
  getTodayKey,
  parseAmountInput,
  shiftDateKey,
} from '../utils/format';
import { CategoryIcon } from './CategoryIcon';
import { SelectField } from './SelectField';

export interface ExpenseFormValues {
  type: EntryType;
  amount: number;
  label: string;
  category: string;
  paymentMethod: PaymentMethod;
  walletId?: string;
  projectId?: string;
  date: string;
  time?: string;
  note?: string;
  idempotencyKey?: string;
}

interface ExpenseFormProps {
  currency: CurrencyCode;
  defaultDate?: string;
  initialExpense?: Expense | null;
  prefill?: Partial<ExpenseFormValues> | null;
  customCategories?: CustomCategory[];
  wallets?: WalletAccount[];
  projects?: BudgetProject[];
  onSubmit: (values: ExpenseFormValues) => void;
  onCancel?: () => void;
  onDelete?: (id: string) => void;
  submitLabel?: string;
  compact?: boolean;
}

const MAX_LABEL_LENGTH = 80;
const MAX_NOTE_LENGTH = 240;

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

export function ExpenseForm({
  currency,
  defaultDate,
  initialExpense,
  prefill,
  customCategories = [],
  wallets = DEFAULT_WALLETS,
  projects = [],
  onSubmit,
  onCancel,
  onDelete,
  submitLabel,
  compact = false,
}: ExpenseFormProps) {
  const currencyMeta = CURRENCY_MAP[currency] || CURRENCY_MAP.EUR;
  const today = getTodayKey();
  const yesterday = shiftDateKey(today, -1);

  const allCategories = useMemo(
    () => getAllCategories(customCategories),
    [customCategories]
  );

  const initialPayment =
    initialExpense?.paymentMethod || prefill?.paymentMethod || PaymentMethod.Carte;

  const [entryType, setEntryType] = useState<EntryType>(
    initialExpense?.type === 'income' || prefill?.type === 'income' ? 'income' : 'expense'
  );
  const [amountRaw, setAmountRaw] = useState<string>(
    initialExpense
      ? String(initialExpense.amount).replace('.', ',')
      : prefill?.amount
        ? String(prefill.amount).replace('.', ',')
        : ''
  );
  const [label, setLabel] = useState<string>(initialExpense?.label || prefill?.label || '');
  const [category, setCategory] = useState<string>(
    initialExpense?.category || prefill?.category || ExpenseCategory.Alimentation
  );
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(initialPayment);
  const [walletId, setWalletId] = useState<string>(
    initialExpense?.walletId ||
      prefill?.walletId ||
      inferWalletIdFromPayment(initialPayment, wallets)
  );
  const [walletTouched, setWalletTouched] = useState<boolean>(
    Boolean(initialExpense?.walletId || prefill?.walletId)
  );
  const [projectId, setProjectId] = useState<string>(
    initialExpense?.projectId || prefill?.projectId || ''
  );
  const [date, setDate] = useState<string>(
    initialExpense?.date || prefill?.date || defaultDate || today
  );
  const [time, setTime] = useState<string>(
    initialExpense?.time || prefill?.time || getCurrentTimeString()
  );
  const [note, setNote] = useState<string>(initialExpense?.note || prefill?.note || '');
  const [error, setError] = useState<string>('');
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const submittingRef = useRef(false);
  const sessionKeyRef = useRef<string>(
    `exp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`
  );

  const selectableProjects = useMemo(
    () => projects.filter((p) => p.status === 'actif' || p.id === projectId),
    [projects, projectId]
  );

  useEffect(() => {
    if (initialExpense) {
      setEntryType(initialExpense.type === 'income' ? 'income' : 'expense');
      setAmountRaw(String(initialExpense.amount).replace('.', ','));
      setLabel(initialExpense.label);
      setCategory(initialExpense.category);
      setPaymentMethod(initialExpense.paymentMethod);
      setWalletId(
        initialExpense.walletId || inferWalletIdFromPayment(initialExpense.paymentMethod, wallets)
      );
      setWalletTouched(true);
      setProjectId(initialExpense.projectId || '');
      setDate(initialExpense.date);
      setTime(initialExpense.time || getCurrentTimeString());
      setNote(initialExpense.note || '');
      setError('');
      setConfirmingDelete(false);
    } else if (prefill) {
      const nextPay = prefill.paymentMethod || PaymentMethod.Carte;
      setEntryType(prefill.type === 'income' ? 'income' : 'expense');
      setAmountRaw(prefill.amount ? String(prefill.amount).replace('.', ',') : '');
      setLabel(prefill.label || '');
      setCategory(prefill.category || ExpenseCategory.Alimentation);
      setPaymentMethod(nextPay);
      setWalletId(prefill.walletId || inferWalletIdFromPayment(nextPay, wallets));
      setWalletTouched(Boolean(prefill.walletId));
      setProjectId(prefill.projectId || '');
      setDate(prefill.date || defaultDate || today);
      setTime(prefill.time || getCurrentTimeString());
      setNote(prefill.note || '');
      setError('');
      setConfirmingDelete(false);
    } else if (defaultDate) {
      setDate(defaultDate);
    }
  }, [initialExpense, prefill, defaultDate, today, wallets]);

  const handlePaymentSelect = (method: PaymentMethod) => {
    setPaymentMethod(method);
    if (!walletTouched) {
      setWalletId(inferWalletIdFromPayment(method, wallets));
    }
  };

  const handleAmountChange = (value: string) => {
    const filtered = value.replace(/[^0-9.,]/g, '');
    setAmountRaw(filtered);
    if (error) setError('');
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (submittingRef.current) return;

    const parsedAmount = parseAmountInput(amountRaw);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setError('Montant invalide.');
      return;
    }

    const trimmedLabel = label.trim();
    if (!trimmedLabel) {
      setError('Libellé requis.');
      return;
    }

    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      setError('Date invalide.');
      return;
    }

    submittingRef.current = true;
    const key = sessionKeyRef.current;

    const roundedAmount =
      currencyMeta.decimals === 0
        ? Math.round(parsedAmount)
        : Math.round(parsedAmount * 100) / 100;

    onSubmit({
      type: entryType,
      amount: roundedAmount,
      label: trimmedLabel.slice(0, MAX_LABEL_LENGTH),
      category,
      paymentMethod,
      walletId: walletId || inferWalletIdFromPayment(paymentMethod, wallets),
      projectId: projectId || undefined,
      date,
      time: time || undefined,
      note: note.trim() ? note.trim().slice(0, MAX_NOTE_LENGTH) : undefined,
      idempotencyKey: key,
    });

    if (!initialExpense) {
      setAmountRaw('');
      setLabel('');
      setNote('');
      setProjectId(prefill?.projectId || '');
      setTime(getCurrentTimeString());
      setError('');
      sessionKeyRef.current = `exp_${Date.now().toString(36)}_${Math.random()
        .toString(36)
        .slice(2, 8)}`;
    }

    window.setTimeout(() => {
      submittingRef.current = false;
    }, 350);
  };

  const isIncome = entryType === 'income';

  return (
    <form onSubmit={handleSubmit} className={compact ? 'space-y-4' : 'space-y-5'} noValidate>
      {/* Entry Type Segmented Toggle */}
      <div className="grid grid-cols-2 gap-1 rounded-md bg-[#F2F2F5] p-1 dark:bg-[#1B1B20]">
        <button
          type="button"
          onClick={() => setEntryType('expense')}
          className={`flex h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded text-[11px] font-semibold transition-all ${
            !isIncome
              ? 'bg-white text-[#111113] shadow-[0_1px_2px_rgba(0,0,0,0.06)] dark:bg-[#2A2A32] dark:text-[#F4F4F5]'
              : 'text-[#6E6E77] hover:text-[#111113] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]'
          }`}
        >
          <ArrowUpRight className="h-3.5 w-3.5 shrink-0" strokeWidth={2.2} />
          <span>Dépense</span>
        </button>
        <button
          type="button"
          onClick={() => setEntryType('income')}
          className={`flex h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded text-[11px] font-semibold transition-all ${
            isIncome
              ? 'bg-[#059669] text-white shadow-[0_1px_2px_rgba(5,150,105,0.28)] dark:bg-[#10B981] dark:text-[#0C0C0E]'
              : 'text-[#6E6E77] hover:text-[#111113] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]'
          }`}
        >
          <ArrowDownLeft className="h-3.5 w-3.5 shrink-0" strokeWidth={2.2} />
          <span>Revenu</span>
        </button>
      </div>

      <div>
        <label
          htmlFor="expense-amount"
          className="mb-1.5 block text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]"
        >
          Montant
        </label>
        <div className="relative flex items-center">
          <input
            id="expense-amount"
            type="text"
            inputMode="decimal"
            placeholder={currencyMeta.decimals === 0 ? '0' : '0,00'}
            value={amountRaw}
            onChange={(e) => handleAmountChange(e.target.value)}
            className={`h-14 w-full rounded-md bg-[#F2F2F5] pl-4 pr-16 font-mono text-2xl font-bold tracking-tight tabular-nums placeholder:text-[#B4B4BE] transition-colors focus:bg-[#E9E9EE] focus:outline-none focus-visible:ring-2 dark:bg-[#1F1F26] dark:placeholder:text-[#52525B] dark:focus:bg-[#272730] sm:h-16 sm:pl-4 sm:pr-20 sm:text-3xl ${
              isIncome
                ? 'text-[#059669] focus-visible:ring-[#059669]/25 dark:text-[#34D399]'
                : 'text-[#111113] focus-visible:ring-[#111113]/15 dark:text-[#F4F4F5] dark:focus-visible:ring-[#F4F4F5]/15'
            }`}
            autoComplete="off"
          />
          <span className="pointer-events-none absolute right-4 whitespace-nowrap text-sm font-semibold text-[#6E6E77] dark:text-[#A1A1AA]">
            {currencyMeta.symbol}
          </span>
        </div>
      </div>

      <div>
        <label
          htmlFor="expense-label"
          className="mb-1.5 block text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]"
        >
          Libellé
        </label>
        <input
          id="expense-label"
          type="text"
          maxLength={MAX_LABEL_LENGTH}
          placeholder={isIncome ? 'Salaire, prime, remboursement...' : 'Courses, repas, taxi...'}
          value={label}
          onChange={(e) => {
            setLabel(e.target.value);
            if (error) setError('');
          }}
          className="h-11 w-full rounded-md bg-[#F2F2F5] px-4 text-[12.5px] text-[#111113] placeholder:text-[#8E8E96] transition-colors focus:bg-[#E9E9EE] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#111113]/15 dark:bg-[#1F1F26] dark:text-[#F4F4F5] dark:placeholder:text-[#63636D] dark:focus:bg-[#272730] dark:focus-visible:ring-[#F4F4F5]/15 sm:h-12"
        />
      </div>

      <div>
        <span className="mb-2 block text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
          Catégorie
        </span>
        <div className="grid grid-cols-4 gap-1.5 sm:gap-2">
          {allCategories.map((cat) => {
            const isSelected = category === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCategory(cat.id)}
                className={`flex min-h-[58px] flex-col items-center justify-center gap-1 rounded-md px-2 py-2 text-center transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111113] dark:focus-visible:ring-[#F4F4F5] sm:min-h-[44px] sm:flex-row sm:justify-start sm:gap-2 sm:px-3 ${
                  isSelected
                    ? isIncome
                      ? 'bg-[#059669] text-white dark:bg-[#10B981] dark:text-[#0C0C0E]'
                      : 'bg-[#111113] text-white dark:bg-[#F4F4F5] dark:text-[#0C0C0E]'
                    : 'bg-[#F2F2F5] text-[#27272A] hover:bg-[#E7E7EC] dark:bg-[#1F1F26] dark:text-[#E4E4E7] dark:hover:bg-[#272730]'
                }`}
              >
                <span
                  className="flex h-5 w-5 shrink-0 items-center justify-center"
                  style={isSelected ? undefined : { color: cat.color }}
                >
                  <CategoryIcon
                    category={cat.id}
                    customCategories={customCategories}
                    className="h-[17px] w-[17px] sm:h-4 sm:w-4"
                    strokeWidth={2}
                  />
                </span>
                <span className="max-w-full truncate whitespace-nowrap text-[10.5px] font-medium sm:text-[11px]">
                  {cat.shortLabel}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="min-w-0">
          <label
            htmlFor="expense-date"
            className="mb-1.5 flex items-center justify-between gap-2 text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]"
          >
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
              <Calendar className="h-3.5 w-3.5 shrink-0" />
              <span>Date</span>
            </span>
            <span className="inline-flex items-center gap-1.5 text-[10.5px]">
              <button
                type="button"
                onClick={() => setDate(today)}
                className={`whitespace-nowrap transition-colors ${
                  date === today
                    ? 'font-semibold text-[#111113] dark:text-[#F4F4F5]'
                    : 'text-[#A1A1AA] hover:text-[#111113] dark:text-[#71717A] dark:hover:text-[#F4F4F5]'
                }`}
              >
                Auj.
              </button>
              <span className="text-[#D4D4D8] dark:text-[#3F3F46]" aria-hidden="true">
                ·
              </span>
              <button
                type="button"
                onClick={() => setDate(yesterday)}
                className={`whitespace-nowrap transition-colors ${
                  date === yesterday
                    ? 'font-semibold text-[#111113] dark:text-[#F4F4F5]'
                    : 'text-[#A1A1AA] hover:text-[#111113] dark:text-[#71717A] dark:hover:text-[#F4F4F5]'
                }`}
              >
                Hier
              </button>
            </span>
          </label>
          <input
            id="expense-date"
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="h-11 w-full rounded-md bg-[#F2F2F5] px-3.5 text-[12px] font-medium text-[#111113] tabular-nums transition-colors focus:bg-[#E9E9EE] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#111113]/15 dark:bg-[#1F1F26] dark:text-[#F4F4F5] dark:focus:bg-[#272730] dark:focus-visible:ring-[#F4F4F5]/15"
          />
        </div>

        <div className="min-w-0">
          <label
            htmlFor="expense-time"
            className="mb-1.5 flex items-center gap-1.5 whitespace-nowrap text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]"
          >
            <Clock className="h-3.5 w-3.5 shrink-0" />
            <span>Heure</span>
          </label>
          <input
            id="expense-time"
            type="time"
            value={time}
            onChange={(e) => setTime(e.target.value)}
            className="h-11 w-full rounded-md bg-[#F2F2F5] px-3.5 text-[12px] font-medium text-[#111113] tabular-nums transition-colors focus:bg-[#E9E9EE] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#111113]/15 dark:bg-[#1F1F26] dark:text-[#F4F4F5] dark:focus:bg-[#272730] dark:focus-visible:ring-[#F4F4F5]/15"
          />
        </div>
      </div>

      <div>
        <span className="mb-2 block text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
          Paiement
        </span>
        <div className="grid grid-cols-4 gap-1 rounded-md bg-[#F2F2F5] p-1 dark:bg-[#1B1B20]">
          {PAYMENT_METHODS.map((method) => {
            const isSelected = paymentMethod === method.id;
            return (
              <button
                key={method.id}
                type="button"
                onClick={() => handlePaymentSelect(method.id)}
                className={`flex min-h-[46px] flex-col items-center justify-center gap-1 rounded px-1.5 transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111113] dark:focus-visible:ring-[#F4F4F5] sm:min-h-[38px] sm:flex-row sm:gap-1.5 ${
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

      {wallets.length > 0 && (
        <div>
          <label
            htmlFor="expense-wallet"
            className="mb-1.5 block text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]"
          >
            Portefeuille
          </label>
          <SelectField
            id="expense-wallet"
            value={walletId}
            onChange={(e) => {
              setWalletId(e.target.value);
              setWalletTouched(true);
            }}
            leadingIcon={<Wallet className="h-4 w-4" />}
          >
            {wallets.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </SelectField>
        </div>
      )}

      {selectableProjects.length > 0 && (
        <div>
          <label
            htmlFor="expense-project"
            className="mb-1.5 block text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]"
          >
            Projet lié (optionnel)
          </label>
          <SelectField
            id="expense-project"
            value={projectId}
            onChange={(e) => setProjectId(e.target.value)}
            leadingIcon={<FolderKanban className="h-4 w-4" />}
          >
            <option value="">Aucun projet</option>
            {selectableProjects.map((proj) => (
              <option key={proj.id} value={proj.id}>
                {proj.name}
                {proj.status === 'termine'
                  ? ' (terminé)'
                  : proj.status === 'archive'
                    ? ' (archivé)'
                    : ''}
              </option>
            ))}
          </SelectField>
        </div>
      )}

      {!compact && (
        <div>
          <label
            htmlFor="expense-note"
            className="mb-1.5 block text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]"
          >
            Note
          </label>
          <textarea
            id="expense-note"
            rows={2}
            maxLength={MAX_NOTE_LENGTH}
            placeholder="Détail optionnel..."
            value={note}
            onChange={(e) => setNote(e.target.value)}
            className="w-full resize-none rounded-md bg-[#F2F2F5] px-4 py-3 text-sm text-[#111113] placeholder:text-[#8E8E96] transition-colors focus:bg-[#E9E9EE] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#111113]/15 dark:bg-[#1F1F26] dark:text-[#F4F4F5] dark:placeholder:text-[#63636D] dark:focus:bg-[#272730] dark:focus-visible:ring-[#F4F4F5]/15"
          />
        </div>
      )}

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
          className={`flex h-12 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-md px-5 text-[12.5px] font-semibold transition-all duration-150 active:scale-[0.985] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 ${
            isIncome
              ? 'bg-[#059669] text-white hover:bg-[#047857] focus-visible:ring-[#059669] dark:bg-[#10B981] dark:text-[#0C0C0E] dark:hover:bg-[#34D399]'
              : 'nb-btn-accent'
          }`}
        >
          <Check className="h-4 w-4 shrink-0" strokeWidth={2.2} />
          <span>
            {submitLabel ||
              (initialExpense
                ? 'Enregistrer'
                : isIncome
                  ? 'Ajouter le revenu'
                  : 'Ajouter')}
          </span>
        </button>

        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="flex h-12 shrink-0 items-center justify-center whitespace-nowrap rounded-md bg-[#F2F2F5] px-4 text-[12px] font-medium text-[#3F3F46] transition-colors hover:bg-[#E7E7EC] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111113] dark:bg-[#22222A] dark:text-[#E4E4E7] dark:hover:bg-[#2B2B34] dark:focus-visible:ring-[#F4F4F5]"
          >
            Annuler
          </button>
        )}
      </div>

      {initialExpense && onDelete && (
        <div className="pt-2">
          {confirmingDelete ? (
            <div className="flex items-center justify-between gap-2 rounded-md bg-[#FFF1F2] px-3.5 py-2.5 dark:bg-[#4C0519]/40">
              <span className="whitespace-nowrap text-[12px] font-medium text-[#BE123C] dark:text-[#FDA4AF]">
                Supprimer ?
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
                  onClick={() => onDelete(initialExpense.id)}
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
