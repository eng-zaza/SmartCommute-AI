import { BarChart3, CalendarDays, History, House, Route } from 'lucide-react';
import type { TranslationKey } from '@/i18n';

export type MainTab = 'home' | 'schedule' | 'routes' | 'history' | 'analytics';

const tabs: { id: MainTab; labelKey: TranslationKey; icon: typeof House }[] = [
  { id: 'home', labelKey: 'nav.home', icon: House },
  { id: 'schedule', labelKey: 'nav.schedule', icon: CalendarDays },
  { id: 'routes', labelKey: 'nav.routes', icon: Route },
  { id: 'history', labelKey: 'nav.history', icon: History },
  { id: 'analytics', labelKey: 'nav.analytics', icon: BarChart3 },
];

export function BottomNav({
  active,
  onChange,
  t,
}: {
  active: MainTab;
  onChange: (tab: MainTab) => void;
  t: (key: TranslationKey) => string;
}) {
  return (
    <nav className="nav-shell bottom-safe" aria-label="Main navigation">
      <div className="grid grid-cols-5 px-1.5 pt-1.5">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = tab.id === active;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onChange(tab.id)}
              aria-current={isActive ? 'page' : undefined}
              className="group relative flex min-h-[58px] flex-col items-center justify-center gap-1 rounded-2xl px-1 pb-1 transition active:scale-95"
            >
              <span
                className={`absolute top-0 h-1 w-7 rounded-full transition-opacity ${
                  isActive ? 'opacity-100' : 'opacity-0'
                }`}
                style={{ background: 'linear-gradient(90deg,#5ea8ff,#2dd4bf)' }}
              />
              <span
                className={`flex h-8 w-11 items-center justify-center rounded-xl transition ${
                  isActive ? 'bg-electric-500/12 text-[color:var(--accent)]' : 'muted group-hover:text-[color:var(--text)]'
                }`}
              >
                <Icon size={20} strokeWidth={isActive ? 2.5 : 2} />
              </span>
              <span className={`text-[10px] font-semibold leading-none ${isActive ? 'text-[color:var(--accent)]' : 'muted'}`}>
                {t(tab.labelKey)}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
