
-- CreateEnum
CREATE TYPE "AnnouncementStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'WITHDRAWN');

-- CreateEnum
CREATE TYPE "AnnouncementPriority" AS ENUM ('NORMAL', 'IMPORTANT');

-- CreateEnum
CREATE TYPE "AnnouncementCategory" AS ENUM ('ACADEMIC_CALENDAR', 'POLICY', 'REGISTRATION', 'OPPORTUNITIES', 'OPERATIONS', 'STAFF_INSTRUCTIONS', 'GENERAL');


-- CreateTable
CREATE TABLE "Announcement" (
    "id" UUID NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "content" TEXT NOT NULL,
    "category" "AnnouncementCategory" NOT NULL,
    "priority" "AnnouncementPriority" NOT NULL DEFAULT 'NORMAL',
    "status" "AnnouncementStatus" NOT NULL DEFAULT 'DRAFT',
    "linkUrl" TEXT,
    "targetAll" BOOLEAN NOT NULL DEFAULT false,
    "createdByAccountId" UUID NOT NULL,
    "publishedByAccountId" UUID,
    "withdrawnByAccountId" UUID,
    "publishedAt" TIMESTAMPTZ(6),
    "displayUntil" TIMESTAMPTZ(6),
    "withdrawnAt" TIMESTAMPTZ(6),
    "previousAnnouncementId" UUID,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "Announcement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AnnouncementRoleTarget" (
    "announcementId" UUID NOT NULL,
    "role" "AccountRole" NOT NULL,

    CONSTRAINT "AnnouncementRoleTarget_pkey" PRIMARY KEY ("announcementId","role")
);

-- CreateTable
CREATE TABLE "AnnouncementFacultyTarget" (
    "announcementId" UUID NOT NULL,
    "facultyId" UUID NOT NULL,

    CONSTRAINT "AnnouncementFacultyTarget_pkey" PRIMARY KEY ("announcementId","facultyId")
);

-- CreateTable
CREATE TABLE "AnnouncementMajorTarget" (
    "announcementId" UUID NOT NULL,
    "majorId" UUID NOT NULL,

    CONSTRAINT "AnnouncementMajorTarget_pkey" PRIMARY KEY ("announcementId","majorId")
);

-- CreateIndex
CREATE UNIQUE INDEX "Announcement_previousAnnouncementId_key" ON "Announcement"("previousAnnouncementId");

-- CreateIndex
CREATE INDEX "Announcement_status_publishedAt_id_idx" ON "Announcement"("status", "publishedAt", "id");

-- CreateIndex
CREATE INDEX "Announcement_status_displayUntil_idx" ON "Announcement"("status", "displayUntil");

-- CreateIndex
CREATE INDEX "Announcement_createdByAccountId_idx" ON "Announcement"("createdByAccountId");

-- CreateIndex
CREATE INDEX "AnnouncementRoleTarget_role_announcementId_idx" ON "AnnouncementRoleTarget"("role", "announcementId");

-- CreateIndex
CREATE INDEX "AnnouncementFacultyTarget_facultyId_announcementId_idx" ON "AnnouncementFacultyTarget"("facultyId", "announcementId");

-- CreateIndex
CREATE INDEX "AnnouncementMajorTarget_majorId_announcementId_idx" ON "AnnouncementMajorTarget"("majorId", "announcementId");

-- AddForeignKey
ALTER TABLE "Announcement" ADD CONSTRAINT "Announcement_createdByAccountId_fkey" FOREIGN KEY ("createdByAccountId") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Announcement" ADD CONSTRAINT "Announcement_publishedByAccountId_fkey" FOREIGN KEY ("publishedByAccountId") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Announcement" ADD CONSTRAINT "Announcement_withdrawnByAccountId_fkey" FOREIGN KEY ("withdrawnByAccountId") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Announcement" ADD CONSTRAINT "Announcement_previousAnnouncementId_fkey" FOREIGN KEY ("previousAnnouncementId") REFERENCES "Announcement"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AnnouncementRoleTarget" ADD CONSTRAINT "AnnouncementRoleTarget_announcementId_fkey" FOREIGN KEY ("announcementId") REFERENCES "Announcement"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AnnouncementFacultyTarget" ADD CONSTRAINT "AnnouncementFacultyTarget_announcementId_fkey" FOREIGN KEY ("announcementId") REFERENCES "Announcement"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AnnouncementFacultyTarget" ADD CONSTRAINT "AnnouncementFacultyTarget_facultyId_fkey" FOREIGN KEY ("facultyId") REFERENCES "Faculty"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AnnouncementMajorTarget" ADD CONSTRAINT "AnnouncementMajorTarget_announcementId_fkey" FOREIGN KEY ("announcementId") REFERENCES "Announcement"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AnnouncementMajorTarget" ADD CONSTRAINT "AnnouncementMajorTarget_majorId_fkey" FOREIGN KEY ("majorId") REFERENCES "Major"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
