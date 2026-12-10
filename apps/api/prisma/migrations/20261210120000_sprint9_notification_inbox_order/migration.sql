CREATE INDEX "EventNotification_recipientAccountId_createdAt_id_idx"
ON "EventNotification" ("recipientAccountId", "createdAt" DESC, "id" ASC);
