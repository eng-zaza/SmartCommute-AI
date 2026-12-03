import type { CommuteRoute, RoutePriority, RouteStage, TransportMode } from '@/types';
import { MODE_DEFAULT_DURATIONS, MODE_LABELS } from './constants';
import { uid } from './id';

export interface StageInput {
  mode: TransportMode;
  label?: string;
  from?: string;
  to?: string;
  line?: string;
  durationMin?: number | null;
  waitMin?: number | null;
  extraWalkMin?: number | null;
  costEGP?: number;
  notes?: string;
  mapsUrl?: string;
}

export function makeStage(input: StageInput): RouteStage {
  const base = input.label?.trim() || MODE_LABELS[input.mode];
  return {
    id: uid('stage'),
    mode: input.mode,
    label: base,
    from: input.from?.trim() || undefined,
    to: input.to?.trim() || undefined,
    line: input.line?.trim() || undefined,
    durationMin: input.durationMin ?? MODE_DEFAULT_DURATIONS[input.mode] ?? null,
    waitMin: input.waitMin ?? null,
    extraWalkMin: input.extraWalkMin ?? null,
    costEGP: Math.max(0, input.costEGP ?? 0),
    notes: input.notes?.trim() || undefined,
    mapsUrl: input.mapsUrl?.trim() || undefined,
  };
}

export function createEmptyRoute(name: string): CommuteRoute {
  const now = new Date().toISOString();
  return {
    id: uid('route'),
    name,
    stages: [],
    isPreferred: false,
    isAlternative: false,
    createdAt: now,
    updatedAt: now,
  };
}

export function stageCountByMode(route: CommuteRoute): Record<string, number> {
  return route.stages.reduce<Record<string, number>>((counts, stage) => {
    counts[stage.mode] = (counts[stage.mode] ?? 0) + 1;
    return counts;
  }, {});
}

export function routeTransfers(route: CommuteRoute): number {
  return route.stages.filter((stage) =>
    ['monorail', 'metro', 'microbus', 'uber_scooter', 'transfer'].includes(stage.mode),
  ).length;
}

export function routeWalkingMinutes(route: CommuteRoute): number {
  return route.stages.reduce(
    (sum, stage) =>
      sum +
      (stage.mode === 'walking' ? stage.durationMin ?? 15 : 0) +
      (stage.extraWalkMin ?? 0),
    0,
  );
}

export function routeCost(route: CommuteRoute): number {
  return route.stages.reduce((sum, stage) => sum + Math.max(0, stage.costEGP ?? 0), 0);
}

export function routeEstimatedDuration(route: CommuteRoute): number {
  return route.stages.reduce((sum, stage) => sum + (stage.durationMin ?? 0) + (stage.waitMin ?? 0) + (stage.extraWalkMin ?? 0), 0);
}

export function routeHasUnknownEstimates(route: CommuteRoute): boolean {
  return route.stages.some(
    (stage) =>
      !['walking', 'microbus'].includes(stage.mode) &&
      stage.durationMin == null &&
      stage.waitMin == null,
  );
}

export function routeStageSummary(route: CommuteRoute, language: 'en' | 'ar' = 'en'): string {
  if (!route.stages.length) return language === 'ar' ? 'لا توجد مراحل' : 'No stages yet';
  return route.stages.map((stage) => MODE_LABELS[stage.mode]).join(' → ');
}

export function priorityLabel(priority: RoutePriority): string {
  return priority;
}

export function mapsSearchUrl(query: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

export function validateRoute(route: Pick<CommuteRoute, 'name' | 'stages'>): string | null {
  if (!route.name.trim()) return 'Route name is required.';
  if (!route.stages.length) return 'Add at least one transportation stage.';
  for (const stage of route.stages) {
    if (!stage.label.trim()) return 'Every stage needs a label.';
    for (const value of [stage.durationMin, stage.waitMin, stage.extraWalkMin]) {
      if (value != null && (!Number.isFinite(value) || value < 0 || value > 600)) {
        return 'Duration estimates must be between 0 and 600 minutes.';
      }
    }
    if (stage.costEGP != null && (!Number.isFinite(stage.costEGP) || stage.costEGP < 0)) {
      return 'Cost cannot be negative.';
    }
    if (stage.mapsUrl && !/^https:\/\/.+/i.test(stage.mapsUrl)) {
      return 'Google Maps links must use https://.';
    }
  }
  return null;
}
