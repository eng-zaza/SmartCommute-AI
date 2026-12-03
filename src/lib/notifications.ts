import type { AppSettings, DeparturePlan } from '@/types';
import type { Translator } from '@/i18n';
import { formatClock, zonedDateTimeToISO } from './time';

export function notificationsSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export async function requestNotificationPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (!notificationsSupported()) return 'unsupported';
  if (Notification.permission === 'granted' || Notification.permission === 'denied') {
    return Notification.permission;
  }
  try {
    return await Notification.requestPermission();
  } catch {
    return 'denied';
  }
}

export async function showLocalNotification(title: string, body: string, tag?: string): Promise<boolean> {
  if (!notificationsSupported() || Notification.permission !== 'granted') return false;
  try {
    if ('serviceWorker' in navigator) {
      const registration = await navigator.serviceWorker.ready.catch(() => null);
      if (registration?.showNotification) {
        await registration.showNotification(title, {
          body,
          tag,
          icon: `${import.meta.env.BASE_URL}icons/icon-192.png`,
          badge: `${import.meta.env.BASE_URL}icons/icon-192.png`,
        });
        return true;
      }
    }
    new Notification(title, { body, tag });
    return true;
  } catch {
    return false;
  }
}

export interface ReminderTimer {
  id: number;
  label: string;
}

/**
 * Schedules reminders only while this page is alive. This limitation is shown
 * in Settings; ICS export is provided for reliable OS-level calendar alerts.
 */
export function schedulePlanReminders(
  plan: DeparturePlan,
  settings: AppSettings,
  t: Translator,
): () => void {
  if (!settings.notificationsEnabled || !notificationsSupported() || Notification.permission !== 'granted') {
    return () => undefined;
  }
  if (!plan.isUniversityDay || !plan.lecture) return () => undefined;
  const timers: number[] = [];
  const now = Date.now();
  const schedule = (targetISO: string | null, offsetMinutes: number, title: string, body: string, tag: string) => {
    if (!targetISO) return;
    const target = new Date(targetISO).getTime() - offsetMinutes * 60000;
    const delay = target - now;
    if (delay <= 0 || delay > 24 * 60 * 60 * 1000) return;
    timers.push(
      window.setTimeout(() => {
        void showLocalNotification(title, body, tag);
      }, delay),
    );
  };
  schedule(
    plan.wakeISO,
    settings.notifyMinutesBeforeWake,
    t('notifications.wakeTitle'),
    t('notifications.bodyWake', {
      time: plan.recommendedWake ?? '',
      departure: plan.recommendedDeparture ?? '',
    }),
    'wake',
  );
  schedule(
    plan.departureISO,
    settings.notifyMinutesBeforeDeparture,
    t('notifications.departTitle'),
    t('notifications.bodyDepart', {
      time: plan.recommendedDeparture ?? '',
      route: plan.route?.name ?? '',
    }),
    'departure',
  );
  schedule(
    zonedDateTimeToISO(plan.date, plan.lecture.startTime),
    30,
    t('notifications.lectureTitle'),
    t('notifications.bodyLecture', {
      subject: plan.lecture.subject,
      time: formatClock(plan.lecture.startTime, settings.timeFormat),
      location: plan.lecture.location,
    }),
    'lecture',
  );
  return () => timers.forEach((timer) => window.clearTimeout(timer));
}
