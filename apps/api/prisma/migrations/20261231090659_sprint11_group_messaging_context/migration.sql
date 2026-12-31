BEGIN;

-- CreateEnum
CREATE TYPE "ClubGroupMessagingContext"
AS ENUM ('STUDENT', 'CLUB_ADMIN');

-- AlterTable
ALTER TABLE "ClubGroupReadState"
DROP CONSTRAINT "ClubGroupReadState_pkey",
ADD COLUMN "context" "ClubGroupMessagingContext" NOT NULL,
ADD CONSTRAINT "ClubGroupReadState_pkey"
PRIMARY KEY ("conversationId", "accountId", "context");

COMMIT;