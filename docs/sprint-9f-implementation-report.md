# Sprint 9F — Implementation Report

## 1. Implementation Status

Status: Backend implementation and regression verification complete.

Branch: feature/sprint-9-event-registrations

Baseline commit:
b6278c85b36791a232086af7da85a3420a520a32

## 2. Implemented Functionality

### 2.1 Event Cancellation

- Formal cancellation requests by primary administrators.
- Cancellation recommendations by eligible collaborating
  administrators and supervisors.
- Organizer forwarding and rejection of recommendations.
- Deanship cancellation approval and direct cancellation.
- Atomic cancellation of published events.
- Registration termination and invitation revocation.
- Payment attempt invalidation.
- Full refund obligations for captured payments.
- Preservation of financial and cancellation history.

### 2.2 Minor Published Event Editing

- Authorized changes to title, description and cover image.
- Optimistic concurrency validation.
- Protection against unauthorized field modification.
- Preservation of existing meeting-link behavior.
- Correct authentication and authorization enforcement.

### 2.3 Material Event Revisions

- Separate candidate revisions preserving published event data.
- Candidate creation and editing.
- Collaborating club consent.
- Supervisor and Deanship approval.
- Registration freeze during submitted revision review.
- Candidate withdrawal and rejection.
- Atomic promotion of approved revisions.
- Capacity validation against confirmed attendees.
- Immutable pricing and eligibility terms.
- Revision history preservation.
- Stale reviewer rejection and recovery through withdrawal
  and fresh submission.

### 2.4 Exceptional Material-Change Withdrawals

- Exceptional withdrawal entitlement for eligible students
  registered before an applied material revision.
- Immediate cancellation of eligible free registrations.
- Full refund obligations for eligible paid registrations.
- Seat retention until paid refund completion.
- Cash and simulated online refund settlement.
- Protection against duplicate financial obligations.
- Organizer-conversion handling.
- Refund evidence and generation validation.

### 2.5 Revised Payment Terms

- Existing registration deadlines cannot be extended.
- Earlier revisions shorten applicable deadlines.
- Original payment attempt chronology remains unchanged.
- Separate effective nominal and grace deadlines.
- Subsequent revisions cannot restore removed payment time.
- Consistent deadline enforcement during payment initiation,
  provider callbacks and expiration.
- Late successful captures create refund obligations.
- Permanent capacity-related attempt invalidation.
- Membership payment behavior remains unaffected.

### 2.6 Club Archive Protection

Club archival is blocked when qualifying upcoming published
events or submitted material revisions involve the club.

Rejected archive operations preserve existing membership
applications and board nominations.

Concurrent archival and event publication scenarios were
verified using real database transactions.

## 3. Database Changes

### Migration 32

Cancellation decision notes.

Adds cancellation workflow decision evidence.

### Migration 33

Revision collaboration notes.

Adds collaboration decision evidence to material revisions.

### Migration 34

20261209095204_sprint9_effective_event_payment_deadlines

Adds nullable PaymentAttempt fields:

- eventEffectiveDeadlineAt
- eventEffectiveGraceEndsAt

Adds the native PostgreSQL constraint:

s9_event_attempt_effective_deadline_check

The constraint enforces paired effective deadline fields,
event-payment targeting, original deadline upper bounds,
valid grace ordering and the permitted 30-minute grace window.

The original s6_attempt_deadline_check remains intact.

All 34 migrations were successfully verified against
clubhub_test.

## 4. Production Defects Resolved

### F01 — Minor HTTP Route Registration

Corrected misplaced route decorators affecting minor event
editing and invitation acceptance.

Authentication, authorization and route behavior verified.

### F02 — Incorrect Deadline Extension

Removed unconditional replacement of existing registration
payment deadlines during material revision promotion.

Existing cutoffs now shorten without extension.

### F03 — Original Payment Chronology Constraint

Introduced separate effective deadline fields rather than
modifying original payment attempt chronology.

Native database constraints and revised payment behavior
verified.

### F05 — Persisted Effective Deadline Enforcement

Consolidated provider callback cutoff validation.

The callback now includes both persisted effective deadline
fields and correctly creates refund obligations for captures
that no longer qualify for attendance confirmation.

### Organizer Scheduler Isolation

Prevented automatic organizer reconciliation startup in
NODE_ENV=test.

Explicit reconciliation remains callable.

Development and production startup, reconciliation intervals
and shutdown behavior remain unchanged.

## 5. Test Stability and Compatibility Corrections

### F04 — E-C06 Timeout

Separated three independent legacy refund scenarios into
individually timed test cases.

All original scenarios and assertions were preserved.

The configured five-second timeout was not changed.

### F06 — Intermittent Provider Chronology

Stabilized the later-deadline acceptance fixture by explicitly
using a valid persisted revision publication timestamp.

Production chronology validation remains unchanged.

The original intermittent exception was not reproduced,
and its precise root cause remains unknown.

### Existing Club Archive Unit Fixture

Updated the existing Prisma mock to recognize the specific
Sprint 9F published-event and revision archive guards.

Original archive assertions and membership-application
side-effect assertions were preserved.

Unexpected SQL continues to be rejected.

### Organizer Scheduler Lifecycle Tests

Added three focused lifecycle tests covering:

- Automatic startup isolation in test mode.
- Development and production startup behavior.
- Reconciliation interval and shutdown cleanup.

## 6. Final Verification Results

| Verification | Passed | Failed | Skipped |
|---|---:|---:|---:|
| Organizer reconciler tests | 10 | 0 | 0 |
| Sprint 9F acceptance | 87 | 0 | 0 |
| Default backend regression | 1360 | 0 | 0 |
| Separate end-to-end suite | 1 | 0 | 0 |
| Combined backend total | 1361 | 0 | 0 |

The organizer reconciler and Sprint 9F acceptance counts
are included in the default backend regression total.

Total backend suites: 44/44 passed.

TypeScript validation: Passed.

Lint: 94 warnings and zero errors, matching the previous
baseline.

Git diff validation: Passed.

Unexpected tracked deletions: None.

Test database migrations: 34.

Development database was untouched during automated testing.

## 7. Verified Integrity

Production changes were implemented separately from automated
test assignments.

Test assignments preserved production files, schema,
migrations, dependencies and configuration.

Authorized existing test modifications preserved their
original business scenarios and assertions.

Before-and-after file hashes were checked during verification.

No tests were intentionally skipped.

No global or individual Jest timeout was increased.

## 8. Remaining Limitations and Deferred Work

- The original intermittent provider chronology failure
  remains unexplained. The stabilized fixture and final
  regression passed.

- Background organizer reconciliation was observed competing
  with foreground integration-test activity. Test-mode
  isolation was corrected, and the previous background
  transaction-start timeout did not recur during the final
  regression. Direct causation of all earlier Jest timeouts
  was not conclusively established.

- Stale reviewer recovery is supported through candidate
  withdrawal and fresh submission. In-place reviewer refresh
  is not implemented.

- Concurrency tests verify durable transaction outcomes
  without forcing every possible transaction ordering.

- Automatic recovery for some reclassified organizer-conversion
  refund obligations remains a follow-up concern.

- Real payment gateway integration requires a separate durable
  external payment initiation and settlement workflow.

- Financial reporting, notification integration and final
  cross-sprint auditing remain subject to their respective
  subsequent implementation phases.

## 9. Conclusion

Sprint 9F backend implementation passed its final acceptance
and complete regression verification.

All 87 Sprint 9F acceptance cases and all 1361 backend tests
passed, with zero failures and zero intentionally skipped
tests.

The development database migration and Git checkpoint are
the remaining operational completion steps.