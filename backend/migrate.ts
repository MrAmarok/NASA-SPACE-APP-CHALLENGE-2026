import { migrate } from "drizzle-orm/postgres-js/migrator";
import { db, client } from "./src/db";

await migrate(db, { migrationsFolder: "./drizzle-pg" });
await client.end();
