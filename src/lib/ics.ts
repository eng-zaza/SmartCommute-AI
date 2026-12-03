import type { DeparturePlan } from '@/types';
import { downloadText } from './backup';
import { formatClock, zonedDateTimeToISO } from './time';

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

function icsDate(iso: string): string {
  const d = new Date(iso);
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;
}

function escapeIcs(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
}

export function planToICS(plan: DeparturePlan): string {
  if (!plan.isUniversityDay || !plan.lecture) throw new Error('No university plan to export.');
  const stamp = icsDate(new Date().toISOString());
  const events: string[] = [];
  const uidBase = `smartcommute-${plan.date}-${plan.lecture.lectureId}`;
  const addEvent = (uid: string, startISO: string, endISO: string, summary: string, description: string) => {
    events.push(
      [
        'BEGIN:VEVENT',
        `UID:${uid}@smartcommute.local`,
        `DTSTAMP:${stamp}`,
        `DTSTART:${icsDate(startISO)}`,
        `DTEND:${icsDate(endISO)}`,
        `SUMMARY:${escapeIcs(summary)}`,
        `DESCRIPTION:${escapeIcs(description)}`,
        'BEGIN:VALARM',
        'TRIGGER:-PT5M',
        'ACTION:DISPLAY',
        `DESCRIPTION:${escapeIcs(summary)}`,
        'END:VALARM',
        'END:VEVENT',
      ].join('\r\n'),
    );
  };
  if (plan.wakeISO) {
    addEvent(
      `${uidBase}-wake`,
      plan.wakeISO,
      plan.departureISO ?? plan.wakeISO,
      'Wake up for university',
      `SmartCommute AI wake-up plan. Leave at ${plan.recommendedDeparture ?? ''}.`,
    );
  }
  if (plan.departureISO) {
    const arrival = new Date(new Date(plan.departureISO).getTime() + (plan.predictedJourneyMin ?? 60) * 60000).toISOString();
    addEvent(
      `${uidBase}-depart`,
      plan.departureISO,
      arrival,
      'Leave home for university',
      `Route: ${plan.route?.name ?? ''}. Target arrival ${plan.targetArrival ?? ''}. ${plan.reasons.join(' ')}`,
    );
  }
  const lectureStart = zonedDateTimeToISO(plan.date, plan.lecture.startTime);
  const lectureEnd = zonedDateTimeToISO(plan.date, plan.lecture.endTime);
  addEvent(
    `${uidBase}-lecture`,
    lectureStart,
    lectureEnd,
    `Lecture: ${plan.lecture.subject}`,
    `${plan.lecture.subject} at ${plan.lecture.location}. First lecture ${formatClock(plan.lecture.startTime)}.`,
  );
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//SmartCommute AI//Commute plan//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    // All DTSTART values are emitted in UTC, so the calendar application
    // handles Cairo daylight-saving transitions without relying on a stale
    // embedded VTIMEZONE definition.
    ...events,
    'END:VCALENDAR',
    '',
  ].join('\r\n');
}

export function downloadPlanICS(plan: DeparturePlan): void {
  const content = planToICS(plan);
  const subject = plan.lecture?.subject?.replace(/[^a-z0-9]/gi, '-').toLowerCase() ?? 'commute';
  downloadText(`smartcommute-${plan.date}-${subject}.ics`, content, 'text/calendar;charset=utf-8');
}
