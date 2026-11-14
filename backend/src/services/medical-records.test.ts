import { describe, expect, test } from "bun:test";
import { eq } from "drizzle-orm";

describe.skipIf(!process.env.DATABASE_URL)("medical history details (database)", () => {
  test("list includes lab results and notes only for the requested user's records", async () => {
    const { db } = await import("../db");
    const { user, medicalRecord, medicalResult, medicalNote } = await import("../schemas");
    const { medicalRecordService } = await import("./medical-records");
    const [owner] = await db.insert(user).values({ firstname: "History", lastname: "Test" }).returning();
    const [other] = await db.insert(user).values({ firstname: "Other", lastname: "Test" }).returning();
    try {
      const [record] = await db.insert(medicalRecord).values({
        userId: owner.id, type: "lab", title: "Demo lab", performedAt: new Date(),
        source: "entry", sourceLabel: "Test", author: "Test", summary: "One result",
      }).returning();
      await db.insert(medicalResult).values({ recordId: record.id, parameter: "Example", valueNumber: 5, unit: "unit", position: 0 });
      await db.insert(medicalNote).values({ recordId: record.id, author: "Test", text: "Demo note" });
      const result = await medicalRecordService.list(owner.id, {});
      expect("records" in result).toBe(true);
      if (!("records" in result)) throw new Error(result.error);
      expect(result.records).toHaveLength(1);
      expect(result.records[0].results?.[0]).toMatchObject({ parameter: "Example", value: 5 });
      expect(result.records[0].notes?.[0].text).toBe("Demo note");
      const isolated = await medicalRecordService.list(other.id, {});
      expect(isolated).toMatchObject({ records: [], nextCursor: null });
    } finally {
      await db.delete(user).where(eq(user.id, owner.id));
      await db.delete(user).where(eq(user.id, other.id));
    }
  });
});
