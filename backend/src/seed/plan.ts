/**
 * Rows of the persisted domains (exercise sessions, alerts, reminder rules, data requests,
 * medical records) for the ARTEMIS-5 scenario, derived from the same stories as the
 * telemetry (story.ts) so every screen tells the same story. Pure module: seed/domains.ts
 * writes the rows.
 *
 * Ids are deterministic and prefixed per astronaut (`ex-ax01-…`, `al-ax01-…`,
 * `rr-…-ax01`, `rq-ax01-…`, `mr-ax01-…`) so a re-run replaces exactly the seeded rows.
 */
import { formatClock } from "../models/calendar";
import { ReminderRule } from "../models/reminder-rule";
import type { alert, dataRequest, exerciseSession, MedicalRecordDetails, reminderRule } from "../schemas";
import { HOUR_MS, MINUTE_MS } from "../services/metric-math";
import {
  authorName,
  CREW,
  MISSION_DAYS,
  MISSION_ID,
  OPEN_TODAY,
  PERSONAS,
  requestId,
  ruleId,
  RULES,
  RuleSeed,
  slug,
  STORY,
} from "./crew";
import { stream } from "./random";
import type { Scenario } from "./scenario";

type SessionRow = typeof exerciseSession.$inferInsert;
type AlertRow = typeof alert.$inferInsert;
type RuleRow = typeof reminderRule.$inferInsert;
type RequestRow = typeof dataRequest.$inferInsert;

export type ResultSeed = {
  parameter: string;
  value: number;
  unit: string;
  low: number | null;
  high: number | null;
  text: string;
  flag: "within" | "below" | "above" | null;
};

export type RecordSeed = {
  id: string;
  code: string;
  userId: string;
  type: "lab" | "imaging" | "cognitive" | "observation" | "reference_exam";
  title: string;
  performedAt: Date;
  preflight: boolean;
  source: "import" | "entry";
  sourceLabel: string;
  author: string;
  status: "new" | "read";
  syncStatus: "synced" | "pending";
  summary: string;
  reference?: string;
  attachments: { kind: "pdf" | "image"; count: number; sizeBytes?: number; pages?: number }[];
  details?: MedicalRecordDetails;
  /** A demo PDF is generated and stored in the object store. */
  pdf: boolean;
  results?: ResultSeed[];
  notes?: { author: string; authorUserId: string | null; at: Date; text: string }[];
};

export type DomainPlan = {
  sessions: SessionRow[];
  alerts: AlertRow[];
  rules: RuleRow[];
  requests: RequestRow[];
  records: RecordSeed[];
};

const SESSION_SOURCE = "Watch (simulated)";
const DOCTOR = "AX-03";
const clockOf = (ms: number) => {
  const date = new Date(ms);
  return formatClock(date.getUTCHours() * 60 + date.getUTCMinutes());
};
const formatDuration = (minutes: number) => `${Math.floor(minutes / 60)} h ${String(Math.round(minutes % 60)).padStart(2, "0")} min`;
const dateOf = (ms: number) => new Date(ms);

export function buildDomainPlan(scenario: Scenario, userIds: Record<string, string>): DomainPlan {
  const { clock } = scenario;
  const plan: DomainPlan = { sessions: [], alerts: [], rules: [], requests: [], records: [] };
  const members = CREW.filter((member) => userIds[member.code] && scenario.stories[member.code]);
  const doctorId = userIds[DOCTOR] ?? null;

  for (const member of members) {
    const code = member.code;
    const userId = userIds[code];
    const story = scenario.stories[code];
    const prefix = `ex-${slug(code)}`;

    /* ---------------------------------------------------- exercise sessions */
    for (const day of story.days) {
      const key = clock.dayKey(day.ago);
      if (day.rest) {
        plan.sessions.push({ id: `${prefix}-${key}-rest`, userId, type: "rest", status: "rest", startedAt: dateOf(clock.dayStart(day.ago)), source: SESSION_SOURCE, createdAt: dateOf(clock.dayStart(day.ago)) });
      }
      for (const session of day.sessions) {
        const exertionAt = session.startedAt + (session.minutes + 7) * MINUTE_MS;
        const rated = session.rpe !== null && exertionAt <= clock.anchor;
        plan.sessions.push({
          id: `${prefix}-${key}-${session.index}`,
          userId,
          type: session.type,
          status: "completed",
          startedAt: dateOf(session.startedAt),
          durationMin: session.minutes,
          avgHeartRate: session.avgHr,
          perceivedExertion: rated ? session.rpe : null,
          exertionAt: rated ? dateOf(exertionAt) : null,
          source: SESSION_SOURCE,
          createdAt: dateOf(Math.min(clock.anchor, session.startedAt + session.minutes * MINUTE_MS)),
        });
      }
    }
    plan.sessions.push({
      id: `${prefix}-${clock.dayKey(story.next.ago)}-planned`,
      userId,
      type: story.next.type,
      status: "planned",
      startedAt: dateOf(story.next.startedAt),
      durationMin: story.next.minutes,
      source: SESSION_SOURCE,
      createdAt: dateOf(clock.todayStart),
    });

    /* ---------------------------------------------------- reminder rules and requests */
    const rules = RULES[code];
    rules.forEach((seed, index) => {
      const id = ruleId(seed.key, code);
      const rule = new ReminderRule({ ...seed, id, userId, activeSince: dateOf(clock.todayStart) });
      plan.rules.push({
        id,
        ...rule.toDatabase(),
        // Staggered creation times keep the settings list in this order.
        createdAt: dateOf(clock.dayStart(seed.since) + 8 * HOUR_MS + index * 1000),
        updatedAt: dateOf(seed.active ? clock.anchor : clock.dayStart(seed.until ?? 0) + 20 * HOUR_MS),
      });
      plan.requests.push(...requestsFor(scenario, code, userId, seed, rule));
    });

    /* ---------------------------------------------------- medical records */
    plan.records.push(...recordsFor(scenario, code, userId, doctorId));
  }

  /* ---------------------------------------------------- alerts */
  plan.alerts.push(...alertsFor(scenario, userIds));

  // Amara's re-check, raised with her SpO₂ alert: "1 reading to retake".
  const amara = userIds[DOCTOR];
  const spo2Alert = plan.alerts.find((item) => item.id === "al-ax03-spo2-low");
  if (amara && spo2Alert) {
    const raisedAt = (spo2Alert.raisedAt as Date).getTime();
    plan.requests.push({
      id: "rq-ax03-spo2-recheck",
      userId: amara,
      ruleId: null,
      slotKey: null,
      metric: "spo2",
      title: "Retake SpO₂",
      reason: `Retake the reading at rest after the ${clockOf(raisedAt)} SpO₂ alert.`,
      dueAt: dateOf(raisedAt + 15 * MINUTE_MS),
      status: "pending",
      createdAt: dateOf(raisedAt),
    });
  }
  return plan;
}

/* ------------------------------------------------------------------ requests */

/**
 * Past requests of a rule (completed / skipped / left pending = overdue) from the story,
 * and today's slots: open for the rules of OPEN_TODAY, completed for the others.
 */
function requestsFor(scenario: Scenario, code: string, userId: string, seed: RuleSeed, rule: ReminderRule): RequestRow[] {
  const { clock } = scenario;
  const story = scenario.stories[code];
  const rows: RequestRow[] = [];
  const firstAgo = Math.min(seed.since, MISSION_DAYS);
  const lastAgo = seed.active ? 0 : (seed.until ?? MISSION_DAYS + 1);
  const decide = stream(code, "requests", seed.key);
  const nightOf = new Map(story.nights.map((night) => [night.ago, night]));

  for (let ago = firstAgo; ago >= lastAgo; ago -= 1) {
    const day = clock.dayKey(ago);
    const plan = story.days[ago];
    const slots = ago === 0 ? rule.slotsToMaterialize(day, dateOf(clock.anchor)) : rule.slotsOnDay(day);
    slots.forEach((slot, slotIndex) => {
      const due = slot.dueAt.getTime();
      if (due < clock.startedAt) return;
      const id = requestId(code, seed.key, day, rule.cadence === "every_n_hours" ? slot.slotKey.slice(11) : undefined);
      const base = { id, userId, ruleId: rule.id!, slotKey: slot.slotKey, metric: rule.metric, title: rule.label, reason: rule.reason(), dueAt: slot.dueAt, createdAt: dateOf(clock.dayStart(ago)) };
      const completed = (at: number, by: string): RequestRow => ({ ...base, status: "completed", completedAt: dateOf(Math.min(at, clock.anchor - MINUTE_MS)), completedBy: by });
      const pending: RequestRow = { ...base, status: "pending" };
      const skipped = (at: number): RequestRow => ({ ...base, status: "skipped", skippedAt: dateOf(Math.min(at, clock.anchor - MINUTE_MS)) });
      const fallback = Math.max(clock.todayStart + MINUTE_MS, clock.anchor - 2 * MINUTE_MS);

      if (ago === 0) {
        if (seed.key === "hydration" && OPEN_TODAY[code].includes("hydration")) {
          // One hydration slot stays open: the upcoming one, else the last elapsed one.
          const upcoming = slots.some((candidate) => candidate.dueAt.getTime() > clock.anchor);
          const isOpen = due > clock.anchor || (!upcoming && slotIndex === slots.length - 1);
          if (isOpen) return rows.push(pending);
          const drink = plan.drinks[slotIndex];
          return rows.push(drink ? completed(Math.max(drink.at, due - 20 * MINUTE_MS), `seed-drink-${slotIndex + 1}`) : skipped(due + HOUR_MS));
        }
        if (OPEN_TODAY[code].includes(seed.key)) return rows.push(pending);
        const answered =
          seed.key === "wellbeing" ? plan.questionnaire?.answeredAt :
          seed.key === "sleepQuality" ? nightOf.get(0)?.qualityAt :
          seed.key === "bodyMass" ? plan.weighIns[0]?.at : null;
        return rows.push(completed(answered ?? fallback, `seed-${id}`));
      }

      switch (seed.key) {
        case "wellbeing": {
          const q = plan?.questionnaire;
          if (!q) return;
          if (q.status === "completed") rows.push(completed(q.answeredAt!, `seed-${id}`));
          else if (q.status === "skipped") rows.push(skipped(q.answeredAt!));
          else rows.push(pending);
          return;
        }
        case "sleepQuality": {
          const night = nightOf.get(ago);
          if (!night) return;
          rows.push(night.qualityAt !== null ? completed(night.qualityAt, `seed-${id}`) : pending);
          return;
        }
        case "bp": {
          const bp = plan?.bloodPressure;
          if (!bp) return;
          rows.push("at" in bp ? completed(bp.at, `seed-${id}`) : pending);
          return;
        }
        case "bodyMass": {
          const weighIn = plan?.weighIns.find((entry) => entry.at < due + 3 * HOUR_MS);
          rows.push(weighIn ? completed(weighIn.at, `seed-${id}`) : pending);
          return;
        }
        case "temperature": {
          const reading = plan?.temperatures.find((entry) => Math.abs(entry.at - due) < 2 * HOUR_MS);
          rows.push(reading ? completed(reading.at, `seed-${id}`) : pending);
          return;
        }
        case "hydration": {
          const drink = plan?.drinks.find((entry) => entry.at > due - 20 * MINUTE_MS && entry.at <= due + 2 * HOUR_MS);
          if (drink) rows.push(completed(drink.at, `seed-${id}`));
          else rows.push(decide.chance(ago * 8 + slotIndex, 0.4) ? skipped(due + HOUR_MS) : pending);
          return;
        }
      }
    });
  }
  return rows;
}

/* ------------------------------------------------------------------ alerts */

function alertsFor(scenario: Scenario, userIds: Record<string, string>): AlertRow[] {
  const { clock } = scenario;
  const rows: AlertRow[] = [];
  const add = (
    code: string,
    item: Omit<AlertRow, "astronautId" | "missionId" | "raisedAt" | "acknowledgedAt" | "acknowledgedBy" | "resolvedAt" | "escalatedAt" | "escalatedBy"> & {
      raisedAt: number;
      acknowledgedAt?: number;
      acknowledgedBy?: string;
      resolvedAt?: number;
      escalatedAt?: number;
      escalatedBy?: string;
    },
  ) => {
    const astronautId = userIds[code];
    if (!astronautId) return;
    const { raisedAt, acknowledgedAt, acknowledgedBy, resolvedAt, escalatedAt, escalatedBy, ...rest } = item;
    const ackBy = acknowledgedBy ? userIds[acknowledgedBy] : undefined;
    const escBy = escalatedBy ? userIds[escalatedBy] : undefined;
    rows.push({
      ...rest,
      astronautId,
      missionId: MISSION_ID,
      raisedAt: dateOf(raisedAt),
      acknowledgedAt: acknowledgedAt !== undefined && ackBy ? dateOf(acknowledgedAt) : null,
      acknowledgedBy: acknowledgedAt !== undefined ? (ackBy ?? null) : null,
      escalatedAt: escalatedAt !== undefined && escBy ? dateOf(escalatedAt) : null,
      escalatedBy: escalatedAt !== undefined ? (escBy ?? null) : null,
      resolvedAt: resolvedAt !== undefined ? dateOf(resolvedAt) : null,
    });
  };
  const at = clock.at;
  const anchor = clock.anchor;

  /* ---- active today ---- */
  const elena = scenario.summary["AX-01"];
  if (elena) {
    const reference = elena.references.sleep_duration.mean ?? 0;
    add("AX-01", {
      id: "al-ax01-sleep-5-nights",
      category: "sleep_mind",
      severity: "caution",
      kind: "experimental_trend",
      title: "Sleep duration down for 5 nights",
      summary: "Shorter sleep for 5 nights",
      message: `Average of ${formatDuration(elena.last5NightsMin)} over the last 5 nights, versus ${formatDuration(reference)} for your usual duration (30 days). This trend is worth a check; it is not a diagnosis.`,
      evidence: { metric: "sleep_duration", window: "5 nights", observed: elena.last5NightsMin, reference, delta: elena.last5NightsMin - reference, unit: "min" },
      origin: "simulated_device",
      source: "Watch (simulated)",
      raisedAt: anchor - 12 * MINUTE_MS,
      acknowledgedAt: anchor - 10 * MINUTE_MS - 30_000,
      acknowledgedBy: "AX-01",
    });
  }
  const amara = scenario.summary["AX-03"];
  if (amara) {
    const ref = amara.references.spo2;
    add("AX-03", {
      id: "al-ax03-spo2-low",
      category: "vitals",
      severity: "critical",
      kind: "experimental_trend",
      title: "Low SpO₂ 91%",
      summary: "SpO₂ at 91%, retake the reading",
      message: `Latest SpO₂ reading at 91%, below your usual range (${ref.low}–${ref.high}%). Retake the reading at rest.`,
      evidence: { metric: "spo2", window: "latest reading", observed: 91, reference: ref.low, delta: 91 - ref.low, unit: "%" },
      origin: "simulated_device",
      source: "Oximeter (simulated)",
      raisedAt: anchor - 8 * MINUTE_MS + 11_000,
    });
  }
  const sofia = scenario.stories["AX-05"];
  if (sofia) {
    const drinks = sofia.days[0].drinks;
    const last = drinks[drinks.length - 1]?.at ?? anchor - 34 * MINUTE_MS;
    const total = drinks.reduce((sum, drink) => sum + drink.volumeMl, 0) / 1000;
    add("AX-05", {
      id: "al-ax05-hydration-today",
      category: "activity",
      severity: "caution",
      kind: "experimental_trend",
      title: "Hydration below today's goal",
      summary: `Hydration at ${total.toFixed(1)} L of 2.5 L`,
      message: `${total.toFixed(1)} L logged against a personal goal of 2.5 L at ${clockOf(last)}.`,
      origin: "manual",
      source: "Manual entry",
      raisedAt: last + 40_000,
      acknowledgedAt: Math.min(anchor - MINUTE_MS, last + 8 * MINUTE_MS),
      acknowledgedBy: "AX-05",
    });
  }

  /* ---- history (all resolved, most acknowledged) ---- */
  const spe = at(STORY.spe.ago, STORY.spe.clock);
  for (const member of CREW) {
    add(member.code, {
      id: `al-${slug(member.code)}-solar-particle-event`,
      category: "environment",
      severity: "caution",
      kind: "validated_rule",
      title: "Solar particle event: dose rate up",
      summary: "Personal dose rate above usual, shelter in the habitat",
      message: "Mission control reports a solar particle event. Your personal dose rate is above its usual level: stay in the habitat until the all-clear.",
      origin: "simulated_device",
      source: "Dosimeter (simulated)",
      raisedAt: spe + 35 * MINUTE_MS,
      acknowledgedAt: spe + (38 + 4 * Number(member.code.slice(-1))) * MINUTE_MS,
      acknowledgedBy: member.code,
      resolvedAt: spe + 36 * HOUR_MS,
    });
  }
  const co2Start = at(STORY.co2Episode.ago, STORY.co2Episode.clock);
  add("AX-01", {
    id: "al-ax01-habitat-co2",
    category: "environment",
    severity: "caution",
    kind: "validated_rule",
    title: "CO₂ above usual range in the habitat",
    summary: "Habitat CO₂ at 4.0 mmHg",
    message: "Habitat CO₂ at 4.0 mmHg during the scrubber bed swap, above the usual 2.5–3.2 mmHg. Check the CO₂ removal system.",
    origin: "simulated_device",
    source: "Habitat sensor (simulated)",
    raisedAt: co2Start + 12 * HOUR_MS,
    acknowledgedAt: co2Start + 12 * HOUR_MS + 6 * MINUTE_MS,
    acknowledgedBy: "AX-01",
    resolvedAt: co2Start + STORY.co2Episode.hours * HOUR_MS,
  });
  add("AX-01", {
    id: "al-ax01-stress-eva-prep",
    category: "sleep_mind",
    severity: "caution",
    kind: "experimental_trend",
    title: "Stress up for 5 days",
    summary: "Declared stress at 4/5 for 5 days",
    message: "Your declared stress has been 4/5 or more for 5 days during the EVA preparation. This trend is worth a check; it is not a diagnosis.",
    origin: "manual",
    source: "Questionnaire",
    raisedAt: at(72, 13 * 60 + 40),
    acknowledgedAt: at(72, 18 * 60 + 5),
    acknowledgedBy: "AX-01",
    resolvedAt: at(STORY.evaPrep.to - 2, 12 * 60),
  });
  for (const code of ["AX-01", "AX-05"]) {
    const eva = scenario.stories[code]?.days[64]?.eva;
    if (!eva) continue;
    add(code, {
      id: `al-${slug(code)}-eva-heart-rate`,
      category: "vitals",
      severity: "caution",
      kind: "validated_rule",
      title: "Heart rate above usual range during the EVA",
      summary: "Sustained heart rate during EVA 1",
      message: "Heart rate above your usual range for more than 30 minutes during EVA 1. Expected during an EVA; check hydration and rest afterwards.",
      origin: "simulated_device",
      source: "Watch (simulated)",
      raisedAt: eva.start + 2 * HOUR_MS + 10 * MINUTE_MS,
      acknowledgedAt: eva.end + 25 * MINUTE_MS,
      acknowledgedBy: code,
      resolvedAt: eva.end + 2 * HOUR_MS,
    });
  }
  add("AX-01", {
    id: "al-ax01-dosimeter-signal",
    category: "device",
    severity: "caution",
    kind: "validated_rule",
    title: "Dosimeter signal lost",
    summary: "No dosimeter packet for 2 h",
    message: "Your personal dosimeter has not reported for 2 hours. Check that it is worn and charged.",
    origin: "simulated_device",
    source: "Dosimeter (simulated)",
    raisedAt: at(18, 10 * 60 + 15),
    acknowledgedAt: at(18, 10 * 60 + 40),
    acknowledgedBy: "AX-01",
    resolvedAt: at(18, 11 * 60 + 5),
  });

  /* Kenji's viral illness (month 3) */
  add("AX-02", {
    id: "al-ax02-body-temperature",
    category: "vitals",
    severity: "critical",
    kind: "validated_rule",
    title: "Body temperature 38.6 °C",
    summary: "Fever: 38.6 °C",
    message: "Body temperature at 38.6 °C this morning, above 38 °C. Rest, drink and contact the medical officer.",
    origin: "manual",
    source: "Thermometer · manual entry",
    raisedAt: scenario.stories["AX-02"]?.days[57].temperatures[0]?.at ?? at(57, 6 * 60 + 40),
    acknowledgedAt: at(57, 6 * 60 + 58),
    acknowledgedBy: "AX-02",
    escalatedAt: at(57, 7 * 60 + 2),
    escalatedBy: "AX-02",
    escalationMessage: "Fever since last night, sore throat and feeling weak.",
    resolvedAt: at(55, 20 * 60),
  });
  add("AX-02", {
    id: "al-ax02-resting-heart-rate",
    category: "vitals",
    severity: "caution",
    kind: "experimental_trend",
    title: "Resting heart rate up for 2 days",
    summary: "Resting heart rate 12 bpm above usual",
    message: "Your resting heart rate has been about 12 bpm above your usual range for 2 days. This trend is worth a check; it is not a diagnosis.",
    origin: "simulated_device",
    source: "Watch (simulated)",
    raisedAt: at(56, 9 * 60 + 30),
    acknowledgedAt: at(56, 10 * 60 + 5),
    acknowledgedBy: "AX-03",
    resolvedAt: at(54, 9 * 60),
  });
  add("AX-02", {
    id: "al-ax02-short-nights",
    category: "sleep_mind",
    severity: "caution",
    kind: "experimental_trend",
    title: "Short, poor nights for 3 nights",
    summary: "Sleep about 1 h below usual",
    message: "About 1 h less sleep than usual for 3 nights, with a poor perceived quality. This trend is worth a check; it is not a diagnosis.",
    origin: "simulated_device",
    source: "Watch (simulated)",
    raisedAt: at(56, 8 * 60),
    acknowledgedAt: at(56, 8 * 60 + 20),
    acknowledgedBy: "AX-02",
    resolvedAt: at(53, 8 * 60),
  });

  /* Amara */
  add("AX-03", {
    id: "al-ax03-oximeter-battery",
    category: "device",
    severity: "caution",
    kind: "validated_rule",
    title: "Oximeter battery low",
    summary: "Oximeter battery at 8%",
    message: "Your oximeter battery is at 8%. Charge it to keep the SpO₂ readings.",
    origin: "simulated_device",
    source: "Oximeter (simulated)",
    raisedAt: at(83, 19 * 60 + 10),
    acknowledgedAt: at(83, 19 * 60 + 25),
    acknowledgedBy: "AX-03",
    resolvedAt: at(83, 21 * 60),
  });

  /* Lukas */
  add("AX-04", {
    id: "al-ax04-body-mass",
    category: "activity",
    severity: "caution",
    kind: "experimental_trend",
    title: "Body mass down 1.9 kg since launch",
    summary: "Body mass trend down",
    message: "Your body mass is 1.9 kg below its launch value. This trend is worth a check with the medical officer; it is not a diagnosis.",
    origin: "simulated_device",
    source: "Inertial scale (simulated)",
    raisedAt: at(39, 7 * 60 + 5),
    acknowledgedAt: at(39, 7 * 60 + 40),
    acknowledgedBy: "AX-04",
    resolvedAt: at(38, 7 * 60 + 30),
  });
  add("AX-04", {
    id: "al-ax04-exercise-low",
    category: "activity",
    severity: "caution",
    kind: "experimental_trend",
    title: "Exercise below goal for 7 days",
    summary: "Exercise under 60 min a day for 7 days",
    message: "Less than your 60 min goal on each of the last 7 days. Countermeasure exercise protects bone and muscle in reduced gravity.",
    origin: "simulated_device",
    source: "Watch (simulated)",
    raisedAt: at(25, 20 * 60),
    acknowledgedAt: at(24, 7 * 60 + 15),
    acknowledgedBy: "AX-04",
    resolvedAt: at(19, 20 * 60),
  });

  /* Sofia: hydration often below goal */
  for (const [ago, total] of [[88, 1.7], [70, 1.6], [50, 1.5], [31, 1.8], [12, 1.7]] as const) {
    add("AX-05", {
      id: `al-ax05-hydration-${clock.dayKey(ago)}`,
      category: "activity",
      severity: "caution",
      kind: "experimental_trend",
      title: "Hydration below today's goal",
      summary: `Hydration at ${total.toFixed(1)} L of 2.5 L`,
      message: `${total.toFixed(1)} L logged against a personal goal of 2.5 L at 18:00.`,
      origin: "manual",
      source: "Manual entry",
      raisedAt: at(ago, 18 * 60),
      ...(ago === 50 ? {} : { acknowledgedAt: at(ago, 18 * 60 + 12), acknowledgedBy: "AX-05" }),
      resolvedAt: at(ago - 1, 0),
    });
  }
  return rows;
}

/* ------------------------------------------------------------------ medical records */

type Range = { low: number | null; high: number | null; text: string };
const range = (low: number | null, high: number | null, text?: string): Range => ({
  low,
  high,
  text: text ?? (low !== null && high !== null ? `${low} – ${high}` : ""),
});
const flagOf = (value: number, r: Range): ResultSeed["flag"] =>
  r.low === null && r.high === null ? null : r.low !== null && value < r.low ? "below" : r.high !== null && value > r.high ? "above" : "within";
const result = (parameter: string, value: number, unit: string, r: Range): ResultSeed => ({
  parameter, value, unit, low: r.low, high: r.high, text: r.text, flag: flagOf(value, r),
});

const FEMALE = new Set(["AX-01", "AX-03", "AX-05"]);
/** Per-astronaut lab baselines (preflight). */
const LAB_BASE: Record<string, { hb: number; vitD: number; ferritin: number; creat: number; vo2: number; height: number; bmd: number; tHip: number; lean: number; fat: number }> = {
  "AX-01": { hb: 13.8, vitD: 88, ferritin: 62, creat: 66, vo2: 41, height: 168, bmd: 1.18, tHip: 0.4, lean: 50.2, fat: 24 },
  "AX-02": { hb: 15.4, vitD: 96, ferritin: 140, creat: 84, vo2: 47, height: 175, bmd: 1.27, tHip: 0.9, lean: 61.8, fat: 16 },
  "AX-03": { hb: 13.1, vitD: 92, ferritin: 48, creat: 62, vo2: 39, height: 165, bmd: 1.14, tHip: 0.1, lean: 46.3, fat: 23 },
  "AX-04": { hb: 15.0, vitD: 84, ferritin: 118, creat: 90, vo2: 43, height: 186, bmd: 1.22, tHip: 0.2, lean: 66.4, fat: 19 },
  "AX-05": { hb: 13.5, vitD: 90, ferritin: 55, creat: 64, vo2: 49, height: 171, bmd: 1.2, tHip: 0.6, lean: 49.1, fat: 19 },
};
/** Vitamin D loss per month without sunlight (nmol/L); Kenji takes his supplement. */
const VIT_D_LOSS: Record<string, number> = { "AX-01": 9, "AX-02": 3, "AX-03": 3.5, "AX-04": 7.5, "AX-05": 4.5 };

function bloodPanel(code: string, month: number): ResultSeed[] {
  const female = FEMALE.has(code);
  const base = LAB_BASE[code];
  const s = stream(code, "blood-panel", month);
  const noise = (i: number, sd: number) => sd * s.gauss(i);
  const r1 = (value: number) => Math.round(value * 10) / 10;
  const r2 = (value: number) => Math.round(value * 100) / 100;
  return [
    result("Hemoglobin", r1(base.hb - 0.15 * month + noise(1, 0.15)), "g/dL", female ? range(12, 16, "12.0 – 16.0") : range(13.5, 17.5, "13.5 – 17.5")),
    result("Hematocrit", r1((base.hb - 0.15 * month) * 2.95 + noise(2, 0.4)), "%", female ? range(36, 46) : range(40, 52)),
    result("White blood cells", r1(6 + noise(3, 0.6)), "10⁹/L", range(4, 10, "4.0 – 10.0")),
    result("Platelets", Math.round(240 + noise(4, 18)), "10⁹/L", range(150, 400)),
    result("Fasting glucose", r1(5 + noise(5, 0.2)), "mmol/L", range(3.9, 5.8, "3.9 – 5.8")),
    result("Creatinine", Math.round(base.creat + noise(6, 3)), "µmol/L", female ? range(45, 90) : range(60, 110)),
    result("Total calcium", r2(2.36 + 0.02 * month + noise(7, 0.03)), "mmol/L", range(2.15, 2.55, "2.15 – 2.55")),
    result("Vitamin D (25-OH)", Math.round(base.vitD - VIT_D_LOSS[code] * month + noise(8, 2)), "nmol/L", range(75, 250)),
    result("Sodium", Math.round(140 + noise(9, 1.2)), "mmol/L", range(135, 145)),
    result("Potassium", r1(4.2 + noise(10, 0.15)), "mmol/L", range(3.5, 5.1, "3.5 – 5.1")),
    result("Ferritin", Math.round(base.ferritin * (1 + 0.06 * month) + noise(11, 4)), "µg/L", female ? range(15, 150) : range(30, 400)),
    result("Magnesium", r2(0.86 + noise(12, 0.03)), "mmol/L", range(0.7, 1.05, "0.70 – 1.05")),
  ];
}

const summaryOf = (results: ResultSeed[], pages = 3) => `PDF ${pages} p. · ${results.length} parameters`;

function recordsFor(scenario: Scenario, code: string, userId: string, doctorId: string | null): RecordSeed[] {
  const { clock } = scenario;
  const persona = PERSONAS[code];
  const base = LAB_BASE[code];
  const self = authorName(code);
  const doctor = authorName(DOCTOR);
  const id = (suffix: string) => `mr-${slug(code)}-${suffix}`;
  const day = (ago: number, minutes: number) => dateOf(clock.at(ago, minutes));
  const note = (ago: number, minutes: number, text: string) => ({ author: doctor, authorUserId: doctorId, at: day(ago, minutes), text });
  const records: RecordSeed[] = [];
  const female = FEMALE.has(code);

  /* preflight baseline exam and DXA (before the launch) */
  const preflight = [
    result("Resting heart rate", persona.heartRate - 4, "bpm", range(50, 90)),
    result("Systolic blood pressure", persona.bloodPressure.systolic - 2, "mmHg", range(90, 130)),
    result("Diastolic blood pressure", persona.bloodPressure.diastolic - 1, "mmHg", range(60, 85)),
    result("VO₂max", base.vo2, "mL/kg/min", range(35, null, "≥ 35")),
    result("Hemoglobin", base.hb, "g/dL", female ? range(12, 16, "12.0 – 16.0") : range(13.5, 17.5, "13.5 – 17.5")),
    result("Vitamin D (25-OH)", base.vitD, "nmol/L", range(75, 250)),
    result("Body mass", Math.round((persona.massStartKg + 0.3) * 10) / 10, "kg", range(null, null)),
    result("Height", base.height, "cm", range(null, null)),
  ];
  records.push({
    id: id("preflight-baseline"),
    code, userId,
    type: "reference_exam",
    title: "Preflight medical baseline",
    performedAt: day(MISSION_DAYS + 62, 9 * 60),
    preflight: true,
    source: "import",
    sourceLabel: "Import · preflight baseline exam",
    author: "Flight medicine clinic",
    status: "read",
    syncStatus: "synced",
    summary: summaryOf(preflight, 2),
    reference: `PRE-BASE-${slug(code).toUpperCase()}`,
    attachments: [{ kind: "pdf", count: 1 }],
    pdf: true,
    results: preflight,
  });
  const dxa = [
    result("Lumbar spine BMD", base.bmd, "g/cm²", range(null, null)),
    result("Lumbar spine T-score", Math.round((base.tHip + 0.2) * 10) / 10, "SD", range(-1, 2.5, "−1.0 – +2.5")),
    result("Total hip BMD", Math.round((base.bmd - 0.17) * 100) / 100, "g/cm²", range(null, null)),
    result("Total hip T-score", base.tHip, "SD", range(-1, 2.5, "−1.0 – +2.5")),
    result("Lean mass", base.lean, "kg", range(null, null)),
    result("Body fat", base.fat, "%", female ? range(21, 33) : range(8, 20)),
  ];
  records.push({
    id: id("preflight-dxa"),
    code, userId,
    type: "reference_exam",
    title: "Bone densitometry (DXA)",
    performedAt: day(MISSION_DAYS + 45, 10 * 60),
    preflight: true,
    source: "import",
    sourceLabel: "Import · preflight baseline exam",
    author: "Medical center",
    status: "read",
    syncStatus: "synced",
    summary: "Preflight baseline exam · 6 parameters",
    reference: `PRE-DXA-${slug(code).toUpperCase()}`,
    attachments: [{ kind: "pdf", count: 1 }],
    pdf: true,
    results: dxa,
  });

  /* monthly in-flight blood panels, run by the medical officer on the onboard analyzer */
  STORY.bloodPanels.forEach((ago, index) => {
    const month = index + 1;
    const results = bloodPanel(code, month);
    const latest = month === STORY.bloodPanels.length;
    const performedAt = day(ago, 7 * 60 + 40 + Number(code.slice(-1)) * 5);
    const notes: RecordSeed["notes"] = [];
    const vitD = results.find((item) => item.parameter.startsWith("Vitamin D"))!;
    if (code === "AX-01" && latest) notes.push(note(ago, 16 * 60, `Vitamin D at ${vitD.value} nmol/L, below the lab range: supplement raised to 2,000 IU a day. Recheck on the next panel.`));
    if (code === "AX-04" && month === 3) notes.push(note(ago, 15 * 60, "Body mass down about 2 kg since launch. Nutrition review requested from the ground dietitian; vitamin D supplement started."));
    if (code === "AX-02" && month === 3) notes.push(note(ago, 14 * 60, "Normal after the viral episode of last month."));
    records.push({
      id: id(`blood-panel-m${month}`),
      code, userId,
      type: "lab",
      title: "Blood panel",
      performedAt,
      preflight: false,
      source: "import",
      sourceLabel: "Import · onboard lab",
      author: doctor,
      status: latest ? "new" : "read",
      syncStatus: latest && code === "AX-01" ? "pending" : "synced",
      summary: summaryOf(results),
      reference: `LAB-${clock.dayKey(ago).replaceAll("-", "")}-${code.slice(-2)}`,
      attachments: [{ kind: "pdf", count: 1, pages: 3 }],
      details: { analyzer: "Onboard hematology analyzer", importedBy: doctor, sampledAt: performedAt.toISOString() },
      pdf: true,
      results,
      notes,
    });
  });

  /* vigilance tests (psychomotor vigilance task), months 1 and 3 */
  const pvt = stream(code, "vigilance");
  for (const [suffix, ago] of [["m1", 90], ["m3", 30]] as const) {
    const score = 45 + pvt.int(ago, 0, 4);
    const reaction = 290 + pvt.int(ago + 1, 0, 30);
    records.push({
      id: id(`vigilance-${suffix}`),
      code, userId,
      type: "cognitive",
      title: "Vigilance test",
      performedAt: day(ago, 10 * 60 + 30),
      preflight: false,
      source: "entry",
      sourceLabel: "Entry",
      author: self,
      status: "read",
      syncStatus: "synced",
      summary: `Score ${score}/50 · reaction time ${reaction} ms`,
      attachments: [],
      pdf: false,
    });
  }

  /* monthly private medical conference with the ground team (month 1) */
  records.push({
    id: id("ground-conference-m1"),
    code, userId,
    type: "observation",
    title: "Private medical conference",
    performedAt: day(95, 16 * 60),
    preflight: false,
    source: "entry",
    sourceLabel: "Entry · ground medical team",
    author: "Ground medical team",
    status: "read",
    syncStatus: "synced",
    summary: "1 note",
    attachments: [],
    pdf: false,
    notes: [{ author: "Ground medical team", authorUserId: null, at: day(95, 16 * 60 + 5), text: code === "AX-04" ? "Monthly conference held. Body mass trend to follow on the next weigh-ins." : "Monthly conference held with the astronaut. Nothing to report." }],
  });

  /* stories */
  if (code === "AX-01") {
    records.push(
      {
        id: id("vigilance-m2"),
        code, userId,
        type: "cognitive",
        title: "Vigilance test",
        performedAt: day(75, 21 * 60),
        preflight: false,
        source: "entry",
        sourceLabel: "Entry",
        author: self,
        status: "read",
        syncStatus: "synced",
        summary: "Score 41/50 · reaction time 338 ms",
        attachments: [],
        pdf: false,
      },
      {
        id: id("cardiac-ultrasound"),
        code, userId,
        type: "imaging",
        title: "Cardiac ultrasound",
        performedAt: day(67, 9 * 60),
        preflight: false,
        source: "import",
        sourceLabel: "Import · onboard ultrasound",
        author: doctor,
        status: "read",
        syncStatus: "synced",
        summary: "Report + 12 images",
        attachments: [{ kind: "pdf", count: 1 }, { kind: "image", count: 12 }],
        pdf: true,
      },
      {
        id: id("pre-eva-clearance"),
        code, userId,
        type: "observation",
        title: "Pre-EVA medical clearance",
        performedAt: day(66, 17 * 60),
        preflight: false,
        source: "entry",
        sourceLabel: "Entry · onboard doctor",
        author: doctor,
        status: "read",
        syncStatus: "synced",
        summary: "Fit for EVA 1. Sleep debt from the preparation period noted: protected 8 h sleep window before the EVA.",
        attachments: [],
        pdf: false,
        notes: [note(63, 18 * 60, "EVA 1 completed without incident. Heart rate back to usual within 2 h; rest day tomorrow.")],
      },
      {
        id: id("sleep-follow-up"),
        code, userId,
        type: "observation",
        title: "Sleep follow-up",
        performedAt: day(1, 20 * 60 + 15),
        preflight: false,
        source: "entry",
        sourceLabel: "Entry · onboard doctor",
        author: doctor,
        status: "new",
        syncStatus: "synced",
        summary: "Four short nights in a row (about 5 h). Workload of the coming days reviewed with the commander; screens off 1 h before bedtime.",
        attachments: [],
        pdf: false,
      },
    );
  }
  if (code === "AX-02") {
    const panel = [
      result("White blood cells", 11.8, "10⁹/L", range(4, 10, "4.0 – 10.0")),
      result("Neutrophils", 8.9, "10⁹/L", range(2, 7.5, "2.0 – 7.5")),
      result("Lymphocytes", 1.6, "10⁹/L", range(1, 4, "1.0 – 4.0")),
      result("C-reactive protein", 24, "mg/L", range(0, 5, "< 5")),
      result("Hemoglobin", 14.9, "g/dL", range(13.5, 17.5, "13.5 – 17.5")),
    ];
    records.push(
      {
        id: id("illness-observation"),
        code, userId,
        type: "observation",
        title: "Viral illness: onboard follow-up",
        performedAt: day(58, 20 * 60 + 30),
        preflight: false,
        source: "entry",
        sourceLabel: "Entry · onboard doctor",
        author: doctor,
        status: "read",
        syncStatus: "synced",
        summary: "Fever 38.3 °C, sore throat and fatigue. Light duties, rest and fluids; temperature twice a day.",
        attachments: [],
        pdf: false,
        notes: [
          note(57, 9 * 60, "38.6 °C this morning, resting heart rate up. Follow-up blood panel drawn."),
          note(56, 19 * 60 + 45, "Fever easing, eating and drinking well."),
          note(55, 20 * 60, "No fever since this afternoon. Light exercise allowed from tomorrow."),
          note(52, 9 * 60 + 30, "Resolved. Cleared for full duties and the EVA training plan."),
        ],
      },
      {
        id: id("illness-blood-panel"),
        code, userId,
        type: "lab",
        title: "Follow-up blood panel",
        performedAt: day(57, 8 * 60 + 10),
        preflight: false,
        source: "import",
        sourceLabel: "Import · onboard lab",
        author: doctor,
        status: "read",
        syncStatus: "synced",
        summary: summaryOf(panel, 2),
        reference: `LAB-${clock.dayKey(57).replaceAll("-", "")}-02B`,
        attachments: [{ kind: "pdf", count: 1, pages: 2 }],
        details: { analyzer: "Onboard hematology analyzer", importedBy: doctor, sampledAt: day(57, 8 * 60 + 10).toISOString() },
        pdf: true,
        results: panel,
        notes: [note(57, 11 * 60, "Pattern of an acute infection. Fluids, paracetamol and rest; recheck with the monthly panel.")],
      },
    );
  }
  if (code === "AX-04") {
    records.push({
      id: id("body-mass-review"),
      code, userId,
      type: "observation",
      title: "Body mass trend review",
      performedAt: day(39, 18 * 60),
      preflight: false,
      source: "entry",
      sourceLabel: "Entry · onboard doctor",
      author: doctor,
      status: "read",
      syncStatus: "synced",
      summary: "1.9 kg below the launch mass, mostly on days without exercise. Weekly weigh-in protocol from Monday; exercise plan back to two sessions a day.",
      attachments: [],
      pdf: false,
      notes: [note(20, 18 * 60 + 30, "Exercise plan reviewed: more sessions done this week, mass still slowly down. Keep the weekly weigh-in.")],
    });
  }
  if (code === "AX-05") {
    records.push({
      id: id("hydration-follow-up"),
      code, userId,
      type: "observation",
      title: "Hydration follow-up",
      performedAt: day(46, 18 * 60 + 30),
      preflight: false,
      source: "entry",
      sourceLabel: "Entry · onboard doctor",
      author: doctor,
      status: "read",
      syncStatus: "synced",
      summary: "Fluid intake often under 2.5 L, lower on double-session days. Reminder every 3 h agreed (09:00–21:00).",
      attachments: [],
      pdf: false,
      notes: [note(30, 19 * 60, "Better on rest days, still short on double-session days. Keep the reminder.")],
    });
  }
  return records.map((record) => ({ ...record, notes: record.notes?.length ? record.notes : undefined }));
}

