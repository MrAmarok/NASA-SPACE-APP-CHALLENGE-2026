import { DAY_MS, round } from "./metric-math";

type Night = { at: number; value: number };
type Model = "mean7" | "mean28" | "ridge10" | "ridge100";
const average = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const features = (ys: number[], i: number) => {
  const recent = average(ys.slice(i - 7, i));
  return [1, (ys[i - 1] - recent) / 60, (ys[i - 7] - recent) / 60,
    (recent - average(ys.slice(i - 28, i))) / 60];
};

// Solve the small regularized normal equation with pivoting.
function solve(a: number[][], b: number[]) {
  const rows = a.map((row, i) => [...row, b[i]]);
  for (let k = 0; k < b.length; k++) {
    let pivot = k;
    for (let j = k + 1; j < b.length; j++) if (Math.abs(rows[j][k]) > Math.abs(rows[pivot][k])) pivot = j;
    [rows[k], rows[pivot]] = [rows[pivot], rows[k]];
    const scale = rows[k][k];
    if (Math.abs(scale) < 1e-10) return b.map(() => 0);
    for (let j = k; j <= b.length; j++) rows[k][j] /= scale;
    for (let i = 0; i < b.length; i++) if (i !== k) {
      const factor = rows[i][k];
      for (let j = k; j <= b.length; j++) rows[i][j] -= factor * rows[k][j];
    }
  }
  return rows.map(row => row[b.length]);
}

function predict(ys: number[], h: number, model: Model) {
  const base = average(ys.slice(-7));
  if (model.startsWith("mean")) return average(ys.slice(model === "mean7" ? -7 : -28));
  const alpha = model === "ridge10" ? 10 : 100;
  const a = Array.from({ length: 4 }, (_, i) => Array.from({ length: 4 }, (_, j) => i === j ? (i ? alpha : 0.001) : 0));
  const b = [0, 0, 0, 0];
  for (let i = 28; i + h <= ys.length; i++) {
    const x = features(ys, i);
    const y = (ys[i + h - 1] - average(ys.slice(i - 7, i))) / 60;
    for (let j = 0; j < 4; j++) {
      b[j] += x[j] * y;
      for (let k = 0; k < 4; k++) a[j][k] += x[j] * x[k];
    }
  }
  return Math.max(0, Math.min(1440, base + 60 * solve(a, b).reduce((s, w, i) => s + w * features(ys, ys.length)[i], 0)));
}

/** Daily minutes only. Validation, calibration and final evaluation never share targets. */
export function sleepForecast(observations: Night[], horizon = 3) {
  const days = new Map<number, Night>();
  for (const night of [...observations].sort((a, b) => a.at - b.at)) {
    if (Number.isFinite(night.value) && night.value >= 0 && night.value <= 1440)
      days.set(Math.floor(night.at / DAY_MS), night);
  }
  const nights = [...days.values()];
  // Gaps are explicit: autoregression only uses the latest consecutive daily run.
  let start = 0;
  for (let i = 1; i < nights.length; i++) if (Math.floor(nights[i].at / DAY_MS) - Math.floor(nights[i - 1].at / DAY_MS) !== 1) start = i;
  const history = nights.slice(start);
  const ys = history.map(n => n.value);
  const n = ys.length;
  if (n < 100) return null;
  const validation = Math.floor(n * .55), calibration = Math.floor(n * .7), test = Math.floor(n * .85);
  const steps = Math.max(1, Math.min(14, Math.floor(horizon)));
  const models: Model[] = ["mean7", "mean28", "ridge10", "ridge100"];
  const errors = (model: Model, from: number, to: number, h: number) => {
    const result: number[] = [];
    for (let i = from; i + h <= to; i++) result.push(Math.abs(predict(ys.slice(0, i), h, model) - ys[i + h - 1]));
    return result;
  };
  const points = [], evaluation = [];
  for (let h = 1; h <= steps; h++) {
    const candidates = models.map(model => ({ model, mae: average(errors(model, validation, calibration, h)) }));
    candidates.sort((a, b) => a.mae - b.mae);
    const model = candidates[0].model;
    const calibrated = errors(model, calibration, test, h).sort((a, b) => a - b);
    const spread = calibrated[Math.min(calibrated.length - 1, Math.ceil((calibrated.length + 1) * .9) - 1)];
    if (!Number.isFinite(spread)) return null;
    const value = predict(ys, h, model);
    const heldout = errors(model, test, n, h);
    points.push({ at: new Date(history[n - 1].at + h * DAY_MS).toISOString(), value: round(value), lower: round(Math.max(0, value - spread)), upper: round(Math.min(1440, value + spread)) });
    evaluation.push({ horizon: h, model, candidates, testSamples: heldout.length, testMaeMinutes: average(heldout), testCoverage: heldout.filter(e => e <= spread).length / heldout.length });
  }
  return { method: "sleep_autoregression" as const, trainingWindow: `${n} nights`, horizon: steps, points, evaluation };
}
