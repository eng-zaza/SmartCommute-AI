import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Bike,
  BusFront,
  CalendarClock,
  CheckCircle2,
  ChevronRight,
  Clock3,
  CloudOff,
  Footprints,
  Gauge,
  MapPin,
  Navigation,
  Play,
  Settings as SettingsIcon,
  ShieldCheck,
  Sparkles,
  Target,
  TrainFront,
  TramFront,
  Umbrella,
  WifiOff,
  Zap,
} from 'lucide-react';
import type { DeparturePlan, JourneyWithStages, RouteRecommendation, WalkingMicrobusComparison } from '@/types';
import { useAppData } from '@/hooks/useAppData';
import { PredictionEngine } from '@/lib/prediction';
import { firstLectureForDate, getLecturesForDate, nextUniversityDay } from '@/lib/schedule';
import {
  formatClock,
  formatDateLong,
  formatDurationShort,
  formatInstantTime,
  formatMinutesDuration,
  minutesUntil,
  todayKey,
  weekdayName,
} from '@/lib/time';
import { startJourney } from '@/lib/journey';
import { schedulePlanReminders } from '@/lib/notifications';
import { isDemoMode } from '@/db/database';
import { backupReminderDue } from '@/lib/backup';
import { Badge, Button, Card, InfoCallout, SectionHeader, Skeleton, toast } from '@/components/ui';
import { ModeIcon } from '@/components/ModeIcon';
import type { MainTab } from '@/components/BottomNav';
import type { TranslationKey } from '@/i18n';

export function HomePage({
  onNavigate,
  onOpenSettings,
  onOpenTracker,
  onOpenInsights,
  onOpenBackup,
}: {
  onNavigate: (tab: MainTab) => void;
  onOpenSettings: () => void;
  onOpenTracker: () => void;
  onOpenInsights: () => void;
  onOpenBackup: () => void;
}) {
  const { data, t, language, online, refresh, activeJourney } = useAppData();
  const [now, setNow] = useState(() => Date.now());
  const [starting, setStarting] = useState(false);

  useEffect(() => {
    const interval = window.setInterval(() => setNow(Date.now()), 15000);
    return () => window.clearInterval(interval);
  }, []);

  const today = todayKey();
  const currentLecture = useMemo(
    () =>
      data
        ? firstLectureForDate(today, data.schedules, data.overrides, data.settings)
        : null,
    [data, today],
  );
  const engine = useMemo(
    () =>
      data
        ? new PredictionEngine({ routes: data.routes, journeys: data.journeys, settings: data.settings })
        : null,
    [data],
  );
  const plan = useMemo(
    () => (engine && data ? engine.getDeparturePlan(today, currentLecture) : null),
    [engine, data, today, currentLecture],
  );
  const nextInfo = useMemo(
    () =>
      data && (!plan || !plan.isUniversityDay)
        ? nextUniversityDay(today, data.schedules, data.overrides, data.settings)
        : null,
    [data, plan, today],
  );
  const nextPlan = useMemo(() => {
    if (!engine || !data) return null;
    if (nextInfo) return engine.getDeparturePlan(nextInfo.dateKey, nextInfo.lecture);
    return null;
  }, [engine, data, nextInfo]);
  const tomorrowInfo = useMemo(
    () => (data ? nextUniversityDay(today, data.schedules, data.overrides, data.settings) : null),
    [data, today],
  );
  const tomorrowPlan = useMemo(
    () =>
      engine && tomorrowInfo
        ? engine.getDeparturePlan(tomorrowInfo.dateKey, tomorrowInfo.lecture)
        : null,
    [engine, tomorrowInfo],
  );
  const recommendations = useMemo<RouteRecommendation[]>(() => {
    if (!engine || !plan?.isUniversityDay || !plan.firstLectureStart) return [];
    const targetMinute =
      Number(plan.firstLectureStart.split(':')[0]) * 60 +
      Number(plan.firstLectureStart.split(':')[1]) -
      (data?.settings.arrivalBufferMin ?? 10);
    return engine.recommendRoutes(today, targetMinute, {
      lectureRouteId: plan.lecture?.routeId,
      priority: data?.settings.routePriority,
    });
  }, [engine, plan, data, today]);
  const comparison = useMemo<WalkingMicrobusComparison | null>(() => {
    if (!engine) return null;
    return engine.compareWalkingAndMicrobus(today, plan?.recommendedDeparture ?? '07:00');
  }, [engine, plan, today]);
  const lectures = useMemo(
    () =>
      data
        ? getLecturesForDate(today, data.schedules, data.overrides, data.settings)
        : [],
    [data, today],
  );
  const lastJourney = useMemo(
    () => data?.journeys.find((journey) => journey.status === 'completed' && journey.actualArrival) ?? null,
    [data],
  );
  const accuracy = useMemo(() => {
    const recent = (data?.journeys ?? [])
      .filter((journey) => journey.status === 'completed' && journey.predictionErrorMin != null)
      .slice(0, 5);
    if (!recent.length) return null;
    const mean = recent.reduce((sum, journey) => sum + Math.abs(journey.predictionErrorMin ?? 0), 0) / recent.length;
    return { mae: mean, count: recent.length };
  }, [data]);
  const backupDue = useMemo(
    () =>
      Boolean(
        !isDemoMode() &&
          data &&
          data.journeys.length > 0 &&
          backupReminderDue(data.settings.lastBackupAt, data.settings.backupReminderDays),
      ),
    [data],
  );
  const missedYesterday = useMemo(() => {
    if (!data) return false;
    const yesterday = new Date(Date.now() - 86400000);
    const key = todayKey(yesterday);
    const lecture = firstLectureForDate(key, data.schedules, data.overrides, data.settings);
    if (!lecture) return false;
    return !data.journeys.some((journey) => journey.date === key && journey.status === 'completed');
  }, [data]);

  useEffect(() => {
    if (!plan || !data || !plan.isUniversityDay) return;
    const cleanup = schedulePlanReminders(plan, data.settings, t);
    return cleanup;
  }, [plan, data, t]);

  const beginJourney = async () => {
    if (!plan || !plan.route || !data) return;
    setStarting(true);
    try {
      await startJourney(plan, plan.route, data.settings);
      await refresh();
      onOpenTracker();
    } catch (error) {
      toast(error instanceof Error ? error.message : t('common.error'), 'error');
    } finally {
      setStarting(false);
    }
  };

  if (!plan || !data) return <HomeSkeleton />;

  const departureISO = plan.departureISO;
  const until = departureISO ? minutesUntil(departureISO, now) : null;
  const isPastDeparture = until != null && until <= 0;
  const nextDate = nextInfo?.dateKey ?? tomorrowInfo?.dateKey ?? null;
  const nextDatePlan = nextPlan ?? tomorrowPlan;
  const displayDate = plan.isUniversityDay || nextDatePlan ? today : today;
  const confidenceTone =
    plan.confidence === 'high' ? 'teal' : plan.confidence === 'medium' ? 'accent' : plan.confidence === 'low' ? 'warning' : 'neutral';
  const riskTone = plan.lateRisk === 'low' ? 'teal' : plan.lateRisk === 'medium' ? 'warning' : plan.lateRisk === 'high' ? 'danger' : 'neutral';

  return (
    <div className="app-shell">
      <h1 className="sr-only">{t('app.name')} — {t('common.today')}</h1>
      <header className="flex items-center justify-between gap-3 pt-[calc(16px+env(safe-area-inset-top))]">
        <div className="flex items-center gap-2.5">
          <span className="relative flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-electric-400 via-electric-500 to-teal-400 text-midnight-950 shadow-glow">
            <Navigation size={19} strokeWidth={2.5} />
            <span className="absolute -end-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border-2 border-[color:var(--bg)] bg-teal-400" />
          </span>
          <div>
            <p className="flex items-center gap-1.5 text-sm font-extrabold leading-none tracking-tight">
              <span dir="ltr">SmartCommute <span className="text-[color:var(--accent)]">AI</span></span>
              {isDemoMode() ? <span className="rounded-md border border-amber-400/25 bg-amber-400/10 px-1 py-0.5 text-[7px] font-bold uppercase tracking-wider text-amber-300">Demo</span> : null}
            </p>
            <p className="muted mt-1 text-[10px] font-medium tracking-wide">
              {formatDateLong(today, language)}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <span
            className={`flex h-9 items-center gap-1 rounded-xl border px-2 text-[10px] font-semibold ${
              online ? 'border-teal-400/20 bg-teal-400/8 text-teal-400' : 'border-amber-400/20 bg-amber-400/8 text-amber-400'
            }`}
            aria-label={online ? t('common.online') : t('common.offline')}
          >
            {online ? <ShieldCheck size={13} /> : <WifiOff size={13} />}
            <span className="hidden xs:inline">{online ? t('common.offlineReady') : t('common.offline')}</span>
          </span>
          <button className="icon-button !h-9 !w-9" onClick={onOpenSettings} aria-label={t('nav.settings')}>
            <SettingsIcon size={17} />
          </button>
        </div>
      </header>

      {activeJourney ? (
        <button
          onClick={onOpenTracker}
          className="mt-4 flex w-full items-center gap-3 rounded-2xl border border-teal-400/30 bg-teal-400/10 p-3 text-start"
        >
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-400/15 text-teal-400">
            <Play size={17} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-bold">{t('home.activeJourney')}</span>
            <span className="muted block truncate text-[11px]">{activeJourney.routeName} · {t('home.tapStart')}</span>
          </span>
          <span className="chip-teal chip">{t('home.resume')}</span>
        </button>
      ) : null}

      {plan.isUniversityDay && !plan.route ? (
        <div className="mt-4 rounded-2xl border border-amber-400/25 bg-amber-400/8 p-3.5">
          <p className="flex items-center gap-1.5 text-xs font-bold text-amber-300">
            <AlertTriangle size={14} /> {t('home.planUnavailable')}
          </p>
          <p className="muted mt-1 text-[11px]">{t('home.noRoute')}</p>
          <Button className="mt-2 w-full !min-h-[38px] !text-[11px]" variant="secondary" onClick={() => onNavigate('routes')}>
            {t('routes.addRoute')} <ArrowRight size={14} className="rtl-flip" />
          </Button>
        </div>
      ) : null}

      {!plan.isUniversityDay ? (
        <>
          <section className="mt-5">
            <div className="hero-card p-5">
              <div className="flex items-center justify-between">
                <span className="hero-chip">
                  <CalendarClock size={12} /> {t('home.today')}
                </span>
                <span className="text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-400">
                  {weekdayName(plan.weekday, language)}
                </span>
              </div>
              <div className="mt-8 flex items-center gap-4">
                <span className="flex h-16 w-16 items-center justify-center rounded-3xl bg-white/8 text-teal-300">
                  <Umbrella size={30} />
                </span>
                <div>
                  <h1 className="text-2xl font-extrabold text-white">{t('home.noLectureTitle')}</h1>
                  <p className="mt-1 max-w-[240px] text-xs leading-relaxed text-slate-400">{t('home.noLectureBody')}</p>
                </div>
              </div>
              <div className="mt-7 flex items-center gap-2 border-t border-white/10 pt-4 text-[11px] text-slate-400">
                <CloudOff size={14} className="text-teal-300" /> {t('home.savedOnDevice')}
              </div>
            </div>
          </section>
          {nextDatePlan ? (
            <section className="mt-5 animate-fade-up">
              <SectionHeader
                title={t('home.nextDay')}
                subtitle={nextInfo ? formatDateLong(nextInfo.dateKey, language) : undefined}
                action={
                  <button className="muted flex items-center gap-0.5 text-[11px] font-semibold" onClick={onOpenInsights}>
                    {t('common.viewAll')} <ChevronRight size={13} className="rtl-flip" />
                  </button>
                }
              />
              <NextPlanCard plan={nextDatePlan} dateLabel={nextDate ? formatDateLong(nextDate, language) : ''} t={t} language={language} />
            </section>
          ) : (
            <div className="mt-5">
              <Card className="p-5">
                <h2 className="font-bold">{t('home.setupSchedule')}</h2>
                <p className="muted mt-1 text-xs leading-relaxed">{t('schedule.noLecturesBody')}</p>
                <Button className="mt-4 w-full" onClick={() => onNavigate('schedule')}>
                  {t('schedule.addLecture')} <ArrowRight size={15} className="rtl-flip" />
                </Button>
              </Card>
            </div>
          )}
        </>
      ) : (
        <>
          <section className="mt-5 animate-fade-up">
            <div className="hero-card px-5 pb-5 pt-4">
              <div className="flex items-center justify-between">
                <span className="hero-chip">
                  <Zap size={11} className="text-amber-300" /> {t('home.today')}
                </span>
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-400">
                    {weekdayName(plan.weekday, language)}
                  </span>
                  <span className="h-1 w-1 rounded-full bg-slate-600" />
                  <span className="text-[10px] font-semibold text-slate-400">
                    {formatDateLong(today, language).replace(/^[^,]+,\s*/, '')}
                  </span>
                </div>
              </div>

              <p className="mt-5 text-[11px] font-medium text-slate-300">{t('home.leaveQuestion')}</p>
              <div className="mt-1">
                <span className="headline-time gradient-text numeric">
                  {plan.recommendedDeparture ? formatClock(plan.recommendedDeparture, data.settings.timeFormat) : '—'}
                </span>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <span className={`hero-chip ${isPastDeparture ? '!text-amber-300' : '!text-teal-300'}`}>
                  <Clock3 size={12} />
                  {departureISO
                    ? isPastDeparture
                      ? t('home.overdue')
                      : `${t('home.countdown')}: ${formatDurationShort(Math.max(0, until ?? 0))}`
                    : t('home.planUnavailable')}
                </span>
                {plan.route ? (
                  <span className="hero-chip">
                    <RouteGlyph /> {plan.route.name}
                  </span>
                ) : null}
              </div>

              <div className="mt-5 grid grid-cols-3 gap-2 border-t border-white/10 pt-4">
                <HeroStat label={t('home.firstLecture')} value={plan.firstLectureStart ? formatClock(plan.firstLectureStart, data.settings.timeFormat) : '—'} icon={CalendarClock} />
                <HeroStat label={t('home.recommendedWake')} value={plan.recommendedWake ? formatClock(plan.recommendedWake, data.settings.timeFormat) : '—'} icon={Sparkles} />
                <HeroStat label={t('home.predictedJourney')} value={plan.predictedJourneyMin != null ? formatDurationShort(plan.predictedJourneyMin) : '—'} icon={Gauge} />
              </div>

              <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                <div className="rounded-xl bg-black/15 px-2 py-2">
                  <p className="text-[9px] font-semibold uppercase tracking-wide text-slate-400">{t('home.targetArrival')}</p>
                  <p className="mt-0.5 text-xs font-bold text-white">{plan.targetArrival ? formatClock(plan.targetArrival, data.settings.timeFormat) : '—'}</p>
                </div>
                <div className="rounded-xl bg-black/15 px-2 py-2">
                  <p className="text-[9px] font-semibold uppercase tracking-wide text-slate-400">{t('home.delayBuffer')}</p>
                  <p className="mt-0.5 text-xs font-bold text-white">{formatDurationShort(plan.delayBufferMin)}</p>
                </div>
                <div className="rounded-xl bg-black/15 px-2 py-2">
                  <p className="text-[9px] font-semibold uppercase tracking-wide text-slate-400">{t('home.confidence')}</p>
                  <p className={`mt-0.5 text-xs font-bold ${plan.confidence === 'high' ? 'text-teal-300' : plan.confidence === 'medium' ? 'text-electric-400' : 'text-amber-300'}`}>
                    {t(`confidence.${plan.confidence}` as TranslationKey)}
                  </p>
                </div>
              </div>

              <button
                onClick={() => void beginJourney()}
                disabled={starting || !plan.route || Boolean(activeJourney)}
                className="mt-4 flex min-h-[56px] w-full items-center justify-center gap-2 rounded-2xl bg-white text-[15px] font-extrabold text-midnight-950 shadow-xl transition active:scale-[0.99] disabled:opacity-50"
              >
                {starting ? <span className="h-5 w-5 animate-spin rounded-full border-2 border-midnight-900/30 border-t-midnight-900" /> : <Play size={18} fill="currentColor" />}
                {t('home.startJourney')}
              </button>
              <p className="mt-2 text-center text-[10px] text-slate-400">{t('home.tapStart')}</p>
            </div>
          </section>

          {missedYesterday ? (
            <button onClick={() => onNavigate('history')} className="mt-3 flex w-full items-center gap-2 rounded-2xl border border-amber-400/20 bg-amber-400/8 px-3.5 py-2.5 text-start text-[11px] font-medium text-amber-300">
              <AlertTriangle size={14} /> {t('history.missedYesterday')} · {t('history.addManual')}
              <ChevronRight size={13} className="ms-auto rtl-flip" />
            </button>
          ) : null}

          <section className="mt-5">
            <SectionHeader
              title={t('home.recommendedRoute')}
              action={
                <button className="muted flex items-center gap-0.5 text-[11px] font-semibold" onClick={() => onNavigate('routes')}>
                  {t('common.viewAll')} <ChevronRight size={13} className="rtl-flip" />
                </button>
              }
            />
            <Card className="overflow-hidden">
              <div className="flex items-start justify-between gap-3 p-4">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge tone={confidenceTone as 'teal'}>{t(`confidence.${plan.confidence}` as TranslationKey)}</Badge>
                    <Badge tone={riskTone as 'teal'}>{t(`risk.${plan.lateRisk}` as TranslationKey)}</Badge>
                  </div>
                  <h3 className="mt-2 text-base font-extrabold">{plan.route?.name}</h3>
                  <p className="muted mt-1 text-[11px]">
                    {t('home.modelSamples', { count: plan.route ? data.journeys.filter((journey) => journey.routeId === plan.route?.id && journey.status === 'completed').length : 0 })}
                  </p>
                </div>
                <div className="shrink-0 rounded-2xl border border-electric-400/20 bg-electric-500/10 px-2.5 py-2 text-center">
                  <p className="text-[9px] font-semibold uppercase text-[color:var(--muted)]">{t('routes.cost')}</p>
                  <p className="mt-0.5 text-sm font-extrabold text-[color:var(--accent)]">{plan.route?.stages.reduce((sum, stage) => sum + (stage.costEGP ?? 0), 0) ?? 0} <span className="text-[9px]">{t('common.egp')}</span></p>
                </div>
              </div>
              <div className="px-4 pb-4">
                <div className="flex flex-wrap items-center gap-1.5">
                  {plan.route?.stages.map((stage, index) => (
                    <div key={stage.id} className="flex items-center gap-1">
                      <span className="inline-flex items-center gap-1 rounded-xl border hairline bg-[color:var(--surface-solid)]/60 px-2 py-1 text-[10px] font-semibold">
                        <ModeIcon mode={stage.mode} size="sm" className="!h-6 !w-6 !rounded-lg" />
                        {t(`mode.${stage.mode}` as TranslationKey)}
                      </span>
                      {index < (plan.route?.stages.length ?? 0) - 1 ? <ChevronRight size={11} className="muted rtl-flip" /> : null}
                    </div>
                  ))}
                </div>
                {plan.onTimeProbability != null ? (
                  <div className="mt-3 flex items-center justify-between rounded-xl bg-teal-400/8 px-3 py-2 text-[11px]">
                    <span className="muted flex items-center gap-1.5"><Target size={13} /> {t('home.onTimeChance')}</span>
                    <span className="font-bold text-teal-400">{Math.round(plan.onTimeProbability * 100)}%</span>
                  </div>
                ) : (
                  <p className="muted mt-3 text-[10px] leading-relaxed">{t('analytics.allConfidence')}</p>
                )}
              </div>
            </Card>
          </section>

          <section className="mt-5">
            <SectionHeader
              title={t('home.transportBreakdown')}
              action={<span className="chip">{formatDurationShort(plan.predictedJourneyMin ?? 0)}</span>}
            />
            <Card className="px-4 py-1">
              {plan.stagePredictions.map((stage, index) => (
                <div key={stage.stageId} className={`flex items-center gap-3 py-3 ${index > 0 ? 'border-t hairline' : ''}`}>
                  <ModeIcon mode={stage.mode} size="sm" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-bold">{stage.label}</p>
                    <p className="muted mt-0.5 text-[10px]">
                      {stage.waitMinutes != null ? `${t('routes.wait')} ${formatDurationShort(stage.waitMinutes)}` : t('home.stageUnknown')}
                      {stage.rideMinutes != null ? ` · ${t('routes.ride')} ${formatDurationShort(stage.rideMinutes)}` : ''}
                      {stage.walkMinutes != null && stage.mode !== 'walking' ? ` · ${t('routes.walking')} ${formatDurationShort(stage.walkMinutes)}` : ''}
                    </p>
                  </div>
                  <span className={`shrink-0 text-xs font-extrabold tabular-nums ${stage.minutes == null ? 'muted' : ''}`}>
                    {stage.minutes != null ? formatDurationShort(stage.minutes) : t('home.stageUnknown')}
                  </span>
                </div>
              ))}
              {plan.unallocatedMin > 0.5 ? (
                <div className="flex items-center justify-between border-t py-3 hairline">
                  <span className="muted text-[11px]">{t('home.unallocated')}</span>
                  <span className="text-xs font-bold text-amber-400">{formatDurationShort(plan.unallocatedMin)}</span>
                </div>
              ) : null}
            </Card>
          </section>

          {comparison ? <WalkMicroCard comparison={comparison} t={t} onOpenRoutes={() => onNavigate('routes')} /> : null}

          {recommendations.length > 1 ? (
            <section className="mt-5">
              <SectionHeader title={t('home.alternativeRoute')} subtitle={t(`priority.${data.settings.routePriority}` as TranslationKey)} />
              <div className="space-y-2">
                {recommendations.slice(1, 4).map((recommendation) => (
                  <div key={recommendation.route.id} className="w-full rounded-2xl border p-3.5 hairline" style={{ background: 'color-mix(in srgb, var(--surface-solid) 74%, transparent)' }}>
                    <div className="flex items-center justify-between gap-2">
                      <p className="min-w-0 truncate text-xs font-bold">{recommendation.route.name}</p>
                      <span className="shrink-0 text-sm font-extrabold text-[color:var(--accent)]">{formatDurationShort(recommendation.predictionMin)}</span>
                    </div>
                    <p className="muted mt-1 line-clamp-2 text-[10px] leading-relaxed">{recommendation.reasons[0]}</p>
                    <div className="mt-2 flex gap-1.5 text-[9px]">
                      <span className="chip !py-0.5">{recommendation.transfers} {t('common.stages')}</span>
                      <span className="chip !py-0.5">{formatDurationShort(recommendation.walkingMin)} {t('routes.walking')}</span>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ) : null}
        </>
      )}

      {lectures.length > 0 ? (
        <section className="mt-5">
          <SectionHeader
            title={t('home.todaysSchedule')}
            action={<button className="muted text-[11px] font-semibold" onClick={() => onNavigate('schedule')}>{t('common.viewAll')}</button>}
          />
          <Card className="px-4 py-1">
            {lectures.map((lecture, index) => (
              <div key={lecture.lectureId} className={`flex gap-3 py-3 ${index > 0 ? 'border-t hairline' : ''}`}>
                <div className="flex w-12 shrink-0 flex-col items-center rounded-xl bg-electric-500/8 py-1.5 text-[color:var(--accent)]">
                  <span className="text-[10px] font-extrabold numeric">{formatClock(lecture.startTime, data.settings.timeFormat)}</span>
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-bold">{lecture.subject}</p>
                  <p className="muted mt-0.5 flex items-center gap-1 truncate text-[10px]">
                    <MapPin size={10} /> {lecture.location || '—'} · {formatClock(lecture.endTime, data.settings.timeFormat)}
                  </p>
                </div>
                {plan.lecture?.lectureId === lecture.lectureId ? <Badge tone="accent">{t('home.firstLecture')}</Badge> : null}
              </div>
            ))}
          </Card>
        </section>
      ) : null}

      {lastJourney ? (
        <section className="mt-5">
          <SectionHeader
            title={t('home.lastJourney')}
            action={
              <button className="muted flex items-center gap-0.5 text-[11px] font-semibold" onClick={() => onNavigate('history')}>
                {t('common.viewAll')} <ChevronRight size={13} className="rtl-flip" />
              </button>
            }
          />
          <button className="glass-card w-full p-4 text-start" onClick={() => onNavigate('history')}>
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold">{lastJourney.routeName}</span>
              <LastStatus journey={lastJourney} t={t} />
            </div>
            <div className="mt-2.5 grid grid-cols-4 gap-1 text-center">
              <MiniStat label={t('history.actual')} value={formatDurationShort(lastJourney.actualDurationMin ?? 0)} />
              <MiniStat label={t('history.predicted')} value={formatDurationShort(lastJourney.predictedDurationMin)} />
              <MiniStat label={t('history.error')} value={`${lastJourney.predictionErrorMin! > 0 ? '+' : ''}${Math.round(lastJourney.predictionErrorMin ?? 0)}m`} />
              <MiniStat label={t('history.recommended')} value={lastJourney.recommendedDeparture ? formatClock(lastJourney.recommendedDeparture, data.settings.timeFormat) : '—'} />
            </div>
          </button>
          {accuracy ? (
            <div className="mt-2 flex items-center justify-between rounded-2xl border px-3.5 py-2.5 hairline">
              <span className="muted flex items-center gap-1.5 text-[11px]"><BarChart3 size={13} /> {t('home.predictionAccuracy')}</span>
              <span className="text-[11px] font-bold">±{formatDurationShort(accuracy.mae)} · {accuracy.count}</span>
            </div>
          ) : null}
        </section>
      ) : null}

      {tomorrowPlan && tomorrowPlan.isUniversityDay && tomorrowPlan.date !== today ? (
        <section className="mt-5">
          <SectionHeader title={t('home.nextPlan')} subtitle={formatDateLong(tomorrowPlan.date, language)} />
          <NextPlanCard plan={tomorrowPlan} dateLabel={formatDateLong(tomorrowPlan.date, language)} t={t} language={language} />
          <Button className="mt-2 w-full" variant="secondary" onClick={onOpenInsights}>
            <Sparkles size={15} /> {t('analytics.insights')}
          </Button>
        </section>
      ) : null}

      {plan.isUniversityDay && plan.reasons.length ? (
        <section className="mt-5">
          <details className="glass-card group px-4 py-3">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-xs font-bold">
              <span className="flex items-center gap-1.5"><Sparkles size={14} className="text-[color:var(--accent)]" /> {t('home.why')}</span>
              <ChevronRight size={14} className="muted transition group-open:rotate-90 rtl-flip" />
            </summary>
            <ul className="mt-3 space-y-2 border-t pt-3 hairline">
              {plan.reasons.map((reason, index) => (
                <li key={index} className="flex gap-2 text-[11px] leading-relaxed muted">
                  <CheckCircle2 size={13} className="mt-0.5 shrink-0 text-teal-400" />
                  {reason}
                </li>
              ))}
            </ul>
          </details>
        </section>
      ) : null}

      {backupDue ? (
        <section className="mt-5">
          <button onClick={onOpenBackup} className="flex w-full items-center gap-3 rounded-2xl border border-amber-400/25 bg-amber-400/8 p-3.5 text-start">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-400/10 text-amber-400"><ShieldCheck size={17} /></span>
            <span className="min-w-0 flex-1">
              <span className="block text-[11px] font-bold text-amber-300">{t('backup.reminder')}</span>
              <span className="muted mt-0.5 block text-[10px]">{t('backup.reminderBody')}</span>
            </span>
            <ChevronRight size={15} className="muted rtl-flip" />
          </button>
        </section>
      ) : null}

      <section className="mt-5">
        <button onClick={onOpenBackup} className="flex w-full items-center justify-between gap-2 rounded-2xl border p-3.5 text-start hairline">
          <span className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-400/10 text-amber-400"><ShieldCheck size={17} /></span>
            <span>
              <span className="block text-[11px] font-bold">{t('home.savedOnDevice')}</span>
              <span className="muted mt-0.5 block text-[10px]">{t('backup.subtitle')}</span>
            </span>
          </span>
          <ChevronRight size={15} className="muted rtl-flip" />
        </button>
      </section>

      <p className="muted mt-5 pb-2 text-center text-[9px] leading-relaxed">{t('home.weatherNote')}</p>
    </div>
  );
}

function RouteGlyph() {
  return <span className="text-[10px]">•••</span>;
}

function HeroStat({ label, value, icon: Icon }: { label: string; value: string; icon: typeof CalendarClock }) {
  return (
    <div>
      <p className="flex items-center gap-1 text-[9px] font-semibold uppercase tracking-wide text-slate-400">
        <Icon size={10} /> {label}
      </p>
      <p className="mt-1 text-sm font-extrabold text-white">{value}</p>
    </div>
  );
}

function MiniStat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="muted text-[8px] font-semibold uppercase tracking-wide">{label}</p>
      <p className="mt-0.5 text-[11px] font-bold">{value}</p>
    </div>
  );
}

function LastStatus({ journey, t }: { journey: JourneyWithStages; t: (key: TranslationKey) => string }) {
  const tone = journey.arrivalStatus === 'late' ? 'danger' : journey.arrivalStatus === 'unknown' ? 'neutral' : 'teal';
  return (
    <Badge tone={tone as 'teal'}>
      {t(`status.${journey.arrivalStatus}` as TranslationKey)}
    </Badge>
  );
}

function WalkMicroCard({
  comparison,
  t,
  onOpenRoutes,
}: {
  comparison: WalkingMicrobusComparison;
  t: (key: TranslationKey, vars?: Record<string, string | number>) => string;
  onOpenRoutes: () => void;
}) {
  const microFaster = comparison.faster === 'microbus';
  return (
    <section className="mt-5">
      <SectionHeader title={t('home.walkVsMicro')} action={<Badge tone={comparison.confidence === 'high' ? 'teal' : 'accent'}>{t(`confidence.${comparison.confidence}` as TranslationKey)}</Badge>} />
      <Card className="p-4">
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
          <div className={`rounded-2xl border p-3 text-center ${!microFaster ? 'border-teal-400/30 bg-teal-400/8' : 'hairline'}`}>
            <Footprints size={18} className="mx-auto text-amber-400" />
            <p className="muted mt-1.5 text-[9px] font-bold uppercase">{t('mode.walking')}</p>
            <p className="mt-0.5 text-lg font-extrabold numeric">{Math.round(comparison.walkingMin)}<span className="text-[9px]"> {t('common.minuteShort')}</span></p>
          </div>
          <span className="chip text-[9px]">vs</span>
          <div className={`rounded-2xl border p-3 text-center ${microFaster ? 'border-teal-400/30 bg-teal-400/8' : 'hairline'}`}>
            <BusFront size={18} className="mx-auto text-orange-400" />
            <p className="muted mt-1.5 text-[9px] font-bold uppercase">{t('mode.microbus')}</p>
            <p className="mt-0.5 text-lg font-extrabold numeric">{Math.round(comparison.microbusTotalMin)}<span className="text-[9px]"> {t('common.minuteShort')}</span></p>
          </div>
        </div>
        <p className="muted mt-3 text-[11px] leading-relaxed">{comparison.reason}</p>
        <div className="mt-2 flex flex-wrap gap-1.5 text-[9px]">
          <span className="chip">{t('routes.wait')} {Math.round(comparison.microbusWaitMin)}m</span>
          <span className="chip">{t('routes.ride')} {Math.round(comparison.microbusRideMin)}m</span>
          <span className="chip">{t('routes.extraWalk')} {Math.round(comparison.microbusExtraWalkMin)}m</span>
        </div>
        <button className="muted mt-2 flex items-center gap-1 text-[10px] font-semibold" onClick={onOpenRoutes}>
          {t('home.walkReasoning')} <ChevronRight size={12} className="rtl-flip" />
        </button>
      </Card>
    </section>
  );
}

function NextPlanCard({
  plan,
  dateLabel,
  t,
  language,
}: {
  plan: DeparturePlan;
  dateLabel: string;
  t: (key: TranslationKey, vars?: Record<string, string | number>) => string;
  language: 'en' | 'ar';
}) {
  if (!plan.isUniversityDay || !plan.lecture) {
    return (
      <Card className="p-4">
        <p className="muted text-xs">{t('home.noRouteToday')}</p>
      </Card>
    );
  }
  return (
    <div className="overflow-hidden rounded-3xl border border-electric-400/20 bg-gradient-to-br from-electric-500/10 to-teal-400/5 p-4">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10px] font-bold uppercase tracking-wider text-[color:var(--accent)]">{dateLabel}</span>
        <Badge tone="accent">{t(`confidence.${plan.confidence}` as TranslationKey)}</Badge>
      </div>
      <p className="mt-2 text-sm font-extrabold">{plan.lecture.subject}</p>
      <p className="muted mt-0.5 text-[10px]">
        {formatClock(plan.lecture.startTime, '12')} · {plan.lecture.location}
      </p>
      <div className="mt-3 grid grid-cols-3 gap-2">
        <div className="rounded-xl bg-black/10 p-2 text-center">
          <p className="muted text-[8px] font-semibold uppercase">{t('home.recommendedWake')}</p>
          <p className="mt-0.5 text-xs font-bold">{plan.recommendedWake ? formatClock(plan.recommendedWake, '12') : '—'}</p>
        </div>
        <div className="rounded-xl bg-black/10 p-2 text-center">
          <p className="muted text-[8px] font-semibold uppercase">{t('home.recommendedDeparture')}</p>
          <p className="mt-0.5 text-xs font-bold text-[color:var(--accent)]">{plan.recommendedDeparture ? formatClock(plan.recommendedDeparture, '12') : '—'}</p>
        </div>
        <div className="rounded-xl bg-black/10 p-2 text-center">
          <p className="muted text-[8px] font-semibold uppercase">{t('home.predictedJourney')}</p>
          <p className="mt-0.5 text-xs font-bold">{plan.predictedJourneyMin != null ? formatDurationShort(plan.predictedJourneyMin) : '—'}</p>
        </div>
      </div>
      {plan.route ? (
        <p className="muted mt-2 flex items-center gap-1 truncate text-[10px]">
          <RouteGlyph /> {plan.route.name}
        </p>
      ) : null}
    </div>
  );
}

function HomeSkeleton() {
  return (
    <div className="app-shell pt-[calc(20px+env(safe-area-inset-top))]">
      <div className="flex items-center justify-between">
        <Skeleton className="h-10 w-48" />
        <Skeleton className="h-9 w-9" />
      </div>
      <Skeleton className="mt-5 h-[390px] w-full !rounded-[30px]" />
      <div className="mt-5 space-y-2">
        <Skeleton className="h-5 w-36" />
        <Skeleton className="h-40 w-full !rounded-3xl" />
      </div>
      <div className="mt-5 space-y-2">
        <Skeleton className="h-5 w-40" />
        <Skeleton className="h-56 w-full !rounded-3xl" />
      </div>
    </div>
  );
}
