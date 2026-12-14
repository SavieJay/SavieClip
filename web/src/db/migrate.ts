import "server-only";
import type { MigrationConfig, MigrationMeta } from "drizzle-orm/migrator";
import { drizzle } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import { migrations } from "./migrations.generated";

/**
 * Applies any migrations the database hasn't had yet, in drizzle-kit's format, so a database
 * migrated by `drizzle-kit migrate` and one migrated here stay interchangeable. A session lock
 * stops two server instances starting at once from both running them, so it needs a direct
 * (unpooled) connection.
 */
export async function migrateDatabase(url: string) {
  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    await client.query("select pg_advisory_lock(hashtext('savieclip_migrations'))");
    // The same call drizzle-orm/node-postgres/migrator makes, with the SQL bundled instead of
    // read from disk. dialect and session are internal, hence the cast.
    const db = drizzle(client) as unknown as {
      dialect: { migrate(m: MigrationMeta[], session: unknown, config: MigrationConfig): Promise<void> };
      session: unknown;
    };
    await db.dialect.migrate(migrations, db.session, { migrationsFolder: "" });
  } finally {
    await client.query("select pg_advisory_unlock(hashtext('savieclip_migrations'))").catch(() => {});
    await client.end();
  }
}
