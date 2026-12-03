import { useEffect, useState } from 'react';
import type { JourneyStageRecord, JourneyWithStages, StageTimestamps, TimestampKey } from '@/types';
import type { Translator } from '@/i18n';
import { stageActions } from '@/lib/tracker';
import { formatInstantTime, zonedDateTimeToISO } from '@/lib/time';
import { Button, FieldError, InfoCallout, Sheet } from './ui';
import { ModeIcon } from './ModeIcon';

/**
 * Shared editor for stage timestamp events. It is used both during an active
 * journey and when correcting a completed historical journey. Only real event
 * times are written; missing events stay missing rather than being invented.
 */
export function TimestampEditor({
  open,
  onClose,
  journey,
  onSave,
  t,
}: {
  open: boolean;
  onClose: () => void;
  journey: JourneyWithStages;
  onSave: (stages: JourneyStageRecord[]) => Promise<void>;
  t: Translator;
}) {
  const [values, setValues] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    const next: Record<string, string> = {};
    for (const stage of journey.stages) {
      for (const action of stageActions(stage.mode)) {
        const value = stage.timestamps[action.timestampKey];
        next[`${stage.id}:${action.timestampKey}`] = value ? formatInstantTime(value, '24') : '';
      }
    }
    setValues(next);
    setError('');
  }, [open, journey]);

  const save = async () => {
    setError('');
    let updated: JourneyStageRecord[];
    try {
      updated = journey.stages.map((stage) => {
        const timestamps: StageTimestamps = {};
        for (const action of stageActions(stage.mode)) {
          const value = values[`${stage.id}:${action.timestampKey}`]?.trim();
          if (!value) continue;
          if (!/^\d{2}:\d{2}$/.test(value)) throw new Error(t('history.invalid'));
          timestamps[action.timestampKey] = zonedDateTimeToISO(journey.date, value);
        }
        return { ...stage, timestamps };
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : t('history.invalid'));
      return;
    }

    for (const stage of updated) {
      const checks: [TimestampKey, TimestampKey][] =
        stage.mode === 'uber_scooter'
          ? [['requestedAt', 'arrivedAt'], ['arrivedAt', 'startedAt'], ['startedAt', 'endedAt']]
          : stage.mode === 'monorail' || stage.mode === 'metro'
            ? [['enteredAt', 'boardedAt'], ['boardedAt', 'exitedAt']]
            : stage.mode === 'microbus'
              ? [['waitStartedAt', 'boardedAt'], ['boardedAt', 'exitedAt']]
              : [['startedAt', 'endedAt']];
      for (const [first, second] of checks) {
        const a = stage.timestamps[first];
        const b = stage.timestamps[second];
        if (a && b && b < a) {
          setError(t('history.invalid'));
          return;
        }
      }
    }

    setSaving(true);
    try {
      await onSave(updated);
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
      title={t('tracker.editTimes')}
      full
      footer={
        <div className="grid grid-cols-2 gap-2">
          <Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button>
          <Button onClick={() => void save()} loading={saving}>{t('common.save')}</Button>
        </div>
      }
    >
      <div className="space-y-4 pb-2">
        <InfoCallout>{t('tracker.safety')}</InfoCallout>
        {journey.stages.map((stage) => (
          <div key={stage.id} className="rounded-2xl border p-3 hairline">
            <div className="flex items-center gap-2">
              <ModeIcon mode={stage.mode} size="sm" />
              <p className="text-xs font-bold">{stage.label}</p>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2">
              {stageActions(stage.mode).map((action) => (
                <div key={action.timestampKey}>
                  <label className="label !text-[9px]" htmlFor={`ts-${stage.id}-${action.timestampKey}`}>
                    {action.kind}
                  </label>
                  <input
                    id={`ts-${stage.id}-${action.timestampKey}`}
                    type="time"
                    className="input !min-h-[40px] numeric"
                    value={values[`${stage.id}:${action.timestampKey}`] ?? ''}
                    onChange={(event) =>
                      setValues((current) => ({
                        ...current,
                        [`${stage.id}:${action.timestampKey}`]: event.target.value,
                      }))
                    }
                  />
                </div>
              ))}
            </div>
          </div>
        ))}
        <FieldError>{error}</FieldError>
      </div>
    </Sheet>
  );
}
