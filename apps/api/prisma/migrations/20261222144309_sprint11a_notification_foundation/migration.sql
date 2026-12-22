-- CreateEnum
CREATE TYPE "NotificationCategory" AS ENUM (
    'EVENT',
    'MEMBERSHIP',
    'PAYMENT',
    'REFUND',
    'BOARD',
    'ATTENDANCE',
    'CERTIFICATE',
    'CLUB',
    'SYSTEM'
);

-- AlterTable
ALTER TABLE "EventNotification"
ADD COLUMN "category" "NotificationCategory" NOT NULL DEFAULT 'EVENT',
ADD COLUMN "deletedAt" TIMESTAMPTZ(6);

-- CreateIndex
CREATE INDEX "EventNotification_recipientAccountId_deletedAt_readAt_creat_idx"
ON "EventNotification"(
    "recipientAccountId",
    "deletedAt",
    "readAt",
    "createdAt"
);