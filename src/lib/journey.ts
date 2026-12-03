import type {
  AppSettings,
  CommuteRoute,
  DeparturePlan,
  JourneyRecord,
  JourneyStageRecord,
  PredictionRecord,
  RouteStage,
  StagePrediction,
} from '@/types';
import { uid } from './id';
import { routeCost } from './routes';
import { formatInstantTime, getZonedParts, todayKey, weekdayOfDateKey, zonedDateTimeToISO } from './time';
import { refreshModel, saveJourney } from '@/db/repository';
import { getDb } from '@/db/database';
import { calculateArrivalStatus } from './tracker';

export function allocatePlannedStageMinutes(
  stages: RouteStage[],
  predictions: StagePrediction[],
  totalMinutes: number,
  unallocatedMin: number,
): number[] {
  const predicted = stages.map((stage) => predictions.find((p) => p.stageId === stage.id)?.minutes ?? null);
  const unknownIndexes = predicted.map((value, index) => (value == null ? index : -1)).filter((index) => index >= 0);
  if (!unknownIndexes.length) {
    const result = predicted.map((value) => value ?? 1);
    const sum = result.reduce((a, b) => a + b, 0);
    if (sum <= 0) return result.map(() => Math.max(1, totalMinutes / stages.length));
    return result.map((value) => (value / sum) * totalMinutes);
  }
  const perUnknown = Math.max(2, unallocatedMin / unknownIndexes.length);
  const result = predicted.map((value) => value ?? perUnknown);
  const sumKnown = result.reduce((a, b) => a + b, 0);
  if (sumKnown <= 0) return result.map(() => totalMinutes / stages.length);
  return result;
}

export function createActiveJourney(
  plan: DeparturePlan,
  route: CommuteRoute,
  settings: AppSettings,
  now = new Date(),
): { journey: JourneyRecord; stages: JourneyStageRecord[]; prediction: PredictionRecord } {
  const nowISO = now.toISOString();
  const journeyId = uid('journey');
  const actualDepartureMinute = (() => {
    const p = getZonedParts(nowISO);
    return `${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`;
  })();
  const planned = allocatePlannedStageMinutes(route.stages, plan.stagePredictions, plan.predictedJourneyMin ?? 60, plan.unallocatedMin);
  const predictedDeparture = plan.departureISO ?? nowISO;
  const predictedArrival = new Date(
    new Date(predictedDeparture).getTime() + (plan.predictedJourneyMin ?? 60) * 60000,
  ).toISOString();
  const stages: JourneyStageRecord[] = route.stages.map((stage, index) => ({
    id: uid('journey-stage'),
    journeyId,
    stageId: stage.id,
    order: index,
    mode: stage.mode,
    label: stage.label,
    from: stage.from,
    to: stage.to,
    costEGP: stage.costEGP ?? 0,
    plannedDurationMin: Math.round((planned[index] ?? 0) * 10) / 10,
    plannedWaitMin: plan.stagePredictions.find((p) => p.stageId === stage.id)?.waitMinutes ?? null,
    timestamps: {},
    skipped: false,
  }));
  const targetArrivalISO =
    plan.targetArrival && plan.date
      ? zonedDateTimeToISO(plan.date, plan.targetArrival)
      : null;
  const journey: JourneyRecord = {
    id: journeyId,
    date: todayKey(now),
    weekday: weekdayOfDateKey(todayKey(now)),
    routeId: route.id,
    routeName: route.name,
    routeStagesSnapshot: route.stages,
    scheduleEntryId: plan.lecture?.lectureId ?? null,
    lectureSubject: plan.lecture?.subject ?? null,
    lectureStart: plan.lecture?.startTime ?? null,
    targetArrival: plan.targetArrival,
    recommendedDeparture: plan.recommendedDeparture ?? actualDepartureMinute,
    recommendedWake: plan.recommendedWake,
    actualDeparture: nowISO,
    actualArrival: null,
    predictedDurationMin: plan.predictedJourneyMin ?? 60,
    predictedDeparture,
    predictedArrival,
    stagePredictionsSnapshot: plan.stagePredictions,
    actualDurationMin: null,
    predictionErrorMin: null,
    delayBufferMin: plan.delayBufferMin,
    confidence: plan.confidence,
    costEGP: routeCost(route),
    status: 'active',
    arrivalStatus: 'unknown',
    source: 'live',
    modelVersion: settings.modelVersion,
    createdAt: nowISO,
    updatedAt: nowISO,
  };
  void targetArrivalISO;
  const prediction: PredictionRecord = {
    id: uid('prediction'),
    createdAt: nowISO,
    journeyId,
    routeId: route.id,
    departureISO: predictedDeparture,
    date: journey.date,
    weekday: journey.weekday,
    predictedDurationMin: journey.predictedDurationMin,
    stagePredictions: plan.stagePredictions,
    delayBufferMin: plan.delayBufferMin,
    confidence: plan.confidence,
    method: plan.method,
    expectedErrorMin: plan.expectedErrorMin,
    onTimeProbability: plan.onTimeProbability,
    modelVersion: settings.modelVersion,
    featureSummary: `Weekday ${journey.weekday}, route ${route.name}`,
  };
  return { journey, stages, prediction };
}

export async function startJourney(
  plan: DeparturePlan,
  route: CommuteRoute,
  settings: AppSettings,
): Promise<JourneyRecord> {
  if (!plan.isUniversityDay || !plan.lecture) {
    throw new Error('There is no active university plan to start.');
  }
  const { journey, stages, prediction } = createActiveJourney(plan, route, settings);
  await saveJourney(journey, stages, prediction);
  return journey;
}

export async function persistActiveStages(journey: JourneyRecord, stages: JourneyStageRecord[]): Promise<void> {
  await saveJourney(journey, stages, null);
}

export async function completeJourney(
  journey: JourneyRecord,
  stages: JourneyStageRecord[],
  now = new Date(),
): Promise<JourneyRecord> {
  const finalEnd = stages
    .map((stage) => stage.timestamps.endedAt ?? stage.timestamps.exitedAt ?? stage.timestamps.waitEndedAt)
    .filter((value): value is string => Boolean(value))
    .sort()
    .at(-1);
  // If every stage's final event exists, use the recorded arrival. If the user
  // completes early, "now" is the truthful arrival and no stage is invented.
  const allDone = stages.every((stage) => stage.skipped || Boolean(stage.timestamps.endedAt ?? stage.timestamps.exitedAt ?? stage.timestamps.waitEndedAt));
  const actualArrival = allDone && finalEnd ? finalEnd : now.toISOString();
  const actualDuration = Math.max(
    1,
    Math.round((new Date(actualArrival).getTime() - new Date(journey.actualDeparture).getTime()) / 60000),
  );
  const targetISO = journey.targetArrival
    ? zonedDateTimeToISO(journey.date, journey.targetArrival)
    : null;
  const updated: JourneyRecord = {
    ...journey,
    status: 'completed',
    actualArrival,
    actualDurationMin: actualDuration,
    predictionErrorMin: actualDuration - journey.predictedDurationMin,
    arrivalStatus: calculateArrivalStatus(actualArrival, targetISO),
    updatedAt: new Date().toISOString(),
  };
  await saveJourney(updated, stages, null);
  await refreshModel(getDb(), 'Journey completed');
  return updated;
}

export async function cancelJourney(journey: JourneyRecord, stages: JourneyStageRecord[]): Promise<void> {
  await saveJourney(
    {
      ...journey,
      status: 'cancelled',
      updatedAt: new Date().toISOString(),
    },
    stages,
    null,
  );
}

export function promoteRouteStagesToJourney(
  journey: JourneyRecord,
  route: CommuteRoute,
  predictions: StagePrediction[],
): JourneyStageRecord[] {
  const total = predictions.reduce((sum, stage) => sum + (stage.minutes ?? 0), 0);
  const unknown = predictions.filter((stage) => stage.minutes == null).length;
  const planned = allocatePlannedStageMinutes(route.stages, predictions, total || 60, unknown * 4);
  return route.stages.map((stage, index) => ({
    id: uid('journey-stage'),
    journeyId: journey.id,
    stageId: stage.id,
    order: index,
    mode: stage.mode,
    label: stage.label,
    from: stage.from,
    to: stage.to,
    costEGP: stage.costEGP ?? 0,
    plannedDurationMin: Math.round((planned[index] ?? 10) * 10) / 10,
    plannedWaitMin: predictions.find((item) => item.stageId === stage.id)?.waitMinutes ?? null,
    timestamps: {},
    skipped: false,
  }));
}

export interface ManualJourneyInput {
  date: string;
  route: CommuteRoute;
  lectureStart: string;
  actualDeparture: string; // HH:mm Cairo
  actualArrival: string; // HH:mm Cairo
  predictedDurationMin: number;
  costEGP: number;
  notes?: string;
  lectureSubject?: string;
  arrivalBufferMin: number;
}

export async function addManualJourney(input: ManualJourneyInput, settings: AppSettings): Promise<JourneyRecord> {
  const route = input.route;
  const departureISO = zonedDateTimeToISO(input.date, input.actualDeparture);
  const arrivalISO = zonedDateTimeToISO(input.date, input.actualArrival);
  const actualDuration = Math.round((new Date(arrivalISO).getTime() - new Date(departureISO).getTime()) / 60000);
  if (actualDuration <= 0 || actualDuration > 1440) throw new Error('Arrival must be after departure on the same day.');
  const targetMinute =
    Number(input.lectureStart.split(':')[0]) * 60 +
    Number(input.lectureStart.split(':')[1]) -
    input.arrivalBufferMin;
  const targetArrival = `${String(Math.floor(((targetMinute % 1440) + 1440) % 1440 / 60)).padStart(2, '0')}:${String(((targetMinute % 60) + 60) % 60).padStart(2, '0')}`;
  const targetISO = zonedDateTimeToISO(input.date, targetArrival);
  const predictedDepartureISO = new Date(
    new Date(targetISO).getTime() - input.predictedDurationMin * 60000,
  ).toISOString();
  const journeyId = uid('journey');
  const stages: JourneyStageRecord[] = route.stages.map((stage, index) => ({
    id: uid('journey-stage'),
    journeyId,
    stageId: stage.id,
    order: index,
    mode: stage.mode,
    label: stage.label,
    from: stage.from,
    to: stage.to,
    costEGP: stage.costEGP ?? 0,
    plannedDurationMin: (stage.durationMin ?? 0) + (stage.waitMin ?? 0) + (stage.extraWalkMin ?? 0) || null,
    plannedWaitMin: stage.waitMin ?? null,
    timestamps: {},
    skipped: false,
    notes: 'Manual journey: stage timestamps were not recorded.',
  }));
  const weekday = weekdayOfDateKey(input.date);
  const journey: JourneyRecord = {
    id: journeyId,
    date: input.date,
    weekday,
    routeId: route.id,
    routeName: route.name,
    routeStagesSnapshot: route.stages,
    lectureSubject: input.lectureSubject?.trim() || null,
    lectureStart: input.lectureStart,
    targetArrival,
    recommendedDeparture: formatInstantTime(predictedDepartureISO, '24'),
    recommendedWake: null,
    actualDeparture: departureISO,
    actualArrival: arrivalISO,
    predictedDurationMin: input.predictedDurationMin,
    predictedDeparture: predictedDepartureISO,
    predictedArrival: new Date(new Date(predictedDepartureISO).getTime() + input.predictedDurationMin * 60000).toISOString(),
    actualDurationMin: actualDuration,
    predictionErrorMin: actualDuration - input.predictedDurationMin,
    delayBufferMin: Math.max(0, settings.arrivalBufferMin),
    confidence: 'low',
    costEGP: input.costEGP,
    status: 'completed',
    arrivalStatus: calculateArrivalStatus(arrivalISO, targetISO),
    source: 'manual',
    notes: input.notes?.trim() || undefined,
    modelVersion: settings.modelVersion,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  await saveJourney(journey, stages, null);
  await refreshModel(getDb(), 'Manual journey added');
  return journey;
}

/**
 * Update stage timestamps on a completed journey. When at least one final event
 * exists, the actual arrival and duration are recomputed from the timestamps;
 * otherwise the original recorded arrival is left untouched.
 */
export async function updateCompletedJourneyStages(
  journey: JourneyRecord,
  stages: JourneyStageRecord[],
): Promise<JourneyRecord> {
  const lastEnd = stages
    .map((stage) => stage.timestamps.endedAt ?? stage.timestamps.exitedAt ?? stage.timestamps.waitEndedAt)
    .filter((value): value is string => Boolean(value))
    .sort()
    .at(-1);
  if (!lastEnd) {
    await saveJourney(journey, stages, null);
    return journey;
  }
  const actualDuration = Math.max(
    1,
    Math.round((new Date(lastEnd).getTime() - new Date(journey.actualDeparture).getTime()) / 60000),
  );
  const targetISO = journey.targetArrival ? zonedDateTimeToISO(journey.date, journey.targetArrival) : null;
  const updated: JourneyRecord = {
    ...journey,
    actualArrival: lastEnd,
    actualDurationMin: actualDuration,
    predictionErrorMin: actualDuration - journey.predictedDurationMin,
    arrivalStatus: calculateArrivalStatus(lastEnd, targetISO),
    updatedAt: new Date().toISOString(),
  };
  await saveJourney(updated, stages, null);
  await refreshModel(getDb(), 'Stage timestamps edited');
  return updated;
}

export async function updateCompletedJourney(
  journey: JourneyRecord,
  updates: { date: string; actualDeparture: string; actualArrival: string; predictedDurationMin: number; costEGP: number; notes?: string },
): Promise<JourneyRecord> {
  const departureISO = zonedDateTimeToISO(updates.date, updates.actualDeparture);
  const arrivalISO = zonedDateTimeToISO(updates.date, updates.actualArrival);
  const actualDuration = Math.round((new Date(arrivalISO).getTime() - new Date(departureISO).getTime()) / 60000);
  if (actualDuration <= 0) throw new Error('Arrival must be after departure.');
  const targetISO = journey.targetArrival ? zonedDateTimeToISO(updates.date, journey.targetArrival) : null;
  const updated: JourneyRecord = {
    ...journey,
    date: updates.date,
    weekday: weekdayOfDateKey(updates.date),
    actualDeparture: departureISO,
    actualArrival: arrivalISO,
    actualDurationMin: actualDuration,
    predictedDurationMin: updates.predictedDurationMin,
    predictionErrorMin: actualDuration - updates.predictedDurationMin,
    costEGP: updates.costEGP,
    notes: updates.notes,
    arrivalStatus: calculateArrivalStatus(arrivalISO, targetISO),
    updatedAt: new Date().toISOString(),
  };
  const existingStages = await getDb().journeyStages.where('journeyId').equals(journey.id).toArray();
  await saveJourney(updated, existingStages, null);
  await refreshModel(getDb(), 'Journey edited');
  return updated;
}
