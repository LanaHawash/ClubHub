BEGIN;

-- Sprint 9: Snapshot-independent payment attempt uniqueness.

-- 1. Add event registration identity to payment attempts.

ALTER TABLE "PaymentAttempt"
ADD COLUMN "eventRegistrationId" UUID,
ADD COLUMN "eventRegistrationGeneration" INTEGER;


-- 2. Backfill exclusively from existing parent payments.
-- Membership payment attempts retain NULL values.

UPDATE "PaymentAttempt" pa
SET
    "eventRegistrationId" = p."eventRegistrationId",
    "eventRegistrationGeneration" = p."eventRegistrationGeneration"
FROM "Payment" p
WHERE p."id" = pa."paymentId"
AND p."eventRegistrationId" IS NOT NULL;


-- 3. Require both event identity fields together.

ALTER TABLE "PaymentAttempt"
ADD CONSTRAINT s9_attempt_event_generation_check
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


-- 4. Membership attempts cannot contain event invalidation data.

ALTER TABLE "PaymentAttempt"
ADD CONSTRAINT s9_attempt_event_only_invalidation
CHECK (
    "eventInvalidatedAt" IS NULL
    OR "eventRegistrationId" IS NOT NULL
);


-- 5. Enforce one unresolved attempt per registration generation
-- using a native partial unique index.

CREATE UNIQUE INDEX s9_one_unresolved_attempt_per_event_generation
ON "PaymentAttempt" (
    "eventRegistrationId",
    "eventRegistrationGeneration"
)
WHERE
    "eventRegistrationId" IS NOT NULL
    AND "status" IN (
        'INITIATED',
        'PROCESSING',
        'UNKNOWN'
    );


-- 6. Remove the snapshot-dependent trigger.
-- The original migration remains unchanged.

DROP TRIGGER s9_event_payment_attempt_protection
ON "PaymentAttempt";


-- 7. Replace its function with identity synchronization.

CREATE OR REPLACE FUNCTION s9_protect_event_payment_attempt()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    registration_id UUID;
    registration_generation INTEGER;
BEGIN
    -- An attempt must remain associated with its original payment.
    IF TG_OP = 'UPDATE' THEN
        IF NEW."paymentId" IS DISTINCT FROM OLD."paymentId" THEN
            RAISE EXCEPTION
                'Payment attempt parent payment cannot be changed'
                USING ERRCODE = '23514';
        END IF;
    END IF;

    -- Obtain the authoritative identity from the parent payment.
    SELECT
        p."eventRegistrationId",
        p."eventRegistrationGeneration"
    INTO
        registration_id,
        registration_generation
    FROM "Payment" p
    WHERE p."id" = NEW."paymentId";

    IF NOT FOUND THEN
        RAISE EXCEPTION
            'Parent payment does not exist'
            USING ERRCODE = '23503';
    END IF;

    -- Always synchronize these values with the parent payment.
    NEW."eventRegistrationId" := registration_id;

    NEW."eventRegistrationGeneration" :=
        registration_generation;

    RETURN NEW;
END;
$$;


-- 8. Install the replacement trigger.

CREATE TRIGGER s9_event_payment_attempt_protection
BEFORE INSERT OR UPDATE
ON "PaymentAttempt"
FOR EACH ROW
EXECUTE FUNCTION s9_protect_event_payment_attempt();

COMMIT;