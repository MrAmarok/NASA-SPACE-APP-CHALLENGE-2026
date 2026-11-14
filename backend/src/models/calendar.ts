/** UTC calendar helpers shared by the request, reminder and exercise domains. */

export const MINUTE_MS = 60_000;
export const HOUR_MS = 60 * MINUTE_MS;
export const DAY_MS = 24 * HOUR_MS;

/** "YYYY-MM-DD" of an instant, in UTC. */
export const utcDayKey = (date: Date): string => date.toISOString().slice(0, 10);

export const utcDayStart = (day: string): Date => new Date(`${day}T00:00:00.000Z`);

export const isDayKey = (value: string): boolean =>
  /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(utcDayStart(value).getTime());

/** Resolves `?date=` ("today", "YYYY-MM-DD" or nothing → today). Null if invalid. */
export const parseDayParam = (value: string | undefined, now: Date): string | null => {
  if (value === undefined || value === "" || value === "today") return utcDayKey(now);
  return isDayKey(value) ? value : null;
};

/** "HH:MM" → minutes since midnight, or null if malformed. */
export const parseClock = (value: string): number | null => {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value);
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
};

export const formatClock = (minutes: number): string =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

export const atClock = (day: string, minutes: number): Date =>
  new Date(utcDayStart(day).getTime() + minutes * MINUTE_MS);

export const addDays = (day: string, days: number): string =>
  utcDayKey(new Date(utcDayStart(day).getTime() + days * DAY_MS));
