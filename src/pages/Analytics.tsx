import { useMemo } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  Bike,
  BusFront,
  CalendarDays,
  Clock3,
  Coins,
  Footprints,
  Gauge,
  LineChart as LineChartIcon,
  Route as RouteIcon,
  Sparkles,
  Target,
  TrainFront,
  TramFront,
  TrendingDown,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useAppData } from '@/hooks/useAppData';
import { WEEKDAY_ORDER } from '@/lib/constants';
import {
  completedSamples,
  groupStageAverages,
  routeReliability,
  waitAverageByMode,
} from '@/lib/learning';
import {
  formatClock,
  formatDurationShort,
  formatMinutesDuration,
  timeFromMinutes,
  weekdayName,
} from '@/lib/time';
import { Badge, Card, EmptyState, InfoCallout, PageTitle, SectionHeader, Stat } from '@/components/ui';
import { ModeIcon } from '@/components/ModeIcon';
import type { TranslationKey } from '@/i18n';

const CHART_COLORS = ['#5ea8ff', '#2dd4bf', '#fbbf24', '#fb923c', '#a78bfa', '#f472b6'];

export function AnalyticsPage() {
  const { data, t, language } = useAppData();

  const analytics = useMemo(() => {
    if (!data) return null;
    const completed = data.journeys.filter(
      (journey) => journey.status === 'completed' && Number.isFinite(journey.actualDurationMin ?? NaN),
    );
    const samples = completedSamples(data.journeys);
    const total = completed.length;
    const avgDuration = total
      ? completed.reduce((sum, journey) => sum + (journey.actualDurationMin ?? 0), 0) / total
      : null;
    const avgCost = total ? completed.reduce((sum, journey) => sum + journey.costEGP, 0) / total : null;
    const onTime = completed.filter(
      (journey) => journey.arrivalStatus === 'early' || journey.arrivalStatus === 'on_time',
    ).length;
    const onTimeRate = total ? onTime / total : null;
    const errors = completed
      .map((journey) => journey.predictionErrorMin)
      .filter((value): value is number => typeof value === 'number');
    const mae = errors.length ? errors.reduce((sum, value) => sum + Math.abs(value), 0) / errors.length : null;
    const byWeekday = WEEKDAY_ORDER.map((weekday) => {
      const group = completed.filter((journey) => journey.weekday === weekday);
      return {
        weekday,
        label: language === 'ar' ? ['أحد', 'اثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة', 'سبت'][weekday] : ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][weekday],
        average: group.length
          ? group.reduce((sum, journey) => sum + (journey.actualDurationMin ?? 0), 0) / group.length
          : 0,
        count: group.length,
      };
    }).filter((row) => row.count > 0);
    const scatter = completed.map((journey) => {
      const date = new Date(journey.actualDeparture);
      const time = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(date);
      const [h, m] = time.split(':').map(Number);
      return {
        minute: h * 60 + m,
        duration: journey.actualDurationMin,
        date: journey.date,
      };
    });
    const routeGroups = data.routes.map((route) => {
      const group = completed.filter((journey) => journey.routeId === route.id);
      const timeAvg = group.length ? group.reduce((sum, journey) => sum + (journey.actualDurationMin ?? 0), 0) / group.length : null;
      return {
        route,
        count: group.length,
        average: timeAvg,
        reliability: routeReliability(samples.filter((sample) => sample.routeId === route.id)),
      };
    });
    const fastest = [...routeGroups]
      .filter((group) => group.count >= 2 && group.average != null)
      .sort((a, b) => (a.average ?? 0) - (b.average ?? 0))[0] ?? null;
    const reliable = [...routeGroups]
      .filter((group) => group.count >= 2 && group.reliability != null)
      .sort((a, b) => (b.reliability ?? 0) - (a.reliability ?? 0))[0] ?? null;
    const last7 = completed.filter((journey) => Date.now() - new Date(journey.actualDeparture).getTime() <= 7 * 86400000);
    const previous7 = completed.filter((journey) => {
      const age = Date.now() - new Date(journey.actualDeparture).getTime();
      return age > 7 * 86400000 && age <= 14 * 86400000;
    });
    const thisWeek = last7.length
      ? last7.reduce((sum, journey) => sum + (journey.actualDurationMin ?? 0), 0) / last7.length
      : null;
    const previousWeek = previous7.length
      ? previous7.reduce((sum, journey) => sum + (journey.actualDurationMin ?? 0), 0) / previous7.length
      : null;
    const last30 = completed.filter((journey) => Date.now() - new Date(journey.actualDeparture).getTime() <= 30 * 86400000);
    const monthAverage = last30.length
      ? last30.reduce((sum, journey) => sum + (journey.actualDurationMin ?? 0), 0) / last30.length
      : null;
    const recentErrors = completed.slice(0, 5).map((journey) => Math.abs(journey.predictionErrorMin ?? 0));
    const priorErrors = completed.slice(5, 10).map((journey) => Math.abs(journey.predictionErrorMin ?? 0));
    const recentMae = recentErrors.length ? recentErrors.reduce((a, b) => a + b, 0) / recentErrors.length : null;
    const priorMae = priorErrors.length ? priorErrors.reduce((a, b) => a + b, 0) / priorErrors.length : null;
    const errorTrend = recentMae != null && priorMae != null ? priorMae - recentMae : null;
    const waits = {
      uber: waitAverageByMode(data.journeys, 'uber_scooter'),
      monorail: waitAverageByMode(data.journeys, 'monorail'),
      metro: waitAverageByMode(data.journeys, 'metro'),
      microbus: waitAverageByMode(data.journeys, 'microbus'),
    };
    const stageAverages = groupStageAverages(data.journeys);
    const errorSeries = [...completed]
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(-15)
      .map((journey, index) => ({
        index: index + 1,
        error: Math.abs(journey.predictionErrorMin ?? 0),
        date: journey.date.slice(5),
      }));
    const recentCompleted = [...completed]
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 30);
    const departureBuckets = new Map<number, { total: number; count: number; durations: number[] }>();
    for (const journey of recentCompleted) {
      const date = new Date(journey.actualDeparture);
      const time = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(date);
      const [h, m] = time.split(':').map(Number);
      const minute = h * 60 + m;
      const bucket = Math.floor(minute / 30) * 30;
      const current = departureBuckets.get(bucket) ?? { total: 0, count: 0, durations: [] };
      current.total += journey.actualDurationMin ?? 0;
      current.count += 1;
      current.durations.push(journey.actualDurationMin ?? 0);
      departureBuckets.set(bucket, current);
    }
    const departureData = [...departureBuckets.entries()]
      .map(([minute, value]) => ({
        minute,
        label: formatClock(timeFromMinutes(minute), data.settings.timeFormat),
        average: value.total / value.count,
        count: value.count,
      }))
      .sort((a, b) => a.minute - b.minute);
    const waitBuckets = new Map<number, { totalWait: number; count: number }>();
    for (const journey of recentCompleted) {
      const targetWait = journey.stages
        .filter((stage) => stage.mode === 'metro' || stage.mode === 'monorail')
        .reduce((sum, stage) => {
          const wait = stage.timestamps.enteredAt && stage.timestamps.boardedAt
            ? (new Date(stage.timestamps.boardedAt).getTime() - new Date(stage.timestamps.enteredAt).getTime()) / 60000
            : null;
          return sum + (wait ?? 0);
        }, 0);
      if (!targetWait) continue;
      const date = new Date(journey.actualDeparture);
      const time = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(date);
      const [h, m] = time.split(':').map(Number);
      const bucket = Math.floor((h * 60 + m) / 30) * 30;
      const current = waitBuckets.get(bucket) ?? { totalWait: 0, count: 0 };
      current.totalWait += targetWait;
      current.count += 1;
      waitBuckets.set(bucket, current);
    }
    const waitByTime = [...waitBuckets.entries()]
      .map(([minute, value]) => ({ minute, average: value.totalWait / value.count, count: value.count }))
      .filter((row) => row.count >= 2)
      .sort((a, b) => a.minute - b.minute);
    const waitWindowInsight =
      waitByTime.length >= 2
        ? (() => {
            const target = waitByTime.reduce((best, row) => (row.average > best.average ? row : best), waitByTime[0]);
            const baseline = waitByTime.reduce((sum, row) => sum + row.average, 0) / waitByTime.length;
            if (target.average - baseline < 2) return null;
            return {
              from: timeFromMinutes(target.minute),
              to: timeFromMinutes(target.minute + 30),
              minutes: target.average - baseline,
            };
          })()
        : null;
    const microbusWaits = data.journeys
      .flatMap((journey) => journey.stages)
      .filter((stage) => stage.mode === 'microbus' && stage.timestamps.waitStartedAt && stage.timestamps.boardedAt)
      .map((stage) => (new Date(stage.timestamps.boardedAt!).getTime() - new Date(stage.timestamps.waitStartedAt!).getTime()) / 60000);
    const microbusLate = data.journeys.filter((journey) => journey.stages.at(-1)?.mode === 'microbus' && journey.arrivalStatus === 'late').length;
    const walkingLate = data.journeys.filter((journey) => journey.stages.at(-1)?.mode === 'walking' && journey.arrivalStatus === 'late').length;
    const walkJourneys = data.journeys.filter((journey) => journey.stages.at(-1)?.mode === 'walking').length;
    const microJourneys = data.journeys.filter((journey) => journey.stages.at(-1)?.mode === 'microbus').length;
    const walkReliable =
      microbusWaits.length >= 2 &&
      Math.max(...microbusWaits) > 10 &&
      walkJourneys >= 2 &&
      microJourneys >= 2 &&
      (microbusLate > walkingLate || walkingLate === 0);
    return {
      completed,
      total,
      avgDuration,
      avgCost,
      onTimeRate,
      mae,
      byWeekday,
      scatter,
      fastest,
      reliable,
      thisWeek,
      previousWeek,
      monthAverage,
      errorTrend,
      recentMae,
      waits,
      stageAverages,
      errorSeries,
      departureData,
      waitWindowInsight,
      walkReliable,
      microbusWaitSamples: microbusWaits.length,
      hasEnough: total >= 3,
    };
  }, [data, language]);

  if (!data || !analytics) return null;
  const hasData = analytics.total > 0;

  return (
    <div className="app-shell">
      <PageTitle
        title={t('analytics.title')}
        subtitle={t('analytics.subtitle')}
        action={<span className="chip">{analytics.total} {t('analytics.count').toLowerCase()}</span>}
      />

      {!hasData ? (
        <Card>
          <EmptyState
            icon={<BarChart3 size={25} />}
            title={t('analytics.notEnough')}
            body={t('analytics.insightEmpty')}
          />
        </Card>
      ) : (
        <>
          <section className="grid grid-cols-2 gap-2">
            <Stat label={t('analytics.avgDuration')} value={analytics.avgDuration != null ? formatDurationShort(analytics.avgDuration) : '—'} sub={t('analytics.sampleSize', { count: analytics.total })} accent />
            <Stat label={t('analytics.onTime')} value={analytics.onTimeRate != null ? `${Math.round(analytics.onTimeRate * 100)}%` : '—'} sub={t('analytics.allConfidence')} />
            <Stat label={t('analytics.accuracy')} value={analytics.mae != null ? `±${analytics.mae.toFixed(1)}m` : '—'} sub={t('analytics.metricsNote')} />
            <Stat label={t('analytics.avgCost')} value={analytics.avgCost != null ? `${analytics.avgCost.toFixed(0)} ${t('common.egp')}` : '—'} sub={`${analytics.total} ${t('analytics.count').toLowerCase()}`} />
          </section>

          {analytics.byWeekday.length > 0 ? (
            <section className="mt-6">
              <SectionHeader title={t('analytics.byWeekday')} subtitle={t('analytics.average')} />
              <Card className="p-3">
                <div className="h-[190px]" dir="ltr">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={analytics.byWeekday} margin={{ top: 10, right: 8, left: -20, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(143,166,194,.12)" vertical={false} />
                      <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#8fa6c2' }} axisLine={false} tickLine={false} />
                      <YAxis tick={{ fontSize: 10, fill: '#8fa6c2' }} axisLine={false} tickLine={false} unit="m" />
                      <Tooltip
                        cursor={{ fill: 'rgba(94,168,255,.07)' }}
                        contentStyle={{ background: '#0d1b2e', border: '1px solid rgba(148,180,220,.18)', borderRadius: 12, fontSize: 11, color: '#f1f6ff' }}
                        formatter={(value: number) => [formatDurationShort(value), t('analytics.average')]}
                      />
                      <Bar dataKey="average" radius={[8, 8, 3, 3]} isAnimationActive={!data.settings.dataSaver && !data.settings.reduceMotion}>
                        {analytics.byWeekday.map((row, index) => (
                          <Cell key={row.weekday} fill={CHART_COLORS[index % CHART_COLORS.length]} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </Card>
            </section>
          ) : null}

          <section className="mt-6 grid grid-cols-2 gap-2">
            <RouteHighlight
              icon={<Gauge size={18} />}
              label={t('analytics.fastestRoute')}
              value={analytics.fastest?.route.name ?? t('analytics.notEnough')}
              sub={analytics.fastest?.average != null ? `${formatDurationShort(analytics.fastest.average)} · ${analytics.fastest.count}` : ''}
              tone="teal"
            />
            <RouteHighlight
              icon={<Target size={18} />}
              label={t('analytics.reliableRoute')}
              value={analytics.reliable?.route.name ?? t('analytics.notEnough')}
              sub={analytics.reliable?.reliability != null ? `${Math.round(analytics.reliable.reliability * 100)}%` : ''}
              tone="accent"
            />
          </section>

          <section className="mt-6">
            <SectionHeader title={t('analytics.byDeparture')} subtitle={t('analytics.average')} />
            <Card className="p-3">
              <div className="h-[190px]" dir="ltr">
                <ResponsiveContainer width="100%" height="100%">
                  <ScatterChart margin={{ top: 10, right: 12, left: -20, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(143,166,194,.12)" />
                    <XAxis
                      type="number"
                      dataKey="minute"
                      name="Departure"
                      domain={['dataMin - 15', 'dataMax + 15']}
                      tick={{ fontSize: 10, fill: '#8fa6c2' }}
                      tickFormatter={(value: number) => formatClock(timeFromMinutes(value), data.settings.timeFormat)}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis type="number" dataKey="duration" name="Duration" unit="m" tick={{ fontSize: 10, fill: '#8fa6c2' }} axisLine={false} tickLine={false} />
                    <Tooltip
                      cursor={{ strokeDasharray: '3 3' }}
                      contentStyle={{ background: '#0d1b2e', border: '1px solid rgba(148,180,220,.18)', borderRadius: 12, fontSize: 11, color: '#f1f6ff' }}
                      formatter={(value: number, name: string) => [name === 'Duration' ? formatDurationShort(value) : formatClock(timeFromMinutes(value), data.settings.timeFormat), name]}
                    />
                    <Scatter data={analytics.scatter} fill="#5ea8ff" isAnimationActive={!data.settings.dataSaver && !data.settings.reduceMotion} />
                  </ScatterChart>
                </ResponsiveContainer>
              </div>
            </Card>
          </section>

          <section className="mt-6">
            <SectionHeader title={t('analytics.weekly')} subtitle={t('analytics.monthly')} />
            <Card className="space-y-3 p-4">
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-2xl border p-3 hairline">
                  <p className="muted text-[10px] font-semibold uppercase">{t('analytics.weekly')}</p>
                  <p className="mt-1 text-lg font-extrabold">{analytics.thisWeek != null ? formatDurationShort(analytics.thisWeek) : '—'}</p>
                  <p className="muted mt-0.5 text-[9px]">{t('analytics.daysAverage7')}</p>
                </div>
                <div className="rounded-2xl border p-3 hairline">
                  <p className="muted text-[10px] font-semibold uppercase">{t('analytics.monthly')}</p>
                  <p className="mt-1 text-lg font-extrabold">{analytics.monthAverage != null ? formatDurationShort(analytics.monthAverage) : '—'}</p>
                  <p className="muted mt-0.5 text-[9px]">{t('analytics.daysAverage30')}</p>
                </div>
              </div>
              {analytics.previousWeek != null && analytics.thisWeek != null ? (
                <div className="flex items-center justify-between rounded-xl bg-teal-400/8 px-3 py-2 text-[11px]">
                  <span className="muted flex items-center gap-1.5"><TrendingDown size={13} /> {t('analytics.weekChange')}</span>
                  <span className={`font-bold ${analytics.thisWeek <= analytics.previousWeek ? 'text-teal-400' : 'text-amber-400'}`}>
                    {analytics.thisWeek <= analytics.previousWeek ? '−' : '+'}{formatDurationShort(Math.abs(analytics.thisWeek - analytics.previousWeek))}
                  </span>
                </div>
              ) : null}
            </Card>
          </section>

          <section className="mt-6">
            <SectionHeader title={t('analytics.waits')} subtitle={t('routes.wait')} />
            <div className="grid grid-cols-2 gap-2">
              <WaitTile icon={Bike} label={t('analytics.uberWait')} stats={analytics.waits.uber} />
              <WaitTile icon={TramFront} label={t('analytics.monorailWait')} stats={analytics.waits.monorail} />
              <WaitTile icon={TrainFront} label={t('analytics.metroWait')} stats={analytics.waits.metro} />
              <WaitTile icon={BusFront} label={t('analytics.microbusWait')} stats={analytics.waits.microbus} />
            </div>
          </section>

          <section className="mt-6">
            <SectionHeader title={t('analytics.delaySources')} subtitle={t('analytics.average')} />
            <Card className="p-4">
              <div className="space-y-2">
                {[
                  { mode: 'uber_scooter' as const, label: t('analytics.uberWait'), stats: analytics.waits.uber },
                  { mode: 'monorail' as const, label: t('analytics.monorailWait'), stats: analytics.waits.monorail },
                  { mode: 'metro' as const, label: t('analytics.metroWait'), stats: analytics.waits.metro },
                  { mode: 'microbus' as const, label: t('analytics.microbusWait'), stats: analytics.waits.microbus },
                ]
                  .filter((row) => row.stats.count >= 2 && row.stats.average != null)
                  .sort((a, b) => (b.stats.average ?? 0) - (a.stats.average ?? 0))
                  .slice(0, 3)
                  .map((row) => (
                    <div key={row.mode} className="flex items-center gap-2.5">
                      <ModeIcon mode={row.mode} size="sm" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[11px] font-semibold">{row.label}</p>
                        <p className="muted text-[9px]">{t('analytics.sampleSize', { count: row.stats.count })}</p>
                      </div>
                      <span className="text-xs font-extrabold">{formatDurationShort(row.stats.average ?? 0)}</span>
                    </div>
                  ))}
                {!(
                  analytics.waits.uber.count >= 2 ||
                  analytics.waits.monorail.count >= 2 ||
                  analytics.waits.metro.count >= 2 ||
                  analytics.waits.microbus.count >= 2
                ) ? (
                  <p className="muted py-2 text-center text-xs">{t('analytics.notEnough')}</p>
                ) : null}
              </div>
            </Card>
          </section>

          {analytics.stageAverages.length > 0 ? (
            <section className="mt-6">
              <SectionHeader title={t('analytics.stageBreakdown')} />
              <Card className="p-4">
                <div className="space-y-2">
                  {analytics.stageAverages
                    .sort((a, b) => b.average - a.average)
                    .map((stage) => {
                      const max = Math.max(...analytics.stageAverages.map((item) => item.average));
                      return (
                        <div key={stage.mode} className="flex items-center gap-2">
                          <ModeIcon mode={stage.mode} size="sm" />
                          <span className="w-20 shrink-0 truncate text-[10px] font-semibold">{t(`mode.${stage.mode}` as TranslationKey)}</span>
                          <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-500/15">
                            <div
                              className="h-full rounded-full"
                              style={{ width: `${Math.max(4, (stage.average / max) * 100)}%`, background: CHART_COLORS[stage.mode.length % CHART_COLORS.length] }}
                            />
                          </div>
                          <span className="w-12 shrink-0 text-end text-[10px] font-bold">{Math.round(stage.average)}m</span>
                          <span className="muted w-6 shrink-0 text-end text-[9px]">{stage.count}</span>
                        </div>
                      );
                    })}
                </div>
              </Card>
            </section>
          ) : null}

          {analytics.errorSeries.length >= 3 ? (
            <section className="mt-6">
              <SectionHeader
                title={t('analytics.improvement')}
                action={
                  analytics.errorTrend != null ? (
                    <Badge tone={analytics.errorTrend >= 0 ? 'teal' : 'warning'}>
                      {analytics.errorTrend >= 0 ? <ArrowDownRight size={11} /> : <ArrowUpRight size={11} />}
                      {Math.abs(analytics.errorTrend).toFixed(1)}m
                    </Badge>
                  ) : null
                }
              />
              <Card className="p-3">
                <div className="h-[160px]" dir="ltr">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={analytics.errorSeries} margin={{ top: 8, right: 10, left: -25, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(143,166,194,.12)" vertical={false} />
                      <XAxis dataKey="date" tick={{ fontSize: 9, fill: '#8fa6c2' }} axisLine={false} tickLine={false} />
                      <YAxis tick={{ fontSize: 9, fill: '#8fa6c2' }} axisLine={false} tickLine={false} unit="m" />
                      <Tooltip contentStyle={{ background: '#0d1b2e', border: '1px solid rgba(148,180,220,.18)', borderRadius: 12, fontSize: 11, color: '#f1f6ff' }} formatter={(value: number) => [`±${formatDurationShort(value)}`, t('analytics.accuracy')]} />
                      <Line type="monotone" dataKey="error" stroke="#2dd4bf" strokeWidth={2.5} dot={{ r: 2.5, fill: '#2dd4bf' }} isAnimationActive={!data.settings.dataSaver && !data.settings.reduceMotion} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </Card>
            </section>
          ) : null}

          <section className="mt-6 scroll-mt-4" id="ai-insights">
            <SectionHeader
              title={t('analytics.insights')}
              action={
                <button
                  className="muted flex items-center gap-1 text-[11px] font-semibold"
                  onClick={() => document.getElementById('ai-insights')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                >
                  <Sparkles size={12} /> AI
                </button>
              }
            />
            <InsightList analytics={analytics} t={t} language={language} />
          </section>

          <div className="mt-4">
            <InfoCallout>{t('analytics.metricsNote')}</InfoCallout>
          </div>
        </>
      )}
    </div>
  );
}

function RouteHighlight({
  icon,
  label,
  value,
  sub,
  tone,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  sub: string;
  tone: 'teal' | 'accent';
}) {
  return (
    <div className={`rounded-2xl border p-3 ${tone === 'teal' ? 'border-teal-400/20 bg-teal-400/5' : 'border-electric-400/20 bg-electric-500/5'}`}>
      <span className={tone === 'teal' ? 'text-teal-400' : 'text-[color:var(--accent)]'}>{icon}</span>
      <p className="muted mt-1.5 text-[9px] font-semibold uppercase tracking-wide">{label}</p>
      <p className="mt-1 line-clamp-2 text-xs font-extrabold">{value}</p>
      <p className="muted mt-0.5 text-[9px]">{sub}</p>
    </div>
  );
}

function WaitTile({
  icon: Icon,
  label,
  stats,
}: {
  icon: typeof Bike;
  label: string;
  stats: { average: number | null; count: number };
}) {
  return (
    <div className="rounded-2xl border p-3 hairline">
      <div className="flex items-center justify-between">
        <Icon size={16} className="text-[color:var(--accent)]" />
        <span className="muted text-[9px]">{stats.count}</span>
      </div>
      <p className="muted mt-1.5 text-[9px] font-semibold uppercase tracking-wide">{label}</p>
      <p className="mt-0.5 text-base font-extrabold">{stats.average != null ? formatDurationShort(stats.average) : '—'}</p>
    </div>
  );
}

function InsightList({
  analytics,
  t,
  language,
}: {
  analytics: NonNullable<ReturnType<typeof useAnalyticsType>>;
  t: (key: TranslationKey, vars?: Record<string, string | number>) => string;
  language: 'en' | 'ar';
}) {
  const insights: { icon: React.ReactNode; text: string; tone: 'teal' | 'amber' | 'accent' }[] = [];
  const weekdayRows = [...analytics.byWeekday].filter((row) => row.count >= 2).sort((a, b) => b.average - a.average);
  if (weekdayRows.length >= 2 && weekdayRows[0].average - weekdayRows[weekdayRows.length - 1].average >= 6) {
    insights.push({
      icon: <CalendarDays size={15} />,
      tone: 'accent',
      text: t('analytics.weekdayLonger', {
        a: weekdayName(weekdayRows[0].weekday, language),
        b: weekdayName(weekdayRows[weekdayRows.length - 1].weekday, language),
        minutes: Math.round(weekdayRows[0].average - weekdayRows[weekdayRows.length - 1].average),
      }),
    });
  }
  if (analytics.waitWindowInsight) {
    insights.push({
      icon: <Clock3 size={15} />,
      tone: 'amber',
      text: t('analytics.waitTimeWindow', {
        from: formatClock(analytics.waitWindowInsight.from, '12'),
        to: formatClock(analytics.waitWindowInsight.to, '12'),
        minutes: Math.round(analytics.waitWindowInsight.minutes),
      }),
    });
  }
  if (analytics.errorTrend != null && Math.abs(analytics.errorTrend) >= 0.8) {
    insights.push({
      icon: analytics.errorTrend >= 0 ? <TrendingUp size={15} /> : <TrendingDown size={15} />,
      tone: analytics.errorTrend >= 0 ? 'teal' : 'amber',
      text:
        analytics.errorTrend >= 0
          ? t('analytics.errorImproving', { minutes: Math.abs(analytics.errorTrend).toFixed(1) })
          : t('analytics.errorWorsening', { minutes: Math.abs(analytics.errorTrend).toFixed(1) }),
    });
  }
  if (analytics.walkReliable) {
    insights.push({
      icon: <Footprints size={15} />,
      tone: 'teal',
      text: t('analytics.walkReliable', { minutes: 10 }),
    });
  }
  if (analytics.waits.uber.average != null && analytics.waits.uber.count >= 2) {
    insights.push({
      icon: <Bike size={15} />,
      tone: 'accent',
      text: t('analytics.uberWaitInsight', { minutes: Math.round(analytics.waits.uber.average) }),
    });
  }
  if (!insights.length) {
    return (
      <Card className="p-5 text-center">
        <Sparkles size={20} className="mx-auto text-[color:var(--accent)]" />
        <p className="mt-2 text-xs font-bold">{t('analytics.insightEmpty')}</p>
        <p className="muted mt-1 text-[11px]">{t('analytics.metricsNote')}</p>
      </Card>
    );
  }
  return (
    <div className="space-y-2">
      {insights.map((insight, index) => (
        <div key={index} className="flex gap-2.5 rounded-2xl border p-3.5 hairline" style={{ background: 'color-mix(in srgb, var(--surface-solid) 66%, transparent)' }}>
          <span className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${insight.tone === 'teal' ? 'bg-teal-400/10 text-teal-400' : insight.tone === 'amber' ? 'bg-amber-400/10 text-amber-400' : 'bg-electric-500/10 text-[color:var(--accent)]'}`}>
            {insight.icon}
          </span>
          <p className="text-[11px] leading-relaxed">{insight.text}</p>
        </div>
      ))}
    </div>
  );
}

// A narrow helper used only to give InsightList an accurate structural type.
function useAnalyticsType() {
  return {
    byWeekday: [] as { weekday: import('@/types').Weekday; label: string; average: number; count: number }[],
    waitWindowInsight: null as { from: string; to: string; minutes: number } | null,
    errorTrend: null as number | null,
    walkReliable: false,
    waits: {
      uber: { average: null as number | null, count: 0 },
      monorail: { average: null as number | null, count: 0 },
      metro: { average: null as number | null, count: 0 },
      microbus: { average: null as number | null, count: 0 },
    },
  };
}
