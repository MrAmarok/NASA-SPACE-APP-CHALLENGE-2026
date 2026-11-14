import { Elysia, t } from "elysia";
import {
  authService,
  bearerToken,
  InvalidCredentialsError,
} from "../services/auth";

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
)
.post(
  "/crew-login",
  async ({ body, set }) => {
    try {
      const result = await authService.loginCrew(body.astronautId, body.pin);
      return {
        token: result.token,
        expiresAt: result.expiresAt.toISOString(),
        astronaut: {
          id: result.astronaut.userId,
          code: result.astronaut.code,
          role: result.astronaut.role,
          missionId: result.astronaut.missionId,
          user: result.user.toJSON(),
        },
      };
    } catch (error) {
      if (!(error instanceof InvalidCredentialsError)) throw error;
      set.status = 401;
      return { error: "Invalid astronaut credentials" };
    }
  },
  {
    body: t.Object({
      astronautId: t.String({ minLength: 1 }),
      pin: t.String({ minLength: 6, maxLength: 6 }),
    }),
    detail: {
      tags: ["Authentication"],
      summary: "Log in with an astronaut PIN",
      description: "Creates a session for a configured astronaut profile.",
    },
  },
)
.post(
  "/badge",
  async ({ body, set }) => {
    try {
      const result = await authService.loginBadge(body.badgeUid);
      return {
        token: result.token,
        expiresAt: result.expiresAt.toISOString(),
        astronaut: {
          id: result.astronaut.userId,
          code: result.astronaut.code,
          role: result.astronaut.role,
          missionId: result.astronaut.missionId,
          user: result.user.toJSON(),
        },
      };
    } catch (error) {
      if (!(error instanceof InvalidCredentialsError)) throw error;
      set.status = 401;
      return { error: "Invalid badge" };
    }
  },
  {
    body: t.Object({ badgeUid: t.String({ minLength: 1, maxLength: 255 }) }),
    detail: {
      tags: ["Authentication"],
      summary: "Log in with a badge",
      description: "Creates a session for the astronaut associated with a badge.",
    },
  },
)
.post(
  "/logout",
  async ({ headers }) => {
    await authService.logout(bearerToken(headers.authorization));
    return { ok: true };
  },
  {
    detail: {
      tags: ["Authentication"],
      summary: "Log out",
      description: "Invalidates the current Bearer session.",
      security: [{ bearerAuth: [] }],
    },
  },
);
