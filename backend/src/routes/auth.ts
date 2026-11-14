import { Elysia, t } from "elysia";
import { authService, InvalidCredentialsError } from "../services/auth";

export const authRoutes = new Elysia({ prefix: "/auth" }).post(
  "/register",
  async ({ body, set }) => {
    const result = await authService.createUser(
      body.email,
      body.password,
      body.firstname,
      body.lastname,
    );
    set.status = 201;
    return {
      user: result.user.toJSON(),
      token: result.token,
      expiresAt: result.expiresAt.toISOString(),
    };
  },
  {
    body: t.Object({
      email: t.String({ format: "email", maxLength: 255 }),
      password: t.String({ minLength: 8, maxLength: 255 }),
      firstname: t.String({ minLength: 1 }),
      lastname: t.String({ minLength: 1 }),
    }),
    detail: {
      tags: ["Authentication"],
      summary: "Register a user",
      description:
        "Creates an authenticated user and returns a session token for subsequent API requests.",
    },
  },
).post(
  "/login",
  async ({ body, set }) => {
    try {
      const result = await authService.login(body.email, body.password);
      return {
        user: result.user.toJSON(),
        token: result.token,
        expiresAt: result.expiresAt.toISOString(),
      };
    } catch (error) {
      if (!(error instanceof InvalidCredentialsError)) throw error;
      set.status = 401;
      return { error: "Invalid email or password" };
    }
  },
  {
    body: t.Object({
      email: t.String({ format: "email", maxLength: 255 }),
      password: t.String({ minLength: 1, maxLength: 255 }),
    }),
    detail: {
      tags: ["Authentication"],
      summary: "Log in",
      description: "Validates credentials and returns a session token.",
    },
  },
);
