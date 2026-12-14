import "server-only";
import { z } from "zod";

const schema = z.object({
  /** Netlify DB (Neon) sets NETLIFY_DATABASE_URL; DATABASE_URL wins when both are set. */
  DATABASE_URL: z.string().default(process.env.NETLIFY_DATABASE_URL ?? "postgres://postgres@localhost:5432/savieclip"),
  BETTER_AUTH_SECRET: z.string().min(16).default("dev-only-secret-change-me-please"),
  /** The site's public address. On Netlify it defaults to the site's main URL. */
  BETTER_AUTH_URL: z.string().url().default(process.env.URL ?? "http://localhost:3000"),
  /** Where to ping the worker when a job is queued (production; see docs/DEPLOY.md). */
  WORKER_WAKE_URL: z.string().url().optional(),
  WORKER_WAKE_SECRET: z.string().optional(),
  /** "local" stores files on disk (development); "s3" uses Cloudflare R2 or any S3-compatible store. */
  STORAGE_DRIVER: z.enum(["local", "s3"]).default("local"),
  STORAGE_LOCAL_DIR: z.string().default("../.data/storage"),
  /** Signs local-storage URLs. Must match the worker's value. */
  STORAGE_SIGNING_SECRET: z.string().default("dev-only-storage-secret"),
  S3_BUCKET: z.string().optional(),
  S3_ENDPOINT: z.string().optional(),
  S3_REGION: z.string().default("auto"),
  S3_ACCESS_KEY_ID: z.string().optional(),
  S3_SECRET_ACCESS_KEY: z.string().optional(),
  /** Export allowance given to every new account, in seconds. */
  SIGNUP_BONUS_SECONDS: z.coerce.number().int().default(15 * 60),
  /** Naira payments. Without a key, naira checkout is unavailable (or simulated with BILLING_FAKE). */
  PAYSTACK_SECRET_KEY: z.string().optional(),
  /** Dollar payments. */
  STRIPE_SECRET_KEY: z.string().optional(),
  STRIPE_WEBHOOK_SECRET: z.string().optional(),
  /** Encrypts social login tokens at rest. Must match the worker's value. */
  TOKEN_ENCRYPTION_KEY: z.string().min(16).default("dev-only-token-encryption-key"),
  /** Social platforms. Each is offered only when its app credentials are set. */
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),
  TIKTOK_CLIENT_KEY: z.string().optional(),
  TIKTOK_CLIENT_SECRET: z.string().optional(),
  META_APP_ID: z.string().optional(),
  META_APP_SECRET: z.string().optional(),
  META_GRAPH_VERSION: z.string().default("v24.0"),
  X_CLIENT_ID: z.string().optional(),
  X_CLIENT_SECRET: z.string().optional(),
  /** "true" adds a "Test channel" that posts nowhere. Development and tests only. */
  SOCIAL_FAKE: z
    .enum(["true", "false", ""])
    .default("false")
    .transform((v) => v === "true"),
  /** "true" simulates both providers with a test checkout page. Development and tests only. */
  BILLING_FAKE: z
    .enum(["true", "false", ""])
    .default("false")
    .transform((v) => v === "true"),
});

export const env = schema.parse(process.env);

// Checked when the server runs, not while `next build` collects pages.
if (
  process.env.NODE_ENV === "production" &&
  process.env.NEXT_PHASE !== "phase-production-build" &&
  (env.BETTER_AUTH_SECRET.startsWith("dev-only") ||
    (env.STORAGE_DRIVER === "local" && env.STORAGE_SIGNING_SECRET.startsWith("dev-only")))
) {
  throw new Error("Set BETTER_AUTH_SECRET (and STORAGE_SIGNING_SECRET when using local storage) in production.");
}

const anySocial = env.GOOGLE_CLIENT_ID || env.TIKTOK_CLIENT_KEY || env.META_APP_ID || env.X_CLIENT_ID;
if (
  anySocial &&
  process.env.NODE_ENV === "production" &&
  process.env.NEXT_PHASE !== "phase-production-build" &&
  env.TOKEN_ENCRYPTION_KEY.startsWith("dev-only")
) {
  throw new Error("Set TOKEN_ENCRYPTION_KEY in production before connecting social accounts.");
}

/**
 * Uploads need storage that every server instance and the worker share. Files on local disk
 * only work on one machine, so a production server with local storage keeps uploads closed
 * (it can still show the site, sign people up and take payments).
 */
export const uploadsOpen =
  (env.STORAGE_DRIVER === "s3" && Boolean(env.S3_BUCKET)) ||
  process.env.NODE_ENV !== "production" ||
  process.env.ALLOW_TEST_MODES_IN_PRODUCTION === "yes-for-local-testing";

// Test modes simulate payments and posting, or let imports reach local addresses.
// A production build may use them only on a local machine.
const testModes = [
  env.BILLING_FAKE && "BILLING_FAKE",
  env.SOCIAL_FAKE && "SOCIAL_FAKE",
  process.env.IMPORT_ALLOW_PRIVATE_HOSTS === "1" && "IMPORT_ALLOW_PRIVATE_HOSTS",
].filter(Boolean);
if (
  testModes.length &&
  process.env.NODE_ENV === "production" &&
  process.env.NEXT_PHASE !== "phase-production-build" &&
  process.env.ALLOW_TEST_MODES_IN_PRODUCTION !== "yes-for-local-testing"
) {
  throw new Error(`${testModes.join(" and ")} must not be used in production.`);
}
