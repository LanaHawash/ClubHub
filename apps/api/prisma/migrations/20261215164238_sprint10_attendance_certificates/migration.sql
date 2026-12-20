-- CreateEnum
CREATE TYPE "AttendanceMethod" AS ENUM ('QR', 'SHORT_CODE', 'MANUAL');

-- CreateEnum
CREATE TYPE "AttendanceStatus" AS ENUM ('PRESENT', 'NOT_RECORDED');

-- AlterTable
ALTER TABLE "Event" ADD COLUMN     "attendanceFinalizedAt" TIMESTAMPTZ(6),
ADD COLUMN     "attendanceFinalizedByAccountId" UUID,
ADD COLUMN     "certificatesIssuedAt" TIMESTAMPTZ(6),
ADD COLUMN     "certificatesIssuedByAccountId" UUID;



-- CreateTable
CREATE TABLE "Attendance" (
    "id" UUID NOT NULL,
    "registrationId" UUID NOT NULL,
    "generation" INTEGER NOT NULL,
    "eventRevision" INTEGER NOT NULL,
    "status" "AttendanceStatus" NOT NULL,
    "method" "AttendanceMethod" NOT NULL,
    "participationType" "EventParticipationType" NOT NULL,
    "markedByAccountId" UUID NOT NULL,
    "markedAt" TIMESTAMPTZ(6) NOT NULL,
    "invitationId" UUID,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "Attendance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Certificate" (
    "id" UUID NOT NULL,
    "registrationId" UUID NOT NULL,
    "generation" INTEGER NOT NULL,
    "attendanceId" UUID NOT NULL,
    "certificateNumber" VARCHAR(255) NOT NULL,
    "issuedByAccountId" UUID NOT NULL,
    "issuedAt" TIMESTAMPTZ(6) NOT NULL,
    "snapshot" JSONB NOT NULL,
    "templateVersion" VARCHAR(100) NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "Certificate_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Attendance_markedByAccountId_idx" ON "Attendance"("markedByAccountId");

-- CreateIndex
CREATE INDEX "Attendance_invitationId_idx" ON "Attendance"("invitationId");

-- CreateIndex
CREATE UNIQUE INDEX "Attendance_registrationId_generation_key" ON "Attendance"("registrationId", "generation");

-- CreateIndex
CREATE UNIQUE INDEX "Certificate_registrationId_key" ON "Certificate"("registrationId");

-- CreateIndex
CREATE UNIQUE INDEX "Certificate_attendanceId_key" ON "Certificate"("attendanceId");

-- CreateIndex
CREATE UNIQUE INDEX "Certificate_certificateNumber_key" ON "Certificate"("certificateNumber");

-- CreateIndex
CREATE INDEX "Certificate_issuedByAccountId_idx" ON "Certificate"("issuedByAccountId");

-- CreateIndex
CREATE INDEX "Certificate_issuedAt_idx" ON "Certificate"("issuedAt");

-- AddForeignKey
ALTER TABLE "Event" ADD CONSTRAINT "Event_attendanceFinalizedByAccountId_fkey" FOREIGN KEY ("attendanceFinalizedByAccountId") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Event" ADD CONSTRAINT "Event_certificatesIssuedByAccountId_fkey" FOREIGN KEY ("certificatesIssuedByAccountId") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Attendance" ADD CONSTRAINT "Attendance_registrationId_fkey" FOREIGN KEY ("registrationId") REFERENCES "EventRegistration"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Attendance" ADD CONSTRAINT "Attendance_markedByAccountId_fkey" FOREIGN KEY ("markedByAccountId") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Attendance" ADD CONSTRAINT "Attendance_invitationId_fkey" FOREIGN KEY ("invitationId") REFERENCES "EventInvitation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Certificate" ADD CONSTRAINT "Certificate_registrationId_fkey" FOREIGN KEY ("registrationId") REFERENCES "EventRegistration"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Certificate" ADD CONSTRAINT "Certificate_attendanceId_fkey" FOREIGN KEY ("attendanceId") REFERENCES "Attendance"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Certificate" ADD CONSTRAINT "Certificate_issuedByAccountId_fkey" FOREIGN KEY ("issuedByAccountId") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Sprint 10: Attendance and certificate lifecycle integrity

ALTER TABLE "Event"
ADD CONSTRAINT "Event_attendance_finalization_pair_check"
CHECK (
    ("attendanceFinalizedAt" IS NULL) =
    ("attendanceFinalizedByAccountId" IS NULL)
);

ALTER TABLE "Event"
ADD CONSTRAINT "Event_certificate_issuance_pair_check"
CHECK (
    ("certificatesIssuedAt" IS NULL) =
    ("certificatesIssuedByAccountId" IS NULL)
);

ALTER TABLE "Event"
ADD CONSTRAINT "Event_certificate_issuance_order_check"
CHECK (
    "certificatesIssuedAt" IS NULL
    OR (
        "attendanceFinalizedAt" IS NOT NULL
        AND "certificatesIssuedAt" >= "attendanceFinalizedAt"
    )
);

ALTER TABLE "Attendance"
ADD CONSTRAINT "Attendance_generation_revision_check"
CHECK ("generation" >= 1 AND "eventRevision" >= 1);

ALTER TABLE "Attendance"
ADD CONSTRAINT "Attendance_method_invitation_check"
CHECK (
    ("method" = 'MANUAL' AND "invitationId" IS NULL)
    OR (
        "method" IN ('QR', 'SHORT_CODE')
        AND "invitationId" IS NOT NULL
        AND "status" = 'PRESENT'
    )
);

ALTER TABLE "Certificate"
ADD CONSTRAINT "Certificate_generation_check"
CHECK ("generation" >= 1);
