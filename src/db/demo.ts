import type {
  AppSettings,
  CommuteRoute,
  JourneyRecord,
  JourneyStageRecord,
  ModelStats,
  ModelVersionRecord,
  PredictionRecord,
  RouteStage,
  ScheduleEntry,
  ScheduleOverride,
  StageTimestamps,
  TransportMode,
  Weekday,
} from '@/types';
import { DEFAULT_SETTINGS } from '@/lib/constants';
import { uid } from '@/lib/id';
import {
  addDaysToDateKey,
  minutesOfDayFromTime,
  todayKey,
  weekdayOfDateKey,
  zonedDateTimeToISO,
} from '@/lib/time';
import { makeStage, type StageInput } from '@/lib/routes';
import type { SmartCommuteDB } from './database';

const demoModes: TransportMode[] = ['uber_scooter', 'monorail', 'metro', 'walking'];

function createRoute(
  id: string,
  name: string,
  inputs: StageInput[],
  preferred = false,
  alternative = false,
): CommuteRoute {
  const now = new Date().toISOString();
  return {
    id,
    name,
    stages: inputs.map((input) => makeStage(input)),
    isPreferred: preferred,
    isAlternative: alternative,
    createdAt: now,
    updatedAt: now,
  };
}

export function buildDemoRoutes(): CommuteRoute[] {
  const uber: StageInput = {
    mode: 'uber_scooter',
    label: 'Uber Scooter to station',
    from: 'Home',
    to: 'Monorail station',
    waitMin: 4,
    durationMin: 8,
    costEGP: 25,
  };
  const monorail: StageInput = {
    mode: 'monorail',
    label: 'Monorail to Metro',
    from: 'Monorail station',
    to: 'Metro station',
    line: 'Monorail',
    waitMin: 4,
    durationMin: 15,
    costEGP: 10,
  };
  const metroToWalk: StageInput = {
    mode: 'metro',
    label: 'Metro to university station',
    from: 'Metro station',
    to: 'University station',
    line: 'Metro Line 1',
    waitMin: 3,
    durationMin: 17,
    costEGP: 8,
  };
  const walking: StageInput = {
    mode: 'walking',
    label: 'Walk to university',
    from: 'University station',
    to: 'University',
    durationMin: 15,
    costEGP: 0,
  };
  const microbus: StageInput = {
    mode: 'microbus',
    label: 'Microbus to university',
    from: 'University station',
    to: 'University gate',
    waitMin: 4,
    durationMin: 5,
    extraWalkMin: 2,
    costEGP: 5,
  };
  const metroShort: StageInput = {
    mode: 'metro',
    label: 'Metro to Ramses',
    from: 'Monorail station',
    to: 'Ramses Station',
    line: 'Metro Line 2',
    waitMin: 3,
    durationMin: 19,
    costEGP: 8,
  };
  const walkFromRamses: StageInput = {
    mode: 'walking',
    label: 'Walk from Ramses',
    from: 'Ramses Station',
    to: 'University',
    durationMin: 15,
    costEGP: 0,
  };
  return [
    createRoute('demo-route-a', 'Route A · Walk finish', [uber, monorail, metroToWalk, walking], true, false),
    createRoute('demo-route-b', 'Route B · Microbus finish', [uber, monorail, metroToWalk, microbus], false, true),
    createRoute('demo-route-c', 'Route C · Ramses walk', [uber, metroShort, walkFromRamses]),
    createRoute('demo-route-d', 'Route D · Ramses microbus', [
      uber,
      metroShort,
      { ...walkFromRamses },
      { ...microbus, from: 'Ramses Station', label: 'Microbus from Ramses' },
    ]),
  ];
}

function buildDemoSchedule(now = new Date()): ScheduleEntry[] {
  const base = (weekday: Weekday, subject: string, startTime: string, endTime: string, location: string, routeId: string): ScheduleEntry => ({
    id: uid('lecture'),
    weekday,
    subject,
    startTime,
    endTime,
    location,
    routeId,
    preparationMin: 30,
  });
  return [
    base(0, 'Computer Networks', '09:00', '10:30', 'Engineering Building · Hall 3', 'demo-route-a'),
    base(0, 'Software Engineering', '11:00', '12:30', 'Engineering Building · Hall 1', 'demo-route-a'),
    base(1, 'Machine Learning', '11:00', '12:30', 'AI Lab · Room 204', 'demo-route-b'),
    base(2, 'Data Structures', '08:30', '10:00', 'CS Building · Hall 2', 'demo-route-a'),
    base(2, 'Database Systems', '10:30', '12:00', 'CS Building · Lab 4', 'demo-route-b'),
    base(4, 'Operating Systems', '09:30', '11:00', 'Engineering Building · Hall 5', 'demo-route-a'),
  ];
}

function stageActuals(
  route: CommuteRoute,
  total: number,
  departureISO: string,
): { records: Omit<JourneyStageRecord, 'id' | 'journeyId'>[]; departureISO: string } {
  // Split the actual journey across meaningful stages, skewing variability toward waiting.
  const weights = route.stages.map((stage) => {
    if (stage.mode === 'walking') return 1.2;
    if (stage.mode === 'uber_scooter') return 0.9;
    if (stage.mode === 'microbus') return 0.6;
    return 1;
  });
  const weightSum = weights.reduce((sum, value) => sum + value, 0);
  const durations = weights.map((weight) => Math.max(1, Math.round((weight / weightSum) * total)));
  const drift = total - durations.reduce((sum, value) => sum + value, 0);
  durations[durations.length - 1] += drift;

  let cursor = new Date(departureISO).getTime();
  const records: Omit<JourneyStageRecord, 'id' | 'journeyId'>[] = [];

  for (let index = 0; index < route.stages.length; index += 1) {
    const stage = route.stages[index];
    const duration = durations[index];
    const wait = stage.waitMin ?? Math.round(duration * 0.25);
    const ride = Math.max(1, duration - wait);
    const start = new Date(cursor).toISOString();
    const boarded = new Date(cursor + wait * 60000).toISOString();
    const end = new Date(cursor + duration * 60000).toISOString();
    cursor += duration * 60000;
    const timestamps: StageTimestamps = {};
    if (stage.mode === 'uber_scooter') {
      timestamps.requestedAt = start;
      timestamps.arrivedAt = boarded;
      timestamps.startedAt = boarded;
      timestamps.endedAt = end;
    } else if (stage.mode === 'monorail' || stage.mode === 'metro') {
      timestamps.enteredAt = start;
      timestamps.boardedAt = boarded;
      timestamps.exitedAt = end;
    } else if (stage.mode === 'microbus') {
      timestamps.waitStartedAt = start;
      timestamps.boardedAt = boarded;
      timestamps.exitedAt = new Date(cursor).toISOString();
    } else if (stage.mode === 'walking') {
      timestamps.startedAt = start;
      timestamps.endedAt = end;
    } else {
      timestamps.startedAt = start;
      timestamps.endedAt = end;
    }
    records.push({
      stageId: stage.id,
      order: index,
      mode: stage.mode,
      label: stage.label,
      from: stage.from,
      to: stage.to,
      costEGP: stage.costEGP ?? 0,
      plannedDurationMin: null,
      plannedWaitMin: stage.waitMin ?? null,
      timestamps,
      skipped: false,
    });
    // ride variable is intentionally retained for clarity in generated timestamps
    void ride;
  }
  return { records, departureISO };
}

export async function seedDemoDatabase(db: SmartCommuteDB): Promise<void> {
  const now = new Date();
  const createdAt = now.toISOString();
  const settings: AppSettings = {
    ...DEFAULT_SETTINGS,
    onboardingComplete: true,
    createdAt,
    updatedAt: createdAt,
    preferredRouteId: 'demo-route-a',
    modelVersion: 4,
    notificationsEnabled: false,
  };
  const routes = buildDemoRoutes();
  const schedules = buildDemoSchedule(now);
  const overrides: ScheduleOverride[] = [];
  const routeList = routes;
  const scheduleByWeekday = new Map<Weekday, ScheduleEntry[]>();
  for (const entry of schedules) {
    const arr = scheduleByWeekday.get(entry.weekday) ?? [];
    arr.push(entry);
    scheduleByWeekday.set(entry.weekday, arr);
  }

  const journeys: JourneyRecord[] = [];
  const journeyStages: JourneyStageRecord[] = [];
  const predictions: PredictionRecord[] = [];
  const today = todayKey(now);
  const routeSequence = [
    'demo-route-a',
    'demo-route-b',
    'demo-route-a',
    'demo-route-c',
    'demo-route-b',
    'demo-route-a',
    'demo-route-d',
  ];

  for (let daysAgo = 42; daysAgo >= 1; daysAgo -= 1) {
    const date = addDaysToDateKey(today, -daysAgo);
    const weekday = weekdayOfDateKey(date);
    const lectures = scheduleByWeekday.get(weekday);
    if (!lectures || weekday === 3) continue; // Wednesday remains a day off in the demo.
    const first = [...lectures].sort((a, b) => a.startTime.localeCompare(b.startTime))[0];
    const routeId = routeSequence[(42 - daysAgo) % routeSequence.length];
    const route = routeList.find((item) => item.id === routeId) ?? routes[0];
    const lectureStart = minutesOfDayFromTime(first.startTime);
    const targetMinute = lectureStart - 10;
    const weekdayOffset: Record<number, number> = { 0: 8, 1: 4, 2: -4, 4: 3, 5: 0, 6: 0 };
    const rushOffset = first.startTime <= '09:00' ? 6 : first.startTime <= '10:30' ? 2 : -2;
    const progress = 1 - daysAgo / 42;
    const variation = Math.round(Math.sin(daysAgo * 2.3) * 5);
    const actualDuration = Math.max(
      38,
      Math.round(60 + (weekdayOffset[weekday] ?? 0) + rushOffset + variation - progress * 6),
    );
    const arrivalOffset = Math.round(Math.sin(daysAgo * 1.7) * 9); // -9..+9 around target
    const targetISO = zonedDateTimeToISO(date, `${String(Math.floor(targetMinute / 60)).padStart(2, '0')}:${String(targetMinute % 60).padStart(2, '0')}`);
    const actualArrivalISO = new Date(new Date(targetISO).getTime() + arrivalOffset * 60000).toISOString();
    const actualDepartureISO = new Date(new Date(actualArrivalISO).getTime() - actualDuration * 60000).toISOString();
    const predictedDuration = Math.round(actualDuration - 4 + Math.sin(daysAgo / 3) * 9 + (1 - progress) * 7);
    const delayBuffer = 5;
    const recommendedDepartureISO = new Date(
      new Date(targetISO).getTime() - (predictedDuration + delayBuffer) * 60000,
    ).toISOString();
    const wakeISO = new Date(new Date(recommendedDepartureISO).getTime() - 30 * 60000).toISOString();
    const predictedArrivalISO = new Date(
      new Date(actualDepartureISO).getTime() + predictedDuration * 60000,
    ).toISOString();
    const targetArrivalTime = `${String(Math.floor(targetMinute / 60)).padStart(2, '0')}:${String(targetMinute % 60).padStart(2, '0')}`;
    const recommendedTime = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Africa/Cairo',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).format(new Date(recommendedDepartureISO));
    const wakeTime = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Africa/Cairo',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).format(new Date(wakeISO));
    const journeyId = uid('demo-journey');
    const stageData = stageActuals(route, actualDuration, actualDepartureISO);
    const cost = route.stages.reduce((sum, stage) => sum + (stage.costEGP ?? 0), 0);
    const arrivalStatus = arrivalOffset > 0 ? 'late' : arrivalOffset < -2 ? 'early' : 'on_time';
    journeys.push({
      id: journeyId,
      date,
      weekday,
      routeId: route.id,
      routeName: route.name,
      routeStagesSnapshot: route.stages,
      scheduleEntryId: first.id,
      lectureSubject: first.subject,
      lectureStart: first.startTime,
      targetArrival: targetArrivalTime,
      recommendedDeparture: recommendedTime,
      recommendedWake: wakeTime,
      actualDeparture: actualDepartureISO,
      actualArrival: actualArrivalISO,
      predictedDurationMin: predictedDuration,
      predictedDeparture: recommendedDepartureISO,
      predictedArrival: predictedArrivalISO,
      actualDurationMin: actualDuration,
      predictionErrorMin: actualDuration - predictedDuration,
      delayBufferMin: delayBuffer,
      confidence: daysAgo > 28 ? 'low' : daysAgo > 14 ? 'medium' : 'high',
      costEGP: cost,
      status: 'completed',
      arrivalStatus,
      source: 'live',
      notes: 'Synthetic demo journey — isolated from real data.',
      modelVersion: daysAgo > 28 ? 1 : daysAgo > 14 ? 2 : 3,
      createdAt: actualArrivalISO,
      updatedAt: actualArrivalISO,
    });
    for (const record of stageData.records) {
      journeyStages.push({
        ...record,
        id: uid('demo-stage'),
        journeyId,
      });
    }
    predictions.push({
      id: uid('demo-pred'),
      createdAt: recommendedDepartureISO,
      journeyId,
      routeId: route.id,
      departureISO: recommendedDepartureISO,
      date,
      weekday,
      predictedDurationMin: predictedDuration,
      stagePredictions: [],
      delayBufferMin: delayBuffer,
      confidence: daysAgo > 28 ? 'low' : daysAgo > 14 ? 'medium' : 'high',
      method: daysAgo > 28 ? 'baseline' : 'ensemble',
      expectedErrorMin: daysAgo > 28 ? null : 6,
      onTimeProbability: daysAgo > 28 ? null : 0.72,
      modelVersion: daysAgo > 28 ? 1 : 3,
      featureSummary: 'Synthetic demo journey',
    });
  }

  const stats: ModelStats = {
    id: 'current',
    modelVersion: 4,
    globalMae: 6.2,
    globalRmse: 7.9,
    bias: 0.4,
    onTimeRate: 0.74,
    sampleCount: journeys.length,
    updatedAt: createdAt,
    methodPerformance: {
      route_mean: { mae: 8.1, count: journeys.length },
      weekday_mean: { mae: 7.3, count: journeys.length },
      time_neighbors: { mae: 6.5, count: Math.max(0, journeys.length - 5) },
      ensemble: { mae: 6.2, count: Math.max(0, journeys.length - 5) },
    },
    residuals: journeys.map((journey) => journey.predictionErrorMin ?? 0).slice(-30),
  };
  const versions: ModelVersionRecord[] = [
    { id: 'demo-v1', version: 1, createdAt, reason: 'Initial baseline', sampleCount: 0, mae: null, summary: 'Cold-start baseline' },
    { id: 'demo-v2', version: 2, createdAt, reason: 'First journeys learned', sampleCount: 8, mae: 9.1, summary: 'Route averages added' },
    { id: 'demo-v3', version: 3, createdAt, reason: 'Weekday and time patterns', sampleCount: 18, mae: 7.4, summary: 'Time-window model added' },
    { id: 'demo-v4', version: 4, createdAt, reason: 'Rolling validation optimisation', sampleCount: journeys.length, mae: 6.2, summary: 'Ensemble selected by chronological validation' },
  ];

  await db.transaction('rw', [db.settings, db.routes, db.scheduleEntries, db.scheduleOverrides, db.journeys, db.journeyStages, db.predictions, db.modelStats, db.modelVersions, db.stations], async () => {
    await Promise.all([
      db.settings.clear(),
      db.routes.clear(),
      db.scheduleEntries.clear(),
      db.scheduleOverrides.clear(),
      db.journeys.clear(),
      db.journeyStages.clear(),
      db.predictions.clear(),
      db.modelStats.clear(),
      db.modelVersions.clear(),
      db.stations.clear(),
    ]);
    await db.settings.add(settings);
    await db.routes.bulkAdd(routes);
    await db.scheduleEntries.bulkAdd(schedules);
    await db.scheduleOverrides.bulkAdd(overrides);
    await db.journeys.bulkAdd(journeys);
    await db.journeyStages.bulkAdd(journeyStages);
    await db.predictions.bulkAdd(predictions);
    await db.modelStats.add(stats);
    await db.modelVersions.bulkAdd(versions);
    const stationNames = new Set<string>();
    const stations = routes.flatMap((route) =>
      route.stages.flatMap((stage) => {
        const result = [];
        for (const name of [stage.from, stage.to]) {
          if (name && !stationNames.has(`${stage.mode}:${name}`)) {
            stationNames.add(`${stage.mode}:${name}`);
            result.push({
              id: uid('station'),
              name,
              mode: stage.mode,
              line: stage.line,
              createdAt,
            });
          }
        }
        return result;
      }),
    );
    await db.stations.bulkAdd(stations);
  });
  void demoModes;
}
