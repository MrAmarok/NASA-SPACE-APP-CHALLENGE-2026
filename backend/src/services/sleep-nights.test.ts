import { expect, test } from "bun:test";
import { nightKey, pickNights, sleepWindowError, type NightCandidate } from "./sleep-nights";

type Row = NightCandidate & { id: string };
const row = (id: string, wakeAt: string, manual: boolean, createdAt: string): Row => ({
  id,
  wakeAt,
  manual,
  createdAt: Date.parse(createdAt),
});
const pick = (rows: Row[], count = 14) => pickNights(rows, (r) => r, count).map((r) => r.id);

test("a night is the UTC day of its wake-up", () => {
  expect(nightKey("2026-11-15T07:00:00Z")).toBe("2026-11-15");
  expect(nightKey("2026-11-15T00:20:00Z")).toBe("2026-11-15");
});

test("one entry per night: the manual entry wins over the watch, whatever the order", () => {
  const rows = [
    row("watch-14", "2026-11-14T06:50:00Z", false, "2026-11-14T07:00:00Z"),
    row("manual-14", "2026-11-14T07:00:00Z", true, "2026-11-14T09:00:00Z"),
    row("watch-15", "2026-11-15T06:40:00Z", false, "2026-11-15T07:00:00Z"),
    row("manual-13", "2026-11-13T07:00:00Z", true, "2026-11-13T08:00:00Z"),
    row("watch-13", "2026-11-13T06:30:00Z", false, "2026-11-13T09:30:00Z"),
  ];
  expect(pick(rows)).toEqual(["manual-13", "manual-14", "watch-15"]);
});

test("a later correction replaces an earlier one of the same kind", () => {
  const rows = [
    row("confirmed", "2026-11-15T07:00:00Z", true, "2026-11-15T08:00:00Z"),
    row("adjusted", "2026-11-15T06:15:00Z", true, "2026-11-15T12:00:00Z"),
    row("watch-a", "2026-11-14T06:00:00Z", false, "2026-11-14T06:05:00Z"),
    row("watch-b", "2026-11-14T06:10:00Z", false, "2026-11-14T06:15:00Z"),
  ];
  expect(pick(rows)).toEqual(["watch-b", "adjusted"]);
});

test("returns the last `count` distinct nights, oldest first", () => {
  const rows = Array.from({ length: 10 }, (_, i) =>
    row(`n${i}`, new Date(Date.parse("2026-11-06T07:00:00Z") + i * 86_400_000).toISOString(), false, "2026-11-16T00:00:00Z"),
  );
  // Two entries for the last night still count as one night.
  rows.push(row("n9-manual", "2026-11-15T07:30:00Z", true, "2026-11-16T00:00:00Z"));
  expect(pick(rows, 3)).toEqual(["n7", "n8", "n9-manual"]);
});

test("bed / wake-up times: both or none, ISO, wake-up after bedtime, under 24 h", () => {
  expect(sleepWindowError()).toBeNull();
  expect(sleepWindowError("2026-11-14T22:00:00Z", "2026-11-15T07:00:00Z")).toBeNull();
  expect(sleepWindowError("2026-11-14T22:00:00Z")).toBe("bedAt and wakeAt go together");
  expect(sleepWindowError("yesterday", "2026-11-15T07:00:00Z")).toBe("bedAt and wakeAt must be ISO dates");
  expect(sleepWindowError("2026-11-15T07:00:00Z", "2026-11-15T07:00:00Z")).toBe("wakeAt must be after bedAt");
  expect(sleepWindowError("2026-11-14T06:00:00Z", "2026-11-15T07:00:00Z")).toBe("A night must be shorter than 24 h");
});
