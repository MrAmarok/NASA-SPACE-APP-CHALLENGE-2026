import { user, userCredential } from "../schemas";
import { User, UserData } from "./user";

export type AuthUserData = UserData & {
  email: string;
  passwordHash: string;
};

export class AuthUser extends User {
  private readonly email: string;
  private readonly passwordHash: string;

  constructor(options: AuthUserData) {
    super(options);
    this.email = AuthUser.normalizeEmail(options.email);
    this.passwordHash = options.passwordHash;
  }

  public static fromCredentialedDatabase(
    userRow: typeof user.$inferSelect,
    credentialRow: typeof userCredential.$inferSelect,
  ): AuthUser {
    return new AuthUser({
      id: userRow.id,
      firstname: userRow.firstname,
      lastname: userRow.lastname,
      email: credentialRow.email,
      passwordHash: credentialRow.passwordHash,
    });
  }

  public static normalizeEmail(email: string): string {
    return email.trim().toLowerCase();
  }

  public static async createCredential(
    email: string,
    password: string,
  ): Promise<{ email: string; passwordHash: string }> {
    return {
      email: AuthUser.normalizeEmail(email),
      passwordHash: await Bun.password.hash(password),
    };
  }

  public async verifyPassword(password: string): Promise<boolean> {
    return Bun.password.verify(password, this.passwordHash);
  }

  public getEmail(): string {
    return this.email;
  }
}
