import {
  bigint,
  bigserial,
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  real,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

/*
 * Shared by the web app (TypeScript) and the video worker (Python).
 * Column names are snake_case so the worker's SQL reads naturally.
 * Change this file, then run `npm run db:generate` to write a migration.
 */

const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updatedAt = () =>
  timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());

// ---------------------------------------------------------------------------
// Auth (better-auth). Field names must match what better-auth expects.
// ---------------------------------------------------------------------------

export const users = pgTable("users", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const sessions = pgTable(
  "sessions",
  {
    id: text("id").primaryKey(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    token: text("token").notNull().unique(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("sessions_user_idx").on(t.userId)],
);

export const accounts = pgTable(
  "accounts",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: timestamp("access_token_expires_at", { withTimezone: true }),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at", { withTimezone: true }),
    scope: text("scope"),
    password: text("password"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("accounts_user_idx").on(t.userId)],
);

export const verifications = pgTable("verifications", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

// ---------------------------------------------------------------------------
// App
// ---------------------------------------------------------------------------

/** Per-user settings. One row per user, created on sign-up. */
export const profiles = pgTable("profiles", {
  userId: text("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  /** "NGN" or "USD". Picked from the visitor's country on sign-up; user can change it. */
  currency: text("currency").notNull().default("USD"),
  /** Default spoken language of uploads (ISO 639 code, or "pcm" for Nigerian Pidgin). */
  defaultLanguage: text("default_language").notNull().default("en"),
  /** Names and terms the transcriber should spell correctly, one per line. */
  vocabulary: text("vocabulary").notNull().default(""),
  /** Show a card with the verse when a scripture reference is said in a clip (each clip can override). */
  scriptureCards: boolean("scripture_cards").notNull().default(true),
  /** "KJV" | "BSB": the bundled translation scripture cards use. */
  scriptureTranslation: text("scripture_translation").notNull().default("KJV"),
  /** Clips need someone's approval (through a shared link) before they can be posted. */
  requireApproval: boolean("require_approval").notNull().default(false),
  /** Who usually approves, e.g. "Pastor Femi": shown on the approval page and in reminders. */
  approverName: text("approver_name").notNull().default(""),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export type ProjectStatus =
  | "uploading"
  | "queued"
  | "importing"
  | "transcribing"
  | "picking"
  | "ready"
  | "failed";

export const projects = pgTable(
  "projects",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    status: text("status").$type<ProjectStatus>().notNull().default("uploading"),
    /** Human-readable progress line shown while processing. */
    statusDetail: text("status_detail"),
    language: text("language").notNull().default("en"),
    /** "sermon" | "podcast" | "talk" | "other": steers how clips are picked. */
    contentType: text("content_type").notNull().default("other"),
    sourceKey: text("source_key").notNull(),
    sourceFilename: text("source_filename").notNull(),
    sourceSize: bigint("source_size", { mode: "number" }).notNull(),
    /** Set when the video is imported from a link (Google Drive, Dropbox, a file URL) instead of uploaded. */
    sourceUrl: text("source_url"),
    uploadId: text("upload_id"),
    durationSec: doublePrecision("duration_sec"),
    width: integer("width"),
    height: integer("height"),
    error: text("error"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("projects_user_idx").on(t.userId, t.createdAt)],
);

export type Word = { w: string; s: number; e: number; c?: number };
export type Sentence = { i: number; s: number; e: number; w0: number; w1: number; text: string };

export const transcripts = pgTable("transcripts", {
  projectId: uuid("project_id")
    .primaryKey()
    .references(() => projects.id, { onDelete: "cascade" }),
  provider: text("provider").notNull(),
  language: text("language").notNull(),
  /** Every word with start/end seconds (and confidence when the provider gives it). */
  words: jsonb("words").$type<Word[]>().notNull(),
  /** Sentences built from the words; clips always start and end on these. */
  sentences: jsonb("sentences").$type<Sentence[]>().notNull(),
  /** Set when the user has corrected the words by hand. */
  editedAt: timestamp("edited_at", { withTimezone: true }),
  createdAt: createdAt(),
});

export type RenderStatus = "pending" | "rendering" | "ready" | "failed";

export const clips = pgTable(
  "clips",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    rank: integer("rank").notNull(),
    startSentence: integer("start_sentence").notNull(),
    endSentence: integer("end_sentence").notNull(),
    startSec: doublePrecision("start_sec").notNull(),
    endSec: doublePrecision("end_sec").notNull(),
    title: text("title").notNull(),
    /** What grabs attention in the first seconds. */
    hook: text("hook").notNull(),
    /** What the viewer gets by the end. */
    payoff: text("payoff").notNull(),
    /** Why this moment was picked, in plain words. */
    reason: text("reason").notNull(),
    /** Set when the clip may change meaning without what came before it. */
    contextWarning: text("context_warning"),
    /** The topic search that produced this clip, if any. */
    focus: text("focus"),
    picker: text("picker").notNull(),
    deleted: boolean("deleted").notNull().default(false),
    previewKey: text("preview_key"),
    previewStatus: text("preview_status").$type<RenderStatus>().notNull().default("pending"),
    /**
     * Bumped by anything that changes how the clip looks (trim, framing, caption edits, brand kit).
     * A preview render only publishes if the revision it started from is still current.
     */
    previewRev: integer("preview_rev").notNull().default(0),
    /** Who stays in frame: the user's choice. "auto" lets the worker decide per output shape. */
    framingMode: text("framing_mode").$type<FramingMode>().notNull().default("auto"),
    /** With framingMode "person": where the chosen person sits, as a fraction of the frame width. */
    framingPersonCx: real("framing_person_cx"),
    /** Faces found in the clip (written by the worker). */
    framing: jsonb("framing").$type<FramingAnalysis>(),
    /** Which chapter of the video the clip comes from (chapters.idx). */
    chapterIdx: integer("chapter_idx"),
    /** Scripture references said in the clip, found by the worker at its last render. */
    scripture: jsonb("scripture").$type<ScriptureCard[]>(),
    /** The user's choices for this clip's scripture cards. */
    scriptureSettings: jsonb("scripture_settings").$type<ScriptureSettings>().notNull().default({}),
    approvalStatus: text("approval_status").$type<ApprovalStatus>().notNull().default("none"),
    /** The reviewer's note when they asked for changes (or left one with their approval). */
    approvalNote: text("approval_note"),
    /** The name the reviewer gave. */
    approvalBy: text("approval_by"),
    approvalDecidedAt: timestamp("approval_decided_at", { withTimezone: true }),
    /** The preview revision that was approved or sent for review: any later change needs a new approval. */
    approvalRev: integer("approval_rev"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("clips_project_idx").on(t.projectId, t.rank)],
);

export type FramingMode = "auto" | "center" | "fit" | "split" | "person";

export type ApprovalStatus = "none" | "pending" | "approved" | "changes_requested";

/** A scripture reference said in a clip. `at` is seconds from the start of the clip. */
export type ScriptureCard = {
  ref: string;
  at: number;
  texts: Record<string, string>;
  /** Shown in the video (not hidden by the user). */
  show: boolean;
  /** The text the card shows: the chosen translation or the user's own wording. */
  text: string;
};

export type ScriptureSettings = {
  /** Cards on or off for this clip; unset follows the profile setting. */
  on?: boolean;
  translation?: string;
  /** References the user removed from this clip. */
  hidden?: string[];
  /** The user's own wording, by reference. */
  text?: Record<string, string>;
};

export type ChapterKind =
  | "worship"
  | "prayer"
  | "reading"
  | "teaching"
  | "story"
  | "altar_call"
  | "testimony"
  | "announcements"
  | "offering"
  | "intro"
  | "discussion"
  | "ad"
  | "outro"
  | "other";

/** The parts of a video, as a table of contents. Written by the worker with the first clip picks. */
export const chapters = pgTable(
  "chapters",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    idx: integer("idx").notNull(),
    startSentence: integer("start_sentence").notNull(),
    endSentence: integer("end_sentence").notNull(),
    startSec: doublePrecision("start_sec").notNull(),
    endSec: doublePrecision("end_sec").notNull(),
    title: text("title").notNull(),
    kind: text("kind").$type<ChapterKind>().notNull(),
    summary: text("summary").notNull().default(""),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("chapters_project_idx_uq").on(t.projectId, t.idx)],
);

export type FramingPerson = {
  id: number;
  cx: number;
  cy: number;
  h: number;
  presence: number;
  bestT: number;
  thumbKey: string | null;
};

export type FramingAnalysis = {
  version: number;
  range: [number, number];
  size: [number, number];
  samples: number;
  people: FramingPerson[];
};

export type ExportStatus = "queued" | "rendering" | "done" | "failed";

export const exportsTable = pgTable(
  "exports",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    clipId: uuid("clip_id")
      .notNull()
      .references(() => clips.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** "9:16" | "1:1" | "16:9" */
    aspect: text("aspect").notNull().default("9:16"),
    captionStyle: text("caption_style").notNull().default("bold"),
    watermark: boolean("watermark").notNull().default(true),
    /** The framing the worker actually used ("follow", "split", "fit" or "center"). */
    framing: text("framing"),
    status: text("status").$type<ExportStatus>().notNull().default("queued"),
    outputKey: text("output_key"),
    /** Seconds of export allowance charged. Refunded automatically if the export fails. */
    creditsCharged: integer("credits_charged").notNull(),
    error: text("error"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("exports_clip_idx").on(t.clipId), index("exports_user_idx").on(t.userId)],
);

export type LogoPosition = "top-left" | "top-right" | "bottom-left" | "bottom-right";

/** A user's look for every clip: captions, logo and an end card. */
export const brandKits = pgTable("brand_kits", {
  userId: text("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  font: text("font").notNull().default("inter"),
  captionStyle: text("caption_style").notNull().default("bold"),
  captionPosition: text("caption_position").$type<"lower" | "middle">().notNull().default("lower"),
  /** #RRGGBB, or null for the caption style's own colours. */
  textColor: text("text_color"),
  highlightColor: text("highlight_color"),
  logoKey: text("logo_key"),
  logoPosition: text("logo_position").$type<LogoPosition>().notNull().default("top-left"),
  logoSize: text("logo_size").$type<"small" | "medium" | "large">().notNull().default("medium"),
  /** Shown for the last 3 seconds of every clip, e.g. "Join us Sundays 9am · @gracechurch". */
  endCardText: text("end_card_text").notNull().default(""),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

/**
 * Export allowance in seconds. The balance is the sum of `delta`.
 * (reason, ref_id) is unique, so a refund or grant can never be applied twice.
 */
export const creditLedger = pgTable(
  "credit_ledger",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    delta: integer("delta").notNull(),
    reason: text("reason")
      .$type<"signup_bonus" | "free_monthly" | "plan_grant" | "pack" | "export" | "refund" | "adjustment">()
      .notNull(),
    refId: text("ref_id").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index("credit_ledger_user_idx").on(t.userId),
    uniqueIndex("credit_ledger_reason_ref_uq").on(t.reason, t.refId),
  ],
);

export type BillingProvider = "paystack" | "stripe" | "fake";
export type PaidPlanId = "creator" | "pro" | "ministry";
export type SubscriptionStatus = "active" | "past_due" | "canceled";

/**
 * A paid plan. The user has the plan while `currentPeriodEnd` is in the future (plus a short
 * grace period when a renewal payment is being retried), whether or not it will renew.
 */
export const subscriptions = pgTable(
  "subscriptions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    provider: text("provider").$type<BillingProvider>().notNull(),
    plan: text("plan").$type<PaidPlanId>().notNull(),
    /** "recurring" renews automatically; "pass" is a month paid up front (any payment method). */
    kind: text("kind").$type<"recurring" | "pass">().notNull().default("recurring"),
    currency: text("currency").$type<"NGN" | "USD">().notNull(),
    /** Price per period in the currency's smallest unit (kobo, cents). */
    amount: integer("amount").notNull(),
    status: text("status").$type<SubscriptionStatus>().notNull().default("active"),
    /** False after the user cancels, or for a one-month pass paid by transfer or USSD. */
    renews: boolean("renews").notNull().default(true),
    currentPeriodEnd: timestamp("current_period_end", { withTimezone: true }).notNull(),
    /** Paystack subscription_code or Stripe subscription id; null for one-month passes. */
    providerSubscriptionId: text("provider_subscription_id"),
    /** Paystack email_token, needed to cancel or resume. */
    providerToken: text("provider_token"),
    providerCustomerId: text("provider_customer_id"),
    canceledAt: timestamp("canceled_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("subscriptions_user_idx").on(t.userId),
    uniqueIndex("subscriptions_provider_sub_uq").on(t.provider, t.providerSubscriptionId),
  ],
);

export type PaymentKind = "subscription" | "month_pass" | "pack";

/** One checkout. Created before the user is sent to pay; marked paid exactly once. */
export const payments = pgTable(
  "payments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    provider: text("provider").$type<BillingProvider>().notNull(),
    kind: text("kind").$type<PaymentKind>().notNull(),
    /** A plan id for subscriptions and passes, a pack id for packs. */
    item: text("item").notNull(),
    currency: text("currency").$type<"NGN" | "USD">().notNull(),
    amount: integer("amount").notNull(),
    status: text("status").$type<"pending" | "paid" | "failed">().notNull().default("pending"),
    /** Our reference for Paystack; the Checkout Session id for Stripe. */
    reference: text("reference").notNull(),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("payments_provider_ref_uq").on(t.provider, t.reference), index("payments_user_idx").on(t.userId)],
);

/** Every webhook we've acted on. A provider retrying an event finds it here and nothing happens twice. */
export const billingEvents = pgTable(
  "billing_events",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    provider: text("provider").$type<BillingProvider>().notNull(),
    eventId: text("event_id").notNull(),
    type: text("type").notNull(),
    payload: jsonb("payload").notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("billing_events_uq").on(t.provider, t.eventId)],
);

/** Plans we created at a provider, per price, so prices live in code and not in a dashboard. */
export const providerPlans = pgTable(
  "provider_plans",
  {
    provider: text("provider").$type<BillingProvider>().notNull(),
    /** plan:currency:amount */
    key: text("key").notNull(),
    providerPlanId: text("provider_plan_id").notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("provider_plans_uq").on(t.provider, t.key)],
);

export type Platform = "youtube" | "tiktok" | "facebook" | "instagram" | "x" | "test";

/**
 * - ok: working.
 * - expiring: the login runs out soon and can't be renewed automatically; reconnect.
 * - needs_reconnect: the platform rejected the login; nothing can post until it's reconnected.
 */
export type AccountStatus = "ok" | "expiring" | "needs_reconnect";

/** A connected social account. Tokens are encrypted (AES-256-GCM) with TOKEN_ENCRYPTION_KEY. */
export const socialAccounts = pgTable(
  "social_accounts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    platform: text("platform").$type<Platform>().notNull(),
    /** The channel, page or profile id on the platform. */
    externalId: text("external_id").notNull(),
    name: text("name").notNull(),
    avatarUrl: text("avatar_url"),
    accessToken: text("access_token").notNull(),
    refreshToken: text("refresh_token"),
    tokenExpiresAt: timestamp("token_expires_at", { withTimezone: true }),
    /** When the refresh token itself runs out, if the platform says (TikTok: a year). */
    refreshExpiresAt: timestamp("refresh_expires_at", { withTimezone: true }),
    /** Platform specifics, e.g. the Facebook Page an Instagram account posts through. */
    meta: jsonb("meta").$type<Record<string, string>>().notNull().default({}),
    status: text("status").$type<AccountStatus>().notNull().default("ok"),
    /** Plain words for the panel: why it needs attention. */
    statusDetail: text("status_detail"),
    lastCheckedAt: timestamp("last_checked_at", { withTimezone: true }),
    lastPostedAt: timestamp("last_posted_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("social_accounts_uq").on(t.userId, t.platform, t.externalId)],
);

export type PostStatus = "scheduled" | "publishing" | "published" | "failed" | "canceled";
/** Why a post failed, which decides what we suggest: reconnect, change the clip, or try again. */
export type PostErrorKind = "reconnect" | "rejected" | "temporary";

/** One clip going to one account at one time. */
export const posts = pgTable(
  "posts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    exportId: uuid("export_id")
      .notNull()
      .references(() => exportsTable.id, { onDelete: "cascade" }),
    accountId: uuid("account_id")
      .notNull()
      .references(() => socialAccounts.id, { onDelete: "cascade" }),
    caption: text("caption").notNull(),
    /** YouTube needs a title; other platforms use the caption only. */
    title: text("title"),
    scheduledAt: timestamp("scheduled_at", { withTimezone: true }).notNull(),
    status: text("status").$type<PostStatus>().notNull().default("scheduled"),
    /** Bumped on every reschedule; a queued publish job for an older version does nothing. */
    version: integer("version").notNull().default(0),
    attempts: integer("attempts").notNull().default(0),
    error: text("error"),
    errorKind: text("error_kind").$type<PostErrorKind>(),
    externalId: text("external_id"),
    externalUrl: text("external_url"),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("posts_user_time_idx").on(t.userId, t.scheduledAt), index("posts_account_idx").on(t.accountId)],
);

/** Messages for the user: failed posts, logins about to run out. Shown in the app. */
export const notifications = pgTable(
  "notifications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: text("kind")
      .$type<"post_failed" | "post_published" | "account_expiring" | "account_reconnect" | "clip_approved" | "clip_changes_requested">()
      .notNull(),
    title: text("title").notNull(),
    body: text("body").notNull(),
    link: text("link"),
    /** One notice per situation: the same warning isn't repeated every check. */
    dedupeKey: text("dedupe_key").notNull(),
    readAt: timestamp("read_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("notifications_dedupe_uq").on(t.userId, t.dedupeKey), index("notifications_user_idx").on(t.userId, t.createdAt)],
);

export type JobType =
  | "process_project"
  | "pick_clips"
  | "render_preview"
  | "render_export"
  | "publish_post"
  | "check_accounts";

/** Work queue shared with the Python worker (claimed with FOR UPDATE SKIP LOCKED). */
export const jobs = pgTable(
  "jobs",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    type: text("type").$type<JobType>().notNull(),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
    status: text("status").$type<"queued" | "running" | "done" | "failed">().notNull().default("queued"),
    attempts: integer("attempts").notNull().default(0),
    maxAttempts: integer("max_attempts").notNull().default(3),
    runAfter: timestamp("run_after", { withTimezone: true }).notNull().defaultNow(),
    lockedAt: timestamp("locked_at", { withTimezone: true }),
    progress: real("progress"),
    error: text("error"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("jobs_claim_idx").on(t.status, t.runAfter)],
);

/**
 * Small values the worker and web app share. `worker_wake_url` is where a worker on a home
 * computer can be reached: its free tunnel gets a new address each start, so it writes it here.
 */
export const appSettings = pgTable("app_settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
