/**
 * Sleep nights (GET /me/sleep, §5.5): one entry per night, whatever the number of
 * `sleep_duration` measurements recorded for it (watch, then a manual correction…).
 *
 * A night is dated by the morning it ends: the UTC day of its wake-up time
 * (`properties.wakeAt`, else the measurement time). For one night, a manual entry (the
 * astronaut confirmed or adjusted their hours) wins over a device reading; between entries of
 * the same kind the most recently recorded one (`createdAt`) wins, so a later correction
 * replaces an earlier one.
 *
 * Pure (no database import) so it is unit-tested directly.
 */

export type NightCandidate = {
  /** Wake-up time (ISO), or the measurement time when the entry carries no wake-up time. */
  wakeAt: string;
  manual: boolean;
  /** Epoch ms the entry was recorded. */
  createdAt: number;
};

/** "2026-11-15" — the night ending that morning (UTC). */
export const nightKey = (iso: string) => new Date(iso).toISOString().slice(0, 10);

/**
 * Keeps one row per night (manual first, then the latest recorded) and returns the last
 * `count` nights, oldest first.
 */
export function pickNights<T>(rows: T[], describe: (row: T) => NightCandidate, count: number): T[] {
  const best = new Map<string, { row: T; c: NightCandidate }>();
  for (const row of rows) {
    const c = describe(row);
    if (Number.isNaN(Date.parse(c.wakeAt))) continue;
    const key = nightKey(c.wakeAt);
    const current = best.get(key);
    if (
      !current ||
      (c.manual && !current.c.manual) ||
      (c.manual === current.c.manual && c.createdAt > current.c.createdAt)
    ) {
      best.set(key, { row, c });
    }
  }
  return [...best.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-Math.max(1, count))
    .map(([, v]) => v.row);
}

/**
 * `pickNights` for rows of several users: one row per (user, night), every night kept unless
 * `count` limits each user to their last nights. Rows without a user are left out.
 */
export function pickNightsByUser<T>(
  rows: T[],
  userOf: (row: T) => string | null,
  describe: (row: T) => NightCandidate,
  count = Number.MAX_SAFE_INTEGER,
): T[] {
  const byUser = new Map<string, T[]>();
  for (const row of rows) {
    const user = userOf(row);
    if (!user) continue;
    byUser.set(user, [...(byUser.get(user) ?? []), row]);
  }
  return [...byUser.values()].flatMap((list) => pickNights(list, describe, count));
}

/**
 * Bed / wake-up times sent with a manual sleep entry: both or none, valid ISO dates, the
 * wake-up strictly after bedtime and the night shorter than 24 h. Returns an error message,
 * or null when acceptable.
 */
export function sleepWindowError(bedAt?: string, wakeAt?: string): string | null {
  if (bedAt === undefined && wakeAt === undefined) return null;
  if (bedAt === undefined || wakeAt === undefined) return "bedAt and wakeAt go together";
  const bed = Date.parse(bedAt);
  const wake = Date.parse(wakeAt);
  if (Number.isNaN(bed) || Number.isNaN(wake)) return "bedAt and wakeAt must be ISO dates";
  if (wake <= bed) return "wakeAt must be after bedAt";
  if (wake - bed >= 24 * 3_600_000) return "A night must be shorter than 24 h";
  return null;
}
