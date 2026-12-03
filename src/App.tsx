import { lazy, Suspense, useEffect, useState } from 'react';
import { AlertTriangle, Loader2, Navigation, RefreshCw, WifiOff } from 'lucide-react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { AppDataProvider, useAppData } from '@/hooks/useAppData';
import { BottomNav, type MainTab } from '@/components/BottomNav';
import { ToastHost, toast, Button } from '@/components/ui';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { HomePage } from '@/pages/Home';
import { Onboarding } from '@/pages/Onboarding';

const SchedulePage = lazy(() => import('@/pages/Schedule').then((module) => ({ default: module.SchedulePage })));
const RoutesPage = lazy(() => import('@/pages/Routes').then((module) => ({ default: module.RoutesPage })));
const HistoryPage = lazy(() => import('@/pages/History').then((module) => ({ default: module.HistoryPage })));
const AnalyticsPage = lazy(() => import('@/pages/Analytics').then((module) => ({ default: module.AnalyticsPage })));
const TrackerPage = lazy(() => import('@/pages/Tracker').then((module) => ({ default: module.TrackerPage })));
const SettingsPage = lazy(() => import('@/pages/Settings').then((module) => ({ default: module.SettingsPage })));
const BackupPage = lazy(() => import('@/pages/Backup').then((module) => ({ default: module.BackupPage })));

function PageFallback() {
  return (
    <div className="flex min-h-[60dvh] items-center justify-center">
      <Loader2 size={22} className="animate-spin text-[color:var(--accent)]" />
    </div>
  );
}

type Overlay = 'main' | 'settings' | 'backup' | 'tracker';

function Splash({ slow = false }: { slow?: boolean }) {
  return (
    <div className="flex min-h-[100dvh] flex-col items-center justify-center gap-4 px-6 text-center">
      <span className="relative flex h-16 w-16 items-center justify-center rounded-3xl bg-gradient-to-br from-electric-400 to-teal-400 text-midnight-950 shadow-glow">
        <Navigation size={28} strokeWidth={2.4} />
        {slow ? <span className="absolute inset-0 animate-ping rounded-3xl border border-electric-400/30" /> : null}
      </span>
      <div>
        <p className="text-lg font-extrabold tracking-tight">SmartCommute <span className="text-[color:var(--accent)]">AI</span></p>
        <p className="muted mt-1 text-xs">Preparing your local commute coach…</p>
      </div>
      <Loader2 size={18} className="animate-spin text-[color:var(--accent)]" />
    </div>
  );
}

function ErrorScreen({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="flex min-h-[100dvh] flex-col items-center justify-center gap-4 px-6 text-center">
      <span className="flex h-14 w-14 items-center justify-center rounded-3xl bg-rose-500/10 text-rose-400">
        <AlertTriangle size={26} />
      </span>
      <div>
        <p className="text-lg font-extrabold">Could not open local data</p>
        <p className="muted mt-1 max-w-xs text-xs leading-relaxed">{message}</p>
        <p className="muted mt-2 text-[10px]">Your existing records are not deleted by this error.</p>
      </div>
      <Button onClick={onRetry} variant="secondary">
        <RefreshCw size={15} /> Try again
      </Button>
    </div>
  );
}

function Shell() {
  const { data, loading, error, refresh, t, online } = useAppData();
  const [tab, setTab] = useState<MainTab>('home');
  const [overlay, setOverlay] = useState<Overlay>('main');
  const [updateReady, setUpdateReady] = useState(false);

  const { updateServiceWorker } = useRegisterSW({
    onRegisteredSW(_url, registration) {
      if (registration) {
        window.setInterval(() => void registration.update(), 60 * 60 * 1000);
      }
    },
    onNeedRefresh() {
      setUpdateReady(true);
    },
    onOfflineReady() {
      try {
        if (!localStorage.getItem('smartcommute:offline-ready-shown')) {
          localStorage.setItem('smartcommute:offline-ready-shown', '1');
          window.setTimeout(() => toast('App cached — offline ready.', 'info'), 800);
        }
      } catch {
        // Storage may be unavailable; offline caching itself still works.
      }
    },
  });

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('action') === 'journey') setOverlay('tracker');
  }, []);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, [tab, overlay]);

  if (loading) return <Splash slow />;
  if (error || !data) return <ErrorScreen message={error ?? 'No local data available.'} onRetry={() => void refresh()} />;
  if (!data.settings.onboardingComplete) return <Onboarding />;

  const update = async () => {
    setUpdateReady(false);
    await updateServiceWorker(true);
  };

  return (
    <>
      {overlay === 'main' ? (
        <>
          {tab === 'home' ? (
            <HomePage
              onNavigate={setTab}
              onOpenSettings={() => setOverlay('settings')}
              onOpenTracker={() => setOverlay('tracker')}
              onOpenInsights={() => setTab('analytics')}
              onOpenBackup={() => setOverlay('backup')}
            />
          ) : null}
          {tab === 'schedule' ? (
            <Suspense fallback={<PageFallback />}>
              <SchedulePage />
            </Suspense>
          ) : null}
          {tab === 'routes' ? (
            <Suspense fallback={<PageFallback />}>
              <RoutesPage />
            </Suspense>
          ) : null}
          {tab === 'history' ? (
            <Suspense fallback={<PageFallback />}>
              <HistoryPage />
            </Suspense>
          ) : null}
          {tab === 'analytics' ? (
            <Suspense fallback={<PageFallback />}>
              <AnalyticsPage />
            </Suspense>
          ) : null}
          <BottomNav active={tab} onChange={setTab} t={t} />
        </>
      ) : null}
      {overlay === 'tracker' ? (
        <Suspense fallback={<PageFallback />}>
          <TrackerPage onClose={() => setOverlay('main')} />
        </Suspense>
      ) : null}
      {overlay === 'settings' ? (
        <Suspense fallback={<PageFallback />}>
          <SettingsPage
            onClose={() => setOverlay('main')}
            onOpenBackup={() => setOverlay('backup')}
          />
        </Suspense>
      ) : null}
      {overlay === 'backup' ? (
        <Suspense fallback={<PageFallback />}>
          <BackupPage onClose={() => setOverlay('settings')} />
        </Suspense>
      ) : null}

      {!online ? (
        <div className="pointer-events-none fixed inset-x-0 bottom-[calc(76px+env(safe-area-inset-bottom))] z-30 flex justify-center px-4">
          <span className="flex items-center gap-1.5 rounded-full border border-amber-400/25 bg-amber-950/80 px-3 py-1.5 text-[10px] font-semibold text-amber-300 backdrop-blur">
            <WifiOff size={11} /> Offline · all core features available
          </span>
        </div>
      ) : null}

      {updateReady ? (
        <div className="fixed inset-x-0 bottom-[calc(78px+env(safe-area-inset-bottom))] z-[70] flex justify-center px-4">
          <div className="glass-card flex w-full max-w-sm items-center gap-3 p-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-electric-500/10 text-[color:var(--accent)]">
              <RefreshCw size={16} />
            </span>
            <p className="flex-1 text-[11px] font-medium">{t('pwa.updateReady')}</p>
            <button className="btn-primary !min-h-[36px] !px-3 !text-[11px]" onClick={() => void update()}>
              {t('pwa.reload')}
            </button>
          </div>
        </div>
      ) : null}
      <ToastHost />
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppDataProvider>
        <Shell />
      </AppDataProvider>
    </ErrorBoundary>
  );
}
