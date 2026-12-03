import { describe, expect, it } from 'vitest';
import { createActiveJourney, promoteRouteStagesToJourney } from '@/lib/journey';
import { PredictionEngine } from '@/lib/prediction';
import { calculateArrivalStatus, liveProjection, newestStageTimestamp, nextStageAction, undoLastTimestamp, stageIsComplete } from '@/lib/tracker';
import { buildJourney, testLecture, testRoute, testSettings } from '@/test/factories';
import { formatClock } from '@/lib/time';

describe('journey tracking', () => {
  const route = testRoute('tracker-route', 'Tracker route', [
    { mode: 'uber_scooter', label: 'Uber', waitMin: 5, durationMin: 10 },
    { mode: 'monorail', label: 'Monorail', waitMin: 4, durationMin: 15 },
    { mode: 'metro', label: 'Metro', waitMin: 4, durationMin: 20 },
    { mode: 'walking', label: 'Walk', durationMin: 15 },
  ]);
  const settings = testSettings();
  const engine = new PredictionEngine({ routes: [route], journeys: [], settings });
  const plan = engine.getDeparturePlan('2026-11-01', testLecture('2026-11-01'));
  const now = new Date('2026-11-01T05:00:00.000Z'); // 07:00 Cairo (winter)
  const active = createActiveJourney(plan, route, settings, now);

  it('snapshots the original prediction and creates trackable stages', () => {
    expect(active.journey.status).toBe('active');
    expect(active.journey.routeId).toBe(route.id);
    expect(active.stages).toHaveLength(4);
    expect(active.prediction.journeyId).toBe(active.journey.id);
    expect(active.journey.predictedDurationMin).toBe(plan.predictedJourneyMin);
    expect(active.stages.every((stage) => stage.plannedDurationMin && stage.plannedDurationMin > 0)).toBe(true);
    expect(active.journey.actualDeparture).toBe(now.toISOString());
  });

  it('advances through only the relevant stage actions', () => {
    expect(nextStageAction(active.stages)?.action.kind).toBe('requested');
    const updated = active.stages.map((stage, index) => index === 0
      ? { ...stage, timestamps: { requestedAt: '2026-11-01T05:00:00.000Z', arrivedAt: '2026-11-01T05:05:00.000Z' } }
      : stage);
    expect(nextStageAction(updated)?.action.kind).toBe('started');
    const withRide = updated.map((stage, index) => index === 0
      ? { ...stage, timestamps: { ...stage.timestamps, startedAt: '2026-11-01T05:05:00.000Z', endedAt: '2026-11-01T05:15:00.000Z' } }
      : stage);
    expect(stageIsComplete(withRide[0])).toBe(true);
    expect(nextStageAction(withRide)?.stage.mode).toBe('monorail');
  });

  it('undoes only the most recent timestamp', () => {
    const withEvents = active.stages.map((stage, index) => index === 0
      ? { ...stage, timestamps: { requestedAt: '2026-11-01T05:00:00.000Z', arrivedAt: '2026-11-01T05:05:00.000Z' } }
      : stage);
    const newest = newestStageTimestamp(withEvents);
    expect(newest?.key).toBe('arrivedAt');
    const undone = undoLastTimestamp(withEvents[0]);
    expect(undone?.timestamps.arrivedAt).toBeUndefined();
    expect(undone?.timestamps.requestedAt).toBe('2026-11-01T05:00:00.000Z');
  });

  it('recomputes the remaining journey from elapsed timestamps, not a running timer', () => {
    const withPartial = active.stages.map((stage, index) => index === 0
      ? {
          ...stage,
          timestamps: {
            requestedAt: '2026-11-01T05:00:00.000Z',
            arrivedAt: '2026-11-01T05:12:00.000Z',
            startedAt: '2026-11-01T05:12:00.000Z',
          },
        }
      : stage);
    const projection = liveProjection({ ...active.journey, stages: withPartial }, new Date('2026-11-01T05:14:00.000Z').getTime());
    expect(projection.elapsedMin).toBe(14);
    expect(projection.remainingMin).toBeGreaterThan(20);
    expect(projection.currentStage?.mode).toBe('uber_scooter');
    expect(projection.predictedArrivalISO).not.toBe(active.journey.predictedArrival);
  });

  it('identifies statuses against the target and determines on-time arrival', () => {
    expect(calculateArrivalStatus('2026-11-01T05:40:00.000Z', '2026-11-01T05:50:00.000Z')).toBe('early');
    expect(calculateArrivalStatus('2026-11-01T05:50:00.000Z', '2026-11-01T05:50:00.000Z')).toBe('on_time');
    expect(calculateArrivalStatus('2026-11-01T05:55:00.000Z', '2026-11-01T05:50:00.000Z')).toBe('late');
    expect(calculateArrivalStatus('2026-11-01T05:55:00.000Z', null)).toBe('unknown');
    expect(formatClock('07:45', '12')).toBe('7:45 AM');
  });

  it('can rebuild stages when the route is changed before recording begins', () => {
    const replacement = testRoute('replacement', 'Replacement', [
      { mode: 'walking', label: 'Walk all the way', durationMin: 35 },
    ]);
    const rebuilt = promoteRouteStagesToJourney(active.journey, replacement, []);
    expect(rebuilt).toHaveLength(1);
    expect(rebuilt[0].mode).toBe('walking');
    expect(rebuilt[0].timestamps).toEqual({});
  });
});

describe('journey history calculations', () => {
  it('preserves predicted and actual values separately', () => {
    const route = testRoute('history-route', 'History route', [
      { mode: 'walking', label: 'Walk', durationMin: 15 },
    ]);
    const journey = buildJourney({
      id: 'history-1',
      route,
      date: '2026-11-01',
      duration: 72,
      predicted: 60,
    });
    expect(journey.predictedDurationMin).toBe(60);
    expect(journey.actualDurationMin).toBe(72);
    expect(journey.predictionErrorMin).toBe(12);
    expect(journey.stages.length).toBeGreaterThan(0);
  });
});
