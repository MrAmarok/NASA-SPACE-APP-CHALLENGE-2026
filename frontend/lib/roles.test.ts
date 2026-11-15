import { describe, expect, test } from "bun:test";
import { isDoctorRole } from "./roles";

describe("isDoctorRole", () => {
  test("recognizes the seeded doctor role and English variants", () => {
    for (const role of ["Médecin de bord", "medecin", "Doctor", "Medical officer", "physician "]) {
      expect(isDoctorRole(role)).toBe(true);
    }
  });

  test("rejects other crew roles", () => {
    for (const role of ["Commandante", "Pilote", "Flight engineer", "medical researcher", ""]) {
      expect(isDoctorRole(role)).toBe(false);
    }
  });
});
