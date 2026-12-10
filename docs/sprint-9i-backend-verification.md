# Sprint 9I backend verification

Scope is the backend of `feature/sprint-9-event-registrations` after checkpoint `75e0e89`. The approved rules come from [Sprint 9 specifications](sprint-9-event-registrations-capacity-specifications.md) and [approved logic decisions](sprint-9-logic-changes.md). The prior [baseline](sprint-9-baseline-audit.md), [9C](sprint-9c-implementation-report.md), [9D](sprint-9d-implementation-report.md), [9E](sprint-9e-implementation-report.md), [9F](sprint-9f-implementation-report.md), and [9G](sprint-9g-implementation-report.md) reports provide historical evidence. Test identifiers below refer to the specification crosswalk. The implemented tests live mainly in `events-management.integration.spec.ts`, `events-http.integration.spec.ts`, and the focused integration and unit suites cited below.

## Business rules

| Milestone and rule | Classification | Evidence and limit |
|---|---|---|
| 9A/9B BR9-01. Active student, public visibility, academic and membership eligibility | Implemented and tested | Registration and personalized eligibility integration cases exercise active student scope, academic matching, accepted collaborators, and membership timing. HTTP suites exercise public and private separation. T01–02. |
| 9B BR9-02. Published, future, open, required and capacity-available registration | Implemented and tested | Registration eligibility cases and public availability exercise open, closed, full, draft, legacy, and informational events. Returning an already-owned record can succeed idempotently without granting a new seat. T03, T05, T12. |
| 9B BR9-03. Member pricing and quote freeze | Implemented and tested | Organizer/collaborator coverage and historical generation cases exercise quote preservation and re-registration. T04, T33, T45–46. |
| 9B BR9-04. Immediate free confirmation and paid pending with exact ILS | Implemented and tested | Registration and payment fixtures verify frozen decimal values and occupied seat counts. T03–06, T13, T17. |
| 9C BR9-05. Fee-exempt organizers, deduplication and permission boundaries | Implemented and tested | Publication synchronization, multiple participating clubs, attendee-only seat counts and organizer action denial. T07–09. |
| 9C BR9-06. Synchronize organizer changes until exact start, conversion and revocation | Partially implemented | Publication, conversion, coverage expiry, disabled accounts, role loss and historical preservation have tests. The [9C report](sprint-9c-implementation-report.md) records that post-commit and scheduled reconciliation can miss a qualification change immediately before start. The contract for recovering point-in-time qualification at that boundary remains open. |
| 9C BR9-07. Confirmed attendees alone consume capacity with lock races | Implemented and tested | Free, cash and online final-seat scenarios and concurrent duplicate registration assertions. T06–07, T12, T17. |
| 9C/9D BR9-08. While-full behavior and permanent attempt invalidation | Implemented and tested | Paid and unpaid lifecycle, reopened events, late captures, event cancellation and replay. The capacity copy rechecks account status at persistence. T18, T23–24, T57. |
| 9D BR9-09. Exact nominal cutoff and no cash grace | Implemented and tested | Payment expiration, exact cutoff and date-revision effective cutoff scenarios. T21–22, T41. |
| 9D BR9-10. Online grace bounded by event start and entitlement | Implemented and tested | Verified callback, grace and capacity races, stale generation, amount/currency mismatch and late refund cases. T19–24. Live external gateway integration is deferred per the 9D and 9E reports. |
| 9E BR9-11. Owner free/unpaid cancel and unresolved attempts block | Implemented and tested | Authenticated ownership, allowed and denied cutoff, unresolved/retry behavior. T26–27, T34. |
| 9E BR9-12. Paid withdrawal and seat release at actual settlement | Implemented and tested | Request/decision and verified cash/online settlement, concurrency and deduplication. T28–30, T34. |
| 9E BR9-13. Voluntary cash expiry and in-flight online reconciliation | Implemented and tested | Expired voluntary cash retains the seat without a debit. Pre-cutoff in-flight refunds can settle later. T31–32. |
| 9D–9G BR9-14. Primary money authority, readonly access and own-account actions | Implemented and tested | Payment, refund, roster and expense suites cover actor checks, revoked assignments, readonly roles and self-confirmation denial. T15–16, T29, T51, T56. |
| 9G BR9-15. Primary-only ledger ownership | Implemented and tested | Independent financial reference on real PostgreSQL and historical club-reporting integration cases cover collaborator exclusion, cancelled events, and grouped totals. T48–49. |
| 9G BR9-16. Seven-day expense window, filing lock and late refund | Implemented and tested | Expense input and authorization, conclusion/date-only fallback, cutoff, concurrent expense/file and post-filing settlement. T50–51. |
| 9F BR9-17. Cancellation recommendations, scope and irreversible decision | Implemented and tested | Primary recommendation forwarding, Deanship approval/direct cancellation and terminal replay rules. T35–36. |
| 9F BR9-18. Whole-event cancellation and refund reconciliation | Implemented and tested | Free/unpaid/organizer terminal state, due versus settled cash, verified late online capture, withdrawal overlap and pending revision. T36–38. |
| 9F BR9-19. Minor changes, narrowly scoped link update and frozen material revision | Implemented and tested | Separate draft/approved projections, privacy and freeze through current reviewer approval. T39–43, T53. |
| 9F BR9-20. Immutable prices and eligibility with a capacity floor | Implemented and tested | Published minor DTO checks, server draft data and confirmation races at submission/application. T39, T44–45. |
| 9F BR9-21. Candidate consent and approvals, suspend/resume and payment reconciliation | Implemented and tested | Candidate-specific authorization, stale reviewer, deadline and payment revision regressions, accepted/current collaborator checks. T41–46. |
| 9F BR9-22. Exceptional withdrawal before revised start, with notices and refund obligations | Implemented and tested | T57 9H.056-N verifies compatible and incompatible financial evidence, exact revised-start boundary, recipient exclusion and idempotent replay. T45, T57. |
| 9F BR9-23. Archive blocks upcoming organized or accepted events | Implemented and tested | Upcoming and historical cases and archive versus publication/revision process races. T47. |
| 9H BR9-24. Private invitation eligibility, QR/short code and meeting link | Implemented and tested | T52–55 verify participant types, private owner reads, changes in event mode and generation, and no QR for online/noncertificate modes. Rotation tests cover v1/v2, retained and retired keys, AAD, ciphertext tampering, shortcode digests and unchanged issued QR responses. |
| Sprint 10 BR9-25. Attendance and certificate eligibility/issuance | Intentionally deferred | T58 verifies absence of attendance/certificate-issuance behavior in Sprint 9. |
| 9H BR9-26. Persisted automatic event notifications | Implemented and tested | T57/58 and dedicated notification tests cover supported transitions, recipient deduplication, privacy, retries, rollback, and bulk capacity behavior. General notifications remain Sprint 11. |

The historical migration and prior-sprint crosswalks supplement current tests. The existing 35-migration database was used for this run. Fresh and populated-upgrade migration scenarios are not independently repeated here. The 9A historical document and 9K review/merge gates, frontend build and visual review are outside the verification performed here. The explicit exact-start organizer reconciliation gap remains separate from general capacity safety.

Current coverage closes several historical 9D acceptance items. The suite exercises explicit cash-receipt acknowledgement when capacity changes (D-01), a global timeout batch covering both payment target types (D-03), primary cash confirmation and cross-event/role rejection through HTTP (D-04), and revised effective deadlines for existing online attempts (D-07). The lock audit reviewed the shared club/event acquisition order and representative archive, approval, settlement and registration races. It does not certify every possible lock interleaving (D-02). The 9F report also records stale reviewer recovery by withdrawal and resubmission, and a follow-up for automatic recovery of some reclassified organizer-conversion refunds. Neither was redesigned here.

## API contract and Sprint 9J handoff

| Surface | Verified contract and frontend implication |
|---|---|
| Public events and availability | `GET /events`, `/events/:id`, `/clubs/:clubId/events`, `/events/:id/availability`. Render the actual confirmed attendee count, remaining seats or null for unlimited, and freeze state. Date-only filters use the event calendar zone. Public projections exclude private links, roster, payment and credential data. |
| Eligibility and own registrations | `GET /events/:id/eligibility/me`, `POST /events/:id/registrations`, `GET /students/me/registrations`, `GET /event-registrations/:id`. Read server action flags, generation, quote, withdrawal summary and deadlines. Pending payment holds no seat. Organizer registrations use a separate display and action set. |
| Cash and online payments | Use `POST /event-registrations/:id/payments/cash`, `POST /event-registrations/:id/payments/online`, and `GET /event-registrations/:id/payments`. Primary effective administrators collect through `POST /events/:id/payments/:paymentId/confirm-cash`. Identity and quotes are server-derived. Online attempts can be unresolved, terminal, or require reconciliation. Provider callbacks use the verified simulated flow. |
| Withdrawals and refunds | The owner has `POST /event-registrations/:id/cancel`, `POST /event-registrations/:id/withdrawals`, and `POST /event-registrations/:id/material-change-withdrawal`. The event refund controller exposes obligations, cash confirmation, and online retry by refund ID. Display approved-with-seat, refund due/processing/settled, and expired states distinctly. |
| Cancellation and revisions | `event-cancellation.controller.ts` and `event-revisions.controller.ts` scope workflow IDs independently of initial approval. Published minor edits use `PATCH /events/:id/minor`, with a separate meeting-link route. Render the current approved event separately from the candidate and respect the freeze. Keep candidate reviewer controls separate from primary money operations. |
| Roster and export | `event-roster.controller.ts` applies event role/ownership and CSV escape rules. Staff and accepted collaborators are readonly and see reduced financial fields. Large CSV export remains an in-memory operation per the 9C report. |
| Financial reporting | `event-finances.controller.ts` serves per-event details. `GET /clubs/:clubId/admin/finances/memberships?year=YYYY` returns the combined club summary with event fields. The proposed separate club-event summary route is absent from the installed controller. Retain decimal strings in transport and render expired liabilities, outstanding refunds, and pending quotes separately from recognized income. Apply the server expense window and filing permissions. |
| Invitations | `GET /students/me/event-invitations` lists status and readiness. `GET /event-registrations/:id/invitation` provides the owner-only QR/code or meeting link under private no-store response headers. Do not persist these values in frontend logs, public cache, or navigation URLs. Authenticated identifiers in list responses do not grant detail access. |
| Inbox | Use the unified `GET /event-notifications/me` and `PATCH /event-notifications/:id/read`. Respect `ALL`, `READ`, `UNREAD`, `total`, and `unreadCount`. Retry-safe read actions preserve the first read timestamp. The unified endpoint is one of the specification's explicitly allowed routes. |

The production validation pipe enables transformation, whitelisting and rejection of extra decorated DTO fields. Controller/process coverage checks UUID parsing, ownership and role failures, pagination, representative 400/401/403/404/409 outcomes, money strings and private fields. Explicit 200/201 semantics depend on the route and whether an operation created or reused a record. The frontend should bind to the installed route and response serializers, use ISO UTC timestamp instants, and respect `Asia/Hebron` calendar boundaries. A complete consumer contract diff against the future Sprint 9J client was outside this backend-only audit.

Use the registration generation when caching state across cancellation and re-registration. Preserve the backend's idempotent result on retry. For finance panels, display `pendingAmountBasis` and `pendingAmountIsImmediatelyCollectible` according to the server summary. Render `netRevenueAfterLiabilities` and `netContributionAfterLiabilities` separately from recognized revenue and contribution.

## Timeout profiling

An opt-in PostgreSQL driver probe counted statements including transaction control and recorded cumulative driver elapsed time with queue wait. Fixture time after the change includes bulk captured-cash seeding and invitation reconciliation. The first pre-change sample stopped at Jest's five-second limit. Use `CLUBHUB_PROFILE_9H=1` with the three T57 case names to reproduce without changing any timeout. Results vary with process warmup and host load.

| T57 case | Decisive change | Before elapsed / SQL | After elapsed / SQL | After fixture elapsed / SQL | After driver sum | Invitation SQL / distinct notice recipients |
|---|---|---:|---:|---:|---:|---:|
| Sends exceptional notices for paid and compatible voluntary evidence | Seed four valid captured payments before running real withdrawal/revision/replay calls | 5003 ms / 1733 at cutoff | 2997 ms / 1138 | 623 ms / 227 | 2458 ms | 39 / 8 |
| Excludes invalid payment, late confirmation, inactive accounts and organizers | Seed captured evidence once, then independently manipulate the invalid cases | 2338 ms / 1445 | 1465 ms / 617 | 528 ms / 227 | 1254 ms | 39 / 8 |
| Capacity revision warnings distinguish attempts, replay and already-full revisions | Seed the confirmed cash winner and keep real online attempts, invalidation and both revisions | 2632 ms / 1446 | 3929 ms / 1282 | 543 ms / 215 | 3233 ms | 23 / 10 |

The third sample ran slower despite fewer statements, so it establishes a query reduction rather than a wall-clock speedup. Repeated reads of Event, EventClub and Account dominated the query counts. Pre-change tests started with 0, 1, and 2 accumulated events, and the first case was the one that timed out. This sample does not support fixture accumulation as the cause. The three cases passed at the standard timeout in the normal Sprint 9H group and in a repeat focused run.

After subtracting measured fixture time, the remaining wall-clock windows were 4,164 → 2,374 ms, 1,948 → 937 ms, and 2,325 → 3,386 ms respectively. These windows include business calls, HTTP and database assertions, and test overhead. They do not isolate the runtime of individual service methods.

The first complete backend run passed 1,559 tests and found one further default-timeout failure in the T30 refund callback chronology, amount and ledger identity case. That case now prepares its two unrelated event/capture fixtures concurrently on independent transactions, and initiates their two legitimate refunds concurrently before exercising the original callback assertions. It passed the focused retry at the original timeout.

The final complete backend run passed **1,560 tests across 52 suites**, with zero failures or skips. The separate E2E run passed one test. The focused financial, notification and invitation run passed 62 tests. The normal Sprint 9H group passed all 54 selected cases. This sprint added ten keyring unit cases and one authenticated rotation integration case. Both Jest and Prisma transaction timeouts remained unchanged.

The two separately selected isolation runtime suites passed 12 tests. A final read-only PostgreSQL check on `localhost:5433/clubhub_test` confirmed 40 empty application tables, 35 applied migrations, and both recipient inbox indexes. TypeScript, the NestJS build and whitespace verification passed. The build and test runs used the existing dependencies and schema.

## PostgreSQL warning

The traced stack enters `pg/lib/client.js:780` through `PgTransaction.performIO` at `@prisma/adapter-pg/dist/index.js:681`, with child reads scheduled by `query-interpreter.ts:258–262`. The trace reproduced queued reads of club labels and event eligibility, collaborators, and approvals. The revision service now loads the published event's three collections sequentially inside its existing event lock, with a fixed number of queries independent of relation row count. Other nested relation loaders can still queue SQL on one connection. The previous single-query reproducer isolates that behavior from application-level `Promise.all` and payment simulation. An engine/adapter update would address that behavior centrally. The audit kept unrelated invitation, payment and membership relation loaders intact.

## Files changed in this task

Existing Sprint 9I edits and the inbox index migration were carried forward. This task added no schema migration or generated Prisma files.

| Change | Files |
|---|---|
| Invitation keyring | `apps/api/src/shared/events/event-invitation-protection.ts`, `apps/api/src/shared/events/event-invitation-lifecycle.ts`, `apps/api/src/modules/events/event-invitations.service.ts` |
| Sequential published revision reads | `apps/api/src/modules/events/event-revisions.service.ts` |
| API and lint corrections | `apps/api/src/modules/events/event-management.service.ts`, `apps/api/src/modules/events/events.controller.ts`, `apps/api/src/modules/events/events.service.ts`, `apps/api/src/modules/payments/payment-provider-events.service.ts` |
| Updated tests | `apps/api/test/events-management.integration.spec.ts`, `apps/api/test/event-notifications.integration.spec.ts`, `apps/api/test/clubs-membership.integration.spec.ts`, `apps/api/src/shared/events/event-capacity-notifications.spec.ts` |
| New tests and profiling | `apps/api/src/shared/events/event-invitation-protection.spec.ts`, `apps/api/test/helpers/event-test-query-profile.ts` |
| New documentation | `docs/sprint-9i-backend-verification.md`, `docs/sprint-9-invitation-key-rotation.md` |

## Oxlint

The supplied checkpoint baseline was 94 warnings and zero errors. The initial working-tree run in this sprint reported 100 warnings and zero errors. The final run reported **86 warnings and 0 errors**. Safe changes removed dead or unused references, explicitly mapped the public list query DTO, bound the transaction mock methods, and gave the dedup-key assertion an explicit comparator. Decorator metadata, assertions and global rules were preserved. Remaining locations and reasons follow.

| File | Lines | Rule | Classification and reason |
|---|---|---|---|
| `apps/api/src/modules/auth/auth.controller.ts` | 100, 123 | `eslint(no-unused-vars)` | Intentional destructuring keeps the refresh token in the cookie and out of the JSON response. |
| `apps/api/src/modules/auth/auth.service.spec.ts` | 57 | `typescript(restrict-template-expressions)` | Existing test-only TypeScript coercion in constructed test data. Maintainability follow-up. |
| `apps/api/src/modules/clubs/board-appointments.service.ts` | 47 | `eslint(no-unused-vars)` | Existing unused membership lock import. Maintainability follow-up. |
| `apps/api/src/modules/clubs/club-admin-assignments.service.ts` | 351 | `eslint(no-unused-vars)` | Intentional destructuring excludes the loaded appointment details from returned assignments. |
| `apps/api/src/modules/clubs/clubs.availability.spec.ts` | 75 | `eslint(no-unused-vars)` | Existing unused fixture parameter. Test maintainability follow-up. |
| `apps/api/src/modules/clubs/clubs.controller.spec.ts` | 15, 24, 36, 45, 83, 92, 103, 112 | `typescript(unbound-method)` | Test metadata or mock method reference. These tests inspect the function without invoking it unbound. |
| `apps/api/src/modules/clubs/clubs.membership.spec.ts` | 140, 142, 181, 196, 198, 214, 216, 232, 234 | `typescript(no-misused-spread)` | Intentional plain DTO or payload fixtures. Their class prototypes are not used by these assertions. |
| `apps/api/src/modules/events/event-content.spec.ts` | 66, 84, 94, 104, 117, 127, 137, 148, 165, 178, 198, 215, 225, 236, 250, 263, 274, 285, 296, 307 | `typescript(no-misused-spread)` | Intentional plain DTO or payload fixtures. Their class prototypes are not used by these assertions. |
| `apps/api/src/modules/students/student-photo.controller.spec.ts` | 62, 73, 84, 94, 132 | `typescript(unbound-method)` | Test metadata or mock method reference. These tests inspect the function without invoking it unbound. |
| `apps/api/src/modules/students/students.controller.spec.ts` | 25, 34, 43, 52 | `typescript(unbound-method)` | Test metadata or mock method reference. These tests inspect the function without invoking it unbound. |
| `apps/api/test/events-management.integration.spec.ts` | 581, 620, 726, 753, 795, 824, 851, 864, 918, 930, 1072, 1580, 1686, 1761, 3344, 22309, 22385, 22433, 22493, 22506, 22552, 22601, 22652, 22723, 22761, 22807, 23031, 23552, 24117, 24691, 25074, 25642, 25701, 25769 | `typescript(no-misused-spread)` | Intentional plain DTO or payload fixtures. Their class prototypes are not used by these assertions. |


## Organizer Participation Amendment — December 10, 2026

### Implemented changes

- Organizer eligibility is captured at official event publication.
- Effective board members of the primary and accepted
  collaborating clubs receive confirmed, free organizer participation.
- Organizer participation is independent of subsequent board
  appointment or membership expiration.
- Newly appointed board members are not retroactively registered
  for previously published events.
- Approved revisions adding collaborating clubs capture eligible
  organizers from the newly added clubs.
- Continuous organizer reconciliation and its scheduler were removed.
- Successful board nomination payments do not retroactively
  create organizer registrations.
- Organizer participation does not grant permanent administrative authority.
- Historical payments, refunds, invitations and registration
  generations remain preserved.

### Financial compatibility

Existing incomplete VOLUNTARY and MATERIAL_CHANGE refund
obligations may be reclassified as ORGANIZER_CONVERSION
when an attendee becomes an organizer.

The existing refund identity, payment identity, amount, currency,
generation and idempotency key are preserved.

Completed historical refunds remain preserved.

### Verification results

- Event management integration: 566/566 passed.
- Full backend suite: 1550/1550 passed.
- Test suites: 51/51 passed.
- Regression corrections: 24/24 passed.
- End-to-end tests: passed.
- TypeScript compilation: passed.
- NestJS build: passed.
- Lint: 92 warnings, zero errors.
- No new database schema changes or migrations introduced
  by this organizer amendment.

### Known limitations and follow-up

- PostgreSQL client dependency deprecation warnings remain.
- Lint warnings increased from 86 to 92 and require comparison
  against the previous checkpoint.
- Concurrent operation tests cover representative races but
  do not establish coverage of every possible interleaving.
- Automatic recovery limitations for certain reclassified
  organizer-conversion refunds remain documented follow-up work.
- Frontend integration remains part of Sprint 9J.
- Final acceptance remains part of Sprint 9K.