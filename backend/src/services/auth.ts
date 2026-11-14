import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt } from "drizzle-orm";
import { db } from "../db";
import { User } from "../models/user";
import { user, userCredential, userSession } from "../schemas";

const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 30;

const hashToken = (token: string) =>
  createHash("sha256").update(token).digest("hex");

export class InvalidCredentialsError extends Error {
  constructor() {
    super("Invalid email or password");
  }
}

export class AuthService {
  public async createUser(
    email: string,
    password: string,
    firstname: string,
    lastname: string,
  ): Promise<{ user: User; token: string; expiresAt: Date }> {
    const [row] = await db
      .insert(user)
      .values({ firstname, lastname })
      .returning();
    await db.insert(userCredential).values({
      userId: row.id,
      email: email.toLowerCase(),
      passwordHash: await Bun.password.hash(password),
    });
    return this.createSession(User.fromDatabase(row));
  }

  public async login(
    email: string,
    password: string,
  ): Promise<{ user: User; token: string; expiresAt: Date }> {
    const rows = await db
      .select({ user })
      .from(userCredential)
      .innerJoin(user, eq(userCredential.userId, user.id))
      .where(eq(userCredential.email, email.toLowerCase()))
      .limit(1);
    const account = rows[0];
    if (!account) throw new InvalidCredentialsError();

    const credentials = await db
      .select({ passwordHash: userCredential.passwordHash })
      .from(userCredential)
      .where(eq(userCredential.userId, account.user.id))
      .limit(1);
    if (
      !credentials[0] ||
      !(await Bun.password.verify(password, credentials[0].passwordHash))
    ) {
      throw new InvalidCredentialsError();
    }

    return this.createSession(User.fromDatabase(account.user));
  }

  private async createSession(user: User) {
    const token = randomBytes(32).toString("base64url");
    const expiresAt = new Date(Date.now() + SESSION_TTL_MS);

    await db.insert(userSession).values({
      userId: user.getUuid(),
      tokenHash: hashToken(token),
      expiresAt,
    });

    return { user, token, expiresAt };
  }

  public async resolveToken(
    token: string | undefined,
  ): Promise<User | undefined> {
    if (!token) return undefined;

    const rows = await db
      .select({ user })
      .from(userSession)
      .innerJoin(user, eq(userSession.userId, user.id))
      .where(
        and(
          eq(userSession.tokenHash, hashToken(token)),
          gt(userSession.expiresAt, new Date()),
        ),
      )
      .limit(1);

    return rows[0] ? User.fromDatabase(rows[0].user) : undefined;
  }
}

export const authService = new AuthService();

export const bearerToken = (authorization?: string) =>
  authorization?.startsWith("Bearer ")
    ? authorization.slice("Bearer ".length).trim()
    : undefined;

export const authenticatedUser = (authorization?: string) =>
  authService.resolveToken(bearerToken(authorization));
