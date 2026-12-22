import {
  CATEGORY_MAP,
  Expense,
  ExpenseCategory,
  PaymentMethod,
  ReminderFrequency,
  ReminderTask,
} from '../types/expense';
import { formatDateCompact, getTodayKey, parseDateKey } from './format';
import {
  isNativeApp,
  requestNativeNotificationPermission,
  sendNativeInstantNotification,
} from './native';

export type NotificationPermissionState = 'granted' | 'denied' | 'default' | 'unsupported';

export function getNotificationPermission(): NotificationPermissionState {
  if (isNativeApp()) {
    // Updated asynchronously via checkNativeNotificationPermission inside App.tsx
    return 'default';
  }
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return 'unsupported';
  }
  return Notification.permission;
}

export async function requestNotificationPermission(): Promise<NotificationPermissionState> {
  if (isNativeApp()) {
    return requestNativeNotificationPermission();
  }
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return 'unsupported';
  }
  try {
    const result = await Notification.requestPermission();
    return result;
  } catch {
    return Notification.permission;
  }
}

export function sendSystemNotification(title: string, body: string): void {
  if (isNativeApp()) {
    void sendNativeInstantNotification(title, body);
    return;
  }
  if (typeof window === 'undefined' || typeof Notification === 'undefined') return;
  if (Notification.permission !== 'granted') return;
  try {
    new Notification(title, {
      body,
      tag: `n-budget-${title}`,
      silent: false,
    });
  } catch {
    // Ignore blocked notifications in restricted iFrames
  }
}

/**
 * Synthesizes a clean, gentle 2-note chime via Web Audio API.
 * 100% offline — requires no external audio files.
 */
export function playAlarmChime(): void {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const notes = [
      { freq: 587.33, start: 0, duration: 0.28 }, // D5
      { freq: 880.0, start: 0.16, duration: 0.42 }, // A5
    ];

    for (const note of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(note.freq, now + note.start);

      gain.gain.setValueAtTime(0.0001, now + note.start);
      gain.gain.exponentialRampToValueAtTime(0.18, now + note.start + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + note.start + note.duration);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + note.start);
      osc.stop(now + note.start + note.duration + 0.05);
    }

    window.setTimeout(() => {
      void ctx.close();
    }, 1200);
  } catch {
    // Autoplay blocked or audio unavailable
  }
}

export function getFrequencyLabel(frequency: ReminderFrequency, short = false): string {
  switch (frequency) {
    case ReminderFrequency.Quotidien:
      return short ? 'Quotid.' : 'Quotidien';
    case ReminderFrequency.Semaine:
      return 'Lun–Ven';
    case ReminderFrequency.Mensuel:
      return 'Mensuel';
    case ReminderFrequency.Unique:
      return short ? '1 fois' : 'Unique';
  }
}

export function getReminderScheduleMeta(reminder: ReminderTask): string {
  if (reminder.frequency === ReminderFrequency.Unique && reminder.date) {
    return formatDateCompact(reminder.date);
  }
  if (reminder.frequency === ReminderFrequency.Mensuel && reminder.date) {
    const day = Number(reminder.date.split('-')[2]);
    if (Number.isFinite(day) && day > 0) {
      return `Le ${day} / mois`;
    }
  }
  return getFrequencyLabel(reminder.frequency);
}

export function isReminderDueOnDate(reminder: ReminderTask, dateKey: string): boolean {
  const target = parseDateKey(dateKey);
  const dayOfWeek = target.getDay(); // 0=Sun..6=Sat

  switch (reminder.frequency) {
    case ReminderFrequency.Quotidien:
      return true;
    case ReminderFrequency.Semaine:
      return dayOfWeek >= 1 && dayOfWeek <= 5;
    case ReminderFrequency.Mensuel: {
      const anchor = reminder.date ? parseDateKey(reminder.date) : new Date(reminder.createdAt);
      return target.getDate() === anchor.getDate();
    }
    case ReminderFrequency.Unique:
      return reminder.date === dateKey;
    default:
      return false;
  }
}

export function isReminderCompletedToday(reminder: ReminderTask, todayKey = getTodayKey()): boolean {
  return reminder.completedDate === todayKey;
}

export function timeToMinutes(timeStr: string): number {
  const [h, m] = timeStr.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

export function getNextUpcomingReminder(
  reminders: ReminderTask[],
  now: Date = new Date()
): ReminderTask | null {
  const todayKey = getTodayKey();
  const nowMinutes = now.getHours() * 60 + now.getMinutes();

  const dueToday = reminders
    .filter(
      (r) =>
        r.enabled &&
        isReminderDueOnDate(r, todayKey) &&
        !isReminderCompletedToday(r, todayKey) &&
        timeToMinutes(r.time) >= nowMinutes
    )
    .sort((a, b) => timeToMinutes(a.time) - timeToMinutes(b.time));

  return dueToday[0] || null;
}

export interface ReminderPreset {
  title: string;
  category: string;
  paymentMethod: PaymentMethod;
  time: string;
  frequency: ReminderFrequency;
  estimatedAmount?: number;
  source?: 'habit' | 'preset';
}

export const DEFAULT_REMINDER_PRESETS: ReminderPreset[] = [
  {
    title: 'Petit-déjeuner',
    category: ExpenseCategory.Alimentation,
    paymentMethod: PaymentMethod.Especes,
    time: '08:00',
    frequency: ReminderFrequency.Quotidien,
    source: 'preset',
  },
  {
    title: 'Transport matin',
    category: ExpenseCategory.Transport,
    paymentMethod: PaymentMethod.Especes,
    time: '07:45',
    frequency: ReminderFrequency.Semaine,
    source: 'preset',
  },
  {
    title: 'Déjeuner',
    category: ExpenseCategory.Alimentation,
    paymentMethod: PaymentMethod.Carte,
    time: '12:30',
    frequency: ReminderFrequency.Quotidien,
    source: 'preset',
  },
  {
    title: 'Dîner',
    category: ExpenseCategory.Alimentation,
    paymentMethod: PaymentMethod.Carte,
    time: '20:00',
    frequency: ReminderFrequency.Quotidien,
    source: 'preset',
  },
  {
    title: 'Factures / Loyer',
    category: ExpenseCategory.Logement,
    paymentMethod: PaymentMethod.Virement,
    time: '09:00',
    frequency: ReminderFrequency.Mensuel,
    source: 'preset',
  },
];

/**
 * Analyzes local expenses to surface smart reminder suggestions based on
 * categories the user actually logs repeatedly (no AI / 100% offline).
 */
export function buildHabitSuggestions(
  expenses: Expense[],
  existingReminders: ReminderTask[]
): ReminderPreset[] {
  const existingTitles = new Set(existingReminders.map((r) => r.title.toLowerCase().trim()));
  const suggestions: ReminderPreset[] = [];

  if (expenses.length >= 2) {
    const grouped = new Map<
      string,
      { count: number; totalAmount: number; minutes: number[]; payment: PaymentMethod; label: string }
    >();

    for (const e of expenses) {
      const entry = grouped.get(e.category) || {
        count: 0,
        totalAmount: 0,
        minutes: [],
        payment: e.paymentMethod,
        label: CATEGORY_MAP[e.category]?.shortLabel || e.category,
      };
      entry.count += 1;
      entry.totalAmount += e.amount;
      if (e.time && /^\d{2}:\d{2}$/.test(e.time)) {
        entry.minutes.push(timeToMinutes(e.time));
      }
      entry.payment = e.paymentMethod;
      grouped.set(e.category, entry);
    }

    const sortedGroups = Array.from(grouped.entries())
      .filter(([, stats]) => stats.count >= 2)
      .sort((a, b) => b[1].count - a[1].count)
      .slice(0, 2);

    for (const [category, stats] of sortedGroups) {
      const avgMinutes =
        stats.minutes.length > 0
          ? Math.round(stats.minutes.reduce((a, b) => a + b, 0) / stats.minutes.length / 15) * 15
          : category === ExpenseCategory.Alimentation
            ? 12 * 60 + 30
            : 8 * 60;
      const clampedMinutes = Math.min(Math.max(avgMinutes, 6 * 60), 22 * 60 + 45);
      const hh = String(Math.floor(clampedMinutes / 60)).padStart(2, '0');
      const mm = String(clampedMinutes % 60).padStart(2, '0');
      const title =
        category === ExpenseCategory.Alimentation
          ? 'Repas habituel'
          : category === ExpenseCategory.Transport
            ? 'Transport quotidien'
            : CATEGORY_MAP[category]?.shortLabel || category;

      if (!existingTitles.has(title.toLowerCase())) {
        suggestions.push({
          title,
          category,
          paymentMethod: stats.payment,
          time: `${hh}:${mm}`,
          frequency:
            category === ExpenseCategory.Logement
              ? ReminderFrequency.Mensuel
              : ReminderFrequency.Quotidien,
          estimatedAmount: Math.round(stats.totalAmount / stats.count),
          source: 'habit',
        });
      }
    }
  }

  for (const preset of DEFAULT_REMINDER_PRESETS) {
    if (suggestions.length >= 4) break;
    if (
      !existingTitles.has(preset.title.toLowerCase()) &&
      !suggestions.some((s) => s.title.toLowerCase() === preset.title.toLowerCase())
    ) {
      suggestions.push(preset);
    }
  }

  return suggestions;
}
