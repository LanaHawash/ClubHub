-- CreateEnum
CREATE TYPE "PrivateMessagingContext" AS ENUM (
    'STUDENT',
    'CLUB_ADMIN',
    'SUPERVISOR',
    'DEANSHIP'
);

-- CreateTable
CREATE TABLE "StaffConversation" (
    "id" UUID NOT NULL,
    "conversationKey" TEXT NOT NULL,
    "lastSequence" BIGINT NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "StaffConversation_pkey"
        PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StaffConversationParticipant" (
    "id" UUID NOT NULL,
    "conversationId" UUID NOT NULL,
    "accountId" UUID NOT NULL,
    "context" "PrivateMessagingContext" NOT NULL,
    "clubId" UUID,
    "lastReadSequence" BIGINT NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StaffConversationParticipant_pkey"
        PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StaffMessage" (
    "id" UUID NOT NULL,
    "conversationId" UUID NOT NULL,
    "senderParticipantId" UUID NOT NULL,
    "clientMessageId" UUID NOT NULL,
    "body" TEXT NOT NULL,
    "sequence" BIGINT NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StaffMessage_pkey"
        PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "StaffConversation_conversationKey_key"
ON "StaffConversation"("conversationKey");

CREATE INDEX "StaffConversation_updatedAt_id_idx"
ON "StaffConversation"("updatedAt", "id");

CREATE INDEX "StaffConversationParticipant_accountId_context_clubId_idx"
ON "StaffConversationParticipant"(
    "accountId",
    "context",
    "clubId"
);

CREATE INDEX "StaffConversationParticipant_clubId_idx"
ON "StaffConversationParticipant"("clubId");

CREATE UNIQUE INDEX "StaffConversationParticipant_conversationId_accountId_key"
ON "StaffConversationParticipant"(
    "conversationId",
    "accountId"
);

CREATE INDEX "StaffMessage_senderParticipantId_idx"
ON "StaffMessage"("senderParticipantId");

CREATE UNIQUE INDEX "StaffMessage_conversationId_sequence_key"
ON "StaffMessage"(
    "conversationId",
    "sequence"
);

CREATE UNIQUE INDEX "StaffMessage_conversationId_senderParticipantId_clientMessa_key"
ON "StaffMessage"(
    "conversationId",
    "senderParticipantId",
    "clientMessageId"
);

-- AddForeignKey
ALTER TABLE "StaffConversationParticipant"
ADD CONSTRAINT "StaffConversationParticipant_conversationId_fkey"
FOREIGN KEY ("conversationId")
REFERENCES "StaffConversation"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "StaffConversationParticipant"
ADD CONSTRAINT "StaffConversationParticipant_accountId_fkey"
FOREIGN KEY ("accountId")
REFERENCES "Account"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "StaffConversationParticipant"
ADD CONSTRAINT "StaffConversationParticipant_clubId_fkey"
FOREIGN KEY ("clubId")
REFERENCES "Club"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "StaffMessage"
ADD CONSTRAINT "StaffMessage_conversationId_fkey"
FOREIGN KEY ("conversationId")
REFERENCES "StaffConversation"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "StaffMessage"
ADD CONSTRAINT "StaffMessage_senderParticipantId_fkey"
FOREIGN KEY ("senderParticipantId")
REFERENCES "StaffConversationParticipant"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;