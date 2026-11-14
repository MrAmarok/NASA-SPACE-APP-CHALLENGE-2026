import assert from "node:assert/strict";
import { test } from "node:test";
import { Children, isValidElement, type CSSProperties, type ReactNode } from "react";
import { BarChart } from "./charts";

for (const count of [7, 14, 30]) {
  test(`${count} sleep bars and their labels retain space inside the widget`, () => {
    const chart = BarChart({
      bars: Array.from({ length: count }, (_, i) => ({ value: 400, label: String(i + 1) })),
      max: 480,
      reference: 410,
    });
    const rows = Children.toArray(chart.props.children).filter(isValidElement);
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
