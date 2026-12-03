import { useMemo, useState } from 'react';
import {
  CalendarDays,
  ChevronDown,
  ChevronRight,
  Clock3,
  Download,
  Filter,
  MapPin,
  Pencil,
  Plus,
  Search,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import type { JourneyWithStages, Weekday } from '@/types';
import { useAppData } from '@/hooks/useAppData';
import { WEEKDAY_ORDER } from '@/lib/constants';
import {
  formatClock,
  formatDateLong,
  formatDurationShort,
  formatInstantTime,
  todayKey,
  weekdayOfDateKey,
  weekdayName,
} from '@/lib/time';
import { deriveStageActual } from '@/lib/learning';
import { addManualJourney, updateCompletedJourney, updateCompletedJourneyStages } from '@/lib/journey';
import { deleteJourney } from '@/db/repository';
import { downloadText, journeysToCSV } from '@/lib/backup';
import {
  Badge,
  Button,
  ConfirmDialog,
  EmptyState,
  FieldError,
  InfoCallout,
  PageTitle,
  Sheet,
  Skeleton,
  toast,
} from '@/components/ui';
import { ModeIcon } from '@/components/ModeIcon';
import { TimestampEditor } from '@/components/TimestampEditor';
import type { Translator, TranslationKey } from '@/i18n';

export function HistoryPage() {
  const { data, refresh, t, language } = useAppData();
  const [search, setSearch] = useState('');
  const [weekday, setWeekday] = useState<Weekday | 'all'>('all');
  const [routeId, setRouteId] = useState('all');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [details, setDetails] = useState<JourneyWithStages | null>(null);
  const [manualOpen, setManualOpen] = useState(false);
  const [editing, setEditing] = useState<JourneyWithStages | null>(null);
  const [deleting, setDeleting] = useState<JourneyWithStages | null>(null);

  if (!data) return null;

  const journeys = useMemo(() => {
    const term = search.trim().toLowerCase();
    return data.journeys
      .filter((journey) => journey.status === 'completed' || journey.status === 'cancelled')
      .filter((journey) => (weekday === 'all' ? true : journey.weekday === weekday))
      .filter((journey) => (routeId === 'all' ? true : journey.routeId === routeId))
      .filter((journey) => (from ? journey.date >= from : true))
      .filter((journey) => (to ? journey.date <= to : true))
      .filter((journey) =>
        term
          ? [journey.routeName, journey.lectureSubject, journey.notes, journey.date]
              .filter(Boolean)
              .some((value) => String(value).toLowerCase().includes(term))
          : true,
      )
      .sort((a, b) => b.date.localeCompare(a.date) || b.actualDeparture.localeCompare(a.actualDeparture));
  }, [data.journeys, search, weekday, routeId, from, to]);

  const exportCsv = () => {
    if (!journeys.length) {
      toast(t('backup.noJourneys'), 'error');
      return;
    }
    downloadText(`smartcommute-journeys-${todayKey()}.csv`, journeysToCSV(journeys), 'text/csv;charset=utf-8');
    toast(t('backup.exportSuccess'));
  };

  const confirmDelete = async () => {
    if (!deleting) return;
    await deleteJourney(deleting.id);
    setDeleting(null);
    setDetails(null);
    await refresh();
    toast(t('common.saved'));
  };

  const activeFilters = [weekday !== 'all', routeId !== 'all', Boolean(from), Boolean(to)].filter(Boolean).length;

  return (
    <div className="app-shell">
      <PageTitle
        title={t('history.title')}
        subtitle={t('history.subtitle')}
        action={
          <Button className="!min-h-[40px] !px-3" onClick={() => setManualOpen(true)}>
            <Plus size={15} /> {t('common.add')}
          </Button>
        }
      />

      <div className="flex gap-2">
        <label className="relative flex-1">
          <Search size={15} className="muted pointer-events-none absolute start-3 top-1/2 -translate-y-1/2" />
          <input
            className="input !ps-9"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={t('history.searchPlaceholder')}
            aria-label={t('common.search')}
          />
          {search ? (
            <button className="muted absolute end-2 top-1/2 -translate-y-1/2 p-1" onClick={() => setSearch('')} aria-label={t('common.clear')}>
              <X size={14} />
            </button>
          ) : null}
        </label>
        <button
          className={`icon-button relative ${activeFilters ? '!border-electric-400/40 !text-[color:var(--accent)]' : ''}`}
          onClick={() => setFiltersOpen((current) => !current)}
          aria-label={t('common.search')}
        >
          <SlidersHorizontal size={18} />
          {activeFilters ? <span className="absolute -end-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-electric-500 text-[9px] font-bold text-white">{activeFilters}</span> : null}
        </button>
        <button className="icon-button" onClick={exportCsv} aria-label={t('history.exportCsv')}>
          <Download size={17} />
        </button>
      </div>

      {filtersOpen ? (
        <div className="mt-2 grid grid-cols-2 gap-2 rounded-2xl border p-3 hairline animate-fade-up">
          <div>
            <label className="label">{t('history.filterWeekday')}</label>
            <select className="input !min-h-[40px]" value={weekday} onChange={(event) => setWeekday(event.target.value === 'all' ? 'all' : (Number(event.target.value) as Weekday))}>
              <option value="all">{t('common.all')}</option>
              {WEEKDAY_ORDER.map((day) => <option key={day} value={day}>{weekdayName(day, language)}</option>)}
            </select>
          </div>
          <div>
            <label className="label">{t('history.filterRoute')}</label>
            <select className="input !min-h-[40px]" value={routeId} onChange={(event) => setRouteId(event.target.value)}>
              <option value="all">{t('common.all')}</option>
              {data.routes.map((route) => <option key={route.id} value={route.id}>{route.name}</option>)}
            </select>
          </div>
          <div>
            <label className="label">{t('history.from')}</label>
            <input type="date" className="input !min-h-[40px] numeric" value={from} onChange={(event) => setFrom(event.target.value)} />
          </div>
          <div>
            <label className="label">{t('history.to')}</label>
            <input type="date" className="input !min-h-[40px] numeric" value={to} onChange={(event) => setTo(event.target.value)} />
          </div>
          <button
            className="btn-ghost col-span-2 !min-h-[34px] text-[11px]"
            onClick={() => { setWeekday('all'); setRouteId('all'); setFrom(''); setTo(''); }}
          >
            {t('common.clear')}
          </button>
        </div>
      ) : null}

      <div className="mt-3 flex items-center justify-between">
        <p className="muted text-[11px]">{t('history.showing', { shown: journeys.length, total: data.journeys.length })}</p>
        <span className="chip">{t('analytics.count')}: {journeys.length}</span>
      </div>

      {journeys.length === 0 ? (
        <div className="mt-3 glass-card">
          <EmptyState
            icon={<CalendarDays size={25} />}
            title={data.journeys.length ? t('history.noResults') : t('history.noJourneys')}
            body={t('history.noJourneysBody')}
            action={<Button onClick={() => setManualOpen(true)}><Plus size={15} /> {t('history.addManual')}</Button>}
          />
        </div>
      ) : (
        <div className="mt-3 space-y-2.5">
          {journeys.map((journey) => (
            <button
              key={journey.id}
              onClick={() => setDetails(journey)}
              className="glass-card w-full p-4 text-start transition active:scale-[0.995]"
            >
              <div className="flex items-start gap-3">
                <div className="flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-2xl border border-electric-400/20 bg-electric-500/8 text-[color:var(--accent)]">
                  <span className="text-[13px] font-extrabold leading-none">{journey.date.slice(8, 10)}</span>
                  <span className="mt-0.5 text-[8px] font-bold uppercase">{journey.date.slice(5, 7)}</span>
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <p className="truncate text-xs font-extrabold">{journey.routeName}</p>
                    <Badge tone={journey.arrivalStatus === 'late' ? 'danger' : journey.arrivalStatus === 'unknown' ? 'neutral' : 'teal'}>
                      {t(`status.${journey.arrivalStatus}` as TranslationKey)}
                    </Badge>
                    {journey.status === 'cancelled' ? <Badge tone="warning">{t('schedule.cancelled')}</Badge> : null}
                  </div>
                  <p className="muted mt-1 flex items-center gap-1 truncate text-[10px]">
                    <CalendarDays size={10} /> {formatDateLong(journey.date, language)}
                    {journey.lectureSubject ? ` · ${journey.lectureSubject}` : ''}
                  </p>
                  <div className="mt-2 grid grid-cols-4 gap-1 text-center">
                    <HistoryMetric label={t('history.actualDeparture')} value={formatInstantTime(journey.actualDeparture, data.settings.timeFormat)} />
                    <HistoryMetric label={t('history.actual')} value={formatDurationShort(journey.actualDurationMin ?? 0)} />
                    <HistoryMetric label={t('history.predicted')} value={formatDurationShort(journey.predictedDurationMin)} />
                    <HistoryMetric label={t('history.error')} value={`${(journey.predictionErrorMin ?? 0) > 0 ? '+' : ''}${Math.round(journey.predictionErrorMin ?? 0)}m`} warning={Math.abs(journey.predictionErrorMin ?? 0) > 10} />
                  </div>
                </div>
                <ChevronRight size={15} className="muted mt-1 shrink-0 rtl-flip" />
              </div>
            </button>
          ))}
        </div>
      )}

      {details ? (
        <JourneyDetailsSheet
          journey={details}
          onClose={() => setDetails(null)}
          onEdit={() => { setEditing(details); setDetails(null); }}
          onDelete={() => setDeleting(details)}
          t={t}
          language={language}
          timeFormat={data.settings.timeFormat}
        />
      ) : null}

      {manualOpen ? (
        <ManualJourneySheet
          open={manualOpen}
          onClose={() => setManualOpen(false)}
          onSaved={async () => { setManualOpen(false); await refresh(); toast(t('common.saved')); }}
          t={t}
          language={language}
        />
      ) : null}

      {editing ? (
        <EditJourneySheet
          journey={editing}
          open
          onClose={() => setEditing(null)}
          onSaved={async () => { setEditing(null); setDetails(null); await refresh(); toast(t('common.saved')); }}
          t={t}
        />
      ) : null}

      <ConfirmDialog
        open={Boolean(deleting)}
        title={t('common.delete')}
        body={t('history.deleteConfirm')}
        confirmLabel={t('common.delete')}
        cancelLabel={t('common.cancel')}
        danger
        onConfirm={() => void confirmDelete()}
        onCancel={() => setDeleting(null)}
      />
    </div>
  );
}

function HistoryMetric({ label, value, warning = false }: { label: string; value: string; warning?: boolean }) {
  return (
    <div>
      <p className="muted text-[8px] font-semibold uppercase tracking-wide">{label}</p>
      <p className={`mt-0.5 text-[10px] font-bold ${warning ? 'text-amber-400' : ''}`}>{value}</p>
    </div>
  );
}

function JourneyDetailsSheet({
  journey,
  onClose,
  onEdit,
  onDelete,
  t,
  language,
  timeFormat,
}: {
  journey: JourneyWithStages;
  onClose: () => void;
  onEdit: () => void;
  onDelete: () => void;
  t: (key: TranslationKey, vars?: Record<string, string | number>) => string;
  language: 'en' | 'ar';
  timeFormat: '12' | '24';
}) {
  const { refresh } = useAppData();
  const [stagesOpen, setStagesOpen] = useState(false);
  return (
    <Sheet
      open
      onClose={onClose}
      title={t('history.details')}
      full
      footer={
        <div className="grid grid-cols-2 gap-2">
          <Button variant="secondary" onClick={onEdit}><Pencil size={15} /> {t('common.edit')}</Button>
          <Button variant="danger" onClick={onDelete}><Trash2 size={15} /> {t('common.delete')}</Button>
        </div>
      }
    >
      <div className="space-y-4 pb-2">
        <div>
          <div className="flex items-center gap-2">
            <Badge tone={journey.arrivalStatus === 'late' ? 'danger' : 'teal'}>{t(`status.${journey.arrivalStatus}` as TranslationKey)}</Badge>
            <Badge tone="accent">{t(`confidence.${journey.confidence}` as TranslationKey)}</Badge>
            {journey.source === 'manual' ? <Badge>{t('history.manualTitle')}</Badge> : null}
          </div>
          <h2 className="mt-2 text-lg font-extrabold">{journey.routeName}</h2>
          <p className="muted mt-1 text-xs">{formatDateLong(journey.date, language)} · {weekdayName(journey.weekday, language)}</p>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Detail label={t('history.recommended')} value={journey.recommendedDeparture ?? '—'} />
          <Detail label={t('history.actualDeparture')} value={formatInstantTime(journey.actualDeparture, timeFormat)} />
          <Detail label={t('history.predicted')} value={formatDurationShort(journey.predictedDurationMin)} />
          <Detail label={t('history.actual')} value={formatDurationShort(journey.actualDurationMin ?? 0)} />
          <Detail label={t('history.error')} value={`${(journey.predictionErrorMin ?? 0) > 0 ? '+' : ''}${formatDurationShort(journey.predictionErrorMin ?? 0)}`} warning={Math.abs(journey.predictionErrorMin ?? 0) > 10} />
          <Detail label={t('history.delay')} value={formatDurationShort(journey.delayBufferMin)} />
          <Detail label={t('home.targetArrival')} value={journey.targetArrival ? formatClock(journey.targetArrival, timeFormat) : '—'} />
          <Detail label={t('history.arrivalStatusField')} value={t(`status.${journey.arrivalStatus}` as TranslationKey)} />
          <Detail label={t('history.cost')} value={`${journey.costEGP} ${t('common.egp')}`} />
          <Detail label={t('home.confidence')} value={t(`confidence.${journey.confidence}` as TranslationKey)} />
        </div>
        {journey.lectureSubject ? (
          <div className="rounded-2xl border p-3 hairline">
            <p className="muted text-[9px] font-semibold uppercase tracking-wide">{t('home.firstLecture')}</p>
            <p className="mt-1 text-sm font-bold">{journey.lectureSubject}</p>
            <p className="muted mt-0.5 text-[11px]">{journey.lectureStart ? formatClock(journey.lectureStart, timeFormat) : ''}</p>
          </div>
        ) : null}
        <div>
          <div className="mb-2 flex items-center justify-between gap-2">
            <p className="section-title">{t('history.stages')}</p>
            {journey.stages.length > 0 ? (
              <button className="muted flex items-center gap-1 text-[10px] font-semibold" onClick={() => setStagesOpen(true)}>
                <Pencil size={11} /> {t('tracker.editTimes')}
              </button>
            ) : null}
          </div>
          {journey.stages.length === 0 ? (
            <p className="muted rounded-2xl border border-dashed p-3 text-center text-xs hairline">{t('history.noStages')}</p>
          ) : (
            <ol className="space-y-2">
              {journey.stages.map((stage, index) => {
                const actual = deriveStageActual(stage);
                const start = actual?.startISO;
                const end = actual?.endISO;
                return (
                  <li key={stage.id} className={`rounded-2xl border p-3 hairline ${stage.skipped ? 'opacity-50' : ''}`}>
                    <div className="flex items-center gap-2.5">
                      <ModeIcon mode={stage.mode} size="sm" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-bold">{stage.label}</p>
                        <p className="muted mt-0.5 text-[10px]">
                          {start ? `${formatInstantTime(start, timeFormat)} → ${end ? formatInstantTime(end, timeFormat) : '…'}` : t('history.noStages')}
                          {stage.skipped ? ` · ${t('history.markSkipped')}` : ''}
                        </p>
                      </div>
                      <div className="text-end">
                        <p className="text-xs font-extrabold">{actual ? formatDurationShort(actual.total) : '—'}</p>
                        {actual?.wait != null ? <p className="muted text-[9px]">{t('routes.wait')} · {formatDurationShort(actual.wait)}</p> : null}
                      </div>
                    </div>
                    {index < journey.stages.length - 1 ? <span className="ms-5 mt-1 block h-2 w-px bg-[color:var(--border)]" /> : null}
                  </li>
                );
              })}
            </ol>
          )}
        </div>
        {journey.notes ? <InfoCallout>{journey.notes}</InfoCallout> : null}
      </div>
      <TimestampEditor
        open={stagesOpen}
        onClose={() => setStagesOpen(false)}
        journey={journey}
        t={t as Translator}
        onSave={async (stages) => {
          await updateCompletedJourneyStages(journey, stages);
          await refresh();
          setStagesOpen(false);
          toast(t('common.saved'));
          onClose();
        }}
      />
    </Sheet>
  );
}

function Detail({ label, value, warning = false }: { label: string; value: string; warning?: boolean }) {
  return (
    <div className="rounded-2xl border p-3 hairline">
      <p className="muted text-[9px] font-semibold uppercase tracking-wide">{label}</p>
      <p className={`mt-1 text-xs font-bold ${warning ? 'text-amber-400' : ''}`}>{value}</p>
    </div>
  );
}

function ManualJourneySheet({
  open,
  onClose,
  onSaved,
  t,
  language,
}: {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
  t: (key: TranslationKey, vars?: Record<string, string | number>) => string;
  language: 'en' | 'ar';
}) {
  const { data, refresh } = useAppData();
  const defaultRoute = data?.routes.find((route) => route.isPreferred) ?? data?.routes[0] ?? null;
  const [routeId, setRouteId] = useState(defaultRoute?.id ?? '');
  const [date, setDate] = useState(todayKey());
  const [lectureStart, setLectureStart] = useState('09:00');
  const [departure, setDeparture] = useState('07:30');
  const [arrival, setArrival] = useState('08:35');
  const [predicted, setPredicted] = useState('60');
  const [cost, setCost] = useState(defaultRoute ? String(defaultRoute.stages.reduce((sum, stage) => sum + (stage.costEGP ?? 0), 0)) : '0');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  if (!data) return null;

  const submit = async () => {
    setError('');
    const route = data.routes.find((item) => item.id === routeId);
    if (!route) { setError(t('routes.needStage')); return; }
    if (!departure || !arrival || !lectureStart) { setError(t('history.invalid')); return; }
    const predictedNumber = Number(predicted);
    if (!Number.isFinite(predictedNumber) || predictedNumber <= 0) { setError(t('history.invalid')); return; }
    setSaving(true);
    try {
      await addManualJourney({
        date,
        route,
        lectureStart,
        actualDeparture: departure,
        actualArrival: arrival,
        predictedDurationMin: predictedNumber,
        costEGP: Math.max(0, Number(cost) || 0),
        notes,
        arrivalBufferMin: data.settings.arrivalBufferMin,
      }, data.settings);
      await refresh();
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('history.invalid'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t('history.manualTitle')}
      footer={
        <div className="grid grid-cols-2 gap-2">
          <Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button>
          <Button onClick={() => void submit()} loading={saving}>{t('common.save')}</Button>
        </div>
      }
    >
      <div className="space-y-4 pb-2">
        <div>
          <label className="label" htmlFor="manual-route">{t('history.filterRoute')}</label>
          <select id="manual-route" className="input" value={routeId} onChange={(event) => setRouteId(event.target.value)}>
            {data.routes.map((route) => <option key={route.id} value={route.id}>{route.name}</option>)}
          </select>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label" htmlFor="manual-date">{t('history.date')}</label>
            <input id="manual-date" type="date" className="input numeric" value={date} max={todayKey()} onChange={(event) => setDate(event.target.value)} />
          </div>
          <div>
            <label className="label" htmlFor="manual-lecture">{t('history.lectureStart')}</label>
            <input id="manual-lecture" type="time" className="input numeric" value={lectureStart} onChange={(event) => setLectureStart(event.target.value)} />
          </div>
          <div>
            <label className="label" htmlFor="manual-departure">{t('history.actualDeparture')}</label>
            <input id="manual-departure" type="time" className="input numeric" value={departure} onChange={(event) => setDeparture(event.target.value)} />
          </div>
          <div>
            <label className="label" htmlFor="manual-arrival">{t('common.arrival')}</label>
            <input id="manual-arrival" type="time" className="input numeric" value={arrival} onChange={(event) => setArrival(event.target.value)} />
          </div>
          <div>
            <label className="label" htmlFor="manual-predicted">{t('history.predictedOverride')}</label>
            <input id="manual-predicted" type="number" min="1" className="input numeric" value={predicted} onChange={(event) => setPredicted(event.target.value)} />
          </div>
          <div>
            <label className="label" htmlFor="manual-cost">{t('history.cost')}</label>
            <input id="manual-cost" type="number" min="0" step="0.5" className="input numeric" value={cost} onChange={(event) => setCost(event.target.value)} />
          </div>
        </div>
        <div>
          <label className="label" htmlFor="manual-notes">{t('history.notes')}</label>
          <textarea id="manual-notes" className="input min-h-[80px]" value={notes} onChange={(event) => setNotes(event.target.value)} />
        </div>
        <FieldError>{error}</FieldError>
        <InfoCallout>{t('history.predictedErrorAuto')} {language === 'ar' ? 'لن تُنشأ أوقات مراحل وهمية.' : 'Stage timestamps are left untouched.'}</InfoCallout>
      </div>
    </Sheet>
  );
}

function EditJourneySheet({
  journey,
  open,
  onClose,
  onSaved,
  t,
}: {
  journey: JourneyWithStages;
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
  t: (key: TranslationKey, vars?: Record<string, string | number>) => string;
}) {
  const [date, setDate] = useState(journey.date);
  const [departure, setDeparture] = useState(formatInstantTime(journey.actualDeparture, '24'));
  const [arrival, setArrival] = useState(journey.actualArrival ? formatInstantTime(journey.actualArrival, '24') : '');
  const [predicted, setPredicted] = useState(String(journey.predictedDurationMin));
  const [cost, setCost] = useState(String(journey.costEGP));
  const [notes, setNotes] = useState(journey.notes ?? '');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    setError('');
    const predictedNumber = Number(predicted);
    if (!date || !departure || !arrival || !Number.isFinite(predictedNumber) || predictedNumber <= 0) {
      setError(t('history.invalid'));
      return;
    }
    setSaving(true);
    try {
      await updateCompletedJourney(journey, {
        date,
        actualDeparture: departure,
        actualArrival: arrival,
        predictedDurationMin: predictedNumber,
        costEGP: Math.max(0, Number(cost) || 0),
        notes: notes.trim() || undefined,
      });
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('history.invalid'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t('history.editJourney')}
      footer={
        <div className="grid grid-cols-2 gap-2">
          <Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button>
          <Button onClick={() => void submit()} loading={saving}>{t('common.save')}</Button>
        </div>
      }
    >
      <div className="space-y-4 pb-2">
        <div>
          <label className="label" htmlFor="edit-date">{t('history.date')}</label>
          <input id="edit-date" type="date" className="input numeric" value={date} onChange={(event) => setDate(event.target.value)} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label" htmlFor="edit-departure">{t('history.actualDeparture')}</label>
            <input id="edit-departure" type="time" className="input numeric" value={departure} onChange={(event) => setDeparture(event.target.value)} />
          </div>
          <div>
            <label className="label" htmlFor="edit-arrival">{t('common.arrival')}</label>
            <input id="edit-arrival" type="time" className="input numeric" value={arrival} onChange={(event) => setArrival(event.target.value)} />
          </div>
          <div>
            <label className="label" htmlFor="edit-predicted">{t('history.predictedOverride')}</label>
            <input id="edit-predicted" type="number" min="1" className="input numeric" value={predicted} onChange={(event) => setPredicted(event.target.value)} />
          </div>
          <div>
            <label className="label" htmlFor="edit-cost">{t('history.cost')}</label>
            <input id="edit-cost" type="number" min="0" step="0.5" className="input numeric" value={cost} onChange={(event) => setCost(event.target.value)} />
          </div>
        </div>
        <div>
          <label className="label" htmlFor="edit-notes">{t('history.notes')}</label>
          <textarea id="edit-notes" className="input min-h-[80px]" value={notes} onChange={(event) => setNotes(event.target.value)} />
        </div>
        <FieldError>{error}</FieldError>
        <InfoCallout>{t('history.deleteConfirm')}</InfoCallout>
      </div>
    </Sheet>
  );
}
