
-- CreateEnum
CREATE TYPE "EventPaymentInvalidationReason" AS ENUM ('CAPACITY_FILLED', 'EVENT_CANCELLED', 'REGISTRATION_TERMINATED');

-- CreateEnum
CREATE TYPE "EventParticipationType" AS ENUM ('ATTENDEE', 'ORGANIZER');

-- CreateEnum
CREATE TYPE "EventRegistrationTier" AS ENUM ('MEMBER', 'NON_MEMBER', 'ORGANIZER');

-- CreateEnum
CREATE TYPE "EventRegistrationEndReason" AS ENUM ('PAYMENT_DEADLINE_EXPIRED', 'STUDENT_CANCELLED', 'CAPACITY_FILLED', 'EVENT_CANCELLED', 'ORGANIZER_REVOKED', 'VOLUNTARY_WITHDRAWAL', 'MATERIAL_CHANGE_WITHDRAWAL');

-- CreateEnum
CREATE TYPE "EventRegistrationHistoryKind" AS ENUM ('CREATED', 'CONFIRMED', 'EXPIRED', 'CANCELLED', 'CONVERTED', 'REVOKED');

-- CreateEnum
CREATE TYPE "EventWithdrawalKind" AS ENUM ('VOLUNTARY', 'MATERIAL_CHANGE');

-- CreateEnum
CREATE TYPE "EventWithdrawalStatus" AS ENUM ('REQUESTED', 'APPROVED', 'DECLINED', 'EXPIRED', 'COMPLETED', 'SUPERSEDED');

-- CreateEnum
CREATE TYPE "EventRefundReason" AS ENUM ('VOLUNTARY', 'EVENT_CANCELLED', 'CAPACITY', 'ORGANIZER_CONVERSION', 'MATERIAL_CHANGE', 'LATE_CAPTURE');

-- CreateEnum
CREATE TYPE "EventRefundStatus" AS ENUM ('REQUIRED', 'PROCESSING', 'COMPLETED', 'FAILED');

-- CreateEnum
CREATE TYPE "EventRevisionState" AS ENUM ('DRAFT', 'AWAITING_COLLABORATORS', 'PENDING_APPROVAL', 'REJECTED', 'APPLIED', 'SUPERSEDED');

-- CreateEnum
CREATE TYPE "EventRevisionCollaboratorStatus" AS ENUM ('PENDING', 'ACCEPTED', 'DECLINED');

-- CreateEnum
CREATE TYPE "EventCancellationRequestKind" AS ENUM ('RECOMMENDATION', 'FORMAL');

-- CreateEnum
CREATE TYPE "EventCancellationRequestStatus" AS ENUM ('REQUESTED', 'FORWARDED', 'DECLINED', 'APPROVED', 'SUPERSEDED');

-- CreateEnum
CREATE TYPE "EventInvitationKind" AS ENUM ('QR', 'ONLINE');

-- AlterEnum
ALTER TYPE "EventRegistrationStatus" ADD VALUE 'EXPIRED';

-- AlterTable
ALTER TABLE "Event" ADD COLUMN     "cancellationReason" TEXT,
ADD COLUMN     "cancelledAt" TIMESTAMPTZ(6),
ADD COLUMN     "cancelledByAccountId" UUID,
ADD COLUMN     "expensesFiledAt" TIMESTAMPTZ(6),
ADD COLUMN     "expensesFiledByAccountId" UUID,
ADD COLUMN     "registrationFrozenAt" TIMESTAMPTZ(6);

-- AlterTable
ALTER TABLE "EventApproval" ADD COLUMN     "eventRevisionId" UUID;

-- AlterTable
ALTER TABLE "EventRegistration" ADD COLUMN     "cancelledAt" TIMESTAMPTZ(6),
ADD COLUMN     "confirmedAt" TIMESTAMPTZ(6),
ADD COLUMN     "currency" CHAR(3) NOT NULL DEFAULT 'ILS',
ADD COLUMN     "eligibilitySnapshot" JSONB,
ADD COLUMN     "endReason" "EventRegistrationEndReason",
ADD COLUMN     "generation" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "organizerClubIds" JSONB,
ADD COLUMN     "participationType" "EventParticipationType" NOT NULL DEFAULT 'ATTENDEE',
ADD COLUMN     "paymentDeadlineAt" TIMESTAMPTZ(6),
ADD COLUMN     "quotedTier" "EventRegistrationTier",
ADD COLUMN     "registeredRevision" INTEGER,
ALTER COLUMN "status" DROP DEFAULT;



-- AlterTable
ALTER TABLE "Payment" ADD COLUMN     "eventRegistrationGeneration" INTEGER;

-- AlterTable
ALTER TABLE "PaymentAttempt" ADD COLUMN     "eventInvalidatedAt" TIMESTAMPTZ(6),
ADD COLUMN     "eventInvalidationReason" "EventPaymentInvalidationReason";


-- CreateTable
CREATE TABLE "EventRegistrationHistory" (
    "id" UUID NOT NULL,
    "registrationId" UUID NOT NULL,
    "generation" INTEGER NOT NULL,
    "kind" "EventRegistrationHistoryKind" NOT NULL,
    "revision" INTEGER NOT NULL,
    "snapshot" JSONB NOT NULL,
    "reason" TEXT,
    "actorId" UUID,
    "transitionKey" VARCHAR(255) NOT NULL,
    "occurredAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EventRegistrationHistory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EventWithdrawalRequest" (
    "id" UUID NOT NULL,
    "registrationId" UUID NOT NULL,
    "generation" INTEGER NOT NULL,
    "requestedById" UUID NOT NULL,
    "reason" TEXT,
    "kind" "EventWithdrawalKind" NOT NULL,
    "status" "EventWithdrawalStatus" NOT NULL DEFAULT 'REQUESTED',
    "requestedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deadlineAt" TIMESTAMPTZ(6) NOT NULL,
    "decidedAt" TIMESTAMPTZ(6),
    "decidedById" UUID,
    "decisionNote" TEXT,
    "completedAt" TIMESTAMPTZ(6),
    "revisionId" UUID,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "EventWithdrawalRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EventRefund" (
    "id" UUID NOT NULL,
    "paymentId" UUID NOT NULL,
    "registrationId" UUID NOT NULL,
    "generation" INTEGER NOT NULL,
    "withdrawalRequestId" UUID,
    "reason" "EventRefundReason" NOT NULL,
    "amount" DECIMAL(10,2) NOT NULL,
    "currency" CHAR(3) NOT NULL DEFAULT 'ILS',
    "method" "PaymentMethod" NOT NULL,
    "status" "EventRefundStatus" NOT NULL DEFAULT 'REQUIRED',
    "providerRefundRef" VARCHAR(255),
    "idempotencyKey" VARCHAR(255) NOT NULL,
    "requestedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMPTZ(6),
    "completedById" UUID,
    "lastErrorSafe" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "EventRefund_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EventRevision" (
    "id" UUID NOT NULL,
    "eventId" UUID NOT NULL,
    "baseRevision" INTEGER NOT NULL,
    "proposedRevision" INTEGER NOT NULL,
    "round" INTEGER NOT NULL,
    "snapshot" JSONB NOT NULL,
    "state" "EventRevisionState" NOT NULL DEFAULT 'DRAFT',
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "submittedAt" TIMESTAMPTZ(6),
    "resolvedAt" TIMESTAMPTZ(6),
    "note" TEXT,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "EventRevision_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EventRevisionCollaborator" (
    "id" UUID NOT NULL,
    "revisionId" UUID NOT NULL,
    "clubId" UUID NOT NULL,
    "status" "EventRevisionCollaboratorStatus" NOT NULL DEFAULT 'PENDING',
    "acceptedById" UUID,
    "decidedAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "EventRevisionCollaborator_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EventCancellationRequest" (
    "id" UUID NOT NULL,
    "eventId" UUID NOT NULL,
    "requesterAccountId" UUID NOT NULL,
    "requesterClubId" UUID,
    "kind" "EventCancellationRequestKind" NOT NULL,
    "reason" TEXT NOT NULL,
    "status" "EventCancellationRequestStatus" NOT NULL DEFAULT 'REQUESTED',
    "organizerDecisionById" UUID,
    "organizerDecisionAt" TIMESTAMPTZ(6),
    "deanshipDecisionById" UUID,
    "deanshipDecisionAt" TIMESTAMPTZ(6),
    "decisionNote" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "EventCancellationRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EventExpense" (
    "id" UUID NOT NULL,
    "eventId" UUID NOT NULL,
    "label" VARCHAR(255) NOT NULL,
    "amount" DECIMAL(10,2) NOT NULL,
    "currency" CHAR(3) NOT NULL DEFAULT 'ILS',
    "createdById" UUID NOT NULL,
    "updatedById" UUID,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "removedAt" TIMESTAMPTZ(6),

    CONSTRAINT "EventExpense_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EventInvitation" (
    "id" UUID NOT NULL,
    "eventId" UUID NOT NULL,
    "registrationId" UUID NOT NULL,
    "generation" INTEGER NOT NULL,
    "kind" "EventInvitationKind" NOT NULL,
    "opaqueToken" TEXT,
    "tokenDigest" VARCHAR(255),
    "shortCode" VARCHAR(255),
    "revision" INTEGER NOT NULL,
    "issuedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revokedAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "EventInvitation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EventNotification" (
    "id" UUID NOT NULL,
    "recipientAccountId" UUID NOT NULL,
    "eventId" UUID,
    "kind" VARCHAR(100) NOT NULL,
    "title" VARCHAR(255) NOT NULL,
    "body" TEXT NOT NULL,
    "targetReference" VARCHAR(255),
    "dedupKey" VARCHAR(255) NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "readAt" TIMESTAMPTZ(6),

    CONSTRAINT "EventNotification_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "EventRegistrationHistory_transitionKey_key" ON "EventRegistrationHistory"("transitionKey");

-- CreateIndex
CREATE INDEX "EventRegistrationHistory_registrationId_generation_occurred_idx" ON "EventRegistrationHistory"("registrationId", "generation", "occurredAt");

-- CreateIndex
CREATE INDEX "EventRegistrationHistory_actorId_idx" ON "EventRegistrationHistory"("actorId");

-- CreateIndex
CREATE INDEX "EventWithdrawalRequest_registrationId_generation_status_idx" ON "EventWithdrawalRequest"("registrationId", "generation", "status");

-- CreateIndex
CREATE INDEX "EventWithdrawalRequest_status_deadlineAt_idx" ON "EventWithdrawalRequest"("status", "deadlineAt");

-- CreateIndex
CREATE INDEX "EventWithdrawalRequest_requestedById_idx" ON "EventWithdrawalRequest"("requestedById");

-- CreateIndex
CREATE INDEX "EventWithdrawalRequest_decidedById_idx" ON "EventWithdrawalRequest"("decidedById");

-- CreateIndex
CREATE INDEX "EventWithdrawalRequest_revisionId_idx" ON "EventWithdrawalRequest"("revisionId");

-- CreateIndex
CREATE UNIQUE INDEX "EventRefund_paymentId_key" ON "EventRefund"("paymentId");

-- CreateIndex
CREATE UNIQUE INDEX "EventRefund_idempotencyKey_key" ON "EventRefund"("idempotencyKey");

-- CreateIndex
CREATE INDEX "EventRefund_registrationId_generation_idx" ON "EventRefund"("registrationId", "generation");

-- CreateIndex
CREATE INDEX "EventRefund_status_requestedAt_idx" ON "EventRefund"("status", "requestedAt");

-- CreateIndex
CREATE INDEX "EventRefund_withdrawalRequestId_idx" ON "EventRefund"("withdrawalRequestId");

-- CreateIndex
CREATE INDEX "EventRefund_completedById_idx" ON "EventRefund"("completedById");

-- CreateIndex
CREATE INDEX "EventRevision_eventId_state_idx" ON "EventRevision"("eventId", "state");

-- CreateIndex
CREATE INDEX "EventRevision_state_submittedAt_idx" ON "EventRevision"("state", "submittedAt");

-- CreateIndex
CREATE INDEX "EventRevision_createdById_idx" ON "EventRevision"("createdById");

-- CreateIndex
CREATE UNIQUE INDEX "EventRevision_eventId_proposedRevision_key" ON "EventRevision"("eventId", "proposedRevision");

-- CreateIndex
CREATE INDEX "EventRevisionCollaborator_clubId_status_idx" ON "EventRevisionCollaborator"("clubId", "status");

-- CreateIndex
CREATE INDEX "EventRevisionCollaborator_acceptedById_idx" ON "EventRevisionCollaborator"("acceptedById");

-- CreateIndex
CREATE UNIQUE INDEX "EventRevisionCollaborator_revisionId_clubId_key" ON "EventRevisionCollaborator"("revisionId", "clubId");

-- CreateIndex
CREATE INDEX "EventCancellationRequest_eventId_kind_status_idx" ON "EventCancellationRequest"("eventId", "kind", "status");

-- CreateIndex
CREATE INDEX "EventCancellationRequest_status_createdAt_idx" ON "EventCancellationRequest"("status", "createdAt");

-- CreateIndex
CREATE INDEX "EventCancellationRequest_requesterAccountId_idx" ON "EventCancellationRequest"("requesterAccountId");

-- CreateIndex
CREATE INDEX "EventCancellationRequest_requesterClubId_idx" ON "EventCancellationRequest"("requesterClubId");

-- CreateIndex
CREATE INDEX "EventCancellationRequest_organizerDecisionById_idx" ON "EventCancellationRequest"("organizerDecisionById");

-- CreateIndex
CREATE INDEX "EventCancellationRequest_deanshipDecisionById_idx" ON "EventCancellationRequest"("deanshipDecisionById");

-- CreateIndex
CREATE INDEX "EventExpense_eventId_removedAt_idx" ON "EventExpense"("eventId", "removedAt");

-- CreateIndex
CREATE INDEX "EventExpense_createdById_idx" ON "EventExpense"("createdById");

-- CreateIndex
CREATE INDEX "EventExpense_updatedById_idx" ON "EventExpense"("updatedById");

-- CreateIndex
CREATE UNIQUE INDEX "EventInvitation_tokenDigest_key" ON "EventInvitation"("tokenDigest");

-- CreateIndex
CREATE INDEX "EventInvitation_registrationId_generation_revokedAt_idx" ON "EventInvitation"("registrationId", "generation", "revokedAt");

-- CreateIndex
CREATE INDEX "EventInvitation_eventId_revokedAt_idx" ON "EventInvitation"("eventId", "revokedAt");

-- CreateIndex
CREATE UNIQUE INDEX "EventInvitation_eventId_shortCode_key" ON "EventInvitation"("eventId", "shortCode");

-- CreateIndex
CREATE UNIQUE INDEX "EventNotification_dedupKey_key" ON "EventNotification"("dedupKey");

-- CreateIndex
CREATE INDEX "EventNotification_recipientAccountId_readAt_createdAt_idx" ON "EventNotification"("recipientAccountId", "readAt", "createdAt");

-- CreateIndex
CREATE INDEX "EventNotification_eventId_idx" ON "EventNotification"("eventId");

-- CreateIndex
CREATE INDEX "EventApproval_eventRevisionId_idx" ON "EventApproval"("eventRevisionId");

-- AddForeignKey
ALTER TABLE "Event" ADD CONSTRAINT "Event_cancelledByAccountId_fkey" FOREIGN KEY ("cancelledByAccountId") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Event" ADD CONSTRAINT "Event_expensesFiledByAccountId_fkey" FOREIGN KEY ("expensesFiledByAccountId") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventApproval" ADD CONSTRAINT "EventApproval_eventRevisionId_fkey" FOREIGN KEY ("eventRevisionId") REFERENCES "EventRevision"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventRegistrationHistory" ADD CONSTRAINT "EventRegistrationHistory_registrationId_fkey" FOREIGN KEY ("registrationId") REFERENCES "EventRegistration"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventRegistrationHistory" ADD CONSTRAINT "EventRegistrationHistory_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventWithdrawalRequest" ADD CONSTRAINT "EventWithdrawalRequest_registrationId_fkey" FOREIGN KEY ("registrationId") REFERENCES "EventRegistration"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventWithdrawalRequest" ADD CONSTRAINT "EventWithdrawalRequest_requestedById_fkey" FOREIGN KEY ("requestedById") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventWithdrawalRequest" ADD CONSTRAINT "EventWithdrawalRequest_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventWithdrawalRequest" ADD CONSTRAINT "EventWithdrawalRequest_revisionId_fkey" FOREIGN KEY ("revisionId") REFERENCES "EventRevision"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventRefund" ADD CONSTRAINT "EventRefund_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "Payment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventRefund" ADD CONSTRAINT "EventRefund_registrationId_fkey" FOREIGN KEY ("registrationId") REFERENCES "EventRegistration"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventRefund" ADD CONSTRAINT "EventRefund_withdrawalRequestId_fkey" FOREIGN KEY ("withdrawalRequestId") REFERENCES "EventWithdrawalRequest"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventRefund" ADD CONSTRAINT "EventRefund_completedById_fkey" FOREIGN KEY ("completedById") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventRevision" ADD CONSTRAINT "EventRevision_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventRevision" ADD CONSTRAINT "EventRevision_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventRevisionCollaborator" ADD CONSTRAINT "EventRevisionCollaborator_revisionId_fkey" FOREIGN KEY ("revisionId") REFERENCES "EventRevision"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventRevisionCollaborator" ADD CONSTRAINT "EventRevisionCollaborator_clubId_fkey" FOREIGN KEY ("clubId") REFERENCES "Club"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventRevisionCollaborator" ADD CONSTRAINT "EventRevisionCollaborator_acceptedById_fkey" FOREIGN KEY ("acceptedById") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventCancellationRequest" ADD CONSTRAINT "EventCancellationRequest_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventCancellationRequest" ADD CONSTRAINT "EventCancellationRequest_requesterAccountId_fkey" FOREIGN KEY ("requesterAccountId") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventCancellationRequest" ADD CONSTRAINT "EventCancellationRequest_requesterClubId_fkey" FOREIGN KEY ("requesterClubId") REFERENCES "Club"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventCancellationRequest" ADD CONSTRAINT "EventCancellationRequest_organizerDecisionById_fkey" FOREIGN KEY ("organizerDecisionById") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventCancellationRequest" ADD CONSTRAINT "EventCancellationRequest_deanshipDecisionById_fkey" FOREIGN KEY ("deanshipDecisionById") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventExpense" ADD CONSTRAINT "EventExpense_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventExpense" ADD CONSTRAINT "EventExpense_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventExpense" ADD CONSTRAINT "EventExpense_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventInvitation" ADD CONSTRAINT "EventInvitation_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventInvitation" ADD CONSTRAINT "EventInvitation_registrationId_fkey" FOREIGN KEY ("registrationId") REFERENCES "EventRegistration"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventNotification" ADD CONSTRAINT "EventNotification_recipientAccountId_fkey" FOREIGN KEY ("recipientAccountId") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventNotification" ADD CONSTRAINT "EventNotification_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ============================================================
-- Sprint 9: Event lifecycle CHECK constraints
-- ============================================================

-- Registration amounts must not be negative.
ALTER TABLE "EventRegistration"
ADD CONSTRAINT "s9_registration_amount_nonnegative"
CHECK ("amountDue" >= 0);

-- Organizers must register free of charge.
ALTER TABLE "EventRegistration"
ADD CONSTRAINT "s9_organizer_amount_zero"
CHECK (
    "participationType" <> 'ORGANIZER'
    OR "amountDue" = 0
);

-- Registration generations start at 1.
ALTER TABLE "EventRegistration"
ADD CONSTRAINT "s9_registration_generation_positive"
CHECK ("generation" >= 1);

-- Event registration currency must be ILS.
ALTER TABLE "EventRegistration"
ADD CONSTRAINT "s9_registration_currency_ils"
CHECK ("currency" = 'ILS');

-- Event currency must be ILS.
ALTER TABLE "Event"
ADD CONSTRAINT "s9_event_currency_ils"
CHECK ("currency" = 'ILS');

-- Refund amounts must be positive.
ALTER TABLE "EventRefund"
ADD CONSTRAINT "s9_refund_amount_positive"
CHECK ("amount" > 0);

-- Refund currency must be ILS.
ALTER TABLE "EventRefund"
ADD CONSTRAINT "s9_refund_currency_ils"
CHECK ("currency" = 'ILS');

-- Expense amounts must be positive.
ALTER TABLE "EventExpense"
ADD CONSTRAINT "s9_expense_amount_positive"
CHECK ("amount" > 0);

-- Expense currency must be ILS.
ALTER TABLE "EventExpense"
ADD CONSTRAINT "s9_expense_currency_ils"
CHECK ("currency" = 'ILS');

-- Event payments require a valid registration generation.
-- Membership payments must not have an event generation.
ALTER TABLE "Payment"
ADD CONSTRAINT "s9_payment_event_generation_check"
CHECK (
    (
        "eventRegistrationId" IS NULL
        AND "eventRegistrationGeneration" IS NULL
    )
    OR
    (
        "eventRegistrationId" IS NOT NULL
        AND "eventRegistrationGeneration" IS NOT NULL
        AND "eventRegistrationGeneration" >= 1
    )
);

-- Event payment invalidation information must be complete.
ALTER TABLE "PaymentAttempt"
ADD CONSTRAINT "s9_attempt_invalidation_check"
CHECK (
    (
        "eventInvalidatedAt" IS NULL
        AND "eventInvalidationReason" IS NULL
    )
    OR
    (
        "eventInvalidatedAt" IS NOT NULL
        AND "eventInvalidationReason" IS NOT NULL
    )
);


-- ============================================================
-- Sprint 9: Event lifecycle partial unique indexes
-- ============================================================

-- Only one live withdrawal request per registration generation.
CREATE UNIQUE INDEX "s9_one_live_withdrawal_per_generation"
ON "EventWithdrawalRequest" ("registrationId", "generation")
WHERE "status" IN (
    'REQUESTED',
    'APPROVED'
);

-- Only one active revision proposal per event.
CREATE UNIQUE INDEX "s9_one_active_revision_per_event"
ON "EventRevision" ("eventId")
WHERE "state" IN (
    'DRAFT',
    'AWAITING_COLLABORATORS',
    'PENDING_APPROVAL'
);

-- Only one active invitation per registration generation.
CREATE UNIQUE INDEX "s9_one_active_invitation_per_generation"
ON "EventInvitation" ("registrationId", "generation")
WHERE "revokedAt" IS NULL;

-- Prevent duplicate active formal cancellation requests.
CREATE UNIQUE INDEX "s9_one_active_formal_cancellation"
ON "EventCancellationRequest" ("eventId")
WHERE "kind" = 'FORMAL'
AND "status" IN (
    'REQUESTED',
    'FORWARDED'
);


-- ============================================================
-- Sprint 9: Event payment generation uniqueness
-- ============================================================

-- Only one live logical payment per event registration generation.
CREATE UNIQUE INDEX "s9_one_live_event_payment_per_generation"
ON "Payment" (
    "eventRegistrationId",
    "eventRegistrationGeneration"
)
WHERE "eventRegistrationId" IS NOT NULL
AND "status" IN (
    'AWAITING_CASH',
    'PROCESSING'
);

-- Only one confirmed payment per event registration generation.
CREATE UNIQUE INDEX "s9_one_confirmed_event_payment_per_generation"
ON "Payment" (
    "eventRegistrationId",
    "eventRegistrationGeneration"
)
WHERE "eventRegistrationId" IS NOT NULL
AND "status" = 'CONFIRMED';

-- ============================================================
-- Sprint 9: Event payment attempt generation protection
-- ============================================================

CREATE FUNCTION s9_protect_event_payment_attempt()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    registration_id UUID;
    registration_generation INTEGER;
BEGIN
    -- Only unresolved attempts require this protection.
    IF NEW."status" NOT IN (
        'INITIATED',
        'PROCESSING',
        'UNKNOWN'
    ) THEN
        RETURN NEW;
    END IF;

    -- Find the associated event registration generation.
    SELECT
        p."eventRegistrationId",
        p."eventRegistrationGeneration"
    INTO
        registration_id,
        registration_generation
    FROM "Payment" p
    WHERE p."id" = NEW."paymentId";

    -- Membership payment attempts remain unchanged.
    IF registration_id IS NULL THEN
        RETURN NEW;
    END IF;

    -- Serialize competing attempts for the same registration.
    PERFORM 1
    FROM "EventRegistration"
    WHERE "id" = registration_id
    FOR UPDATE;

    -- Reject another unresolved attempt for this generation.
    IF EXISTS (
        SELECT 1
        FROM "PaymentAttempt" pa
        JOIN "Payment" p
            ON p."id" = pa."paymentId"
        WHERE p."eventRegistrationId" = registration_id
          AND p."eventRegistrationGeneration" = registration_generation
          AND pa."status" IN (
              'INITIATED',
              'PROCESSING',
              'UNKNOWN'
          )
          AND pa."id" <> NEW."id"
    ) THEN
        RAISE EXCEPTION
            'An unresolved payment attempt already exists for this event registration generation'
            USING ERRCODE = '23505';
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER s9_event_payment_attempt_protection
BEFORE INSERT OR UPDATE OF "status", "paymentId"
ON "PaymentAttempt"
FOR EACH ROW
EXECUTE FUNCTION s9_protect_event_payment_attempt();

-- ============================================================
-- Sprint 9: Event payment target and organizer protection
-- ============================================================

CREATE FUNCTION s9_protect_event_payment()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    registration_type "EventParticipationType";
    current_generation INTEGER;
BEGIN
    -- Existing event payment targets and generations are immutable.
    IF TG_OP = 'UPDATE' THEN
        IF OLD."eventRegistrationId" IS NOT NULL
           OR NEW."eventRegistrationId" IS NOT NULL THEN

            IF NEW."eventRegistrationId"
                IS DISTINCT FROM OLD."eventRegistrationId"
            OR NEW."eventRegistrationGeneration"
                IS DISTINCT FROM OLD."eventRegistrationGeneration"
            OR NEW."membershipApplicationId"
                IS DISTINCT FROM OLD."membershipApplicationId" THEN

                RAISE EXCEPTION
                    'Event payment target and generation cannot be changed'
                    USING ERRCODE = '23514';
            END IF;
        END IF;

        RETURN NEW;
    END IF;

    -- Membership payments remain unaffected.
    IF NEW."eventRegistrationId" IS NULL THEN
        RETURN NEW;
    END IF;

    -- Lock and inspect the associated registration.
    SELECT
        "participationType",
        "generation"
    INTO
        registration_type,
        current_generation
    FROM "EventRegistration"
    WHERE "id" = NEW."eventRegistrationId"
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION
            'Event registration does not exist'
            USING ERRCODE = '23503';
    END IF;

    -- Organizers must not receive ordinary payments.
    IF registration_type = 'ORGANIZER' THEN
        RAISE EXCEPTION
            'Organizer registrations cannot create ordinary payments'
            USING ERRCODE = '23514';
    END IF;

    -- New payments must belong to the current generation.
    IF NEW."eventRegistrationGeneration"
        IS DISTINCT FROM current_generation THEN

        RAISE EXCEPTION
            'Payment must belong to the current registration generation'
            USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER s9_event_payment_protection
BEFORE INSERT OR UPDATE OF
    "eventRegistrationId",
    "eventRegistrationGeneration",
    "membershipApplicationId"
ON "Payment"
FOR EACH ROW
EXECUTE FUNCTION s9_protect_event_payment();