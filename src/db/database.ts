import Dexie, { type Table } from 'dexie';
import type {
  AppSettings,
  BackupMeta,
  CommuteRoute,
  JourneyRecord,
  JourneyStageRecord,
  ModelStats,
  ModelVersionRecord,
  PredictionRecord,
  ScheduleEntry,
  ScheduleOverride,
  StationRecord,
} from '@/types';

export const DEMO_MODE_KEY = 'smartcommute:demo-mode';

export function isDemoMode(): boolean {
  try {
    return localStorage.getItem(DEMO_MODE_KEY) === '1';
  } catch {
    return false;
  }
}

export function setDemoMode(enabled: boolean): void {
  try {
    if (enabled) localStorage.setItem(DEMO_MODE_KEY, '1');
    else localStorage.removeItem(DEMO_MODE_KEY);
  } catch {
    // Private browsing can block storage; the current session remains usable.
  }
}

export const REAL_DB_NAME = 'smartcommute-ai';
export const DEMO_DB_NAME = 'smartcommute-ai-demo';

export class SmartCommuteDB extends Dexie {
  settings!: Table<AppSettings, string>;
  scheduleEntries!: Table<ScheduleEntry, string>;
  scheduleOverrides!: Table<ScheduleOverride, string>;
  routes!: Table<CommuteRoute, string>;
  stations!: Table<StationRecord, string>;
  journeys!: Table<JourneyRecord, string>;
  journeyStages!: Table<JourneyStageRecord, string>;
  predictions!: Table<PredictionRecord, string>;
  modelStats!: Table<ModelStats, string>;
  modelVersions!: Table<ModelVersionRecord, string>;
  backupMeta!: Table<BackupMeta, string>;

  constructor(name: string) {
    super(name);
    this.version(1).stores({
      settings: 'id',
      scheduleEntries: 'id, weekday, startTime, routeId, cancelled',
      scheduleOverrides: 'id, date, lectureId, action',
      routes: 'id, name, isPreferred, updatedAt, archived',
      stations: 'id, name, mode, [mode+name]',
      journeys: 'id, date, routeId, status, weekday, actualDeparture, createdAt',
      journeyStages: 'id, journeyId, stageId, order, mode, [journeyId+order]',
      predictions: 'id, createdAt, journeyId, routeId, date, weekday',
      modelStats: 'id, modelVersion',
      modelVersions: 'id, version, createdAt',
      backupMeta: 'id',
    });

    // v2 is a data-preserving migration that backfills newer preferences for
    // users upgrading from the first release. Future schema changes must follow
    // the same additive pattern and keep existing tables intact.
    this.version(2)
      .stores({
        settings: 'id',
        scheduleEntries: 'id, weekday, startTime, routeId, cancelled',
        scheduleOverrides: 'id, date, lectureId, action',
        routes: 'id, name, isPreferred, updatedAt, archived',
        stations: 'id, name, mode, [mode+name]',
        journeys: 'id, date, routeId, status, weekday, actualDeparture, createdAt',
        journeyStages: 'id, journeyId, stageId, order, mode, [journeyId+order]',
        predictions: 'id, createdAt, journeyId, routeId, date, weekday',
        modelStats: 'id, modelVersion',
        modelVersions: 'id, version, createdAt',
        backupMeta: 'id',
      })
      .upgrade(async (transaction) => {
        await transaction.table('settings').toCollection().modify((settings: Partial<AppSettings>) => {
          settings.dataSaver ??= false;
          settings.reduceMotion ??= false;
          settings.backupReminderDays ??= 14;
          settings.notifyMinutesBeforeWake ??= 10;
          settings.notifyMinutesBeforeDeparture ??= 5;
          settings.modelVersion ??= 1;
        });
      });
  }
}

let database: SmartCommuteDB | null = null;

export function getDb(): SmartCommuteDB {
  if (!database) {
    database = new SmartCommuteDB(isDemoMode() ? DEMO_DB_NAME : REAL_DB_NAME);
  }
  return database;
}

/** Switch between isolated real and demo databases, then reload the app. */
export function enterMode(useDemo: boolean): void {
  setDemoMode(useDemo);
  window.location.reload();
}

export async function requestPersistentStorage(): Promise<boolean | null> {
  if (typeof navigator === 'undefined' || !navigator.storage?.persist) return null;
  try {
    if (await navigator.storage.persisted()) return true;
    return await navigator.storage.persist();
  } catch {
    return null;
  }
}

export async function estimateStorage(): Promise<{ usage: number; quota: number } | null> {
  if (typeof navigator === 'undefined' || !navigator.storage?.estimate) return null;
  try {
    const estimate = await navigator.storage.estimate();
    return { usage: estimate.usage ?? 0, quota: estimate.quota ?? 0 };
  } catch {
    return null;
  }
}
