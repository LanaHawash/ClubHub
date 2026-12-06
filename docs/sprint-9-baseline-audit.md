# Sprint 9 — Baseline Audit and Database Verification

## 1. General Information

- Sprint: 9 — Event Registrations and Capacity
- Implementation owner: Zina
- Review owner: Lana
- Branch: feature/sprint-9-event-registrations
- Baseline commit: b52813fd573803beae4cafe45d981bf160585c3a
- Baseline approval status: Approved by Lana, as confirmed by the implementation owner on December 7, 2026.
## 2. Baseline Environment

| Component | Version |
|---|---|
| Node.js | 24.18 |
| npm | 11.16 |
| NestJS | 12 |
| Prisma | 7.10 |
| PostgreSQL | 17.11 |
| Jest | 30 |
| TypeScript | 6 |
| React | 19 |
| Vite | 8 |
| Docker | 29.8 |

## 3. Baseline Testing

- Backend tests: 906 passed across 34 test suites.
- E2E smoke test: Passed after Jest configuration correction.
- Backend test lint errors: Corrected.
- Frontend lint: 37 errors and 4 warnings.
- Development database backup: Created and restored successfully
  into an isolated database.
- Test database isolation: Verified.

Full post-correction backend regression testing remains pending.

## 4. Baseline Findings

| ID | Finding | Status |
|---|---|---|
| F-9A-01 | No tracked CI configuration identified | Recorded |
| F-9A-02 | No tracked mobile application files identified | Recorded |
| F-9A-03 | Jest integration test discovery | Resolved |
| F-9A-04 | Test database isolation | Verified |
| F-9A-05 | Payment deadline constraint compatibility | Review during 9D |
| F-9A-06 | Experimental VM modules warning | Recorded |
| F-9A-07 | PostgreSQL concurrent query deprecation warning | Review during 9D |
| F-9A-08 | Existing backend lint warnings | Recorded |
| F-9A-09 | Unawaited student photo controller test calls | Fixed |
| F-9A-10 | Frontend lint: 37 errors and 4 warnings | Deferred to 9J |
| F-9A-11 | E2E Prisma module resolution | Fixed |

### F-9A-10 — Mandatory Frontend Follow-up

During milestone 9J:

- Correct all 37 existing frontend lint errors.
- Review all four frontend lint warnings.
- Do not suppress errors merely to obtain a passing result.
- Preserve existing application behavior.
- Execute frontend lint and build.
- Record the final verification results.

## 5. Development Database Baseline

| Entity | Record count |
|---|---:|
| Account | 6 |
| UniversityStudent | 6 |
| Club | 6 |
| Membership | 2 |
| MembershipApplication | 7 |
| BoardAppointment | 3 |
| ClubAdminAssignment | 2 |
| Event | 7 |
| EventClub | 0 |
| EventApproval | 2 |
| EventRegistration | 0 |
| Payment | 7 |
| PaymentAttempt | 4 |
| PaymentProviderEvent | 4 |

All seven existing payments target membership applications.

Applied baseline migrations: 25.

Latest baseline migration:
20261203223614_sprint_8_events_approvals

## 6. Database Backup

- File: backups/clubhub_pre_s9.dump
- Size: 164817 bytes
- SHA256:
  0c9ae46b25a3d1768af074a9d088d04a476721262173b75a5ddd7a0095841d01
- Restoration into an isolated database: Passed.

Database backups must remain outside version control.

## 7. Sprint 9 Database Implementation

### New Models

1. EventRegistrationHistory
2. EventWithdrawalRequest
3. EventRefund
4. EventRevision
5. EventRevisionCollaborator
6. EventCancellationRequest
7. EventExpense
8. EventInvitation
9. EventNotification

### Modified Models

- Account
- Event
- Club
- EventRegistration
- Payment
- PaymentAttempt
- EventApproval

Existing payment infrastructure is reused.
No separate event payment table is introduced.

## 8. Sprint 9 Migrations

1. 20261206220015_sprint_9_event_lifecycle
2. 20261207003000_sprint_9_permanent_attempt_invalidation
3. 20261207010000_sprint_9_attempt_concurrency

Total migrations after Sprint 9 database implementation: 28.

Previously applied migrations were not modified.

## 9. Database Verification Results

| Test group | Result |
|---|---|
| Registration constraints | 7 passed |
| Payment constraints | 8 passed |
| Original payment attempt protection | 9 passed |
| Lifecycle uniqueness | 15 passed |
| Financial constraints | 10 passed |
| Additional payment protections | 5 passed |
| Permanent invalidation | 7 passed |
| Corrected payment attempt protection | 10 passed |
| Membership compatibility | 7 passed |
| Total sequential scenarios across implementation versions | 78 passed |

These results include tests performed before and after
the concurrency correction.

They are not equivalent to 78 automated regression tests
against the final implementation.

## 10. Concurrency Finding and Correction

The original payment attempt protection used a registration
row lock followed by an unresolved-attempt query.

Results:

- READ COMMITTED: Passed.
- REPEATABLE READ: Failed due to snapshot visibility.

The failed competing transaction was rolled back.

Correction:

- Added nullable eventRegistrationId and
  eventRegistrationGeneration to PaymentAttempt.
- Added database-controlled synchronization with Payment.
- Added a native partial unique index preventing multiple
  unresolved attempts per registration generation.
- Prevented payment attempt reassignment.
- Restricted event invalidation to event payment attempts.
- Preserved permanent invalidation protection.

Retesting:

- READ COMMITTED: Passed.
- REPEATABLE READ: Passed.

The new unique index rejected the competing attempt
under both tested isolation levels.

## 11. Final Migration Structure

| Database protection | Count |
|---|---:|
| Sprint 9 CHECK constraints | 13 |
| Sprint 9 partial unique indexes | 7 |
| Sprint 9 enabled triggers | 3 |
| Sprint 9 functions | 3 |

The existing ClubMembershipFeeBoundaryGuard table
and Membership.id database default were preserved.

## 12. Data Preservation

- Populated database restoration: Passed.
- Populated database migration: Passed.
- Original record counts: Preserved.
- Original field fingerprints across 13 tables: Matched.
- Nine new Sprint 9 tables: Empty after migration.
- Existing membership payment records: Preserved.
- Existing membership attempt records: Preserved.
- Complete fresh migration chain: Passed.

No artificial registration history, refunds, invitations,
or notifications were generated.

## 13. Technical Decisions Requiring Review

- Refund display state will be derived from EventRefund
  rather than adding unnecessary EventPaymentStatus values.
- Event payment attempt identity is stored on PaymentAttempt
  and synchronized from the parent Payment.
- Native partial unique indexes enforce unresolved attempt
  uniqueness across payment records.
- Supplementary migrations preserve previously tested
  migration contents and checksums.
- Legacy snapshot fields remain nullable.
- Event invitation token protection will be implemented
  during milestone 9H.

## 14. Outstanding Requirements for Subsequent Milestones

- Complete detailed controller-to-service-to-database-to-UI
  traceability verification.
- Event eligibility and organizer synchronization (9C).
- Event registration and capacity concurrency testing (9C).
- Event payment fulfillment and expiry testing (9D).
- Late-capture handling and refund workflows (9D–9E).
- Event cancellation, revision and archive workflows (9F).
- Finance and expense workflows (9G).
- Secure invitation and notification implementation (9H).
- Automated regression coverage for Sprint 9 functionality
  and database protections (9I).
- Legacy event registration compatibility where legacy
  records exist.
- Frontend and Figma integration verification (9J).
- Frontend lint corrections under F-9A-10 (9J).
- Final system verification and pull request (9K).

- Complete controller-to-service-to-database-to-UI baseline audit.
- Formal milestone 9A acceptance by Lana.
- Complete frontend and Figma integration verification.
- Fresh development database backup before migration.
- Development database migration.
- Prisma client generation.
- Backend build, lint and regression testing.
- Event capacity concurrency testing during application implementation.
- Event payment fulfillment and late-capture refund testing.
- Legacy event registration compatibility where legacy records exist.
- Automated regression coverage for database protections.
- Frontend lint correction during milestone 9J.
- Milestone 9B commit and push.

## 15. Acceptance Status

Milestone 9A: Pending formal acceptance.

Milestone 9B: Database schema and isolated migration
verification completed. Final development migration,
regression testing and repository checkpoint remain pending.

Development database migration is blocked until
the required baseline review and acceptance are completed.

## 16. Post-Migration Backend Regression Verification

The dedicated clubhub_test database was backed up and
successfully migrated from 25 to 28 migrations.

| Verification | Result |
|---|---|
| Prisma schema validation | Passed |
| Prisma Client generation | Passed |
| Backend compilation | Passed |
| Backend lint errors | 0 |
| Backend lint warnings | 94 (baseline count unchanged) |
| Backend test suites | 34/34 passed |
| Backend tests | 906/906 passed |
| E2E test suites | 1/1 passed |
| E2E tests | 1/1 passed |
| Total regression tests | 907/907 passed |

No regressions were detected by the existing backend
test suite.

The 78 sequential database test scenarios and concurrency
tests are separate from the 907 backend regression tests.

The original database connection was restored after testing.

Development database migration remains pending formal
milestone 9A acceptance.

Frontend lint corrections remain deferred to milestone 9J
under finding F-9A-10.

## 17. Final Development Database Deployment

Deployment date: December 7, 2026.

Target database: clubhub_dev.

Deployment was performed after approval from Lana,
as confirmed by the implementation owner.

### Backup Verification

- Fresh pre-deployment backup created.
- Archive readability verified.
- Local and container SHA256 hashes matched.
- Backup excluded from Git.
- Backup restoration successfully tested.

### Deployment Results

| Verification | Result |
|---|---|
| Applied migrations before deployment | 25 |
| New Sprint 9 migrations applied | 3 |
| Applied migrations after deployment | 28 |
| Prisma Client generation | Passed |
| Prisma Client version | 7.10.0 |
| Prisma migration status | Up to date |
| Prisma schema validation | Passed |
| Sprint 9 CHECK constraints | 13 |
| Sprint 9 partial unique indexes | 7 |
| Sprint 9 enabled triggers | 3 |
| Sprint 9 functions | 3 |
| Membership fee boundary guard | Preserved |
| Membership ID default | Preserved |
| Mismatched payment attempts | 0 |
| Original record counts across 14 tables | Preserved |
| Original field fingerprints across 13 tables | Matched |
| Final backend compilation | Passed |
| Backend regression tests on isolated test database | 907/907 passed |
| Backend lint errors | 0 |
| Existing backend lint warnings | 94 |

### Conclusion

All three Sprint 9 migrations were successfully deployed
to the development database.

No record loss or changes to the compared original
field values were detected.

The database implementation is ready for milestone 9C.

The existing Sprint 1–8 backend regression suite passed.

Sprint 9 application-level functionality will be implemented
and tested during its corresponding subsequent milestones.