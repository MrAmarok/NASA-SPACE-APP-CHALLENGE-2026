"""Build a standalone held-out evaluation chart from recorded model reports."""
import html
import json
from pathlib import Path

from data import PROFILES


def build_report(root):
    sections = []
    colors = ["var(--chart-1, #4f9cf9)", "var(--chart-2, #22c5a0)", "var(--chart-3, #e5a742)"]
    for metric, (_, _, _, unit) in PROFILES.items():
        report = json.loads((root / metric / "evaluation.json").read_text())
        rows = [("Persistence", report["persistence"]["mae"]),
                ("Ridge", report["held_out_candidates"]["ridge"]["mae"]),
                ("GPU-trained CNN", report["held_out_candidates"]["neural"]["mae"])]
        maximum = max(value for _, value in rows)
        bars = []
        for i, (label, value) in enumerate(rows):
            y = 12 + i * 39
            bars.append(f'<text x="0" y="{y + 16}">{label}</text>'
                        f'<rect x="150" y="{y}" width="{value / maximum * 310:.2f}" height="23" fill="{colors[i]}" rx="3"/>'
                        f'<text x="{160 + value / maximum * 310:.2f}" y="{y + 16}">{value:.4f}</text>')
        faults = report["fault_scenarios"]
        recalls = " · ".join(f'{html.escape(k)} {v["event_recall"]:.0%}' for k, v in faults.items())
        sections.append(f'<section><p class="label">{html.escape(metric)} · MAE in {html.escape(unit)}</p>'
                        f'<svg role="img" aria-label="Held-out forecast error, lower is better" viewBox="0 0 560 135">{"".join(bars)}</svg>'
                        f'<p>Selected on validation: {html.escape(report["selection"]["winner"])}. '
                        f'Nominal false alarm episodes/hour: {report["nominal_false_alert_episodes_per_hour"]:.2f}.</p>'
                        f'<p>Fault event recall across 8 events per type: {recalls}.</p></section>')
    page = '''<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<style>body{margin:0;color:var(--foreground,#ddd);font-family:var(--font-sans,system-ui)}
section{padding:16px;background:var(--card,#1d2230);border-radius:var(--radius,10px);margin:12px 0}
p{line-height:1.5;font-size:13px}.label{font-size:15px;font-weight:600;margin-top:0}svg{width:100%;height:160px}text{fill:var(--foreground,#ddd);font-size:12px;font-family:var(--font-sans,system-ui)}</style>
<p>Held-out forecasting MAE averaged across 10 horizons. Lower is better. All results use synthetic telemetry; model choice uses validation data only.</p>
''' + "".join(sections) + '<p>Intervals and fault metrics are empirical. GPU training does not establish performance on real spacecraft telemetry.</p></html>'
    (root / "report.html").write_text(page)
    print(root / "report.html")


if __name__ == "__main__":
    build_report(Path(__file__).parent / "artifacts")
