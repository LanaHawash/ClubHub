# Sprint 9E — Withdrawals, Refunds and Financial Reconciliation

## 1. Implementation status

Branch: `feature/sprint-9-event-registrations`

Status: Implemented — final regression acceptance pending.

Sprint 9E implements student cancellation, paid withdrawal requests, administrator decisions, cash and online refunds, withdrawal expiration, automatic refund recovery and physical cash receipt reconciliation.

## 2. Completed functionality

### 2.1 Student cancellation and withdrawal

- Free confirmed registrations can be cancelled before the applicable cutoff.
- Unpaid registrations can be cancelled when no unresolved online payment exists.
- Paid attendees can submit voluntary withdrawal requests.
- Effective primary administrators can approve or decline withdrawal requests.
- Approved paid withdrawals retain their occupied seat until repayment completes.
- Organizer participation is excluded from ordinary student withdrawal workflows.
- Historical registration generations remain protected.

### 2.2 Cash refunds

- Actual repayment requires authorized administrator confirmation.
- Self-confirmation is prohibited.
- Successful voluntary refunds atomically complete repayment, cancel registration and release capacity.
- Repeated confirmations do not create duplicate settlements.
- Uncollected voluntary cash refunds expire at cutoff without fictional repayment or seat release.
- Expired voluntary obligations can be reactivated when organizer conversion creates a valid refund entitlement.

### 2.3 Online refunds

- Simulated provider-backed refund initiation and retry.
- Stable logical refund identity and idempotency key.
- Explicit operation identity for individual initiation and retry operations.
- Signed provider refund callbacks.
- Protection against duplicate, stale and unrelated provider outcomes.
- Verified successful repayment completes financial settlement exactly once.
- Failed and unknown outcomes preserve outstanding obligations.
- Reconciliation-required callbacks can be replayed using their original receipt evidence.
- Timely approved obligations remain recoverable after cutoff.

### 2.4 Legacy compatibility and automatic recovery

- Unambiguous legacy processing refunds recover their original operation identity.
- Missing or ambiguous operation evidence requires reconciliation.
- Failed legacy refunds can receive a new operation identity through authorized retry.
- Automatic recovery supports currently effective replacement administrators.
- Original approval evidence remains unchanged.
- Strict keyset pagination on requestedAt and id prevents immediate-successor skipping and persistent batch starvation during normal execution.

### 2.5 Withdrawal expiration

- Unanswered voluntary requests expire at the applicable cutoff.
- Approved uncollected voluntary cash refunds expire without changing confirmed payment or registration status.
- Approved online obligations remain recoverable.
- Historical generations and nonvoluntary obligations are protected.
- Scheduled and authorized lazy expiration are supported.
- Unauthorized withdrawal decisions cannot trigger expiration mutations.

### 2.6 Physical cash receipt reconciliation

Explicitly acknowledged physical cash receipts can be reconciled following:

- Capacity exhaustion.
- Student cancellation.
- Registration expiration.
- Registration generation changes.
- Organizer conversion.
- Material registration freeze.

The original payment amount, currency, generation, confirmation actor and recorded receipt timestamp are preserved.

A full refund obligation is created without granting unauthorized participation.

Historical cash settlement does not alter newer registration generations or organizer participation.

Multiple outstanding payments are considered before projecting a generation as fully refunded.

### 2.7 Concurrency and integrity

- Existing event transaction locks protect capacity and financial transitions.
- Duplicate refund callbacks do not duplicate settlement.
- Concurrent recovery and manual retry preserve one active refund operation.
- Expiration and repayment races preserve financial consistency.
- Historical cash receipt reconciliation racing online capture does not duplicate occupied capacity.
- Scheduler overlap prevention and shutdown handling are tested.

## 3. Database migrations

Sprint 9E introduced additive database changes for:

1. Refund provider ledger event outcomes.
2. Persistent refund operation identity.
3. Explicit EXPIRED refund status.

The isolated clubhub_test database contains 31 applied migrations.

Prisma Client generation succeeded.

The development database has not yet received the Sprint 9E migrations.

## 4. Verification results

Latest recorded results:

| Verification | Result |
|---|---|
| Sprint 9E targeted tests | 96 passed, 0 failed |
| Full backend regression | 1,267 passed, 1 failed |
| Backend test suites | 43 |
| TypeScript | Passed |
| Backend build | Passed |
| Lint | 94 warnings, 0 errors — original baseline restored |
| Git diff check | Passed |
| Production file integrity during testing | Verified |
| Test database migrations | 31 applied |

## 5. Defect tracker

| ID | Description | Status |
|---|---|---|
| E-C01 | Refund provider ledger outcome constraint | Resolved |
| E-C02 | Recovery of timely approved refunds after cutoff | Resolved |
| E-C03 | Refund operation identity | Resolved |
| E-C04 | Reconciliation callback replay | Resolved |
| E-C05 | Duplicate successful callback ledger classification | Resolved |
| E-C06 | Legacy refund operation compatibility | Resolved for tested scenarios |
| E-C07 | Replacement administrator recovery and starvation | Resolved for tested scenarios |
| E-C08 | Recovery pagination skipping eligible successors | Resolved |
| E-C09 | Outdated starvation test expectation | Resolved |
| E-D01 | Unauthorized lazy expiration mutation | Resolved |
| E-D02 | Outdated expiration test expectations | Resolved |
| E-R01 | Intermittent existing concurrent provider callback failure | Open |
| E-R02 | Additional lint warning | Resolved |
| D-01 | Physical cash receipt reconciliation | Verified |
| D-03 | Deterministic payment timeout ordering | Verified |
| D-04 | Cash confirmation HTTP authorization | Verified |
| D-05 | Automatic payment simulation integration | Verified |

## 6. Remaining limitations and deferred requirements

- Automatic recovery cursor state is held in memory and resets after application restart.
- Ambiguous legacy refund initiation evidence requires authorized reconciliation.
- Automatic recovery requires an effective primary administrator.
- Existing concurrent identical provider callback regression failed once during the full backend run. Three isolated reruns passed. The underlying Prisma error code and root cause remain unconfirmed.
- One additional lint warning requires investigation.
- D-02: comprehensive transaction lock-order acceptance remains scheduled for Sprint 9I.
- D-06: durable external payment provider integration remains deferred.
- D-07: material revision interaction with existing payment deadlines remains scheduled for Sprint 9F.
- Whole-event cancellation refund integration remains scheduled for Sprint 9F.
- Financial aggregation and expense accounting remain scheduled for Sprint 9G.
- Invitations and notifications remain scheduled for Sprint 9H.
- Frontend integration remains scheduled for Sprint 9J.

## 7. Acceptance status

All targeted Sprint 9E tests pass.

Final sprint acceptance requires resolution or documented team acceptance of the intermittent backend regression, review of the additional lint warning, development database migration, and the Git checkpoint.

Sprint 9E must not be represented as having a completely passing backend regression until that result is obtained.

## 8. Next milestone

Sprint 9F — Event cancellation, material revisions and archive protection.

The existing withdrawal, refund, payment reconciliation and organizer participation services will be extended rather than duplicated.