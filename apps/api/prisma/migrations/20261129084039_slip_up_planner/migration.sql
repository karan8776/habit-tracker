-- Phase 4: Slip-up Planner. If-then plans and slip-ups (docs/03-data-model.md §3.4–3.5, §4).

-- CreateTable
CREATE TABLE "obstacle_plans" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "habit_id" UUID NOT NULL,
    "category" TEXT NOT NULL,
    "if_trigger" TEXT NOT NULL,
    "then_response" TEXT NOT NULL,
    "times_used" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "obstacle_plans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "slip_ups" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "habit_id" UUID NOT NULL,
    "date" DATE NOT NULL,
    "category" TEXT NOT NULL,
    "what_happened" TEXT NOT NULL,
    "obstacle_plan_id" UUID,
    "plan_outcome" TEXT NOT NULL DEFAULT 'no-plan',
    "law_to_strengthen" TEXT,
    "recovery_action" TEXT NOT NULL,
    "new_plan_created" UUID,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "slip_ups_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "obstacle_plans_user_id_habit_id_idx" ON "obstacle_plans"("user_id", "habit_id");

-- CreateIndex
CREATE INDEX "slip_ups_user_id_date_idx" ON "slip_ups"("user_id", "date");

-- CreateIndex
CREATE INDEX "slip_ups_habit_id_date_idx" ON "slip_ups"("habit_id", "date");

-- AddForeignKey
ALTER TABLE "obstacle_plans" ADD CONSTRAINT "obstacle_plans_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "obstacle_plans" ADD CONSTRAINT "obstacle_plans_habit_id_fkey" FOREIGN KEY ("habit_id") REFERENCES "habits"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "slip_ups" ADD CONSTRAINT "slip_ups_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "slip_ups" ADD CONSTRAINT "slip_ups_habit_id_fkey" FOREIGN KEY ("habit_id") REFERENCES "habits"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "slip_ups" ADD CONSTRAINT "slip_ups_obstacle_plan_id_fkey" FOREIGN KEY ("obstacle_plan_id") REFERENCES "obstacle_plans"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "slip_ups" ADD CONSTRAINT "slip_ups_new_plan_created_fkey" FOREIGN KEY ("new_plan_created") REFERENCES "obstacle_plans"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Value ranges, as a last line of defence behind the API's Zod validation.
ALTER TABLE "obstacle_plans" ADD CONSTRAINT "obstacle_plans_category_check" CHECK ("category" IN ('time', 'energy', 'environment', 'social', 'emotional', 'travel', 'health', 'forgot', 'other'));
ALTER TABLE "obstacle_plans" ADD CONSTRAINT "obstacle_plans_times_used_check" CHECK ("times_used" >= 0);
ALTER TABLE "obstacle_plans" ADD CONSTRAINT "obstacle_plans_version_check" CHECK ("version" >= 1);

ALTER TABLE "slip_ups" ADD CONSTRAINT "slip_ups_category_check" CHECK ("category" IN ('time', 'energy', 'environment', 'social', 'emotional', 'travel', 'health', 'forgot', 'other'));
ALTER TABLE "slip_ups" ADD CONSTRAINT "slip_ups_plan_outcome_check" CHECK ("plan_outcome" IN ('used-worked', 'used-failed', 'not-used', 'no-plan'));
ALTER TABLE "slip_ups" ADD CONSTRAINT "slip_ups_law_check" CHECK ("law_to_strengthen" IS NULL OR "law_to_strengthen" IN ('obvious', 'attractive', 'easy', 'satisfying'));
-- "No plan" names no plan. (The other way round isn't checked: a plan removed with its habit sets the link to NULL.)
ALTER TABLE "slip_ups" ADD CONSTRAINT "slip_ups_no_plan_check" CHECK ("plan_outcome" <> 'no-plan' OR "obstacle_plan_id" IS NULL);
ALTER TABLE "slip_ups" ADD CONSTRAINT "slip_ups_version_check" CHECK ("version" >= 1);
