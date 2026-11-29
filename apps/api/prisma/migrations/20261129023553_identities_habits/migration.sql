-- Phase 2: Habit Designer. Identities and habits (docs/03-data-model.md §3.1–3.2, §4).

-- CreateTable
CREATE TABLE "identities" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "statement" TEXT NOT NULL,
    "why" TEXT,
    "goal" TEXT,
    "status" TEXT NOT NULL DEFAULT 'active',
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "identities_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "habits" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "identity_id" UUID,
    "kind" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "icon" TEXT,
    "color" TEXT NOT NULL DEFAULT 'teal',
    "full_version" TEXT,
    "design" JSONB NOT NULL,
    "schedule" JSONB NOT NULL,
    "schedule_history" JSONB NOT NULL,
    "measure" JSONB NOT NULL,
    "level" INTEGER NOT NULL DEFAULT 1,
    "level_history" JSONB NOT NULL,
    "start_date" DATE NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'active',
    "pause_periods" JSONB NOT NULL DEFAULT '[]',
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "habits_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "identities_user_id_status_idx" ON "identities"("user_id", "status");

-- CreateIndex
CREATE INDEX "habits_user_id_status_sort_order_idx" ON "habits"("user_id", "status", "sort_order");

-- CreateIndex
CREATE INDEX "habits_identity_id_idx" ON "habits"("identity_id");

-- AddForeignKey
ALTER TABLE "identities" ADD CONSTRAINT "identities_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "habits" ADD CONSTRAINT "habits_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "habits" ADD CONSTRAINT "habits_identity_id_fkey" FOREIGN KEY ("identity_id") REFERENCES "identities"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Value ranges, as a last line of defence behind the API's Zod validation.
ALTER TABLE "identities" ADD CONSTRAINT "identities_status_check" CHECK ("status" IN ('active', 'archived'));
ALTER TABLE "identities" ADD CONSTRAINT "identities_version_check" CHECK ("version" >= 1);
ALTER TABLE "habits" ADD CONSTRAINT "habits_kind_check" CHECK ("kind" IN ('build', 'break'));
ALTER TABLE "habits" ADD CONSTRAINT "habits_status_check" CHECK ("status" IN ('active', 'paused', 'archived'));
ALTER TABLE "habits" ADD CONSTRAINT "habits_level_check" CHECK ("level" >= 1);
ALTER TABLE "habits" ADD CONSTRAINT "habits_version_check" CHECK ("version" >= 1);
ALTER TABLE "habits" ADD CONSTRAINT "habits_json_shape_check" CHECK (
    jsonb_typeof("design") = 'object'
    AND jsonb_typeof("schedule") = 'object'
    AND jsonb_typeof("measure") = 'object'
    AND jsonb_typeof("schedule_history") = 'array'
    AND jsonb_typeof("level_history") = 'array'
    AND jsonb_typeof("pause_periods") = 'array'
);
