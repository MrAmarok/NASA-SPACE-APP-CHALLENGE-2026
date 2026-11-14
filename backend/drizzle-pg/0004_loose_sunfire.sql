CREATE TABLE "astronaut" (
	"user_id" text PRIMARY KEY NOT NULL,
	"code" text NOT NULL,
	"role" text NOT NULL,
	"mission_id" text,
	"pin_hash" text NOT NULL,
	"badge_uid" text,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "astronaut_code_unique" UNIQUE("code"),
	CONSTRAINT "astronaut_badge_uid_unique" UNIQUE("badge_uid")
);
--> statement-breakpoint
ALTER TABLE "astronaut" ADD CONSTRAINT "astronaut_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;