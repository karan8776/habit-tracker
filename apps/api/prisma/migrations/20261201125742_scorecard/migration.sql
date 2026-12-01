-- CreateTable
CREATE TABLE "scorecard_items" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "behavior" TEXT NOT NULL,
    "time_of_day" TEXT,
    "rating" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "scorecard_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "scorecard_items_user_id_created_at_idx" ON "scorecard_items"("user_id", "created_at");

-- AddForeignKey
ALTER TABLE "scorecard_items" ADD CONSTRAINT "scorecard_items_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Value checks (Prisma can't express them)
ALTER TABLE "scorecard_items" ADD CONSTRAINT "scorecard_items_rating_check" CHECK ("rating" IN ('positive', 'negative', 'neutral'));
ALTER TABLE "scorecard_items" ADD CONSTRAINT "scorecard_items_time_of_day_check" CHECK ("time_of_day" IS NULL OR "time_of_day" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$');
