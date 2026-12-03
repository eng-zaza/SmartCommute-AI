import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { AppLanguage, JourneyWithStages } from '@/types';
import { createTranslator, isRTL, type Translator } from '@/i18n';
import { setDisplayLanguage } from '@/lib/time';
import { initializeDatabase } from '@/db/repository';
import { loadAppData, type LoadedData } from '@/db/repository';

interface AppDataContextValue {
  data: LoadedData | null;
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  language: AppLanguage;
  t: Translator;
  dir: 'rtl' | 'ltr';
  online: boolean;
  activeJourney: JourneyWithStages | null;
}

const AppDataContext = createContext<AppDataContextValue | null>(null);

export function AppDataProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<LoadedData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine));

  const refresh = useCallback(async () => {
    try {
      const loaded = await loadAppData();
      setData(loaded);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load local data.');
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        await initializeDatabase();
        if (cancelled) return;
        const loaded = await loadAppData();
        if (cancelled) return;
        setData(loaded);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Could not initialise the local database.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const goOnline = () => setOnline(true);
    const goOffline = () => setOnline(false);
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
    };
  }, []);

  const language = data?.settings.language ?? 'en';
  setDisplayLanguage(language);
  const t = useMemo(() => createTranslator(language), [language]);
  const dir: 'rtl' | 'ltr' = isRTL(language) ? 'rtl' : 'ltr';

  useEffect(() => {
    const theme = data?.settings.theme ?? 'dark';
    const root = document.documentElement;
    const dark =
      theme === 'dark' ||
      (theme === 'system' && window.matchMedia?.('(prefers-color-scheme: dark)').matches !== false);
    root.classList.toggle('dark', dark);
    root.classList.toggle('light', !dark);
    root.lang = language;
    root.dir = dir;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', dark ? '#08111f' : '#f5f8fc');
    document.body.dataset.reduceMotion = data?.settings.reduceMotion ? 'true' : 'false';
  }, [data?.settings.theme, data?.settings.reduceMotion, language, dir]);

  const activeJourney = useMemo(
    () => data?.journeys.find((journey) => journey.status === 'active') ?? null,
    [data?.journeys],
  );

  const value = useMemo(
    () => ({
      data,
      loading,
      error,
      refresh,
      language,
      t,
      dir,
      online,
      activeJourney,
    }),
    [data, loading, error, refresh, language, t, dir, online, activeJourney],
  );

  return <AppDataContext.Provider value={value}>{children}</AppDataContext.Provider>;
}

export function useAppData(): AppDataContextValue {
  const value = useContext(AppDataContext);
  if (!value) throw new Error('useAppData must be used inside AppDataProvider');
  return value;
}
