-- CreateTable
CREATE TABLE "habit_contracts" (
    "habit_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "commitment" TEXT NOT NULL,
    "consequence" TEXT NOT NULL,
    "partner_name" TEXT,
    "signed_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "habit_contracts_pkey" PRIMARY KEY ("habit_id")
);

-- CreateIndex
CREATE INDEX "habit_contracts_user_id_idx" ON "habit_contracts"("user_id");

-- AddForeignKey
ALTER TABLE "habit_contracts" ADD CONSTRAINT "habit_contracts_habit_id_fkey" FOREIGN KEY ("habit_id") REFERENCES "habits"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "habit_contracts" ADD CONSTRAINT "habit_contracts_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Value checks (Prisma can't express them)
ALTER TABLE "habit_contracts" ADD CONSTRAINT "habit_contracts_commitment_check" CHECK (length(btrim("commitment")) > 0);
ALTER TABLE "habit_contracts" ADD CONSTRAINT "habit_contracts_consequence_check" CHECK (length(btrim("consequence")) > 0);
