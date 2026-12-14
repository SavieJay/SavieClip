import "server-only";
import { z } from "zod";

const schema = z.object({
  DATABASE_URL: z.string().default("postgres://postgres@localhost:5432/savieclip"),
  BETTER_AUTH_SECRET: z.string().min(16).default("dev-only-secret-change-me-please"),
  BETTER_AUTH_URL: z.string().url().default("http://localhost:3000"),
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

if (env.BILLING_FAKE && process.env.NODE_ENV === "production" && process.env.NEXT_PHASE !== "phase-production-build"
    && process.env.ALLOW_FAKE_BILLING_IN_PRODUCTION !== "yes-for-local-testing") {
  throw new Error("BILLING_FAKE must not be used in production.");
}
