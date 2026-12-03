import { describe, expect, it } from 'vitest';
import { createTranslator, isRTL } from '@/i18n';
import { formatClock, formatDurationShort } from '@/lib/time';

describe('localization', () => {
  it('marks Arabic as right-to-left and translates core strings', () => {
    expect(isRTL('ar')).toBe(true);
    expect(isRTL('en')).toBe(false);
    const ar = createTranslator('ar');
    expect(ar('nav.home')).toBe('الرئيسية');
    expect(ar('home.leaveQuestion')).toContain('المنزل');
    const en = createTranslator('en');
    expect(en('nav.home')).toBe('Home');
  });

  it('interpolates variables without leaving placeholders', () => {
    const t = createTranslator('en');
    expect(t('home.modelSamples', { count: 6 })).toBe('6 completed journeys on this route');
    expect(t('tracker.vsTarget', { minutes: 4 })).toBe('4 min before target');
  });

  it('renders Arabic time suffixes and durations', () => {
    expect(formatClock('08:15', '12', 'ar')).toContain('ص');
    expect(formatClock('20:15', '12', 'ar')).toContain('م');
    expect(formatDurationShort(60, 'ar')).toContain('س');
    expect(formatDurationShort(15, 'ar')).toContain('د');
  });
});
