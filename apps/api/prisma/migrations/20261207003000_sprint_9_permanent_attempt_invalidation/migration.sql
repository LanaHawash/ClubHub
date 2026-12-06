-- Sprint 9: Permanent event payment attempt invalidation.

CREATE FUNCTION s9_protect_attempt_invalidation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    -- Once invalidated, the original invalidation information
    -- must never be cleared or modified.
    IF OLD."eventInvalidatedAt" IS NOT NULL THEN
        IF NEW."eventInvalidatedAt"
            IS DISTINCT FROM OLD."eventInvalidatedAt"
        OR NEW."eventInvalidationReason"
            IS DISTINCT FROM OLD."eventInvalidationReason" THEN

            RAISE EXCEPTION
                'Event payment attempt invalidation is permanent'
                USING ERRCODE = '23514';
        END IF;
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER s9_permanent_attempt_invalidation
BEFORE UPDATE OF
    "eventInvalidatedAt",
    "eventInvalidationReason"
ON "PaymentAttempt"
FOR EACH ROW
EXECUTE FUNCTION s9_protect_attempt_invalidation();