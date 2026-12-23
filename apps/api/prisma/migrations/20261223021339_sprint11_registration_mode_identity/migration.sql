-- AlterTable
ALTER TABLE "ClubMembershipSettings"
ADD COLUMN "registrationModeEffectiveAt" TIMESTAMPTZ(6)
NOT NULL DEFAULT CURRENT_TIMESTAMP;
