BEGIN;

ALTER TABLE "ClubConversationReadState"
    DROP CONSTRAINT "ClubConversationReadState_pkey",
    ADD COLUMN "side" "ClubMessageSide" NOT NULL,
    ADD CONSTRAINT "ClubConversationReadState_pkey"
        PRIMARY KEY ("conversationId", "accountId", "side");

COMMIT;