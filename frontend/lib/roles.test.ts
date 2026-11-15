import assert from "node:assert/strict";
import { test } from "node:test";
import { isDoctorRole } from "./roles";

test("recognizes the seeded doctor role and English variants", () => {
  for (const role of ["Médecin de bord", "medecin", "Doctor", "Medical officer", "physician "]) {
    assert.equal(isDoctorRole(role), true);
  }
});

test("rejects other crew roles", () => {
  for (const role of ["Commandante", "Pilote", "Flight engineer", "medical researcher", ""]) {
    assert.equal(isDoctorRole(role), false);
  }
});
