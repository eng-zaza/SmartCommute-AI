import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock3,
  Edit3,
  Footprints,
  Gauge,
  MapPin,
  Pencil,
  Play,
  RotateCcw,
  Route as RouteIcon,
  ShieldCheck,
  SkipForward,
  Sparkles,
  Timer,
  Trash2,
  TrendingDown,
  TrendingUp,
  Undo2,
  XCircle,
} from 'lucide-react';
import type { JourneyStageRecord, JourneyWithStages, RouteStage, StageTimestamps, TimestampKey, TransportMode } from '@/types';
import { useAppData } from '@/hooks/useAppData';
import {
  allStagesDone,
  calculateArrivalStatus,
  liveProjection,
  newestStageTimestamp,
  nextActionLabel,
  nextStageAction,
  stageActions,
  stageHasAnyTimestamp,
  stageIsComplete,
} from '@/lib/tracker';
import { promoteRouteStagesToJourney } from '@/lib/journey';
import { cancelJourney, completeJourney, persistActiveStages } from '@/lib/journey';
import { PredictionEngine } from '@/lib/prediction';
import { formatClock, formatDurationShort, formatInstantTime, getZonedParts, zonedDateTimeToISO } from '@/lib/time';
import { deriveStageActual } from '@/lib/learning';
import { routeCost } from '@/lib/routes';
import { getDb } from '@/db/database';
import { saveJourney } from '@/db/repository';
import { showLocalNotification, notificationsSupported } from '@/lib/notifications';
import {
  Badge,
  Button,
  ConfirmDialog,
  EmptyState,
  FieldError,
  InfoCallout,
  Sheet,
  toast,
} from '@/components/ui';
import { ModeIcon } from '@/components/ModeIcon';
import { TimestampEditor } from '@/components/TimestampEditor';
import type { TranslationKey } from '@/i18n';

export function TrackerPage({ onClose }: { onClose: () => void }) {
  const { data, activeJourney, refresh, t, language } = useAppData();
  const [now, setNow] = useState(Date.now());
  const [busy, setBusy] = useState(false);
  const [completedStats, setCompletedStats] = useState<{ duration: number; arrival: string } | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [confirmEarly, setConfirmEarly] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [routeOpen, setRouteOpen] = useState(false);
  const [pendingRouteId, setPendingRouteId] = useState<string | null>(null);
  const [timestampError, setTimestampError] = useState('');
  const notifiedRef = useRef('');

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 5000);
    return () => window.clearInterval(timer);
  }, []);

  const journey = activeJourney;
  const projection = useMemo(
    () => (journey ? liveProjection(journey, now) : null),
    [journey, now],
  );
  const next = useMemo(() => (journey ? nextStageAction(journey.stages) : null), [journey]);
  const done = useMemo(() => (journey ? allStagesDone(journey.stages) : false), [journey]);
  const hasProgress = useMemo(
    () => (journey ? journey.stages.some((stage) => stageHasAnyTimestamp(stage) && !stage.skipped) : false),
    [journey],
  );
  const engine = useMemo(
    () =>
      data && journey
        ? new PredictionEngine({ routes: data.routes, journeys: data.journeys, settings: data.settings })
        : null,
    [data, journey],
  );
  const comparison = useMemo(() => {
    if (!engine || !journey) return null;
    const time = formatInstantTime(new Date(now).toISOString(), '24');
    return engine.compareWalkingAndMicrobus(journey.date, time);
  }, [engine, journey, now]);
  const activeRecommendation = useMemo(() => {
    if (!engine || !journey?.targetArrival) return null;
    const [h, m] = journey.targetArrival.split(':').map(Number);
    const list = engine.recommendRoutes(journey.date, h * 60 + m, {
      priority: data?.settings.routePriority,
    });
    return list.find((item) => item.route.id !== journey.routeId) ?? null;
  }, [engine, journey, data?.settings.routePriority]);
  const recordedDelays = useMemo(() => {
    if (!journey) return [];
    return journey.stages
      .filter((stage) => !stage.skipped && stage.plannedDurationMin != null)
      .map((stage) => {
        const actual = deriveStageActual(stage);
        if (!actual || actual.total <= (stage.plannedDurationMin ?? 0) + 2) return null;
        return { stage, actual: actual.total, planned: stage.plannedDurationMin ?? 0 };
      })
      .filter((value): value is { stage: JourneyStageRecord; actual: number; planned: number } => Boolean(value))
      .sort((a, b) => b.actual - b.planned - (a.actual - a.planned))
      .slice(0, 2);
  }, [journey]);

  useEffect(() => {
    if (!journey || !projection || !data || !notificationsSupported()) return;
    if (!data.settings.notificationsEnabled || Notification.permission !== 'granted') return;
    if (projection.status !== 'late' && projection.status !== 'delay_risk') return;
    const key = `${journey.id}:${projection.status}`;
    if (notifiedRef.current === key) return;
    notifiedRef.current = key;
    void showLocalNotification(
      t('notifications.delayTitle'),
      t('notifications.bodyDelay', {
        time: formatInstantTime(projection.predictedArrivalISO, data.settings.timeFormat),
      }),
      'journey-delay',
    );
  }, [journey, projection, data, t]);

  if (!data) return null;

  if (completedStats) {
    return (
      <div className="app-shell flex min-h-[85dvh] flex-col justify-center">
        <div className="glass-card overflow-hidden p-6 text-center animate-fade-up">
          <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-teal-400/12 text-teal-400">
            <CheckCircle2 size={40} />
          </div>
          <h1 className="mt-4 text-xl font-extrabold">{t('tracker.completedTitle')}</h1>
          <p className="muted mt-2 text-sm leading-relaxed">{t('tracker.completedBody')}</p>
          <div className="mt-4 grid grid-cols-2 gap-2">
            <div className="rounded-2xl border p-3 hairline">
              <p className="muted text-[9px] font-semibold uppercase">{t('history.actual')}</p>
              <p className="mt-1 text-lg font-extrabold">{formatDurationShort(completedStats.duration)}</p>
            </div>
            <div className="rounded-2xl border p-3 hairline">
              <p className="muted text-[9px] font-semibold uppercase">{t('history.actualArrival')}</p>
              <p className="mt-1 text-lg font-extrabold">{formatInstantTime(completedStats.arrival, data.settings.timeFormat)}</p>
            </div>
          </div>
          <Button className="mt-5 w-full" onClick={onClose}>{t('tracker.backHome')}</Button>
        </div>
      </div>
    );
  }

  if (!journey) {
    return (
      <div className="app-shell">
        <TrackerHeader onClose={onClose} title={t('tracker.title')} />
        <div className="glass-card mt-6">
          <EmptyState
            icon={<RouteIcon size={25} />}
            title={t('history.noJourneys')}
            body={t('home.tapStart')}
            action={<Button onClick={onClose}>{t('tracker.backHome')}</Button>}
          />
        </div>
      </div>
    );
  }

  if (!projection) return null;

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    try {
      await action();
      await refresh();
    } catch (error) {
      toast(error instanceof Error ? error.message : t('common.error'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const recordNext = async () => {
    if (!next) return;
    const timestamp = new Date().toISOString();
    const updatedStages = journey.stages.map((stage) =>
      stage.id === next.stage.id
        ? { ...stage, timestamps: { ...stage.timestamps, [next.action.timestampKey]: timestamp } }
        : stage,
    );
    await run(async () => {
      await persistActiveStages(journey, updatedStages);
      toast(t('common.saved'));
    });
  };

  const undo = async () => {
    const newest = newestStageTimestamp(journey.stages);
    if (!newest) return;
    const updatedStages = journey.stages.map((stage) => {
      if (stage.id !== newest.stage.id) return stage;
      const timestamps = { ...stage.timestamps };
      delete timestamps[newest.key];
      return { ...stage, timestamps };
    });
    await run(async () => {
      await persistActiveStages(journey, updatedStages);
      toast(t('common.saved'));
    });
  };

  const skip = async (stageId: string) => {
    const updated = journey.stages.map((stage) => (stage.id === stageId ? { ...stage, skipped: true } : stage));
    await run(async () => {
      await persistActiveStages(journey, updated);
      toast(t('common.saved'));
    });
  };

  const submitComplete = async () => {
    const end = journey.stages
      .map((stage) => stage.timestamps.endedAt ?? stage.timestamps.exitedAt ?? stage.timestamps.waitEndedAt)
      .filter((value): value is string => Boolean(value))
      .sort()
      .at(-1);
    const arrival = end ?? new Date().toISOString();
    const duration = Math.max(
      1,
      Math.round((new Date(arrival).getTime() - new Date(journey.actualDeparture).getTime()) / 60000),
    );
    await run(async () => {
      await completeJourney(journey, journey.stages);
      setCompletedStats({ duration, arrival });
    });
  };

  const submitCancel = async () => {
    await run(async () => {
      await cancelJourney(journey, journey.stages);
      setConfirmCancel(false);
      onClose();
    });
  };

  const routeSwitch = async (routeId: string) => {
    const route = data.routes.find((item) => item.id === routeId);
    if (!route) return;
    if (hasProgress) {
      setPendingRouteId(routeId);
      setRouteOpen(false);
      return;
    }
    await applyRouteSwitch(routeId);
  };

  const applyRouteSwitch = async (routeId: string) => {
    const route = data.routes.find((item) => item.id === routeId);
    if (!route) return;
    const currentTime = formatInstantTime(new Date().toISOString(), '24');
    const prediction = engine?.predictRouteAt(route, journey.date, currentTime);
    const newStages = promoteRouteStagesToJourney(journey, route, prediction?.stagePredictions ?? []);
    const recordedSummary = journey.stages
      .filter((stage) => stageHasAnyTimestamp(stage))
      .map((stage) => `${stage.label}: ${Object.entries(stage.timestamps).filter(([, value]) => value).length} events`)
      .join('; ');
    const updatedJourney = {
      ...journey,
      routeId: route.id,
      routeName: route.name,
      routeStagesSnapshot: route.stages,
      stagePredictionsSnapshot: prediction?.stagePredictions,
      notes: [
        journey.notes,
        `Route changed from ${journey.routeName} to ${route.name}.${recordedSummary ? ` Prior recorded stages â€” ${recordedSummary}.` : ''}`,
      ].filter(Boolean).join('\n'),
      costEGP: routeCost(route),
      updatedAt: new Date().toISOString(),
    };
    await run(async () => {
      await saveJourney(updatedJourney, newStages, null, getDb());
      setRouteOpen(false);
      setPendingRouteId(null);
      toast(t('common.saved'));
    });
  };

  const statusLabel =
    projection.status === 'ahead'
      ? t('tracker.ahead')
      : projection.status === 'late'
        ? t('tracker.late')
        : projection.status === 'delay_risk'
          ? t('tracker.delayRisk')
          : t('tracker.onSchedule');
  const statusTone =
    projection.status === 'late' ? 'danger' : projection.status === 'delay_risk' ? 'warning' : projection.status === 'ahead' ? 'teal' : 'accent';
  const actionLabel = next ? nextActionLabel(next.stage, next.action, t, (mode) => t(`mode.${mode}` as TranslationKey)) : '';
  const progress = journey.stages.length
    ? journey.stages.filter((stage) => stage.skipped || stageIsComplete(stage)).length / journey.stages.length
    : 0;
  const targetISO = journey.targetArrival ? zonedDateTimeToISO(journey.date, journey.targetArrival) : null;
  const targetDeltaMin = targetISO
    ? Math.round((projection.predictedArrivalMs - new Date(targetISO).getTime()) / 60000)
    : null;
  const lateRisk = targetDeltaMin != null && targetDeltaMin > 0;

  return (
    <div className="app-shell">
      <TrackerHeader onClose={onClose} title={t('tracker.title')} />

      <div className="mt-4 animate-fade-up">
        <div className={`relative overflow-hidden rounded-[28px] border p-5 ${lateRisk ? 'border-amber-400/30 bg-amber-400/5' : 'border-teal-400/25 bg-teal-400/5'}`}>
          <div className="flex items-center justify-between gap-2">
            <Badge tone={statusTone as 'teal'}>
              {lateRisk ? <AlertTriangle size={11} /> : <Check size={11} />}
              {statusLabel}
            </Badge>
            <span className="muted flex items-center gap-1 text-[10px]">
              <Timer size={12} /> {t('tracker.activeSince', { time: formatInstantTime(journey.actualDeparture, data.settings.timeFormat) })}
            </span>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-3">
            <div>
              <p className="muted text-[9px] font-semibold uppercase tracking-wide">{t('tracker.arrival')}</p>
              <p className="mt-1 text-[26px] font-black leading-none tabular-nums">
                {formatInstantTime(projection.predictedArrivalISO, data.settings.timeFormat)}
              </p>
              {targetISO ? (
                <p className="muted mt-1.5 flex items-center gap-1 text-[10px]">
                  <TargetGlyph /> {formatInstantTime(targetISO, data.settings.timeFormat)} Â· {t('home.targetArrival')}
                </p>
              ) : null}
            </div>
            <div className="border-s ps-3 hairline">
              <p className="muted text-[9px] font-semibold uppercase tracking-wide">{t('tracker.remaining')}</p>
              <p className="mt-1 text-[26px] font-black leading-none tabular-nums">{formatDurationShort(projection.remainingMin)}</p>
              <p className={`mt-1.5 flex items-center gap-1 text-[10px] font-semibold ${lateRisk ? 'text-amber-400' : 'text-teal-400'}`}>
                {lateRisk ? <TrendingUp size={11} /> : <TrendingDown size={11} />}
                {targetDeltaMin == null
                  ? t('tracker.onSchedule')
                  : targetDeltaMin > 0
                    ? t('tracker.afterTarget', { minutes: targetDeltaMin })
                    : t('tracker.vsTarget', { minutes: Math.abs(targetDeltaMin) })}
              </p>
            </div>
          </div>
          <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-white/10">
            <div className="h-full rounded-full transition-all duration-500" style={{ width: `${Math.max(3, progress * 100)}%`, background: 'linear-gradient(90deg,#2f8cff,#2dd4bf)' }} />
          </div>
          <div className="mt-2 flex items-center justify-between text-[10px]">
            <span className="muted">{t('tracker.elapsed')}: {formatDurationShort(projection.elapsedMin)}</span>
            <span className="muted">{projection.remainingStageCount} {t('common.stages') === 'Stages' ? 'stages left' : ''}</span>
          </div>
        </div>

        {lateRisk ? (
          <div className="mt-3">
            <InfoCallout tone="warning">
              <span className="flex gap-2"><ShieldCheck size={15} className="shrink-0" /> {t('tracker.latenessCaution')}</span>
            </InfoCallout>
          </div>
        ) : null}

        {recordedDelays.length ? (
          <div className="mt-3 rounded-2xl border border-amber-400/20 bg-amber-400/5 p-3.5">
            <p className="flex items-center gap-1.5 text-[11px] font-bold text-amber-300"><TrendingUp size={13} /> {t('tracker.delayCauseTitle')}</p>
            <div className="mt-1.5 space-y-1">
              {recordedDelays.map(({ stage, actual, planned }) => (
                <p key={stage.id} className="muted text-[10px] leading-relaxed">
                  {t('tracker.delayCause', {
                    stage: stage.label,
                    actual: formatDurationShort(actual),
                    planned: formatDurationShort(planned),
                  })}
                </p>
              ))}
            </div>
          </div>
        ) : null}

        {!done && next ? (
          <div className="sticky top-2 z-20 mt-4">
            <div className="glass-card border-electric-400/25 p-3 shadow-glow">
              <div className="flex items-center gap-2">
                <ModeIcon mode={next.stage.mode} />
                <div className="min-w-0 flex-1">
                  <p className="muted text-[9px] font-bold uppercase tracking-wider">{t('tracker.next')} Â· {next.index + 1}/{journey.stages.length}</p>
                  <p className="truncate text-xs font-bold">{next.stage.label}</p>
                </div>
              </div>
              <button
                onClick={() => void recordNext()}
                disabled={busy}
                className="mt-2.5 flex min-h-[58px] w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-electric-500 to-teal-500 text-[15px] font-extrabold text-midnight-950 shadow-lg transition active:scale-[0.99] disabled:opacity-60"
              >
                {busy ? <span className="h-5 w-5 animate-spin rounded-full border-2 border-midnight-900/30 border-t-midnight-900" /> : <Play size={18} fill="currentColor" />}
                {actionLabel}
              </button>
              <div className="mt-2 grid grid-cols-3 gap-1.5">
                <button className="btn-ghost !min-h-[36px] !rounded-xl !px-1 text-[10px]" onClick={() => void undo()} disabled={!hasProgress || busy}>
                  <Undo2 size={13} /> {t('tracker.undo')}
                </button>
                <button className="btn-ghost !min-h-[36px] !rounded-xl !px-1 text-[10px]" onClick={() => setEditOpen(true)}>
                  <Edit3 size={13} /> {t('tracker.editTimes')}
                </button>
                <button className="btn-ghost !min-h-[36px] !rounded-xl !px-1 text-[10px]" onClick={() => void skip(next.stage.id)} disabled={busy}>
                  <SkipForward size={13} /> {t('tracker.skipStage')}
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="mt-4 rounded-3xl border border-teal-400/25 bg-teal-400/8 p-4 text-center">
            <CheckCircle2 size={26} className="mx-auto text-teal-400" />
            <p className="mt-1.5 text-sm font-bold">{t('tracker.allDone')}</p>
          </div>
        )}

        {done ? (
          <Button className="mt-3 w-full !min-h-[56px]" onClick={() => void submitComplete()} loading={busy}>
            <CheckCircle2 size={18} /> {t('tracker.arrivedComplete')}
          </Button>
        ) : (
          <button className="btn-ghost mt-2 w-full !min-h-[36px] !text-[10px]" onClick={() => setConfirmEarly(true)} disabled={busy}>
            <MapPin size={13} /> {t('tracker.finishEarly')}
          </button>
        )}

        <div className="mt-3 flex gap-2">
          <Button variant="secondary" className="flex-1" onClick={() => setRouteOpen(true)}>
            <RouteIcon size={15} /> {t('tracker.changeRoute')}
          </Button>
          <Button variant="danger" className="flex-1" onClick={() => setConfirmCancel(true)}>
            <XCircle size={15} /> {t('tracker.cancel')}
          </Button>
        </div>

        <div className="mt-5">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="section-title">{t('routes.stages')}</h2>
            <span className="chip">{journey.routeName}</span>
          </div>
          <ol className="space-y-2">
            {journey.stages.map((stage, index) => {
              const actual = deriveStageActual(stage);
              const complete = stageIsComplete(stage);
              const current = next?.stage.id === stage.id;
              return (
                <li key={stage.id} className={`rounded-2xl border p-3 transition ${current ? 'border-electric-400/40 bg-electric-500/5' : 'hairline'} ${stage.skipped ? 'opacity-45' : ''}`}>
                  <div className="flex items-center gap-2.5">
                    <ModeIcon mode={stage.mode} size="sm" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="muted text-[9px] font-bold">{index + 1}</span>
                        <p className="truncate text-xs font-bold">{stage.label}</p>
                      </div>
                      <p className="muted mt-0.5 text-[10px]">
                        {stage.skipped
                          ? t('history.markSkipped')
                          : complete
                            ? `${actual ? formatDurationShort(actual.total) : 'â€”'} Â· ${stage.timestamps.endedAt || stage.timestamps.exitedAt || stage.timestamps.waitEndedAt ? formatInstantTime(stage.timestamps.endedAt ?? stage.timestamps.exitedAt ?? stage.timestamps.waitEndedAt!, data.settings.timeFormat) : ''}`
                            : current
                              ? t('tracker.currentStage')
                              : t('tracker.next')}
                      </p>
                    </div>
                    {complete ? (
                      <CheckCircle2 size={17} className="text-teal-400" />
                    ) : (
                      <button className="icon-button !h-8 !w-8" onClick={() => setEditOpen(true)} aria-label={t('tracker.editTimes')}>
                        <Pencil size={13} />
                      </button>
                    )}
                  </div>
                  {stageHasAnyTimestamp(stage) && !stage.skipped ? (
                    <div className="mt-2 flex flex-wrap gap-1">
                      {stageActions(stage.mode).map((action) => {
                        const value = stage.timestamps[action.timestampKey];
                        return (
                          <span key={action.timestampKey} className={`chip !py-0.5 !text-[9px] ${value ? '!text-teal-400 !border-teal-400/25 !bg-teal-400/8' : 'opacity-40'}`}>
                            {value ? formatInstantTime(value, data.settings.timeFormat) : action.kind}
                          </span>
                        );
                      })}
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ol>
        </div>

        {comparison ? (
          <div className="mt-4 rounded-2xl border p-3.5 hairline">
            <p className="flex items-center gap-1.5 text-[11px] font-bold"><Sparkles size={13} className="text-[color:var(--accent)]" /> {t('home.walkVsMicro')}</p>
            <p className="muted mt-1 text-[10px] leading-relaxed">{comparison.reason}</p>
          </div>
        ) : null}

        {activeRecommendation ? (
          <div className="mt-3 rounded-2xl border border-electric-400/20 bg-electric-500/5 p-3.5">
            <div className="flex items-center justify-between gap-2">
              <p className="flex items-center gap-1.5 text-[11px] font-bold"><RouteIcon size={13} className="text-[color:var(--accent)]" /> {t('tracker.altRoute')}</p>
              <span className="chip-accent chip">{formatDurationShort(activeRecommendation.predictionMin)}</span>
            </div>
            <p className="mt-1.5 text-xs font-bold">{activeRecommendation.route.name}</p>
            <p className="muted mt-0.5 text-[10px] leading-relaxed">{activeRecommendation.reasons[0]}</p>
          </div>
        ) : null}

        <div className="mt-4">
          <InfoCallout>{t('tracker.safety')}</InfoCallout>
        </div>
      </div>

      <TimestampEditor
        open={editOpen}
        onClose={() => setEditOpen(false)}
        journey={journey}
        onSave={async (stages) => {
          await run(async () => {
            await persistActiveStages(journey, stages);
            setEditOpen(false);
            toast(t('tracker.timestampUpdated'));
          });
        }}
        t={t}
      />

      <Sheet
        open={routeOpen}
        onClose={() => setRouteOpen(false)}
        title={t('tracker.changeRoute')}
      >
        <div className="space-y-2 pb-2">
          {data.routes.map((route) => (
            <button
              key={route.id}
              onClick={() => void routeSwitch(route.id)}
              className={`flex w-full items-center gap-3 rounded-2xl border p-3 text-start ${route.id === journey.routeId ? 'border-electric-400/40 bg-electric-500/8' : 'hairline'}`}
            >
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-electric-500/10 text-[color:var(--accent)]"><RouteIcon size={17} /></span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-xs font-bold">{route.name}</span>
                <span className="muted block truncate text-[10px]">{route.stages.map((stage) => t(`mode.${stage.mode}` as TranslationKey)).join(' â†’ ')}</span>
              </span>
              {route.id === journey.routeId ? <Check size={16} className="text-teal-400" /> : <ChevronRight size={15} className="muted rtl-flip" />}
            </button>
          ))}
        </div>
      </Sheet>

      <ConfirmDialog
        open={confirmCancel}
        title={t('tracker.cancel')}
        body={t('tracker.cancelConfirm')}
        confirmLabel={t('tracker.cancel')}
        cancelLabel={t('common.back')}
        danger
        onConfirm={() => void submitCancel()}
        onCancel={() => setConfirmCancel(false)}
      />

      <ConfirmDialog
        open={confirmEarly}
        title={t('tracker.finishEarly')}
        body={t('tracker.finishEarlyConfirm')}
        confirmLabel={t('tracker.finish')}
        cancelLabel={t('common.back')}
        onConfirm={() => {
          setConfirmEarly(false);
          void submitComplete();
        }}
        onCancel={() => setConfirmEarly(false)}
      />

      <ConfirmDialog
        open={Boolean(pendingRouteId)}
        title={t('tracker.changeRoute')}
        body={t('tracker.routeChangeConfirm')}
        confirmLabel={t('common.confirm')}
        cancelLabel={t('common.cancel')}
        onConfirm={() => {
          if (pendingRouteId) void applyRouteSwitch(pendingRouteId);
        }}
        onCancel={() => setPendingRouteId(null)}
      />
    </div>
  );
}

function TrackerHeader({ onClose, title }: { onClose: () => void; title: string }) {
  return (
    <header className="flex items-center gap-2 pt-[calc(16px+env(safe-area-inset-top))]">
      <button className="icon-button" onClick={onClose} aria-label="Back">
        <ArrowLeft size={19} className="rtl-flip" />
      </button>
      <h1 className="text-lg font-extrabold tracking-tight">{title}</h1>
    </header>
  );
}

function TargetGlyph() {
  return <span className="inline-block h-2 w-2 rounded-full border border-teal-400" />;
}

