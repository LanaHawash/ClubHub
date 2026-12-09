-- Preserve original payment-attempt chronology.
-- Store revised event payment entitlement separately.

ALTER TABLE "PaymentAttempt"
ADD COLUMN "eventEffectiveDeadlineAt" TIMESTAMPTZ(6),
ADD COLUMN "eventEffectiveGraceEndsAt" TIMESTAMPTZ(6);

ALTER TABLE "PaymentAttempt"
ADD CONSTRAINT "s9_event_attempt_effective_deadline_check"
CHECK (
    (
        "eventEffectiveDeadlineAt" IS NULL
        AND "eventEffectiveGraceEndsAt" IS NULL
    )
    OR
    (
        "eventRegistrationId" IS NOT NULL
        AND "eventRegistrationGeneration" IS NOT NULL

        AND "eventEffectiveDeadlineAt" IS NOT NULL
        AND "eventEffectiveGraceEndsAt" IS NOT NULL

        AND "eventEffectiveDeadlineAt" <= "nominalDeadlineAt"

        AND "eventEffectiveGraceEndsAt" <= "processingGraceEndsAt"

        AND "eventEffectiveGraceEndsAt" >= "eventEffectiveDeadlineAt"

        AND "eventEffectiveGraceEndsAt" <=
            "eventEffectiveDeadlineAt" + INTERVAL '30 minutes'
    )
);