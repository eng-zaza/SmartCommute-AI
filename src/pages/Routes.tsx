import { useMemo, useState } from 'react';
import {
  Bike,
  BusFront,
  CheckCircle2,
  ChevronRight,
  Copy,
  Footprints,
  MoreHorizontal,
  Pencil,
  Plus,
  Route as RouteIcon,
  Sparkles,
  Star,
  Trash2,
  TrainFront,
  TramFront,
} from 'lucide-react';
import type { CommuteRoute } from '@/types';
import { useAppData } from '@/hooks/useAppData';
import { createEmptyRoute, routeCost, routeTransfers, routeWalkingMinutes, stageCountByMode } from '@/lib/routes';
import { PredictionEngine } from '@/lib/prediction';
import { formatDurationShort, formatMinutesDuration, todayKey } from '@/lib/time';
import { deleteRoute, duplicateRoute, saveRoute, setPreferredRoute } from '@/db/repository';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  PageTitle,
  SectionHeader,
  toast,
} from '@/components/ui';
import { ModeIcon } from '@/components/ModeIcon';
import { RouteEditorSheet } from '@/components/RouteEditor';

export function RoutesPage() {
  const { data, refresh, t, language } = useAppData();
  const [editing, setEditing] = useState<CommuteRoute | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<CommuteRoute | null>(null);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  if (!data) return null;

  const engine = useMemo(
    () => new PredictionEngine({ routes: data.routes, journeys: data.journeys, settings: data.settings }),
    [data],
  );
  const comparison = useMemo(() => engine.compareWalkingAndMicrobus(todayKey(), '07:00'), [engine]);
  const today = todayKey();

  const openNew = () => setEditing({ ...createEmptyRoute(''), isPreferred: data.routes.length === 0 });

  const handleSave = async (route: CommuteRoute) => {
    const error = await saveRoute(route);
    if (error) {
      toast(error, 'error');
      return;
    }
    setEditing(null);
    await refresh();
    toast(t('routes.routeSaved'));
  };

  const handleDuplicate = async (route: CommuteRoute) => {
    await duplicateRoute(route);
    setMenuFor(null);
    await refresh();
    toast(t('routes.duplicateSuccess'));
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    await deleteRoute(deleteTarget.id);
    setDeleteTarget(null);
    await refresh();
    toast(t('common.saved'));
  };

  return (
    <div className="app-shell">
      <PageTitle
        title={t('routes.title')}
        subtitle={t('routes.subtitle')}
        action={
          <Button className="!min-h-[40px] !px-3" onClick={openNew}>
            <Plus size={15} /> {t('common.add')}
          </Button>
        }
      />

      {data.routes.length === 0 ? (
        <Card>
          <EmptyState
            icon={<RouteIcon size={25} />}
            title={t('routes.emptyTitle')}
            body={t('routes.emptyBody')}
            action={<Button onClick={openNew}>{t('routes.addRoute')}</Button>}
          />
        </Card>
      ) : (
        <div className="space-y-3">
          {data.routes.map((route) => {
            const prediction = engine.predictRouteAt(route, today, '07:00');
            const modeCounts = stageCountByMode(route);
            const samples = data.journeys.filter((journey) => journey.routeId === route.id && journey.status === 'completed').length;
            return (
              <Card key={route.id} className={`overflow-hidden ${route.isPreferred ? 'border-electric-400/35' : ''}`}>
                <div className="p-4">
                  <div className="flex items-start gap-3">
                    <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${route.isPreferred ? 'bg-electric-500/15 text-[color:var(--accent)]' : 'bg-slate-500/10 text-[color:var(--muted)]'}`}>
                      <RouteIcon size={20} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <h2 className="truncate text-sm font-extrabold">{route.name}</h2>
                        {route.isPreferred ? <Badge tone="accent"><Star size={9} /> {t('routes.preferred')}</Badge> : null}
                        {route.isAlternative ? <Badge tone="teal">{t('routes.alternative')}</Badge> : null}
                      </div>
                      <p className="muted mt-1 text-[10px]">
                        {samples > 0 ? t('routes.samples', { count: samples }) : t('phase.cold')}
                      </p>
                    </div>
                    <button className="icon-button !h-8 !w-8" onClick={() => setMenuFor(menuFor === route.id ? null : route.id)} aria-label="More actions">
                      <MoreHorizontal size={16} />
                    </button>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center gap-1">
                    {route.stages.map((stage, index) => (
                      <div key={stage.id} className="flex items-center gap-1">
                        <span className="inline-flex items-center gap-1 rounded-lg border hairline px-1.5 py-1 text-[10px] font-semibold">
                          <ModeIcon mode={stage.mode} size="sm" className="!h-5 !w-5 !rounded-md" />
                          {t(`mode.${stage.mode}` as never)}
                        </span>
                        {index < route.stages.length - 1 ? <ChevronRight size={10} className="muted rtl-flip" /> : null}
                      </div>
                    ))}
                  </div>

                  <div className="mt-3 grid grid-cols-4 gap-1.5 rounded-2xl border p-2 hairline">
                    <RouteMetric label={t('home.predictedJourney')} value={formatDurationShort(prediction.durationMin)} accent />
                    <RouteMetric label={t('routes.cost')} value={`${routeCost(route)} ${t('common.egp')}`} />
                    <RouteMetric label={t('routes.walking')} value={formatDurationShort(routeWalkingMinutes(route))} />
                    <RouteMetric label={t('routes.transfers')} value={`${route.stages.length}`} />
                  </div>

                  <div className="mt-3 flex gap-2">
                    <Button className="flex-1 !min-h-[40px]" variant="secondary" onClick={() => setEditing(route)}>
                      <Pencil size={14} /> {t('common.edit')}
                    </Button>
                    {!route.isPreferred ? (
                      <Button
                        className="flex-1 !min-h-[40px]"
                        variant="ghost"
                        onClick={async () => {
                          await setPreferredRoute(route.id);
                          await refresh();
                          toast(t('common.saved'));
                        }}
                      >
                        <Star size={14} /> {t('routes.setPreferred')}
                      </Button>
                    ) : null}
                  </div>
                </div>

                {menuFor === route.id ? (
                  <div className="border-t p-3 hairline">
                    <div className="grid grid-cols-2 gap-2">
                      <button className="btn-secondary !min-h-[38px] !text-[11px]" onClick={() => void handleDuplicate(route)}>
                        <Copy size={13} /> {t('routes.duplicate')}
                      </button>
                      <button
                        className="btn-secondary !min-h-[38px] !text-[11px]"
                        onClick={async () => {
                          await saveRoute({ ...route, isAlternative: !route.isAlternative });
                          setMenuFor(null);
                          await refresh();
                        }}
                      >
                        <CheckCircle2 size={13} /> {route.isAlternative ? t('routes.alternative') : t('routes.setAlternative')}
                      </button>
                      <button
                        className="btn-danger col-span-2 !min-h-[38px] !text-[11px]"
                        onClick={() => { setMenuFor(null); setDeleteTarget(route); }}
                      >
                        <Trash2 size={13} /> {t('routes.delete')}
                      </button>
                    </div>
                  </div>
                ) : null}
              </Card>
            );
          })}
        </div>
      )}

      {comparison ? (
        <section className="mt-6">
          <SectionHeader
            title={t('home.walkVsMicro')}
            subtitle={`${comparison.walkingRoute.name} ↔ ${comparison.microbusRoute.name}`}
            action={<Badge tone={comparison.confidence === 'high' ? 'teal' : 'accent'}>{t(`confidence.${comparison.confidence}` as never)}</Badge>}
          />
          <Card className="p-4">
            <div className="grid grid-cols-2 gap-2">
              <div className={`rounded-2xl border p-3 ${comparison.faster !== 'microbus' ? 'border-teal-400/30 bg-teal-400/8' : 'hairline'}`}>
                <Footprints size={17} className="text-amber-400" />
                <p className="muted mt-1 text-[10px] font-semibold uppercase">{t('mode.walking')}</p>
                <p className="mt-0.5 text-lg font-extrabold">{formatDurationShort(comparison.walkingMin)}</p>
              </div>
              <div className={`rounded-2xl border p-3 ${comparison.faster === 'microbus' ? 'border-teal-400/30 bg-teal-400/8' : 'hairline'}`}>
                <BusFront size={17} className="text-orange-400" />
                <p className="muted mt-1 text-[10px] font-semibold uppercase">{t('mode.microbus')}</p>
                <p className="mt-0.5 text-lg font-extrabold">{formatDurationShort(comparison.microbusTotalMin)}</p>
              </div>
            </div>
            <p className="muted mt-3 text-[11px] leading-relaxed">{comparison.reason}</p>
            <div className="mt-3 grid grid-cols-3 gap-1.5 text-center">
              <div className="rounded-xl border p-2 hairline"><p className="muted text-[9px] uppercase">{t('routes.wait')}</p><p className="mt-0.5 text-xs font-bold">{Math.round(comparison.microbusWaitMin)}m</p></div>
              <div className="rounded-xl border p-2 hairline"><p className="muted text-[9px] uppercase">{t('routes.ride')}</p><p className="mt-0.5 text-xs font-bold">{Math.round(comparison.microbusRideMin)}m</p></div>
              <div className="rounded-xl border p-2 hairline"><p className="muted text-[9px] uppercase">{t('routes.extraWalk')}</p><p className="mt-0.5 text-xs font-bold">{Math.round(comparison.microbusExtraWalkMin)}m</p></div>
            </div>
          </Card>
        </section>
      ) : (
        <div className="mt-4">
          <div className="rounded-2xl border border-dashed p-4 text-center hairline">
            <Sparkles size={18} className="mx-auto text-[color:var(--accent)]" />
            <p className="muted mt-1.5 text-[11px]">{t('routes.walkOrMicro')}</p>
          </div>
        </div>
      )}

      <section className="mt-5 space-y-2">
        <div className="rounded-2xl border p-3 hairline">
          <p className="text-xs font-bold">{t('onboarding.transportTitle')}</p>
          <div className="mt-2 grid grid-cols-2 gap-1.5">
            <SmallMode icon={Bike} mode={t('mode.uber_scooter')} note={t('common.unknown')} />
            <SmallMode icon={TramFront} mode={t('mode.monorail')} note="Learned locally" />
            <SmallMode icon={TrainFront} mode={t('mode.metro')} note="Optional Maps link" />
            <SmallMode icon={BusFront} mode={t('mode.microbus')} note={`${formatDurationShort(5)} baseline`} />
          </div>
        </div>
      </section>

      {editing ? (
        <RouteEditorSheet
          open={Boolean(editing)}
          route={editing}
          onClose={() => setEditing(null)}
          onSave={handleSave}
          t={t}
        />
      ) : null}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={t('common.delete')}
        body={t('routes.deleteConfirm', { name: deleteTarget?.name ?? '' })}
        confirmLabel={t('common.delete')}
        cancelLabel={t('common.cancel')}
        danger
        onConfirm={() => void handleDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}

function RouteMetric({ label, value, accent = false }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className="text-center">
      <p className="muted text-[8px] font-semibold uppercase tracking-wide">{label}</p>
      <p className={`mt-0.5 text-[11px] font-extrabold ${accent ? 'text-[color:var(--accent)]' : ''}`}>{value}</p>
    </div>
  );
}

function SmallMode({ icon: Icon, mode, note }: { icon: typeof Bike; mode: string; note: string }) {
  return (
    <div className="rounded-xl border p-2 hairline">
      <Icon size={14} className="text-[color:var(--accent)]" />
      <p className="mt-1 text-[10px] font-semibold">{mode}</p>
      <p className="muted text-[9px]">{note}</p>
    </div>
  );
}
