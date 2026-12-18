-- CreateTable
CREATE TABLE "logger"."TrialClaim" (
    "id" TEXT NOT NULL,
    "keyHash" VARCHAR(64) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TrialClaim_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "TrialClaim_keyHash_key" ON "logger"."TrialClaim"("keyHash");
