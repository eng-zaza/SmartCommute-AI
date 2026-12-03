import type {
  ArrivalStatus,
  CommuteRoute,
  DeparturePlan,
  JourneyWithStages,
  LectureOccurrence,
  PredictionConfidence,
  PredictionMethod,
  RoutePrediction,
  RoutePriority,
  RouteRecommendation,
  RouteStage,
  StagePrediction,
  WalkingMicrobusComparison,
  Weekday,
} from '@/types';
import {
  DEFAULT_TOTAL_COMMUTE_MIN,
  MIN_DATA_FOR_PROBABILITY,
  RELIABILITY_BUFFER,
  WEEKDAY_SHORT_AR,
  WEEKDAY_SHORT_EN,
} from './constants';
import {
  completedSamples,
  confidenceForSamples,
  learnStageStats,
  routeReliability,
  routeSamples,
  type JourneySample,
} from './learning';
import type { LearnedStageStats } from '@/types';
import type { AppSettings } from '@/types';
import {
  circularMinuteDistance,
  clamp,
  exponentiallyWeightedMean,
  linearRegression,
  mae,
  mean,
  median,
  quantile,
  weightedMean,
} from './stats';
import {
  dateKeyOfISO,
  minutesOfDayFromTime,
  timeFromMinutes,
  weekdayOfDateKey,
  zonedDateTimeToISO,
} from './time';
import { routeCost, routeTransfers, routeWalkingMinutes } from './routes';

type LearnedMethod = 'route_mean' | 'weekday_mean' | 'time_neighbors' | 'ewma' | 'regression';
const LEARNED_METHODS: LearnedMethod[] = [
  'route_mean',
  'weekday_mean',
  'time_neighbors',
  'ewma',
  'regression',
];

const METHOD_PRIORS: Record<LearnedMethod, number> = {
  route_mean: 0.24,
  weekday_mean: 0.22,
  time_neighbors: 0.24,
  ewma: 0.18,
  regression: 0.12,
};

const METHOD_LABEL: Record<PredictionMethod, string> = {
  baseline: '60-minute cold-start baseline',
  route_mean: 'route-average model',
  weekday_mean: 'weekday-specific model',
  time_neighbors: 'time-of-day nearest neighbours',
  ewma: 'recent-journey weighted average',
  regression: 'local departure-time regression',
  ensemble: 'chronologically validated ensemble',
};

interface ValidationResult {
  ensembleErrors: number[];
  methodErrors: Record<string, number[]>;
  weights: Record<string, number>;
  lastMethod: PredictionMethod;
}

interface RouteTiming {
  departureMinute: number;
  prediction: RoutePrediction;
  bufferMin: number;
  onTimeProbability: number | null;
  evaluatedCandidates: number;
}

export interface PredictionEngineData {
  routes: CommuteRoute[];
  journeys: JourneyWithStages[];
  settings: AppSettings;
}

interface StageEstimate {
  minutes: number | null;
  wait: number | null;
  ride: number | null;
  walk: number | null;
  source: StagePrediction['source'];
  samples: number;
}

function routeIsActive(route: CommuteRoute): boolean {
  return !route.archived && route.stages.length > 0;
}

export class PredictionEngine {
  readonly routes: CommuteRoute[];
  readonly journeys: JourneyWithStages[];
  readonly settings: AppSettings;
  readonly samples: JourneySample[];
  readonly stageStats: Map<string, LearnedStageStats>;
  private readonly modeStats: Map<string, { wait: number | null; ride: number | null; walk: number | null; count: number }>;
  private readonly validationCache = new Map<string, ValidationResult>();
  private readonly predictionCache = new Map<string, RoutePrediction>();

  constructor(data: PredictionEngineData) {
    this.routes = data.routes.filter(routeIsActive);
    this.journeys = data.journeys;
    this.settings = data.settings;
    this.samples = completedSamples(data.journeys);
    this.stageStats = learnStageStats(this.samples);
    this.modeStats = this.buildModeStats();
  }

  private buildModeStats(): Map<string, { wait: number | null; ride: number | null; walk: number | null; count: number }> {
    const waits: Record<string, number[]> = {};
    const rides: Record<string, number[]> = {};
    const walks: Record<string, number[]> = {};
    for (const sample of this.samples) {
      for (const record of sample.journey.stages) {
        if (record.skipped) continue;
        const stats = this.stageStats.get(record.stageId);
        if (!stats) continue;
        if (stats.waitMean != null) (waits[record.mode] ??= []).push(stats.waitMean);
        if (stats.rideMean != null) (rides[record.mode] ??= []).push(stats.rideMean);
        if (stats.walkMean != null) (walks[record.mode] ??= []).push(stats.walkMean);
      }
    }
    const modes = new Set([...Object.keys(waits), ...Object.keys(rides), ...Object.keys(walks)]);
    const result = new Map();
    for (const mode of modes) {
      result.set(mode, {
        wait: waits[mode]?.length ? median(waits[mode]) : null,
        ride: rides[mode]?.length ? median(rides[mode]) : null,
        walk: walks[mode]?.length ? median(walks[mode]) : null,
        count: Math.max(waits[mode]?.length ?? 0, rides[mode]?.length ?? 0),
      });
    }
    return result;
  }

  getPreferredRoute(routeId: string | null | undefined): CommuteRoute | null {
    return this.routes.find((route) => route.id === routeId) ?? null;
  }

  predictRouteAt(route: CommuteRoute, dateKey: string, departureTime: string): RoutePrediction {
    const cacheKey = `${route.id}|${dateKey}|${departureTime}`;
    const cached = this.predictionCache.get(cacheKey);
    if (cached) return cached;
    const weekday = weekdayOfDateKey(dateKey);
    const departureMinute = minutesOfDayFromTime(departureTime);
    const prediction = routeIsActive(route)
      ? this.buildRoutePrediction(route, dateKey, weekday, departureMinute)
      : this.emptyRoutePrediction(route, dateKey, departureTime);
    this.predictionCache.set(cacheKey, prediction);
    return prediction;
  }

  private emptyRoutePrediction(route: CommuteRoute, dateKey: string, departureTime: string): RoutePrediction {
    return {
      routeId: route.id,
      durationMin: 0,
      stagePredictions: [],
      waitMin: 0,
      walkingMin: 0,
      transfers: 0,
      costEGP: 0,
      confidence: 'none',
      expectedErrorMin: null,
      method: 'baseline',
      sampleCount: 0,
      onTimeProbability: null,
      unallocatedMin: 0,
      reliability: null,
      onTimeRate: null,
      departureISO: zonedDateTimeToISO(dateKey, departureTime),
      departureMinuteOfDay: minutesOfDayFromTime(departureTime),
    };
  }

  private buildRoutePrediction(
    route: CommuteRoute,
    dateKey: string,
    weekday: Weekday,
    departureMinute: number,
  ): RoutePrediction {
    const samples = routeSamples(this.samples, route.id);
    const weekdaySamples = samples.filter((sample) => sample.weekday === weekday);
    const target = { weekday, departureMinute };
    const validation = this.validateRoute(route.id, samples);
    const learnedPredictions = this.methodPredictions(samples, target);
    let method: PredictionMethod = 'baseline';
    let durationMin = DEFAULT_TOTAL_COMMUTE_MIN;
    let expectedErrorMin: number | null = null;

    if (samples.length > 0) {
      const methodTotal = this.ensemblePrediction(learnedPredictions, validation.weights);
      if (methodTotal != null) {
        durationMin = methodTotal;
        const availableMethods = Object.keys(learnedPredictions) as LearnedMethod[];
        const ranked = availableMethods
          .filter((key) => validation.weights[key] != null)
          .sort((a, b) => (validation.weights[b] ?? 0) - (validation.weights[a] ?? 0));
        method = availableMethods.length > 1 && validation.weights[ranked[0]] != null ? 'ensemble' : ranked[0] ?? 'route_mean';
      } else {
        durationMin = samples.at(-1)?.durationMin ?? DEFAULT_TOTAL_COMMUTE_MIN;
        method = 'route_mean';
      }
      const errors = validation.ensembleErrors.slice(-12);
      expectedErrorMin = errors.length ? mae(errors) : null;
    }

    let stagePredictions = route.stages.map((stage) => this.estimateStage(stage, route.id, dateKey));
    let knownSum = stagePredictions.reduce((sum, stage) => sum + (stage.minutes ?? 0), 0);
    if (samples.length === 0 && knownSum > durationMin) {
      // Cold start: explicit user estimates are more specific than the 60-minute
      // overall baseline, but we never invent unknown stage durations.
      durationMin = knownSum;
    }
    durationMin = Math.max(1, Math.round(durationMin));
    if (knownSum > durationMin) {
      // Stage forecasts can be noisier than the route-level ensemble. Preserve
      // the route-level (weekday/time aware) total and proportionally scale the
      // breakdown so the UI never adds up to more than the prediction.
      const scale = durationMin / knownSum;
      stagePredictions = stagePredictions.map((stage) => ({
        ...stage,
        minutes: stage.minutes == null ? null : Math.round(stage.minutes * scale * 10) / 10,
        waitMinutes: stage.waitMinutes == null ? null : Math.round(stage.waitMinutes * scale * 10) / 10,
        rideMinutes: stage.rideMinutes == null ? null : Math.round(stage.rideMinutes * scale * 10) / 10,
        walkMinutes: stage.walkMinutes == null ? null : Math.round(stage.walkMinutes * scale * 10) / 10,
      }));
      knownSum = stagePredictions.reduce((sum, stage) => sum + (stage.minutes ?? 0), 0);
    }
    const unallocatedMin = Math.max(0, Math.round((durationMin - knownSum) * 10) / 10);
    const waitMin = stagePredictions.reduce((sum, stage) => sum + (stage.waitMinutes ?? 0), 0);
    const walkingMin = stagePredictions.reduce((sum, stage) => sum + (stage.walkMinutes ?? 0), 0);
    const confidence = confidenceForSamples(samples, weekdaySamples, expectedErrorMin);
    const onTimeRate = routeReliability(samples);
    const costEGP = routeCost(route);
    const transfers = routeTransfers(route);
    const reliability =
      onTimeRate == null
        ? null
        : clamp(
            onTimeRate * 0.8 +
              (confidence === 'high' ? 0.15 : confidence === 'medium' ? 0.08 : confidence === 'low' ? 0.03 : 0),
            0,
            1,
          );

    return {
      routeId: route.id,
      durationMin,
      stagePredictions,
      waitMin,
      walkingMin,
      transfers,
      costEGP,
      confidence,
      expectedErrorMin,
      method,
      sampleCount: samples.length,
      onTimeProbability: null,
      unallocatedMin,
      reliability,
      onTimeRate,
      departureISO: zonedDateTimeToISO(dateKey, timeFromMinutes(departureMinute)),
      departureMinuteOfDay: departureMinute,
    };
  }

  private estimateStage(stage: RouteStage, routeId: string, dateKey: string): StagePrediction {
    const stats = this.stageStats.get(stage.id);
    const modeStat = this.modeStats.get(stage.mode);
    let estimate: StageEstimate;
    if (stats && stats.count > 0) {
      let minutes = stats.meanDuration;
      let wait = stats.waitMean ?? stage.waitMin ?? modeStat?.wait ?? null;
      let ride = stats.rideMean ?? stage.durationMin ?? modeStat?.ride ?? null;
      let walk = stage.extraWalkMin ?? null;
      if (stage.mode === 'walking') {
        minutes = stats.walkMean ?? stats.meanDuration;
        wait = null;
        ride = null;
        walk = minutes;
      } else if (stage.mode === 'microbus') {
        wait = stats.waitMean ?? stage.waitMin ?? modeStat?.wait ?? null;
        ride = stats.rideMean ?? stage.durationMin ?? 5;
        walk = stage.extraWalkMin ?? 0;
      }
      estimate = {
        minutes,
        wait,
        ride,
        walk,
        source: 'learned',
        samples: stats.count,
      };
    } else {
      estimate = this.fallbackStageEstimate(stage, modeStat);
    }

    return {
      stageId: stage.id,
      mode: stage.mode,
      label: stage.label,
      minutes: estimate.minutes == null ? null : Math.round(estimate.minutes * 10) / 10,
      waitMinutes: estimate.wait == null ? null : Math.round(estimate.wait * 10) / 10,
      rideMinutes: estimate.ride == null ? null : Math.round(estimate.ride * 10) / 10,
      walkMinutes: estimate.walk == null ? null : Math.round(estimate.walk * 10) / 10,
      costEGP: Math.max(0, stage.costEGP ?? 0),
      source: estimate.source,
      sampleCount: estimate.samples,
    };
  }

  private fallbackStageEstimate(
    stage: RouteStage,
    modeStat: { wait: number | null; ride: number | null; walk: number | null; count: number } | undefined,
  ): StageEstimate {
    const manualWait = stage.waitMin ?? null;
    const manualDuration = stage.durationMin ?? null;
    const extraWalk = stage.extraWalkMin ?? 0;
    if (stage.mode === 'walking') {
      const minutes = manualDuration ?? 15;
      return { minutes, wait: null, ride: null, walk: minutes, source: manualDuration != null ? 'manual' : 'default', samples: 0 };
    }
    if (stage.mode === 'microbus') {
      const wait = manualWait ?? modeStat?.wait ?? null;
      const ride = manualDuration ?? 5;
      const walk = extraWalk;
      const minutes = (wait ?? 0) + ride + walk;
      const source: StagePrediction['source'] =
        manualWait != null || manualDuration != null ? 'manual' : modeStat ? 'learned' : 'default';
      return { minutes, wait, ride, walk, source, samples: modeStat?.count ?? 0 };
    }
    if (stage.mode === 'waiting') {
      const minutes = (manualWait ?? manualDuration ?? modeStat?.wait ?? 0) + extraWalk;
      return { minutes, wait: manualWait ?? modeStat?.wait ?? minutes, ride: null, walk: extraWalk || null, source: manualWait != null ? 'manual' : modeStat ? 'learned' : 'unknown', samples: modeStat?.count ?? 0 };
    }
    if (manualWait == null && manualDuration == null) {
      return { minutes: null, wait: null, ride: null, walk: extraWalk || null, source: 'unknown', samples: 0 };
    }
    const wait = manualWait ?? 0;
    const ride = manualDuration ?? 0;
    return {
      minutes: wait + ride + extraWalk,
      wait: manualWait,
      ride: manualDuration,
      walk: extraWalk || null,
      source: 'manual',
      samples: 0,
    };
  }

  private methodPredictions(
    samples: JourneySample[],
    target: { weekday: Weekday; departureMinute: number },
  ): Partial<Record<LearnedMethod, number>> {
    const predictions: Partial<Record<LearnedMethod, number>> = {};
    if (!samples.length) return predictions;
    predictions.route_mean = this.routeMeanPrediction(samples);
    if (samples.length >= 2) predictions.ewma = this.ewmaPrediction(samples);
    const weekdaySamples = samples.filter((sample) => sample.weekday === target.weekday);
    if (weekdaySamples.length >= 1) {
      const weekdayValue = median(weekdaySamples.slice(-15).map((sample) => sample.durationMin));
      const routeValue = predictions.route_mean ?? this.routeMeanPrediction(samples);
      predictions.weekday_mean = weekdaySamples.length >= 3 ? weekdayValue : (weekdayValue * weekdaySamples.length + routeValue * 2) / (weekdaySamples.length + 2);
    }
    if (samples.length >= 3) {
      const neighbor = this.neighborPrediction(samples, target);
      if (neighbor != null) predictions.time_neighbors = neighbor;
    }
    if (samples.length >= 7) {
      const regression = this.regressionPrediction(samples, target);
      if (regression != null) predictions.regression = regression;
    }
    return predictions;
  }

  private routeMeanPrediction(samples: JourneySample[]): number {
    const recent = samples.slice(-20);
    return weightedMean(
      recent.map((sample, index) => ({
        value: sample.durationMin,
        weight: Math.sqrt(index + 1),
      })),
    );
  }

  private ewmaPrediction(samples: JourneySample[]): number {
    return exponentiallyWeightedMean(samples.slice(-20).map((sample) => sample.durationMin), 5);
  }

  private neighborPrediction(
    samples: JourneySample[],
    target: { weekday: Weekday; departureMinute: number },
  ): number | null {
    const ranked = samples
      .map((sample) => {
        const timeDistance = circularMinuteDistance(sample.departureMinute, target.departureMinute);
        const weekdayFactor =
          sample.weekday === target.weekday
            ? 2.4
            : Math.abs(sample.weekday - target.weekday) === 1
              ? 1.0
              : 0.45;
        const weight = Math.exp(-timeDistance / 42) * weekdayFactor;
        return { value: sample.durationMin, weight };
      })
      .sort((a, b) => b.weight - a.weight)
      .slice(0, 10);
    if (ranked.length < 3 || ranked.every((item) => item.weight < 0.04)) return null;
    return weightedMean(ranked);
  }

  private regressionPrediction(
    samples: JourneySample[],
    target: { weekday: Weekday; departureMinute: number },
  ): number | null {
    // A compact ridge-free local regression over cyclical departure time and
    // weekday indicators. It is deliberately small (9 coefficients) and is only
    // used once enough observations exist.
    const point = this.regressionFeatures(samples[0]?.departureMinute ?? 0, samples[0]?.weekday ?? 0);
    const featureCount = point.length;
    const X: number[][] = [];
    const y: number[] = [];
    for (const sample of samples) {
      X.push(this.regressionFeatures(sample.departureMinute, sample.weekday));
      y.push(sample.durationMin);
    }
    const ridge = 0.6;
    const xtx = Array.from({ length: featureCount }, () => Array(featureCount).fill(0));
    const xty = Array(featureCount).fill(0);
    for (let i = 0; i < X.length; i += 1) {
      for (let a = 0; a < featureCount; a += 1) {
        xty[a] += X[i][a] * y[i];
        for (let b = 0; b < featureCount; b += 1) {
          xtx[a][b] += X[i][a] * X[i][b];
        }
      }
    }
    for (let i = 0; i < featureCount; i += 1) xtx[i][i] += ridge;
    const coefficients = solveGaussian(xtx, xty);
    if (!coefficients) return null;
    const features = this.regressionFeatures(target.departureMinute, target.weekday);
    const prediction = coefficients.reduce((sum, coefficient, index) => sum + coefficient * features[index], 0);
    if (!Number.isFinite(prediction) || prediction < 10 || prediction > 240) return null;
    return prediction;
  }

  private regressionFeatures(departureMinute: number, weekday: Weekday): number[] {
    const angle = (departureMinute / 1440) * Math.PI * 2;
    const features = [1, Math.sin(angle), Math.cos(angle)];
    for (let day = 0; day < 6; day += 1) features.push(weekday === day ? 1 : 0);
    return features;
  }

  private ensemblePrediction(
    predictions: Partial<Record<LearnedMethod, number>>,
    weights: Record<string, number>,
  ): number | null {
    const entries = (Object.entries(predictions) as [LearnedMethod, number][]).filter(
      ([, value]) => Number.isFinite(value) && value > 0,
    );
    if (!entries.length) return null;
    if (entries.length === 1) return entries[0][1];
    return weightedMean(
      entries.map(([method, value]) => ({
        value,
        weight: Math.max(0.001, weights[method] ?? METHOD_PRIORS[method] ?? 0.1),
      })),
    );
  }

  private validateRoute(routeId: string, samples: JourneySample[]): ValidationResult {
    const cached = this.validationCache.get(routeId);
    if (cached) return cached;
    const methodErrors: Record<string, number[]> = {};
    const ensembleErrors: number[] = [];
    const minTraining = 3;
    for (let i = minTraining; i < samples.length; i += 1) {
      const train = samples.slice(0, i);
      const target = {
        weekday: samples[i].weekday,
        departureMinute: samples[i].departureMinute,
      };
      const predictions = this.methodPredictions(train, target);
      const weights = this.weightsFromErrors(methodErrors, Object.keys(predictions) as LearnedMethod[]);
      const ensemble = this.ensemblePrediction(predictions, weights);
      if (ensemble != null) ensembleErrors.push(samples[i].durationMin - ensemble);
      for (const [method, prediction] of Object.entries(predictions)) {
        (methodErrors[method] ??= []).push(samples[i].durationMin - prediction);
      }
    }
    const weights = this.weightsFromErrors(methodErrors, LEARNED_METHODS);
    const weightsRecent: Record<string, number> = {};
    for (const [method, errors] of Object.entries(methodErrors)) {
      const recentMae = mae(errors.slice(-15));
      weightsRecent[method] = 1 / Math.pow(recentMae + 4, 2);
    }
    const total = Object.values(weightsRecent).reduce((sum, value) => sum + value, 0);
    if (total > 0) {
      for (const key of Object.keys(weightsRecent)) weightsRecent[key] /= total;
    }
    const result: ValidationResult = {
      ensembleErrors,
      methodErrors,
      weights: Object.keys(weightsRecent).length ? weightsRecent : weights,
      lastMethod: Object.keys(weightsRecent).length > 1 ? 'ensemble' : 'route_mean',
    };
    this.validationCache.set(routeId, result);
    return result;
  }

  private weightsFromErrors(
    methodErrors: Record<string, number[]>,
    methods: LearnedMethod[],
  ): Record<string, number> {
    const weights: Record<string, number> = {};
    for (const method of methods) {
      const errors = methodErrors[method] ?? [];
      const error = errors.length ? mae(errors.slice(-15)) : null;
      weights[method] = error == null ? METHOD_PRIORS[method] : METHOD_PRIORS[method] / Math.pow(error + 4, 1.35);
    }
    const total = Object.values(weights).reduce((sum, value) => sum + value, 0);
    if (total > 0) for (const key of Object.keys(weights)) weights[key] /= total;
    return weights;
  }

  bufferForRoute(route: CommuteRoute): { bufferMin: number; residuals: number[]; expectedErrorMin: number | null } {
    const samples = routeSamples(this.samples, route.id);
    const validation = this.validateRoute(route.id, samples);
    const residuals = validation.ensembleErrors.slice(-25);
    const defaultBuffer =
      this.settings.reliability === 'maximum' ? 12 : this.settings.reliability === 'high' ? 8 : 5;
    let buffer = defaultBuffer;
    if (residuals.length >= 3) {
      const q = quantile(residuals, RELIABILITY_BUFFER[this.settings.reliability]);
      buffer = Math.max(defaultBuffer * 0.6, Math.ceil(q));
    }
    const rounded = Math.round(clamp(buffer, 2, 25));
    return {
      bufferMin: rounded,
      residuals,
      expectedErrorMin: residuals.length ? mae(residuals) : null,
    };
  }

  estimateOnTimeProbability(residuals: number[], slackMin: number): number | null {
    if (residuals.length < MIN_DATA_FOR_PROBABILITY) return null;
    const onTime = residuals.filter((residual) => residual <= slackMin).length;
    return clamp(onTime / residuals.length, 0.02, 0.98);
  }

  private solveRouteTiming(
    route: CommuteRoute,
    dateKey: string,
    targetMinute: number,
  ): RouteTiming {
    const { bufferMin, residuals } = this.bufferForRoute(route);
    let evaluatedCandidates = 0;
    let fallback: { minute: number; prediction: RoutePrediction } | null = null;
    const maxDeduction = 210;
    for (let offset = 1; offset <= maxDeduction; offset += 1) {
      const departureMinute = targetMinute - offset;
      const departureTime = timeFromMinutes(departureMinute);
      const prediction = this.predictRouteAt(route, dateKey, departureTime);
      evaluatedCandidates += 1;
      if (!fallback) fallback = { minute: departureMinute, prediction };
      if (departureMinute + prediction.durationMin + bufferMin <= targetMinute) {
        const slack = targetMinute - departureMinute - prediction.durationMin;
        return {
          departureMinute,
          prediction,
          bufferMin,
          onTimeProbability: this.estimateOnTimeProbability(residuals, slack),
          evaluatedCandidates,
        };
      }
    }
    const last = fallback ?? {
      minute: targetMinute - maxDeduction,
      prediction: this.predictRouteAt(route, dateKey, timeFromMinutes(targetMinute - maxDeduction)),
    };
    return {
      departureMinute: last.minute,
      prediction: last.prediction,
      bufferMin,
      onTimeProbability: this.estimateOnTimeProbability(
        residuals,
        targetMinute - last.minute - last.prediction.durationMin,
      ),
      evaluatedCandidates,
    };
  }

  recommendRoutes(
    dateKey: string,
    targetMinute: number,
    options: { lectureRouteId?: string | null; priority?: RoutePriority } = {},
  ): RouteRecommendation[] {
    const priority = options.priority ?? this.settings.routePriority;
    const timings = this.routes.map((route) => ({
      route,
      timing: this.solveRouteTiming(route, dateKey, targetMinute),
    }));
    if (!timings.length) return [];
    const durations = timings.map((item) => item.timing.prediction.durationMin);
    const costs = timings.map((item) => item.timing.prediction.costEGP);
    const walkings = timings.map((item) => item.timing.prediction.walkingMin);
    const transfers = timings.map((item) => item.timing.prediction.transfers);
    const normalize = (value: number, values: number[], invert = false) => {
      const min = Math.min(...values);
      const max = Math.max(...values);
      if (max === min) return 0.5;
      const normalized = (value - min) / (max - min);
      return invert ? 1 - normalized : normalized;
    };
    const recommendations = timings.map(({ route, timing }): RouteRecommendation => {
      const prediction = timing.prediction;
      const reliability = prediction.onTimeRate ?? 0.35;
      let score = 0;
      if (priority === 'fastest') {
        score = normalize(prediction.durationMin, durations, true);
      } else if (priority === 'reliable') {
        score = reliability * 0.82 + (prediction.confidence === 'high' ? 0.12 : prediction.confidence === 'medium' ? 0.07 : 0) + normalize(prediction.durationMin, durations, true) * 0.06;
      } else if (priority === 'cheapest') {
        score = normalize(prediction.costEGP, costs, true) * 0.85 + normalize(prediction.durationMin, durations, true) * 0.15;
      } else if (priority === 'least_walking') {
        score = normalize(prediction.walkingMin, walkings, true) * 0.85 + normalize(prediction.durationMin, durations, true) * 0.15;
      } else if (priority === 'least_transfers') {
        score = normalize(prediction.transfers, transfers, true) * 0.85 + normalize(prediction.durationMin, durations, true) * 0.15;
      } else {
        score =
          normalize(prediction.durationMin, durations, true) * 0.42 +
          reliability * 0.23 +
          normalize(prediction.walkingMin, walkings, true) * 0.14 +
          normalize(prediction.transfers, transfers, true) * 0.1 +
          normalize(prediction.costEGP, costs, true) * 0.11;
      }
      if (route.isPreferred) score += 0.035;
      if (options.lectureRouteId && route.id === options.lectureRouteId) score += 0.08;
      if (this.settings.preferredRouteId === route.id) score += 0.025;
      const reasons = this.recommendationReasons(route, timing, priority);
      return {
        route,
        predictionMin: prediction.durationMin,
        reliability: prediction.reliability,
        costEGP: prediction.costEGP,
        transfers: prediction.transfers,
        walkingMin: prediction.walkingMin,
        waitMin: prediction.waitMin,
        onTimeRate: prediction.onTimeRate,
        score,
        reasons,
      };
    });
    return recommendations.sort((a, b) => b.score - a.score);
  }

  private recommendationReasons(
    route: CommuteRoute,
    timing: RouteTiming,
    priority: RoutePriority,
  ): string[] {
    const ar = this.settings.language === 'ar';
    const prediction = timing.prediction;
    const reasons: string[] = [];
    if (priority === 'fastest') {
      reasons.push(ar ? 'أسرع مسار متوقع حسب الرحلات المسجلة.' : 'Fastest predicted route from your recorded journeys.');
    } else if (priority === 'reliable') {
      reasons.push(
        prediction.onTimeRate == null
          ? ar
            ? 'لا توجد بعد بيانات كافية عن الالتزام بالوقت لهذا المسار.'
            : 'Not enough on-time history for this route yet.'
          : ar
            ? `وصلت في الموعد أو قبل الموعد في ${Math.round(prediction.onTimeRate * 100)}% من الرحلات المسجلة.`
            : `Arrived on time or early in ${Math.round(prediction.onTimeRate * 100)}% of recorded journeys.`,
      );
    } else if (priority === 'cheapest') {
      reasons.push(ar ? `التكلفة التقديرية ${prediction.costEGP} جنيه.` : `Estimated cost is ${prediction.costEGP} EGP.`);
    } else if (priority === 'least_walking') {
      reasons.push(ar ? `${Math.round(prediction.walkingMin)} دقيقة مشي فقط.` : `Only ${Math.round(prediction.walkingMin)} minutes of walking.`);
    } else if (priority === 'least_transfers') {
      reasons.push(ar ? `${prediction.transfers} مراحل انتقالية.` : `${prediction.transfers} transit stages.`);
    } else {
      if (prediction.durationMin <= 65) {
        reasons.push(ar ? `مدة متوقعة ${prediction.durationMin} دقيقة.` : `${prediction.durationMin} minute expected journey.`);
      }
      if (prediction.onTimeRate != null) {
        reasons.push(
          ar
            ? `سجل الالتزام بالوقت ${Math.round(prediction.onTimeRate * 100)}%.`
            : `${Math.round(prediction.onTimeRate * 100)}% historical on-time rate.`,
        );
      }
      if (prediction.walkingMin <= 15) {
        reasons.push(ar ? 'مشي محدود.' : 'Limited walking.');
      }
    }
    if (prediction.sampleCount > 0) {
      reasons.push(
        ar
          ? `مبني على ${prediction.sampleCount} رحلة مكتملة لهذا المسار.`
          : `Based on ${prediction.sampleCount} completed journeys on this route.`,
      );
    } else {
      reasons.push(
        ar
          ? 'تقدير أولي 60 دقيقة حتى تجمع رحلات حقيقية.'
          : 'Cold-start 60-minute estimate until real journeys are recorded.',
      );
    }
    if (route.isPreferred) reasons.push(ar ? 'مسارك المفضل.' : 'Your preferred route.');
    return reasons;
  }

  getDeparturePlan(
    dateKey: string,
    lecture: LectureOccurrence | null,
    options: { priority?: RoutePriority } = {},
  ): DeparturePlan {
    const ar = this.settings.language === 'ar';
    const weekday = weekdayOfDateKey(dateKey);
    if (!lecture || lecture.cancelled) {
      return {
        date: dateKey,
        weekday,
        isUniversityDay: false,
        lecture: null,
        firstLectureStart: null,
        targetArrival: null,
        recommendedWake: null,
        preparationMin: this.settings.preparationMin,
        recommendedDeparture: null,
        predictedJourneyMin: null,
        delayBufferMin: 0,
        route: null,
        alternativeRoute: null,
        stagePredictions: [],
        confidence: 'none',
        expectedErrorMin: null,
        onTimeProbability: null,
        lateRisk: 'unknown',
        method: 'baseline',
        reasons: [ar ? 'لا توجد محاضرات نشطة في هذا اليوم.' : 'No active lectures on this day.'],
        departureISO: null,
        targetArrivalISO: null,
        wakeISO: null,
        unallocatedMin: 0,
        evaluatedDepartureCandidates: 0,
      };
    }
    const targetMinute = minutesOfDayFromTime(lecture.startTime) - this.settings.arrivalBufferMin;
    const targetTime = timeFromMinutes(targetMinute);
    const targetArrivalISO = zonedDateTimeToISO(dateKey, targetTime);
    const recommendations = this.recommendRoutes(dateKey, targetMinute, {
      lectureRouteId: lecture.routeId,
      priority: options.priority,
    });
    if (!recommendations.length) {
      return {
        date: dateKey,
        weekday,
        isUniversityDay: true,
        lecture,
        firstLectureStart: lecture.startTime,
        targetArrival: targetTime,
        recommendedWake: null,
        preparationMin: this.settings.preparationMin,
        recommendedDeparture: null,
        predictedJourneyMin: null,
        delayBufferMin: 0,
        route: null,
        alternativeRoute: null,
        stagePredictions: [],
        confidence: 'none',
        expectedErrorMin: null,
        onTimeProbability: null,
        lateRisk: 'unknown',
        method: 'baseline',
        reasons: [ar ? 'أضف مساراً واحداً على الأقل لحساب وقت المغادرة.' : 'Add at least one route to calculate a departure time.'],
        departureISO: null,
        targetArrivalISO,
        wakeISO: null,
        unallocatedMin: 0,
        evaluatedDepartureCandidates: 0,
      };
    }
    const best = recommendations[0];
    const timing = this.solveRouteTiming(best.route, dateKey, targetMinute);
    const prediction = timing.prediction;
    const departureTime = timeFromMinutes(timing.departureMinute);
    const departureISO = zonedDateTimeToISO(dateKey, departureTime);
    const preparationMin = lecture.preparationMin || this.settings.preparationMin;
    const wakeMinute = timing.departureMinute - preparationMin;
    const recommendedWake = timeFromMinutes(wakeMinute);
    const wakeISO = zonedDateTimeToISO(dateKey, recommendedWake);
    const risk: DeparturePlan['lateRisk'] =
      timing.departureMinute + prediction.durationMin > targetMinute
        ? 'high'
        : timing.onTimeProbability == null
          ? prediction.confidence === 'none'
            ? 'unknown'
            : 'medium'
          : timing.onTimeProbability >= 0.8
            ? 'low'
            : timing.onTimeProbability >= 0.6
              ? 'medium'
              : 'high';
    const reasons = [...best.reasons];
    reasons.push(
      ar
        ? `تم فحص ${timing.evaluatedCandidates} وقت مغادرة محتمل واختيار أحدث وقت يترك هامش تأخير ${timing.bufferMin} دقيقة.`
        : `Checked ${timing.evaluatedCandidates} possible departure times and chose the latest that keeps a ${timing.bufferMin}-minute delay buffer.`,
    );
    reasons.push(
      ar
        ? `طريقة التنبؤ: ${METHOD_LABEL[prediction.method]}.`
        : `Prediction method: ${METHOD_LABEL[prediction.method]}.`,
    );
    return {
      date: dateKey,
      weekday,
      isUniversityDay: true,
      lecture,
      firstLectureStart: lecture.startTime,
      targetArrival: targetTime,
      recommendedWake,
      preparationMin,
      recommendedDeparture: departureTime,
      predictedJourneyMin: prediction.durationMin,
      delayBufferMin: timing.bufferMin,
      route: best.route,
      alternativeRoute: recommendations[1]?.route ?? null,
      stagePredictions: prediction.stagePredictions,
      confidence: prediction.confidence,
      expectedErrorMin: prediction.expectedErrorMin,
      onTimeProbability: timing.onTimeProbability,
      lateRisk: risk,
      method: prediction.method,
      reasons,
      departureISO,
      targetArrivalISO,
      wakeISO,
      unallocatedMin: prediction.unallocatedMin,
      evaluatedDepartureCandidates: timing.evaluatedCandidates,
    };
  }

  compareWalkingAndMicrobus(dateKey: string, time = '07:00'): WalkingMicrobusComparison | null {
    const walkingRoutes = this.routes.filter((route) => route.stages.at(-1)?.mode === 'walking');
    const microbusRoutes = this.routes.filter((route) => route.stages.at(-1)?.mode === 'microbus');
    if (!walkingRoutes.length || !microbusRoutes.length) return null;
    let best: { walking: CommuteRoute; microbus: CommuteRoute; prefix: number } | null = null;
    for (const walking of walkingRoutes) {
      for (const microbus of microbusRoutes) {
        const walkingPrefix = walking.stages.slice(0, -1).map((stage) => stage.mode);
        const microbusPrefix = microbus.stages.slice(0, -1).map((stage) => stage.mode);
        let prefix = 0;
        while (prefix < walkingPrefix.length && prefix < microbusPrefix.length && walkingPrefix[prefix] === microbusPrefix[prefix]) {
          prefix += 1;
        }
        if (!best || prefix > best.prefix) best = { walking, microbus, prefix };
      }
    }
    if (!best) return null;
    const walkingRouteStage = best.walking.stages.at(-1);
    const microbusRouteStage = best.microbus.stages.at(-1);
    const walkingPrediction = this.predictRouteAt(best.walking, dateKey, time);
    const microbusPrediction = this.predictRouteAt(best.microbus, dateKey, time);
    const walkingStageStats = walkingRouteStage ? this.stageStats.get(walkingRouteStage.id) : undefined;
    const microbusStageStats = microbusRouteStage ? this.stageStats.get(microbusRouteStage.id) : undefined;
    // Compare the actual final-leg components rather than the scaled route
    // breakdown, so the walk-versus-microbus arithmetic is transparent.
    const walkingMin = walkingStageStats?.meanDuration ?? walkingRouteStage?.durationMin ?? 15;
    const microbusWaitMin = microbusStageStats?.waitMean ?? microbusRouteStage?.waitMin ?? 0;
    const microbusRideMin = microbusStageStats?.rideMean ?? microbusRouteStage?.durationMin ?? 5;
    const microbusExtraWalkMin = microbusRouteStage?.extraWalkMin ?? 0;
    const microbusTotalMin = microbusWaitMin + microbusRideMin + microbusExtraWalkMin;
    const differenceMin = Math.abs(walkingMin - microbusTotalMin);
    const faster: WalkingMicrobusComparison['faster'] =
      differenceMin < 0.75 ? 'tie' : walkingMin < microbusTotalMin ? 'walking' : 'microbus';
    const walkSamples = walkingStageStats?.count ?? 0;
    const microSamples = microbusStageStats?.count ?? 0;
    const walkingOnTime = walkingPrediction.onTimeRate;
    const microbusOnTime = microbusPrediction.onTimeRate;
    const ar = this.settings.language === 'ar';
    const reliabilityCaveat =
      microbusOnTime != null && walkingOnTime != null && microbusOnTime + 0.12 < walkingOnTime
        ? ar
          ? ' لاحظ أن معدل الوصول في الموعد تاريخياً أعلى للمشي.'
          : ' Note: the walking alternative has a higher historical on-time rate.'
        : '';
    const confidence: PredictionConfidence =
      Math.min(walkSamples, microSamples) >= 5
        ? 'high'
        : Math.min(walkSamples, microSamples) >= 2
          ? 'medium'
          : walkSamples > 0 || microSamples > 0
            ? 'low'
            : 'none';
    const reason = (
      faster === 'tie'
        ? ar
          ? `المشي والميكروباص متقاربان (${walkingMin.toFixed(0)} دقيقة مقابل ${microbusTotalMin.toFixed(0)} دقيقة).`
          : `Walking and microbus are effectively tied (${walkingMin.toFixed(0)} vs ${microbusTotalMin.toFixed(0)} min).`
        : faster === 'walking'
          ? ar
            ? `المشي أسرع متوقعاً (${walkingMin.toFixed(0)} دقيقة) من الميكروباص (${microbusTotalMin.toFixed(0)} دقيقة: انتظار ${microbusWaitMin.toFixed(0)} + ركوب ${microbusRideMin.toFixed(0)} + مشي ${microbusExtraWalkMin.toFixed(0)}).`
            : `Walking is predicted faster (${walkingMin.toFixed(0)} min) than microbus (${microbusTotalMin.toFixed(0)} min: ${microbusWaitMin.toFixed(0)} wait + ${microbusRideMin.toFixed(0)} ride + ${microbusExtraWalkMin.toFixed(0)} walk).`
          : ar
            ? `الميكروباص أسرع متوقعاً (${microbusTotalMin.toFixed(0)} دقيقة: انتظار ${microbusWaitMin.toFixed(0)} + ركوب ${microbusRideMin.toFixed(0)} + مشي ${microbusExtraWalkMin.toFixed(0)}) من المشي (${walkingMin.toFixed(0)} دقيقة).`
            : `Microbus is predicted faster (${microbusTotalMin.toFixed(0)} min: ${microbusWaitMin.toFixed(0)} wait + ${microbusRideMin.toFixed(0)} ride + ${microbusExtraWalkMin.toFixed(0)} walk) than walking (${walkingMin.toFixed(0)} min).`
    ) + reliabilityCaveat;
    return {
      walkingRoute: best.walking,
      microbusRoute: best.microbus,
      walkingMin,
      microbusWaitMin,
      microbusRideMin,
      microbusExtraWalkMin,
      microbusTotalMin,
      faster,
      differenceMin,
      confidence,
      reason:
        confidence === 'none'
          ? `${reason} ${ar ? 'هذا تقدير أولي وليس تعلماً من رحلات حقيقية.' : 'This is an initial estimate, not learned from real journeys yet.'}`
          : reason,
    };
  }
}

function solveGaussian(matrix: number[][], vector: number[]): number[] | null {
  const n = vector.length;
  const a = matrix.map((row, index) => [...row, vector[index]]);
  for (let col = 0; col < n; col += 1) {
    let pivot = col;
    for (let row = col + 1; row < n; row += 1) {
      if (Math.abs(a[row][col]) > Math.abs(a[pivot][col])) pivot = row;
    }
    if (Math.abs(a[pivot][col]) < 1e-9) return null;
    [a[col], a[pivot]] = [a[pivot], a[col]];
    for (let row = col + 1; row < n; row += 1) {
      const factor = a[row][col] / a[col][col];
      for (let k = col; k <= n; k += 1) a[row][k] -= factor * a[col][k];
    }
  }
  const solution = Array(n).fill(0);
  for (let row = n - 1; row >= 0; row -= 1) {
    let sum = a[row][n];
    for (let col = row + 1; col < n; col += 1) sum -= a[row][col] * solution[col];
    solution[row] = sum / a[row][row];
  }
  return solution.every(Number.isFinite) ? solution : null;
}

// Exported for focused unit tests.
export function predictFromSamplesForTest(
  samples: JourneySample[],
  target: { weekday: Weekday; departureMinute: number },
  method: LearnedMethod,
): number | null {
  const engine = new PredictionEngine({
    routes: [],
    journeys: [],
    settings: {
      id: 'app',
      onboardingComplete: true,
      language: 'en',
      theme: 'dark',
      timeFormat: '12',
      preparationMin: 30,
      arrivalBufferMin: 10,
      reliability: 'balanced',
      routePriority: 'balanced',
      preferredRouteId: null,
      notificationsEnabled: false,
      notifyMinutesBeforeWake: 10,
      notifyMinutesBeforeDeparture: 5,
      dataSaver: false,
      reduceMotion: false,
      lastBackupAt: null,
      backupReminderDays: 14,
      modelVersion: 1,
      createdAt: '',
      updatedAt: '',
    },
  });
  // A tiny adapter keeps this test helper independent from private members.
  const predictions = (engine as unknown as {
    methodPredictions: (s: JourneySample[], t: typeof target) => Partial<Record<LearnedMethod, number>>;
  }).methodPredictions(samples, target);
  return predictions[method] ?? null;
}

export { METHOD_LABEL, WEEKDAY_SHORT_AR, WEEKDAY_SHORT_EN };
