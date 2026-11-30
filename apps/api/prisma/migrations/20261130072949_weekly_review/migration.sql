-- CreateTable
CREATE TABLE "weekly_reviews" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "week_start" DATE NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "habit_stats" JSONB NOT NULL DEFAULT '[]',
    "identity_votes" JSONB NOT NULL DEFAULT '[]',
    "reflection" JSONB NOT NULL DEFAULT '{}',
    "decisions" JSONB NOT NULL DEFAULT '[]',
    "focus_next_week" TEXT NOT NULL DEFAULT '',
    "week_rating" SMALLINT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "completed_at" TIMESTAMPTZ(3),

    CONSTRAINT "weekly_reviews_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "weekly_reviews_user_id_week_start_key" ON "weekly_reviews"("user_id", "week_start");

-- AddForeignKey
ALTER TABLE "weekly_reviews" ADD CONSTRAINT "weekly_reviews_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Value ranges, as a last line of defence behind the API's Zod validation.
ALTER TABLE "weekly_reviews" ADD CONSTRAINT "weekly_reviews_status_check" CHECK ("status" IN ('draft', 'completed'));
ALTER TABLE "weekly_reviews" ADD CONSTRAINT "weekly_reviews_week_rating_check" CHECK ("week_rating" IS NULL OR "week_rating" BETWEEN 1 AND 5);
ALTER TABLE "weekly_reviews" ADD CONSTRAINT "weekly_reviews_version_check" CHECK ("version" >= 1);
-- Only a completed review is frozen with a completion time.
ALTER TABLE "weekly_reviews" ADD CONSTRAINT "weekly_reviews_completed_at_check" CHECK (("status" = 'completed') = ("completed_at" IS NOT NULL));
