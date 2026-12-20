-- Preserve the finalized attendance participant set.
ALTER TABLE "Event"
ADD COLUMN "attendanceFinalizationSnapshot" JSONB;
