import { describe, expect, it } from 'vitest';
import { PredictionEngine } from '@/lib/prediction';
import { completedSamples, confidenceForSamples, deriveStageActual } from '@/lib/learning';
import { buildJourney, testLecture, testRoute, testSettings, routeInputs } from '@/test/factories';
import { formatClock, timeFromMinutes } from '@/lib/time';
import { WEEKDAY_ORDER } from '@/lib/constants';

const coldRoute = () => testRoute('cold', 'Cold route', [
  { mode: 'uber_scooter', label: 'Uber to station' },
  { mode: 'monorail', label: 'Monorail' },
  { mode: 'metro', label: 'Metro' },
  { mode: 'walking', label: 'Walk to university', durationMin: 15 },
]);

const datesForWeekday = (target: number): string[] => {
  const dates: string[] = [];
  for (let offset = 0; offset < 63; offset += 1) {
    const date = new Date(Date.UTC(2026, 10, 1 + offset));
    if (date.getUTCDay() !== target) continue;
    dates.push(`${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`);
  }
  return dates;
};

describe('departure planning', () => {
  it('uses the 60-minute cold-start baseline and waits for the latest safe departure', () => {
    const settings = testSettings({ preparationMin: 30, arrivalBufferMin: 10, reliability: 'balanced' });
    const engine = new PredictionEngine({ routes: [coldRoute()], journeys: [], settings });
    const plan = engine.getDeparturePlan('2026-11-01', testLecture('2026-11-01'));
    expect(plan.isUniversityDay).toBe(true);
    expect(plan.firstLectureStart).toBe('09:00');
    expect(plan.targetArrival).toBe('08:50');
    expect(plan.predictedJourneyMin).toBe(60);
    expect(plan.delayBufferMin).toBe(5);
    expect(plan.recommendedDeparture).toBe('07:45');
    expect(plan.recommendedWake).toBe('07:15');
    expect(plan.confidence).toBe('none');
    expect(plan.onTimeProbability).toBeNull();
    expect(plan.departureISO).toBeDefined();
    expect(plan.evaluatedDepartureCandidates).toBeGreaterThan(2);
  });

  it('increases the safety buffer for a higher reliability preference', () => {
    const balanced = new PredictionEngine({
      routes: [coldRoute()],
      journeys: [],
      settings: testSettings({ reliability: 'balanced' }),
    }).getDeparturePlan('2026-11-01', testLecture('2026-11-01'));
    const maximum = new PredictionEngine({
      routes: [coldRoute()],
      journeys: [],
      settings: testSettings({ reliability: 'maximum' }),
    }).getDeparturePlan('2026-11-01', testLecture('2026-11-01'));
    expect(maximum.delayBufferMin).toBeGreaterThan(balanced.delayBufferMin);
    expect(timeFromMinutes(0)).toBe('00:00');
    expect(maximum.recommendedDeparture! < balanced.recommendedDeparture!).toBe(true);
  });

  it('returns a no-university-day plan without fabricating a departure', () => {
    const engine = new PredictionEngine({ routes: [coldRoute()], journeys: [], settings: testSettings() });
    const plan = engine.getDeparturePlan('2026-11-01', null);
    expect(plan.isUniversityDay).toBe(false);
    expect(plan.recommendedDeparture).toBeNull();
    expect(plan.predictedJourneyMin).toBeNull();
    expect(plan.route).toBeNull();
  });

  it('returns a useful plan even when no routes exist', () => {
    const engine = new PredictionEngine({ routes: [], journeys: [], settings: testSettings() });
    const plan = engine.getDeparturePlan('2026-11-01', testLecture('2026-11-01'));
    expect(plan.isUniversityDay).toBe(true);
    expect(plan.route).toBeNull();
    expect(plan.recommendedDeparture).toBeNull();
  });
});

describe('weekday and time-specific learning', () => {
  it('learns different expected durations for Sunday and Tuesday', () => {
    const route = testRoute('weekday', 'Weekday route', [{ mode: 'walking', label: 'Walk to university', durationMin: 15 }]);
    const sundays = datesForWeekday(0).slice(0, 4);
    const tuesdays = datesForWeekday(2).slice(0, 4);
    const journeys = [
      ...sundays.map((date, index) => buildJourney({ id: `sun-${index}`, route, date, duration: 76 + index, predicted: 72 })),
      ...tuesdays.map((date, index) => buildJourney({ id: `tue-${index}`, route, date, duration: 50 + index, predicted: 56 })),
    ];
    const engine = new PredictionEngine({ routes: [route], journeys, settings: testSettings() });
    const sunday = engine.predictRouteAt(route, sundays[0], '07:00');
    const tuesday = engine.predictRouteAt(route, tuesdays[0], '07:00');
    expect(sunday.sampleCount).toBe(8);
    expect(sunday.durationMin - tuesday.durationMin).toBeGreaterThan(15);
    expect(sunday.stagePredictions[0].sampleCount).toBe(8);
  });

  it('gives different predictions for different departure-time windows', () => {
    const route = testRoute('time', 'Time route', [{ mode: 'walking', label: 'Walk', durationMin: 15 }]);
    const dates = datesForWeekday(1).slice(0, 8);
    const journeys = dates.map((date, index) => buildJourney({
      id: `time-${index}`,
      route,
      date,
      departureTime: index < 4 ? '07:00' : '10:00',
      duration: index < 4 ? 82 + index : 60 + index,
      predicted: 70,
    }));
    const engine = new PredictionEngine({ routes: [route], journeys, settings: testSettings() });
    const early = engine.predictRouteAt(route, dates[0], '07:05');
    const late = engine.predictRouteAt(route, dates[0], '10:05');
    expect(early.durationMin).toBeGreaterThan(late.durationMin + 10);
  });

  it('learns after journeys and gains confidence without inventing probabilities', () => {
    const route = testRoute('learning', 'Learning route', [{ mode: 'walking', label: 'Walk', durationMin: 15 }]);
    const dates = datesForWeekday(0).slice(0, 6);
    const journeys = dates.map((date, index) => buildJourney({
      id: `learn-${index}`,
      route,
      date,
      duration: 65 + index,
      predicted: 63,
    }));
    const cold = new PredictionEngine({ routes: [route], journeys: [], settings: testSettings() });
    const learned = new PredictionEngine({ routes: [route], journeys, settings: testSettings() });
    const coldPrediction = cold.predictRouteAt(route, dates[0], '07:00');
    const learnedPrediction = learned.predictRouteAt(route, dates[0], '07:00');
    expect(coldPrediction.durationMin).toBe(60);
    expect(coldPrediction.confidence).toBe('none');
    expect(learnedPrediction.sampleCount).toBe(6);
    expect(learnedPrediction.durationMin).toBeGreaterThan(64);
    expect(learnedPrediction.confidence).not.toBe('none');
    expect(learnedPrediction.stagePredictions[0].source).toBe('learned');
  });
});

describe('walking versus microbus decision engine', () => {
  const walkingRoute = () => testRoute('walk', 'Walk finish', [
    { mode: 'uber_scooter', label: 'Uber', waitMin: 4, durationMin: 10 },
    { mode: 'metro', label: 'Metro', waitMin: 4, durationMin: 20 },
    { mode: 'walking', label: 'Walk to university', durationMin: 15 },
  ]);
  const microRoute = () => testRoute('micro', 'Microbus finish', [
    { mode: 'uber_scooter', label: 'Uber', waitMin: 4, durationMin: 10 },
    { mode: 'metro', label: 'Metro', waitMin: 4, durationMin: 20 },
    { mode: 'microbus', label: 'Microbus', waitMin: 3, durationMin: 5, extraWalkMin: 2 },
  ]);

  it('picks microbus only when wait + ride + walk beats walking', () => {
    const engine = new PredictionEngine({ routes: [walkingRoute(), microRoute()], journeys: [], settings: testSettings() });
    const comparison = engine.compareWalkingAndMicrobus('2026-11-01', '07:00');
    expect(comparison).not.toBeNull();
    expect(comparison!.walkingMin).toBe(15);
    expect(comparison!.microbusTotalMin).toBe(10);
    expect(comparison!.faster).toBe('microbus');
    expect(comparison!.reason).toContain('Microbus is predicted faster');
  });

  it('picks walking when microbus waiting makes it slower', () => {
    const slowMicro = testRoute('slow-micro', 'Slow microbus', [
      { mode: 'uber_scooter', label: 'Uber', waitMin: 4, durationMin: 10 },
      { mode: 'metro', label: 'Metro', waitMin: 4, durationMin: 20 },
      { mode: 'microbus', label: 'Microbus', waitMin: 12, durationMin: 5, extraWalkMin: 2 },
    ]);
    const engine = new PredictionEngine({ routes: [walkingRoute(), slowMicro], journeys: [], settings: testSettings() });
    const comparison = engine.compareWalkingAndMicrobus('2026-11-01', '07:00');
    expect(comparison!.microbusTotalMin).toBe(19);
    expect(comparison!.faster).toBe('walking');
  });

  it('returns null when a comparable pair does not exist', () => {
    const engine = new PredictionEngine({ routes: [walkingRoute()], journeys: [], settings: testSettings() });
    expect(engine.compareWalkingAndMicrobus('2026-11-01', '07:00')).toBeNull();
  });
});

describe('route recommendations', () => {
  it('honours fastest and cheapest priorities using actual saved routes', () => {
    const cheapSlow = testRoute('cheap', 'Cheap but slow', [
      { mode: 'walking', label: 'Long walk', durationMin: 90, costEGP: 0 },
    ]);
    const fastPricey = testRoute('fast', 'Fast but pricey', [
      { mode: 'uber_scooter', label: 'Uber', waitMin: 5, durationMin: 40, costEGP: 120 },
      { mode: 'walking', label: 'Walk', durationMin: 10, costEGP: 0 },
    ]);
    const engine = new PredictionEngine({ routes: [cheapSlow, fastPricey], journeys: [], settings: testSettings() });
    const fastest = engine.recommendRoutes('2026-11-01', 8 * 60, { priority: 'fastest' });
    const cheapest = engine.recommendRoutes('2026-11-01', 8 * 60, { priority: 'cheapest' });
    expect(fastest[0].route.id).toBe('fast');
    expect(cheapest[0].route.id).toBe('cheap');
    expect(fastest[0].reasons.length).toBeGreaterThan(0);
    expect(cheapest[0].reasons[0]).toContain('cost');
  });

  it('changes the departure time according to route reliability settings', () => {
    const route = coldRoute();
    const engine = new PredictionEngine({ routes: [route], journeys: [], settings: testSettings({ reliability: 'high' }) });
    const recommendations = engine.recommendRoutes('2026-11-01', 8 * 60 + 50);
    expect(recommendations[0].predictionMin).toBe(60);
    expect(recommendations[0].route.id).toBe('cold');
  });
});

describe('stage derivation and data helpers', () => {
  it('derives waiting and riding from timestamp events', () => {
    const route = testRoute('derive', 'Derive', routeInputs);
    const journey = buildJourney({ id: 'derive-1', route, date: '2026-11-01', duration: 70 });
    const uber = journey.stages[0];
    const actual = deriveStageActual(uber)!;
    expect(actual.wait).toBeGreaterThanOrEqual(0);
    expect(actual.ride).toBeGreaterThan(0);
    expect(actual.total).toBeGreaterThan(0);
  });

  it('returns qualitative confidence for small samples', () => {
    const route = testRoute('conf', 'Conf', routeInputs);
    const journeys = [buildJourney({ id: 'conf-1', route, date: '2026-11-01', duration: 70 })];
    const samples = completedSamples(journeys);
    expect(confidenceForSamples(samples, samples, null)).toBe('low');
    expect(confidenceForSamples([], [], null)).toBe('none');
  });

  it('formats 12 and 24-hour clocks correctly', () => {
    expect(formatClock('07:45', '12')).toBe('7:45 AM');
    expect(formatClock('19:05', '12')).toBe('7:05 PM');
    expect(formatClock('07:45', '24')).toBe('07:45');
    expect(WEEKDAY_ORDER).toHaveLength(7);
  });
});
