import type {
  AppSettings,
  CommuteRoute,
  JourneyRecord,
  JourneyStageRecord,
  JourneyWithStages,
  LectureOccurrence,
  RouteStage,
  StageTimestamps,
  TransportMode,
  Weekday,
} from '@/types';
import { DEFAULT_SETTINGS } from '@/lib/constants';
import { makeStage, type StageInput } from '@/lib/routes';
import { todayKey, weekdayOfDateKey, zonedDateTimeToISO } from '@/lib/time';

export function testSettings(overrides: Partial<AppSettings> = {}): AppSettings {
  const now = new Date().toISOString();
  return {
    ...DEFAULT_SETTINGS,
    onboardingComplete: true,
    createdAt: now,
    updatedAt: now,
    ...overrides,
    id: 'app',
  };
}

export function testRoute(
  id: string,
  name: string,
  inputs: StageInput[],
  preferred = false,
): CommuteRoute {
  const now = new Date().toISOString();
  return {
    id,
    name,
    stages: inputs.map((input) => makeStage(input)),
    isPreferred: preferred,
    isAlternative: false,
    createdAt: now,
    updatedAt: now,
  };
}

export const routeInputs: StageInput[] = [
  { mode: 'uber_scooter', label: 'Uber to station', from: 'Home', to: 'Station', waitMin: 4, durationMin: 10, costEGP: 25 },
  { mode: 'monorail', label: 'Monorail', from: 'Station', to: 'Metro', waitMin: 4, durationMin: 15, costEGP: 10 },
  { mode: 'metro', label: 'Metro', from: 'Metro', to: 'University station', waitMin: 3, durationMin: 18, costEGP: 8 },
  { mode: 'walking', label: 'Walk to university', durationMin: 15, costEGP: 0 },
];

export function buildStageRecords(
  route: CommuteRoute,
  journeyId: string,
  departureISO: string,
  totalMinutes: number,
): JourneyStageRecord[] {
  const weights = route.stages.map((stage) => (stage.mode === 'walking' ? 1.3 : stage.mode === 'uber_scooter' ? 0.9 : 1));
  const sum = weights.reduce((a, b) => a + b, 0);
  const durations = weights.map((weight) => Math.max(1, Math.round((weight / sum) * totalMinutes)));
  durations[durations.length - 1] += totalMinutes - durations.reduce((a, b) => a + b, 0);
  let cursor = new Date(departureISO).getTime();
  return route.stages.map((stage, index) => {
    const duration = durations[index];
    const wait = Math.max(0, Math.min(duration - 1, stage.waitMin ?? Math.round(duration * 0.2)));
    const start = new Date(cursor).toISOString();
    const boarded = new Date(cursor + wait * 60000).toISOString();
    const end = new Date(cursor + duration * 60000).toISOString();
    cursor += duration * 60000;
    let timestamps: StageTimestamps = {};
    if (stage.mode === 'uber_scooter') {
      timestamps = { requestedAt: start, arrivedAt: boarded, startedAt: boarded, endedAt: end };
    } else if (stage.mode === 'monorail' || stage.mode === 'metro') {
      timestamps = { enteredAt: start, boardedAt: boarded, exitedAt: end };
    } else if (stage.mode === 'microbus') {
      timestamps = { waitStartedAt: start, boardedAt: boarded, exitedAt: end };
    } else {
      timestamps = { startedAt: start, endedAt: end };
    }
    return {
      id: `${journeyId}-stage-${index}`,
      journeyId,
      stageId: stage.id,
      order: index,
      mode: stage.mode,
      label: stage.label,
      from: stage.from,
      to: stage.to,
      costEGP: stage.costEGP ?? 0,
      plannedDurationMin: duration,
      plannedWaitMin: stage.waitMin ?? null,
      timestamps,
      skipped: false,
    };
  });
}

export function buildJourney(options: {
  id: string;
  route: CommuteRoute;
  date: string;
  departureTime?: string;
  duration: number;
  predicted?: number;
  weekday?: Weekday;
  actualArrivalShift?: number;
  stages?: boolean;
}): JourneyWithStages {
  const departureTime = options.departureTime ?? '07:00';
  const departureISO = zonedDateTimeToISO(options.date, departureTime);
  const arrivalISO = new Date(new Date(departureISO).getTime() + options.duration * 60000).toISOString();
  const stages = options.stages === false
    ? []
    : buildStageRecords(options.route, options.id, departureISO, options.duration);
  const targetMinute = 9 * 60 - 10;
  const targetTime = `${String(Math.floor(targetMinute / 60)).padStart(2, '0')}:${String(targetMinute % 60).padStart(2, '0')}`;
  const targetISO = zonedDateTimeToISO(options.date, targetTime);
  const arrivalOffset = (new Date(arrivalISO).getTime() - new Date(targetISO).getTime()) / 60000;
  const journey: JourneyRecord = {
    id: options.id,
    date: options.date,
    weekday: options.weekday ?? weekdayOfDateKey(options.date),
    routeId: options.route.id,
    routeName: options.route.name,
    routeStagesSnapshot: options.route.stages,
    lectureSubject: 'Test lecture',
    lectureStart: '09:00',
    targetArrival: targetTime,
    actualDeparture: departureISO,
    actualArrival: arrivalISO,
    predictedDurationMin: options.predicted ?? options.duration - 2,
    predictedDeparture: departureISO,
    predictedArrival: new Date(new Date(departureISO).getTime() + (options.predicted ?? options.duration - 2) * 60000).toISOString(),
    actualDurationMin: options.duration,
    predictionErrorMin: options.duration - (options.predicted ?? options.duration - 2),
    delayBufferMin: 5,
    confidence: 'low',
    costEGP: options.route.stages.reduce((sum, stage) => sum + (stage.costEGP ?? 0), 0),
    status: 'completed',
    arrivalStatus: arrivalOffset > 0 ? 'late' : arrivalOffset < -2 ? 'early' : 'on_time',
    source: 'live',
    modelVersion: 1,
    createdAt: arrivalISO,
    updatedAt: arrivalISO,
  };
  return { ...journey, stages };
}

export function testLecture(date: string, overrides: Partial<LectureOccurrence> = {}): LectureOccurrence {
  return {
    lectureId: 'lecture-test',
    date,
    subject: 'Test lecture',
    startTime: '09:00',
    endTime: '10:30',
    location: 'Hall 1',
    routeId: null,
    preparationMin: 30,
    source: 'weekly',
    cancelled: false,
    ...overrides,
  };
}

export function dateWithWeekday(target: Weekday): string {
  const today = todayKey();
  const current = weekdayOfDateKey(today);
  for (let offset = 0; offset < 14; offset += 1) {
    const date = new Date(Date.now() + offset * 86400000);
    const key = todayKey(date);
    if (weekdayOfDateKey(key) === target) return key;
  }
  void current;
  return today;
}

export function stageByMode(route: CommuteRoute, mode: TransportMode): RouteStage {
  const found = route.stages.find((stage) => stage.mode === mode);
  if (!found) throw new Error(`No ${mode} stage`);
  return found;
}
