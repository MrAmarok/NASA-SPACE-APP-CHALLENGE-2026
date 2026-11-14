CREATE TABLE "health_observation" (
	"id" text PRIMARY KEY NOT NULL,
	"astronaut_id" text NOT NULL,
	"mission_id" text,
	"metric" text NOT NULL,
	"value" double precision NOT NULL,
	"unit" text NOT NULL,
	"measured_at" timestamp with time zone NOT NULL,
	"received_at" timestamp with time zone NOT NULL,
	"source" text NOT NULL,
	"synthetic" boolean DEFAULT false NOT NULL,
	"quality" text DEFAULT 'ok' NOT NULL,
	"device_id" text,
	"sequence" integer,
	"idempotency_key" text NOT NULL,
	"provenance" jsonb,
	CONSTRAINT "health_observation_idempotency_key_unique" UNIQUE("idempotency_key")
);
--> statement-breakpoint
ALTER TABLE "health_observation" ADD CONSTRAINT "health_observation_astronaut_id_user_id_fk" FOREIGN KEY ("astronaut_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;