import { useEffect, useState } from 'react';
import type { CommuteRoute, ScheduleEntry, Weekday } from '@/types';
import { WEEKDAY_ORDER } from '@/lib/constants';
import { uid } from '@/lib/id';
import { validateScheduleEntry } from '@/lib/schedule';
import type { Translator } from '@/i18n';
import { Button, FieldError, Sheet, Toggle } from './ui';

const emptyEntry = (weekday: Weekday = new Date().getDay() as Weekday): ScheduleEntry => ({
  id: uid('lecture'),
  weekday,
  subject: '',
  startTime: '09:00',
  endTime: '10:30',
  location: '',
  routeId: null,
  preparationMin: null,
  cancelled: false,
});

export function ScheduleEntrySheet({
  open,
  entry,
  routes,
  onClose,
  onSave,
  t,
}: {
  open: boolean;
  entry: ScheduleEntry | null;
  routes: CommuteRoute[];
  onClose: () => void;
  onSave: (entry: ScheduleEntry) => void;
  t: Translator;
}) {
  const [draft, setDraft] = useState<ScheduleEntry>(entry ?? emptyEntry());
  const [error, setError] = useState('');

  useEffect(() => {
    if (open) {
      setDraft(entry ? { ...entry } : emptyEntry());
      setError('');
    }
  }, [open, entry]);

  const submit = () => {
    const validation = validateScheduleEntry(draft);
    if (validation) {
      setError(validation);
      return;
    }
    onSave({
      ...draft,
      subject: draft.subject.trim(),
      location: draft.location.trim(),
    });
    onClose();
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={entry ? t('schedule.editLecture') : t('schedule.addLecture')}
      footer={
        <div className="grid grid-cols-2 gap-2">
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button onClick={submit}>{t('common.save')}</Button>
        </div>
      }
    >
      <div className="space-y-4 pb-2">
        <div>
          <label className="label" htmlFor="lecture-weekday">
            {t('history.weekday')}
          </label>
          <select
            id="lecture-weekday"
            className="input"
            value={draft.weekday}
            onChange={(event) => setDraft({ ...draft, weekday: Number(event.target.value) as Weekday })}
          >
            {WEEKDAY_ORDER.map((weekday) => (
              <option key={weekday} value={weekday}>
                {t(`weekday.${weekday}` as never)}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="lecture-subject">
            {t('schedule.subject')}
          </label>
          <input
            id="lecture-subject"
            className="input"
            value={draft.subject}
            onChange={(event) => setDraft({ ...draft, subject: event.target.value })}
            placeholder="Computer Networks"
            autoFocus
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label" htmlFor="lecture-start">
              {t('schedule.start')}
            </label>
            <input
              id="lecture-start"
              className="input numeric"
              type="time"
              value={draft.startTime}
              onChange={(event) => setDraft({ ...draft, startTime: event.target.value })}
            />
          </div>
          <div>
            <label className="label" htmlFor="lecture-end">
              {t('schedule.end')}
            </label>
            <input
              id="lecture-end"
              className="input numeric"
              type="time"
              value={draft.endTime}
              onChange={(event) => setDraft({ ...draft, endTime: event.target.value })}
            />
          </div>
        </div>
        <div>
          <label className="label" htmlFor="lecture-location">
            {t('schedule.location')}
          </label>
          <input
            id="lecture-location"
            className="input"
            value={draft.location}
            onChange={(event) => setDraft({ ...draft, location: event.target.value })}
            placeholder="Engineering Building · Hall 3"
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label" htmlFor="lecture-prep">
              {t('schedule.prep')} ({t('common.minutes')})
            </label>
            <input
              id="lecture-prep"
              className="input numeric"
              type="number"
              min="0"
              max="180"
              value={draft.preparationMin ?? ''}
              onChange={(event) =>
                setDraft({ ...draft, preparationMin: event.target.value === '' ? null : Number(event.target.value) })
              }
              placeholder="30"
            />
          </div>
          <div>
            <label className="label" htmlFor="lecture-route">
              {t('schedule.route')}
            </label>
            <select
              id="lecture-route"
              className="input"
              value={draft.routeId ?? ''}
              onChange={(event) => setDraft({ ...draft, routeId: event.target.value || null })}
            >
              <option value="">{t('common.notSet')}</option>
              {routes.map((route) => (
                <option key={route.id} value={route.id}>
                  {route.name}
                </option>
              ))}
            </select>
          </div>
        </div>
        <Toggle
          checked={Boolean(draft.cancelled)}
          onChange={(checked) => setDraft({ ...draft, cancelled: checked })}
          label={t('schedule.markCancelled')}
        />
        <FieldError>{error}</FieldError>
      </div>
    </Sheet>
  );
}
