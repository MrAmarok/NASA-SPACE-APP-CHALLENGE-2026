import assert from "node:assert/strict";
import { test } from "node:test";
import { Children, isValidElement, type CSSProperties, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { BarChart, LineChart, Sparkline } from "./charts";

for (const count of [7, 14, 30]) {
  test(`${count} sleep bars and their labels retain space inside the widget`, () => {
    const chart = BarChart({
      bars: Array.from({ length: count }, (_, i) => ({ value: 400, label: String(i + 1) })),
      max: 480,
      reference: 410,
    });
    const plot = Children.toArray(chart.props.children).filter(isValidElement)[1];
    const rows = Children.toArray((plot.props as { children: ReactNode }).children).filter(isValidElement);
    assert.equal(rows.length, 2);
    for (const row of rows) {
      const props = row.props as { className: string; style?: CSSProperties; children: ReactNode };
      const gap = props.style?.columnGap ?? props.className.match(/gap-\[(\d+)%\]/)?.[1];
      assert.ok(gap != null, "chart and label rows must specify their spacing");
      const gapPercent = Number.parseFloat(String(gap));
      assert.ok(gapPercent * (count - 1) <= 50, "gaps must leave at least half the chart width for bars");
      assert.equal(Children.toArray(props.children).filter(isValidElement).length, count + (rows[0] === row ? 1 : 0));
    }
  });
}

test("line charts label their vertical scale in the metric unit", () => {
  const html = renderToStaticMarkup(<LineChart points={[{ value: 70 }]} domain={[50, 90]} unit="bpm" />);
  for (const tick of ["50 bpm", "70 bpm", "90 bpm"]) assert.ok(html.includes(tick));
});

test("sleep axes display hours and minutes and compact axes retain both bounds", () => {
  const sleep = renderToStaticMarkup(<LineChart points={[{ value: 420 }]} domain={[360, 480]} duration />);
  for (const tick of ["6h 00m", "7h 00m", "8h 00m"]) assert.ok(sleep.includes(tick));
  const compact = renderToStaticMarkup(<Sparkline values={[60, 80]} height={28} unit="bpm" />);
  assert.ok(compact.includes("60 bpm"));
  assert.ok(compact.includes("80 bpm"));
  assert.ok(!compact.includes("70 bpm"));
});

test("charts with an existing custom axis can suppress the shared axis", () => {
  const html = renderToStaticMarkup(<LineChart points={[{ value: 70 }]} domain={[50, 90]} unit="bpm" showYAxis={false} />);
  assert.ok(!html.includes("90 bpm"));
});

test("a sparkline breaks its line on a gap and keeps the gap's width", () => {
  const html = renderToStaticMarkup(<Sparkline values={[null, null, 60, 62, null, 70]} unit="bpm" />);
  const d = /<path d="([^"]+)"/.exec(html)?.[1] ?? "";
  // Two segments: slots 2–3, then slot 5 alone; slot 2 starts at 40 % of the width.
  assert.equal((d.match(/M/g) ?? []).length, 2);
  assert.ok(d.startsWith("M40.00 "), d);
});

test("connectGaps joins readings taken days apart and marks each one", () => {
  // Blood pressure every few days over 30 daily slots.
  const values = Array.from({ length: 30 }, (_, i) => (i % 3 === 2 ? 120 + (i % 5) : null));
  const html = renderToStaticMarkup(<Sparkline values={values} connectGaps />);
  const d = /<path d="([^"]+)"/.exec(html)?.[1] ?? "";
  assert.equal((d.match(/M/g) ?? []).length, 1, "one continuous line");
  assert.equal((d.match(/L/g) ?? []).length, 9, "through the 10 readings");
  // 9 small dots + the end dot.
  assert.equal((html.match(/rounded-full/g) ?? []).length, 10);

  const line = renderToStaticMarkup(
    <LineChart points={values.map((value) => ({ value }))} domain={[110, 130]} connectGaps showYAxis={false} />,
  );
  assert.equal((/<path d="([^"]+)"/.exec(line)?.[1].match(/M/g) ?? []).length, 1);
});
