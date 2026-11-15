import assert from "node:assert/strict";
import { test } from "node:test";
import { bucketDays, chartWeeks, domainTicks, minutesOfDay, niceDomain, type ChartDay } from "./daily-series";

const NOW = "2026-11-14T14:06:00Z";

test("bucketDays keeps every UTC day of the period, empty days included, today last and in progress", () => {
  const days = bucketDays(
    [
      { at: "2026-11-14T06:52:00Z", value: 68.4 },
      { at: "2026-11-12T21:30:00Z", value: 69.1 },
      { at: "2026-11-12T06:45:00Z", value: 68.5 },
      { at: "2026-11-10T23:59:59Z", value: 99 }, // outside the 4-day window
    ],
    4,
    NOW,
  );
  assert.deepEqual(
    days.map((d) => [d.date.slice(0, 10), d.readings.map((r) => r.value), d.inProgress]),
    [
      ["2026-11-11", [], false],
      ["2026-11-12", [68.5, 69.1], false],
      ["2026-11-13", [], false],
      ["2026-11-14", [68.4], true],
    ],
  );
});

test("chartWeeks splits on Mondays and leaves today and empty days out of each week's mean", () => {
  // 2026-11-08 is a Sunday, 2026-11-09 a Monday.
  const days: ChartDay[] = [
    { date: "2026-11-08T00:00:00Z", value: 2000 },
    { date: "2026-11-09T00:00:00Z", value: 2400 },
    { date: "2026-11-10T00:00:00Z", value: null },
    { date: "2026-11-11T00:00:00Z", value: 2800 },
    { date: "2026-11-12T00:00:00Z", value: 1200, inProgress: true },
  ];
  const weeks = chartWeeks(days);
  assert.deepEqual(
    weeks.map((w) => [w.from, w.to, w.mean]),
    [
      [0, 0, 2000],
      [1, 4, 2600],
    ],
  );
});

test("niceDomain is not anchored on zero, snaps to the step and keeps a minimum span", () => {
  assert.deepEqual(niceDomain([68.1, 69.4], { step: 0.5, pad: 0.2, minSpan: 1.5 }), [67.5, 70]);
  // A flat series still gets the minimum span.
  assert.deepEqual(niceDomain([68.4], { step: 0.5, pad: 0.2, minSpan: 1.5 }), [68, 69.5]);
  // Amounts stop at the floor.
  assert.deepEqual(niceDomain([0, 1200, 2500], { step: 500, pad: 250, minSpan: 1000, floor: 0 }), [0, 3000]);
  assert.deepEqual(niceDomain([1300, 3350, 2500], { step: 500, pad: 250, minSpan: 1000 }), [1000, 4000]);
});

test("a wide domain moves out to its coarser ticks, so both ends are labeled", () => {
  // 69.5 → 77 would tick every 2 kg from 69.5 and leave 77 unlabeled.
  const domain = niceDomain([70, 76, 76.7, 73], { step: 0.5, pad: 0.2, minSpan: 1.5 });
  assert.deepEqual(domain, [68, 78]);
  assert.deepEqual(domainTicks(domain, 0.5), [68, 70, 72, 74, 76, 78]);
});

test("domainTicks never draws more than 6 ticks", () => {
  assert.deepEqual(domainTicks([67.5, 70], 0.5), [67.5, 68, 68.5, 69, 69.5, 70]);
  assert.deepEqual(domainTicks([0, 4000], 500), [0, 1000, 2000, 3000, 4000]);
});

test("minutesOfDay reads the UTC clock", () => {
  assert.equal(minutesOfDay("2026-11-14T11:05:30Z"), 665.5);
});
