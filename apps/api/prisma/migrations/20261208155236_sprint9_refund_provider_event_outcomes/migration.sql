BEGIN;

ALTER TABLE "PaymentProviderEvent"
    DROP CONSTRAINT "s6_provider_event_outcome_check";

ALTER TABLE "PaymentProviderEvent"
    ADD CONSTRAINT "s6_provider_event_outcome_check"
    CHECK (
        "outcome" IN (
            'SUCCEEDED',
            'FAILED',
            'UNKNOWN',
            'REFUND_INITIATED',
            'REFUND_SUCCEEDED',
            'REFUND_FAILED',
            'REFUND_UNKNOWN'
        )
    );

COMMIT;