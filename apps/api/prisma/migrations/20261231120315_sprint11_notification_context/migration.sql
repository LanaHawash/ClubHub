-- Create notification delivery contexts.
CREATE TYPE "NotificationContext" AS ENUM (
    'PERSONAL',
    'CLUB_ADMIN',
    'STAFF'
);

-- Preserve existing notification records.
ALTER TABLE "EventNotification"
ADD COLUMN "context" "NotificationContext",
ADD COLUMN "contextClubId" UUID;

-- Support context-specific notification queries.
CREATE INDEX "notification_context_lookup_idx"
ON "EventNotification" (
    "recipientAccountId",
    "context",
    "contextClubId",
    "deletedAt",
    "readAt",
    "createdAt"
);