# Sprint 9D — Event Payments and Expiration

## 1. Implementation Status

Core implementation completed.
Final acceptance items remain documented below.

## 2. Implemented Functionality

- Cash payment selection and confirmation.
- Online payment initiation using the simulated provider.
- Verified provider callback dispatch.
- Frozen registration pricing and currency validation.
- Payment ownership and administrator authorization.
- Payment history across registration generations.
- Payment deadline expiration.
- Online processing grace period.
- Permanent capacity-based attempt invalidation.
- Concurrent final-seat protection.
- Duplicate callback protection.
- Late capture refund obligation creation.
- Refund-aware cash collection and confirmation.
- Automatic simulated payment completion.
- Automatic simulation shutdown protection.
- Bounded transaction retries.
- Lazy expiration reconciliation.

## 3. Regression Verification

Previously confirmed full backend regression:
- Test suites: 43 passed.
- Tests: 1162 passed.
- Failed tests: 0.

Additional tests were subsequently implemented and executed.
The final exact Jest count requires confirmation from the
terminal summary.

Final lint verification:
- Warnings: 94.
- Errors: 0.
- Increase from Sprint 9C baseline: 0.

## 4. Database Changes

No new Prisma migrations introduced during Sprint 9D.

The implementation uses the event lifecycle schema
introduced during Sprint 9B.

## 5. Architectural Decisions

- Event and membership payment targets remain separate.
- Verified provider callbacks remain the authoritative
  mechanism for simulated online payment confirmation.
- Paid registrations consume capacity only after confirmation.
- Existing payment quotes remain frozen.
- Automatic simulation is restricted to authorized
  development configuration.
- Expiration logic can execute within an existing locked
  event transaction.
- Late captures cannot restore terminated registrations.

## 6. Outstanding Acceptance Items

D-01: Physical cash receipt reconciliation when capacity
changes between collection and confirmation.

D-02: Complete transaction lock-order compliance across
event lifecycle operations.

D-03: Global timeout scheduler coverage for membership
and event payment targets together.

D-04: Authenticated HTTP verification of successful primary
administrator cash confirmation and unauthorized confirmation
against an actual payment.

D-05: Complete HTTP initiation-to-automatic-confirmation
workflow verification.

D-06: Durable financial settlement reconciliation before
introducing a real payment gateway.

D-07: Existing online attempt treatment following approved
material deadline revisions, to be integrated with Sprint 9F.

These items are not considered fully verified.
They remain open for subsequent implementation and final
backend acceptance.

## 7. Next Milestone

Sprint 9E — Withdrawals and Refunds.