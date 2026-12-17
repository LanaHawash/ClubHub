-- Sprint 10: Editable event certificate configuration

ALTER TABLE "Event"
ADD COLUMN "certificateConfiguration" JSONB;
