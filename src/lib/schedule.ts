import type {
  AppSettings,
  CommuteRoute,
  LectureOccurrence,
  ScheduleEntry,
  ScheduleOverride,
  Weekday,
} from '@/types';
import { addDaysToDateKey, weekdayOfDateKey } from './time';
import { uid } from './id';

export function getLecturesForDate(
  dateKey: string,
  schedules: ScheduleEntry[],
  overrides: ScheduleOverride[],
  settings: AppSettings,
): LectureOccurrence[] {
  const weekday = weekdayOfDateKey(dateKey);
  const dateOverrides = overrides.filter((override) => override.date === dateKey);
  if (dateOverrides.some((override) => override.action === 'holiday')) return [];

  let lectures: LectureOccurrence[] = schedules
    .filter((entry) => entry.weekday === weekday && !entry.cancelled)
    .map((entry) => ({
      lectureId: entry.id,
      date: dateKey,
      subject: entry.subject,
      startTime: entry.startTime,
      endTime: entry.endTime,
      location: entry.location,
      routeId: entry.routeId ?? null,
      preparationMin: entry.preparationMin ?? settings.preparationMin,
      source: 'weekly' as const,
      cancelled: false,
    }));

  const cancelledAll = dateOverrides.some(
    (override) => override.action === 'cancelled' && !override.lectureId,
  );
  if (cancelledAll) lectures = [];

  for (const override of dateOverrides) {
    if (override.action === 'cancelled') {
      if (override.lectureId) {
        lectures = lectures.filter((lecture) => lecture.lectureId !== override.lectureId);
      } else {
        lectures = [];
      }
    } else if (override.action === 'modified' && override.lectureId) {
      lectures = lectures.map((lecture) => {
        if (lecture.lectureId !== override.lectureId) return lecture;
        return {
          ...lecture,
          subject: override.subject?.trim() || lecture.subject,
          startTime: override.startTime || lecture.startTime,
          endTime: override.endTime || lecture.endTime,
          location: override.location?.trim() || lecture.location,
          routeId: override.routeId !== undefined ? override.routeId : lecture.routeId,
          preparationMin: override.preparationMin ?? lecture.preparationMin,
          overrideNote: override.notes,
        };
      });
    } else if (override.action === 'extra') {
      if (!override.startTime || !override.endTime) continue;
      lectures.push({
        lectureId: override.lectureId || uid('override-lecture'),
        date: dateKey,
        subject: override.subject?.trim() || 'Extra lecture',
        startTime: override.startTime,
        endTime: override.endTime,
        location: override.location?.trim() || '',
        routeId: override.routeId ?? null,
        preparationMin: override.preparationMin ?? settings.preparationMin,
        source: 'extra',
        cancelled: false,
        overrideNote: override.notes,
      });
    }
  }

  return lectures
    .filter((lecture) => !lecture.cancelled)
    .sort((a, b) => a.startTime.localeCompare(b.startTime));
}

export function firstLectureForDate(
  dateKey: string,
  schedules: ScheduleEntry[],
  overrides: ScheduleOverride[],
  settings: AppSettings,
): LectureOccurrence | null {
  return getLecturesForDate(dateKey, schedules, overrides, settings)[0] ?? null;
}

export function nextUniversityDay(
  fromDateKey: string,
  schedules: ScheduleEntry[],
  overrides: ScheduleOverride[],
  settings: AppSettings,
  maxLookahead = 21,
): { dateKey: string; lecture: LectureOccurrence } | null {
  for (let offset = 1; offset <= maxLookahead; offset += 1) {
    const dateKey = addDaysToDateKey(fromDateKey, offset);
    const lecture = firstLectureForDate(dateKey, schedules, overrides, settings);
    if (lecture) return { dateKey, lecture };
  }
  return null;
}

export function universityDayForDate(
  dateKey: string,
  schedules: ScheduleEntry[],
  overrides: ScheduleOverride[],
  settings: AppSettings,
): boolean {
  return Boolean(firstLectureForDate(dateKey, schedules, overrides, settings));
}

export function scheduleForWeekday(schedules: ScheduleEntry[], weekday: Weekday): ScheduleEntry[] {
  return schedules
    .filter((entry) => entry.weekday === weekday)
    .sort((a, b) => a.startTime.localeCompare(b.startTime));
}

export function defaultRouteForLecture(
  lecture: LectureOccurrence,
  routes: CommuteRoute[],
  settings: AppSettings,
): CommuteRoute | null {
  if (lecture.routeId) {
    const route = routes.find((item) => item.id === lecture.routeId);
    if (route) return route;
  }
  if (settings.preferredRouteId) {
    const route = routes.find((item) => item.id === settings.preferredRouteId);
    if (route) return route;
  }
  return routes.find((route) => route.isPreferred) ?? routes[0] ?? null;
}

export function validateScheduleEntry(entry: Partial<ScheduleEntry>): string | null {
  if (!entry.subject?.trim()) return 'Subject is required.';
  if (!entry.startTime || !entry.endTime) return 'Start and end times are required.';
  if (entry.startTime >= entry.endTime) return 'The lecture must end after it starts.';
  if (!/^\d{2}:\d{2}$/.test(entry.startTime) || !/^\d{2}:\d{2}$/.test(entry.endTime)) return 'Use HH:mm time format.';
  if (entry.weekday == null || entry.weekday < 0 || entry.weekday > 6) return 'Choose a valid weekday.';
  return null;
}
