/**
 * Deterministic randomness for the demo generator. Every value is a pure function of a
 * text key and an index, so the scenario is reproducible and adding a new stream never
 * shifts the values of another one.
 */

/** FNV-1a, 32 bits. */
export const hashText = (text: string): number => {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
};

/** Integer finalizer (murmur3 fmix32). */
const mix = (value: number): number => {
  let h = value >>> 0;
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
};

/** Uniform value in [0, 1) for (seed, index). */
export const unit = (seed: number, index: number): number =>
  mix(seed ^ mix(Math.floor(index) + 0x9e3779b9)) / 4294967296;

/** Standard normal value for (seed, index) (Box–Muller). */
export const gauss = (seed: number, index: number): number => {
  const u = Math.max(1e-12, unit(seed, index * 2));
  const v = unit(seed, index * 2 + 1);
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
};

/**
 * A named noise stream: `stream("AX-01", "hr")` always yields the same values.
 * `smooth(t, period)` is a continuous noise in [-1, 1] (cosine interpolation of one random
 * value per period), for slow drifts.
 */
export const stream = (...parts: (string | number)[]) => {
  const seed = hashText(parts.join("|"));
  return {
    seed,
    unit: (index: number) => unit(seed, index),
    gauss: (index: number) => gauss(seed, index),
    range: (index: number, low: number, high: number) => low + unit(seed, index) * (high - low),
    int: (index: number, low: number, high: number) =>
      low + Math.floor(unit(seed, index) * (high - low + 1)),
    chance: (index: number, probability: number) => unit(seed, index) < probability,
    pick: <T>(index: number, items: readonly T[]): T =>
      items[Math.floor(unit(seed, index) * items.length)],
    smooth: (t: number, period: number) => {
      const position = t / period;
      const k = Math.floor(position);
      const f = position - k;
      const a = unit(seed, k) * 2 - 1;
      const b = unit(seed, k + 1) * 2 - 1;
      const w = (1 - Math.cos(Math.PI * f)) / 2;
      return a * (1 - w) + b * w;
    },
  };
};

export type Stream = ReturnType<typeof stream>;

const HEX = "0123456789abcdef";

/**
 * Deterministic UUIDv7-shaped id: the 48-bit timestamp of the row, then bits from the
 * stream. Ids sort by time like real ones and are stable across runs with the same clock.
 */
export const uuidFor = (ms: number, s: Stream, index: number): string => {
  const time = Math.max(0, Math.floor(ms)).toString(16).padStart(12, "0").slice(-12);
  let rest = "";
  for (let i = 0; i < 20; i += 1) rest += HEX[Math.floor(unit(s.seed, index * 20 + i) * 16)];
  const variant = HEX[8 + Math.floor(unit(s.seed, index * 20 + 99) * 4)];
  return `${time.slice(0, 8)}-${time.slice(8, 12)}-7${rest.slice(0, 3)}-${variant}${rest.slice(3, 6)}-${rest.slice(6, 18)}`;
};
