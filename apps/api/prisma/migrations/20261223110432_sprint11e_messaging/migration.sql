-- CreateEnum
CREATE TYPE "ClubMessageSide" AS ENUM ('STUDENT', 'CLUB');

-- CreateTable
CREATE TABLE "ClubConversation" (
    "id" UUID NOT NULL,
    "studentAccountId" UUID NOT NULL,
    "clubId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "lastSequence" BIGINT NOT NULL DEFAULT 0,

    CONSTRAINT "ClubConversation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClubMessage" (
    "id" UUID NOT NULL,
    "conversationId" UUID NOT NULL,
    "senderAccountId" UUID NOT NULL,
    "side" "ClubMessageSide" NOT NULL,
    "body" TEXT NOT NULL,
    "clientMessageId" UUID NOT NULL,
    "sequence" BIGINT NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ClubMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClubConversationReadState" (
    "conversationId" UUID NOT NULL,
    "accountId" UUID NOT NULL,
    "lastReadSequence" BIGINT NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "ClubConversationReadState_pkey" PRIMARY KEY ("conversationId","accountId")
);

-- CreateIndex
CREATE INDEX "ClubConversation_studentAccountId_updatedAt_id_idx" ON "ClubConversation"("studentAccountId", "updatedAt", "id");

-- CreateIndex
CREATE INDEX "ClubConversation_clubId_updatedAt_id_idx" ON "ClubConversation"("clubId", "updatedAt", "id");

-- CreateIndex
CREATE UNIQUE INDEX "ClubConversation_studentAccountId_clubId_key" ON "ClubConversation"("studentAccountId", "clubId");

-- CreateIndex
CREATE INDEX "ClubMessage_senderAccountId_idx" ON "ClubMessage"("senderAccountId");

-- CreateIndex
CREATE UNIQUE INDEX "ClubMessage_conversationId_sequence_key" ON "ClubMessage"("conversationId", "sequence");

-- CreateIndex
CREATE UNIQUE INDEX "ClubMessage_conversationId_senderAccountId_clientMessageId_key" ON "ClubMessage"("conversationId", "senderAccountId", "clientMessageId");

-- CreateIndex
CREATE INDEX "ClubConversationReadState_accountId_idx" ON "ClubConversationReadState"("accountId");

-- AddForeignKey
ALTER TABLE "ClubConversation" ADD CONSTRAINT "ClubConversation_studentAccountId_fkey" FOREIGN KEY ("studentAccountId") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClubConversation" ADD CONSTRAINT "ClubConversation_clubId_fkey" FOREIGN KEY ("clubId") REFERENCES "Club"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClubMessage" ADD CONSTRAINT "ClubMessage_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "ClubConversation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClubMessage" ADD CONSTRAINT "ClubMessage_senderAccountId_fkey" FOREIGN KEY ("senderAccountId") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClubConversationReadState" ADD CONSTRAINT "ClubConversationReadState_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "ClubConversation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClubConversationReadState" ADD CONSTRAINT "ClubConversationReadState_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
