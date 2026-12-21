CREATE TABLE "artifact" (
	"id" text PRIMARY KEY NOT NULL,
	"owner_id" text,
	"session_id" text NOT NULL,
	"name" text NOT NULL,
	"format" text NOT NULL,
	"media_type" text NOT NULL,
	"size" integer NOT NULL,
	"sha256" text NOT NULL,
	"version" integer NOT NULL,
	"storage" text NOT NULL,
	"storage_key" text NOT NULL,
	"inspection" jsonb NOT NULL,
	"warnings" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"source_path" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "artifact_content" (
	"storage_key" text PRIMARY KEY NOT NULL,
	"data" "bytea" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "artifact" ADD CONSTRAINT "artifact_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "artifact_session_name_version_idx" ON "artifact" USING btree ("session_id","name","version");--> statement-breakpoint
CREATE INDEX "artifact_owner_idx" ON "artifact" USING btree ("owner_id","created_at");