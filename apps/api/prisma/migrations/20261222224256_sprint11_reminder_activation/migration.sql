-- CreateTable
CREATE TABLE "ReminderActivation" (
    "key" VARCHAR(100) NOT NULL,
    "activatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReminderActivation_pkey" PRIMARY KEY ("key")
);