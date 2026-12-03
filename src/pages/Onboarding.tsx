import { useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bike,
  BusFront,
  CalendarPlus,
  CheckCircle2,
  ChevronRight,
  CloudOff,
  Compass,
  FileJson,
  Footprints,
  Loader2,
  Lock,
  MapPin,
  Moon,
  Plus,
  Route as RouteIcon,
  ShieldCheck,
  Sparkles,
  Sun,
  Trash2,
  TrainFront,
  TramFront,
} from 'lucide-react';
import type { AppSettings, CommuteRoute, DeparturePlan, ScheduleEntry, Weekday } from '@/types';
import { useAppData } from '@/hooks/useAppData';
import { createEmptyRoute } from '@/lib/routes';
import { firstLectureForDate, nextUniversityDay } from '@/lib/schedule';
import { formatClock, formatDateLong, formatDurationShort, todayKey, upcomingDate, weekdayName } from '@/lib/time';
import { PredictionEngine } from '@/lib/prediction';
import { DEFAULT_SETTINGS, WEEKDAY_ORDER } from '@/lib/constants';
import { updateSettings, saveRoute, saveScheduleEntry } from '@/db/repository';
import { restoreBackup, validateBackup } from '@/lib/backup';
import { getDb } from '@/db/database';
import { toast, Button, FieldError, InfoCallout, Segmented } from '@/components/ui';
import { ModeIcon } from '@/components/ModeIcon';
import { ScheduleEntrySheet } from '@/components/ScheduleEntryForm';
import { RouteEditorSheet } from '@/components/RouteEditor';
import { WeekdayBadge } from '@/components/WeekdayBadge';

const TOTAL_STEPS = 9;

export function Onboarding() {
  const { data, refresh, t, language } = useAppData();
  const settings = data!.settings;
  const [step, setStep] = useState(1);
  const [schedules, setSchedules] = useState<ScheduleEntry[]>([]);
  const [route, setRoute] = useState<CommuteRoute>(() => ({ ...createEmptyRoute('Route A'), isPreferred: true }));
  const [prep, setPrep] = useState(settings.preparationMin);
  const [buffer, setBuffer] = useState(settings.arrivalBufferMin);
  const [priority, setPriority] = useState(settings.routePriority);
  const [reliability, setReliability] = useState(settings.reliability);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [scheduleSheet, setScheduleSheet] = useState(false);
  const [editingSchedule, setEditingSchedule] = useState<ScheduleEntry | null>(null);
  const [routeEditor, setRouteEditor] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const [restoring, setRestoring] = useState(false);

  const preview = useMemo(() => {
    if (step !== 9 || !schedules.length || !route.stages.length) return null;
    const localSettings: AppSettings = {
      ...settings,
      preparationMin: prep,
      arrivalBufferMin: buffer,
      routePriority: priority,
      reliability,
      preferredRouteId: route.id,
    };
    const today = todayKey();
    const todayLecture = firstLectureForDate(today, schedules, [], localSettings);
    const lecture = todayLecture ?? nextUniversityDay(today, schedules, [], localSettings)?.lecture ?? null;
    if (!lecture) return null;
    const dateKey = lecture.date;
    const engine = new PredictionEngine({ routes: [route], journeys: [], settings: localSettings });
    return { plan: engine.getDeparturePlan(dateKey, lecture, { priority }), dateKey };
  }, [step, schedules, route, settings, prep, buffer, priority, reliability]);

  const applySetting = async (partial: Partial<AppSettings>) => {
    await updateSettings(partial);
    await refresh();
  };

  const next = async () => {
    setError('');
    if (step === 2 && schedules.length === 0) {
      setError(t('onboarding.scheduleBody'));
      return;
    }
    if (step === 6 && (!route.name.trim() || route.stages.length === 0)) {
      setError(t('routes.needStage'));
      return;
    }
    if (step >= TOTAL_STEPS) return;
    setStep((current) => Math.min(TOTAL_STEPS, current + 1));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const back = () => {
    setError('');
    setStep((current) => Math.max(1, current - 1));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const finish = async () => {
    setSaving(true);
    setError('');
    try {
      const now = new Date().toISOString();
      const firstRoute: CommuteRoute = {
        ...route,
        isPreferred: true,
        updatedAt: now,
      };
      const errorMessage = await saveRoute(firstRoute);
      if (errorMessage) throw new Error(errorMessage);
      for (const entry of schedules) {
        await saveScheduleEntry({ ...entry, routeId: entry.routeId ?? firstRoute.id });
      }
      await updateSettings({
        onboardingComplete: true,
        preparationMin: prep,
        arrivalBufferMin: buffer,
        routePriority: priority,
        reliability,
        preferredRouteId: firstRoute.id,
        updatedAt: now,
      });
      await refresh();
      toast(t('onboarding.doneTitle'));
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.error'));
    } finally {
      setSaving(false);
    }
  };

  const importBackupFile = async (file: File) => {
    setRestoring(true);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as unknown;
      const validation = validateBackup(parsed);
      if (!validation.ok || !validation.backup) {
        toast(validation.error ?? t('backup.invalid'), 'error');
        return;
      }
      await restoreBackup(validation.backup, 'merge', getDb());
      await updateSettings({ onboardingComplete: true });
      await refresh();
      toast(t('onboarding.welcome'));
    } catch {
      toast(t('backup.invalid'), 'error');
    } finally {
      setRestoring(false);
      if (fileInput.current) fileInput.current.value = '';
    }
  };

  const stepIcon = [ShieldCheck, CalendarPlus, Sparkles, ShieldCheck, Compass, RouteIcon, MapPin, Sparkles, CheckCircle2][step - 1] ?? ShieldCheck;
  const StepIcon = stepIcon;

  return (
    <div className="relative mx-auto flex min-h-[100dvh] w-full max-w-[520px] flex-col px-4 pb-6 pt-[calc(18px+env(safe-area-inset-top))]">
      <div className="mb-4 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="flex h-9 w-9 items-center justify-center rounded-2xl bg-gradient-to-br from-electric-400 to-teal-400 text-midnight-950">
            <Sparkles size={18} strokeWidth={2.4} />
          </span>
          <span className="text-sm font-extrabold tracking-tight">SmartCommute AI</span>
        </div>
        <button
          className="muted flex items-center gap-1 text-[11px] font-medium"
          onClick={() => {
            void updateSettings({ onboardingComplete: true }).then(refresh);
          }}
        >
          <CloudOff size={13} /> {t('onboarding.finishLater')}
        </button>
      </div>

      <div className="mb-6">
        <div className="mb-2 flex items-center justify-between">
          <span className="muted text-[11px] font-semibold uppercase tracking-wider">
            {t('onboarding.step', { current: step, total: TOTAL_STEPS })}
          </span>
          <div className="flex gap-1" aria-hidden>
            {Array.from({ length: TOTAL_STEPS }).map((_, index) => (
              <span
                key={index}
                className={`h-1.5 rounded-full transition-all ${
                  index + 1 === step ? 'w-5 bg-electric-400' : index + 1 < step ? 'w-2 bg-teal-400' : 'w-2 bg-slate-500/25'
                }`}
              />
            ))}
          </div>
        </div>
        <div className="h-1 overflow-hidden rounded-full bg-slate-500/15">
          <div
            className="h-full rounded-full transition-all duration-500"
            style={{
              width: `${(step / TOTAL_STEPS) * 100}%`,
              background: 'linear-gradient(90deg,#2f8cff,#2dd4bf)',
            }}
          />
        </div>
      </div>

      <div className="flex-1 animate-fade-up">
        <div className="mb-5 flex items-start gap-3">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-electric-500/10 text-[color:var(--accent)]">
            <StepIcon size={23} />
          </span>
          <div>
            <h1 className="text-[25px] font-extrabold leading-tight tracking-tight">
              {step === 1 && t('onboarding.languageTitle')}
              {step === 2 && t('onboarding.scheduleTitle')}
              {step === 3 && t('onboarding.prepTitle')}
              {step === 4 && t('onboarding.bufferTitle')}
              {step === 5 && t('onboarding.transportTitle')}
              {step === 6 && t('onboarding.routeTitle')}
              {step === 7 && t('onboarding.estimatesTitle')}
              {step === 8 && t('onboarding.priorityTitle')}
              {step === 9 && t('onboarding.doneTitle')}
            </h1>
            <p className="muted mt-1.5 text-sm leading-relaxed">
              {step === 1 && t('onboarding.languageBody')}
              {step === 2 && t('onboarding.scheduleBody')}
              {step === 3 && t('onboarding.prepBody')}
              {step === 4 && t('onboarding.bufferBody')}
              {step === 5 && t('onboarding.transportBody')}
              {step === 6 && t('onboarding.routeBody')}
              {step === 7 && t('onboarding.estimatesBody')}
              {step === 8 && t('onboarding.priorityBody')}
              {step === 9 && t('onboarding.doneBody')}
            </p>
          </div>
        </div>

        {step === 1 && (
          <div className="space-y-5">
            <div>
              <span className="label">{t('settings.language')}</span>
              <div className="grid grid-cols-2 gap-2">
                {(['en', 'ar'] as const).map((lang) => (
                  <button
                    key={lang}
                    onClick={() => void applySetting({ language: lang })}
                    className={`flex min-h-[58px] flex-col items-start justify-center rounded-2xl border px-4 text-start transition ${
                      language === lang ? 'border-electric-400/50 bg-electric-500/10' : 'hairline'
                    }`}
                  >
                    <span className="text-sm font-bold">{lang === 'en' ? 'English' : 'العربية'}</span>
                    <span className="muted mt-0.5 text-[11px]">{lang === 'en' ? 'Left to right' : 'من اليمين إلى اليسار'}</span>
                  </button>
                ))}
              </div>
            </div>
            <div>
              <span className="label">{t('settings.theme')}</span>
              <div className="grid grid-cols-3 gap-2">
                {[
                  { value: 'dark' as const, icon: Moon, label: t('onboarding.themeDark') },
                  { value: 'light' as const, icon: Sun, label: t('onboarding.themeLight') },
                  { value: 'system' as const, icon: Compass, label: t('onboarding.themeSystem') },
                ].map((option) => (
                  <button
                    key={option.value}
                    onClick={() => void applySetting({ theme: option.value })}
                    className={`flex min-h-[72px] flex-col items-center justify-center gap-1.5 rounded-2xl border px-2 text-center transition ${
                      settings.theme === option.value ? 'border-teal-400/50 bg-teal-400/10' : 'hairline'
                    }`}
                  >
                    <option.icon size={19} />
                    <span className="text-[11px] font-semibold leading-tight">{option.label}</span>
                  </button>
                ))}
              </div>
            </div>
            <InfoCallout>
              <span className="flex items-start gap-2">
                <Lock size={15} className="mt-0.5 shrink-0" />
                <span>{t('onboarding.realDataNote')}</span>
              </span>
            </InfoCallout>
            <button
              className="btn-ghost w-full text-xs"
              onClick={() => fileInput.current?.click()}
              disabled={restoring}
            >
              {restoring ? <Loader2 size={14} className="animate-spin" /> : <FileJson size={14} />}
              {t('onboarding.importBackup')}
            </button>
            <input
              ref={fileInput}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void importBackupFile(file);
              }}
            />
          </div>
        )}

        {step === 2 && (
          <div className="space-y-3">
            {schedules.length === 0 ? (
              <div className="rounded-3xl border border-dashed p-6 text-center hairline">
                <CalendarPlus size={28} className="mx-auto text-[color:var(--accent)]" />
                <p className="mt-2 text-sm font-bold">{t('schedule.noLectures')}</p>
                <p className="muted mt-1 text-xs">{t('onboarding.scheduleBody')}</p>
                <Button
                  className="mt-3"
                  variant="secondary"
                  onClick={() => {
                    setEditingSchedule(null);
                    setScheduleSheet(true);
                  }}
                >
                  <Plus size={15} /> {t('onboarding.addLecture')}
                </Button>
              </div>
            ) : (
              <>
                <div className="space-y-2">
                  {[...schedules]
                    .sort((a, b) => WEEKDAY_ORDER.indexOf(a.weekday) - WEEKDAY_ORDER.indexOf(b.weekday) || a.startTime.localeCompare(b.startTime))
                    .map((entry) => (
                      <div key={entry.id} className="flex items-center gap-3 rounded-2xl border p-3 hairline">
                        <WeekdayBadge weekday={entry.weekday} language={language} />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-bold">{entry.subject}</p>
                          <p className="muted mt-0.5 text-[11px]">
                            {formatClock(entry.startTime, settings.timeFormat)} – {formatClock(entry.endTime, settings.timeFormat)}
                            {entry.location ? ` · ${entry.location}` : ''}
                          </p>
                        </div>
                        <button
                          className="icon-button !h-8 !w-8 !text-rose-400"
                          onClick={() => setSchedules((current) => current.filter((item) => item.id !== entry.id))}
                          aria-label={t('common.delete')}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    ))}
                </div>
                <Button
                  variant="secondary"
                  className="w-full"
                  onClick={() => {
                    setEditingSchedule(null);
                    setScheduleSheet(true);
                  }}
                >
                  <Plus size={16} /> {t('onboarding.addLecture')}
                </Button>
              </>
            )}
            <FieldError>{error}</FieldError>
          </div>
        )}

        {step === 3 && (
          <div className="glass-card p-5">
            <div className="flex items-end justify-center gap-2">
              <span className="headline-time gradient-text numeric">{prep}</span>
              <span className="muted mb-2 text-sm font-semibold">{t('common.minutes')}</span>
            </div>
            <input
              type="range"
              min="10"
              max="90"
              step="5"
              value={prep}
              onChange={(event) => setPrep(Number(event.target.value))}
              className="mt-5 w-full accent-electric-500"
              aria-label={t('onboarding.prepTitle')}
            />
            <div className="muted mt-1 flex justify-between text-[10px]">
              <span>10</span>
              <span>30</span>
              <span>60</span>
              <span>90</span>
            </div>
          </div>
        )}

        {step === 4 && (
          <div className="glass-card p-5">
            <div className="flex items-end justify-center gap-2">
              <span className="headline-time gradient-text numeric">{buffer}</span>
              <span className="muted mb-2 text-sm font-semibold">{t('common.minutes')}</span>
            </div>
            <input
              type="range"
              min="0"
              max="30"
              step="1"
              value={buffer}
              onChange={(event) => setBuffer(Number(event.target.value))}
              className="mt-5 w-full accent-electric-500"
              aria-label={t('onboarding.bufferTitle')}
            />
            <div className="muted mt-3 flex items-center justify-between text-[11px]">
              <span>{t('home.targetArrival')}</span>
              <span className="font-semibold text-[color:var(--text)]">{formatDurationShort(buffer)}</span>
            </div>
            <div className="mt-4">
              <span className="label">{t('settings.reliability')}</span>
              <Segmented
                value={reliability}
                onChange={setReliability}
                options={[
                  { value: 'balanced', label: t('reliability.balanced') },
                  { value: 'high', label: t('reliability.high') },
                  { value: 'maximum', label: t('reliability.maximum') },
                ]}
              />
            </div>
          </div>
        )}

        {step === 5 && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              <TransportTile icon={Bike} label={t('mode.uber_scooter')} value={t('common.unknown')} note={t('onboarding.learnedRides')} />
              <TransportTile icon={TramFront} label={t('mode.monorail')} value={t('common.unknown')} note={t('onboarding.yourStationData')} />
              <TransportTile icon={TrainFront} label={t('mode.metro')} value={t('common.unknown')} note={t('onboarding.optionalMaps')} />
              <TransportTile icon={Footprints} label={t('mode.walking')} value={formatDurationShort(15)} note={t('onboarding.initialEstimate')} />
              <TransportTile icon={BusFront} label={t('mode.microbus')} value={formatDurationShort(5)} note={t('onboarding.rideOnly')} />
              <div className="flex flex-col justify-center rounded-2xl border border-electric-400/25 bg-electric-500/10 p-3">
                <span className="muted text-[10px] font-semibold uppercase tracking-wide">{t('onboarding.baseline')}</span>
                <span className="mt-1 text-lg font-extrabold">≈ {formatDurationShort(60)}</span>
                <span className="muted mt-0.5 text-[10px]">{t('onboarding.wholeCommute')}</span>
              </div>
            </div>
            <InfoCallout tone="warning">{t('onboarding.neverInvent')}</InfoCallout>
            <ul className="space-y-1.5 text-xs muted">
              <li className="flex gap-2"><span className="text-teal-400">✓</span> {t('onboarding.noPaidApis')}</li>
              <li className="flex gap-2"><span className="text-teal-400">✓</span> {t('onboarding.worksOffline')}</li>
              <li className="flex gap-2"><span className="text-teal-400">✓</span> {t('onboarding.recordsStay')}</li>
            </ul>
          </div>
        )}

        {step === 6 && (
          <div className="space-y-3">
            <div className="glass-card p-4">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-teal-400/10 text-teal-400">
                  <RouteIcon size={20} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold">{route.name || t('onboarding.routeName')}</p>
                  <p className="muted mt-0.5 text-[11px]">
                    {route.stages.length
                      ? route.stages.map((stage) => t(`mode.${stage.mode}` as never)).join(' → ')
                      : t('routes.emptyBody')}
                  </p>
                </div>
              </div>
              <Button className="mt-4 w-full" variant="secondary" onClick={() => setRouteEditor(true)}>
                {route.stages.length ? t('common.edit') : t('onboarding.addStage')}
              </Button>
            </div>
            <FieldError>{error}</FieldError>
            <InfoCallout>{t('routes.walkOrMicro')}</InfoCallout>
          </div>
        )}

        {step === 7 && (
          <div className="space-y-3">
            {route.stages.length === 0 ? (
              <InfoCallout tone="warning">{t('routes.needStage')}</InfoCallout>
            ) : (
              route.stages.map((stage) => (
                <div key={stage.id} className="rounded-2xl border p-3 hairline">
                  <div className="flex items-center gap-2.5">
                    <ModeIcon mode={stage.mode} size="sm" />
                    <span className="min-w-0 flex-1 truncate text-sm font-semibold">{stage.label}</span>
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <div>
                      <label className="label">{t('routes.wait')}</label>
                      <input
                        className="input !min-h-[40px] numeric"
                        type="number"
                        min="0"
                        placeholder={t('routes.stageUnknown')}
                        value={stage.waitMin ?? ''}
                        onChange={(event) => {
                          const value = event.target.value === '' ? null : Number(event.target.value);
                          setRoute((current) => ({
                            ...current,
                            stages: current.stages.map((item) => (item.id === stage.id ? { ...item, waitMin: value } : item)),
                          }));
                        }}
                      />
                    </div>
                    <div>
                      <label className="label">{t('routes.ride')}</label>
                      <input
                        className="input !min-h-[40px] numeric"
                        type="number"
                        min="0"
                        placeholder={stage.mode === 'walking' ? '15' : stage.mode === 'microbus' ? '5' : t('routes.stageUnknown')}
                        value={stage.durationMin ?? ''}
                        onChange={(event) => {
                          const value = event.target.value === '' ? null : Number(event.target.value);
                          setRoute((current) => ({
                            ...current,
                            stages: current.stages.map((item) => (item.id === stage.id ? { ...item, durationMin: value } : item)),
                          }));
                        }}
                      />
                    </div>
                  </div>
                </div>
              ))
            )}
            <InfoCallout>{t('onboarding.estimatesBody')}</InfoCallout>
          </div>
        )}

        {step === 8 && (
          <div className="space-y-3">
            {[
              { value: 'balanced' as const, label: t('priority.balanced') },
              { value: 'fastest' as const, label: t('priority.fastest') },
              { value: 'reliable' as const, label: t('priority.reliable') },
              { value: 'cheapest' as const, label: t('priority.cheapest') },
              { value: 'least_walking' as const, label: t('priority.leastWalking') },
              { value: 'least_transfers' as const, label: t('priority.leastTransfers') },
            ].map((option) => (
              <button
                key={option.value}
                onClick={() => setPriority(option.value)}
                className={`flex min-h-[54px] w-full items-center justify-between rounded-2xl border px-4 text-start transition ${
                  priority === option.value ? 'border-electric-400/50 bg-electric-500/10' : 'hairline'
                }`}
              >
                <span className="text-sm font-semibold">{option.label}</span>
                {priority === option.value ? <CheckCircle2 size={18} className="text-[color:var(--accent)]" /> : <ChevronRight size={16} className="muted rtl-flip" />}
              </button>
            ))}
          </div>
        )}

        {step === 9 && preview && (
          <div className="space-y-3">
            <div className="hero-card p-5 text-white">
              <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-electric-400">
                {formatDateLong(preview.dateKey, language)}
              </p>
              <p className="mt-3 text-xs font-medium text-slate-300">{t('home.recommendedDeparture')}</p>
              <p className="headline-time mt-1 gradient-text numeric">
                {preview.plan.recommendedDeparture ? formatClock(preview.plan.recommendedDeparture, settings.timeFormat) : '—'}
              </p>
              <div className="mt-4 grid grid-cols-3 gap-2 border-t border-white/10 pt-3 text-center">
                <div>
                  <p className="text-[9px] font-semibold uppercase tracking-wide text-slate-400">{t('home.firstLecture')}</p>
                  <p className="mt-1 text-sm font-bold">{preview.plan.lecture ? formatClock(preview.plan.lecture.startTime, settings.timeFormat) : '—'}</p>
                </div>
                <div>
                  <p className="text-[9px] font-semibold uppercase tracking-wide text-slate-400">{t('home.recommendedWake')}</p>
                  <p className="mt-1 text-sm font-bold">{preview.plan.recommendedWake ? formatClock(preview.plan.recommendedWake, settings.timeFormat) : '—'}</p>
                </div>
                <div>
                  <p className="text-[9px] font-semibold uppercase tracking-wide text-slate-400">{t('home.predictedJourney')}</p>
                  <p className="mt-1 text-sm font-bold">{formatDurationShort(preview.plan.predictedJourneyMin ?? 0)}</p>
                </div>
              </div>
            </div>
            <div className="rounded-2xl border p-4 hairline">
              <p className="muted text-[10px] font-bold uppercase tracking-wider">{t('home.recommendedRoute')}</p>
              <p className="mt-1 text-sm font-bold">{route.name}</p>
              <p className="muted mt-1 text-xs">{route.stages.map((stage) => t(`mode.${stage.mode}` as never)).join(' → ')}</p>
            </div>
            <InfoCallout tone="info">
              {t('confidence.none')} · {t('onboarding.doneBody')}
            </InfoCallout>
          </div>
        )}

        {step === 9 && !preview && (
          <InfoCallout tone="warning">{t('home.noRoute')}</InfoCallout>
        )}
      </div>

      <div className="mt-6 space-y-2 pb-[env(safe-area-inset-bottom)]">
        {error && step !== 2 && step !== 6 ? <FieldError>{error}</FieldError> : null}
        {step < TOTAL_STEPS ? (
          <div className="grid grid-cols-[auto_1fr] gap-2">
            {step > 1 ? (
              <Button variant="secondary" onClick={back}>
                <ArrowLeft size={16} className="rtl-flip" />
              </Button>
            ) : (
              <span />
            )}
            <Button onClick={() => void next()}>
              {t('common.next')} <ArrowRight size={16} className="rtl-flip" />
            </Button>
          </div>
        ) : (
          <Button className="w-full !min-h-[54px]" onClick={() => void finish()} loading={saving}>
            <Sparkles size={18} /> {t('onboarding.goHome')}
          </Button>
        )}
        {step > 1 && step < TOTAL_STEPS ? (
          <button className="btn-ghost w-full text-xs" onClick={back}>
            {t('common.back')}
          </button>
        ) : null}
      </div>

      <ScheduleEntrySheet
        open={scheduleSheet}
        entry={editingSchedule}
        routes={[]}
        onClose={() => setScheduleSheet(false)}
        onSave={(entry) => {
          setSchedules((current) => {
            const exists = current.some((item) => item.id === entry.id);
            return exists ? current.map((item) => (item.id === entry.id ? entry : item)) : [...current, entry];
          });
          toast(t('common.saved'));
        }}
        t={t}
      />
      <RouteEditorSheet
        open={routeEditor}
        route={route}
        onClose={() => setRouteEditor(false)}
        onSave={async (updated) => {
          setRoute({ ...updated, isPreferred: true });
          setRouteEditor(false);
          toast(t('routes.routeSaved'));
        }}
        t={t}
      />
    </div>
  );
}

function TransportTile({
  icon: Icon,
  label,
  value,
  note,
}: {
  icon: typeof Bike;
  label: string;
  value: string;
  note: string;
}) {
  return (
    <div className="rounded-2xl border p-3 hairline">
      <Icon size={18} className="text-[color:var(--accent)]" />
      <p className="mt-2 text-[11px] font-bold">{label}</p>
      <p className="mt-0.5 text-sm font-extrabold">{value}</p>
      <p className="muted mt-0.5 text-[9px] leading-tight">{note}</p>
    </div>
  );
}
