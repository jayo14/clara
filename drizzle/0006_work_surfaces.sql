CREATE TABLE "design_item" (
	"id" text PRIMARY KEY NOT NULL,
	"session_id" text NOT NULL,
	"owner_id" text NOT NULL,
	"data" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "repo_change" (
	"session_id" text NOT NULL,
	"owner_id" text NOT NULL,
	"repo" text NOT NULL,
	"branch" text NOT NULL,
	"base" text NOT NULL,
	"head" text NOT NULL,
	"pushed_head" text,
	"pull_url" text,
	"files" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"commits" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "repo_change_session_id_repo_pk" PRIMARY KEY("session_id","repo")
);
--> statement-breakpoint
CREATE TABLE "share_link" (
	"token_hash" text PRIMARY KEY NOT NULL,
	"owner_id" text NOT NULL,
	"kind" text NOT NULL,
	"target_id" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "design_item" ADD CONSTRAINT "design_item_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "repo_change" ADD CONSTRAINT "repo_change_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "share_link" ADD CONSTRAINT "share_link_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "design_item_session_idx" ON "design_item" USING btree ("owner_id","session_id","created_at");--> statement-breakpoint
CREATE INDEX "share_link_owner_idx" ON "share_link" USING btree ("owner_id","target_id");