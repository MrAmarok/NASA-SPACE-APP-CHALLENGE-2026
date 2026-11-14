import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt, or } from "drizzle-orm";
import { db } from "../db";
import { AuthUser } from "../models/auth-user";
import { astronaut, user, userCredential, userSession } from "../schemas";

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
  ): Promise<{ user: AuthUser; token: string; expiresAt: Date }> {
    const credential = await AuthUser.createCredential(email, password);
    const [row] = await db
      .insert(user)
      .values({ firstname, lastname })
      .returning();
    const [credentialRow] = await db.insert(userCredential).values({
      userId: row.id,
      ...credential,
    }).returning();
    return this.createSession(
      AuthUser.fromCredentialedDatabase(row, credentialRow),
    );
  }

  public async login(
    email: string,
    password: string,
  ): Promise<{ user: AuthUser; token: string; expiresAt: Date }> {
    const rows = await db
      .select({ user, credential: userCredential })
      .from(userCredential)
      .innerJoin(user, eq(userCredential.userId, user.id))
      .where(eq(userCredential.email, AuthUser.normalizeEmail(email)))
      .limit(1);
    const account = rows[0];
    if (!account) throw new InvalidCredentialsError();

    const authUser = AuthUser.fromCredentialedDatabase(
      account.user,
      account.credential,
    );
    if (!(await authUser.verifyPassword(password))) {
      throw new InvalidCredentialsError();
    }

    return this.createSession(authUser);
  }

  private async createSession(user: AuthUser) {
    const token = randomBytes(32).toString("base64url");
    const expiresAt = new Date(Date.now() + SESSION_TTL_MS);

    await db.insert(userSession).values({
      userId: user.getUuid(),
      tokenHash: hashToken(token),
      expiresAt,
    });

    return { user, token, expiresAt };
  }

  public async loginCrew(
    astronautId: string,
    pin: string,
  ): Promise<{
    user: AuthUser;
    astronaut: typeof astronaut.$inferSelect;
    token: string;
    expiresAt: Date;
  }> {
    const rows = await db
      .select({ user, credential: userCredential, astronaut })
      .from(astronaut)
      .innerJoin(user, eq(astronaut.userId, user.id))
      .innerJoin(userCredential, eq(userCredential.userId, user.id))
      .where(or(eq(astronaut.userId, astronautId), eq(astronaut.code, astronautId)))
      .limit(1);
    const account = rows[0];
    if (!account || !(await Bun.password.verify(pin, account.astronaut.pinHash))) {
      throw new InvalidCredentialsError();
    }

    return {
      ...(await this.createSession(
        AuthUser.fromCredentialedDatabase(account.user, account.credential),
      )),
      astronaut: account.astronaut,
    };
  }

  public async loginBadge(
    badgeUid: string,
  ): Promise<{
    user: AuthUser;
    astronaut: typeof astronaut.$inferSelect;
    token: string;
    expiresAt: Date;
  }> {
    const rows = await db
      .select({ user, credential: userCredential, astronaut })
      .from(astronaut)
      .innerJoin(user, eq(astronaut.userId, user.id))
      .innerJoin(userCredential, eq(userCredential.userId, user.id))
      .where(eq(astronaut.badgeUid, badgeUid))
      .limit(1);
    const account = rows[0];
    if (!account) throw new InvalidCredentialsError();

    return {
      ...(await this.createSession(
        AuthUser.fromCredentialedDatabase(account.user, account.credential),
      )),
      astronaut: account.astronaut,
    };
  }

  public async logout(token: string | undefined): Promise<void> {
    if (!token) return;
    await db
      .delete(userSession)
      .where(eq(userSession.tokenHash, hashToken(token)));
  }

  public async resolveToken(
    token: string | undefined,
  ): Promise<AuthUser | undefined> {
    if (!token) return undefined;

    const rows = await db
      .select({ user, credential: userCredential })
      .from(userSession)
      .innerJoin(user, eq(userSession.userId, user.id))
      .innerJoin(userCredential, eq(userCredential.userId, user.id))
      .where(
        and(
          eq(userSession.tokenHash, hashToken(token)),
          gt(userSession.expiresAt, new Date()),
        ),
      )
      .limit(1);

    return rows[0]
      ? AuthUser.fromCredentialedDatabase(
          rows[0].user,
          rows[0].credential,
        )
      : undefined;
  }
}

export const authService = new AuthService();

export const bearerToken = (authorization?: string) =>
  authorization?.startsWith("Bearer ")
    ? authorization.slice("Bearer ".length).trim()
    : undefined;

export const authenticatedUser = (authorization?: string) =>
  authService.resolveToken(bearerToken(authorization));
