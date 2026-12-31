-- CreateEnum
CREATE TYPE "ClubGroupMessagingMode" AS ENUM (
    'EVERYONE',
    'ADMINS_ONLY'
);

-- CreateTable
CREATE TABLE "ClubGroupConversation" (
    "id" UUID NOT NULL,
    "clubId" UUID NOT NULL,
    "mode" "ClubGroupMessagingMode" NOT NULL DEFAULT 'ADMINS_ONLY',
    "lastSequence" BIGINT NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "ClubGroupConversation_pkey"
        PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClubGroupMessage" (
    "id" UUID NOT NULL,
    "conversationId" UUID NOT NULL,
    "senderAccountId" UUID NOT NULL,
    "clientMessageId" UUID NOT NULL,
    "body" TEXT NOT NULL,
    "sequence" BIGINT NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ClubGroupMessage_pkey"
        PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClubGroupReadState" (
    "conversationId" UUID NOT NULL,
    "accountId" UUID NOT NULL,
    "lastReadSequence" BIGINT NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "ClubGroupReadState_pkey"
        PRIMARY KEY ("conversationId", "accountId")
);

-- CreateIndex
CREATE UNIQUE INDEX "ClubGroupConversation_clubId_key"
ON "ClubGroupConversation"("clubId");

CREATE INDEX "ClubGroupMessage_senderAccountId_idx"
ON "ClubGroupMessage"("senderAccountId");

CREATE UNIQUE INDEX "ClubGroupMessage_conversationId_sequence_key"
ON "ClubGroupMessage"("conversationId", "sequence");

CREATE UNIQUE INDEX "ClubGroupMessage_conversationId_senderAccountId_clientMessa_key"
ON "ClubGroupMessage"(
    "conversationId",
    "senderAccountId",
    "clientMessageId"
);

CREATE INDEX "ClubGroupReadState_accountId_idx"
ON "ClubGroupReadState"("accountId");

-- AddForeignKey
ALTER TABLE "ClubGroupConversation"
ADD CONSTRAINT "ClubGroupConversation_clubId_fkey"
FOREIGN KEY ("clubId")
REFERENCES "Club"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ClubGroupMessage"
ADD CONSTRAINT "ClubGroupMessage_conversationId_fkey"
FOREIGN KEY ("conversationId")
REFERENCES "ClubGroupConversation"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ClubGroupMessage"
ADD CONSTRAINT "ClubGroupMessage_senderAccountId_fkey"
FOREIGN KEY ("senderAccountId")
REFERENCES "Account"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ClubGroupReadState"
ADD CONSTRAINT "ClubGroupReadState_conversationId_fkey"
FOREIGN KEY ("conversationId")
REFERENCES "ClubGroupConversation"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ClubGroupReadState"
ADD CONSTRAINT "ClubGroupReadState_accountId_fkey"
FOREIGN KEY ("accountId")
REFERENCES "Account"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;