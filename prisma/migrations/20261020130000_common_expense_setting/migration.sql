-- CreateTable
CREATE TABLE "billing"."CommonExpenseSetting" (
    "workSpaceId" TEXT NOT NULL,
    "notCollected" BOOLEAN NOT NULL DEFAULT false,
    "updatedBy" UUID,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CommonExpenseSetting_pkey" PRIMARY KEY ("workSpaceId")
);
