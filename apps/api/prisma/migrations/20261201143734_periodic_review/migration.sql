-- CreateTable
CREATE TABLE "periodic_reviews" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "period" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "reflection" JSONB NOT NULL DEFAULT '{}',
    "stats" JSONB,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "completed_at" TIMESTAMPTZ(3),

    CONSTRAINT "periodic_reviews_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "periodic_reviews_user_id_kind_period_key" ON "periodic_reviews"("user_id", "kind", "period");

-- AddForeignKey
ALTER TABLE "periodic_reviews" ADD CONSTRAINT "periodic_reviews_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Value checks (Prisma can't express them)
ALTER TABLE "periodic_reviews" ADD CONSTRAINT "periodic_reviews_kind_check" CHECK ("kind" IN ('monthly', 'annual'));
ALTER TABLE "periodic_reviews" ADD CONSTRAINT "periodic_reviews_status_check" CHECK ("status" IN ('draft', 'completed'));
ALTER TABLE "periodic_reviews" ADD CONSTRAINT "periodic_reviews_period_check" CHECK (
  ("kind" = 'monthly' AND "period" ~ '^\d{4}-(0[1-9]|1[0-2])$') OR ("kind" = 'annual' AND "period" ~ '^\d{4}$')
);
