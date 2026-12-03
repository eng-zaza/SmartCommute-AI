import type {
  JourneyStageRecord,
  JourneyWithStages,
  RouteStage,
  StageTimestamps,
  TimestampKey,
  TransportMode,
} from '@/types';
import type { Translator } from '@/i18n';
import { deriveStageActual } from './learning';
import { zonedDateTimeToISO } from './time';

export type ActionKind =
  | 'requested'
  | 'arrived'
  | 'started'
  | 'ended'
  | 'entered'
  | 'boarded'
  | 'exited'
  | 'waitStarted'
  | 'waitEnded';

export interface StageActionDefinition {
  timestampKey: TimestampKey;
  kind: ActionKind;
}

export function stageActions(mode: TransportMode): StageActionDefinition[] {
  switch (mode) {
    case 'uber_scooter':
      return [
        { timestampKey: 'requestedAt', kind: 'requested' },
        { timestampKey: 'arrivedAt', kind: 'arrived' },
        { timestampKey: 'startedAt', kind: 'started' },
        { timestampKey: 'endedAt', kind: 'ended' },
      ];
    case 'monorail':
    case 'metro':
      return [
        { timestampKey: 'enteredAt', kind: 'entered' },
        { timestampKey: 'boardedAt', kind: 'boarded' },
        { timestampKey: 'exitedAt', kind: 'exited' },
      ];
    case 'microbus':
      return [
        { timestampKey: 'waitStartedAt', kind: 'waitStarted' },
        { timestampKey: 'boardedAt', kind: 'boarded' },
        { timestampKey: 'exitedAt', kind: 'exited' },
      ];
    case 'waiting':
      return [
        { timestampKey: 'waitStartedAt', kind: 'waitStarted' },
        { timestampKey: 'waitEndedAt', kind: 'waitEnded' },
      ];
    default:
      return [
        { timestampKey: 'startedAt', kind: 'started' },
        { timestampKey: 'endedAt', kind: 'ended' },
      ];
  }
}

export function stageIsComplete(record: JourneyStageRecord): boolean {
  if (record.skipped) return true;
  const actions = stageActions(record.mode);
  const last = actions.at(-1);
  return Boolean(last && record.timestamps[last.timestampKey]);
}

export function stageHasAnyTimestamp(record: JourneyStageRecord): boolean {
  return Object.values(record.timestamps).some(Boolean);
}

export function earliestTimestamp(timestamps: StageTimestamps): string | null {
  const values = Object.values(timestamps).filter((value): value is string => Boolean(value));
  if (!values.length) return null;
  return values.sort()[0] ?? null;
}

export function nextStageAction(
  stages: JourneyStageRecord[],
): { stage: JourneyStageRecord; action: StageActionDefinition; index: number } | null {
  for (let index = 0; index < stages.length; index += 1) {
    const stage = stages[index];
    if (stage.skipped) continue;
    for (const action of stageActions(stage.mode)) {
      if (!stage.timestamps[action.timestampKey]) return { stage, action, index };
    }
  }
  return null;
}

export function nextActionLabel(
  stage: JourneyStageRecord,
  action: StageActionDefinition,
  t: Translator,
  modeLabel: (mode: TransportMode) => string,
): string {
  const mode = modeLabel(stage.mode);
  switch (action.kind) {
    case 'requested':
      return t('tracker.action.requested', { mode });
    case 'arrived':
      return t('tracker.action.arrived', { mode });
    case 'started':
      if (stage.mode === 'walking' || stage.mode === 'transfer' || stage.mode === 'other') {
        return t('tracker.action.stageStart', { stage: stage.label });
      }
      return t('tracker.action.started', { mode });
    case 'ended':
      if (stage.mode === 'walking' || stage.mode === 'transfer' || stage.mode === 'other') {
        return t('tracker.action.stageEnd', { stage: stage.label });
      }
      return t('tracker.action.ended', { mode });
    case 'entered':
      return t('tracker.action.entered');
    case 'boarded':
      return t('tracker.action.boarded', { mode });
    case 'exited':
      return t('tracker.action.exited', { mode });
    case 'waitStarted':
      return stage.mode === 'microbus' ? `${t('tracker.action.waitStarted')} · ${mode}` : t('tracker.action.waitStarted');
    case 'waitEnded':
      return t('tracker.action.waitEnded');
    default:
      return stage.label;
  }
}

export function liveProjection(journey: JourneyWithStages, now = Date.now()) {
  const departureMs = new Date(journey.actualDeparture).getTime();
  const elapsedMin = Math.max(0, (now - departureMs) / 60000);
  const remainingStages = journey.stages
    .filter((stage) => !stage.skipped && !stageIsComplete(stage))
    .sort((a, b) => a.order - b.order);
  let remaining = 0;
  const current = remainingStages[0] ?? null;
  for (const [index, stage] of remainingStages.entries()) {
    const planned = stage.plannedDurationMin ?? 10;
    if (index === 0) {
      const started = earliestTimestamp(stage.timestamps);
      if (started) {
        const inStage = Math.max(0, (now - new Date(started).getTime()) / 60000);
        remaining += Math.max(2, planned - inStage);
      } else {
        remaining += planned;
      }
    } else {
      remaining += planned;
    }
  }
  const predictedArrivalMs = now + remaining * 60000;
  const targetMs = journey.targetArrival
    ? new Date(zonedDateTimeToISO(journey.date, journey.targetArrival)).getTime()
    : null;
  const originalArrivalMs = new Date(journey.predictedArrival).getTime();
  const deltaFromOriginal = (predictedArrivalMs - originalArrivalMs) / 60000;
  const late = targetMs != null && predictedArrivalMs > targetMs + 1000;
  const nearLate = targetMs != null && predictedArrivalMs > targetMs - 5 * 60000;
  const status: 'ahead' | 'on_schedule' | 'delay_risk' | 'late' =
    targetMs == null
      ? 'on_schedule'
      : late
        ? 'late'
        : nearLate
          ? 'delay_risk'
          : predictedArrivalMs < originalArrivalMs - 5 * 60000
            ? 'ahead'
            : 'on_schedule';
  return {
    elapsedMin,
    remainingMin: Math.round(remaining),
    predictedArrivalMs,
    predictedArrivalISO: new Date(predictedArrivalMs).toISOString(),
    deltaFromOriginalMin: Math.round(deltaFromOriginal),
    status,
    currentStage: current,
    remainingStageCount: remainingStages.length,
  };
}

export function undoLastTimestamp(record: JourneyStageRecord): JourneyStageRecord | null {
  const entries = Object.entries(record.timestamps)
    .filter(([, value]) => Boolean(value))
    .sort((a, b) => String(b[1]).localeCompare(String(a[1])));
  if (!entries.length) return null;
  const [key] = entries[0];
  const timestamps = { ...record.timestamps };
  delete timestamps[key as keyof StageTimestamps];
  return { ...record, timestamps };
}

export function newestStageTimestamp(stages: JourneyStageRecord[]): { stage: JourneyStageRecord; key: TimestampKey } | null {
  let best: { stage: JourneyStageRecord; key: TimestampKey; value: string } | null = null;
  for (const stage of stages) {
    for (const action of stageActions(stage.mode)) {
      const value = stage.timestamps[action.timestampKey];
      if (value && (!best || value > best.value)) {
        best = { stage, key: action.timestampKey, value };
      }
    }
  }
  return best ? { stage: best.stage, key: best.key } : null;
}

export function allStagesDone(stages: JourneyStageRecord[]): boolean {
  return stages.every((stage) => stage.skipped || stageIsComplete(stage));
}

export function stageDurations(record: JourneyStageRecord): { total: number | null; wait: number | null; ride: number | null } {
  const actual = deriveStageActual(record);
  if (!actual) return { total: null, wait: null, ride: null };
  return { total: actual.total, wait: actual.wait, ride: actual.ride };
}

export function copyStageToRouteStage(record: JourneyStageRecord, routeStages: RouteStage[]): RouteStage | undefined {
  return routeStages.find((stage) => stage.id === record.stageId);
}

export function calculateArrivalStatus(
  actualArrival: string,
  targetArrivalISO: string | null,
): 'early' | 'on_time' | 'late' | 'unknown' {
  if (!targetArrivalISO) return 'unknown';
  const diff = (new Date(actualArrival).getTime() - new Date(targetArrivalISO).getTime()) / 60000;
  if (diff > 0) return 'late';
  if (diff < -2) return 'early';
  return 'on_time';
}
