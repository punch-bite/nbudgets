import { Capacitor } from '@capacitor/core';
import { LocalNotifications, LocalNotificationSchema } from '@capacitor/local-notifications';
import { SplashScreen } from '@capacitor/splash-screen';
import { StatusBar, Style } from '@capacitor/status-bar';
import { CurrencyCode, ReminderFrequency, ReminderTask, ThemeMode } from '../types/expense';
import { formatCurrency } from './format';

export function isNativeApp(): boolean {
  return Capacitor.isNativePlatform();
}

export function getNativePlatform(): string {
  return Capacitor.getPlatform();
}

/**
 * Syncs native Android/iOS status bar text contrast and background with N Budget's theme.
 * Safely no-ops on web browsers and PWAs.
 */
export async function syncNativeStatusBar(theme: ThemeMode): Promise<void> {
  if (!isNativeApp()) return;
  try {
    const isDark = theme === 'dark';
    // Style.Dark = light icons/text for dark backgrounds; Style.Light = dark icons for light backgrounds.
    await StatusBar.setStyle({ style: isDark ? Style.Dark : Style.Light });
    if (getNativePlatform() === 'android') {
      await StatusBar.setBackgroundColor({ color: isDark ? '#0C0C0E' : '#F2F2F5' });
    }
  } catch {
    // Ignore on older OS versions or Android 15+ edge-to-edge restrictions
  }
}

/**
 * Dismisses the native Capacitor launch screen cleanly once React mounts.
 */
export async function hideNativeSplash(): Promise<void> {
  if (!isNativeApp()) return;
  try {
    await SplashScreen.hide({ fadeOutDuration: 220 });
  } catch {
    // Ignore if already hidden
  }
}

/**
 * Checks native OS notification permission status.
 */
export async function checkNativeNotificationPermission(): Promise<'granted' | 'denied' | 'default'> {
  if (!isNativeApp()) return 'default';
  try {
    const status = await LocalNotifications.checkPermissions();
    if (status.display === 'granted') return 'granted';
    if (status.display === 'denied') return 'denied';
    return 'default';
  } catch {
    return 'default';
  }
}

/**
 * Requests native OS notification permissions on Android 13+ / iOS.
 */
export async function requestNativeNotificationPermission(): Promise<'granted' | 'denied' | 'default'> {
  if (!isNativeApp()) return 'default';
  try {
    const status = await LocalNotifications.requestPermissions();
    if (status.display === 'granted') return 'granted';
    if (status.display === 'denied') return 'denied';
    return 'default';
  } catch {
    return 'default';
  }
}

/**
 * Fires an immediate native OS notification (e.g. when a reminder rings while foregrounded).
 */
export async function sendNativeInstantNotification(title: string, body: string): Promise<void> {
  if (!isNativeApp()) return;
  try {
    const perm = await checkNativeNotificationPermission();
    if (perm !== 'granted') return;
    const id = Math.floor((Date.now() % 2_000_000_000) + 1);
    await LocalNotifications.schedule({
      notifications: [
        {
          id,
          title,
          body,
          schedule: { at: new Date(Date.now() + 250) },
        },
      ],
    });
  } catch {
    // Non-fatal
  }
}

function stableNotificationId(key: string): number {
  let hash = 0;
  for (let i = 0; i < key.length; i++) {
    hash = (hash * 31 + key.charCodeAt(i)) | 0;
  }
  const positive = Math.abs(hash) % 2_000_000_000;
  return positive === 0 ? 1 : positive;
}

/**
 * Syncs all enabled N Budget reminders to native OS scheduled notifications
 * so alarms trigger reliably on Android/iOS even when the app is closed.
 */
export async function syncNativeReminders(
  reminders: ReminderTask[],
  currency: CurrencyCode
): Promise<void> {
  if (!isNativeApp()) return;
  try {
    const perm = await checkNativeNotificationPermission();
    if (perm !== 'granted') return;

    await LocalNotifications.cancelAll();

    const notifications: LocalNotificationSchema[] = [];
    const now = Date.now();

    for (const r of reminders) {
      if (!r.enabled) continue;
      const [hStr, mStr] = r.time.split(':');
      const hour = Number(hStr);
      const minute = Number(mStr);
      if (!Number.isFinite(hour) || !Number.isFinite(minute)) continue;

      const body =
        r.note ||
        (r.estimatedAmount && r.estimatedAmount > 0
          ? `Dépense prévue : ${formatCurrency(r.estimatedAmount, currency)}`
          : 'Pensez à enregistrer votre dépense.');

      if (r.frequency === ReminderFrequency.Quotidien) {
        notifications.push({
          id: stableNotificationId(r.id),
          title: `N Budget · ${r.title}`,
          body,
          schedule: {
            on: { hour, minute },
            repeats: true,
            allowWhileIdle: true,
          },
        });
      } else if (r.frequency === ReminderFrequency.Semaine) {
        // Schedule Mon (2) through Fri (6) in Capacitor weekday convention (1=Sun..7=Sat)
        for (const weekday of [2, 3, 4, 5, 6]) {
          notifications.push({
            id: stableNotificationId(`${r.id}-wd-${weekday}`),
            title: `N Budget · ${r.title}`,
            body,
            schedule: {
              on: { weekday, hour, minute },
              repeats: true,
              allowWhileIdle: true,
            },
          });
        }
      } else if (r.frequency === ReminderFrequency.Mensuel && r.date) {
        const day = Number(r.date.split('-')[2]);
        if (Number.isFinite(day) && day >= 1 && day <= 31) {
          notifications.push({
            id: stableNotificationId(r.id),
            title: `N Budget · ${r.title}`,
            body,
            schedule: {
              on: { day, hour, minute },
              repeats: true,
              allowWhileIdle: true,
            },
          });
        }
      } else if (r.frequency === ReminderFrequency.Unique && r.date) {
        const [y, m, d] = r.date.split('-').map(Number);
        const at = new Date(y, m - 1, d, hour, minute, 0, 0);
        if (at.getTime() > now) {
          notifications.push({
            id: stableNotificationId(r.id),
            title: `N Budget · ${r.title}`,
            body,
            schedule: {
              at,
              allowWhileIdle: true,
            },
          });
        }
      }
    }

    if (notifications.length > 0) {
      await LocalNotifications.schedule({ notifications });
    }
  } catch {
    // Keep web fallback running without crashing
  }
}
