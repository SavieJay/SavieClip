// Runs once when a server instance starts. On Netlify, MIGRATE_ON_START=true brings the
// database up to date before the first request (see docs/DEPLOY.md).
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.MIGRATE_ON_START !== "true") return;
  const url =
    process.env.MIGRATION_DATABASE_URL ??
    process.env.NETLIFY_DATABASE_URL_UNPOOLED ??
    process.env.DATABASE_URL ??
    process.env.NETLIFY_DATABASE_URL;
  if (!url) throw new Error("MIGRATE_ON_START is set but no database URL is.");
  const { migrateDatabase } = await import("./db/migrate");
  await migrateDatabase(url);
}
