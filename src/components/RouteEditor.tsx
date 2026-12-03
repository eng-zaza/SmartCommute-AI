import { useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ExternalLink, Plus, Save, Trash2 } from 'lucide-react';
import type { CommuteRoute, RouteStage, TransportMode } from '@/types';
import { MODE_LABELS } from '@/lib/constants';
import { makeStage } from '@/lib/routes';
import { mapsSearchUrl, validateRoute } from '@/lib/routes';
import type { Translator } from '@/i18n';
import { Button, FieldError, InfoCallout, Sheet } from './ui';
import { ModeIcon } from './ModeIcon';

const MODES: TransportMode[] = ['uber_scooter', 'monorail', 'metro', 'walking', 'microbus', 'transfer', 'waiting', 'other'];

function numberOrNull(value: string): number | null {
  if (value.trim() === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function stageInputValue(value: number | null | undefined): string {
  return value == null ? '' : String(value);
}

export function RouteEditorSheet({
  open,
  route,
  onClose,
  onSave,
  t,
}: {
  open: boolean;
  route: CommuteRoute;
  onClose: () => void;
  onSave: (route: CommuteRoute) => Promise<void> | void;
  t: Translator;
}) {
  const [draft, setDraft] = useState<CommuteRoute>(route);
  const [stageDraft, setStageDraft] = useState<RouteStage | null>(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setDraft({ ...route, stages: route.stages.map((stage) => ({ ...stage })) });
      setStageDraft(null);
      setError('');
    }
  }, [open, route]);

  const modeLabel = (mode: TransportMode) => t(`mode.${mode}` as never) || MODE_LABELS[mode];

  const startNewStage = () => {
    setStageDraft(
      makeStage({
        mode: 'walking',
        label: t('mode.walking'),
        durationMin: null,
      }),
    );
  };

  const saveStage = () => {
    if (!stageDraft) return;
    if (!stageDraft.label.trim()) {
      setError(t('common.required'));
      return;
    }
    if (stageDraft.mode === 'walking' && stageDraft.durationMin == null) {
      setStageDraft({ ...stageDraft, durationMin: 15 });
    }
    setDraft((current) => {
      const exists = current.stages.some((stage) => stage.id === stageDraft.id);
      return {
        ...current,
        stages: exists
          ? current.stages.map((stage) => (stage.id === stageDraft.id ? stageDraft : stage))
          : [...current.stages, stageDraft],
      };
    });
    setStageDraft(null);
    setError('');
  };

  const moveStage = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= draft.stages.length) return;
    const stages = [...draft.stages];
    [stages[index], stages[target]] = [stages[target], stages[index]];
    setDraft({ ...draft, stages });
  };

  const submit = async () => {
    const validation = validateRoute(draft);
    if (validation) {
      setError(validation);
      return;
    }
    setSaving(true);
    try {
      await onSave({ ...draft, name: draft.name.trim() });
    } finally {
      setSaving(false);
    }
  };

  const mapsHref = useMemo(() => {
    if (!stageDraft) return '';
    if (stageDraft.mapsUrl) return stageDraft.mapsUrl;
    const query = [stageDraft.from, stageDraft.to].filter(Boolean).join(' to ');
    return query ? mapsSearchUrl(query) : '';
  }, [stageDraft]);

  const updateStage = <K extends keyof RouteStage>(key: K, value: RouteStage[K]) => {
    setStageDraft((current) => (current ? { ...current, [key]: value } : current));
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={stageDraft ? t('routes.addStage') : t('routes.editRoute')}
      full
      footer={
        stageDraft ? (
          <div className="grid grid-cols-2 gap-2">
            <Button variant="secondary" onClick={() => setStageDraft(null)}>
              {t('common.back')}
            </Button>
            <Button onClick={saveStage}>{t('common.save')}</Button>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            <Button variant="secondary" onClick={onClose}>
              {t('common.cancel')}
            </Button>
            <Button onClick={submit} loading={saving}>
              <Save size={16} /> {t('common.save')}
            </Button>
          </div>
        )
      }
    >
      {stageDraft ? (
        <div className="space-y-4 pb-3">
          <div>
            <span className="label">{t('routes.stageMode')}</span>
            <div className="grid grid-cols-2 gap-2">
              {MODES.map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => {
                    const defaults = makeStage({ mode });
                    updateStage('mode', mode);
                    updateStage('durationMin', stageDraft.durationMin ?? defaults.durationMin);
                    if (stageDraft.label === t('mode.walking') || !stageDraft.label.trim()) {
                      updateStage('label', t(`mode.${mode}` as never));
                    }
                  }}
                  className={`flex min-h-[52px] items-center gap-2 rounded-2xl border px-3 text-start text-xs font-semibold transition ${
                    stageDraft.mode === mode ? 'border-electric-400/50 bg-electric-500/10 text-[color:var(--accent)]' : 'hairline'
                  }`}
                >
                  <ModeIcon mode={mode} size="sm" />
                  {modeLabel(mode)}
                </button>
              ))}
            </div>
          </div>
          <div>
            <label className="label" htmlFor="stage-label">
              {t('routes.stageLabel')}
            </label>
            <input
              id="stage-label"
              className="input"
              value={stageDraft.label}
              onChange={(event) => updateStage('label', event.target.value)}
              placeholder="e.g. Monorail to Metro"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label" htmlFor="stage-from">
                {t('routes.from')}
              </label>
              <input
                id="stage-from"
                className="input"
                value={stageDraft.from ?? ''}
                onChange={(event) => updateStage('from', event.target.value)}
                placeholder="Home"
              />
            </div>
            <div>
              <label className="label" htmlFor="stage-to">
                {t('routes.to')}
              </label>
              <input
                id="stage-to"
                className="input"
                value={stageDraft.to ?? ''}
                onChange={(event) => updateStage('to', event.target.value)}
                placeholder="Station"
              />
            </div>
          </div>
          {stageDraft.mode === 'monorail' || stageDraft.mode === 'metro' ? (
            <div>
              <label className="label" htmlFor="stage-line">
                {t('routes.line')}
              </label>
              <input
                id="stage-line"
                className="input"
                value={stageDraft.line ?? ''}
                onChange={(event) => updateStage('line', event.target.value)}
                placeholder={stageDraft.mode === 'metro' ? 'Metro Line 1' : 'Monorail'}
              />
            </div>
          ) : null}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label" htmlFor="stage-wait">
                {t('routes.wait')}
              </label>
              <input
                id="stage-wait"
                className="input numeric"
                inputMode="numeric"
                type="number"
                min="0"
                max="600"
                value={stageInputValue(stageDraft.waitMin)}
                onChange={(event) => updateStage('waitMin', numberOrNull(event.target.value))}
                placeholder={t('routes.stageUnknown')}
              />
            </div>
            <div>
              <label className="label" htmlFor="stage-ride">
                {t('routes.ride')}
              </label>
              <input
                id="stage-ride"
                className="input numeric"
                inputMode="numeric"
                type="number"
                min="0"
                max="600"
                value={stageInputValue(stageDraft.durationMin)}
                onChange={(event) => updateStage('durationMin', numberOrNull(event.target.value))}
                placeholder={stageDraft.mode === 'walking' ? '15' : stageDraft.mode === 'microbus' ? '5' : t('routes.stageUnknown')}
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label" htmlFor="stage-extra-walk">
                {t('routes.extraWalk')}
              </label>
              <input
                id="stage-extra-walk"
                className="input numeric"
                inputMode="numeric"
                type="number"
                min="0"
                max="600"
                value={stageInputValue(stageDraft.extraWalkMin)}
                onChange={(event) => updateStage('extraWalkMin', numberOrNull(event.target.value))}
                placeholder="0"
              />
            </div>
            <div>
              <label className="label" htmlFor="stage-cost">
                {t('routes.costEgp')}
              </label>
              <input
                id="stage-cost"
                className="input numeric"
                inputMode="decimal"
                type="number"
                min="0"
                step="0.5"
                value={stageInputValue(stageDraft.costEGP)}
                onChange={(event) => updateStage('costEGP', numberOrNull(event.target.value) ?? 0)}
                placeholder="0"
              />
            </div>
          </div>
          <div>
            <label className="label" htmlFor="stage-maps">
              {t('routes.mapsLink')}
            </label>
            <input
              id="stage-maps"
              className="input"
              type="url"
              value={stageDraft.mapsUrl ?? ''}
              onChange={(event) => updateStage('mapsUrl', event.target.value)}
              placeholder="https://www.google.com/maps/…"
            />
          </div>
          {mapsHref ? (
            <a
              className="btn-secondary w-full"
              href={mapsHref}
              target="_blank"
              rel="noopener noreferrer"
            >
              <ExternalLink size={16} /> {t('routes.openMaps')}
            </a>
          ) : null}
          <InfoCallout>{t('routes.mapsExternal')}</InfoCallout>
          <FieldError>{error}</FieldError>
        </div>
      ) : (
        <div className="space-y-4 pb-3">
          <div>
            <label className="label" htmlFor="route-name">
              {t('routes.name')}
            </label>
            <input
              id="route-name"
              className="input"
              value={draft.name}
              onChange={(event) => setDraft({ ...draft, name: event.target.value })}
              placeholder="Route A"
            />
          </div>
          <div className="flex items-center justify-between">
            <div>
              <p className="section-title">{t('routes.stages')}</p>
              <p className="muted mt-0.5 text-[11px]">{t('routes.dragHint')}</p>
            </div>
            <Button variant="secondary" onClick={startNewStage} className="min-h-[40px] !px-3">
              <Plus size={15} /> {t('common.add')}
            </Button>
          </div>
          {draft.stages.length === 0 ? (
            <button
              onClick={startNewStage}
              className="flex w-full flex-col items-center gap-2 rounded-3xl border border-dashed p-7 text-center hairline"
            >
              <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-electric-500/10 text-[color:var(--accent)]">
                <Plus size={22} />
              </span>
              <span className="text-sm font-semibold">{t('routes.addStage')}</span>
              <span className="muted text-xs">{t('routes.emptyBody')}</span>
            </button>
          ) : (
            <ol className="space-y-2">
              {draft.stages.map((stage, index) => (
                <li key={stage.id} className="rounded-2xl border p-3 hairline" style={{ background: 'color-mix(in srgb, var(--surface-solid) 62%, transparent)' }}>
                  <div className="flex items-start gap-3">
                    <ModeIcon mode={stage.mode} />
                    <button className="min-w-0 flex-1 text-start" onClick={() => setStageDraft({ ...stage })}>
                      <div className="flex items-center gap-1.5">
                        <span className="muted text-[10px] font-bold uppercase tracking-wider">{index + 1}</span>
                        <span className="truncate text-sm font-bold">{stage.label}</span>
                      </div>
                      <div className="muted mt-1 truncate text-[11px]">
                        {[stage.from, stage.to].filter(Boolean).join(' → ') || t(`mode.${stage.mode}` as never)}
                        {stage.waitMin != null ? ` · ${stage.waitMin} ${t('common.minutes')} wait` : ''}
                        {stage.durationMin != null ? ` · ${stage.durationMin} ${t('common.minutes')}` : ` · ${t('routes.stageUnknown')}`}
                      </div>
                      <div className="muted mt-1 text-[10px]">
                        {stage.costEGP ? `${stage.costEGP} ${t('common.egp')}` : t('common.optional')}
                      </div>
                    </button>
                    <div className="flex flex-col gap-1">
                      <button
                        className="icon-button !h-8 !w-8"
                        onClick={() => moveStage(index, -1)}
                        disabled={index === 0}
                        aria-label={t('routes.moveUp')}
                      >
                        <ArrowUp size={14} />
                      </button>
                      <button
                        className="icon-button !h-8 !w-8"
                        onClick={() => moveStage(index, 1)}
                        disabled={index === draft.stages.length - 1}
                        aria-label={t('routes.moveDown')}
                      >
                        <ArrowDown size={14} />
                      </button>
                      <button
                        className="icon-button !h-8 !w-8 !text-rose-400"
                        onClick={() => setDraft({ ...draft, stages: draft.stages.filter((item) => item.id !== stage.id) })}
                        aria-label={t('routes.removeStage')}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                </li>
              ))}
            </ol>
          )}
          <InfoCallout tone="info">{t('routes.mapsExternal')}</InfoCallout>
          <FieldError>{error}</FieldError>
        </div>
      )}
    </Sheet>
  );
}
