# Sprint 9G — Event Finances and Expenses
## Implementation Report

## 1. Implementation Status

Status: Backend implementation and complete regression
verification passed.

Branch:
feature/sprint-9-event-registrations

Baseline commit:
bbbc99f720ef1be2fb0480bffdf8135a700be283

Approved business rules:
BR9-14, BR9-15, BR9-16.

Acceptance requirements:
T48, T49, T50, T51.

## 2. Implemented Functionality

### 2.1 Event Financial Aggregation

Implemented exact-decimal aggregation of:

- Gross captured event receipts.
- Completed refunds.
- Outstanding refund liabilities.
- Expired voluntary refund amounts.
- Outstanding registration quotes.
- Recorded non-removed expenses.
- Net revenue.
- Net contribution.
- Liability-adjusted revenue and contribution.

Financial receipts remain associated with their original
payment records, independently of current registration
generation or participation type.

Free registrations, organizer participation and unpaid
registrations do not generate captured revenue.

Repeated payment attempts and duplicate provider callbacks
do not duplicate financial receipts.

Late successful captures remain visible as captured receipts
with their corresponding refund liabilities.

Completed refunds reduce recognized financial totals exactly
once.

### 2.2 Primary Club Financial Ownership

Extended the existing ClubFinancesService.

Existing membership finance calculations, history and
reporting fields remain available.

The primary club's realized financial balance includes:

Membership receipts
+ Gross captured event receipts
- Completed event refunds
- Recorded event expenses.

Accepted collaborating clubs do not receive duplicate
income or expense contributions.

Cancellation and material revisions do not transfer or erase
historical financial ownership.

### 2.3 Annual Reporting

Annual financial reporting uses the existing Asia/Hebron
reporting boundaries.

Online receipts use verified provider capture occurrence
when available.

Cash receipts use authenticated confirmation time.

Historical online receipts without provider occurrence
evidence retain an explicit confirmation-time fallback.

Completed refunds are recognized in their settlement year.

Expenses are recognized by their recorded creation date.

Reporting intervals include their start and exclude their
end.

Current pending amounts and outstanding liabilities are
distinguished from selected-year realized financial totals.

### 2.4 Expense Management

Implemented:

- Expense creation.
- Expense editing.
- Expense listing.
- Soft removal.
- Expense filing.
- Creator and updater evidence.
- Filing actor and timestamp preservation.

Amounts use positive decimal ILS values with no more than
two decimal places.

Labels are trimmed and validated.

Removed expenses remain stored for historical evidence but
are excluded from active listings and financial totals.

Client-controlled currency, ownership and actor fields are
rejected.

### 2.5 Expense Window and Locking

Expense management opens at event conclusion.

Conclusion resolution follows existing event-ended
conventions:

1. Exact endsAt.
2. End of the university-local endDate.
3. Exact startsAt when no end is specified.
4. End of the local startDate for date-only events.

The expense window lasts exactly 168 hours.

The closing boundary is exclusive.

Explicit filing locks expenses immediately.

Repeated filing preserves the original actor and timestamp.

Cancelled events do not receive fabricated expense windows.

Expense mutations and filing use event-scoped transactional
locking to preserve consistent financial results.

### 2.6 Authorization

Primary effective club administrators can manage expenses.

Current accepted collaborator administrators, assigned
supervisors and Deanship have scoped read-only access.

Unrelated, disabled, revoked and otherwise unauthorized
actors are denied.

Candidate-only collaborators do not receive financial
access before revision application.

Read-only actors receive no expense mutation permissions.

Financial responses do not expose unrelated student payment
details, provider secrets or private financial evidence.

### 2.7 Refund Independence

Expense filing and automatic expense-window closure do not
prevent valid outstanding refunds from settling.

Completed refunds update financial totals without reopening
or modifying locked expenses.

## 3. API Endpoints

Implemented:

GET /events/:id/finances
GET /events/:id/expenses
POST /events/:id/expenses
PATCH /events/:id/expenses/:expenseId
DELETE /events/:id/expenses/:expenseId
POST /events/:id/expenses/file

Extended:

GET /clubs/:clubId/admin/finances/memberships

The existing club endpoint retains its membership reporting
contract and now exposes implemented event financial fields.

## 4. Database Changes

No new database migrations were required.

Sprint 9G reuses existing structures introduced in earlier
Sprint 9 phases:

- EventExpense.
- Event.expensesFiledAt.
- Event.expensesFiledByAccountId.
- Payment.
- PaymentAttempt.
- EventRefund.
- EventRegistration.

Existing positive-expense and ILS currency constraints
remain enforced.

All 34 migrations were verified against clubhub_test.

## 5. Corrections Following Initial Acceptance

### G-F01 — Online Capture Reporting Year

Initial acceptance identified an online capture that
occurred before the reporting-year boundary but was processed
after the boundary.

The aggregator originally preferred Payment.confirmedAt,
which represents callback processing and confirmation time.

Corrected online receipt recognition to prefer verified
provider occurrence evidence.

The original payment confirmation and registration timestamps
remain unchanged.

Verified:

2024 receipt: 13.29 ILS.
2025 receipt: 0.00 ILS.

The corresponding completed refund is recognized in its
actual settlement year.

### G-F02 — Membership Finance Compatibility

Updated the existing empty-ledger test's three obsolete
null placeholder expectations to "0.00".

Original membership reporting assertions were preserved.

All 15 membership-finance cases passed.

### G-F03 — Historical Liability Semantics

Financial responses distinguish annual realized amounts
from current outstanding liabilities.

The liability-adjusted annual balance is explicitly
identified as a current-state adjustment.

It is not represented as a historical year-end snapshot.

### G-F04 — Pending Amount Semantics

Pending amounts represent outstanding registration quotes.

The response explicitly indicates that the aggregate cannot
be assumed to be immediately collectible.

Pending amounts do not contribute to recognized income.

### G-F05 — Processing Attempt Lookup

Replaced repeated full processing-attempt scans with an
indexed lookup by registration ID and generation.

Preserved:

- Registration generation isolation.
- Frozen quote matching.
- Effective nominal deadline validation.
- Effective processing grace validation.
- Permanent attempt invalidation.
- Pending amount deduplication.

## 6. Final Verification

| Verification | Passed | Failed | Skipped |
|---|---:|---:|---:|
| Sprint 9G integration and HTTP acceptance | 33 | 0 | 0 |
| Sprint 9G expense unit tests | 16 | 0 | 0 |
| Total Sprint 9G acceptance | 49 | 0 | 0 |
| Default backend regression | 1409 | 0 | 0 |
| Separate backend end-to-end suite | 1 | 0 | 0 |
| Combined backend total | 1410 | 0 | 0 |

The 49 Sprint 9G acceptance cases are included in the
default backend regression total.

All 45 backend test suites passed.

TypeScript validation: Passed.

Backend build: Passed during production implementation.

Lint: 94 warnings and zero errors, matching the previous
baseline.

Git diff validation: Passed.

Unexpected tracked deletions: None.

Test database migrations: 34.

## 7. Concurrency Verification

Verified durable financial outcomes for:

- Expense creation versus filing.
- Expense update versus filing.
- Expense removal versus filing.
- Repeated and concurrent expense filing.

The final locked expense totals remained consistent.

Original filing evidence was preserved.

No successful expense mutation after filing was observed.

## 8. Repository and Test Integrity

Automated acceptance assignments did not modify production
source code, schema, migrations, configuration or dependencies.

Only authorized test changes were made.

Before-and-after file hashes were verified, including
untracked production files.

Existing business assertions were preserved except for the
explicitly authorized replacement of obsolete financial
placeholder expectations.

No tests were intentionally skipped.

No Jest timeout was increased.

The development database was untouched during testing.

## 9. Remaining Limitations and Deferred Work

### Financial Aggregation Scalability

Club financial aggregation currently loads primary events
and performs multiple queries per event.

This creates query growth proportional to historical
event count.

The indexed processing-attempt lookup reduces repeated
in-memory scanning.

Database-level batching and production-scale financial
aggregation performance assessment remain deferred to
Sprint 9I.

No production-scale performance benchmark was performed.

### Reporting Semantics

Current liabilities are not reconstructed as historical
year-end snapshots.

The API explicitly communicates this distinction.

Outstanding registration quotes are not guaranteed to be
immediately collectible.

### Subsequent Sprint 9 Phases

- 9H: Invitations and event-specific notifications.
- 9I: Final backend audit, performance and regression.
- 9J: Exact Figma frontend integration.
- 9K: Manual verification and pull request.

## 10. Conclusion

Sprint 9G passed all required financial and expense acceptance
tests.

All 49 Sprint 9G cases and all 1410 backend tests passed,
with zero failures and zero intentionally skipped tests.

No unresolved acceptance defect was observed.

Sprint 9G is ready for its Git checkpoint.