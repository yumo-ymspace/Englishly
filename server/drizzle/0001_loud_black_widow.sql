CREATE TABLE "accepted_answers" (
	"id" serial PRIMARY KEY NOT NULL,
	"word_id" integer NOT NULL,
	"text" text NOT NULL,
	"relation" text NOT NULL,
	"source" text NOT NULL,
	"created_by" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "judge_calls" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"word_id" integer NOT NULL,
	"answer_text" text NOT NULL,
	"exercise" text NOT NULL,
	"verdict" text NOT NULL,
	"confidence" real,
	"source" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"decided" text,
	"reviewed_by" integer,
	"reviewed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "reviews" ADD COLUMN "answer_text" text;--> statement-breakpoint
ALTER TABLE "reviews" ADD COLUMN "verdict" text;--> statement-breakpoint
ALTER TABLE "reviews" ADD COLUMN "hinted" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "accepted_answers" ADD CONSTRAINT "accepted_answers_word_id_words_id_fk" FOREIGN KEY ("word_id") REFERENCES "public"."words"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "accepted_answers" ADD CONSTRAINT "accepted_answers_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "judge_calls" ADD CONSTRAINT "judge_calls_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "judge_calls" ADD CONSTRAINT "judge_calls_word_id_words_id_fk" FOREIGN KEY ("word_id") REFERENCES "public"."words"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "judge_calls" ADD CONSTRAINT "judge_calls_reviewed_by_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "uniq_accepted_answer" ON "accepted_answers" USING btree ("word_id","text");--> statement-breakpoint
CREATE INDEX "idx_judge_calls_status" ON "judge_calls" USING btree ("status","created_at");