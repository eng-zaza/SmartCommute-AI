import type { Weekday } from '@/types';
import { weekdayName } from '@/lib/time';

const shortAr = ['أحد', 'اثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة', 'سبت'];

export function WeekdayBadge({ weekday, language }: { weekday: Weekday; language: 'en' | 'ar' }) {
  return (
    <span className="flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-2xl border border-electric-400/20 bg-electric-500/10 text-[9px] font-bold uppercase tracking-wide text-[color:var(--accent)]">
      {language === 'ar' ? shortAr[weekday] : weekdayName(weekday, 'en', true)}
    </span>
  );
}
