import assert from "node:assert/strict";
import { test } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { RecoveryCard } from "./recovery-card";

const render = (values: { fromBpm: number | null; toBpm: number | null; deltaBpm: number | null }) =>
  renderToStaticMarkup(<RecoveryCard recovery={{ ...values, perceivedExertion: null }} provenance="Simulated watch" />);

test("a falling recovery heart rate shows the measured BPM as the headline", () => {
  const html = render({ fromBpm: 142, toBpm: 118, deltaBpm: -24 });
  assert.match(html, /text-value-xl[^>]*>118</);
  assert.match(html, /Change: −24 bpm in 1 min · from 142 bpm/);
  assert.match(html, /bpm 1 min after exercise/);
});

test("the change agrees with both measured endpoints", () => {
  const html = render({ fromBpm: 118, toBpm: 125, deltaBpm: -24 });
  assert.match(html, /text-value-xl[^>]*>125</);
  assert.match(html, /Change: \+7 bpm/);
});

test("a delta alone never becomes an absolute heart rate", () => {
  const html = render({ fromBpm: null, toBpm: null, deltaBpm: -24 });
  assert.match(html, /text-value-xl[^>]*>—</);
  assert.match(html, /Change: −24 bpm/);
});

test("missing readings stay missing", () => {
  const html = render({ fromBpm: null, toBpm: null, deltaBpm: null });
  assert.match(html, /No reading after the session/);
  assert.doesNotMatch(html, /Change:/);
});
