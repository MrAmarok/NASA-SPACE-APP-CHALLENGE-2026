/**
 * Crew accounts for the ARTEMIS-5 scenario: user, credential, astronaut profile
 * (code, role, PIN, badge), preferences and the personal gridstack dashboard.
 * Every step is an upsert keyed on the crew email / astronaut code.
 */
import { and, eq, ne, or } from "drizzle-orm";
import { db } from "../db";
import { AuthUser } from "../models/auth-user";
import { Dashboard, DashboardLayoutItem, DashboardWidget } from "../models/dashboard";
import { UserPreference } from "../models/user-preference";
import { astronaut, user, userCredential } from "../schemas";
import { CrewSeed, MISSION_ID } from "./scenario";

const randomPassword = () => `${crypto.randomUUID()}${crypto.randomUUID()}`;

/**
 * Creates or updates one crew member and returns its user id. A code or badge
 * held by another user (e.g. the former generic demo operator) is released.
 */
export async function upsertCrewMember(
  member: CrewSeed,
  options: { pinHash: string; password?: string },
): Promise<{ userId: string; created: boolean }> {
  const email = AuthUser.normalizeEmail(member.email);
  const [existing] = await db
    .select({ userId: userCredential.userId })
    .from(userCredential)
    .where(eq(userCredential.email, email))
    .limit(1);

  let userId = existing?.userId;
  const created = !userId;
  if (!userId) {
    const [row] = await db
      .insert(user)
      .values({ firstname: member.firstname, lastname: member.lastname })
      .returning();
    userId = row.id;
    const credential = await AuthUser.createCredential(email, options.password ?? randomPassword());
    await db.insert(userCredential).values({ userId, ...credential });
  } else {
    await db
      .update(user)
      .set({ firstname: member.firstname, lastname: member.lastname })
      .where(eq(user.id, userId));
    if (options.password) {
      const credential = await AuthUser.createCredential(email, options.password);
      await db
        .update(userCredential)
        .set({ passwordHash: credential.passwordHash, updatedAt: new Date() })
        .where(eq(userCredential.userId, userId));
    }
  }

  await db
    .delete(astronaut)
    .where(
      and(
        or(eq(astronaut.code, member.code), eq(astronaut.badgeUid, member.badgeUid)),
        ne(astronaut.userId, userId),
      ),
    );
  const profile = {
    code: member.code,
    role: member.role,
    missionId: MISSION_ID,
    pinHash: options.pinHash,
    badgeUid: member.badgeUid,
  };
  await db
    .insert(astronaut)
    .values({ userId, ...profile })
    .onConflictDoUpdate({ target: astronaut.userId, set: profile });
  return { userId, created };
}

/** Elena's saved layout (frontend/lib/mock/settings.ts `defaultLayout`, docs §6.1). */
const DEFAULT_LAYOUT: DashboardLayoutItem[] = [
  { id: "heart-rate", x: 0, y: 0, width: 3, height: 2, visible: true, period: "7d" },
  { id: "spo2", x: 3, y: 0, width: 3, height: 2, visible: true, period: "7d" },
  { id: "sleep", x: 6, y: 0, width: 6, height: 4, visible: true, period: "7d" },
  { id: "blood-pressure", x: 0, y: 2, width: 3, height: 2, visible: true, period: "7d" },
  { id: "activity", x: 3, y: 2, width: 3, height: 2, visible: true, period: "7d" },
  { id: "mood", x: 0, y: 4, width: 3, height: 2, visible: true, period: "7d" },
  { id: "habitat", x: 3, y: 4, width: 3, height: 2, visible: true, period: "7d" },
  { id: "forecast-sleep", x: 6, y: 4, width: 6, height: 2, visible: true, period: "7d" },
];

const DEFAULT_WIDGETS: DashboardWidget[] = [
  { id: "heart-rate", type: "metric", query: { metric: "heart_rate" } },
  { id: "spo2", type: "metric", query: { metric: "spo2" } },
  { id: "sleep", type: "sleep", query: { nights: 14 } },
  { id: "blood-pressure", type: "metric", query: { metric: "blood_pressure" } },
  { id: "activity", type: "exercise", query: { days: 14 } },
  { id: "mood", type: "questionnaire", query: { limit: 1 } },
  { id: "habitat", type: "environment", query: { missionId: MISSION_ID, module: "habitat" } },
  { id: "forecast-sleep", type: "forecast", query: { metric: "sleep_duration", horizon: 3 } },
];

/** frontend/lib/mock/settings.ts `userSettings` + daily goals. */
const DEFAULT_SETTINGS = {
  defaultPeriod: "7d",
  privacy: {
    questionnaireVisibility: "me_and_medical_team",
    shareReadinessWithCommand: true,
    offlineRetentionDays: 30,
    sessionLockMinutes: 5,
  },
  goals: { exercise_duration: 60, hydration: 2500 },
};

const objectOr = (value: unknown) =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};

/**
 * Personal dashboard (created once, never overwritten) and preferences
 * (defaults filled in, user choices kept).
 */
export async function seedPreferences(userId: string, firstname: string) {
  const name = `${firstname} — personal`;
  // Dashboards seeded before the English migration were named "<firstname> — personnel".
  const names = [name, `${firstname} — personnel`];
  const dashboards = await Dashboard.findForUser(userId);
  const dashboard =
    dashboards.find((item) => names.includes(item.toJSON().name)) ??
    (await new Dashboard({
      userId,
      name,
      layout: DEFAULT_LAYOUT,
      widgets: DEFAULT_WIDGETS,
    }).store());

  const current = (await UserPreference.forUser(userId)).toJSON();
  const settings = current.settings;
  const keepDefault =
    current.defaultDashboardId &&
    dashboards.some((item) => item.getId() === current.defaultDashboardId);
  await new UserPreference({
    userId,
    theme: current.theme,
    timezone: current.timezone,
    defaultDashboardId: keepDefault ? current.defaultDashboardId : dashboard.getId(),
    settings: {
      ...DEFAULT_SETTINGS,
      ...settings,
      privacy: { ...DEFAULT_SETTINGS.privacy, ...objectOr(settings.privacy) },
      goals: { ...DEFAULT_SETTINGS.goals, ...objectOr(settings.goals) },
    },
  }).store();
  return dashboard.getId();
}
