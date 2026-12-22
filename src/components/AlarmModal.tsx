import { BellRing, Check, Clock, Plus, X } from 'lucide-react';
import { CurrencyCode, CustomCategory, ReminderTask, getCategoryMeta } from '../types/expense';
import { formatCurrency, formatTimeDisplay } from '../utils/format';
import { CategoryIcon } from './CategoryIcon';

interface AlarmModalProps {
  reminder: ReminderTask;
  currency: CurrencyCode;
  customCategories?: CustomCategory[];
  onLogExpense: (reminder: ReminderTask) => void;
  onSnooze: (reminder: ReminderTask, minutes: number) => void;
  onMarkDone: (reminder: ReminderTask) => void;
  onDismiss: () => void;
}

export function AlarmModal({
  reminder,
  currency,
  customCategories = [],
  onLogExpense,
  onSnooze,
  onMarkDone,
  onDismiss,
}: AlarmModalProps) {
  const cat = getCategoryMeta(reminder.category, customCategories);

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="alarm-modal-title"
      className="fixed inset-0 z-[90] flex items-end justify-center bg-black/55 pl-[calc(1rem+env(safe-area-inset-left))] pr-[calc(1rem+env(safe-area-inset-right))] pt-[calc(1rem+env(safe-area-inset-top))] pb-[calc(1.5rem+env(safe-area-inset-bottom))] backdrop-blur-sm sm:items-center"
    >
      <div className="w-full max-w-sm overflow-hidden rounded-lg bg-[#141418] text-white shadow-[0_28px_72px_-16px_rgba(0,0,0,0.65)]">
        <div className="flex items-center justify-between px-5 pb-1 pt-4">
          <div className="flex items-center gap-2 text-[11px] font-semibold text-[#34D399]">
            <BellRing className="h-4 w-4 animate-bounce" strokeWidth={2.2} />
            <span className="whitespace-nowrap">Rappel · {formatTimeDisplay(reminder.time)}</span>
          </div>
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Fermer"
            className="flex h-8 w-8 items-center justify-center rounded bg-white/[0.06] text-white/70 transition-colors hover:bg-white/[0.12] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="px-5 py-6 text-center">
          <div
            className="mx-auto flex h-13 w-13 items-center justify-center rounded-lg bg-white/[0.08]"
            style={{ color: cat.color }}
          >
            <CategoryIcon
              category={reminder.category}
              customCategories={customCategories}
              className="h-6 w-6"
              strokeWidth={2}
            />
          </div>

          <h2
            id="alarm-modal-title"
            className="mt-4 text-[21px] font-bold tracking-tight text-white"
          >
            {reminder.title}
          </h2>

          <p className="mt-1.5 text-[12px] text-white/60">
            {reminder.note || `Pensez à noter votre dépense « ${cat.shortLabel} ».`}
          </p>

          {reminder.estimatedAmount ? (
            <div className="mt-4 font-mono text-[24px] font-bold tracking-[-0.03em] text-white tabular-nums">
              {formatCurrency(reminder.estimatedAmount, currency)}
            </div>
          ) : null}
        </div>

        <div className="space-y-2 p-4 pt-1">
          <button
            type="button"
            onClick={() => onLogExpense(reminder)}
            className="flex h-12 w-full items-center justify-center gap-2 whitespace-nowrap rounded-md bg-white px-4 text-[12.5px] font-semibold text-[#111113] transition-transform hover:bg-[#F4F4F5] active:scale-[0.985]"
          >
            <Plus className="h-4 w-4 shrink-0" strokeWidth={2.4} />
            <span>
              {reminder.estimatedAmount ? 'Enregistrer la dépense' : 'Saisir le montant'}
            </span>
          </button>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => onSnooze(reminder, 10)}
              className="flex h-10 items-center justify-center gap-1.5 whitespace-nowrap rounded-md bg-white/[0.08] px-3 text-[12px] font-medium text-white/90 transition-colors hover:bg-white/[0.14]"
            >
              <Clock className="h-3.5 w-3.5 shrink-0" />
              <span>+10 min</span>
            </button>
            <button
              type="button"
              onClick={() => onMarkDone(reminder)}
              className="flex h-10 items-center justify-center gap-1.5 whitespace-nowrap rounded-md bg-white/[0.08] px-3 text-[12px] font-medium text-white/90 transition-colors hover:bg-white/[0.14]"
            >
              <Check className="h-3.5 w-3.5 shrink-0" />
              <span>Déjà fait</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
