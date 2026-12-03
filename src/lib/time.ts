import { TIMEZONE, WEEKDAY_NAMES_AR, WEEKDAY_NAMES_EN } from './constants';
import type { AppLanguage, TimeFormat, Weekday } from '@/types';

let displayLanguage: AppLanguage = 'en';

export function setDisplayLanguage(language: AppLanguage): void {
  displayLanguage = language;
}

const partsFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

export interface ZonedParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  weekday: Weekday;
}

export function getZonedParts(instant: Date | string | number = new Date()): ZonedParts {
  const date = instant instanceof Date ? instant : new Date(instant);
  const map: Record<string, string> = {};
  for (const part of partsFormatter.formatToParts(date)) {
    if (part.type !== 'literal') map[part.type] = part.value;
  }
  const year = Number(map.year);
  const month = Number(map.month);
  const day = Number(map.day);
  const hour = Number(map.hour);
  const minute = Number(map.minute);
  const second = Number(map.second);
  // Weekday derived from the Cairo calendar date (noon UTC is safely inside it).
  const weekday = new Date(Date.UTC(year, month - 1, day, 12)).getUTCDay() as Weekday;
  return { year, month, day, hour, minute, second, weekday };
}

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

export function dateKeyFromParts(parts: Pick<ZonedParts, 'year' | 'month' | 'day'>): string {
  return `${parts.year}-${pad(parts.month)}-${pad(parts.day)}`;
}

export function todayKey(now: Date = new Date()): string {
  return dateKeyFromParts(getZonedParts(now));
}

export function isValidDateKey(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T12:00:00Z`));
}

export function isValidTime(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{2}:\d{2}$/.test(value)) return false;
  const [h, m] = value.split(':').map(Number);
  return h >= 0 && h < 24 && m >= 0 && m < 60;
}

export function parseDateKey(dateKey: string): { year: number; month: number; day: number } {
  const [year, month, day] = dateKey.split('-').map(Number);
  return { year, month, day };
}

/** Convert a wall-clock date/time in Africa/Cairo to a UTC instant, DST-safe. */
export function zonedDateTimeToISO(dateKey: string, time: string): string {
  const { year, month, day } = parseDateKey(dateKey);
  const [hour, minute] = time.split(':').map(Number);
  let candidate = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
  for (let i = 0; i < 4; i += 1) {
    const offset = getOffsetMs(candidate);
    const next = Date.UTC(year, month - 1, day, hour, minute, 0, 0) - offset;
    if (next === candidate) break;
    candidate = next;
  }
  return new Date(candidate).toISOString();
}

function getOffsetMs(utcMs: number): number {
  const parts = getZonedParts(utcMs);
  const asUtc = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
  return asUtc - Math.floor(utcMs / 1000) * 1000;
}

export function addDaysToDateKey(dateKey: string, days: number): string {
  const { year, month, day } = parseDateKey(dateKey);
  const d = new Date(Date.UTC(year, month - 1, day + days, 12));
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

export function weekdayOfDateKey(dateKey: string): Weekday {
  const { year, month, day } = parseDateKey(dateKey);
  return new Date(Date.UTC(year, month - 1, day, 12)).getUTCDay() as Weekday;
}

export function weekdayName(weekday: Weekday, language: 'en' | 'ar', short = false): string {
  if (language === 'ar') return short ? ['أحد', 'اثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة', 'سبت'][weekday] : WEEKDAY_NAMES_AR[weekday];
  return short ? ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][weekday] : WEEKDAY_NAMES_EN[weekday];
}

export function minutesOfDayFromTime(time: string): number {
  const [h, m] = time.split(':').map(Number);
  return h * 60 + m;
}

export function timeFromMinutes(total: number): string {
  const normalized = ((Math.round(total) % 1440) + 1440) % 1440;
  return `${pad(Math.floor(normalized / 60))}:${pad(normalized % 60)}`;
}

export function formatClock(time: string, format: TimeFormat = '12', language: AppLanguage = displayLanguage): string {
  if (!isValidTime(time)) return '—';
  const [h, m] = time.split(':').map(Number);
  if (format === '24') return `${pad(h)}:${pad(m)}`;
  if (language === 'ar') {
    const suffix = h >= 12 ? 'م' : 'ص';
    const hour12 = h % 12 === 0 ? 12 : h % 12;
    return `\u200e${hour12}:${pad(m)} ${suffix}`;
  }
  const suffix = h >= 12 ? 'PM' : 'AM';
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12}:${pad(m)} ${suffix}`;
}

export function formatInstantTime(iso: string, format: TimeFormat = '12', language: AppLanguage = displayLanguage): string {
  const parts = getZonedParts(iso);
  return formatClock(`${pad(parts.hour)}:${pad(parts.minute)}`, format, language);
}

export function formatMinutesDuration(min: number, language: AppLanguage = displayLanguage): string {
  const rounded = Math.max(0, Math.round(min));
  const h = Math.floor(rounded / 60);
  const m = rounded % 60;
  if (language === 'ar') {
    if (h && m) return `\u200e${h} س ${m} د`;
    if (h) return `\u200e${h} ساعة`;
    return `\u200e${m} دقيقة`;
  }
  if (h && m) return `${h} hr ${m} min`;
  if (h) return `${h} hr`;
  return `${m} min`;
}

export function formatDurationShort(min: number, language: AppLanguage = displayLanguage): string {
  const rounded = Math.max(0, Math.round(min));
  const h = Math.floor(rounded / 60);
  const m = rounded % 60;
  if (language === 'ar') {
    if (h && m) return `\u200e${h} س ${m} د`;
    if (h) return `\u200e${h} س`;
    return `\u200e${m} د`;
  }
  return h ? `${h}h ${m}m` : `${m}m`;
}

export function formatDateLong(dateKey: string, language: 'en' | 'ar' = 'en'): string {
  const { year, month, day } = parseDateKey(dateKey);
  const locale = language === 'ar' ? 'ar-EG' : 'en-GB';
  return new Intl.DateTimeFormat(locale, {
    timeZone: TIMEZONE,
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date(Date.UTC(year, month - 1, day, 12)));
}

export function formatDateShort(dateKey: string, language: 'en' | 'ar' = 'en'): string {
  const { year, month, day } = parseDateKey(dateKey);
  return new Intl.DateTimeFormat(language === 'ar' ? 'ar-EG' : 'en-GB', {
    timeZone: TIMEZONE,
    day: 'numeric',
    month: 'short',
  }).format(new Date(Date.UTC(year, month - 1, day, 12)));
}

export function dateKeyOfISO(iso: string): string {
  return todayKey(new Date(iso));
}

export function formatDayMonth(date: Date = new Date(), language: 'en' | 'ar' = 'en'): string {
  return new Intl.DateTimeFormat(language === 'ar' ? 'ar-EG' : 'en-GB', {
    timeZone: TIMEZONE,
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(date);
}

export function diffMinutes(fromISO: string, toISO: string): number {
  return (new Date(toISO).getTime() - new Date(fromISO).getTime()) / 60000;
}

export function isPast(iso: string, now = Date.now()): boolean {
  return new Date(iso).getTime() <= now;
}

export function minutesUntil(iso: string, now = Date.now()): number {
  return (new Date(iso).getTime() - now) / 60000;
}

export function relativeCountdown(iso: string, now = Date.now(), language: 'en' | 'ar' = 'en'): string {
  const mins = Math.round(minutesUntil(iso, now));
  if (language === 'ar') {
    if (mins <= 0) return 'الآن';
    if (mins < 60) return `بعد ${mins} دقيقة`;
    return `بعد ${Math.floor(mins / 60)} س ${mins % 60} د`;
  }
  if (mins <= 0) return 'now';
  if (mins < 60) return `in ${mins} min`;
  return `in ${Math.floor(mins / 60)}h ${mins % 60}m`;
}

export function dateTimeLabel(iso: string, language: 'en' | 'ar', format: TimeFormat): string {
  return `${formatDateShort(dateKeyOfISO(iso), language)} · ${formatInstantTime(iso, format)}`;
}

/** Cairo local date and day for a JS date at a number of days from now. */
export function upcomingDate(daysFromToday: number, now = new Date()): { dateKey: string; weekday: Weekday } {
  const dateKey = addDaysToDateKey(todayKey(now), daysFromToday);
  return { dateKey, weekday: weekdayOfDateKey(dateKey) };
}

export function nowMinutesInCairo(now = new Date()): number {
  const p = getZonedParts(now);
  return p.hour * 60 + p.minute;
}
