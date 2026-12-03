import type {
  AppSettings,
  BackupMeta,
  CommuteRoute,
  JourneyRecord,
  JourneyStageRecord,
  JourneyWithStages,
  ModelStats,
  ModelVersionRecord,
  PredictionRecord,
  ScheduleEntry,
  ScheduleOverride,
  StationRecord,
} from '@/types';
import { DEFAULT_SETTINGS } from '@/lib/constants';
import { computeModelStats } from '@/lib/learning';
import { uid } from '@/lib/id';
import { validateRoute } from '@/lib/routes';
import { getDb, isDemoMode, requestPersistentStorage, type SmartCommuteDB } from './database';
import { seedDemoDatabase } from './demo';

export interface LoadedData {
  settings: AppSettings;
  schedules: ScheduleEntry[];
  overrides: ScheduleOverride[];
  routes: CommuteRoute[];
  journeys: JourneyWithStages[];
  predictions: PredictionRecord[];
  modelStats: ModelStats | null;
  modelVersions: ModelVersionRecord[];
  backupMeta: BackupMeta | null;
}

export async function initializeDatabase(db: SmartCommuteDB = getDb()): Promise<void> {
  const existing = await db.settings.get('app');
  if (isDemoMode()) {
    if (!existing) await seedDemoDatabase(db);
    await requestPersistentStorage();
    return;
  }
  if (existing) {
    // Repair derived metadata for installations created before a model run.
    const stats = await db.modelStats.get('current');
    if (!stats) {
      await db.modelStats.put(computeModelStats([], existing.modelVersion ?? 1));
    }
    const meta = await db.backupMeta.get('meta');
    if (!meta) {
      await db.backupMeta.put({ id: 'meta', lastExportAt: null, lastRestoreAt: null, reminderDismissedAt: null });
    }
    return;
  }
  const now = new Date().toISOString();
  const settings: AppSettings = {
    ...DEFAULT_SETTINGS,
    createdAt: now,
    updatedAt: now,
    modelVersion: 1,
  };
  await db.transaction('rw', db.settings, db.modelStats, db.modelVersions, db.backupMeta, async () => {
    await db.settings.add(settings);
    await db.modelStats.add(computeModelStats([], 1));
    await db.modelVersions.add({
      id: uid('model'),
      version: 1,
      createdAt: now,
      reason: 'Cold start',
      sampleCount: 0,
      mae: null,
      summary: 'Baseline estimate: 60 minutes, walking 15 minutes, microbus ride 5 minutes.',
    });
    await db.backupMeta.add({
      id: 'meta',
      lastExportAt: null,
      lastRestoreAt: null,
      reminderDismissedAt: null,
    });
  });
  await requestPersistentStorage();
}

export async function loadAppData(db: SmartCommuteDB = getDb()): Promise<LoadedData> {
  const [settings, schedules, overrides, routes, journeys, stages, predictions, modelStats, modelVersions, backupMeta] =
    await Promise.all([
      db.settings.get('app'),
      db.scheduleEntries.toArray(),
      db.scheduleOverrides.toArray(),
      db.routes.toArray(),
      db.journeys.orderBy('actualDeparture').reverse().toArray(),
      db.journeyStages.toArray(),
      db.predictions.orderBy('createdAt').reverse().toArray(),
      db.modelStats.get('current'),
      db.modelVersions.orderBy('version').reverse().toArray(),
      db.backupMeta.get('meta'),
    ]);
  if (!settings) throw new Error('Database is not initialised.');
  const stagesByJourney = new Map<string, JourneyStageRecord[]>();
  for (const stage of stages) {
    const list = stagesByJourney.get(stage.journeyId) ?? [];
    list.push(stage);
    stagesByJourney.set(stage.journeyId, list);
  }
  const journeysWithStages: JourneyWithStages[] = journeys.map((journey) => ({
    ...journey,
    stages: (stagesByJourney.get(journey.id) ?? []).sort((a, b) => a.order - b.order),
  }));
  return {
    settings,
    schedules,
    overrides,
    routes: routes.sort((a, b) => Number(b.isPreferred) - Number(a.isPreferred) || a.name.localeCompare(b.name)),
    journeys: journeysWithStages,
    predictions,
    modelStats: modelStats ?? null,
    modelVersions,
    backupMeta: backupMeta ?? null,
  };
}

export async function updateSettings(
  partial: Partial<Omit<AppSettings, 'id' | 'createdAt'>>,
  db: SmartCommuteDB = getDb(),
): Promise<AppSettings> {
  const current = await db.settings.get('app');
  if (!current) throw new Error('Settings not found.');
  const updated: AppSettings = {
    ...current,
    ...partial,
    id: 'app',
    updatedAt: new Date().toISOString(),
  };
  await db.settings.put(updated);
  return updated;
}

export async function saveRoute(
  route: CommuteRoute,
  db: SmartCommuteDB = getDb(),
): Promise<string | null> {
  const error = validateRoute(route);
  if (error) return error;
  const next: CommuteRoute = {
    ...route,
    name: route.name.trim(),
    updatedAt: new Date().toISOString(),
  };
  await db.transaction('rw', db.routes, db.stations, db.settings, async () => {
    if (next.isPreferred) {
      const others = await db.routes.filter((item) => item.id !== next.id && item.isPreferred).toArray();
      for (const other of others) await db.routes.update(other.id, { isPreferred: false });
    }
    await db.routes.put(next);
    const existingStations = await db.stations.toArray();
    const known = new Set(existingStations.map((station) => `${station.mode}:${station.name}`));
    for (const stage of next.stages) {
      for (const name of [stage.from, stage.to]) {
        if (!name) continue;
        const key = `${stage.mode}:${name}`;
        if (known.has(key)) continue;
        known.add(key);
        const station: StationRecord = {
          id: uid('station'),
          name,
          mode: stage.mode,
          line: stage.line,
          createdAt: new Date().toISOString(),
        };
        await db.stations.add(station);
      }
    }
    if (next.isPreferred) {
      const settings = await db.settings.get('app');
      if (settings) await db.settings.put({ ...settings, preferredRouteId: next.id, updatedAt: new Date().toISOString() });
    }
  });
  return null;
}

export async function setPreferredRoute(routeId: string | null, db: SmartCommuteDB = getDb()): Promise<void> {
  await db.transaction('rw', db.routes, db.settings, async () => {
    const routes = await db.routes.toArray();
    for (const route of routes) {
      const preferred = route.id === routeId;
      if (route.isPreferred !== preferred) await db.routes.update(route.id, { isPreferred: preferred });
    }
    const settings = await db.settings.get('app');
    if (settings) await db.settings.put({ ...settings, preferredRouteId: routeId, updatedAt: new Date().toISOString() });
  });
}

export async function deleteRoute(routeId: string, db: SmartCommuteDB = getDb()): Promise<void> {
  await db.transaction('rw', db.routes, db.scheduleEntries, db.settings, async () => {
    await db.routes.delete(routeId);
    const entries = await db.scheduleEntries.filter((entry) => entry.routeId === routeId).toArray();
    for (const entry of entries) await db.scheduleEntries.update(entry.id, { routeId: null });
    const settings = await db.settings.get('app');
    if (settings?.preferredRouteId === routeId) {
      await db.settings.put({ ...settings, preferredRouteId: null, updatedAt: new Date().toISOString() });
    }
  });
}

export async function duplicateRoute(route: CommuteRoute, db: SmartCommuteDB = getDb()): Promise<CommuteRoute> {
  const now = new Date().toISOString();
  const duplicate: CommuteRoute = {
    ...route,
    id: uid('route'),
    name: `${route.name} copy`,
    isPreferred: false,
    isAlternative: false,
    stages: route.stages.map((stage) => ({ ...stage, id: uid('stage') })),
    createdAt: now,
    updatedAt: now,
  };
  await db.routes.add(duplicate);
  return duplicate;
}

export async function saveScheduleEntry(entry: ScheduleEntry, db: SmartCommuteDB = getDb()): Promise<void> {
  await db.scheduleEntries.put({ ...entry, subject: entry.subject.trim(), location: entry.location.trim() });
}

export async function deleteScheduleEntry(id: string, db: SmartCommuteDB = getDb()): Promise<void> {
  await db.transaction('rw', db.scheduleEntries, db.scheduleOverrides, async () => {
    await db.scheduleEntries.delete(id);
    await db.scheduleOverrides.where('lectureId').equals(id).delete();
  });
}

export async function saveOverride(override: ScheduleOverride, db: SmartCommuteDB = getDb()): Promise<void> {
  await db.scheduleOverrides.put(override);
}

export async function deleteOverride(id: string, db: SmartCommuteDB = getDb()): Promise<void> {
  await db.scheduleOverrides.delete(id);
}

export async function recordPrediction(prediction: PredictionRecord, db: SmartCommuteDB = getDb()): Promise<void> {
  await db.predictions.add(prediction);
}

export async function saveJourney(
  journey: JourneyRecord,
  stages: JourneyStageRecord[],
  prediction?: PredictionRecord | null,
  db: SmartCommuteDB = getDb(),
): Promise<void> {
  await db.transaction('rw', db.journeys, db.journeyStages, db.predictions, async () => {
    await db.journeys.put(journey);
    await db.journeyStages.where('journeyId').equals(journey.id).delete();
    if (stages.length) await db.journeyStages.bulkPut(stages);
    if (prediction) await db.predictions.put(prediction);
  });
}

export async function refreshModel(
  db: SmartCommuteDB = getDb(),
  reason = 'Journey data changed',
): Promise<void> {
  const [settings, journeys, stages] = await Promise.all([
    db.settings.get('app'),
    db.journeys.toArray(),
    db.journeyStages.toArray(),
  ]);
  if (!settings) return;
  const stagesByJourney = new Map<string, JourneyStageRecord[]>();
  for (const stage of stages) {
    const list = stagesByJourney.get(stage.journeyId) ?? [];
    list.push(stage);
    stagesByJourney.set(stage.journeyId, list);
  }
  const withStages: JourneyWithStages[] = journeys.map((journey) => ({
    ...journey,
    stages: stagesByJourney.get(journey.id) ?? [],
  }));
  const version = settings.modelVersion + 1;
  const stats = computeModelStats(withStages, version);
  const now = new Date().toISOString();
  await db.transaction('rw', db.modelStats, db.modelVersions, db.settings, async () => {
    await db.modelStats.put(stats);
    await db.settings.update('app', { modelVersion: version, updatedAt: now });
    await db.modelVersions.add({
      id: uid('model'),
      version,
      createdAt: now,
      reason,
      sampleCount: stats.sampleCount,
      mae: stats.globalMae,
      summary: `Self-learning updated from ${stats.sampleCount} completed journeys.`,
    });
    const oldVersions = await db.modelVersions.orderBy('version').reverse().toArray();
    if (oldVersions.length > 60) {
      await db.modelVersions.bulkDelete(oldVersions.slice(60).map((item) => item.id));
    }
  });
}

export async function deleteJourney(journeyId: string, db: SmartCommuteDB = getDb()): Promise<void> {
  await db.transaction('rw', db.journeys, db.journeyStages, db.predictions, async () => {
    await db.journeys.delete(journeyId);
    await db.journeyStages.where('journeyId').equals(journeyId).delete();
    await db.predictions.where('journeyId').equals(journeyId).delete();
  });
  await refreshModel(db, 'Journey deleted');
}

export async function editJourney(
  journey: JourneyRecord,
  stages: JourneyStageRecord[],
  db: SmartCommuteDB = getDb(),
): Promise<void> {
  await saveJourney(journey, stages, null, db);
  await refreshModel(db, 'Journey edited');
}

export async function resetLearning(db: SmartCommuteDB = getDb()): Promise<void> {
  const settings = await db.settings.get('app');
  const version = (settings?.modelVersion ?? 1) + 1;
  const now = new Date().toISOString();
  await db.transaction('rw', [db.predictions, db.modelStats, db.modelVersions, db.journeys, db.journeyStages, db.settings], async () => {
    await db.predictions.clear();
    await db.modelVersions.clear();
    await db.modelStats.put(computeModelStats([], version));
    await db.modelVersions.add({
      id: uid('model'),
      version,
      createdAt: now,
      reason: 'Learning engine reset by user',
      sampleCount: 0,
      mae: null,
      summary: 'Raw journeys retained; learned predictions cleared.',
    });
    await db.settings.update('app', { modelVersion: version, updatedAt: now });
  });
}

export async function wipeAllData(db: SmartCommuteDB = getDb()): Promise<void> {
  await db.transaction(
    'rw',
    [db.settings, db.scheduleEntries, db.scheduleOverrides, db.routes, db.stations, db.journeys, db.journeyStages, db.predictions, db.modelStats, db.modelVersions, db.backupMeta],
    async () => {
      await Promise.all([
        db.settings.clear(),
        db.scheduleEntries.clear(),
        db.scheduleOverrides.clear(),
        db.routes.clear(),
        db.stations.clear(),
        db.journeys.clear(),
        db.journeyStages.clear(),
        db.predictions.clear(),
        db.modelStats.clear(),
        db.modelVersions.clear(),
        db.backupMeta.clear(),
      ]);
    },
  );
  await initializeDatabase(db);
}
