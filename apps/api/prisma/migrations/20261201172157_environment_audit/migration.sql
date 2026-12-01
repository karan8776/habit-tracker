-- CreateTable
CREATE TABLE "environment_spaces" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "environment_spaces_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "environment_cues" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "space_id" UUID NOT NULL,
    "text" TEXT NOT NULL,
    "effect" TEXT NOT NULL,
    "change" TEXT,
    "change_done_on" DATE,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "environment_cues_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "environment_spaces_user_id_sort_order_idx" ON "environment_spaces"("user_id", "sort_order");

-- CreateIndex
CREATE INDEX "environment_cues_user_id_idx" ON "environment_cues"("user_id");

-- CreateIndex
CREATE INDEX "environment_cues_space_id_idx" ON "environment_cues"("space_id");

-- AddForeignKey
ALTER TABLE "environment_spaces" ADD CONSTRAINT "environment_spaces_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "environment_cues" ADD CONSTRAINT "environment_cues_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "environment_cues" ADD CONSTRAINT "environment_cues_space_id_fkey" FOREIGN KEY ("space_id") REFERENCES "environment_spaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Value checks (Prisma can't express them)
ALTER TABLE "environment_spaces" ADD CONSTRAINT "environment_spaces_kind_check" CHECK ("kind" IN ('place', 'screen', 'people'));
ALTER TABLE "environment_spaces" ADD CONSTRAINT "environment_spaces_name_check" CHECK (btrim("name") <> '');
ALTER TABLE "environment_cues" ADD CONSTRAINT "environment_cues_effect_check" CHECK ("effect" IN ('helps', 'hurts'));
ALTER TABLE "environment_cues" ADD CONSTRAINT "environment_cues_text_check" CHECK (btrim("text") <> '');
ALTER TABLE "environment_cues" ADD CONSTRAINT "environment_cues_change_check" CHECK ("change" IS NULL OR btrim("change") <> '');
ALTER TABLE "environment_cues" ADD CONSTRAINT "environment_cues_done_needs_change_check" CHECK ("change_done_on" IS NULL OR "change" IS NOT NULL);
