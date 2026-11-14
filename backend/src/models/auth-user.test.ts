import { expect, test } from "bun:test";
import { AuthUser } from "./auth-user";

test("AuthUser normalizes email addresses", () => {
  expect(AuthUser.normalizeEmail("  ADA@EXAMPLE.COM ")).toBe("ada@example.com");
});

test("AuthUser verifies its password without exposing the hash", async () => {
  const credential = await AuthUser.createCredential(
    "ada@example.com",
    "correct-horse-battery-staple",
  );
  const user = new AuthUser({
    id: "user-id",
    firstname: "Ada",
    lastname: "Lovelace",
    ...credential,
  });

  expect(await user.verifyPassword("correct-horse-battery-staple")).toBe(true);
  expect(await user.verifyPassword("wrong-password")).toBe(false);
  expect(user.toJSON()).toEqual({
    id: "user-id",
    firstname: "Ada",
    lastname: "Lovelace",
  });
});
