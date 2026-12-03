import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SmartCommuteDB } from '@/db/database';
import {
  deleteJourney,
  initializeDatabase,
  loadAppData,
  refreshModel,
  saveJourney,
  saveRoute,
  saveScheduleEntry,
} from '@/db/repository';
import {
  createBackup,
  journeysToCSV,
  markBackupExported,
  restoreBackup,
  statisticsToCSV,
  validateBackup,
} from '@/lib/backup';
import { buildJourney, testRoute } from '@/test/factories';
import type { ScheduleEntry } from '@/types';

const suffix = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
let db: SmartCommuteDB;
let db2: SmartCommuteDB;

beforeAll(async () => {
  localStorage.clear();
  db = new SmartCommuteDB(`smartcommute-test-${suffix}`);
  db2 = new SmartCommuteDB(`smartcommute-test-restore-${suffix}`);
  await initializeDatabase(db);
});

afterAll(async () => {
  await db.delete();
  await db2.delete();
});

describe('IndexedDB persistence', () => {
  it('initialises settings, model metadata and cold-start model version', async () => {
    const data = await loadAppData(db);
    expect(data.settings.onboardingComplete).toBe(false);
    expect(data.settings.modelVersion).toBe(1);
    expect(data.modelStats?.sampleCount).toBe(0);
    expect(data.modelVersions.length).toBe(1);
  });

  it('saves routes and schedules with independent data', async () => {
    const route = testRoute('db-route', 'DB route', [
      { mode: 'walking', label: 'Walk', durationMin: 15 },
    ], true);
    expect(await saveRoute(route, db)).toBeNull();
    const schedule: ScheduleEntry = {
      id: 'db-lecture',
      weekday: 0,
      subject: 'Databases',
      startTime: '09:00',
      endTime: '10:30',
      location: 'Hall 1',
      routeId: route.id,
      preparationMin: 30,
      cancelled: false,
    };
    await saveScheduleEntry(schedule, db);
    const data = await loadAppData(db);
    expect(data.routes).toHaveLength(1);
    expect(data.routes[0].isPreferred).toBe(true);
    expect(data.settings.preferredRouteId).toBe(route.id);
    expect(data.schedules[0].subject).toBe('Databases');
  });

  it('validates route input before saving', async () => {
    const invalid = testRoute('invalid', '', []);
    expect(await saveRoute(invalid, db)).toBeTruthy();
  });

  it('persists journeys, stage records, and updates the learnable model', async () => {
    const data = await loadAppData(db);
    const route = data.routes[0];
    const journey = buildJourney({ id: 'db-journey', route, date: '2026-11-01', duration: 70, predicted: 62 });
    await saveJourney(journey, journey.stages, null, db);
    await refreshModel(db, 'Test completion');
    const loaded = await loadAppData(db);
    expect(loaded.journeys).toHaveLength(1);
    expect(loaded.journeys[0].stages).toHaveLength(1);
    expect(loaded.settings.modelVersion).toBe(2);
    expect(loaded.modelStats?.sampleCount).toBe(1);
    expect(loaded.modelStats?.globalMae).toBeCloseTo(8, 0);
    expect(loaded.modelVersions[0].reason).toBe('Test completion');
  });

  it('exports CSV with proper escaping and stats', async () => {
    const data = await loadAppData(db);
    const csv = journeysToCSV(data.journeys);
    expect(csv).toContain('actual_duration_min');
    expect(csv).toContain('DB route');
    const stats = statisticsToCSV(data.journeys);
    expect(stats).toContain('completed_journeys');
    expect(stats).toContain('weekday_0_average_duration_min');
  });

  it('creates a valid, portable backup and restores it into a fresh database', async () => {
    const data = await loadAppData(db);
    const backup = createBackup(data);
    const validation = validateBackup(JSON.parse(JSON.stringify(backup)));
    expect(validation.ok).toBe(true);
    expect(validation.backup?.journeys).toHaveLength(1);
    expect(validation.backup?.journeyStages).toHaveLength(1);
    const result = await restoreBackup(validation.backup!, 'replace', db2);
    expect(result.imported).toBeGreaterThan(0);
    const restored = await loadAppData(db2);
    expect(restored.schedules).toHaveLength(1);
    expect(restored.routes).toHaveLength(1);
    expect(restored.journeys).toHaveLength(1);
    expect(restored.journeys[0].stages).toHaveLength(1);
    expect(restored.settings.onboardingComplete).toBe(true);
    expect(restored.backupMeta?.lastRestoreAt).toBeTruthy();
  });

  it('merges safely without duplicating existing records', async () => {
    const data = await loadAppData(db2);
    const backup = createBackup(data);
    const result = await restoreBackup(backup, 'merge', db2);
    expect(result.skipped).toBeGreaterThan(0);
    const after = await loadAppData(db2);
    expect(after.journeys).toHaveLength(1);
    expect(after.routes).toHaveLength(1);
  });

  it('rejects invalid backups', () => {
    expect(validateBackup({}).ok).toBe(false);
    expect(validateBackup({ format: 'smartcommute-backup', version: 1 }).ok).toBe(false);
    expect(validateBackup({ format: 'smartcommute-backup', version: 99 }).ok).toBe(false);
  });

  it('marks exports and deletes journey records', async () => {
    await markBackupExported(db);
    let data = await loadAppData(db);
    expect(data.settings.lastBackupAt).toBeTruthy();
    await deleteJourney('db-journey', db);
    data = await loadAppData(db);
    expect(data.journeys).toHaveLength(0);
    expect(data.settings.modelVersion).toBe(3);
  });
});
