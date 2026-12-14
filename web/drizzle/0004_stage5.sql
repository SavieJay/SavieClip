CREATE TABLE "chapters" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"idx" integer NOT NULL,
	"start_sentence" integer NOT NULL,
	"end_sentence" integer NOT NULL,
	"start_sec" double precision NOT NULL,
	"end_sec" double precision NOT NULL,
	"title" text NOT NULL,
	"kind" text NOT NULL,
	"summary" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "clips" ADD COLUMN "chapter_idx" integer;--> statement-breakpoint
ALTER TABLE "clips" ADD COLUMN "scripture" jsonb;--> statement-breakpoint
ALTER TABLE "clips" ADD COLUMN "scripture_settings" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "clips" ADD COLUMN "approval_status" text DEFAULT 'none' NOT NULL;--> statement-breakpoint
ALTER TABLE "clips" ADD COLUMN "approval_note" text;--> statement-breakpoint
ALTER TABLE "clips" ADD COLUMN "approval_by" text;--> statement-breakpoint
ALTER TABLE "clips" ADD COLUMN "approval_decided_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "clips" ADD COLUMN "approval_rev" integer;--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN "scripture_cards" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN "scripture_translation" text DEFAULT 'KJV' NOT NULL;--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN "require_approval" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN "approver_name" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "chapters" ADD CONSTRAINT "chapters_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "chapters_project_idx_uq" ON "chapters" USING btree ("project_id","idx");