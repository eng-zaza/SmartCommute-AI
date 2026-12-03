import type {
  AppSettings,
  RoutePriority,
  TransportMode,
  Weekday,
} from '@/types';

export const APP_VERSION = '1.0.0';
export const TIMEZONE = 'Africa/Cairo';
export const CURRENCY = 'EGP';

export const WEEKDAY_ORDER: Weekday[] = [6, 0, 1, 2, 3, 4, 5]; // Saturday → Friday
export const WEEKDAY_NAMES_EN = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];
export const WEEKDAY_SHORT_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const WEEKDAY_NAMES_AR = [
  'الأحد',
  'الاثنين',
  'الثلاثاء',
  'الأربعاء',
  'الخميس',
  'الجمعة',
  'السبت',
];
export const WEEKDAY_SHORT_AR = ['أحد', 'اثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة', 'سبت'];

export const MODE_LABELS: Record<TransportMode, string> = {
  uber_scooter: 'Uber Scooter',
  monorail: 'Monorail',
  metro: 'Metro',
  walking: 'Walking',
  microbus: 'Microbus',
  transfer: 'Transfer',
  waiting: 'Waiting',
  other: 'Other',
};

export const MODE_ICONS: Record<TransportMode, string> = {
  uber_scooter: '🛴',
  monorail: '🚝',
  metro: '🚇',
  walking: '🚶',
  microbus: '🚐',
  transfer: '🔁',
  waiting: '⏳',
  other: '➡️',
};

export const MODE_DEFAULT_DURATIONS: Partial<Record<TransportMode, number>> = {
  walking: 15, // required initial estimate
  microbus: 5, // required initial riding estimate (waiting is separate)
};

/** Sensible starting values, explicitly flagged as manual defaults. */
export const DEFAULT_SETTINGS: Omit<AppSettings, 'createdAt' | 'updatedAt'> = {
  id: 'app',
  onboardingComplete: false,
  language: 'en',
  theme: 'dark',
  timeFormat: '12',
  preparationMin: 30,
  arrivalBufferMin: 10,
  reliability: 'balanced',
  routePriority: 'balanced',
  preferredRouteId: null,
  notificationsEnabled: false,
  notifyMinutesBeforeWake: 10,
  notifyMinutesBeforeDeparture: 5,
  dataSaver: false,
  reduceMotion: false,
  lastBackupAt: null,
  backupReminderDays: 14,
  modelVersion: 1,
};

export const RELIABILITY_BUFFER: Record<AppSettings['reliability'], number> = {
  balanced: 0.72,
  high: 0.86,
  maximum: 0.95,
};

export const ROUTE_PRIORITIES: { value: RoutePriority; labelKey: string }[] = [
  { value: 'balanced', labelKey: 'priority.balanced' },
  { value: 'fastest', labelKey: 'priority.fastest' },
  { value: 'reliable', labelKey: 'priority.reliable' },
  { value: 'cheapest', labelKey: 'priority.cheapest' },
  { value: 'least_walking', labelKey: 'priority.leastWalking' },
  { value: 'least_transfers', labelKey: 'priority.leastTransfers' },
];

export const MAX_HISTORY_SAMPLE = 500;
export const MIN_DATA_FOR_PROBABILITY = 5;
export const MIN_DATA_FOR_WEEKDAY_MODEL = 3;
export const DEFAULT_TOTAL_COMMUTE_MIN = 60;
