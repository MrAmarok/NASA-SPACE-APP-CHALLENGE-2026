import { describe, expect, test } from "bun:test";
import { alert } from "../schemas";
import { Alert } from "./alert";

const row = (
  id: string,
  severity: string,
  raisedAt: string,
  extra: Partial<typeof alert.$inferSelect> = {},
): Alert =>
  Alert.fromDatabase({
    id,
    astronautId: "user-1",
    missionId: "artemis-5",
    category: "vitals",
    severity,
    kind: "experimental_trend",
    title: id,
    summary: id,
    message: id,
    evidence: null,
    origin: "simulated_device",
    source: "Watch (simulated)",
    raisedAt: new Date(raisedAt),
    acknowledgedAt: null,
    acknowledgedBy: null,
    escalatedAt: null,
    escalatedBy: null,
    escalationMessage: null,
    resolvedAt: null,
    ...extra,
  });

describe("Alert", () => {
  const caution = row("caution-recent", "caution", "2026-11-14T13:54:00Z", {
    acknowledgedAt: new Date("2026-11-14T13:55:00Z"),
    acknowledgedBy: "user-1",
  });
  const critical = row("critical-old", "critical", "2026-11-14T10:00:00Z");
  const cautionOld = row("caution-old", "caution", "2026-11-14T09:00:00Z", {
    resolvedAt: new Date("2026-11-14T11:00:00Z"),
  });

  test("sorts by severity, then most recent first", () => {
    expect([cautionOld, caution, critical].sort(Alert.compare).map((item) => item.getId())).toEqual([
      "critical-old",
      "caution-recent",
      "caution-old",
    ]);
  });

  test("filters by status", () => {
    const all = [caution, critical, cautionOld];
    const ids = (status?: Parameters<Alert["matchesStatus"]>[0]) =>
      all.filter((item) => item.matchesStatus(status)).map((item) => item.getId());
    expect(ids("active")).toEqual(["caution-recent", "critical-old"]);
    expect(ids("acknowledged")).toEqual(["caution-recent"]);
    expect(ids("unacknowledged")).toEqual(["critical-old"]);
    expect(ids("resolved")).toEqual(["caution-old"]);
    expect(ids()).toHaveLength(3);
  });

  test("serializes astronaut codes and omits missing evidence", () => {
    const json = caution.toJSON((id) => (id === "user-1" ? "AX-01" : id));
    expect(json.astronautId).toBe("AX-01");
    expect(json.acknowledgedBy).toBe("AX-01");
    expect(json).not.toHaveProperty("evidence");
    expect(json.escalatedAt).toBeNull();
  });
});
