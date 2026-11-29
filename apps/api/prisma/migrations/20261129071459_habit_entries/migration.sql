-- Phase 3: Tracker. One check-in per habit per day (docs/03-data-model.md §3.3, §4).

-- CreateTable
CREATE TABLE "habit_entries" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "habit_id" UUID NOT NULL,
    "date" DATE NOT NULL,
    "status" TEXT NOT NULL,
    "value" DOUBLE PRECISION,
    "note" TEXT,
    "skip_reason" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "habit_entries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "habit_entries_user_id_date_idx" ON "habit_entries"("user_id", "date");

-- CreateIndex
CREATE UNIQUE INDEX "habit_entries_habit_id_date_key" ON "habit_entries"("habit_id", "date");

-- AddForeignKey
ALTER TABLE "habit_entries" ADD CONSTRAINT "habit_entries_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "habit_entries" ADD CONSTRAINT "habit_entries_habit_id_fkey" FOREIGN KEY ("habit_id") REFERENCES "habits"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Value ranges, as a last line of defence behind the API's Zod validation.
ALTER TABLE "habit_entries" ADD CONSTRAINT "habit_entries_status_check" CHECK ("status" IN ('done', 'minimum', 'skipped', 'missed'));
ALTER TABLE "habit_entries" ADD CONSTRAINT "habit_entries_value_check" CHECK ("value" IS NULL OR "value" >= 0);
ALTER TABLE "habit_entries" ADD CONSTRAINT "habit_entries_version_check" CHECK ("version" >= 1);
