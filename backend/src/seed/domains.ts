import { and, eq, gte, inArray, like, lt, or } from "drizzle-orm";
import { db } from "../db";
import {
  addDays,
  atClock,
  DAY_MS,
  formatClock,
  MINUTE_MS,
  parseClock,
  utcDayKey,
  utcDayStart,
} from "../models/calendar";
import { ReminderCadence, ReminderRule } from "../models/reminder-rule";
import {
  alert,
  dataRequest,
  exerciseSession,
  MedicalDocument,
  medicalNote,
  medicalRecord,
  MedicalRecordDetails,
  medicalResult,
  reminderRule,
} from "../schemas";
import {
  MedicalDocumentStore,
  medicalDocumentStore,
} from "../services/medical-documents";
import { dataRequestService } from "../services/reminders";
import { CREW } from "./scenario";

/**
 * Seed hook for the domains persisted by the alerts / reminders / requests /
 * medical records / exercise sessions work. `src/seed.ts` calls it after the
 * ARTEMIS-5 crew and telemetry are seeded. Implementations must be idempotent.
 */
export type SeedContext = {
  missionId: string;
  /** Seed "now" — the demo scenario is anchored on this instant. */
  now: Date;
  /** Crew by astronaut code ("AX-01"…) → user id. */
  astronauts: { code: string; userId: string }[];
};

/**
 * The frontend demo (frontend/lib/mock) is frozen at this instant. Alerts and
 * medical records keep the same distance to `ctx.now`. Calendar views (today's
 * requests, 14 days of exercise) stay on calendar days: the reminder clock
 * times of the scenario ("12:00", "15:00") move by the seed's time-of-day
 * offset, rounded to 5 minutes, so the story at seed time matches the mock
 * (questionnaire 2 h late, blood pressure due within the hour).
 */
const MOCK_NOW = Date.parse("2026-11-14T14:06:00Z");
const MOCK_TIME_OF_DAY = 14 * 60 + 6;

/** Maps mock clock times ("12:00") onto the seed's time of day, within the day. */
const scenarioClock = (now: Date) => {
  const delta =
    Math.round((now.getUTCHours() * 60 + now.getUTCMinutes() - MOCK_TIME_OF_DAY) / 5) * 5;
  const clock = (value: string) =>
    formatClock(Math.min(23 * 60 + 59, Math.max(0, parseClock(value)! + delta)));
  return { clock, at: (day: string, value: string) => atClock(day, parseClock(clock(value))!) };
};

/** "AX-01" → "ax01", used in deterministic seed ids (e.g. "rr-wellbeing-ax01"). */
const slug = (code: string) => code.toLowerCase().replace(/[^a-z0-9]/g, "");

export async function seedPersistenceDomains(ctx: SeedContext): Promise<void> {
  const crew = new Map(ctx.astronauts.map((member) => [member.code, member.userId]));
  const shift = (iso: string) => new Date(ctx.now.getTime() + Date.parse(iso) - MOCK_NOW);
  try {
    await seedAlerts(ctx, crew, shift);
    await seedRemindersAndRequests(ctx, crew, shift);
    await seedExercise(ctx, crew);
    await seedMedicalRecords(crew, shift);
  } finally {
    medicalDocumentStore.destroy();
  }
}

/* ---------------------------------------------------------------- alerts */

async function seedAlerts(
  ctx: SeedContext,
  crew: Map<string, string>,
  shift: (iso: string) => Date,
) {
  const alerts = [
    {
      id: "al-spo2-ax03",
      code: "AX-03",
      category: "vitals",
      severity: "critical",
      kind: "experimental_trend",
      title: "SpO₂ bas 91 %",
      summary: "SpO₂ à 91 %, la mesure est à refaire",
      message:
        "Dernière mesure de SpO₂ à 91 %, sous la référence personnelle (97–99 %). Refaire la mesure au repos.",
      evidence: null,
      origin: "simulated_device",
      source: "Oxymètre (simulé)",
      raisedAt: "2026-11-14T13:58:11Z",
      acknowledged: null,
    },
    {
      id: "al-sleep-ax01",
      code: "AX-01",
      category: "sleep_mind",
      severity: "caution",
      kind: "experimental_trend",
      title: "Durée de sommeil en baisse depuis 5 nuits",
      summary: "Sommeil plus court depuis 5 nuits",
      message:
        "Moyenne de 5 h 12 sur les 5 dernières nuits, contre 6 h 50 pour votre référence personnelle (30 jours). Cette tendance mérite une vérification ; ce n'est pas un diagnostic.",
      evidence: {
        metric: "sleep_duration",
        window: "5 nuits",
        observed: 312,
        reference: 410,
        delta: -98,
        unit: "min",
      },
      origin: "simulated_device",
      source: "Montre (simulée)",
      raisedAt: "2026-11-14T13:54:02Z",
      acknowledged: { at: "2026-11-14T13:55:30Z", by: "AX-01" },
    },
    {
      id: "al-hydration-ax05",
      code: "AX-05",
      category: "activity",
      severity: "caution",
      kind: "experimental_trend",
      title: "Hydratation sous l'objectif du jour",
      summary: "Hydratation à 1,1 L sur 2,5 L",
      message: "1,1 L déclarés sur un objectif personnel de 2,5 L à 13:32.",
      evidence: null,
      origin: "manual",
      source: "Saisie",
      raisedAt: "2026-11-14T13:32:40Z",
      acknowledged: { at: "2026-11-14T13:40:00Z", by: "AX-05" },
    },
  ];

  await db.delete(alert).where(inArray(alert.id, alerts.map((item) => item.id)));
  const rows = alerts.flatMap((item) => {
    const astronautId = crew.get(item.code);
    if (!astronautId) return [];
    const acknowledgedBy = item.acknowledged ? crew.get(item.acknowledged.by) : undefined;
    return [
      {
        id: item.id,
        astronautId,
        missionId: ctx.missionId,
        category: item.category,
        severity: item.severity,
        kind: item.kind,
        title: item.title,
        summary: item.summary,
        message: item.message.replace("13:32", formatClockOf(shift("2026-11-14T13:32:40Z"))),
        evidence: item.evidence,
        origin: item.origin,
        source: item.source,
        raisedAt: shift(item.raisedAt),
        acknowledgedAt: item.acknowledged && acknowledgedBy ? shift(item.acknowledged.at) : null,
        acknowledgedBy: item.acknowledged ? (acknowledgedBy ?? null) : null,
      },
    ];
  });
  if (rows.length) await db.insert(alert).values(rows);
}

const formatClockOf = (date: Date) =>
  formatClock(date.getUTCHours() * 60 + date.getUTCMinutes());

/* ------------------------------------------------- reminders & requests */

type RuleKey = "wellbeing" | "bp" | "hydration" | "sleepQuality" | "bodyMass";

const ruleTemplates: Record<
  RuleKey,
  {
    metric: string;
    label: string;
    cadence: ReminderCadence;
    everyHours?: number;
    time?: string;
    window?: { from: string; to: string };
    weekday?: number;
    condition?: string;
    isMedicalProtocol: boolean;
    active: boolean;
  }
> = {
  wellbeing: {
    metric: "questionnaire.daily_wellbeing",
    label: "Questionnaire fatigue & humeur",
    cadence: "daily",
    time: "12:00",
    condition: "Relance après 2 h sans réponse",
    isMedicalProtocol: false,
    active: true,
  },
  bp: {
    metric: "blood_pressure",
    label: "Pression artérielle",
    cadence: "daily",
    time: "15:00",
    isMedicalProtocol: true,
    active: true,
  },
  // The mock says 08:00–20:00 but shows the open request at 15:00; a 09:00
  // start keeps that request on a 3-hour slot.
  hydration: {
    metric: "hydration",
    label: "Hydratation",
    cadence: "every_n_hours",
    everyHours: 3,
    window: { from: "09:00", to: "21:00" },
    condition: "Préférence perso. : rappel si < 50 % de l'objectif à 14:00",
    isMedicalProtocol: false,
    active: true,
  },
  sleepQuality: {
    metric: "sleep_quality",
    label: "Qualité du sommeil",
    cadence: "on_wake",
    isMedicalProtocol: false,
    active: true,
  },
  bodyMass: {
    metric: "body_mass",
    label: "Masse corporelle",
    cadence: "weekly",
    weekday: 1,
    time: "07:00",
    isMedicalProtocol: true,
    active: false,
  },
};

/** Scenario rules whose clock times follow the seed's time of day. */
const anchoredRules = new Set<RuleKey>(["wellbeing", "bp", "hydration"]);

/** A scenario outcome on today's slot of a rule: completed at `at` (mock clock). */
type Outcome = { rule: RuleKey; slot?: string; at: string; dueAt?: string };

const crewPlans: Record<string, { rules: RuleKey[]; outcomes: Outcome[] }> = {
  "AX-01": {
    rules: ["wellbeing", "bp", "hydration", "sleepQuality", "bodyMass"],
    outcomes: [
      { rule: "sleepQuality", at: "05:20", dueAt: "05:00" },
      { rule: "hydration", slot: "09:00", at: "09:58" },
      { rule: "hydration", slot: "12:00", at: "12:30" },
      // wellbeing (12:00) stays unanswered → overdue; blood pressure due 15:00.
    ],
  },
  "AX-02": {
    rules: ["wellbeing", "sleepQuality"],
    outcomes: [
      { rule: "sleepQuality", at: "06:10", dueAt: "06:00" },
      { rule: "wellbeing", at: "12:14" },
    ],
  },
  "AX-03": {
    rules: ["wellbeing", "sleepQuality"],
    outcomes: [
      { rule: "sleepQuality", at: "05:45", dueAt: "05:30" },
      { rule: "wellbeing", at: "12:40" },
    ],
  },
  "AX-04": {
    rules: ["wellbeing", "sleepQuality"],
    outcomes: [{ rule: "sleepQuality", at: "06:30", dueAt: "06:15" }],
  },
  "AX-05": {
    rules: ["wellbeing", "sleepQuality", "hydration"],
    outcomes: [
      { rule: "sleepQuality", at: "06:00", dueAt: "05:45" },
      { rule: "hydration", slot: "09:00", at: "09:40" },
      { rule: "wellbeing", at: "12:05" },
      { rule: "hydration", slot: "12:00", at: "13:32" },
    ],
  },
  "AX-06": {
    rules: ["wellbeing", "sleepQuality"],
    outcomes: [
      { rule: "sleepQuality", at: "06:40", dueAt: "06:30" },
      { rule: "wellbeing", at: "12:20" },
    ],
  },
};

/** Elena's questionnaire history (frontend mock `questionnaires`). */
const wellbeingHistory = [
  { daysAgo: 1, status: "completed", at: "21:10" },
  { daysAgo: 2, status: "completed", at: "21:05" },
  { daysAgo: 3, status: "skipped", at: "21:00" },
  { daysAgo: 4, status: "completed", at: "21:15" },
  { daysAgo: 5, status: "completed", at: "21:08" },
] as const;

const ruleId = (key: RuleKey, code: string) =>
  `rr-${key.replace(/[A-Z]/g, (char) => `-${char.toLowerCase()}`)}-${slug(code)}`;

async function seedRemindersAndRequests(
  ctx: SeedContext,
  crew: Map<string, string>,
  shift: (iso: string) => Date,
) {
  const today = utcDayKey(ctx.now);
  const todayStart = utcDayStart(today);
  const { clock, at } = scenarioClock(ctx.now);
  const template = (key: RuleKey) => {
    const base = ruleTemplates[key];
    if (!anchoredRules.has(key)) return base;
    return {
      ...base,
      ...(base.time ? { time: clock(base.time) } : {}),
      ...(base.window ? { window: { from: clock(base.window.from), to: clock(base.window.to) } } : {}),
    };
  };

  for (const [code, plan] of Object.entries(crewPlans)) {
    const userId = crew.get(code);
    if (!userId) continue;
    const ids = plan.rules.map((key) => ruleId(key, code));

    // Reset the scenario window (history + today) of the seeded rules.
    await db
      .delete(dataRequest)
      .where(
        and(
          inArray(dataRequest.ruleId, ids),
          gte(dataRequest.dueAt, utcDayStart(addDays(today, -7))),
          lt(dataRequest.dueAt, new Date(todayStart.getTime() + DAY_MS)),
        ),
      );

    for (const [index, key] of plan.rules.entries()) {
      const rule = new ReminderRule({
        ...template(key),
        userId,
        // Active from today: earlier days only hold the explicit history below.
        activeSince: todayStart,
      });
      // Staggered creation times keep the settings list in the mock's order.
      const values = {
        ...rule.toDatabase(),
        createdAt: new Date(ctx.now.getTime() + index),
        updatedAt: ctx.now,
      };
      await db
        .insert(reminderRule)
        .values({ id: ruleId(key, code), ...values })
        .onConflictDoUpdate({ target: reminderRule.id, set: values });
    }

    await dataRequestService.materialize(userId, today, ctx.now);

    for (const outcome of plan.outcomes) {
      const completedAt = at(today, outcome.at);
      if (completedAt.getTime() > ctx.now.getTime()) continue;
      await db
        .update(dataRequest)
        .set({
          status: "completed",
          completedAt,
          completedBy: `seed-${ruleId(outcome.rule, code)}`,
          ...(outcome.dueAt ? { dueAt: at(today, outcome.dueAt) } : {}),
        })
        .where(
          and(
            eq(dataRequest.ruleId, ruleId(outcome.rule, code)),
            eq(dataRequest.slotKey, outcome.slot ? `${today}T${clock(outcome.slot)}` : today),
          ),
        );
    }
  }

  // Questionnaire history for every personal sleep screen.
  for (const [code, userId] of crew) {
    const wellbeing = new ReminderRule({ ...template("wellbeing"), userId });
    const bp = new ReminderRule({ ...template("bp"), userId });
    const history = [
      ...wellbeingHistory.map((entry) => {
        const day = addDays(today, -entry.daysAgo);
        return {
          rule: wellbeing,
          id: ruleId("wellbeing", code),
          day,
          status: entry.status,
          at: at(day, entry.at),
        };
      }),
      ...(code === "AX-01" ? [{
        rule: bp,
        id: ruleId("bp", "AX-01"),
        day: addDays(today, -1),
        status: "completed" as const,
        at: at(addDays(today, -1), "15:02"),
      }] : []),
    ];
    await db.insert(dataRequest).values(
      history.map((entry) => ({
        userId,
        ruleId: entry.id,
        slotKey: entry.day,
        metric: entry.rule.metric,
        title: entry.rule.label,
        reason: entry.rule.reason(),
        dueAt: entry.rule.slotsOnDay(entry.day)[0].dueAt,
        status: entry.status,
        completedAt: entry.status === "completed" ? entry.at : null,
        completedBy: entry.status === "completed" ? `seed-${entry.id}-${entry.day}` : null,
        skippedAt: entry.status === "skipped" ? entry.at : null,
        createdAt: utcDayStart(entry.day),
      })),
    );
  }

  // Ad-hoc request raised with the SpO₂ alert: "1 mesure à refaire".
  const amara = crew.get("AX-03");
  await db.delete(dataRequest).where(eq(dataRequest.id, "rq-ax03-spo2-recheck"));
  if (amara) {
    const raisedAt = shift("2026-11-14T13:58:11Z");
    await db.insert(dataRequest).values({
      id: "rq-ax03-spo2-recheck",
      userId: amara,
      ruleId: null,
      slotKey: null,
      metric: "spo2",
      title: "SpO₂ à refaire",
      reason: `Mesure à refaire au repos après l'alerte SpO₂ de ${formatClockOf(raisedAt)}.`,
      dueAt: new Date(raisedAt.getTime() + 15 * MINUTE_MS),
      createdAt: raisedAt,
    });
  }
}

/* -------------------------------------------------------------- exercise */

type SessionSeed = {
  type: string;
  clock: string;
  minutes: number;
  hr: number | null;
  rpe: number | null;
};

const T = "treadmill";
const A = "ared";
const C = "cycle";

/**
 * Elena's last 14 days (index 0 = 13 days ago, 13 = today): daily totals
 * 58 62 45 70 61 (rest) 52 66 48 60 57 63 44 41, as in the mock chart.
 */
const elenaDays: (SessionSeed[] | "rest")[] = [
  [
    { type: T, clock: "09:00", minutes: 30, hr: 126, rpe: 6 },
    { type: A, clock: "16:00", minutes: 28, hr: 114, rpe: 7 },
  ],
  [
    { type: C, clock: "09:00", minutes: 30, hr: 118, rpe: 5 },
    { type: A, clock: "16:00", minutes: 32, hr: 116, rpe: 7 },
  ],
  [{ type: A, clock: "16:00", minutes: 45, hr: 119, rpe: 7 }],
  [
    { type: T, clock: "09:00", minutes: 40, hr: 130, rpe: 6 },
    { type: C, clock: "16:00", minutes: 30, hr: 115, rpe: null },
  ],
  [
    { type: C, clock: "09:00", minutes: 30, hr: 117, rpe: 5 },
    { type: A, clock: "16:00", minutes: 31, hr: 113, rpe: 6 },
  ],
  "rest",
  [{ type: C, clock: "09:00", minutes: 52, hr: 117, rpe: 5 }],
  [
    { type: T, clock: "09:00", minutes: 36, hr: 129, rpe: 6 },
    { type: A, clock: "16:00", minutes: 30, hr: 118, rpe: 7 },
  ],
  [{ type: T, clock: "09:00", minutes: 48, hr: 124, rpe: null }],
  [
    { type: T, clock: "09:00", minutes: 30, hr: 125, rpe: 5 },
    { type: C, clock: "16:00", minutes: 30, hr: 112, rpe: 6 },
  ],
  [
    { type: C, clock: "09:15", minutes: 12, hr: 104, rpe: null },
    { type: A, clock: "15:45", minutes: 45, hr: 121, rpe: 7 },
  ],
  [
    { type: C, clock: "09:00", minutes: 25, hr: 109, rpe: null },
    { type: T, clock: "16:10", minutes: 38, hr: 131, rpe: 6 },
  ],
  [{ type: A, clock: "16:00", minutes: 44, hr: 112, rpe: 7 }],
  [{ type: T, clock: "09:30", minutes: 41, hr: 128, rpe: 6 }],
];

/** Other crew members: one session a day, `null` = planned rest day. */
const crewDays: Record<string, (number | null)[]> = {
  "AX-02": [55, 60, 62, null, 58, 61, 64, 59, 60, 63, null, 57, 62, 30],
  "AX-03": [48, 52, null, 50, 55, 47, 60, 52, null, 49, 51, 58, 46, 25],
  "AX-04": [62, 65, 60, 61, null, 66, 63, 60, 62, 64, 61, null, 65, 45],
  "AX-05": [40, 45, 38, null, 42, 47, 35, 44, null, 41, 39, 46, 37, 20],
  "AX-06": [60, 62, 64, 61, 63, null, 65, 60, 62, 61, 66, 63, null, 50],
};

async function seedExercise(ctx: SeedContext, crew: Map<string, string>) {
  const today = utcDayKey(ctx.now);
  const { at } = scenarioClock(ctx.now);
  if (!crew.size) return;
  // Seeded ids are deterministic per astronaut code: delete them whoever owns
  // them, so a re-created account never collides with an earlier run.
  await db
    .delete(exerciseSession)
    .where(or(...[...crew.keys()].map((code) => like(exerciseSession.id, `ex-${slug(code)}-%`))));

  const rows: (typeof exerciseSession.$inferInsert)[] = [];
  const add = (code: string, userId: string, dayIndex: number, sessions: SessionSeed[] | "rest") => {
    const day = addDays(today, dayIndex - 13);
    const prefix = `ex-${slug(code)}-${day}`;
    if (sessions === "rest") {
      rows.push({ id: `${prefix}-rest`, userId, type: "rest", status: "rest", startedAt: utcDayStart(day) });
      return;
    }
    sessions.forEach((session, index) => {
      const startedAt = at(day, session.clock);
      // Never seed a finished session that ends after "now".
      if (startedAt.getTime() + session.minutes * MINUTE_MS > ctx.now.getTime()) return;
      rows.push({
        id: `${prefix}-${index + 1}`,
        userId,
        type: session.type,
        status: "completed",
        startedAt,
        durationMin: session.minutes,
        avgHeartRate: session.hr,
        perceivedExertion: session.rpe,
        exertionAt:
          session.rpe === null
            ? null
            : new Date(startedAt.getTime() + (session.minutes + 7) * MINUTE_MS),
      });
    });
  };
  const plan = (code: string, userId: string, clock: string) => {
    let day = today;
    if (at(day, clock).getTime() <= ctx.now.getTime()) day = addDays(day, 1);
    rows.push({
      id: `ex-${slug(code)}-${day}-planned`,
      userId,
      type: A,
      status: "planned",
      startedAt: at(day, clock),
      durationMin: 45,
    });
  };

  const elena = crew.get("AX-01");
  if (elena) {
    elenaDays.forEach((sessions, index) => add("AX-01", elena, index, sessions));
    plan("AX-01", elena, "16:00");
  }
  Object.entries(crewDays).forEach(([code, minutes], member) => {
    const userId = crew.get(code);
    if (!userId) return;
    minutes.forEach((value, index) =>
      add(
        code,
        userId,
        index,
        value === null
          ? "rest"
          : [
              {
                type: [T, A, C][(index + member) % 3],
                clock: formatClock(8 * 60 + member * 30),
                minutes: value,
                hr: 108 + ((value * 7 + member) % 22),
                rpe: index % 4 === 0 ? null : 5 + (value % 3),
              },
            ],
      ),
    );
    plan(code, userId, formatClock(16 * 60 + (member + 1) * 20));
  });
  if (rows.length) await db.insert(exerciseSession).values(rows);
}

/* ------------------------------------------------------- medical records */

type RecordSeed = {
  suffix: string;
  type: string;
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
  details?: MedicalRecordDetails;
  pdfPages?: string[][];
  results?: {
    parameter: string;
    value: number;
    unit: string;
    low: number;
    high: number;
    text: string;
    flag: "within" | "below" | "above";
  }[];
  notes?: { author: string; at: string; text: string }[];
};

const elenaRecords: RecordSeed[] = [
  {
    suffix: "1108",
    type: "lab",
    title: "Bilan sanguin",
    performedAt: "2026-11-08T07:40:00Z",
    preflight: false,
    source: "import",
    sourceLabel: "Import · laboratoire de bord",
    author: "E. Vasquez",
    status: "new",
    attachments: [{ kind: "pdf", count: 1, pages: 3, sizeBytes: 412_000 }],
    syncStatus: "pending",
    summary: "PDF 3 p. · 12 paramètres",
    reference: "LAB-2026-1108-01",
    details: { analyzer: "Analyseur hématologique de bord", importedBy: "E. Vasquez" },
    pdfPages: [
      ["Bilan sanguin - LAB-2026-1108-01", "Document de démonstration (valeurs fictives)", "Page 1 / 3 : hématologie"],
      ["Page 2 / 3 : biochimie"],
      ["Page 3 / 3 : vitamines et minéraux"],
    ],
    results: [
      { parameter: "Hémoglobine", value: 13.6, unit: "g/dL", low: 12, high: 16, text: "12.0 – 16.0", flag: "within" },
      { parameter: "Hématocrite", value: 40.2, unit: "%", low: 36, high: 46, text: "36 – 46", flag: "within" },
      { parameter: "Leucocytes", value: 6.1, unit: "10⁹/L", low: 4, high: 10, text: "4.0 – 10.0", flag: "within" },
      { parameter: "Plaquettes", value: 245, unit: "10⁹/L", low: 150, high: 400, text: "150 – 400", flag: "within" },
      { parameter: "Glycémie à jeun", value: 5.1, unit: "mmol/L", low: 3.9, high: 5.8, text: "3.9 – 5.8", flag: "within" },
      { parameter: "Créatinine", value: 68, unit: "µmol/L", low: 45, high: 90, text: "45 – 90", flag: "within" },
      { parameter: "Calcium total", value: 2.38, unit: "mmol/L", low: 2.15, high: 2.55, text: "2.15 – 2.55", flag: "within" },
      { parameter: "Vitamine D (25-OH)", value: 52, unit: "nmol/L", low: 75, high: 250, text: "75 – 250", flag: "below" },
      { parameter: "Sodium", value: 140, unit: "mmol/L", low: 135, high: 145, text: "135 – 145", flag: "within" },
      { parameter: "Potassium", value: 4.2, unit: "mmol/L", low: 3.5, high: 5.1, text: "3.5 – 5.1", flag: "within" },
      { parameter: "Ferritine", value: 65, unit: "µg/L", low: 15, high: 150, text: "15 – 150", flag: "within" },
      { parameter: "Magnésium", value: 0.85, unit: "mmol/L", low: 0.7, high: 1.05, text: "0.70 – 1.05", flag: "within" },
    ],
  },
  {
    suffix: "1102",
    type: "cognitive",
    title: "Test de vigilance",
    performedAt: "2026-11-02T10:00:00Z",
    preflight: false,
    source: "entry",
    sourceLabel: "Saisie",
    author: "E. Vasquez",
    status: "read",
    attachments: [],
    syncStatus: "synced",
    summary: "Score 46/50 · temps de réaction 312 ms",
  },
  {
    suffix: "1028",
    type: "imaging",
    title: "Échographie cardiaque",
    performedAt: "2026-10-28T09:00:00Z",
    preflight: false,
    source: "import",
    sourceLabel: "Import",
    author: "A. Okafor",
    status: "read",
    attachments: [
      { kind: "pdf", count: 1 },
      { kind: "image", count: 12 },
    ],
    syncStatus: "synced",
    summary: "Compte rendu + 12 images",
    pdfPages: [["Échographie cardiaque - compte rendu", "Document de démonstration"]],
  },
  {
    suffix: "1015",
    type: "observation",
    title: "Observation équipe médicale",
    performedAt: "2026-10-15T16:00:00Z",
    preflight: false,
    source: "entry",
    sourceLabel: "Saisie · équipe médicale sol",
    author: "Équipe médicale sol",
    status: "read",
    attachments: [],
    syncStatus: "synced",
    summary: "1 note",
    notes: [
      {
        author: "Équipe médicale sol",
        at: "2026-10-15T16:05:00Z",
        text: "Point hebdomadaire réalisé avec l'astronaute. Pas de remarque particulière.",
      },
    ],
  },
  {
    suffix: "0814",
    type: "reference_exam",
    title: "Densitométrie osseuse (DXA)",
    performedAt: "2026-08-14T09:00:00Z",
    preflight: true,
    source: "import",
    sourceLabel: "Import · examen de référence pré-vol",
    author: "Centre médical",
    status: "read",
    attachments: [{ kind: "pdf", count: 1 }],
    syncStatus: "synced",
    summary: "Examen de référence pré-vol",
    pdfPages: [["Densitométrie osseuse (DXA) - examen de référence pré-vol", "Document de démonstration"]],
  },
];

async function seedMedicalRecords(crew: Map<string, string>, shift: (iso: string) => Date) {
  const plans = [...crew.entries()].map(([code, userId]) => ({
    code,
    userId,
    records: elenaRecords,
  }));
  const ids = plans.flatMap((plan) =>
    plan.records.map((record) => `mr-${slug(plan.code)}-${record.suffix}`),
  );
  if (!ids.length) return;
  // Cascades to the seeded results and notes.
  await db.delete(medicalRecord).where(inArray(medicalRecord.id, ids));

  for (const plan of plans) {
    const member = CREW.find((member) => member.code === plan.code);
    const personalAuthor = member ? `${member.firstname[0]}. ${member.lastname}` : "Crew member";
    for (const record of plan.records) {
      const id = `mr-${slug(plan.code)}-${record.suffix}`;
      const documents: MedicalDocument[] = [];
      if (record.pdfPages) {
        const filename = `${record.reference ?? id}.pdf`;
        const bytes = demoPdf(record.pdfPages);
        const key = MedicalDocumentStore.keyFor(plan.userId, id, 0, filename);
        try {
          await medicalDocumentStore.put(key, bytes, "application/pdf");
          documents.push({ key, kind: "pdf", filename, contentType: "application/pdf", sizeBytes: bytes.byteLength });
        } catch (error) {
          console.warn(`Medical document upload skipped for ${id}: ${error instanceof Error ? error.message : error}`);
        }
      }
      await db.insert(medicalRecord).values({
        id,
        userId: plan.userId,
        type: record.type,
        title: record.title,
        performedAt: shift(record.performedAt),
        preflight: record.preflight,
        source: record.source,
        sourceLabel: record.sourceLabel,
        author: record.author === "E. Vasquez" ? personalAuthor : record.author,
        status: record.status,
        readAt: record.status === "read" ? shift(record.performedAt) : null,
        syncStatus: record.syncStatus,
        summary: record.summary,
        reference: record.reference ?? null,
        attachments: record.attachments,
        documents,
        details: record.details
          ? { ...record.details, importedBy: personalAuthor, sampledAt: shift(record.performedAt).toISOString() }
          : null,
      });
      if (record.results) {
        await db.insert(medicalResult).values(
          record.results.map((result, position) => ({
            id: `${id}-r${position + 1}`,
            recordId: id,
            position,
            parameter: result.parameter,
            valueNumber: result.value,
            unit: result.unit,
            labLow: result.low,
            labHigh: result.high,
            labRangeText: result.text,
            labFlag: result.flag,
          })),
        );
      }
      if (record.notes) {
        await db.insert(medicalNote).values(
          record.notes.map((note, index) => ({
            id: `${id}-n${index + 1}`,
            recordId: id,
            author: note.author,
            text: note.text,
            createdAt: shift(note.at),
          })),
        );
      }
    }
  }
}

/** Minimal valid PDF (Helvetica, one text block per page) for the demo documents. */
function demoPdf(pages: string[][]): Uint8Array {
  const escape = (text: string) => text.replace(/[\\()]/g, (char) => `\\${char}`);
  const objects: string[] = [];
  objects[1] = "<< /Type /Catalog /Pages 2 0 R >>";
  objects[3] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>";
  const pageIds: number[] = [];
  let next = 4;
  for (const lines of pages) {
    const pageId = next++;
    const contentId = next++;
    pageIds.push(pageId);
    const stream = ["BT", "/F1 14 Tf", "20 TL", "56 790 Td", ...lines.map((line) => `(${escape(line)}) '`), "ET"].join("\n");
    objects[pageId] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${contentId} 0 R >>`;
    objects[contentId] = `<< /Length ${Buffer.byteLength(stream, "latin1")} >>\nstream\n${stream}\nendstream`;
  }
  objects[2] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageIds.length} >>`;
  let output = "%PDF-1.4\n";
  const offsets: number[] = [];
  for (let id = 1; id < objects.length; id++) {
    offsets.push(Buffer.byteLength(output, "latin1"));
    output += `${id} 0 obj\n${objects[id]}\nendobj\n`;
  }
  const xref = Buffer.byteLength(output, "latin1");
  output +=
    `xref\n0 ${objects.length}\n0000000000 65535 f \n` +
    offsets.map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`).join("") +
    `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new Uint8Array(Buffer.from(output, "latin1"));
}
