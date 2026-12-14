import { execFileSync } from "node:child_process";
import { readMigrationFiles } from "drizzle-orm/migrator";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { migrateDatabase } from "./migrate";

const base = process.env.DATABASE_URL!;
const url = base.replace(/\/[^/]+$/, "/savieclip_migrate_test");
let ok = false;

beforeAll(async () => {
  const admin = new Client({ connectionString: base });
  try {
    await admin.connect();
    await admin.query("drop database if exists savieclip_migrate_test");
    await admin.query("create database savieclip_migrate_test");
    ok = true;
  } catch {
    // No database server: skipped below.
  } finally {
    await admin.end().catch(() => {});
  }
});

afterAll(async () => {
  if (!ok) return;
  const admin = new Client({ connectionString: base });
  await admin.connect();
  await admin.query("drop database if exists savieclip_migrate_test");
  await admin.end();
});

describe("start-up migrations", () => {
  it("bundle matches the drizzle folder", () => {
    execFileSync("node", ["scripts/bundle-migrations.mjs", "--check"]);
  });

  it("migrates a blank database the way drizzle-kit does, and only once", async () => {
    if (!ok) return;
    await migrateDatabase(url);
    await migrateDatabase(url); // a second instance starting finds nothing to do
    const c = new Client({ connectionString: url });
    await c.connect();
    const rows = (await c.query("select hash, created_at from drizzle.__drizzle_migrations order by id")).rows;
    const tables = (await c.query("select count(*)::int n from information_schema.tables where table_schema = 'public'")).rows[0].n;
    await c.end();
    const expected = readMigrationFiles({ migrationsFolder: "./drizzle" });
    expect(rows.map((r) => r.hash)).toEqual(expected.map((m) => m.hash));
    expect(rows.map((r) => Number(r.created_at))).toEqual(expected.map((m) => m.folderMillis));
    expect(tables).toBeGreaterThan(10);
  });
});
