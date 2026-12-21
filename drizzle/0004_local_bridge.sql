CREATE TABLE "bridge_device" (
	"id" text PRIMARY KEY NOT NULL,
	"owner_id" text NOT NULL,
	"name" text NOT NULL,
	"platform" text DEFAULT 'unknown' NOT NULL,
	"public_key" text NOT NULL,
	"grants" jsonb DEFAULT '{"roots":[]}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone,
	"revoked_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "bridge_nonce" (
	"device_id" text NOT NULL,
	"nonce" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	CONSTRAINT "bridge_nonce_device_id_nonce_pk" PRIMARY KEY("device_id","nonce")
);
--> statement-breakpoint
CREATE TABLE "bridge_operation" (
	"id" text PRIMARY KEY NOT NULL,
	"device_id" text NOT NULL,
	"owner_id" text NOT NULL,
	"session_id" text NOT NULL,
	"call_id" text NOT NULL,
	"op" text NOT NULL,
	"input" jsonb NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"result" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"claimed_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "bridge_pairing" (
	"code_hash" text PRIMARY KEY NOT NULL,
	"owner_id" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "bridge_device" ADD CONSTRAINT "bridge_device_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bridge_nonce" ADD CONSTRAINT "bridge_nonce_device_id_bridge_device_id_fk" FOREIGN KEY ("device_id") REFERENCES "public"."bridge_device"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bridge_operation" ADD CONSTRAINT "bridge_operation_device_id_bridge_device_id_fk" FOREIGN KEY ("device_id") REFERENCES "public"."bridge_device"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bridge_operation" ADD CONSTRAINT "bridge_operation_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bridge_pairing" ADD CONSTRAINT "bridge_pairing_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "bridge_device_owner_idx" ON "bridge_device" USING btree ("owner_id");--> statement-breakpoint
CREATE UNIQUE INDEX "bridge_operation_call_idx" ON "bridge_operation" USING btree ("session_id","call_id");--> statement-breakpoint
CREATE INDEX "bridge_operation_device_idx" ON "bridge_operation" USING btree ("device_id","status","created_at");