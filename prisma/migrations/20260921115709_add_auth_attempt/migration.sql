-- CreateTable
CREATE TABLE "logger"."AuthAttempt" (
    "id" BIGSERIAL NOT NULL,
    "scope" VARCHAR(32) NOT NULL,
    "key" VARCHAR(320) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuthAttempt_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AuthAttempt_scope_key_created_at_idx" ON "logger"."AuthAttempt"("scope", "key", "created_at");

-- CreateIndex
CREATE INDEX "AuthAttempt_created_at_idx" ON "logger"."AuthAttempt"("created_at");
