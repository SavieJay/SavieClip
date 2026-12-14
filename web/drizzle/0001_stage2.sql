CREATE TABLE "brand_kits" (
	"user_id" text PRIMARY KEY NOT NULL,
	"font" text DEFAULT 'inter' NOT NULL,
	"caption_style" text DEFAULT 'bold' NOT NULL,
	"caption_position" text DEFAULT 'lower' NOT NULL,
	"text_color" text,
	"highlight_color" text,
	"logo_key" text,
	"logo_position" text DEFAULT 'top-left' NOT NULL,
	"logo_size" text DEFAULT 'medium' NOT NULL,
	"end_card_text" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "clips" ADD COLUMN "preview_rev" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "clips" ADD COLUMN "framing_mode" text DEFAULT 'auto' NOT NULL;--> statement-breakpoint
ALTER TABLE "clips" ADD COLUMN "framing_person_cx" real;--> statement-breakpoint
ALTER TABLE "clips" ADD COLUMN "framing" jsonb;--> statement-breakpoint
ALTER TABLE "exports" ADD COLUMN "framing" text;--> statement-breakpoint
ALTER TABLE "transcripts" ADD COLUMN "edited_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "brand_kits" ADD CONSTRAINT "brand_kits_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;