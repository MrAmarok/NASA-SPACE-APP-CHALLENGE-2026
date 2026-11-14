import assert from "node:assert/strict";
import { test } from "node:test";
import { periodStats } from "./period-stats";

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
