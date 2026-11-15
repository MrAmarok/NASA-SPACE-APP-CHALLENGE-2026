/**
 * Crew accounts for the ARTEMIS-5 scenario: user, credential, astronaut profile (code,
 * role, PIN, badge), preferences and the personal gridstack dashboard. Every step is an
 * upsert keyed on the crew email / astronaut code.
 */
import { and, eq, inArray, ne, or } from "drizzle-orm";
import { db } from "../db";
import { AuthUser } from "../models/auth-user";
import { Dashboard, DashboardLayoutItem } from "../models/dashboard";
import { UserPreference } from "../models/user-preference";
import { astronaut, user, userCredential, userSession } from "../schemas";
import { CrewSeed, DASHBOARDS, MISSION_ID, PREFERENCES, RETIRED_CODES } from "./crew";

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

/**
 * Former demo accounts (AX-06): the astronaut profile is removed, so the account leaves
 * the mission crew and can no longer sign in with a PIN or a badge; its sessions end.
 * Returns the codes that were retired.
 */
export async function retireCrewMembers(): Promise<string[]> {
  const rows = await db
    .select({ userId: astronaut.userId, code: astronaut.code })
    .from(astronaut)
    .where(inArray(astronaut.code, RETIRED_CODES));
  if (!rows.length) return [];
  const userIds = rows.map((row) => row.userId);
  await db.delete(userSession).where(inArray(userSession.userId, userIds));
  await db.delete(astronaut).where(inArray(astronaut.userId, userIds));
  return rows.map((row) => row.code);
}

/** Layout saved by the earlier seed for every crew member (before the per-role boards). */
const LEGACY_LAYOUT_IDS = ["heart-rate", "spo2", "sleep", "blood-pressure", "activity", "mood", "habitat", "forecast-sleep"];
const isLegacyLayout = (layout: DashboardLayoutItem[]) =>
  layout.length === LEGACY_LAYOUT_IDS.length && layout.every((item, index) => item.id === LEGACY_LAYOUT_IDS[index]);

const objectOr = (value: unknown) =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};

/**
 * Personal dashboard and preferences. The dashboard is created once and then kept, unless
 * it still has the earlier seed's shared layout or `reset` is set; preferences get the
 * astronaut's defaults filled in and the user's own choices kept (all replaced with `reset`).
 */
export async function seedPreferences(userId: string, code: string, options: { reset: boolean }) {
  const seed = DASHBOARDS[code];
  const firstname = seed.name.split(" — ")[0];
  // Dashboards of earlier seeds were named "<firstname> — personal" (or "— personnel").
  const names = [seed.name, `${firstname} — personnel`];
  const dashboards = await Dashboard.findForUser(userId);
  const existing = dashboards.find((item) => names.includes(item.toJSON().name));
  let dashboardId: string;
  if (!existing) {
    dashboardId = (await new Dashboard({ userId, name: seed.name, layout: seed.layout, widgets: seed.widgets }).store()).getId();
  } else {
    const current = existing.toJSON();
    dashboardId = current.id;
    if (options.reset || isLegacyLayout(current.layout)) {
      await new Dashboard({
        id: current.id,
        userId,
        name: seed.name,
        layout: seed.layout,
        widgets: seed.widgets,
        version: current.version + 1,
      }).store();
    }
  }

  const defaults = PREFERENCES[code];
  const current = (await UserPreference.forUser(userId)).toJSON();
  const stored = options.reset ? {} : current.settings;
  const keepDefault =
    !options.reset &&
    current.defaultDashboardId &&
    dashboards.some((item) => item.getId() === current.defaultDashboardId);
  await new UserPreference({
    userId,
    theme: options.reset || current.theme === "system" ? defaults.theme : current.theme,
    timezone: options.reset ? "UTC" : current.timezone,
    defaultDashboardId: keepDefault ? current.defaultDashboardId : dashboardId,
    settings: {
      ...defaults.settings,
      ...stored,
      sleepSchedule: { ...defaults.settings.sleepSchedule, ...objectOr(stored.sleepSchedule) },
      privacy: { ...defaults.settings.privacy, ...objectOr(stored.privacy) },
      goals: { ...defaults.settings.goals, ...objectOr(stored.goals) },
    },
  }).store();
  return dashboardId;
}
