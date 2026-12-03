export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6; // Sunday = 0, matching Date#getDay

export type TransportMode =
  | 'uber_scooter'
  | 'monorail'
  | 'metro'
  | 'walking'
  | 'microbus'
  | 'transfer'
  | 'waiting'
  | 'other';

export type ReliabilityPreference = 'balanced' | 'high' | 'maximum';

export type RoutePriority =
  | 'fastest'
  | 'reliable'
  | 'cheapest'
  | 'least_walking'
  | 'least_transfers'
  | 'balanced';

export type AppLanguage = 'en' | 'ar';
export type ThemeMode = 'dark' | 'light' | 'system';
export type TimeFormat = '12' | '24';

export type JourneyStatus =
  | 'active'
  | 'completed'
  | 'cancelled'
  | 'planned';

export type ArrivalStatus = 'early' | 'on_time' | 'late' | 'unknown';

export type TimestampKey =
  | 'requestedAt'
  | 'arrivedAt'
  | 'startedAt'
  | 'endedAt'
  | 'enteredAt'
  | 'boardedAt'
  | 'exitedAt'
  | 'waitStartedAt'
  | 'waitEndedAt';

export interface RouteStage {
  id: string;
  mode: TransportMode;
  label: string;
  from?: string;
  to?: string;
  line?: string;
  /** Expected riding/on-foot time in minutes, excluding waiting. */
  durationMin?: number | null;
  /** Expected waiting / station entry time in minutes. */
  waitMin?: number | null;
  /** Extra walking after exiting the vehicle. */
  extraWalkMin?: number | null;
  costEGP?: number;
  notes?: string;
  /** Optional free Google Maps link (opened explicitly by the user). */
  mapsUrl?: string;
}

export interface CommuteRoute {
  id: string;
  name: string;
  stages: RouteStage[];
  isPreferred: boolean;
  isAlternative: boolean;
  color?: string;
  createdAt: string;
  updatedAt: string;
  archived?: boolean;
}

export interface ScheduleEntry {
  id: string;
  weekday: Weekday;
  subject: string;
  startTime: string; // HH:mm, local Cairo time
  endTime: string;
  location: string;
  routeId?: string | null;
  preparationMin?: number | null;
  cancelled?: boolean;
  notes?: string;
}

export type OverrideAction = 'holiday' | 'cancelled' | 'modified' | 'extra';

export interface ScheduleOverride {
  id: string;
  /** YYYY-MM-DD in Africa/Cairo. */
  date: string;
  action: OverrideAction;
  lectureId?: string | null;
  subject?: string;
  startTime?: string;
  endTime?: string;
  location?: string;
  routeId?: string | null;
  preparationMin?: number | null;
  notes?: string;
}

export interface LectureOccurrence {
  lectureId: string;
  date: string;
  subject: string;
  startTime: string;
  endTime: string;
  location: string;
  routeId?: string | null;
  preparationMin: number;
  source: 'weekly' | 'extra';
  cancelled: boolean;
  overrideNote?: string;
}

export interface AppSettings {
  id: 'app';
  onboardingComplete: boolean;
  language: AppLanguage;
  theme: ThemeMode;
  timeFormat: TimeFormat;
  preparationMin: number;
  arrivalBufferMin: number;
  reliability: ReliabilityPreference;
  routePriority: RoutePriority;
  preferredRouteId: string | null;
  notificationsEnabled: boolean;
  notifyMinutesBeforeWake: number;
  notifyMinutesBeforeDeparture: number;
  dataSaver: boolean;
  reduceMotion: boolean;
  lastBackupAt: string | null;
  backupReminderDays: number;
  modelVersion: number;
  createdAt: string;
  updatedAt: string;
}

export interface StageTimestamps {
  requestedAt?: string;
  arrivedAt?: string;
  startedAt?: string;
  endedAt?: string;
  enteredAt?: string;
  boardedAt?: string;
  exitedAt?: string;
  waitStartedAt?: string;
  waitEndedAt?: string;
}

export interface JourneyStageRecord {
  id: string;
  journeyId: string;
  stageId: string;
  order: number;
  mode: TransportMode;
  label: string;
  from?: string;
  to?: string;
  costEGP?: number;
  plannedDurationMin: number | null;
  plannedWaitMin: number | null;
  timestamps: StageTimestamps;
  skipped: boolean;
  notes?: string;
}

export interface JourneyRecord {
  id: string;
  date: string; // YYYY-MM-DD Cairo
  weekday: Weekday;
  routeId: string;
  routeName: string;
  routeStagesSnapshot: RouteStage[];
  scheduleEntryId?: string | null;
  lectureSubject?: string | null;
  lectureStart?: string | null; // HH:mm
  targetArrival?: string | null; // HH:mm
  recommendedDeparture?: string | null; // HH:mm
  recommendedWake?: string | null;
  actualDeparture: string; // ISO instant
  actualArrival?: string | null; // ISO instant
  predictedDurationMin: number;
  predictedDeparture: string; // ISO instant
  predictedArrival: string; // ISO instant
  stagePredictionsSnapshot?: StagePrediction[];
  actualDurationMin?: number | null;
  predictionErrorMin?: number | null;
  delayBufferMin: number;
  confidence: PredictionConfidence;
  costEGP: number;
  status: JourneyStatus;
  arrivalStatus: ArrivalStatus;
  source: 'live' | 'manual';
  notes?: string;
  modelVersion: number;
  createdAt: string;
  updatedAt: string;
}

export interface JourneyWithStages extends JourneyRecord {
  stages: JourneyStageRecord[];
}

export type PredictionMethod =
  | 'baseline'
  | 'route_mean'
  | 'weekday_mean'
  | 'time_neighbors'
  | 'ewma'
  | 'regression'
  | 'ensemble';

export type PredictionConfidence = 'none' | 'low' | 'medium' | 'high';

export interface StagePrediction {
  stageId: string;
  mode: TransportMode;
  label: string;
  minutes: number | null;
  waitMinutes: number | null;
  rideMinutes: number | null;
  walkMinutes: number | null;
  costEGP: number;
  source: 'learned' | 'manual' | 'default' | 'allocated' | 'unknown';
  sampleCount: number;
}

export interface PredictionRecord {
  id: string;
  createdAt: string;
  journeyId?: string | null;
  routeId: string;
  departureISO: string;
  date: string;
  weekday: Weekday;
  predictedDurationMin: number;
  stagePredictions: StagePrediction[];
  delayBufferMin: number;
  confidence: PredictionConfidence;
  method: PredictionMethod;
  methodWeights?: Record<string, number>;
  expectedErrorMin: number | null;
  onTimeProbability: number | null;
  modelVersion: number;
  featureSummary: string;
}

export interface DeparturePlan {
  date: string;
  weekday: Weekday;
  isUniversityDay: boolean;
  lecture: LectureOccurrence | null;
  firstLectureStart: string | null;
  targetArrival: string | null;
  recommendedWake: string | null;
  preparationMin: number;
  recommendedDeparture: string | null;
  predictedJourneyMin: number | null;
  delayBufferMin: number;
  route: CommuteRoute | null;
  alternativeRoute: CommuteRoute | null;
  stagePredictions: StagePrediction[];
  confidence: PredictionConfidence;
  expectedErrorMin: number | null;
  onTimeProbability: number | null;
  lateRisk: 'low' | 'medium' | 'high' | 'unknown';
  method: PredictionMethod;
  reasons: string[];
  departureISO: string | null;
  targetArrivalISO: string | null;
  wakeISO: string | null;
  unallocatedMin: number;
  evaluatedDepartureCandidates: number;
}

export interface RouteRecommendation {
  route: CommuteRoute;
  predictionMin: number;
  reliability: number | null;
  costEGP: number;
  transfers: number;
  walkingMin: number;
  waitMin: number;
  onTimeRate: number | null;
  score: number;
  reasons: string[];
}

export interface WalkingMicrobusComparison {
  walkingRoute: CommuteRoute;
  microbusRoute: CommuteRoute;
  walkingMin: number;
  microbusWaitMin: number;
  microbusRideMin: number;
  microbusExtraWalkMin: number;
  microbusTotalMin: number;
  faster: 'walking' | 'microbus' | 'tie';
  differenceMin: number;
  confidence: PredictionConfidence;
  reason: string;
}

export interface ModelStats {
  id: string;
  modelVersion: number;
  globalMae: number | null;
  globalRmse: number | null;
  bias: number | null;
  onTimeRate: number | null;
  sampleCount: number;
  updatedAt: string;
  methodPerformance: Record<string, { mae: number; count: number }>;
  residuals: number[];
}

export interface ModelVersionRecord {
  id: string;
  version: number;
  createdAt: string;
  reason: string;
  sampleCount: number;
  mae: number | null;
  summary: string;
}

export interface StationRecord {
  id: string;
  name: string;
  mode: TransportMode;
  line?: string;
  createdAt: string;
}

export interface BackupMeta {
  id: 'meta';
  lastExportAt: string | null;
  lastRestoreAt: string | null;
  reminderDismissedAt: string | null;
}

export interface AppBackup {
  format: 'smartcommute-backup';
  version: 1;
  exportedAt: string;
  appVersion: string;
  settings: AppSettings;
  schedules: ScheduleEntry[];
  overrides: ScheduleOverride[];
  routes: CommuteRoute[];
  journeys: JourneyRecord[];
  journeyStages: JourneyStageRecord[];
  predictions: PredictionRecord[];
  modelStats: ModelStats[];
  modelVersions: ModelVersionRecord[];
  backupMeta: BackupMeta[];
}

export interface RoutePrediction {
  routeId: string;
  durationMin: number;
  stagePredictions: StagePrediction[];
  waitMin: number;
  walkingMin: number;
  transfers: number;
  costEGP: number;
  confidence: PredictionConfidence;
  expectedErrorMin: number | null;
  method: PredictionMethod;
  sampleCount: number;
  onTimeProbability: number | null;
  unallocatedMin: number;
  reliability: number | null;
  onTimeRate: number | null;
  departureISO: string;
  departureMinuteOfDay: number;
}

export interface LearnedStageStats {
  stageId: string;
  mode: TransportMode;
  count: number;
  meanDuration: number;
  waitMean: number | null;
  rideMean: number | null;
  walkMean: number | null;
  waitSamples: number;
  rideSamples: number;
  p70: number;
  p90: number;
  lastObserved: string;
}
