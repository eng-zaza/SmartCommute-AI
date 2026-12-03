import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Bell,
  BellRing,
  CalendarDays,
  Check,
  ChevronRight,
  CloudDownload,
  Database,
  Download,
  FileJson,
  Gauge,
  Globe2,
  HardDrive,
  Info,
  Languages,
  Loader2,
  Lock,
  Moon,
  Palette,
  RefreshCcw,
  Route as RouteIcon,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Sun,
  Trash2,
  TriangleAlert,
  WifiOff,
} from 'lucide-react';
import { useAppData } from '@/hooks/useAppData';
import { updateSettings, resetLearning, wipeAllData } from '@/db/repository';
import { enterMode, estimateStorage, isDemoMode, requestPersistentStorage, setDemoMode } from '@/db/database';
import { ROUTE_PRIORITIES } from '@/lib/constants';
import { formatClock, formatDateLong, formatDurationShort, todayKey } from '@/lib/time';
import { firstLectureForDate, nextUniversityDay } from '@/lib/schedule';
import { PredictionEngine } from '@/lib/prediction';
import { downloadPlanICS } from '@/lib/ics';
import { requestNotificationPermission, showLocalNotification } from '@/lib/notifications';
import {
  Badge,
  Button,
  ConfirmDialog,
  InfoCallout,
  Segmented,
  Sheet,
  Toggle,
  toast,
} from '@/components/ui';
import type { TranslationKey } from '@/i18n';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

function useInstallPrompt() {
  const [promptEvent, setPromptEvent] = useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(
    () =>
      typeof window !== 'undefined' &&
      (window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true),
  );
  useEffect(() => {
    const handler = (event: Event) => {
      event.preventDefault();
      setPromptEvent(event as BeforeInstallPromptEvent);
    };
    const installedHandler = () => setInstalled(true);
    window.addEventListener('beforeinstallprompt', handler);
    window.addEventListener('appinstalled', installedHandler);
    return () => {
      window.removeEventListener('beforeinstallprompt', handler);
      window.removeEventListener('appinstalled', installedHandler);
    };
  }, []);
  const prompt = async () => {
    if (!promptEvent) return false;
    await promptEvent.prompt();
    const choice = await promptEvent.userChoice;
    setPromptEvent(null);
    if (choice.outcome === 'accepted') setInstalled(true);
    return choice.outcome === 'accepted';
  };
  return { prompt, canPrompt: Boolean(promptEvent), installed };
}

export function SettingsPage({
  onClose,
  onOpenBackup,
}: {
  onClose: () => void;
  onOpenBackup: () => void;
}) {
  const { data, refresh, t, language } = useAppData();
  const [busy, setBusy] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [wipeOpen, setWipeOpen] = useState(false);
  const [wipeStep, setWipeStep] = useState(1);
  const [demoOpen, setDemoOpen] = useState(false);
  const [storage, setStorage] = useState<{ usage: number; quota: number } | null>(null);
  const [persistent, setPersistent] = useState<boolean | null>(null);
  const [modelOpen, setModelOpen] = useState(false);
  const [prep, setPrep] = useState(data?.settings.preparationMin ?? 30);
  const [buffer, setBuffer] = useState(data?.settings.arrivalBufferMin ?? 10);
  const { prompt, canPrompt, installed } = useInstallPrompt();

  useEffect(() => {
    void estimateStorage().then(setStorage);
    void requestPersistentStorage().then(setPersistent);
  }, []);

  const plans = useMemo(() => {
    if (!data) return { today: null, tomorrow: null };
    const engine = new PredictionEngine({ routes: data.routes, journeys: data.journeys, settings: data.settings });
    const today = todayKey();
    const todayLecture = firstLectureForDate(today, data.schedules, data.overrides, data.settings);
    const next = nextUniversityDay(today, data.schedules, data.overrides, data.settings);
    return {
      today: engine.getDeparturePlan(today, todayLecture),
      tomorrow: next ? engine.getDeparturePlan(next.dateKey, next.lecture) : null,
    };
  }, [data]);

  if (!data) return null;

  const persist = async (partial: Parameters<typeof updateSettings>[0], successMessage?: string) => {
    await updateSettings(partial);
    await refresh();
    if (successMessage) toast(successMessage);
  };

  const enableNotifications = async (enabled: boolean) => {
    if (!enabled) {
      await persist({ notificationsEnabled: false });
      return;
    }
    const permission = await requestNotificationPermission();
    if (permission !== 'granted') {
      toast(permission === 'unsupported' ? t('notifications.notSupported') : t('notifications.denied'), 'error');
      return;
    }
    await persist({ notificationsEnabled: true });
    toast(t('notifications.enabled'));
    void showLocalNotification(t('notifications.enabled'), t('settings.notificationNote'));
  };

  const exportIcs = (which: 'today' | 'tomorrow') => {
    const plan = which === 'today' ? plans.today : plans.tomorrow;
    if (!plan || !plan.isUniversityDay) {
      toast(t('home.noRouteToday'), 'error');
      return;
    }
    try {
      downloadPlanICS(plan);
      toast(t('backup.exportSuccess'));
    } catch (error) {
      toast(error instanceof Error ? error.message : t('common.error'), 'error');
    }
  };

  const confirmReset = async () => {
    setBusy(true);
    try {
      await resetLearning();
      await refresh();
      setResetOpen(false);
      toast(t('backup.resetDone'));
    } finally {
      setBusy(false);
    }
  };

  const confirmWipe = async () => {
    if (wipeStep === 1) {
      setWipeStep(2);
      return;
    }
    setBusy(true);
    try {
      await wipeAllData();
      await refresh();
      setWipeOpen(false);
      setWipeStep(1);
      toast(t('common.saved'));
    } finally {
      setBusy(false);
    }
  };

  const install = async () => {
    if (canPrompt) {
      const accepted = await prompt();
      if (accepted) toast(t('settings.installed'));
      return;
    }
    toast(t('settings.installHint'));
  };

  return (
    <div className="app-shell">
      <header className="flex items-center gap-2 pt-[calc(16px+env(safe-area-inset-top))]">
        <button className="icon-button" onClick={onClose} aria-label={t('common.back')}>
          <ArrowLeft size={19} className="rtl-flip" />
        </button>
        <div>
          <h1 className="text-lg font-extrabold tracking-tight">{t('settings.title')}</h1>
          <p className="muted text-[10px]">{t('settings.subtitle')}</p>
        </div>
      </header>

      <div className="mt-5 space-y-4 pb-6">
        <section>
          <p className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[color:var(--muted)]"><Palette size={13} /> {t('settings.appearance')}</p>
          <div className="glass-card divide-y divide-[color:var(--border)] px-4">
            <div className="py-3">
              <span className="label">{t('settings.language')}</span>
              <Segmented
                value={language}
                onChange={(value) => void persist({ language: value })}
                options={[
                  { value: 'en', label: 'English' },
                  { value: 'ar', label: 'العربية' },
                ]}
              />
            </div>
            <div className="py-3">
              <span className="label">{t('settings.theme')}</span>
              <Segmented
                value={data.settings.theme}
                onChange={(value) => void persist({ theme: value })}
                options={[
                  { value: 'dark', label: t('onboarding.themeDark') },
                  { value: 'light', label: t('onboarding.themeLight') },
                  { value: 'system', label: t('onboarding.themeSystem') },
                ]}
              />
            </div>
            <div className="py-3">
              <span className="label">{t('settings.timeFormat')}</span>
              <Segmented
                value={data.settings.timeFormat}
                onChange={(value) => void persist({ timeFormat: value })}
                options={[
                  { value: '12', label: t('settings.time12') },
                  { value: '24', label: t('settings.time24') },
                ]}
              />
            </div>
          </div>
        </section>

        <section>
          <p className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[color:var(--muted)]"><RouteIcon size={13} /> {t('settings.planner')}</p>
          <div className="glass-card space-y-4 p-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="label" htmlFor="settings-prep">{t('settings.preparation')}</label>
                <input
                  id="settings-prep"
                  className="input numeric"
                  type="number"
                  min="0"
                  max="180"
                  value={prep}
                  onChange={(event) => setPrep(Number(event.target.value))}
                  onBlur={() => void persist({ preparationMin: Math.max(0, Math.min(180, prep)) })}
                />
              </div>
              <div>
                <label className="label" htmlFor="settings-buffer">{t('settings.arrivalBuffer')}</label>
                <input
                  id="settings-buffer"
                  className="input numeric"
                  type="number"
                  min="0"
                  max="60"
                  value={buffer}
                  onChange={(event) => setBuffer(Number(event.target.value))}
                  onBlur={() => void persist({ arrivalBufferMin: Math.max(0, Math.min(60, buffer)) })}
                />
              </div>
            </div>
            <div>
              <span className="label">{t('settings.reliability')}</span>
              <Segmented
                value={data.settings.reliability}
                onChange={(value) => void persist({ reliability: value })}
                options={[
                  { value: 'balanced', label: t('reliability.balanced') },
                  { value: 'high', label: t('reliability.high') },
                  { value: 'maximum', label: t('reliability.maximum') },
                ]}
              />
            </div>
            <div>
              <span className="label">{t('settings.priority')}</span>
              <select className="input" value={data.settings.routePriority} onChange={(event) => void persist({ routePriority: event.target.value as never })}>
                {ROUTE_PRIORITIES.map((priority) => (
                  <option key={priority.value} value={priority.value}>{t(priority.labelKey as TranslationKey)}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="settings-preferred">{t('settings.preferredRoute')}</label>
              <select
                id="settings-preferred"
                className="input"
                value={data.settings.preferredRouteId ?? ''}
                onChange={(event) => void persist({ preferredRouteId: event.target.value || null })}
              >
                <option value="">{t('common.notSet')}</option>
                {data.routes.map((route) => <option key={route.id} value={route.id}>{route.name}</option>)}
              </select>
            </div>
          </div>
        </section>

        <section>
          <p className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[color:var(--muted)]"><Bell size={13} /> {t('settings.notifications')}</p>
          <div className="glass-card space-y-2 p-4">
            <Toggle
              checked={data.settings.notificationsEnabled}
              onChange={(checked) => void enableNotifications(checked)}
              label={t('settings.enableNotifications')}
            />
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="label" htmlFor="settings-wake-notify">{t('settings.notifyWake')}</label>
                <input
                  id="settings-wake-notify"
                  type="number"
                  min="0"
                  max="120"
                  className="input numeric"
                  value={data.settings.notifyMinutesBeforeWake}
                  onChange={(event) => void persist({ notifyMinutesBeforeWake: Math.max(0, Number(event.target.value)) })}
                  disabled={!data.settings.notificationsEnabled}
                />
              </div>
              <div>
                <label className="label" htmlFor="settings-depart-notify">{t('settings.notifyDeparture')}</label>
                <input
                  id="settings-depart-notify"
                  type="number"
                  min="0"
                  max="120"
                  className="input numeric"
                  value={data.settings.notifyMinutesBeforeDeparture}
                  onChange={(event) => void persist({ notifyMinutesBeforeDeparture: Math.max(0, Number(event.target.value)) })}
                  disabled={!data.settings.notificationsEnabled}
                />
              </div>
            </div>
            <InfoCallout tone="warning">{t('settings.notificationNote')}</InfoCallout>
            <div className="grid grid-cols-2 gap-2">
              <Button variant="secondary" className="!min-h-[42px] !text-xs" onClick={() => exportIcs('today')} disabled={!plans.today?.isUniversityDay}>
                <CalendarDays size={14} /> {t('settings.exportIcs')}
              </Button>
              <Button variant="secondary" className="!min-h-[42px] !text-xs" onClick={() => exportIcs('tomorrow')} disabled={!plans.tomorrow?.isUniversityDay}>
                <CalendarDays size={14} /> {t('settings.exportTomorrowIcs')}
              </Button>
            </div>
          </div>
        </section>

        <section>
          <p className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[color:var(--muted)]"><Database size={13} /> {t('settings.data')}</p>
          <div className="glass-card divide-y divide-[color:var(--border)] px-4">
            <Toggle
              checked={data.settings.dataSaver}
              onChange={(checked) => void persist({ dataSaver: checked })}
              label={t('settings.dataSaver')}
              description={t('home.offlineReady')}
            />
            <Toggle
              checked={data.settings.reduceMotion}
              onChange={(checked) => void persist({ reduceMotion: checked })}
              label={t('settings.reduceMotion')}
            />
            <button className="flex min-h-[54px] w-full items-center justify-between gap-3 py-2 text-start" onClick={onOpenBackup}>
              <span>
                <span className="block text-sm font-semibold">{t('settings.backup')}</span>
                <span className="muted mt-0.5 block text-[11px]">{t('settings.lastBackup', { date: data.settings.lastBackupAt ? formatDateLong(todayKey(new Date(data.settings.lastBackupAt)), language) : t('settings.never') })}</span>
              </span>
              <ChevronRight size={16} className="muted rtl-flip" />
            </button>
            <div className="flex min-h-[54px] items-center gap-2 py-2">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold">{t('settings.demo')}</p>
                <p className="muted mt-0.5 text-[11px]">{isDemoMode() ? t('settings.demoActive') : t('settings.demoBody')}</p>
              </div>
              <Badge tone={isDemoMode() ? 'warning' : 'neutral'}>{isDemoMode() ? t('common.demoMode') : t('common.realData')}</Badge>
              <Button variant="secondary" className="!min-h-[36px] !px-2.5 !text-[10px]" onClick={() => setDemoOpen(true)}>
                {isDemoMode() ? t('settings.exitDemo') : t('settings.enterDemo')}
              </Button>
            </div>
            <div className="flex min-h-[54px] items-center justify-between gap-2 py-2">
              <div>
                <p className="text-sm font-semibold">{t('settings.modelVersion', { version: data.settings.modelVersion })}</p>
                <p className="muted mt-0.5 text-[11px]">{data.modelStats?.sampleCount ?? 0} {t('settings.journeysLearned')}</p>
              </div>
              <button className="muted flex items-center gap-1 text-[10px] font-semibold" onClick={() => setModelOpen(true)}>
                {t('settings.modelHistory')} <ChevronRight size={13} className="rtl-flip" />
              </button>
            </div>
          </div>
        </section>

        <section>
          <p className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[color:var(--muted)]"><Smartphone size={13} /> {t('settings.install')}</p>
          <div className="glass-card p-4">
            <p className="text-sm font-semibold">{installed ? t('settings.installed') : t('settings.installBody')}</p>
            <p className="muted mt-1 text-[11px] leading-relaxed">{t('settings.installAndroid')}</p>
            <p className="muted mt-1 text-[11px] leading-relaxed">{t('settings.installIos')}</p>
            {!installed ? (
              <Button className="mt-3 w-full !min-h-[42px]" variant="secondary" onClick={() => void install()}>
                <Download size={15} /> {canPrompt ? t('settings.installNow') : t('settings.installHint')}
              </Button>
            ) : null}
          </div>
        </section>

        <section>
          <p className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[color:var(--muted)]"><HardDrive size={13} /> {t('settings.storage')}</p>
          <div className="glass-card space-y-2 p-4">
            <p className="text-xs font-semibold">
              {storage
                ? t('settings.storageUsed', {
                    used: formatBytes(storage.usage),
                    quota: formatBytes(storage.quota),
                  })
                : '—'}
            </p>
            <p className="muted text-[11px]">
              {t('settings.persistent', {
                status:
                  persistent == null
                    ? t('settings.persistentUnknown')
                    : persistent
                      ? t('settings.persistentGranted')
                      : t('settings.persistentDenied'),
              })}
            </p>
            <InfoCallout tone="warning">{t('backup.warning')}</InfoCallout>
          </div>
        </section>

        <section>
          <p className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[color:var(--muted)]"><TriangleAlert size={13} /> {t('common.delete')}</p>
          <div className="glass-card space-y-2 p-4">
            <Button variant="secondary" className="w-full" onClick={() => setResetOpen(true)}>
              <RefreshCcw size={15} /> {t('settings.resetLearning')}
            </Button>
            <Button variant="danger" className="w-full" onClick={() => { setWipeStep(1); setWipeOpen(true); }}>
              <Trash2 size={15} /> {t('settings.wipe')}
            </Button>
          </div>
        </section>

        <section>
          <div className="glass-card p-4">
            <div className="flex items-center gap-2">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-electric-400 to-teal-400 text-midnight-950"><Sparkles size={17} /></span>
              <div>
                <p className="text-xs font-extrabold">SmartCommute AI <span className="muted font-medium">1.0.0</span></p>
                <p className="muted text-[10px]">{t('settings.madeFor')}</p>
              </div>
            </div>
            <p className="muted mt-3 text-[10px] leading-relaxed">{t('settings.aboutBody')}</p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <span className="chip"><Lock size={10} /> {t('common.savedOnDevice')}</span>
              <span className="chip"><WifiOff size={10} /> {t('home.offlineReady')}</span>
              <span className="chip"><Globe2 size={10} /> {language.toUpperCase()}</span>
            </div>
          </div>
        </section>
      </div>

      <ConfirmDialog
        open={resetOpen}
        title={t('settings.resetLearning')}
        body={t('settings.resetLearningConfirm')}
        confirmLabel={t('settings.resetLearning')}
        cancelLabel={t('common.cancel')}
        danger
        onConfirm={() => void confirmReset()}
        onCancel={() => setResetOpen(false)}
      />

      <ConfirmDialog
        open={wipeOpen}
        title={t('settings.wipe')}
        body={wipeStep === 1 ? t('settings.wipeConfirm') : t('settings.wipeFinal')}
        confirmLabel={wipeStep === 1 ? t('common.next') : t('settings.wipeFinal')}
        cancelLabel={t('common.cancel')}
        danger
        onConfirm={() => void confirmWipe()}
        onCancel={() => { setWipeOpen(false); setWipeStep(1); }}
      />

      <ConfirmDialog
        open={demoOpen}
        title={isDemoMode() ? t('settings.exitDemo') : t('settings.enterDemo')}
        body={t('settings.demoBody')}
        confirmLabel={isDemoMode() ? t('settings.exitDemo') : t('settings.enterDemo')}
        cancelLabel={t('common.cancel')}
        onConfirm={() => {
          const next = !isDemoMode();
          setDemoMode(next);
          window.location.reload();
        }}
        onCancel={() => setDemoOpen(false)}
      />

      <Sheet open={modelOpen} onClose={() => setModelOpen(false)} title={t('settings.modelHistory')}>
        <div className="space-y-2 pb-2">
          {data.modelVersions.slice(0, 12).map((version) => (
            <div key={version.id} className="rounded-2xl border p-3 hairline">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold">v{version.version}</span>
                <span className="muted text-[10px]">{formatDateLong(todayKey(new Date(version.createdAt)), language)}</span>
              </div>
              <p className="muted mt-1 text-[10px]">{version.reason} · {version.sampleCount} journeys</p>
              {version.mae != null ? <p className="mt-1 text-[10px] font-semibold text-teal-400">MAE ±{formatDurationShort(version.mae)}</p> : null}
            </div>
          ))}
        </div>
      </Sheet>
    </div>
  );
}

function formatBytes(bytes: number): string {
  if (!bytes) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
