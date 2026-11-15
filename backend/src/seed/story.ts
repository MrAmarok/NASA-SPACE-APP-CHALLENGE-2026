/**
 * Day-by-day story of each astronaut over the 120 mission days: nights, exercise sessions,
 * EVAs, illness, drinks, weigh-ins, temperatures, blood pressure and questionnaires.
 * The telemetry rows (scenario.ts) and the domain rows (plan.ts) are both derived from it,
 * so the charts, the requests, the alerts and the medical history tell the same story.
 *
 * Times are on the station clock (UTC). "ago" = whole UTC days before the seed day
 * (0 = today; the mission started on day 120 before it). Pure module.
 */
import { DAY_MS, HOUR_MS, MINUTE_MS } from "../services/metric-math";
import { MISSION_DAYS, PERSONAS, Persona, SessionType, STORY } from "./crew";
import { stream } from "./random";

/* ------------------------------------------------------------------ clock */

export type SeedClock = {
  /** Seed time, truncated to the minute (never in the future of the real clock). */
  anchor: number;
  /** Mission day 1: exactly 120 days before the anchor. */
  startedAt: number;
  todayStart: number;
  today: string;
  dayStart: (ago: number) => number;
  dayKey: (ago: number) => string;
  /** Instant at `minutes` after midnight on the day `ago` days before the seed day. */
  at: (ago: number, minutes: number) => number;
  agoOf: (ms: number) => number;
};

export const seedClock = (now: Date): SeedClock => {
  const anchor = Math.floor(now.getTime() / MINUTE_MS) * MINUTE_MS;
  const todayStart = Math.floor(anchor / DAY_MS) * DAY_MS;
  const dayStart = (ago: number) => todayStart - ago * DAY_MS;
  return {
    anchor,
    startedAt: anchor - MISSION_DAYS * DAY_MS,
    todayStart,
    today: new Date(todayStart).toISOString().slice(0, 10),
    dayStart,
    dayKey: (ago) => new Date(dayStart(ago)).toISOString().slice(0, 10),
    at: (ago, minutes) => dayStart(ago) + Math.round(minutes * MINUTE_MS),
    agoOf: (ms) => Math.floor((todayStart - Math.floor(ms / DAY_MS) * DAY_MS) / DAY_MS),
  };
};

/* ------------------------------------------------------------------ types */

export type Night = {
  /** Days before the seed day of the morning the night ends. */
  ago: number;
  bedAt: number;
  wakeAt: number;
  durationMin: number;
  /** Perceived quality on waking (1–5), entered on the sleep-quality request. */
  quality: number | null;
  qualityAt: number | null;
};

export type Session = {
  ago: number;
  index: number;
  type: SessionType;
  startedAt: number;
  minutes: number;
  avgHr: number;
  peakHr: number;
  rpe: number | null;
  status: "completed" | "planned";
};

export type Drink = { at: number; volumeMl: number; drink: string };

export type Questionnaire = {
  ago: number;
  dueAt: number;
  status: "completed" | "skipped" | "overdue";
  answeredAt: number | null;
  answers: { fatigue: number; mood: number; stress: number; sleep_quality?: number } | null;
  note?: string;
};

export type DayPlan = {
  ago: number;
  /** Planned rest day (an exercise_session row of status "rest"). */
  rest: boolean;
  sessions: Session[];
  eva: { start: number; end: number } | null;
  /** 0 (healthy) … 1 (worst day of the illness). */
  illness: number;
  /** 0 … 1: workload stress (EVA preparation, short nights). */
  stress: number;
  drinks: Drink[];
  weighIns: { at: number; kg: number }[];
  temperatures: { at: number; value: number }[];
  bloodPressure:
    | { at: number; systolic: number; diastolic: number }
    | { missedDueAt: number }
    | null;
  questionnaire: Questionnaire | null;
};

export type PersonStory = {
  code: string;
  persona: Persona;
  /** Oldest first; only nights that ended before the seed time. */
  nights: Night[];
  /** Index = ago (0 = today … 120 = mission start day). */
  days: DayPlan[];
  /** Next planned session after the seed time. */
  next: Session;
};

/* ------------------------------------------------------------------ helpers */

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
const round1 = (value: number) => Math.round(value * 10) / 10;
const round50 = (value: number) => Math.round(value / 50) * 50;
const weekday = (clock: SeedClock, ago: number) => new Date(clock.dayStart(ago)).getUTCDay();

/** Illness severity per day of Kenji's viral episode (0 = healthy). */
export const illnessOn = (code: string, ago: number): number => {
  if (code !== STORY.illness.code) return 0;
  const profile: Record<number, number> = { 58: 0.6, 57: 1, 56: 0.85, 55: 0.5, 54: 0.25, 53: 0.12 };
  return profile[ago] ?? 0;
};

/** Workload stress (0–1) of a day. */
export const stressOn = (code: string, ago: number): number => {
  if (code === "AX-01") {
    if (ago <= STORY.evaPrep.from && ago >= STORY.evaPrep.to) {
      // Ramps up over the preparation, peaks the days before the EVA.
      return clamp(0.55 + (STORY.evaPrep.from - ago) / 30, 0.55, 1);
    }
    if (ago < STORY.shortNights.nights) return 0.65;
    return 0.2;
  }
  return 0;
};

/**
 * Moments `offsetsMin` before the anchor (latest last), compressed into [earliest, anchor]
 * when the day is too young for them: today's story stays on today's UTC day.
 */
export const beforeAnchor = (clock: SeedClock, offsetsMin: number[], earliest: number) => {
  const span = Math.max(...offsetsMin) * MINUTE_MS;
  const room = clock.anchor - earliest;
  const scale = room >= span ? 1 : Math.max(0, room - MINUTE_MS) / span;
  return offsetsMin.map((offset) => clock.anchor - Math.round(offset * MINUTE_MS * scale));
};

const DRINKS = ["Water", "Water", "Water", "Coffee", "Tea · meal", "Electrolyte drink"] as const;

/** Today's drinks for the astronauts whose total matters to the story. */
const TODAY_DRINKS: Record<string, { offsetMin: number; volumeMl: number; drink: string }[]> = {
  // Elena: 1.2 L by the seed time.
  "AX-01": [
    { offsetMin: 411, volumeMl: 300, drink: "Water" },
    { offsetMin: 248, volumeMl: 400, drink: "Electrolyte drink" },
    { offsetMin: 146, volumeMl: 250, drink: "Water" },
    { offsetMin: 96, volumeMl: 250, drink: "Tea · meal" },
  ],
  // Sofia: 1.1 L of her 2.5 L goal ("Hydration to watch").
  "AX-05": [
    { offsetMin: 386, volumeMl: 300, drink: "Water" },
    { offsetMin: 231, volumeMl: 400, drink: "Water" },
    { offsetMin: 34, volumeMl: 400, drink: "Electrolyte drink" },
  ],
};

/** Last nights matching the earlier crew cards (minutes), latest last. */
const LAST_NIGHTS: Record<string, number[]> = {
  // Elena: "Sleep down over 5 nights", average 5 h 12 min.
  "AX-01": [324, 318, 306, 300, 312],
  "AX-02": [425],
  "AX-03": [380],
  "AX-04": [415],
  "AX-05": [390],
};

/* ------------------------------------------------------------------ builder */

/** Kenji's body-mass dip during the illness (kg): down over 3 days, back within 12 days. */
const illnessMassDip = (code: string, ago: number) => {
  if (code !== STORY.illness.code) return 0;
  const sinceOnset = STORY.illness.from - ago;
  if (sinceOnset < 0) return 0;
  if (sinceOnset <= 2) return -0.8 * ((sinceOnset + 1) / 3);
  return -0.8 * Math.max(0, 1 - (sinceOnset - 2) / 12);
};

/** Fever readings (morning, evening) of Kenji's illness follow-up. */
const FEVER: Record<number, [number, number]> = {
  58: [37.6, 38.3], 57: [38.6, 38.4], 56: [38.2, 37.9], 55: [37.6, 37.4], 54: [37.2, 37.0], 53: [36.9, 36.8],
};

export function buildStory(code: string, clock: SeedClock): PersonStory {
  const persona = PERSONAS[code];
  const r = (name: string) => stream(code, name);
  const lastAgo = MISSION_DAYS;
  const inMission = (t: number) => t >= clock.startedAt && t <= clock.anchor;

  /* ---- nights: the night ending on the morning of day `ago` ---- */
  const sleepNoise = r("sleep-duration");
  const sleepDrift = r("sleep-drift");
  const sleepIll = r("sleep-illness");
  const wakeJitter = r("wake-time");
  const nights: Night[] = [];
  for (let ago = lastAgo; ago >= 0; ago -= 1) {
    const ill = illnessOn(code, ago);
    let duration = persona.sleepMin + 22 * sleepNoise.gauss(ago) + 10 * sleepDrift.smooth(ago, 9);
    if (weekday(clock, ago) === persona.exercise.restWeekday) duration += 14;
    if (code === "AX-01") duration -= 40 * stressOn(code, ago);
    if (persona.evas.includes(ago)) duration -= 38; // early start on EVA day
    if (persona.evas.includes(ago + 1)) duration += 24; // recovery night after the EVA
    if (ill) duration -= 60 * ill + 25 * sleepIll.unit(ago);
    duration = Math.round(clamp(duration, 270, 520));
    const wakeAt = clock.at(ago, persona.wakeMin + 9 * wakeJitter.gauss(ago));
    const bedAt = wakeAt - duration * MINUTE_MS;
    // A night counts once it ended (20 min margin before the seed time) after the launch.
    if (bedAt < clock.startedAt || wakeAt > clock.anchor - 20 * MINUTE_MS) continue;
    nights.push({ ago, bedAt, wakeAt, durationMin: duration, quality: null, qualityAt: null });
  }
  const tail = LAST_NIGHTS[code] ?? [];
  tail.forEach((duration, i) => {
    const night = nights[nights.length - tail.length + i];
    night.durationMin = duration;
    night.bedAt = night.wakeAt - duration * MINUTE_MS;
  });
  const qualityNoise = r("sleep-quality");
  const qualityMiss = r("sleep-quality-miss");
  const qualityDelay = r("sleep-quality-delay");
  nights.forEach((night, index) => {
    const ill = illnessOn(code, night.ago);
    const shortTail = code === STORY.shortNights.code && index >= nights.length - STORY.shortNights.nights;
    let quality = 3.3 + (night.durationMin - persona.sleepMin) / 45 + 0.6 * qualityNoise.gauss(night.ago);
    if (ill) quality -= 2 * ill;
    if (shortTail) quality = Math.min(quality, 2.6);
    night.quality = Math.round(clamp(quality, 1, 5));
    // The on-wake request is answered most mornings, 10–35 min after waking.
    const answered = index === nights.length - 1 || !qualityMiss.chance(night.ago, 0.05);
    if (!answered) return;
    night.qualityAt = Math.min(
      clock.anchor - MINUTE_MS,
      night.wakeAt + Math.round(10 + 25 * qualityDelay.unit(night.ago)) * MINUTE_MS,
    );
  });
  const nightByAgo = new Map(nights.map((night) => [night.ago, night]));

  /* ---- days ---- */
  const dayMiss = r("exercise-day-miss");
  const sessionMiss = r("exercise-session-miss");
  const sessionType = r("exercise-type");
  const sessionLength = r("exercise-minutes");
  const sessionStart = r("exercise-start");
  const sessionHr = r("exercise-hr");
  const sessionPeak = r("exercise-peak");
  const rpeGiven = r("exercise-rpe-given");
  const rpeValue = r("exercise-rpe");
  const drinkTotal = r("drink-total");
  const drinkCount = r("drink-count");
  const drinkWeight = r("drink-weight");
  const drinkTime = r("drink-time");
  const drinkKind = r("drink-kind");
  const massNoise = r("mass-noise");
  const massSkip = r("mass-skip");
  const massTime = r("mass-time");
  const tempNoise = r("temperature");
  const tempTime = r("temperature-time");
  const bpMiss = r("bp-miss");
  const bpTime = r("bp-time");
  const bpNoise = r("bp-value");
  const wbSkip = r("wellbeing-skip");
  const wbKind = r("wellbeing-skip-kind");
  const wbNoise = r("wellbeing-answers");
  const wbDelay = r("wellbeing-delay");
  const wbNote = r("wellbeing-note");

  const days: DayPlan[] = [];
  const massSlope = (persona.massNowKg - persona.massStartKg) / MISSION_DAYS;
  for (let ago = 0; ago <= lastAgo; ago += 1) {
    const ill = illnessOn(code, ago);
    const stress = stressOn(code, ago);
    const night = nightByAgo.get(ago);
    const wakeAt = night?.wakeAt ?? clock.at(ago, persona.wakeMin);
    const bedTonight = clock.at(ago, persona.wakeMin - persona.sleepMin + 24 * 60);

    /* EVA */
    const eva = persona.evas.includes(ago)
      ? { start: clock.at(ago, STORY.eva.clock), end: clock.at(ago, STORY.eva.clock + STORY.eva.hours * 60) }
      : null;

    /* exercise */
    const sessions: Session[] = [];
    const afterReview = code === "AX-04" && ago <= 20; // Lukas trains a little more after his review
    let rest = weekday(clock, ago) === persona.exercise.restWeekday || ill >= 0.5 || !!eva;
    if (!rest && !dayMiss.chance(ago, persona.exercise.dayMissRate * (afterReview ? 0.6 : 1))) {
      persona.exercise.sessions.forEach((template, index) => {
        const key = ago * 4 + index;
        const recovering = ill > 0 && ill < 0.5;
        if (recovering && index > 0) return;
        let missRate = persona.exercise.missRate * (afterReview ? 0.7 : 1);
        if (code === "AX-01" && stress >= 0.55 && index === 1) missRate = 0.45;
        if (sessionMiss.chance(key, missRate)) return;
        const type = sessionType.pick(key, template.types);
        let minutes = Math.round(sessionLength.range(key, template.minutes[0], template.minutes[1]));
        if (recovering) minutes = Math.round(minutes * 0.7);
        const startedAt = clock.at(ago, template.clock + sessionStart.int(key, -10, 15));
        const intensity = type === "treadmill" ? 58 : type === "cycle" ? 48 : 40;
        const avgHr = Math.round(persona.heartRate + intensity + 6 * sessionHr.gauss(key));
        const rpe = rpeGiven.chance(key, 0.72)
          ? clamp(Math.round((type === "ared" ? 6.6 : 5.8) + (code === "AX-05" ? 0.8 : 0) + 0.8 * rpeValue.gauss(key)), 3, 9)
          : null;
        sessions.push({
          ago,
          index: index + 1,
          type,
          startedAt,
          minutes,
          avgHr,
          peakHr: avgHr + Math.round(14 + 8 * sessionPeak.unit(key)),
          rpe,
          status: "completed",
        });
      });
    }
    // Never a finished session that ends after the seed time; none before the launch.
    const done = sessions.filter(
      (session) => session.startedAt >= clock.startedAt && session.startedAt + session.minutes * MINUTE_MS <= clock.anchor,
    );
    if (rest && clock.dayStart(ago) < clock.startedAt) rest = false;

    /* drinks */
    const drinks: Drink[] = [];
    const fixed = ago === 0 ? TODAY_DRINKS[code] : undefined;
    if (fixed) {
      const earliest = Math.max(clock.todayStart + MINUTE_MS, Math.min(wakeAt + 15 * MINUTE_MS, clock.anchor - 60 * MINUTE_MS));
      const times = beforeAnchor(clock, fixed.map((entry) => entry.offsetMin), earliest);
      fixed.forEach((entry, i) => drinks.push({ at: times[i], volumeMl: entry.volumeMl, drink: entry.drink }));
    } else {
      let [mean, sd] = persona.hydrationMl;
      if (code === "AX-05" && ago <= STORY.hydrationReminderFrom) mean += 180;
      if (ill) mean += 500 * Math.min(1, ill * 1.5);
      if (eva) mean += 350;
      const total = Math.max(1200, mean + sd * drinkTotal.gauss(ago));
      const count = drinkCount.int(ago, 5, 8);
      const weights = Array.from({ length: count }, (_, i) => 0.6 + drinkWeight.unit(ago * 10 + i));
      const sum = weights.reduce((a, b) => a + b, 0);
      const first = wakeAt + 20 * MINUTE_MS;
      const last = bedTonight - 50 * MINUTE_MS;
      weights.forEach((weight, i) => {
        const slot = first + ((last - first) * (i + 0.15 + 0.7 * drinkTime.unit(ago * 10 + i))) / count;
        const at = Math.round(slot / MINUTE_MS) * MINUTE_MS;
        let drink: string = i === 0 ? "Coffee" : drinkKind.pick(ago * 10 + i, DRINKS);
        if (ill && i % 2 === 0) drink = "Electrolyte drink";
        if (eva && at >= eva.start && at <= eva.end) drink = "In-suit drink bag";
        drinks.push({ at, volumeMl: Math.max(100, round50((total * weight) / sum)), drink });
      });
    }

    /* weigh-ins: after waking most days, in the evening about 3 days in 4, a few days none */
    const weighIns: { at: number; kg: number }[] = [];
    const trend = persona.massStartKg + massSlope * (MISSION_DAYS - ago) + illnessMassDip(code, ago);
    const morningKg = ago === 0 ? persona.massNowKg : round1(trend + (massNoise.unit(ago) - 0.5) * 0.3);
    const noWeighIn = ago !== 0 && massSkip.chance(ago, 0.06);
    if (!noWeighIn && (ago === 0 || !massSkip.chance(ago + 1000, 0.07))) {
      weighIns.push({ at: wakeAt + Math.round(14 + 22 * massTime.unit(ago)) * MINUTE_MS, kg: morningKg });
    }
    if (!noWeighIn && massSkip.unit(ago + 2000) > 0.25) {
      weighIns.push({
        at: clock.at(ago, 21 * 60 + 5 + Math.round(35 * massTime.unit(ago + 1000))),
        kg: round1(morningKg + 0.4 + 0.5 * massNoise.unit(ago + 1000)),
      });
    }

    /* body temperature: every morning; twice a day during the illness follow-up */
    const temperatures: { at: number; value: number }[] = [];
    const fever = code === STORY.illness.code ? FEVER[ago] : undefined;
    temperatures.push({
      at: wakeAt + Math.round(18 + 15 * tempTime.unit(ago)) * MINUTE_MS,
      // Today's reading is the usual value: nothing to flag in the latest vitals.
      value: fever ? fever[0] : round1(persona.bodyTemperature + (ago === 0 ? 0 : 0.12 * tempNoise.gauss(ago))),
    });
    if (fever) temperatures.push({ at: clock.at(ago, 19 * 60 + 10 + Math.round(20 * tempTime.unit(ago + 1000))), value: fever[1] });

    /* blood pressure: Elena's daily protocol at 15:00, the others three times a week */
    let bloodPressure: DayPlan["bloodPressure"] = null;
    if (ago > 0 && (code === "AX-01" || [1, 3, 5].includes(weekday(clock, ago)))) {
      const due = clock.at(ago, code === "AX-01" ? 15 * 60 : 17 * 60 + 30);
      // Elena misses a few readings, more of them during her short nights (never yesterday).
      const missed = code === "AX-01" && ago !== 1 && bpMiss.chance(ago, ago < 10 ? 0.12 : 0.07);
      if (missed) {
        bloodPressure = { missedDueAt: due };
      } else {
        bloodPressure = {
          at: due + Math.round(2 + 28 * bpTime.unit(ago)) * MINUTE_MS,
          systolic: Math.round(persona.bloodPressure.systolic + 4 * bpNoise.gauss(ago) + 4 * stress - 5 * ill),
          diastolic: Math.round(persona.bloodPressure.diastolic + 3 * bpNoise.gauss(ago + 1000) + 2 * stress - 3 * ill),
        };
      }
    }

    /* wellbeing questionnaire (daily reminder at the persona's time) */
    let questionnaire: Questionnaire | null = null;
    const due = clock.at(ago, persona.wellbeingMin);
    const sleepQuality = night?.quality ? { sleep_quality: night.quality } : {};
    if (ago > 0 && due >= clock.startedAt) {
      const skipRate = persona.skipRate + (code === "AX-01" && stress >= 0.55 ? 0.15 : 0) + (ill >= 0.85 ? 1 : 0);
      if (wbSkip.chance(ago, skipRate)) {
        // Half of the misses are skipped in the app, the others left unanswered (overdue).
        questionnaire = wbKind.chance(ago, 0.5)
          ? { ago, dueAt: due, status: "skipped", answeredAt: due + 2 * HOUR_MS, answers: null }
          : { ago, dueAt: due, status: "overdue", answeredAt: null, answers: null };
      } else {
        const tired = code === "AX-01" && ago < STORY.shortNights.nights;
        const answers = tired
          ? { fatigue: 4, mood: ago % 2 ? 3 : 2, stress: 3, ...sleepQuality }
          : {
              fatigue: clamp(Math.round(persona.wellbeing.fatigue + 1.3 * stress + 2.4 * ill + 0.55 * wbNoise.gauss(ago)), 1, 5),
              mood: clamp(Math.round(persona.wellbeing.mood - 0.9 * stress - 1.8 * ill + 0.5 * wbNoise.gauss(ago + 1000)), 1, 5),
              stress: clamp(Math.round(persona.wellbeing.stress + 1.7 * stress + 0.8 * ill + 0.5 * wbNoise.gauss(ago + 2000)), 1, 5),
              ...sleepQuality,
            };
        const delayMin = code === "AX-01" ? 20 + 70 * wbDelay.unit(ago) : 4 + 50 * wbDelay.unit(ago);
        questionnaire = { ago, dueAt: due, status: "completed", answeredAt: due + Math.round(delayMin) * MINUTE_MS, answers };
        if (code === "AX-01" && stress >= 0.8 && wbNote.chance(ago, 0.4)) questionnaire.note = "Long EVA preparation day.";
        if (code === STORY.illness.code && ill >= 0.5) questionnaire.note = "Feverish, resting today.";
      }
    } else if (ago === 0 && due >= clock.startedAt && code !== "AX-01" && code !== "AX-04") {
      // Today: answered by everyone except Elena and Lukas, whose questionnaire stays open.
      questionnaire = {
        ago,
        dueAt: due,
        status: "completed",
        answeredAt: Math.max(clock.todayStart + MINUTE_MS, Math.min(due + 12 * MINUTE_MS, clock.anchor - 3 * MINUTE_MS)),
        answers: {
          fatigue: clamp(Math.round(persona.wellbeing.fatigue), 1, 5),
          mood: clamp(Math.round(persona.wellbeing.mood), 1, 5),
          stress: clamp(Math.round(persona.wellbeing.stress), 1, 5),
          ...sleepQuality,
        },
      };
    }

    days.push({
      ago,
      rest,
      sessions: done,
      eva,
      illness: ill,
      stress,
      drinks: drinks.filter((drink) => inMission(drink.at)).sort((a, b) => a.at - b.at),
      weighIns: weighIns.filter((entry) => inMission(entry.at)),
      temperatures: temperatures.filter((entry) => inMission(entry.at)),
      bloodPressure:
        bloodPressure && inMission("at" in bloodPressure ? bloodPressure.at : bloodPressure.missedDueAt)
          ? bloodPressure
          : null,
      questionnaire: questionnaire && inMission(questionnaire.dueAt) ? questionnaire : null,
    });
  }

  /* ---- next planned session (after the seed time, outside rest days) ---- */
  let next: Session | undefined;
  for (let ago = 0; ago >= -7 && !next; ago -= 1) {
    if (weekday(clock, ago) === persona.exercise.restWeekday) continue;
    for (const [index, template] of persona.exercise.sessions.entries()) {
      const startedAt = clock.at(ago, template.clock);
      if (startedAt <= clock.anchor) continue;
      next = {
        ago,
        index: index + 1,
        type: template.types[0],
        startedAt,
        minutes: Math.round((template.minutes[0] + template.minutes[1]) / 2),
        avgHr: 0,
        peakHr: 0,
        rpe: null,
        status: "planned",
      };
      break;
    }
  }

  return { code, persona, nights, days, next: next! };
}
