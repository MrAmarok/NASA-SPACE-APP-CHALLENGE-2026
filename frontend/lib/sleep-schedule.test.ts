/**
 * Usual sleep hours: clock parsing, nights built across midnight, the nights to log and
 * their status. Run with `bun test lib/sleep-schedule.test.ts` (node:test API).
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  clockOf,
  formatClock,
  isSleepSchedule,
  logDays,
  CONFIRMED_SOURCE,
  logStatus,
  matchesSchedule,
  nightDay,
  normalizeClock,
  nightFromClock,
  parseClock,
  sleepMinutes,
  templateNight,
} from "./sleep-schedule";
import type { SleepNight } from "./types";

const schedule = { bedtime: "20:00", wakeTime: "07:00" };

test("24 h clock times only", () => {
  assert.equal(parseClock("20:00"), 1200);
  assert.equal(parseClock("07:05"), 425);
  assert.equal(parseClock("00:00"), 0);
  for (const bad of ["24:00", "7:00", "07:60", "7h", "", "07:00 PM"]) assert.equal(parseClock(bad), null, bad);
  assert.equal(formatClock(425), "07:05");
  assert.equal(normalizeClock("2230"), "22:30");
  assert.equal(normalizeClock("730"), "07:30");
  assert.equal(normalizeClock(" 7:30 "), "07:30");
  assert.equal(normalizeClock("07:30"), "07:30");
  for (const bad of ["2460", "7", "7:3", "abc", "22h30"]) assert.equal(normalizeClock(bad), null, bad);
  assert.equal(formatClock(1440 + 30), "00:30");
});

test("sleep length across midnight", () => {
  assert.equal(sleepMinutes("20:00", "07:00"), 660);
  assert.equal(sleepMinutes("01:00", "08:30"), 450);
  assert.equal(sleepMinutes("13:00", "20:00"), 420, "a daytime sleep stays the same day");
  assert.equal(sleepMinutes("07:00", "07:00"), null);
  assert.equal(isSleepSchedule(schedule), true);
  assert.equal(isSleepSchedule({ bedtime: "22:00", wakeTime: "22:00" }), false);
  assert.equal(isSleepSchedule({ bedtime: "10 pm", wakeTime: "07:00" }), false);
});

test("the template on the night ending Nov 15: bed on the 14th, wake on the 15th", () => {
  assert.deepEqual(templateNight("2026-11-15", schedule), {
    bedAt: "2026-11-14T20:00:00.000Z",
    wakeAt: "2026-11-15T07:00:00.000Z",
    durationMin: 660,
  });
  // After midnight: both on the 15th.
  assert.deepEqual(nightFromClock("2026-11-15", "00:30", "06:00"), {
    bedAt: "2026-11-15T00:30:00.000Z",
    wakeAt: "2026-11-15T06:00:00.000Z",
    durationMin: 330,
  });
  assert.equal(nightFromClock("2026-11-15", "07:00", "07:00"), null);
  assert.equal(nightDay("2026-11-15T07:00:00.000Z"), "2026-11-15");
  assert.equal(clockOf("2026-11-14T20:00:00.000Z"), "20:00");
});

test("the nights to log: tonight's only once its wake time has passed", () => {
  assert.deepEqual(logDays("2026-11-15T09:00:00Z", schedule, 3), ["2026-11-15", "2026-11-14", "2026-11-13"]);
  assert.deepEqual(logDays("2026-11-15T05:00:00Z", schedule, 3), ["2026-11-14", "2026-11-13", "2026-11-12"]);
  assert.deepEqual(logDays("2026-11-15T05:00:00Z", schedule, 2, true), ["2026-11-15", "2026-11-14"], "already recorded");
  assert.equal(logDays("2026-11-15T09:00:00Z", null).length, 7);
});

const night = (over: Partial<SleepNight>): SleepNight => ({
  date: "2026-11-15T07:00:00Z",
  durationMin: 660,
  bedAt: "2026-11-14T20:00:00Z",
  wakeAt: "2026-11-15T07:00:00Z",
  perceivedQuality: null,
  origin: "manual",
  source: "Manual entry",
  ...over,
});

test("status of a night: confirmed, adjusted, measured or still a suggestion", () => {
  assert.equal(logStatus(night({}), schedule), "confirmed");
  assert.equal(matchesSchedule(night({}), schedule), true);
  assert.equal(logStatus(night({ bedAt: "2026-11-14T21:15:00Z", durationMin: 585 }), schedule), "adjusted");
  assert.equal(logStatus(night({ origin: "simulated_device", source: "Watch" }), schedule), "measured");
  assert.equal(logStatus(night({ origin: "simulated_device", durationMin: null }), schedule), "unconfirmed");
  assert.equal(logStatus(undefined, schedule), "unconfirmed");
  assert.equal(logStatus(night({}), null), "adjusted", "without usual hours, an entry is an adjustment");
  // A watch reading confirmed as it was stays "confirmed", even off the usual hours.
  assert.equal(
    logStatus(night({ bedAt: "2026-11-14T18:09:00Z", wakeAt: "2026-11-15T01:14:00Z", durationMin: 425, source: CONFIRMED_SOURCE }), schedule),
    "confirmed",
  );
});
