import { expect, test } from "bun:test";
import { canEditCrewVitals, isDoctor, validVitalCorrection } from "./medical-permissions";

test("recognizes the seeded doctor role and English doctor roles", () => {
  for (const role of ["Médecin de bord", "medecin", "Doctor", "Medical officer"]) expect(isDoctor(role)).toBe(true);
  for (const role of ["Pilote", "Commandante", "not a doctor", "medical researcher"]) expect(isDoctor(role)).toBe(false);
});

test("only doctors in the target mission may edit crew vitals", () => {
  expect(canEditCrewVitals({ role: "Médecin de bord", missionId: "a" }, "a")).toBe(true);
  expect(canEditCrewVitals({ role: "Médecin de bord", missionId: "a" }, "b")).toBe(false);
  expect(canEditCrewVitals({ role: "Pilote", missionId: "a" }, "a")).toBe(false);
  expect(canEditCrewVitals({ role: "Doctor", missionId: null }, null)).toBe(false);
});

test("corrections permit critical values but require a reason and consistent blood pressure", () => {
  expect(validVitalCorrection("heart_rate", { value: 190, reason: "Verified reading" })).toBe(true);
  expect(validVitalCorrection("heart_rate", { value: NaN, reason: "Verified reading" })).toBe(false);
  expect(validVitalCorrection("spo2", { value: 80, reason: " " })).toBe(false);
  expect(validVitalCorrection("blood_pressure", { value: 120, reason: "Verified reading" })).toBe(false);
  expect(validVitalCorrection("blood_pressure", { value: 120, reason: "Verified reading", components: { systolic: 120, diastolic: 80 } })).toBe(true);
  expect(validVitalCorrection("blood_pressure", { value: 120, reason: "Verified reading", components: { systolic: 130, diastolic: 80 } })).toBe(false);
});
