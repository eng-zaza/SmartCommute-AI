import {
  BusFront,
  CarTaxiFront,
  Footprints,
  Hourglass,
  MoveRight,
  TrainFront,
  TramFront,
  type LucideIcon,
} from 'lucide-react';
import type { TransportMode } from '@/types';

const MODE_VISUALS: Record<
  TransportMode,
  { icon: LucideIcon; color: string; bg: string }
> = {
  uber_scooter: { icon: CarTaxiFront, color: '#5ea8ff', bg: 'rgba(94,168,255,.14)' },
  monorail: { icon: TramFront, color: '#2dd4bf', bg: 'rgba(45,212,191,.13)' },
  metro: { icon: TrainFront, color: '#a78bfa', bg: 'rgba(167,139,250,.13)' },
  walking: { icon: Footprints, color: '#fbbf24', bg: 'rgba(251,191,36,.13)' },
  microbus: { icon: BusFront, color: '#fb923c', bg: 'rgba(251,146,60,.13)' },
  transfer: { icon: MoveRight, color: '#94a3b8', bg: 'rgba(148,163,184,.13)' },
  waiting: { icon: Hourglass, color: '#94a3b8', bg: 'rgba(148,163,184,.13)' },
  other: { icon: MoveRight, color: '#94a3b8', bg: 'rgba(148,163,184,.13)' },
};

export function ModeIcon({
  mode,
  size = 'md',
  className = '',
}: {
  mode: TransportMode;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}) {
  const visual = MODE_VISUALS[mode] ?? MODE_VISUALS.other;
  const Icon = visual.icon;
  const dimension = size === 'sm' ? 'h-8 w-8' : size === 'lg' ? 'h-12 w-12' : 'h-10 w-10';
  const iconSize = size === 'sm' ? 15 : size === 'lg' ? 22 : 18;
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-2xl border border-white/5 ${dimension} ${className}`}
      style={{ background: visual.bg, color: visual.color }}
      aria-hidden
    >
      <Icon size={iconSize} strokeWidth={2.1} />
    </span>
  );
}

export function modeColor(mode: TransportMode): string {
  return MODE_VISUALS[mode]?.color ?? '#94a3b8';
}
