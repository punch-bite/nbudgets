import { useMemo, useState } from 'react';
import {
  Bell,
  BellOff,
  BellRing,
  Check,
  Clock,
  List,
  Plus,
  Receipt,
  Volume2,
} from 'lucide-react';
import { Tilt3DCard } from './Tilt3DCard';
import {
  CurrencyCode,
  CustomCategory,
  ReminderTask,
  getCategoryMeta,
} from '../types/expense';
import { formatCurrency, formatTimeDisplay, getTodayKey } from '../utils/format';
import {
  NotificationPermissionState,
  getNextUpcomingReminder,
  getReminderScheduleMeta,
  isReminderCompletedToday,
  isReminderDueOnDate,
  playAlarmChime,
  timeToMinutes,
} from '../utils/alarm';
import { CategoryIcon } from './CategoryIcon';

type ReminderFilter = 'tout' | 'a_faire' | 'faites' | 'pauses';

interface RemindersViewProps {
  reminders: ReminderTask[];
  currency: CurrencyCode;
  customCategories?: CustomCategory[];
  notificationPermission: NotificationPermissionState;
  onRequestNotification: () => void;
  onNewReminder: () => void;
  onEditReminder: (reminder: ReminderTask) => void;
  onToggleEnabled: (reminder: ReminderTask) => void;
  onToggleDoneToday: (reminder: ReminderTask) => void;
  onLogFromReminder: (reminder: ReminderTask) => void;
}

export function RemindersView({
  reminders,
  currency,
  customCategories = [],
  notificationPermission,
  onRequestNotification,
  onNewReminder,
  onEditReminder,
  onToggleEnabled,
  onToggleDoneToday,
  onLogFromReminder,
}: RemindersViewProps) {
  const [filter, setFilter] = useState<ReminderFilter>('tout');
  const todayKey = getTodayKey();

  const stats = useMemo(() => {
    const activeCount = reminders.filter((r) => r.enabled).length;
    const dueToday = reminders.filter((r) => r.enabled && isReminderDueOnDate(r, todayKey));
    const doneTodayCount = dueToday.filter((r) => isReminderCompletedToday(r, todayKey)).length;
    const nextReminder = getNextUpcomingReminder(reminders);
    return {
      activeCount,
      dueTodayCount: dueToday.length,
      doneTodayCount,
      nextReminder,
    };
  }, [reminders, todayKey]);

  const progressPercent =
    stats.dueTodayCount > 0 ? Math.round((stats.doneTodayCount / stats.dueTodayCount) * 100) : 0;

  const filteredReminders = useMemo(() => {
    return reminders
      .filter((r) => {
        const done = isReminderCompletedToday(r, todayKey);
        if (filter === 'a_faire') return r.enabled && !done;
        if (filter === 'faites') return done;
        if (filter === 'pauses') return !r.enabled;
        return true;
      })
      .sort((a, b) => {
        if (a.enabled !== b.enabled) return a.enabled ? -1 : 1;
        return timeToMinutes(a.time) - timeToMinutes(b.time);
      });
  }, [reminders, filter, todayKey]);

  const filterTabs: { id: ReminderFilter; label: string; icon: typeof List }[] = [
    { id: 'tout', label: 'Tout', icon: List },
    { id: 'a_faire', label: 'À faire', icon: Bell },
    { id: 'faites', label: 'Faites', icon: Check },
    { id: 'pauses', label: 'Pauses', icon: Clock },
  ];

  const notifLabel =
    notificationPermission === 'granted'
      ? 'Notif. actives'
      : notificationPermission === 'denied'
        ? 'Notif. bloquées'
        : 'Activer notif.';

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Header */}
      <div className="flex items-center justify-between gap-3 px-0.5">
        <div className="min-w-0">
          <h1 className="nb-text-reveal truncate whitespace-nowrap text-[19px] font-bold tracking-[-0.03em] text-[#111113] dark:text-[#F4F4F5] sm:text-[22px]">
            Rappels
          </h1>
          <p className="nb-text-reveal-delay mt-0.5 hidden whitespace-nowrap text-[12px] text-[#6E6E77] dark:text-[#A1A1AA] sm:block">
            Alarmes locales pour vos repas, transports et factures.
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={playAlarmChime}
            aria-label="Tester la sonnerie"
            title="Tester la sonnerie"
            className="nb-nav-item flex h-10 w-10 items-center justify-center rounded-md bg-white text-[#3F3F46] shadow-[0_2px_10px_-4px_rgba(17,17,19,0.08)] transition-colors hover:bg-[#FAFAFC] dark:bg-[#16161A] dark:text-[#E4E4E7] dark:shadow-none dark:hover:bg-[#1F1F26]"
          >
            <Volume2 className="h-4 w-4" strokeWidth={1.9} />
          </button>

          <button
            type="button"
            onClick={onNewReminder}
            aria-label="Nouveau rappel"
            title="Nouveau rappel"
            className="nb-btn-accent nb-nav-item inline-flex h-10 w-10 items-center justify-center gap-1.5 whitespace-nowrap rounded-md text-[12px] font-semibold transition-all active:scale-[0.985] sm:w-auto sm:px-4"
          >
            <Plus className="h-4 w-4 shrink-0" strokeWidth={2.2} />
            <span className="hidden sm:inline">Nouveau</span>
          </button>
        </div>
      </div>

      {/* Borderless Obsidian Summary Strip */}
      <Tilt3DCard maxTilt={3.5} className="nb-card-enter nb-stagger-1 rounded-lg">
        <section className="overflow-hidden rounded-lg bg-[linear-gradient(145deg,#1C1C21_0%,#101013_100%)] text-white shadow-[0_18px_40px_-20px_rgba(17,17,19,0.45)] dark:bg-[linear-gradient(145deg,#1F1F27_0%,#15151A_100%)] dark:shadow-none">
        <div className="flex flex-col gap-4 px-5 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-[11px] font-medium text-white/55">
              <BellRing className="h-3.5 w-3.5 shrink-0 text-[#34D399]" />
              <span className="truncate whitespace-nowrap">
                {stats.nextReminder
                  ? `Prochaine · ${formatTimeDisplay(stats.nextReminder.time)}`
                  : stats.activeCount > 0
                    ? 'Toutes les alarmes du jour sont passées'
                    : 'Aucune alarme prévue'}
              </span>
            </div>
            <div className="mt-1.5 truncate text-[18px] font-bold leading-tight tracking-[-0.03em] text-white sm:text-[21px]">
              {stats.nextReminder
                ? stats.nextReminder.title
                : stats.dueTodayCount > 0
                  ? `${stats.doneTodayCount} / ${stats.dueTodayCount} faites aujourd'hui`
                  : 'Programmez vos habitudes'}
            </div>
            <div className="mt-1 flex items-center gap-2 whitespace-nowrap text-[11px] text-white/55 tabular-nums">
              <span>
                {stats.activeCount} {stats.activeCount > 1 ? 'actives' : 'active'}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {stats.doneTodayCount}/{stats.dueTodayCount} ce jour
              </span>
            </div>
          </div>

          {notificationPermission !== 'unsupported' && (
            <button
              type="button"
              onClick={onRequestNotification}
              disabled={notificationPermission === 'granted'}
              className={`inline-flex h-10 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-md px-4 text-[11px] font-semibold transition-colors ${
                notificationPermission === 'granted'
                  ? 'bg-[#34D399]/15 text-[#34D399]'
                  : notificationPermission === 'denied'
                    ? 'bg-[#FB7185]/15 text-[#FDA4AF]'
                    : 'bg-white text-[#111113] hover:bg-[#F4F4F5]'
              }`}
            >
              {notificationPermission === 'granted' ? (
                <Bell className="h-3.5 w-3.5 shrink-0" />
              ) : notificationPermission === 'denied' ? (
                <BellOff className="h-3.5 w-3.5 shrink-0" />
              ) : (
                <Bell className="h-3.5 w-3.5 shrink-0" />
              )}
              <span>{notifLabel}</span>
            </button>
          )}
        </div>

        <div className="h-1 w-full bg-white/10">
          <div
            className="h-full bg-[#34D399] transition-all duration-300"
            style={{ width: `${progressPercent}%` }}
          />
        </div>
      </section>
      </Tilt3DCard>

      {/* Filter Segmented Control */}
      <div
        className="nb-card-enter nb-stagger-2 grid grid-cols-4 rounded-md bg-white/75 p-1 shadow-[0_1px_8px_-4px_rgba(17,17,19,0.06)] dark:bg-[#16161A] dark:shadow-none sm:inline-flex"
        role="tablist"
        aria-label="Filtrer les rappels"
      >
        {filterTabs.map((tab) => {
          const active = filter === tab.id;
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              aria-label={tab.label}
              title={tab.label}
              onClick={() => setFilter(tab.id)}
              className={`flex h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded px-3 text-[11px] font-medium transition-all sm:px-4 sm:text-[12px] ${
                active
                  ? 'bg-[#111113] text-white dark:bg-[#F4F4F5] dark:text-[#0C0C0E]'
                  : 'text-[#6E6E77] hover:text-[#111113] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]'
              }`}
            >
              <Icon className="h-4 w-4 shrink-0 sm:h-3.5 sm:w-3.5" strokeWidth={2} />
              <span className="hidden sm:inline">{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Reminders Task List */}
      {filteredReminders.length === 0 ? (
        <div className="flex flex-col items-center rounded-lg bg-white px-6 py-12 text-center shadow-[0_2px_14px_-6px_rgba(17,17,19,0.06)] dark:bg-[#16161A] dark:shadow-none">
          <div className="flex h-12 w-12 items-center justify-center rounded-md bg-[#F2F2F5] text-[#6E6E77] dark:bg-[#222228] dark:text-[#A1A1AA]">
            <Bell className="h-5 w-5" strokeWidth={1.8} />
          </div>
          <h2 className="mt-3.5 whitespace-nowrap text-[14px] font-semibold text-[#111113] dark:text-[#F4F4F5]">
            {reminders.length === 0 ? 'Pas encore de rappel' : 'Rien dans ce filtre'}
          </h2>
          <p className="mt-1 max-w-sm text-[12px] text-[#6E6E77] dark:text-[#A1A1AA]">
            {reminders.length === 0
              ? 'Programmez une alarme pour vos repas, trajets ou factures récurrentes.'
              : 'Changez de filtre ou ajoutez un nouveau rappel.'}
          </p>
          <button
            type="button"
            onClick={onNewReminder}
            className="mt-5 inline-flex h-10 items-center gap-1.5 whitespace-nowrap rounded-md bg-[#111113] px-5 text-[12px] font-semibold text-white transition-all hover:bg-[#27272A] dark:bg-[#F4F4F5] dark:text-[#0C0C0E] dark:hover:bg-white"
          >
            <Plus className="h-4 w-4" strokeWidth={2.2} />
            <span>Ajouter un rappel</span>
          </button>
        </div>
      ) : (
        <section
          key={filter}
          className="nb-subtab-enter overflow-hidden rounded-lg bg-white py-1.5 shadow-[0_2px_14px_-6px_rgba(17,17,19,0.06)] dark:bg-[#16161A] dark:shadow-none"
        >
          {filteredReminders.map((reminder) => {
            const cat = getCategoryMeta(reminder.category, customCategories);
            const done = isReminderCompletedToday(reminder, todayKey);
            const scheduleMeta = getReminderScheduleMeta(reminder);

            return (
              <div
                key={reminder.id}
                className={`nb-row-enter flex items-center gap-2.5 px-3 py-3 transition-colors hover:bg-[#F7F7FA] dark:hover:bg-[#1C1C23] sm:gap-3.5 sm:px-5 sm:py-3.5 ${
                  !reminder.enabled ? 'opacity-55' : ''
                }`}
              >
                <button
                  type="button"
                  onClick={() => onToggleDoneToday(reminder)}
                  aria-label={done ? 'Marquer comme à faire' : 'Marquer comme fait'}
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded transition-colors hover:bg-[#ECECF1] dark:hover:bg-[#25252E]"
                >
                  <span
                    className={`flex h-5 w-5 items-center justify-center rounded-md transition-colors ${
                      done
                        ? 'bg-[#059669] text-white dark:bg-[#34D399] dark:text-[#0C0C0E]'
                        : 'bg-[#E9E9EE] dark:bg-[#2B2B34]'
                    }`}
                  >
                    {done && <Check className="h-3.5 w-3.5" strokeWidth={2.8} />}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => onEditReminder(reminder)}
                  className="flex min-w-0 flex-1 items-center gap-3 text-left focus-visible:outline-none"
                >
                  <div
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-[#F2F2F5] dark:bg-[#222228]"
                    style={{ color: cat.color }}
                  >
                    <CategoryIcon
                      category={reminder.category}
                      customCategories={customCategories}
                      className="h-[18px] w-[18px]"
                      strokeWidth={1.9}
                    />
                  </div>

                  <div className="min-w-0 flex-1">
                    <div
                      className={`truncate text-[12.5px] font-semibold tracking-tight ${
                        done
                          ? 'text-[#A1A1AA] line-through dark:text-[#71717A]'
                          : 'text-[#111113] dark:text-[#F4F4F5]'
                      }`}
                    >
                      {reminder.title}
                    </div>
                    <div className="mt-0.5 flex items-center gap-1.5 overflow-hidden whitespace-nowrap text-[11px] text-[#6E6E77] dark:text-[#A1A1AA]">
                      <span className="inline-flex shrink-0 items-center gap-1 font-mono font-medium text-[#111113] tabular-nums dark:text-[#E4E4E7]">
                        <Clock className="h-3 w-3 shrink-0 text-[#8E8E96] dark:text-[#71717A]" />
                        {formatTimeDisplay(reminder.time)}
                      </span>
                      <span className="text-[#D4D4D8] dark:text-[#3F3F46]" aria-hidden="true">
                        ·
                      </span>
                      <span className="truncate">{scheduleMeta}</span>
                      {reminder.estimatedAmount ? (
                        <>
                          <span className="shrink-0 text-[#D4D4D8] dark:text-[#3F3F46]" aria-hidden="true">
                            ·
                          </span>
                          <span className="shrink-0 font-mono tabular-nums">
                            {formatCurrency(reminder.estimatedAmount, currency, true)}
                          </span>
                        </>
                      ) : null}
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => onLogFromReminder(reminder)}
                  aria-label={`Enregistrer la dépense ${reminder.title}`}
                  title="Enregistrer en dépense"
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-[#F2F2F5] text-[#3F3F46] transition-colors hover:bg-[#E4E4EA] hover:text-[#111113] dark:bg-[#22222A] dark:text-[#D4D4D8] dark:hover:bg-[#2D2D36] dark:hover:text-[#F4F4F5]"
                >
                  <Receipt className="h-4 w-4" strokeWidth={1.9} />
                </button>

                <button
                  type="button"
                  role="switch"
                  aria-checked={reminder.enabled}
                  aria-label={reminder.enabled ? 'Mettre en pause' : 'Activer l’alarme'}
                  onClick={() => onToggleEnabled(reminder)}
                  className={`relative flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111113] dark:focus-visible:ring-[#F4F4F5] ${
                    reminder.enabled
                      ? 'bg-[#111113] dark:bg-[#34D399]'
                      : 'bg-[#E1E1E7] dark:bg-[#2D2D36]'
                  }`}
                >
                  <span
                    className={`h-5 w-5 rounded-full bg-white shadow-sm transition-transform duration-150 ${
                      reminder.enabled ? 'translate-x-5 dark:bg-[#0C0C0E]' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>
            );
          })}
        </section>
      )}
    </div>
  );
}
