-- Sprint 8: Events and Approvals
-- Preserve existing membership infrastructure.
-- Intentionally exclude Prisma-generated changes to
-- ClubMembershipFeeBoundaryGuard and Membership.id defaults.
-- CreateEnum
CREATE TYPE "EventDeliveryMode" AS ENUM ('IN_PERSON', 'ONLINE');

-- CreateEnum
CREATE TYPE "EventCollaborationStatus" AS ENUM ('PENDING', 'ACCEPTED', 'DECLINED');

-- CreateEnum
CREATE TYPE "EventReviewerType" AS ENUM ('SUPERVISOR', 'DEANSHIP');

-- CreateEnum
CREATE TYPE "EventApprovalStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'SUPERSEDED');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "EventCategory" ADD VALUE 'COMPETITION';
ALTER TYPE "EventCategory" ADD VALUE 'TALK';
ALTER TYPE "EventCategory" ADD VALUE 'PERFORMANCE';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "EventStatus" ADD VALUE 'AWAITING_COLLABORATORS';
ALTER TYPE "EventStatus" ADD VALUE 'PENDING_APPROVAL';
ALTER TYPE "EventStatus" ADD VALUE 'REJECTED';

-- AlterTable
ALTER TABLE "Event" ADD COLUMN     "approvalRound" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "createdByAccountId" UUID,
ADD COLUMN     "deliveryMode" "EventDeliveryMode",
ADD COLUMN     "endsAt" TIMESTAMPTZ(6),
ADD COLUMN     "issuesCertificate" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "legacyHistorical" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "legacyReviewNote" TEXT,
ADD COLUMN     "meetingLink" TEXT,
ADD COLUMN     "publishedAt" TIMESTAMPTZ(6),
ADD COLUMN     "registrationDeadlineAt" TIMESTAMPTZ(6),
ADD COLUMN     "revision" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "startsAt" TIMESTAMPTZ(6),
ADD COLUMN     "submittedAt" TIMESTAMPTZ(6),
ALTER COLUMN "startDate" DROP NOT NULL;



-- CreateTable
CREATE TABLE "EventClub" (
    "id" UUID NOT NULL,
    "eventId" UUID NOT NULL,
    "clubId" UUID NOT NULL,
    "status" "EventCollaborationStatus" NOT NULL DEFAULT 'PENDING',
    "invitedByAccountId" UUID NOT NULL,
    "respondedByAccountId" UUID,
    "respondedAt" TIMESTAMPTZ(6),
    "acceptedRevision" INTEGER,
    "responseNote" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "EventClub_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EventApproval" (
    "id" UUID NOT NULL,
    "eventId" UUID NOT NULL,
    "round" INTEGER NOT NULL,
    "revision" INTEGER NOT NULL,
    "reviewerKey" TEXT NOT NULL,
    "reviewerType" "EventReviewerType" NOT NULL,
    "supervisorId" UUID,
    "reviewerAccountId" UUID,
    "coveredClubIds" UUID[],
    "proposalSnapshot" JSONB NOT NULL,
    "status" "EventApprovalStatus" NOT NULL DEFAULT 'PENDING',
    "note" TEXT,
    "decidedAt" TIMESTAMPTZ(6),
    "supersededAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "EventApproval_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EventEligibleFaculty" (
    "id" UUID NOT NULL,
    "eventId" UUID NOT NULL,
    "facultyId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "EventEligibleFaculty_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EventEligibleMajor" (
    "id" UUID NOT NULL,
    "eventId" UUID NOT NULL,
    "majorId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "EventEligibleMajor_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "EventClub_clubId_status_idx" ON "EventClub"("clubId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "EventClub_eventId_clubId_key" ON "EventClub"("eventId", "clubId");

-- CreateIndex
CREATE INDEX "EventApproval_reviewerAccountId_status_idx" ON "EventApproval"("reviewerAccountId", "status");

-- CreateIndex
CREATE INDEX "EventApproval_eventId_round_idx" ON "EventApproval"("eventId", "round");

-- CreateIndex
CREATE UNIQUE INDEX "EventApproval_eventId_round_reviewerKey_key" ON "EventApproval"("eventId", "round", "reviewerKey");

-- CreateIndex
CREATE INDEX "EventEligibleFaculty_facultyId_idx" ON "EventEligibleFaculty"("facultyId");

-- CreateIndex
CREATE UNIQUE INDEX "EventEligibleFaculty_eventId_facultyId_key" ON "EventEligibleFaculty"("eventId", "facultyId");

-- CreateIndex
CREATE INDEX "EventEligibleMajor_majorId_idx" ON "EventEligibleMajor"("majorId");

-- CreateIndex
CREATE UNIQUE INDEX "EventEligibleMajor_eventId_majorId_key" ON "EventEligibleMajor"("eventId", "majorId");

-- CreateIndex
CREATE INDEX "Event_status_startsAt_idx" ON "Event"("status", "startsAt");

-- CreateIndex
CREATE INDEX "Event_clubId_status_idx" ON "Event"("clubId", "status");

-- AddForeignKey
ALTER TABLE "Event" ADD CONSTRAINT "Event_createdByAccountId_fkey" FOREIGN KEY ("createdByAccountId") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventClub" ADD CONSTRAINT "EventClub_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventClub" ADD CONSTRAINT "EventClub_clubId_fkey" FOREIGN KEY ("clubId") REFERENCES "Club"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventClub" ADD CONSTRAINT "EventClub_invitedByAccountId_fkey" FOREIGN KEY ("invitedByAccountId") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventClub" ADD CONSTRAINT "EventClub_respondedByAccountId_fkey" FOREIGN KEY ("respondedByAccountId") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventApproval" ADD CONSTRAINT "EventApproval_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventApproval" ADD CONSTRAINT "EventApproval_supervisorId_fkey" FOREIGN KEY ("supervisorId") REFERENCES "SupervisorProfile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventApproval" ADD CONSTRAINT "EventApproval_reviewerAccountId_fkey" FOREIGN KEY ("reviewerAccountId") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventEligibleFaculty" ADD CONSTRAINT "EventEligibleFaculty_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventEligibleFaculty" ADD CONSTRAINT "EventEligibleFaculty_facultyId_fkey" FOREIGN KEY ("facultyId") REFERENCES "Faculty"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventEligibleMajor" ADD CONSTRAINT "EventEligibleMajor_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventEligibleMajor" ADD CONSTRAINT "EventEligibleMajor_majorId_fkey" FOREIGN KEY ("majorId") REFERENCES "Major"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
