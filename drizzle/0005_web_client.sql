CREATE TABLE "agent_run" (
	"id" text PRIMARY KEY NOT NULL,
	"owner_id" text NOT NULL,
	"session_id" text NOT NULL,
	"call_id" text NOT NULL,
	"assignment_id" text NOT NULL,
	"target" text NOT NULL,
	"role" text,
	"title" text NOT NULL,
	"objective" text NOT NULL,
	"depends_on" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"wave" integer NOT NULL,
	"position" integer NOT NULL,
	"max_tool_calls" integer NOT NULL,
	"max_duration_ms" integer NOT NULL,
	"status" text DEFAULT 'waiting' NOT NULL,
	"attempt" integer DEFAULT 1 NOT NULL,
	"verified" boolean,
	"summary" text,
	"result" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"started_at" timestamp with time zone,
	"finished_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "computer_session" (
	"session_id" text PRIMARY KEY NOT NULL,
	"owner_id" text NOT NULL,
	"driver" text DEFAULT 'clara' NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"url" text DEFAULT '' NOT NULL,
	"title" text DEFAULT '' NOT NULL,
	"waiting_for" text,
	"steps" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"pointer" jsonb,
	"frame" text,
	"frame_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "connection_setting" (
	"owner_id" text NOT NULL,
	"connector" text NOT NULL,
	"repo_scope" text DEFAULT 'all' NOT NULL,
	"repos" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"ask_before" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "connection_setting_owner_id_connector_pk" PRIMARY KEY("owner_id","connector")
);
--> statement-breakpoint
CREATE TABLE "connector_request" (
	"owner_id" text NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "connector_request_owner_id_name_pk" PRIMARY KEY("owner_id","name")
);
--> statement-breakpoint
CREATE TABLE "hat_setting" (
	"owner_id" text NOT NULL,
	"target" text NOT NULL,
	"instructions" text DEFAULT '' NOT NULL,
	"max_tool_calls" integer,
	"max_duration_ms" integer,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "hat_setting_owner_id_target_pk" PRIMARY KEY("owner_id","target")
);
--> statement-breakpoint
CREATE TABLE "schedule_item" (
	"id" text PRIMARY KEY NOT NULL,
	"owner_id" text NOT NULL,
	"kind" text NOT NULL,
	"title" text NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"starts_at" timestamp with time zone,
	"duration_minutes" integer DEFAULT 60 NOT NULL,
	"all_day" boolean DEFAULT false NOT NULL,
	"due_at" timestamp with time zone,
	"done_at" timestamp with time zone,
	"prompt" text,
	"run_state" text,
	"run_error" text,
	"session_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "chat" ADD COLUMN "status" text;--> statement-breakpoint
ALTER TABLE "chat" ADD COLUMN "waiting_for" text;--> statement-breakpoint
ALTER TABLE "chat" ADD COLUMN "failure" text;--> statement-breakpoint
ALTER TABLE "chat" ADD COLUMN "plan" jsonb;--> statement-breakpoint
ALTER TABLE "user_settings" ADD COLUMN "timezone" text;--> statement-breakpoint
ALTER TABLE "agent_run" ADD CONSTRAINT "agent_run_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "computer_session" ADD CONSTRAINT "computer_session_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "connection_setting" ADD CONSTRAINT "connection_setting_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "connector_request" ADD CONSTRAINT "connector_request_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hat_setting" ADD CONSTRAINT "hat_setting_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "schedule_item" ADD CONSTRAINT "schedule_item_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "agent_run_session_idx" ON "agent_run" USING btree ("session_id","created_at");--> statement-breakpoint
CREATE INDEX "agent_run_owner_idx" ON "agent_run" USING btree ("owner_id","target","created_at");--> statement-breakpoint
CREATE INDEX "computer_owner_idx" ON "computer_session" USING btree ("owner_id");--> statement-breakpoint
CREATE INDEX "schedule_owner_idx" ON "schedule_item" USING btree ("owner_id","starts_at");--> statement-breakpoint
CREATE INDEX "schedule_due_idx" ON "schedule_item" USING btree ("kind","run_state","starts_at");