/**
 * Offline PIN check: verifier hash, sealed cookie round trip, lock after repeated failures.
 * Run with `bun test lib/server/crew-pins.test.ts` (node:test API).
 */
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { clearFailures, hashPin, lockedUntil, openVerifiers, recordFailure, sealVerifiers, verifyPin, type PinVerifiers } from "./crew-pins";

const profile = { firstname: "Elena", lastname: "Vasquez", role: "commander", missionId: "artemis-5", userId: "user-elena" };

describe("crew-pins", () => {
  test("only the PIN that was learned online opens the session offline", () => {
    const v = hashPin("123456");
    assert.equal(verifyPin("123456", v), true);
    assert.equal(verifyPin("123457", v), false);
    assert.equal(verifyPin("", v), false);
    assert.notEqual(hashPin("123456").salt, v.salt, "random salt per sign-in");
  });

  test("sealed cookie round trip; a tampered or foreign cookie knows nobody", () => {
    const verifiers: PinVerifiers = { "AX-01": { ...hashPin("123456"), at: 1, ...profile } };
    const sealed = sealVerifiers(verifiers);
    assert.ok(!sealed.includes("Elena"), "encrypted, not just encoded");
    const opened = openVerifiers(sealed);
    assert.equal(opened["AX-01"].firstname, "Elena");
    assert.equal(verifyPin("123456", opened["AX-01"]), true);
    assert.deepEqual(openVerifiers(`${sealed.slice(0, -4)}AAAA`), {});
    assert.deepEqual(openVerifiers(undefined), {});
  });

  test("keeps the astronauts learned most recently", () => {
    const verifiers: PinVerifiers = {};
    for (let i = 0; i < 15; i++) verifiers[`AX-${i}`] = { salt: "s", hash: "h", at: i, ...profile };
    const opened = openVerifiers(sealVerifiers(verifiers));
    assert.equal(Object.keys(opened).length, 12);
    assert.ok(opened["AX-14"] && !opened["AX-0"]);
  });

  test("5 wrong offline PINs lock the code for 5 minutes", () => {
    const code = `AX-lock-${Math.random()}`;
    const t0 = 1_700_000_000_000;
    for (let i = 0; i < 4; i++) recordFailure(code, t0);
    assert.equal(lockedUntil(code, t0), 0);
    recordFailure(code, t0);
    assert.equal(lockedUntil(code, t0 + 1_000), t0 + 5 * 60_000);
    assert.equal(lockedUntil(code, t0 + 5 * 60_000 + 1), 0, "unlocked afterwards");
    clearFailures(code);
    assert.equal(lockedUntil(code, t0), 0);
  });
});
