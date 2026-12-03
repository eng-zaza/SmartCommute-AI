import { describe, expect, it } from 'vitest';
import type { ScheduleEntry, ScheduleOverride } from '@/types';
import {
  addDaysToDateKey,
  formatClock,
  formatDateLong,
  getZonedParts,
  isValidDateKey,
  isValidTime,
  minutesOfDayFromTime,
  timeFromMinutes,
  todayKey,
  weekdayOfDateKey,
  zonedDateTimeToISO,
} from '@/lib/time';
import {
  firstLectureForDate,
  getLecturesForDate,
  nextUniversityDay,
  scheduleForWeekday,
  validateScheduleEntry,
} from '@/lib/schedule';
import { testSettings } from '@/test/factories';

const lecture = (id: string, weekday: ScheduleEntry['weekday'], startTime: string, endTime: string, subject = 'Lecture'): ScheduleEntry => ({
  id,
  weekday,
  subject,
  startTime,
  endTime,
  location: 'Hall',
  routeId: null,
  preparationMin: null,
  cancelled: false,
});

describe('time utilities', () => {
  it('converts Cairo wall-clock times to UTC with the correct offset', () => {
    expect(zonedDateTimeToISO('2026-07-15', '07:00')).toBe('2026-07-15T04:00:00.000Z');
    expect(zonedDateTimeToISO('2026-12-03', '07:00')).toBe('2026-12-03T05:00:00.000Z');
  });

  it('handles Cairo daylight-saving transition dates', () => {
    // Egypt starts DST on the last Friday of April and ends it on the last
    // Thursday of October. At 07:00 the new offset is already active.
    expect(zonedDateTimeToISO('2026-04-24', '07:00')).toBe('2026-04-24T04:00:00.000Z');
    // DST ends at the end of the last Thursday, so Thursday morning is still
    // UTC+3; the next morning is UTC+2.
    expect(zonedDateTimeToISO('2026-10-29', '07:00')).toBe('2026-10-29T04:00:00.000Z');
    expect(zonedDateTimeToISO('2026-10-30', '07:00')).toBe('2026-10-30T05:00:00.000Z');
  });

  it('returns Cairo calendar parts and weekday', () => {
    const parts = getZonedParts('2026-12-03T23:30:00.000Z');
    expect(parts.year).toBe(2026);
    expect(parts.month).toBe(12);
    expect(parts.day).toBe(4);
    expect(parts.hour).toBe(1);
    expect(parts.weekday).toBe(5); // Friday
  });

  it('formats 12 and 24 hour times', () => {
    expect(formatClock('00:05', '12')).toBe('12:05 AM');
    expect(formatClock('12:05', '12')).toBe('12:05 PM');
    expect(formatClock('23:59', '24')).toBe('23:59');
  });

  it('adds days across month and year boundaries', () => {
    expect(addDaysToDateKey('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDaysToDateKey('2026-03-01', -1)).toBe('2026-02-28');
    expect(weekdayOfDateKey('2026-12-03')).toBe(4);
    expect(minutesOfDayFromTime('09:30')).toBe(570);
    expect(timeFromMinutes(570)).toBe('09:30');
    expect(timeFromMinutes(-30)).toBe('23:30');
    expect(isValidDateKey('2026-12-03')).toBe(true);
    expect(isValidDateKey('2026-13-40')).toBe(false);
    expect(isValidTime('23:59')).toBe(true);
    expect(isValidTime('24:00')).toBe(false);
    expect(todayKey()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(formatDateLong('2026-12-03', 'en')).toContain('2026');
  });
});

describe('weekly schedule and overrides', () => {
  const settings = testSettings();
  const schedules: ScheduleEntry[] = [
    lecture('sun-1', 0, '09:00', '10:30', 'Networks'),
    lecture('sun-2', 0, '11:00', '12:30', 'Software'),
    lecture('tue-1', 2, '08:30', '10:00', 'Data Structures'),
    lecture('thu-1', 4, '10:00', '11:30', 'Operating Systems'),
  ];

  it('finds the earliest active lecture', () => {
    expect(firstLectureForDate('2026-11-01', schedules, [], settings)?.subject).toBe('Networks');
    expect(firstLectureForDate('2026-11-03', schedules, [], settings)?.subject).toBe('Data Structures');
    expect(firstLectureForDate('2026-11-04', schedules, [], settings)).toBeNull();
  });

  it('applies holidays, cancellations, modifications and extras', () => {
    const holiday: ScheduleOverride = { id: 'holiday', date: '2026-11-01', action: 'holiday' };
    expect(getLecturesForDate('2026-11-01', schedules, [holiday], settings)).toHaveLength(0);

    const cancel: ScheduleOverride = { id: 'cancel', date: '2026-11-01', action: 'cancelled', lectureId: 'sun-1' };
    expect(getLecturesForDate('2026-11-01', schedules, [cancel], settings).map((lecture) => lecture.subject)).toEqual(['Software']);

    const modify: ScheduleOverride = {
      id: 'modify',
      date: '2026-11-01',
      action: 'modified',
      lectureId: 'sun-1',
      startTime: '08:00',
      subject: 'Networks (moved)',
    };
    const modified = getLecturesForDate('2026-11-01', schedules, [modify], settings);
    expect(modified[0].startTime).toBe('08:00');
    expect(modified[0].subject).toBe('Networks (moved)');

    const extra: ScheduleOverride = {
      id: 'extra',
      date: '2026-11-04',
      action: 'extra',
      subject: 'Extra lecture',
      startTime: '07:30',
      endTime: '09:00',
      location: 'Lab',
    };
    expect(getLecturesForDate('2026-11-04', schedules, [extra], settings)).toHaveLength(1);
  });

  it('finds the next university day and skips days off', () => {
    const next = nextUniversityDay('2026-11-01', schedules, [], settings);
    expect(next?.dateKey).toBe('2026-11-03');
    expect(next?.lecture.subject).toBe('Data Structures');
    const skipped = nextUniversityDay('2026-11-03', schedules, [{ id: 'h', date: '2026-11-05', action: 'holiday' }], settings);
    expect(skipped?.dateKey).toBe('2026-11-08');
  });

  it('supports days without lectures and cancellation flags', () => {
    const cancelled = schedules.map((entry) => (entry.id === 'thu-1' ? { ...entry, cancelled: true } : entry));
    expect(scheduleForWeekday(cancelled, 4)).toHaveLength(1);
    expect(firstLectureForDate('2026-11-05', cancelled, [], settings)).toBeNull();
    expect(scheduleForWeekday(schedules, 3)).toHaveLength(0);
  });

  it('validates schedule entries', () => {
    expect(validateScheduleEntry(lecture('x', 0, '10:00', '09:00'))).toBeTruthy();
    expect(validateScheduleEntry(lecture('x', 0, '09:00', '10:00'))).toBeNull();
    expect(validateScheduleEntry({ ...lecture('x', 0, '09:00', '10:00'), subject: '  ' })).toBeTruthy();
  });
});
