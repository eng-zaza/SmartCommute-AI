import type {
  AppBackup,
  AppSettings,
  CommuteRoute,
  JourneyRecord,
  JourneyStageRecord,
  ModelStats,
  ModelVersionRecord,
  PredictionRecord,
  ScheduleEntry,
  ScheduleOverride,
} from '@/types';
import { APP_VERSION } from '@/lib/constants';
import { deriveStageActual } from '@/lib/learning';
import { formatDurationShort } from '@/lib/time';
import { getDb, isDemoMode, type SmartCommuteDB } from '@/db/database';
import { initializeDatabase, loadAppData } from '@/db/repository';

export function createBackup(data: Awaited<ReturnType<typeof loadAppData>>): AppBackup {
  return {
    format: 'smartcommute-backup',
    version: 1,
    exportedAt: new Date().toISOString(),
    appVersion: APP_VERSION,
    settings: data.settings,
    schedules: data.schedules,
    overrides: data.overrides,
    routes: data.routes,
    journeys: data.journeys.map(({ stages, ...journey }) => journey),
    journeyStages: data.journeys.flatMap((journey) => journey.stages),
    predictions: data.predictions,
    modelStats: data.modelStats ? [data.modelStats] : [],
    modelVersions: data.modelVersions,
    backupMeta: data.backupMeta ? [data.backupMeta] : [],
  };
}

export function downloadText(filename: string, content: string, mime = 'application/json'): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportBackupJson(data: Awaited<ReturnType<typeof loadAppData>>): string {
  return JSON.stringify(createBackup(data), null, 2);
}

function csvEscape(value: unknown): string {
  const text = value == null ? '' : String(value);
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function journeysToCSV(journeys: JourneyRecord[]): string {
  const headers = [
    'date',
    'weekday',
    'route',
    'lecture_start',
    'recommended_departure',
    'actual_departure',
    'predicted_duration_min',
    'actual_duration_min',
    'target_arrival',
    'actual_arrival',
    'prediction_error_min',
    'delay_buffer_min',
    'cost_egp',
    'arrival_status',
    'confidence',
  ];
  const rows = journeys.map((journey) => [
    journey.date,
    journey.weekday,
    journey.routeName,
    journey.lectureStart ?? '',
    journey.recommendedDeparture ?? '',
    journey.actualDeparture,
    journey.predictedDurationMin,
    journey.actualDurationMin ?? '',
    journey.targetArrival ?? '',
    journey.actualArrival ?? '',
    journey.predictionErrorMin ?? '',
    journey.delayBufferMin,
    journey.costEGP,
    journey.arrivalStatus,
    journey.confidence,
  ]);
  return [headers, ...rows].map((row) => row.map(csvEscape).join(',')).join('\r\n');
}

export function statisticsToCSV(journeys: JourneyRecord[]): string {
  const completed = journeys.filter((journey) => journey.status === 'completed');
  const byWeekday = new Map<number, number[]>();
  for (const journey of completed) {
    if (journey.actualDurationMin == null) continue;
    const values = byWeekday.get(journey.weekday) ?? [];
    values.push(journey.actualDurationMin);
    byWeekday.set(journey.weekday, values);
  }
  const rows: (string | number)[][] = [
    ['metric', 'value', 'sample_count'],
    ['completed_journeys', completed.length, completed.length],
    [
      'average_duration_min',
      completed.length
        ? (
            completed.reduce((sum, journey) => sum + (journey.actualDurationMin ?? 0), 0) /
            completed.length
          ).toFixed(1)
        : '',
      completed.length,
    ],
    [
      'average_prediction_error_min',
      completed.length
        ? (
            completed.reduce((sum, journey) => sum + Math.abs(journey.predictionErrorMin ?? 0), 0) /
            completed.length
          ).toFixed(1)
        : '',
      completed.length,
    ],
    [
      'on_time_rate',
      completed.length
        ? (
            completed.filter((journey) => journey.arrivalStatus === 'early' || journey.arrivalStatus === 'on_time').length /
            completed.length
          ).toFixed(3)
        : '',
      completed.length,
    ],
    [
      'average_cost_egp',
      completed.length ? (completed.reduce((sum, journey) => sum + journey.costEGP, 0) / completed.length).toFixed(1) : '',
      completed.length,
    ],
  ];
  for (const [weekday, values] of [...byWeekday.entries()].sort((a, b) => a[0] - b[0])) {
    rows.push([`weekday_${weekday}_average_duration_min`, (values.reduce((sum, value) => sum + value, 0) / values.length).toFixed(1), values.length]);
  }
  const stageTotals = new Map<string, { total: number; count: number }>();
  for (const journey of journeys) {
    for (const stage of (journey as JourneyRecord & { stages?: JourneyStageRecord[] }).stages ?? []) {
      const actual = deriveStageActual(stage);
      if (!actual) continue;
      const current = stageTotals.get(stage.mode) ?? { total: 0, count: 0 };
      current.total += actual.total;
      current.count += 1;
      stageTotals.set(stage.mode, current);
    }
  }
  for (const [mode, value] of stageTotals) {
    rows.push([`stage_${mode}_average_min`, (value.total / value.count).toFixed(1), value.count]);
  }
  return rows.map((row) => row.map(csvEscape).join(',')).join('\r\n');
}

interface ValidationResult {
  ok: boolean;
  error?: string;
  backup?: AppBackup;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

export function validateBackup(parsed: unknown): ValidationResult {
  if (!isObject(parsed)) return { ok: false, error: 'The file is not a JSON object.' };
  if (parsed.format !== 'smartcommute-backup') return { ok: false, error: 'This is not a SmartCommute backup file.' };
  if (parsed.version !== 1) return { ok: false, error: 'Unsupported backup version.' };
  if (!isObject(parsed.settings) || parsed.settings.id !== 'app') return { ok: false, error: 'Backup settings are missing or invalid.' };
  const arrays = ['schedules', 'overrides', 'routes', 'journeys', 'journeyStages', 'predictions', 'modelStats', 'modelVersions', 'backupMeta'];
  for (const key of arrays) {
    if (!Array.isArray(parsed[key])) return { ok: false, error: `Backup is missing the “${key}” list.` };
  }
  for (const route of parsed.routes as unknown[]) {
    if (!isObject(route) || typeof route.id !== 'string' || typeof route.name !== 'string' || !Array.isArray(route.stages)) {
      return { ok: false, error: 'A route in the backup is invalid.' };
    }
  }
  for (const journey of parsed.journeys as unknown[]) {
    if (!isObject(journey) || typeof journey.id !== 'string' || typeof journey.actualDeparture !== 'string') {
      return { ok: false, error: 'A journey in the backup is invalid.' };
    }
  }
  for (const stage of parsed.journeyStages as unknown[]) {
    if (!isObject(stage) || typeof stage.id !== 'string' || typeof stage.journeyId !== 'string') {
      return { ok: false, error: 'A journey stage in the backup is invalid.' };
    }
  }
  return { ok: true, backup: parsed as unknown as AppBackup };
}

export async function restoreBackup(
  backup: AppBackup,
  mode: 'merge' | 'replace',
  db: SmartCommuteDB = getDb(),
): Promise<{ imported: number; skipped: number }> {
  let imported = 0;
  let skipped = 0;
  await db.transaction(
    'rw',
    [db.settings, db.scheduleEntries, db.scheduleOverrides, db.routes, db.journeys, db.journeyStages, db.predictions, db.modelStats, db.modelVersions, db.backupMeta],
    async () => {
      if (mode === 'replace') {
        await Promise.all([
          db.scheduleEntries.clear(),
          db.scheduleOverrides.clear(),
          db.routes.clear(),
          db.journeys.clear(),
          db.journeyStages.clear(),
          db.predictions.clear(),
          db.modelStats.clear(),
          db.modelVersions.clear(),
        ]);
      }
      const settings: AppSettings = {
        ...backup.settings,
        id: 'app',
        onboardingComplete: true,
        updatedAt: new Date().toISOString(),
      };
      await db.settings.put(settings);
      imported += 1;

      const importTable = async <T extends { id: string }>(
        table: { bulkPut: (items: T[]) => Promise<unknown>; bulkAdd: (items: T[]) => Promise<unknown>; toArray: () => Promise<T[]> },
        items: T[],
      ) => {
        if (mode === 'replace') {
          if (items.length) await table.bulkPut(items);
          imported += items.length;
          return;
        }
        const existing = new Set((await table.toArray()).map((item) => item.id));
        const unique: T[] = [];
        for (const item of items) {
          if (existing.has(item.id)) skipped += 1;
          else unique.push(item);
        }
        if (unique.length) await table.bulkAdd(unique);
        imported += unique.length;
      };

      await importTable(db.scheduleEntries, backup.schedules);
      await importTable(db.scheduleOverrides, backup.overrides);
      await importTable(db.routes, backup.routes);
      await importTable(db.journeys, backup.journeys);
      await importTable(db.journeyStages, backup.journeyStages);
      await importTable(db.predictions, backup.predictions);
      await importTable(db.modelStats, backup.modelStats as ModelStats[]);
      await importTable(db.modelVersions, backup.modelVersions as ModelVersionRecord[]);
      const existingMeta = await db.backupMeta.get('meta');
      await db.backupMeta.put({
        id: 'meta',
        lastExportAt: existingMeta?.lastExportAt ?? null,
        lastRestoreAt: new Date().toISOString(),
        reminderDismissedAt: null,
      });
    },
  );
  await initializeDatabase(db);
  return { imported, skipped };
}

export async function markBackupExported(db: SmartCommuteDB = getDb()): Promise<void> {
  const now = new Date().toISOString();
  await db.backupMeta.put({
    id: 'meta',
    lastExportAt: now,
    lastRestoreAt: (await db.backupMeta.get('meta'))?.lastRestoreAt ?? null,
    reminderDismissedAt: null,
  });
  const settings = await db.settings.get('app');
  if (settings) await db.settings.update('app', { lastBackupAt: now, updatedAt: now });
}

export function backupReminderDue(lastBackupAt: string | null, days: number): boolean {
  if (!lastBackupAt) return true;
  return Date.now() - new Date(lastBackupAt).getTime() > days * 86400000;
}

export function backupFilename(): string {
  const stamp = new Date().toISOString().slice(0, 10);
  return `smartcommute-backup-${stamp}${isDemoMode() ? '-demo' : ''}.json`;
}

export function describeBackup(backup: AppBackup): string {
  return `${backup.routes.length} routes · ${backup.journeys.length} journeys · ${backup.journeyStages.length} stages · ${formatDurationShort(0)}`.replace(' · 0m', '');
}
