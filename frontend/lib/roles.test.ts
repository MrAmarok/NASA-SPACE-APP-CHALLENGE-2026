import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { isDoctorRole } from "./roles";

describe("isDoctorRole", () => {
  test("recognizes the seeded doctor role and English variants", () => {
    for (const role of ["Médecin de bord", "medecin", "Doctor", "Medical officer", "physician "]) {
      assert.equal(isDoctorRole(role), true, role);
    }
  });

  test("rejects other crew roles", () => {
    for (const role of ["Commandante", "Pilote", "Flight engineer", "medical researcher", ""]) {
      assert.equal(isDoctorRole(role), false, role);
    }
  });
});
