BEGIN;

ALTER TABLE "EventRefund"
ADD COLUMN "currentOperationId" VARCHAR(255);

CREATE UNIQUE INDEX "EventRefund_currentOperationId_key"
ON "EventRefund" ("currentOperationId");

COMMIT;