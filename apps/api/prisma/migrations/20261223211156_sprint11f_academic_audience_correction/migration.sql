-- Remove obsolete announcement role-based audience targeting.
-- Academic faculty and major targeting remain unchanged.
-- AnnouncementRoleTarget was verified to contain zero records.

-- DropForeignKey
ALTER TABLE "AnnouncementRoleTarget"
DROP CONSTRAINT "AnnouncementRoleTarget_announcementId_fkey";

-- DropTable
DROP TABLE "AnnouncementRoleTarget";