import type {
  JourneyStageRecord,
  JourneyWithStages,
  LearnedStageStats,
  ModelStats,
  TransportMode,
  Weekday,
} from '@/types';
import { MIN_DATA_FOR_PROBABILITY } from './constants';
import { getZonedParts, minutesOfDayFromTime } from './time';
import {
  exponentiallyWeightedMean,
  mae,
  mean,
  median,
  quantile,
  rmse,
  standardDeviation,
} from './stats';

export interface JourneySample {
  journey: JourneyWithStages;
  routeId: string;
  weekday: Weekday;
  date: string;
  departureMinute: number;
  durationMin: number;
  chronologicalKey: string;
}

export interface TimedStageActual {
  total: number;
  wait: number | null;
  ride: number | null;
  walk: number | null;
  startISO: string | null;
  endISO: string | null;
}

function minutesBetween(a?: string, b?: string): number | null {
  if (!a || !b) return null;
  const diff = (new Date(b).getTime() - new Date(a).getTime()) / 60000;
  return Number.isFinite(diff) && diff >= 0 ? diff : null;
}

/** Derive duration, waiting and riding minutes from the stage's event timestamps. */
export function deriveStageActual(record: JourneyStageRecord): TimedStageActual | null {
  const t = record.timestamps;
  const earliest = [t.requestedAt, t.enteredAt, t.waitStartedAt, t.startedAt]
    .filter(Boolean)
    .sort()[0];
  const latest = [t.endedAt, t.exitedAt, t.waitEndedAt]
    .filter(Boolean)
    .sort()
    .at(-1);

  let wait: number | null = null;
  let ride: number | null = null;
  const mode = record.mode;
  if (mode === 'uber_scooter') {
    wait = minutesBetween(t.requestedAt, t.arrivedAt) ?? minutesBetween(t.requestedAt, t.startedAt);
    ride = minutesBetween(t.startedAt ?? t.arrivedAt, t.endedAt);
  } else if (mode === 'monorail' || mode === 'metro') {
    wait = minutesBetween(t.enteredAt, t.boardedAt);
    ride = minutesBetween(t.boardedAt, t.exitedAt);
  } else if (mode === 'microbus') {
    wait = minutesBetween(t.waitStartedAt, t.boardedAt);
    ride = minutesBetween(t.boardedAt, t.exitedAt);
  } else if (mode === 'walking') {
    ride = minutesBetween(t.startedAt, t.endedAt);
  } else if (mode === 'waiting') {
    wait = minutesBetween(t.waitStartedAt, t.waitEndedAt);
  } else {
    ride = minutesBetween(t.startedAt, t.endedAt);
  }

  const total = minutesBetween(earliest, latest);
  if (total == null && wait == null && ride == null) return null;

  return {
    total: total ?? (wait ?? 0) + (ride ?? 0),
    wait,
    ride,
    walk: mode === 'walking' ? ride : null,
    startISO: earliest ?? null,
    endISO: latest ?? null,
  };
}

export function completedSamples(journeys: JourneyWithStages[]): JourneySample[] {
  return journeys
    .filter(
      (journey) =>
        journey.status === 'completed' &&
        journey.actualDeparture &&
        Number.isFinite(journey.actualDurationMin ?? NaN),
    )
    .map((journey) => {
      const departureMinute = (() => {
        const p = getZonedParts(journey.actualDeparture);
        return p.hour * 60 + p.minute;
      })();
      return {
        journey,
        routeId: journey.routeId,
        weekday: journey.weekday,
        date: journey.date,
        departureMinute,
        durationMin: Number(journey.actualDurationMin),
        chronologicalKey: journey.actualDeparture,
      };
    })
    .sort((a, b) => a.chronologicalKey.localeCompare(b.chronologicalKey));
}

export function learnStageStats(samples: JourneySample[]): Map<string, LearnedStageStats> {
  const accum = new Map<
    string,
    {
      mode: TransportMode;
      totals: number[];
      waits: number[];
      rides: number[];
      walks: number[];
      lastObserved: string;
    }
  >();

  for (const sample of samples) {
    for (const record of sample.journey.stages) {
      if (record.skipped) continue;
      const actual = deriveStageActual(record);
      if (!actual || actual.total <= 0) continue;
      const current =
        accum.get(record.stageId) ??
        {
          mode: record.mode,
          totals: [],
          waits: [],
          rides: [],
          walks: [],
          lastObserved: sample.journey.actualDeparture,
        };
      current.totals.push(actual.total);
      if (actual.wait != null) current.waits.push(actual.wait);
      if (actual.ride != null) current.rides.push(actual.ride);
      if (actual.walk != null) current.walks.push(actual.walk);
      if (sample.journey.actualDeparture > current.lastObserved) current.lastObserved = sample.journey.actualDeparture;
      accum.set(record.stageId, current);
    }
  }

  const result = new Map<string, LearnedStageStats>();
  for (const [stageId, data] of accum) {
    result.set(stageId, {
      stageId,
      mode: data.mode,
      count: data.totals.length,
      meanDuration: exponentiallyWeightedMean(data.totals.slice(-20), 8),
      waitMean: data.waits.length ? exponentiallyWeightedMean(data.waits.slice(-20), 8) : null,
      rideMean: data.rides.length ? exponentiallyWeightedMean(data.rides.slice(-20), 8) : null,
      walkMean: data.walks.length ? exponentiallyWeightedMean(data.walks.slice(-20), 8) : null,
      waitSamples: data.waits.length,
      rideSamples: data.rides.length,
      p70: quantile(data.totals, 0.7),
      p90: quantile(data.totals, 0.9),
      lastObserved: data.lastObserved,
    });
  }
  return result;
}

export function routeSamples(samples: JourneySample[], routeId: string): JourneySample[] {
  return samples.filter((sample) => sample.routeId === routeId);
}

export function stageStatsForRoute(
  stageStats: Map<string, LearnedStageStats>,
  stageIds: string[],
): LearnedStageStats[] {
  return stageIds
    .map((id) => stageStats.get(id))
    .filter((stats): stats is LearnedStageStats => Boolean(stats));
}

export function routeReliability(samples: JourneySample[]): number | null {
  const completed = samples.filter(
    (sample) => sample.journey.arrivalStatus !== 'unknown',
  );
  if (!completed.length) return null;
  const arrivedOnTime = completed.filter(
    (sample) => sample.journey.arrivalStatus === 'early' || sample.journey.arrivalStatus === 'on_time',
  ).length;
  return arrivedOnTime / completed.length;
}

export function routeAverage(samples: JourneySample[]): number | null {
  if (!samples.length) return null;
  return mean(samples.map((sample) => sample.durationMin));
}

export function routeRecentAverage(samples: JourneySample[], count = 10): number | null {
  if (!samples.length) return null;
  return mean(samples.slice(-count).map((sample) => sample.durationMin));
}

export function weekdayAverage(samples: JourneySample[], weekday: Weekday): number | null {
  const filtered = samples.filter((sample) => sample.weekday === weekday);
  if (!filtered.length) return null;
  return median(filtered.map((sample) => sample.durationMin));
}

export function confidenceForSamples(
  samples: JourneySample[],
  weekdaySamples: JourneySample[],
  expectedErrorMin: number | null,
): 'none' | 'low' | 'medium' | 'high' {
  if (samples.length === 0) return 'none';
  if (samples.length < 3) return 'low';
  const durations = samples.slice(-12).map((sample) => sample.durationMin);
  const spread = standardDeviation(durations);
  const stable = spread < 14;
  const accurate = expectedErrorMin == null || expectedErrorMin < 9;
  if (samples.length >= 8 && weekdaySamples.length >= 3 && stable && accurate) return 'high';
  if (samples.length >= 4 && accurate) return 'medium';
  return 'low';
}

export function computeModelStats(
  journeys: JourneyWithStages[],
  currentVersion: number,
): ModelStats {
  const completed = journeys.filter((journey) => journey.status === 'completed');
  const errors = completed
    .map((journey) => journey.predictionErrorMin)
    .filter((error): error is number => typeof error === 'number' && Number.isFinite(error));
  const onTime = completed.filter(
    (journey) => journey.arrivalStatus === 'early' || journey.arrivalStatus === 'on_time',
  );
  const ratedJourneys = completed.filter((journey) => journey.arrivalStatus !== 'unknown');
  return {
    id: 'current',
    modelVersion: currentVersion,
    globalMae: errors.length ? mae(errors) : null,
    globalRmse: errors.length ? rmse(errors) : null,
    bias: errors.length ? mean(errors) : null,
    onTimeRate: ratedJourneys.length ? onTime.length / ratedJourneys.length : null,
    sampleCount: completed.length,
    updatedAt: new Date().toISOString(),
    methodPerformance: {},
    residuals: errors.slice(-30),
  };
}

export function hasEnoughProbabilityEvidence(samples: JourneySample[], residualCount: number): boolean {
  return samples.length >= MIN_DATA_FOR_PROBABILITY && residualCount >= 3;
}

export function stageDurationForChart(record: JourneyStageRecord): number {
  return deriveStageActual(record)?.total ?? 0;
}

export function stageWaitForChart(record: JourneyStageRecord): number {
  return deriveStageActual(record)?.wait ?? 0;
}

export function groupStageAverages(journeys: JourneyWithStages[]): {
  mode: TransportMode;
  label: string;
  average: number;
  count: number;
}[] {
  const map = new Map<TransportMode, { total: number; count: number; label: string }>();
  for (const journey of journeys) {
    for (const stage of journey.stages) {
      if (stage.skipped) continue;
      const actual = deriveStageActual(stage);
      if (!actual || actual.total <= 0) continue;
      const current = map.get(stage.mode) ?? { total: 0, count: 0, label: stage.label };
      current.total += actual.total;
      current.count += 1;
      map.set(stage.mode, current);
    }
  }
  return [...map.entries()].map(([mode, value]) => ({
    mode,
    label: value.label,
    average: value.count ? value.total / value.count : 0,
    count: value.count,
  }));
}

export function waitAverageByMode(
  journeys: JourneyWithStages[],
  mode: TransportMode,
): { average: number | null; count: number } {
  const values: number[] = [];
  for (const journey of journeys) {
    for (const stage of journey.stages) {
      if (stage.mode !== mode || stage.skipped) continue;
      const wait = deriveStageActual(stage)?.wait;
      if (wait != null) values.push(wait);
    }
  }
  return { average: values.length ? mean(values) : null, count: values.length };
}

export function parseLectureMinutes(startTime: string): number {
  return minutesOfDayFromTime(startTime);
}
