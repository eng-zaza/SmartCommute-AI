import { useMemo, useState } from 'react';
import {
  CalendarDays,
  CalendarPlus,
  CalendarX2,
  ChevronRight,
  Clock3,
  MapPin,
  Pencil,
  Plus,
  Route as RouteIcon,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type { OverrideAction, ScheduleEntry, ScheduleOverride, Weekday } from '@/types';
import { useAppData } from '@/hooks/useAppData';
import { WEEKDAY_ORDER } from '@/lib/constants';
import { deleteOverride, deleteScheduleEntry, saveOverride, saveScheduleEntry } from '@/db/repository';
import { formatClock, formatDateLong, todayKey, weekdayName } from '@/lib/time';
import { getLecturesForDate, scheduleForWeekday } from '@/lib/schedule';
import { uid } from '@/lib/id';
import {
  Badge,
  Button,
  ConfirmDialog,
  EmptyState,
  FieldError,
  InfoCallout,
  PageTitle,
  SectionHeader,
  Sheet,
  toast,
} from '@/components/ui';
import { ScheduleEntrySheet } from '@/components/ScheduleEntryForm';
import { WeekdayBadge } from '@/components/WeekdayBadge';

export function SchedulePage() {
  const { data, refresh, t, language } = useAppData();
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<ScheduleEntry | null>(null);
  const [deleteEntry, setDeleteEntry] = useState<ScheduleEntry | null>(null);
  const [overrideOpen, setOverrideOpen] = useState(false);
  const [overrideError, setOverrideError] = useState('');
  const [overrideDraft, setOverrideDraft] = useState<ScheduleOverride>({
    id: uid('override'),
    date: todayKey(),
    action: 'holiday',
    lectureId: '',
    notes: '',
  });
  if (!data) return null;

  const upcomingOverrides = useMemo(
    () =>
      [...data.overrides]
        .filter((override) => override.date >= todayKey())
        .sort((a, b) => a.date.localeCompare(b.date))
        .slice(0, 14),
    [data.overrides],
  );

  const lecturesForOverrideDate = useMemo(
    () =>
      data.schedules
        .filter((entry) => entry.weekday === (new Date(`${overrideDraft.date}T12:00:00Z`).getUTCDay() as Weekday))
        .sort((a, b) => a.startTime.localeCompare(b.startTime)),
    [data.schedules, overrideDraft.date],
  );

  const saveLecture = async (entry: ScheduleEntry) => {
    await saveScheduleEntry(entry);
    await refresh();
    toast(t('common.saved'));
  };

  const confirmDeleteLecture = async () => {
    if (!deleteEntry) return;
    await deleteScheduleEntry(deleteEntry.id);
    setDeleteEntry(null);
    await refresh();
    toast(t('common.saved'));
  };

  const saveException = async () => {
    setOverrideError('');
    if (!overrideDraft.date) {
      setOverrideError(t('common.required'));
      return;
    }
    if ((overrideDraft.action === 'cancelled' || overrideDraft.action === 'modified') && !overrideDraft.lectureId) {
      setOverrideError(t('schedule.selectLecture'));
      return;
    }
    if (overrideDraft.action === 'extra' && (!overrideDraft.subject?.trim() || !overrideDraft.startTime || !overrideDraft.endTime)) {
      setOverrideError(t('history.invalid'));
      return;
    }
    await saveOverride(overrideDraft);
    setOverrideOpen(false);
    setOverrideDraft({ id: uid('override'), date: todayKey(), action: 'holiday', lectureId: '', notes: '' });
    await refresh();
    toast(t('schedule.overrideSaved'));
  };

  return (
    <div className="app-shell">
      <PageTitle
        title={t('schedule.title')}
        subtitle={t('schedule.subtitle')}
        action={
          <Button className="!min-h-[40px] !px-3" onClick={() => { setEditing(null); setFormOpen(true); }}>
            <Plus size={15} /> {t('common.add')}
          </Button>
        }
      />

      <section className="space-y-2.5">
        {WEEKDAY_ORDER.map((weekday) => {
          const entries = scheduleForWeekday(data.schedules, weekday);
          const isToday = new Date().getDay() === weekday;
          const first = entries[0];
          return (
            <div
              key={weekday}
              className={`rounded-3xl border p-4 hairline ${isToday ? 'border-electric-400/35 bg-electric-500/5' : ''}`}
              style={{ background: isToday ? undefined : 'color-mix(in srgb, var(--surface-solid) 70%, transparent)' }}
            >
              <div className="flex items-center gap-3">
                <WeekdayBadge weekday={weekday} language={language} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <h2 className="text-sm font-extrabold">{weekdayName(weekday, language)}</h2>
                    {isToday ? <Badge tone="accent">{t('common.today')}</Badge> : null}
                  </div>
                  <p className="muted mt-0.5 text-[11px]">
                    {first
                      ? `${t('schedule.lectureCount', { count: entries.length })} · ${t('schedule.firstLectureAt', { time: formatClock(first.startTime, data.settings.timeFormat) })}`
                      : t('schedule.dayOff')}
                  </p>
                </div>
                <button
                  className="icon-button !h-9 !w-9"
                  onClick={() => {
                    setEditing({ id: uid('lecture'), weekday, subject: '', startTime: '09:00', endTime: '10:30', location: '', routeId: null, preparationMin: null, cancelled: false });
                    setFormOpen(true);
                  }}
                  aria-label={t('schedule.addLecture')}
                >
                  <Plus size={16} />
                </button>
              </div>
              {entries.length > 0 ? (
                <div className="mt-3 space-y-1.5">
                  {entries.map((entry) => (
                    <div key={entry.id} className={`flex items-center gap-2 rounded-2xl border px-3 py-2 hairline ${entry.cancelled ? 'opacity-55' : ''}`}>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <p className={`truncate text-xs font-bold ${entry.cancelled ? 'line-through' : ''}`}>{entry.subject || t('common.unknown')}</p>
                          {entry.cancelled ? <Badge tone="danger">{t('schedule.cancelled')}</Badge> : null}
                        </div>
                        <p className="muted mt-0.5 flex items-center gap-1 truncate text-[10px]">
                          <Clock3 size={10} />
                          {formatClock(entry.startTime, data.settings.timeFormat)} – {formatClock(entry.endTime, data.settings.timeFormat)}
                          {entry.location ? <> <MapPin size={10} /> {entry.location}</> : null}
                        </p>
                      </div>
                      <button
                        onClick={() => { setEditing(entry); setFormOpen(true); }}
                        className="icon-button !h-8 !w-8"
                        aria-label={t('common.edit')}
                      >
                        <Pencil size={13} />
                      </button>
                      <button
                        onClick={() => setDeleteEntry(entry)}
                        className="icon-button !h-8 !w-8 !text-rose-400"
                        aria-label={t('common.delete')}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  ))}
                </div>
              ) : null}
            </div>
          );
        })}
      </section>

      <section className="mt-6">
        <SectionHeader
          title={t('schedule.overrides')}
          subtitle={t('schedule.next14')}
          action={
            <Button variant="secondary" className="!min-h-[38px] !px-3" onClick={() => { setOverrideError(''); setOverrideOpen(true); }}>
              <CalendarPlus size={14} /> {t('schedule.addOverride')}
            </Button>
          }
        />
        {upcomingOverrides.length === 0 ? (
          <div className="rounded-3xl border border-dashed px-4 py-6 text-center hairline">
            <CalendarX2 size={22} className="mx-auto muted" />
            <p className="muted mt-2 text-xs">{t('schedule.noneOverrides')}</p>
          </div>
        ) : (
          <div className="space-y-2">
            {upcomingOverrides.map((override) => (
              <div key={override.id} className="flex items-center gap-2 rounded-2xl border p-3 hairline">
                <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${override.action === 'holiday' ? 'bg-teal-400/10 text-teal-400' : override.action === 'cancelled' ? 'bg-rose-400/10 text-rose-400' : 'bg-electric-500/10 text-electric-400'}`}>
                  {override.action === 'holiday' ? <CalendarX2 size={17} /> : override.action === 'cancelled' ? <CalendarX2 size={17} /> : <CalendarDays size={17} />}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-bold">
                    {override.action === 'holiday'
                      ? t('schedule.holiday')
                      : override.action === 'cancelled'
                        ? t('schedule.cancelLecture')
                        : override.action === 'modified'
                          ? t('schedule.modifyLecture')
                          : t('schedule.extraLecture')}
                  </p>
                  <p className="muted mt-0.5 truncate text-[10px]">
                    {formatDateLong(override.date, language)}
                    {override.subject ? ` · ${override.subject}` : ''}
                    {override.notes ? ` · ${override.notes}` : ''}
                  </p>
                </div>
                <button
                  className="icon-button !h-8 !w-8 !text-rose-400"
                  onClick={async () => {
                    await deleteOverride(override.id);
                    await refresh();
                    toast(t('common.saved'));
                  }}
                  aria-label={t('common.delete')}
                >
                  <Trash2 size={13} />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="mt-6">
        <InfoCallout>
          <span className="flex items-start gap-2">
            <Sparkles size={15} className="mt-0.5 shrink-0 text-[color:var(--accent)]" />
            {t('onboarding.scheduleBody')}
          </span>
        </InfoCallout>
      </section>

      <ScheduleEntrySheet
        open={formOpen}
        entry={editing}
        routes={data.routes}
        onClose={() => setFormOpen(false)}
        onSave={(entry) => void saveLecture(entry)}
        t={t}
      />

      <ConfirmDialog
        open={Boolean(deleteEntry)}
        title={t('schedule.deleteConfirm')}
        body={deleteEntry?.subject ?? ''}
        confirmLabel={t('common.delete')}
        cancelLabel={t('common.cancel')}
        danger
        onConfirm={() => void confirmDeleteLecture()}
        onCancel={() => setDeleteEntry(null)}
      />

      <Sheet
        open={overrideOpen}
        onClose={() => setOverrideOpen(false)}
        title={t('schedule.overrideTitle')}
        footer={
          <div className="grid grid-cols-2 gap-2">
            <Button variant="secondary" onClick={() => setOverrideOpen(false)}>{t('common.cancel')}</Button>
            <Button onClick={() => void saveException()}>{t('common.save')}</Button>
          </div>
        }
      >
        <div className="space-y-4 pb-2">
          <div>
            <label className="label" htmlFor="override-date">{t('schedule.overrideDate')}</label>
            <input
              id="override-date"
              type="date"
              className="input numeric"
              value={overrideDraft.date}
              onChange={(event) => setOverrideDraft({ ...overrideDraft, date: event.target.value, lectureId: '' })}
            />
          </div>
          <div>
            <span className="label">{t('schedule.addOverride')}</span>
            <div className="grid grid-cols-2 gap-2">
              {([
                ['holiday', t('schedule.holiday')],
                ['cancelled', t('schedule.cancelLecture')],
                ['modified', t('schedule.modifyLecture')],
                ['extra', t('schedule.extraLecture')],
              ] as [OverrideAction, string][]).map(([value, label]) => (
                <button
                  key={value}
                  onClick={() => setOverrideDraft({ ...overrideDraft, action: value, lectureId: '' })}
                  className={`min-h-[46px] rounded-2xl border px-2 text-[11px] font-semibold transition ${overrideDraft.action === value ? 'border-electric-400/50 bg-electric-500/10 text-[color:var(--accent)]' : 'hairline'}`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          {(overrideDraft.action === 'cancelled' || overrideDraft.action === 'modified') ? (
            <div>
              <label className="label" htmlFor="override-lecture">{t('schedule.selectLecture')}</label>
              <select
                id="override-lecture"
                className="input"
                value={overrideDraft.lectureId ?? ''}
                onChange={(event) => setOverrideDraft({ ...overrideDraft, lectureId: event.target.value })}
              >
                <option value="">{t('schedule.selectLecture')}</option>
                {lecturesForOverrideDate.map((entry) => (
                  <option key={entry.id} value={entry.id}>{entry.subject} · {entry.startTime}</option>
                ))}
              </select>
              {lecturesForOverrideDate.length === 0 ? <p className="muted mt-1 text-[10px]">{t('schedule.noLectures')}</p> : null}
            </div>
          ) : null}
          {(overrideDraft.action === 'modified' || overrideDraft.action === 'extra') ? (
            <>
              <div>
                <label className="label" htmlFor="override-subject">{t('schedule.subject')}</label>
                <input
                  id="override-subject"
                  className="input"
                  value={overrideDraft.subject ?? ''}
                  onChange={(event) => setOverrideDraft({ ...overrideDraft, subject: event.target.value })}
                  placeholder="Extra lecture"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="label" htmlFor="override-start">{t('schedule.start')}</label>
                  <input
                    id="override-start"
                    type="time"
                    className="input numeric"
                    value={overrideDraft.startTime ?? ''}
                    onChange={(event) => setOverrideDraft({ ...overrideDraft, startTime: event.target.value })}
                  />
                </div>
                <div>
                  <label className="label" htmlFor="override-end">{t('schedule.end')}</label>
                  <input
                    id="override-end"
                    type="time"
                    className="input numeric"
                    value={overrideDraft.endTime ?? ''}
                    onChange={(event) => setOverrideDraft({ ...overrideDraft, endTime: event.target.value })}
                  />
                </div>
              </div>
              <div>
                <label className="label" htmlFor="override-location">{t('schedule.location')}</label>
                <input
                  id="override-location"
                  className="input"
                  value={overrideDraft.location ?? ''}
                  onChange={(event) => setOverrideDraft({ ...overrideDraft, location: event.target.value })}
                />
              </div>
            </>
          ) : null}
          <div>
            <label className="label" htmlFor="override-note">{t('schedule.overrideNote')}</label>
            <input
              id="override-note"
              className="input"
              value={overrideDraft.notes ?? ''}
              onChange={(event) => setOverrideDraft({ ...overrideDraft, notes: event.target.value })}
            />
          </div>
          <FieldError>{overrideError}</FieldError>
          {overrideDraft.action === 'holiday' ? (
            <InfoCallout tone="info">{t('schedule.holidayNote')}</InfoCallout>
          ) : null}
        </div>
      </Sheet>
    </div>
  );
}
