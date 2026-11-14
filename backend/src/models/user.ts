import { eq } from "drizzle-orm";
import { db } from "../db";
import { user } from "../schemas";

export type UserData = {
  id?: string;
  firstname: string;
  lastname: string;
};

export class User {
  private readonly id?: string;
  private readonly firstname: string;
  private readonly lastname: string;

  constructor(options: UserData) {
    this.id = options.id;
    this.firstname = options.firstname;
    this.lastname = options.lastname;
  }

  public static async fromUuid(uuid: string): Promise<User> {
    const result = await db.select().from(user).where(eq(user.id, uuid)).limit(1);
    if (!result[0])
      throw new Error("Unable to find user");

    return new User(result[0])
  }

  public static fromDatabase(row: typeof user.$inferSelect): User {
    return new User(row);
  }

  public async store(): Promise<User> {
    if (this.id) {
      await db
        .update(user)
        .set({ firstname: this.firstname, lastname: this.lastname })
        .where(eq(user.id, this.id));
      return this;
    }

    const [row] = await db
      .insert(user)
      .values({ firstname: this.firstname, lastname: this.lastname })
      .returning();
    return User.fromDatabase(row);
  }

  public getUuid(): string {
    if (!this.id)
      throw new Error("User is unset")
    return this.id
  }

  public getFirstname(): string {
    return this.firstname;
  }

  public getLastname(): string {
    return this.lastname;
  }

  public toJSON() {
    return {
      id: this.getUuid(),
      firstname: this.firstname,
      lastname: this.lastname,
    };
  }
}