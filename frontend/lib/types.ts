/**
 * Domain types shared by the UI. They follow docs/Data_API_Interface.md (§5),
 * so the mock layer (lib/mock) can be swapped for real API calls in lib/api.ts.
 */

export type Severity = "nominal" | "caution" | "critical";
export type DataOrigin =
  | "manual"
  | "simulated_device"
  | "real_device"
  | "historical_dataset"
  | "derived"
  | "predicted";
export type Quality = "valid" | "suspect" | "missing";
export type Period = "24h" | "7d" | "30d" | "custom";

export type MetricKey =
  | "heart_rate"
  | "respiratory_rate"
  | "spo2"
  | "blood_pressure"
  | "body_temperature"
  | "sleep_duration"
  | "sleep_quality"
  | "fatigue"
  | "mood"
  | "stress"
  | "exercise_duration"
  | "perceived_exertion"
  | "recovery_hr_1min"
  | "hydration"
  | "body_mass"
  | "co2"
  | "o2_partial_pressure"
  | "cabin_pressure"
  | "cabin_temperature"
  | "humidity"
  | "radiation_dose_cumulative"
  | "radiation_dose_rate"
  | "ambient_radiation_rate";

export type Category =
  | "vitals"
  | "sleep_mind"
  | "activity"
  | "environment"
  | "device";

export type Mission = {
  id: string;
  name: string;
  /** Mission start (day 1) — MET and "Mission day 120" are derived from it. */
  startedAt: string;
  crewCount: number;
};

export type Astronaut = {
  id: string; // "AX-01"
  firstname: string;
  lastname: string;
  initials: string;
  role: string;
  missionId: string;
};

/** A validated alert threshold of the mission (environment readings), set by the onboard doctor. */
export type EnvironmentThreshold = {
  id: string;
  metric: string;
  low: number;
  high: number;
  note: string | null;
  validatedBy: string;
  validatedAt: string;
};

/** The four vitals (Figma V2 · 04), the trend grid of the vitals screen. */
export type VitalMetric = "heart_rate" | "spo2" | "blood_pressure" | "respiratory_rate";

export type Source = {
  kind: "device" | "manual" | "import";
  deviceId?: string;
  /** Human label, e.g. "Watch (simulated)". */
  label: string;
};

export type PersonalReference = {
  metric: MetricKey;
  low: number;
  high: number;
  unit: string;
  window: "30d";
  method: string;
};

export type Measurement = {
  id: string;
  astronautId: string;
  metric: MetricKey;
  /** null when quality === "missing" — never replaced by an estimate. */
  value: number | null;
  /** Composite values, e.g. blood pressure { systolic, diastolic }. */
  components?: Record<string, number>;
  unit: string;
  measuredAt: string;
  receivedAt: string;
  origin: DataOrigin;
  source: Source;
  quality: Quality;
  qualityReason?: string;
  requestId?: string;
};

export type LatestValue = Measurement & {
  reference?: PersonalReference;
  position?: "below" | "within" | "above";
  /** e.g. blood pressure "reading expected at 15:00". */
  nextExpectedAt?: string;
};

export type SeriesPoint = {
  at: string;
  value: number | null;
  min?: number;
  max?: number;
  count?: number;
};

export type MetricSeries = {
  metric: MetricKey;
  unit: string;
  period: Period;
  bucket?: string;
  points: SeriesPoint[];
  reference?: PersonalReference;
  summary: { avg: number; min: number; max: number; points: number };
  annotations?: { at: string; label: string }[];
};

export type CrewMemberSummary = {
  astronaut: Astronaut;
  status: Severity;
  /** Plain-language status line (V2), e.g. "Sleep to watch". */
  statusLabel: string;
  headline: string | null;
  latest: {
    heartRate: number | null;
    spo2: number | null;
    sleepLastNightMin: number | null;
  };
  pendingRequests: number;
  /** Plain-language pending line (V2), e.g. "2 things to do today". */
  pendingLabel: string;
  lastSyncAt: string | null;
};

export type Alert = {
  id: string;
  astronautId: string;
  category: Category;
  severity: Exclude<Severity, "nominal">;
  kind: "validated_rule" | "experimental_trend";
  title: string;
  /** Short plain-language sentence (V2). */
  summary: string;
  message: string;
  evidence?: {
    metric: MetricKey;
    window: string;
    observed: number;
    reference: number;
    delta: number;
    unit: string;
  };
  origin: DataOrigin;
  source: string;
  raisedAt: string;
  acknowledgedAt: string | null;
  acknowledgedBy: string | null;
  escalatedAt: string | null;
};

export type RequestStatus = "pending" | "completed" | "skipped" | "overdue";

export type DataRequest = {
  id: string;
  ruleId: string | null;
  metric: MetricKey | "questionnaire.daily_wellbeing";
  title: string;
  dueAt: string;
  status: RequestStatus;
  completedAt: string | null;
  skippedAt: string | null;
  reason: string;
  progress?: { current: number; target: number; unit: string };
};

export type ReminderRule = {
  id: string;
  metric: DataRequest["metric"];
  label: string;
  cadence: "daily" | "every_n_hours" | "on_wake" | "weekly";
  everyHours?: number;
  time?: string;
  window?: { from: string; to: string };
  weekday?: number;
  /** Plain-language sentence (V2), e.g. "Every day at 12:00". */
  sentence: string;
  condition?: string;
  isMedicalProtocol: boolean;
  active: boolean;
};

export type WellbeingKey = "fatigue" | "mood" | "stress" | "sleep_quality";

export type QuestionnaireDefinition = {
  id: "daily_wellbeing";
  version: number;
  questions: {
    key: WellbeingKey;
    label: string;
    help: string;
    scale: { min: 1; max: 5; minLabel: string; maxLabel: string };
  }[];
};

export type QuestionnaireResponse = {
  id: string;
  requestId: string | null;
  dueAt: string;
  answeredAt: string | null;
  syncedAt: string | null;
  answers: Partial<Record<WellbeingKey, number>>;
  note?: string;
  status: "completed" | "skipped" | "overdue" | "pending_sync";
};

export type SleepNight = {
  /** Date of the morning the night ends. */
  date: string;
  durationMin: number | null;
  bedAt: string | null;
  wakeAt: string | null;
  perceivedQuality: number | null;
  origin: DataOrigin;
  source: string;
};

export type ForecastPoint = { at: string; value: number; lower: number; upper: number };

export type Forecast = {
  metric: MetricKey;
  experimental: true;
  method: "linear_regression" | "sleep_autoregression";
  trainingWindow: string;
  horizon: number;
  generatedAt: string;
  points: ForecastPoint[];
};

export type ExerciseDay = {
  date: string;
  minutes: number | null;
  goal: number;
  restDay: boolean;
  inProgress: boolean;
};

export type ExerciseSession = {
  id: string;
  startedAt: string;
  type: string;
  durationMin: number;
  avgHeartRate: number | null;
  /** null = "not reported" (absence, not zero). */
  perceivedExertion: number | null;
  origin: DataOrigin;
  source: string;
};

export type HydrationEntry = {
  id: string;
  at: string;
  drink: string;
  volumeMl: number;
};

export type HydrationDay = {
  date: string;
  totalMl: number;
  goalMl: number;
  entries: HydrationEntry[];
  nextRequestAt: string | null;
};

export type EnvironmentReading = {
  metric: MetricKey;
  label: string;
  value: number | null;
  unit: string;
  at: string;
  avg24h: number | null;
  module: string;
  origin: DataOrigin;
  quality: Quality;
};

export type ModuleStatus = {
  module: string;
  label: string;
  sensorId: string;
  simulated: boolean;
  status: "nominal" | "partial" | "offline";
  lastReadingAt: string | null;
  values: { co2: number | null; temperature: number | null; humidity: number | null };
};

export type RadiationStatus = {
  cumulativeDoseMGy: number;
  since: string;
  missionDay: number;
  doseRateUGyH: number;
  dailyAvgMGy: number;
  dosimeter: { id: string; status: "ok" | "weak_signal" | "offline"; lastPacketAt: string };
  ambientRateUGyH: number;
};

export type Device = {
  id: string;
  kind: "watch" | "vest" | "oximeter" | "dosimeter" | "env_sensor" | "manual";
  label: string;
  simulated: boolean;
  status: "connected" | "weak_signal" | "offline" | "manual";
  lastSeenAt: string | null;
};

export type MedicalResult = {
  parameter: string;
  value: number | string;
  unit: string;
  labRange: { low?: number; high?: number; text: string };
  labFlag: "within" | "below" | "above" | null;
};

export type MedicalRecord = {
  id: string;
  type: "lab" | "imaging" | "cognitive" | "observation" | "reference_exam";
  title: string;
  performedAt: string;
  preflight: boolean;
  source: "import" | "entry";
  sourceLabel: string;
  author: string;
  status: "new" | "read";
  attachments: { kind: "pdf" | "image"; count: number; sizeBytes?: number; pages?: number }[];
  syncStatus: "synced" | "pending";
  summary: string;
  reference?: string;
  results?: MedicalResult[];
  notes?: { id: string; author: string; at: string; text: string }[];
};

/** Usual sleep hours, "HH:MM" UTC (station clock): applied to every night until confirmed or adjusted. */
export type SleepSchedule = { bedtime: string; wakeTime: string };

export type UserSettings = {
  defaultPeriod: Exclude<Period, "custom">;
  /** Null until the astronaut sets it (lib/sleep-schedule.ts). */
  sleepSchedule: SleepSchedule | null;
  privacy: {
    questionnaireVisibility: "me_and_medical_team";
    shareReadinessWithCommand: boolean;
    offlineRetentionDays: number;
    sessionLockMinutes: number;
  };
};

/** Gridstack layout item persisted per astronaut (docs DashboardWidget). */
export type WidgetId =
  | "heart-rate"
  | "spo2"
  | "blood-pressure"
  | "respiration"
  | "hr-trend-7d"
  | "sleep"
  | "mood"
  | "forecast-sleep"
  | "activity"
  | "hydration"
  | "habitat"
  | "radiation"
  | "pending-requests";

export type DashboardWidget = {
  id: WidgetId;
  x: number;
  y: number;
  w: number;
  h: number;
  visible: boolean;
  period: Period;
};

export type WidgetCatalogItem = {
  id: WidgetId;
  label: string;
  category: string;
  default: { w: number; h: number };
  min: { w: number; h: number };
  max: { w: number; h: number };
};

export type SyncStatus = {
  online: boolean;
  pendingCount: number;
  lastSyncAt: string;
  sensors: { active: number; total: number };
};
