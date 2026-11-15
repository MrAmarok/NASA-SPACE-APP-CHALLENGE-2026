import assert from "node:assert/strict";
import { test } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { PeriodStats, periodStats } from "./period-stats";

test("period statistics retain aggregate extremes and compare first and last valid values", () => {
  assert.deepEqual(periodStats([
    { value: null }, { value: 98, min: 96, max: 99 },
    { value: 97, min: 91, max: 100 }, { value: 99 }, { value: null },
  ]), { min: 91, max: 100, change: 1 });
});

test("missing and single readings cannot invent a variation", () => {
  assert.equal(periodStats([{ value: null }, { value: NaN }]), null);
  assert.deepEqual(periodStats([{ value: 0 }]), { min: 0, max: 0, change: null });
  assert.deepEqual(periodStats([{ value: 420 }, { value: 390 }]), { min: 390, max: 420, change: -30 });
});

test("sleep statistics use hours and minutes for the range and signed change", () => {
  const render = (values: number[]) => renderToStaticMarkup(
    <PeriodStats points={values.map((value) => ({ value }))} unit="min" period="7 days" duration />,
  );
  const html = render([413, 440, 425]);
  for (const value of ["6h 53m", "7h 20m", "+12 min"]) assert.ok(html.includes(value));
  assert.ok(!html.includes("413 min"));
  assert.ok(render([425, 413]).includes("-12 min"));
  assert.ok(render([30, 59]).includes("30 min"));
  assert.ok(render([30, 60]).includes("1h 00m"));
  assert.ok(render([425, 365]).includes("−1h 00m"));
  assert.ok(render([425]).includes("—"));
});
