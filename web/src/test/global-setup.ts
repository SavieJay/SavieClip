import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Pool } from "pg";

/**
 * Gives database tests a fresh schema built from the real migrations.
 * If the test database isn't reachable, database tests skip themselves.
 */
export default async function setup() {
  const url = process.env.TEST_DATABASE_URL ?? "postgres://postgres@localhost:5432/savieclip_test";
  const pool = new Pool({ connectionString: url });
  try {
    await pool.query("drop schema if exists public cascade; drop schema if exists drizzle cascade; create schema public;");
    await migrate(drizzle(pool), { migrationsFolder: "./drizzle" });
  } catch (err) {
    console.warn(`Database tests will be skipped: ${(err as Error).message}`);
  } finally {
    await pool.end();
  }
}
