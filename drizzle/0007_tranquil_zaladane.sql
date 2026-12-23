CREATE TABLE "notification" (
	"id" text PRIMARY KEY NOT NULL,
	"owner_id" text NOT NULL,
	"session_id" text,
	"kind" text NOT NULL,
	"title" text NOT NULL,
	"body" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"read_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "chat" ADD COLUMN "quiet" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "schedule_item" ADD COLUMN "repeat" jsonb;--> statement-breakpoint
ALTER TABLE "schedule_item" ADD COLUMN "series_id" text;--> statement-breakpoint
ALTER TABLE "schedule_item" ADD COLUMN "routine" text;--> statement-breakpoint
ALTER TABLE "user_settings" ADD COLUMN "push_topic" text;--> statement-breakpoint
ALTER TABLE "notification" ADD CONSTRAINT "notification_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "notification_owner_idx" ON "notification" USING btree ("owner_id","created_at");--> statement-breakpoint
CREATE INDEX "schedule_session_idx" ON "schedule_item" USING btree ("session_id");