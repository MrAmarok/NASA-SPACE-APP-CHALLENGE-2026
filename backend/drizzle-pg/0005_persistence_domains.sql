CREATE TABLE "alert" (
	"id" text PRIMARY KEY NOT NULL,
	"astronaut_id" text NOT NULL,
	"mission_id" text,
	"category" text NOT NULL,
	"severity" text NOT NULL,
	"kind" text NOT NULL,
	"title" text NOT NULL,
	"summary" text NOT NULL,
	"message" text NOT NULL,
	"evidence" jsonb,
	"origin" text NOT NULL,
	"source" text NOT NULL,
	"raised_at" timestamp with time zone NOT NULL,
	"acknowledged_at" timestamp with time zone,
	"acknowledged_by" text,
	"escalated_at" timestamp with time zone,
	"escalated_by" text,
	"escalation_message" text,
	"resolved_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "data_request" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"rule_id" text,
	"slot_key" text,
	"metric" text NOT NULL,
	"title" text NOT NULL,
	"reason" text NOT NULL,
	"due_at" timestamp with time zone NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"completed_at" timestamp with time zone,
	"completed_by" text,
	"skipped_at" timestamp with time zone,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "data_request_rule_slot_unique" UNIQUE("rule_id","slot_key")
);
--> statement-breakpoint
CREATE TABLE "reminder_rule" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"metric" text NOT NULL,
	"label" text NOT NULL,
	"cadence" text NOT NULL,
	"every_hours" integer,
	"time" text,
	"window_from" text,
	"window_to" text,
	"weekday" integer,
	"condition" text,
	"is_medical_protocol" boolean DEFAULT false NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"active_since" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "medical_note" (
	"id" text PRIMARY KEY NOT NULL,
	"record_id" text NOT NULL,
	"author_user_id" text,
	"author" text NOT NULL,
	"text" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "medical_record" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"type" text NOT NULL,
	"title" text NOT NULL,
	"performed_at" timestamp with time zone NOT NULL,
	"preflight" boolean DEFAULT false NOT NULL,
	"source" text NOT NULL,
	"source_label" text NOT NULL,
	"author" text NOT NULL,
	"status" text DEFAULT 'new' NOT NULL,
	"read_at" timestamp with time zone,
	"sync_status" text DEFAULT 'synced' NOT NULL,
	"summary" text DEFAULT '' NOT NULL,
	"reference" text,
	"attachments" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"documents" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"details" jsonb,
	"created_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "medical_result" (
	"id" text PRIMARY KEY NOT NULL,
	"record_id" text NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"parameter" text NOT NULL,
	"value_number" double precision,
	"value_text" text,
	"unit" text DEFAULT '' NOT NULL,
	"lab_low" double precision,
	"lab_high" double precision,
	"lab_range_text" text DEFAULT '' NOT NULL,
	"lab_flag" text
);
--> statement-breakpoint
CREATE TABLE "exercise_session" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"type" text NOT NULL,
	"status" text DEFAULT 'completed' NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"duration_min" integer DEFAULT 0 NOT NULL,
	"avg_heart_rate" integer,
	"perceived_exertion" integer,
	"exertion_at" timestamp with time zone,
	"origin" text DEFAULT 'simulated_device' NOT NULL,
	"source" text DEFAULT 'Montre (simulée)' NOT NULL,
	"created_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "alert" ADD CONSTRAINT "alert_astronaut_id_user_id_fk" FOREIGN KEY ("astronaut_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "alert" ADD CONSTRAINT "alert_acknowledged_by_user_id_fk" FOREIGN KEY ("acknowledged_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "alert" ADD CONSTRAINT "alert_escalated_by_user_id_fk" FOREIGN KEY ("escalated_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "data_request" ADD CONSTRAINT "data_request_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "data_request" ADD CONSTRAINT "data_request_rule_id_reminder_rule_id_fk" FOREIGN KEY ("rule_id") REFERENCES "public"."reminder_rule"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reminder_rule" ADD CONSTRAINT "reminder_rule_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "medical_note" ADD CONSTRAINT "medical_note_record_id_medical_record_id_fk" FOREIGN KEY ("record_id") REFERENCES "public"."medical_record"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "medical_note" ADD CONSTRAINT "medical_note_author_user_id_user_id_fk" FOREIGN KEY ("author_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "medical_record" ADD CONSTRAINT "medical_record_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "medical_result" ADD CONSTRAINT "medical_result_record_id_medical_record_id_fk" FOREIGN KEY ("record_id") REFERENCES "public"."medical_record"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exercise_session" ADD CONSTRAINT "exercise_session_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "alert_mission_raised_idx" ON "alert" USING btree ("mission_id","raised_at");--> statement-breakpoint
CREATE INDEX "alert_astronaut_raised_idx" ON "alert" USING btree ("astronaut_id","raised_at");--> statement-breakpoint
CREATE INDEX "data_request_user_due_idx" ON "data_request" USING btree ("user_id","due_at");--> statement-breakpoint
CREATE INDEX "reminder_rule_user_idx" ON "reminder_rule" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "medical_note_record_idx" ON "medical_note" USING btree ("record_id");--> statement-breakpoint
CREATE INDEX "medical_record_user_performed_idx" ON "medical_record" USING btree ("user_id","performed_at");--> statement-breakpoint
CREATE INDEX "medical_result_record_idx" ON "medical_result" USING btree ("record_id");--> statement-breakpoint
CREATE INDEX "exercise_session_user_started_idx" ON "exercise_session" USING btree ("user_id","started_at");