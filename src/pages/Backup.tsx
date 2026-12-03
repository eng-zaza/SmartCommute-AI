import { useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Database,
  Download,
  FileJson,
  Files,
  HardDriveDownload,
  Info,
  Loader2,
  Lock,
  RotateCcw,
  ShieldCheck,
  UploadCloud,
  WifiOff,
} from 'lucide-react';
import { useAppData } from '@/hooks/useAppData';
import { getDb, isDemoMode } from '@/db/database';
import {
  backupFilename,
  backupReminderDue,
  downloadText,
  exportBackupJson,
  journeysToCSV,
  markBackupExported,
  restoreBackup,
  statisticsToCSV,
  validateBackup,
} from '@/lib/backup';
import { formatDateLong, todayKey } from '@/lib/time';
import type { AppBackup } from '@/types';
import {
  Badge,
  Button,
  InfoCallout,
  PageTitle,
  SectionHeader,
  Segmented,
  toast,
} from '@/components/ui';

export function BackupPage({ onClose }: { onClose: () => void }) {
  const { data, refresh, t, language } = useAppData();
  const fileInput = useRef<HTMLInputElement>(null);
  const [pendingBackup, setPendingBackup] = useState<AppBackup | null>(null);
  const [importMode, setImportMode] = useState<'merge' | 'replace'>('merge');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const reminderDue = useMemo(
    () => (data ? backupReminderDue(data.settings.lastBackupAt, data.settings.backupReminderDays) : false),
    [data],
  );

  if (!data) return null;

  const exportAll = async () => {
    setBusy(true);
    try {
      downloadText(backupFilename(), exportBackupJson(data));
      await markBackupExported();
      await refresh();
      toast(t('backup.exportSuccess'));
    } finally {
      setBusy(false);
    }
  };

  const exportJourneys = () => {
    if (!data.journeys.length) {
      toast(t('backup.noJourneys'), 'error');
      return;
    }
    downloadText(
      `smartcommute-journeys-${todayKey()}.csv`,
      journeysToCSV(data.journeys),
      'text/csv;charset=utf-8',
    );
    toast(t('backup.exportSuccess'));
  };

  const exportStats = () => {
    if (!data.journeys.length) {
      toast(t('backup.noJourneys'), 'error');
      return;
    }
    downloadText(
      `smartcommute-statistics-${todayKey()}.csv`,
      statisticsToCSV(data.journeys),
      'text/csv;charset=utf-8',
    );
    toast(t('backup.exportSuccess'));
  };

  const chooseFile = async (file: File) => {
    setError('');
    setSuccess('');
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as unknown;
      const validation = validateBackup(parsed);
      if (!validation.ok || !validation.backup) {
        setError(validation.error ?? t('backup.invalid'));
        return;
      }
      setPendingBackup(validation.backup);
    } catch {
      setError(t('backup.invalid'));
    } finally {
      if (fileInput.current) fileInput.current.value = '';
    }
  };

  const restore = async () => {
    if (!pendingBackup) return;
    setBusy(true);
    setError('');
    try {
      const result = await restoreBackup(pendingBackup, importMode, getDb());
      await refresh();
      setSuccess(t('backup.success', { imported: result.imported, skipped: result.skipped }));
      setPendingBackup(null);
      toast(t('common.saved'));
    } catch (err) {
      setError(err instanceof Error ? err.message : t('backup.invalid'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="app-shell">
      <header className="flex items-center gap-2 pt-[calc(16px+env(safe-area-inset-top))]">
        <button className="icon-button" onClick={onClose} aria-label={t('common.back')}>
          <ArrowLeft size={19} className="rtl-flip" />
        </button>
        <div>
          <h1 className="text-lg font-extrabold tracking-tight">{t('backup.title')}</h1>
          <p className="muted text-[10px]">{t('backup.subtitle')}</p>
        </div>
      </header>

      <div className="mt-5 space-y-4 pb-6">
        {isDemoMode() ? (
          <InfoCallout tone="warning">
            <span className="flex gap-2"><Info size={15} className="shrink-0" /> {t('backup.demoWarning')}</span>
          </InfoCallout>
        ) : null}
        {reminderDue ? (
          <div className="rounded-2xl border border-amber-400/25 bg-amber-400/8 p-3.5">
            <p className="flex items-center gap-1.5 text-xs font-bold text-amber-300"><Info size={14} /> {t('backup.reminder')}</p>
            <p className="muted mt-1 text-[11px] leading-relaxed">{t('backup.reminderBody')}</p>
          </div>
        ) : null}

        <section>
          <SectionHeader title={t('backup.exportAll')} />
          <div className="glass-card p-4">
            <div className="flex items-center gap-3">
              <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-electric-500/10 text-[color:var(--accent)]"><HardDriveDownload size={21} /></span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold">{t('backup.exportAll')}</p>
                <p className="muted mt-0.5 text-[11px] leading-relaxed">{t('backup.exportAllBody')}</p>
              </div>
            </div>
            <Button className="mt-3 w-full" onClick={() => void exportAll()} loading={busy}>
              <FileJson size={16} /> {t('backup.exportAll')}
            </Button>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <Button variant="secondary" onClick={exportJourneys} className="!text-[11px]">
                <Download size={14} /> {t('backup.exportJourneys')}
              </Button>
              <Button variant="secondary" onClick={exportStats} className="!text-[11px]">
                <Download size={14} /> {t('backup.exportStats')}
              </Button>
            </div>
            <div className="muted mt-3 flex justify-between border-t pt-3 text-[10px] hairline">
              <span>{t('backup.lastExport')}: {data.backupMeta?.lastExportAt ? formatDateLong(todayKey(new Date(data.backupMeta.lastExportAt)), language) : t('settings.never')}</span>
              <span>{t('backup.lastRestore')}: {data.backupMeta?.lastRestoreAt ? formatDateLong(todayKey(new Date(data.backupMeta.lastRestoreAt)), language) : t('settings.never')}</span>
            </div>
          </div>
        </section>

        <section>
          <SectionHeader title={t('backup.import')} />
          <div className="glass-card p-4">
            <p className="text-sm font-bold">{t('backup.import')}</p>
            <p className="muted mt-0.5 text-[11px] leading-relaxed">{t('backup.importBody')}</p>
            <button
              onClick={() => fileInput.current?.click()}
              className="mt-3 flex min-h-[90px] w-full flex-col items-center justify-center gap-1.5 rounded-2xl border border-dashed border-[color:var(--border)] text-[color:var(--muted)] transition hover:border-electric-400/40"
            >
              <UploadCloud size={24} className="text-[color:var(--accent)]" />
              <span className="text-xs font-semibold">{t('backup.chooseFile')}</span>
              <span className="text-[9px]">{t('backup.validatedNote')}</span>
            </button>
            <input
              ref={fileInput}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void chooseFile(file);
              }}
            />

            {pendingBackup ? (
              <div className="mt-3 rounded-2xl border border-teal-400/25 bg-teal-400/5 p-3">
                <div className="flex items-center gap-2">
                  <CheckCircle2 size={16} className="text-teal-400" />
                  <p className="text-xs font-bold">{t('backup.valid')}</p>
                  <Badge tone="teal">v{pendingBackup.version}</Badge>
                </div>
                <p className="muted mt-1 text-[10px]">
                  {pendingBackup.routes.length} routes · {pendingBackup.schedules.length} lectures · {pendingBackup.journeys.length} journeys · {pendingBackup.journeyStages.length} stage records
                </p>
                <div className="mt-3">
                  <Segmented
                    value={importMode}
                    onChange={setImportMode}
                    options={[
                      { value: 'merge', label: t('backup.merge') },
                      { value: 'replace', label: t('backup.replace') },
                    ]}
                  />
                </div>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <Button variant="secondary" onClick={() => setPendingBackup(null)}>{t('common.cancel')}</Button>
                  <Button onClick={() => void restore()} loading={busy}>{t('common.confirm')}</Button>
                </div>
                {importMode === 'replace' ? (
                  <p className="mt-2 text-[10px] font-semibold text-rose-400">{t('settings.wipeConfirm')}</p>
                ) : null}
              </div>
            ) : null}
            {error ? <p className="mt-2 text-xs font-medium text-rose-400">{error}</p> : null}
            {success ? <p className="mt-2 text-xs font-medium text-teal-400">{success}</p> : null}
          </div>
        </section>

        <section>
          <SectionHeader title={t('settings.data')} />
          <div className="glass-card space-y-3 p-4">
            <Row icon={<Lock size={15} />} title={t('home.savedOnDevice')} body={t('settings.aboutBody')} />
            <Row icon={<WifiOff size={15} />} title={t('home.offlineReady')} body={t('pwa.offlineReady')} />
            <Row icon={<Database size={15} />} title={t('settings.storage')} body={t('backup.warning')} />
            <InfoCallout tone="warning">{t('backup.warning')}</InfoCallout>
          </div>
        </section>
      </div>
    </div>
  );
}

function Row({ icon, title, body }: { icon: React.ReactNode; title: string; body: string }) {
  return (
    <div className="flex gap-2.5">
      <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-electric-500/10 text-[color:var(--accent)]">{icon}</span>
      <div>
        <p className="text-xs font-bold">{title}</p>
        <p className="muted mt-0.5 text-[10px] leading-relaxed">{body}</p>
      </div>
    </div>
  );
}
