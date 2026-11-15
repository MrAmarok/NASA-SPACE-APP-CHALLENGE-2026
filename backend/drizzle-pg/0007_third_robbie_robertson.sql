CREATE TABLE "mission_threshold" (
	"id" text PRIMARY KEY NOT NULL,
	"mission_id" text NOT NULL,
	"metric" text NOT NULL,
	"low" double precision NOT NULL,
	"high" double precision NOT NULL,
	"note" text,
	"validated_by" text NOT NULL,
	"validated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "mission_threshold_mission_metric" UNIQUE("mission_id","metric")
);
