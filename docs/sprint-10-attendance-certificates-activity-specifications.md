# ClubHub — Sprint 10 Attendance, Certificates & Event Activity History
## Technical specification, implementation plan, frontend migration ledger and acceptance contract

**Date:** 15 December 2026
**Status:** Business decisions approved; technical contract proposed for implementation; exact Figma mapping pending source access.
**Baseline:** `main` at `010cc37bd8d6d08a8f704d0778f8ec71e19775c0` (all three remote branches were identical at the previous planning check).
**Companion:** `sprint-10-logic-changes.md`
**Goal:** Close the event lifecycle with verified attendance, earned certificates and event-exclusive student history.
**Demo:** A primary or collaborating administrator checks in a participant; the primary administrator finalizes attendance after conclusion and issues certificates; the student views and downloads the correct certificate and sees the event in the profile history/calendar.

## Contents
1. Authority and baseline
2. Authoritative business workflows
3. Time and read models
4. State machines
5. Prisma design and migration
6. Backend architecture and transactional algorithms
7. API contracts, DTOs and errors
8. Permissions
9. Figma source-to-GitHub implementation ledger
10. Staged implementation
11. Acceptance and evidence
12. Future sprints and exclusions
13. Technical assumptions and sign-off
14. Source traceability

## 1. Authority and baseline
### 1.1 Priority order
The seven decisions approved by Lana in Sprint 10 planning govern this sprint. The latest approved Sprint 9/8/6/5 amendments govern inherited behavior unless explicitly superseded. The original sprint plan provides story scope. Actual source determines implementation baseline, not business-policy authority. The newest Figma Make project governs visual design; mock state is not authoritative business logic. Conflicts must be recorded, not silently resolved by changing prior rules. Keep historical documents unchanged.

### 1.2 Confirmed existing implementation (not Sprint 10 work)
* `Event` already contains `startsAt`, nullable `endsAt`, calendar fields, `deliveryMode`, `issuesCertificate`, `registrationOpen`, `revision`, cancellation and legacy provenance fields. Published state is `PUBLISHED`, not a new `APPROVED`/`COMPLETED` enum.
* `EventRegistration` already links event and account, is unique by event/account, tracks generation, participation type, confirmation, payment, eligibility and cancellation. `EventRegistrationHistory` provides immutable transitions. `EventInvitation` stores event, registration, generation, revision, kind, digest/protected credential fields, issuance and revocation timestamps.
* Roster service already distinguishes primary admin, collaborator admin, supervisor and Deanship, with student name, university ID, major, registration state, filters, pagination, counts and CSV. Only primary administrator receives financial detail. Do not broaden existing financial disclosure.
* Invitation service already validates active student ownership, confirmed status, generation, revision and revocation, and reveals protected credentials only to the owner. QR format is `clubhub:invitation:v1:<opaque-token>`; tokens are random 32-byte base64url, SHA-256 digested; short codes are eight characters from `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`. Stored short-code field is compared to a digest by the inspected invitation service; inspect protection helpers for exact lookup algorithm, never assume plaintext.
* Invitation eligibility rejects cancelled, legacy historical, nonpublished or registration-disabled events; online confirmed participants get private links even when certificates are not offered; in-person QR requires certificate configuration. Preserve this behavior.
* Registration lifecycle revokes obsolete invitations and reconciles current confirmed invitations under event locking. Existing organizer synchronization, revisions, cash/online payment, capacity, refunds, archive guards and notifications remain intact.
* No Attendance or Certificate model in inspected baseline schema. No independent live DB or runtime verification performed. Sprint 9 acceptance report records 1,581 backend, 183 frontend and one E2E test passed; this is historical reported evidence, not a fresh run.

### 1.3 Source paths (concrete)
`apps/api/prisma/schema.prisma`; `apps/api/src/modules/events/event-roster.{controller,service}.ts`; `event-invitations.{controller,service}.ts`; `event-registration-lifecycle.service.ts`; `event-organizer-participation.service.ts`; `event-time.ts`; `apps/api/src/shared/events/event-lock.ts`, `event-invitation-credentials.ts`, `event-invitation-eligibility.ts`, `event-invitation-protection.ts`, `event-invitation-lifecycle.ts`; `apps/web/src/App.tsx`. Inspect current module wiring, student registration reads, PDF/card helpers, notification infrastructure, migration history, shared API types, and actual web component paths at the first stage; do not invent verified paths.

## 2. Authoritative business workflows
### 2.1 Attendance configuration and eligibility (10.1)
| Published event | Attendance method | Certificate |
|---|---|---|
| In-person, certificate enabled | QR or short code only | Eligible verified participants |
| Online, certificate enabled | Manual only | Eligible verified participants |
| In-person, no certificate | None | None |
| Online, no certificate | None; private meeting link remains | None |

Confirmed ordinary attendees and confirmed organizers qualify for attendance. Pending payment, expired, cancelled, revoked or obsolete registration generations, unregistered students and cancelled events do not. Organizer participation is free and excluded from ordinary capacity; attendance does not change that. Payment and a meeting-link click are never proof of presence. Preserve informational/no-registration event semantics and legacy exclusions; do not invent registrations or invitations for them. A certificate-enabled event with no registration/invitation path is a configuration conflict to resolve with existing submission rules before implementation, not an exception allowing manual in-person check-in.

### 2.2 In-person check-in
Authorized primary or accepted collaborator admin selects event and scans existing QR or enters short code. Server validates actor, current published event, schedule, open attendance, current confirmed registration, credential kind, event ID, generation, current revision, revocation and integrity. Record presence with method, actor and server timestamp. Show actual participant and success using approved UI. Repeat valid check-in returns already recorded without changing original attribution or adding another row. Invalid/cross-event/stale credentials fail without exposing unrelated identity. QR or short code mandatory: no roster toggle, bulk mark, student self-check-in, manual override, Deanship override or fallback based solely on ID/name. Phone unavailable means participant must still provide a valid credential. Do not generate new parallel QR systems.

### 2.3 Online attendance
Authorized primary and accepted collaborator admins mark confirmed participants present manually; no QR or short code. Proposed technical default: allow correcting online presence before finalization, record last actor/time and never modify after lock. No automatic attendance via link clicks, payment, connection duration or external meeting-provider integration. No bulk mark-all unless exact design and approved logic support it.

### 2.4 Finalization and timing (D10-01,02,06)
Attendance opens inclusively at event start and remains available after conclusion until primary administrator finalizes; no fixed post-event deadline. Proposed sequencing: finalization is available only after conclusion, is irreversible in ordinary workflow, and does not issue certificates by itself. No reopening endpoint. Before finalization unmarked participants are NOT_RECORDED; afterward eligible unmarked participants are ABSENT (derived). Finalized but not issued is distinct from issued. No scheduled auto-finalization. Cancelled events cannot collect/finalize/issue. Resolve any existing post-start cancellation/revision loophole at baseline; do not silently alter approved Sprint 9 behavior.

### 2.5 Certificate issuance (10.2)
After conclusion and finalization, primary administrator explicitly initiates one batch for all eligible present participants. No per-student selection, automatic clock-triggered issuance or attendance inference. Both attendee and organizer certificates use the same exact design; content identifies organizer versus attendee from authoritative participation at attendance/issuance, not current board membership. Unique certificate per event/account via registration identity. Persist immutable content snapshot and issuer/time; repeat request returns original batch outcome, including zero-recipient batches, without duplicate rows or changing timestamps. Proposed technical default: record a completed zero-recipient batch and lock; UI should show count before action if existing design supports it. No revocation/reissue/correction workflow in this sprint. An issued certificate survives archival, membership expiration, board turnover and profile/club name changes. Do not create certificates for legacy history without verified attendance.

### 2.6 Student view/download (10.3)
Authenticated student sees own issued certificates, previews actual document and downloads PDF repeatedly. Server enforces ownership, private cache policy and content type; no public verification endpoint or share link. PDF must use exact approved template, correct recipient name, event title, date, organizer/attendee wording and other fields actually present in design. Store snapshot of all rendered values and template version; rendering must not query mutable current labels for historical content. Do not expose credential, payment or unrelated profile information. Reuse existing document infrastructure only after inspecting it; never substitute membership-card design.

### 2.7 Event-exclusive activity (10.4)
Actual Student Profile (not dashboard) event history and calendar use authoritative event data for all existing categories (workshops, seminars and others). Include confirmed/pending/expired/cancelled registration states, organizer participation, verified attendance and earned certificate as relevant to existing UI; retain historical transitions without duplicate event cards. Registration is not proof of attendance. For noncertificate events attendance is NOT_APPLICABLE; no false attended label for past events. Organizer participation describes assigned event role, not proof of attendance. Preserve cancelled/withdrawn history with truthful status; do not expose candidate revisions, private meeting links, credentials or other students. No memberships, applications, payments, renewals, cards, membership expiry or board appointment history; existing Clubs and membership-card areas (including expired stamp) remain separate and unchanged. No new ActivityHistory table.

## 3. Time and read models
Use authoritative published schedule and existing event transaction time/locking conventions. `Asia/Hebron` for calendar dates, explicit-offset ISO instants for APIs; never use browser time to authorize writes. At `now == startsAt` recording opens. At `now == effectiveEnd` finalization/issuance may open if existing conclusion semantics agree. Inspect current event conclusion helper (including nullable end and multiday/legacy behavior) used in expense flow and reuse it; no invented fallback or guessed duration. Missing/unreliable schedule fails closed. Registration cutoff is not attendance cutoff; preserve existing payment grace, registration freeze, organizer reconciliation and invitation rules. Read flags derived server-side: `canRecord`, `canFinalize`, `canIssue`, `attendanceState`, reason where disabled. Paginate/filter consistently, use stable ordering with ID tie-breaker. Profile calendar ranges use local date boundaries converted to instants, including multiday overlap; exact UI filters to be mapped from Figma.

## 4. State machines (proposed exact representation)
| Entity/read state | Transition |
|---|---|
| Attendance lifecycle | NOT_APPLICABLE or NOT_STARTED → OPEN → FINALIZED → ISSUED; cancelled blocks actions |
| Participant attendance | NOT_RECORDED → PRESENT; online-only correction may remove presence before finalization; unmarked eligible after finalization = ABSENT |
| Certificate | Not issued → issued once; immutable |

No attendance rows for ineligible/noncertificate participants. A separate derived state such as INELIGIBLE may be used for historical registration rows; do not label them absent. No new EventStatus required. Attendance lifecycle is separate from payment/registration state, and `PUBLISHED` remains historical event status. Finalization/issuance idempotent under transaction lock.

## 5. Prisma design and migration contract
### 5.1 Principles
Add minimal tables with UUIDs, timestamp conventions and restrictive foreign keys. Do not duplicate Event, Account, EventRegistration, invitation, membership, board, payment or notification tables. Preserve generation identity and attribution. Schema below is proposed contract, not generated migration.

### 5.2 Proposed physical fields
| Model | Fields and constraints |
|---|---|
| Attendance | id UUID PK; registrationId FK; generation Int; eventRevision Int; status PRESENT/NOT_RECORDED (or equivalent online correction representation); method QR/SHORT_CODE/MANUAL; participationType snapshot; markedByAccountId FK; markedAt; createdAt; updatedAt; unique(registrationId,generation); optional invitationId FK for QR/short code provenance (no secret) |
| Certificate | id UUID PK; registrationId FK unique; generation Int; attendanceId FK unique; certificateNumber unique; issuedByAccountId FK; issuedAt; snapshot JSON; templateVersion; createdAt; updatedAt |
| Event additions | attendanceFinalizedAt, attendanceFinalizedByAccountId FK, certificatesIssuedAt, certificatesIssuedByAccountId FK; nullable; named reverse Account relations |
| Reverse relations | EventRegistration attendance records and optional certificate; Account attendance marks/finalizations/issuances; Attendance optional certificate; EventInvitation optional provenance relation |

Use enum `AttendanceMethod { QR SHORT_CODE MANUAL }` with actual Prisma formatting; decide exact online correction representation during 10A without changing business rule. No absence rows required. Certificate number format is technical default, not new visible design; choose stable collision-safe value and display only where template requires. Snapshot fields must include event and recipient identities/names, authoritative date, participation type, relevant club display names, issue date, template version and all design-required assets/values. Avoid unrelated PII; ensure template assets remain available for repeat rendering. Index attendance registration/generation, issuer lookup if useful, certificate lookup by registration and stable ordering. Existing event/account uniqueness supplies one certificate per student/event.

### 5.3 Constraints beyond Prisma annotations
Enforce attendance/certificate registration and generation consistency, attendance presence at issuance, event/registration/credential revision and event consistency, timestamp/actor pairs, issuance requires finalization, valid method per event type. Use composite FK/check constraints where feasible; otherwise enforce under transaction locks with tests. No cross-row invariant enforced only in UI. Use existing generation history rather than pretending generation is an independent current registration FK. Preserve previous attendance history if an unexpected generation change occurs; do not transfer it to a new generation. Finalization must freeze the eligible attendance set; use existing post-start lifecycle guarantees or explicit snapshot if needed, not current mutable roster at a later issuance request.

### 5.4 Migration staging
Create additive migration, inspect SQL, run on separate test DB and existing-data fixture. No destructive reset, no backfill fake attendance/certificates, no changing old payment or registration data. Verify migrate deploy, Prisma generate, build, rollback/recovery plan and existing migrations. Both developers apply migration after merge on their own dev DB with backup if needed. Do not execute production migration in planning.

## 6. Backend architecture and transactional algorithms
### 6.1 Service boundaries
Proposed `EventAttendanceService`, `EventCertificatesService`, `StudentEventActivityService` and PDF renderer with controllers integrated into existing Nest modules. Reuse roster access and event permission helpers with separate write checks. Existing shared client/types and UI data integration conventions apply; avoid duplicate eligibility logic.

### 6.2 Check-in transaction
Authenticate and validate DTO; rate-limit invalid credential attempts (account/event and appropriate request source; do not log credentials). Lock event and clubs using existing lock order and retry helper. Recheck active admin assignment and current participating clubs, authoritative event state/schedule, finalization, registration and invitation under lock. Parse strict QR prefix/token; digest using existing helper; short code normalize only according to existing alphabet/protection functions, compute correct stored digest and scope by event. Verify current generation/revision, kind QR, nonrevoked and confirmed registration; no candidate version. Insert/upsert presence with unique key, preserve first mark on retry. Return minimal scoped participant and current state. Do not use plaintext lookup or scan client claims as identity. Never generate a replacement credential merely to accept a stale scan.

### 6.3 Online mutation and finalization
Resolve registration to event under same lock; recheck mode ONLINE and certificate enabled, actor scope, current generation and window. Accept explicit present boolean, not a method supplied by caller; proposed false correction clears presence while retaining attribution. Finalize under event lock with primary-only permission and conclusion check; derive eligible set, freeze it and persist finalization timestamp/actor. Repeat finalize returns existing result. Check-in/correction racing finalize must serialize; no successful write after finalization.

### 6.4 Certificate batch
Under same event lock recheck primary authority, concluded/noncancelled event, finalized attendance and batch state. Resolve frozen eligible PRESENT set including organizers, create one certificate per registration with immutable snapshot. Commit rows and batch marker atomically (including zero recipients); failure rolls back all. PDF generation on protected read from committed snapshot (or durable artifact if existing infrastructure demands); no partially issued batch if rendering setup fails. Test template availability before release. Existing notification infrastructure may be reused only if exact approved trigger exists; otherwise hand off certificate-issued notification to Sprint 11, no new notification policy silently added.

### 6.5 Student history and PDF
Read by authenticated account, not client-provided student ID. Combine registration rows, immutable history and matching generation attendance/certificate; expose event-level summaries with lifecycle detail as needed. Preserve historical event identity and role; use existing snapshots for revision changes, do not fabricate unavailable historical data. Stable chronological order, range query for calendar and pagination for history; do not aggregate only current upcoming events. PDF authorization before rendering; no-store; safe filename; escape user-controlled text; avoid remote arbitrary asset fetching. Return same content across repeated requests, including after archive.

### 6.6 Integration safeguards
No new money flows, capacity consumption, membership activation or board authority. Preserve invitation access for legitimate post-end check-in until finalization; verify existing student invitation UI does not hide required credential solely because event ended. Do not widen private link exposure. Ensure organizer sync does not retroactively remove event role after start. Inspect cancellation/revision and archival paths for historical certificate preservation. Use structured errors and scoped DTOs, no token logging. Attribute sensitive operations for Sprint 12 audit handoff without introducing broad audit module now.

## 7. API contracts, DTOs, responses and errors
### 7.1 Conventions
Paths relative to existing API prefix; use actual global validation, authentication, role guards, UUID validation, pagination and error envelope. Names below proposed, not claims endpoints exist. Return server-derived permissions and state. Avoid breaking existing shared types; validate unknown fields, bounded pagination and date ranges.

### 7.2 Preserve existing routes
`GET /events/:id/registrations`, `GET /events/:id/registrations/export`, `GET /students/me/event-invitations`, `GET /event-registrations/:id/invitation`. Existing registration/payment/refund/revision/cancellation and public event routes remain unchanged except additive data needed for approved workflow. No new attendance data in public roster.

### 7.3 New admin routes
| Method/path | Input | Output |
|---|---|---|
| GET /events/:id/attendance | page, limit, search, participationType, attendance status filters | event lifecycle, permission flags, counts, eligible roster and attendance states |
| POST /events/:id/attendance/check-in | `{method: "QR", qrPayload: string}` OR `{method: "SHORT_CODE", code: string}` | participant summary, PRESENT, method, markedAt, alreadyRecorded |
| PATCH /event-registrations/:id/attendance | `{present: boolean}` | online-only current attendance state, markedAt |
| POST /events/:id/attendance/finalize | empty body | finalizedAt, eligible/present/absent counts, alreadyFinalized |
| POST /events/:id/certificates | empty body | issuedAt, issuedCount, alreadyIssued |
| GET /events/:id/certificates | pagination/search as needed | issuance lifecycle, eligible/issued counts, scoped recipient summaries |

Attendance roster must not leak payment values to collaborators/staff. No participant IDs supplied to batch issuance. No manual in-person PATCH, no PUT bulk presence, no reopening route. Read scopes follow section 8.

### 7.4 New student routes
| Method/path | Input | Output |
|---|---|---|
| GET /students/me/certificates | pagination | own certificate IDs, event summary, role, issue date, document availability |
| GET /certificates/:id | UUID | own immutable certificate detail/preview metadata |
| GET /certificates/:id/download | UUID | PDF binary, private no-store, safe attachment filename |
| GET /students/me/activity | pagination, optional from/to, existing category filter if needed | event summaries, authoritative registration and participation, attendance state, certificate reference, schedule and historical transitions as needed |

Use existing template/renderer for inline preview where supported; an additional inline PDF response mode is a technical choice, not new UI. Student does not call admin attendance endpoint to see own attendance; own activity/certificate read supplies it.

### 7.5 Error and UI mapping
| Condition | Expected semantic response |
|---|---|
| Unauthenticated / unauthorized | 401 / 403 according to existing guards; ownership lookup can use 404 to avoid enumeration |
| Malformed UUID, payload, code, range | 400 |
| Invalid/revoked/wrong-event credential | generic invalid credential error; no foreign student data |
| Before start / wrong mode / no certificate / cancelled / legacy / finalized | conflict or existing domain validation convention; stable machine-readable reason |
| Issue before conclusion or finalization | conflict; no writes |
| Repeat valid check-in/finalize/issue | success with idempotent indicator |
| Too many credential attempts | 429 |
| Missing rendering/credential infrastructure | safe server error; no secrets or partial write |

Map these semantics to actual existing error codes rather than introducing a competing response envelope. UI must distinguish invalid code from already recorded, loading, empty, locked and failure states without fabricated success.

## 8. Permissions (backend enforced)
| Role | Scoped roster/issuance overview | QR/code | Online manual | Finalize | Issue | Own certificate/activity |
|---|---|---|---|---|---|---|
| Primary admin | Yes | Yes | Yes | Yes | Yes | Yes as student |
| Accepted collaborator admin | Yes | Yes | Yes | No | No | Yes as student |
| Assigned supervisor | Yes | No | No | No | No | No student route |
| Deanship | Yes | No | No | No | No | No student route |
| Ordinary board member / student | No admin roster | No | No | No | No | Yes |
| Visitor/unrelated admin | No | No | No | No | No | Own student records only if authenticated student |

Active account/current effective admin assignment and accepted collaborator for authoritative revision required. No shared CLUB account role. Read permission never implies write; no supervisor/Deanship override. Archived historical records remain accessible to student owner; staff historical scope follows existing roster policy, do not invent global access.

## 9. Figma source-to-GitHub implementation ledger
### 9.1 Design migration law
Latest authority: https://www.figma.com/make/Hu6QufNMrwAnl6BdL1zUwt/Bootstrap-Imported-Project?t=j7sr0t3xKHQJv2ub-1 . Retrieve exact React source and assets, preserve layout, spacing, typography, colors, iconography, dimensions, responsive behavior, modals and interactions. Replace demo data/actions with actual API state. No visual reinterpretation, invented UI, deleted section or alternate certificate template. Organizer wording is approved content distinction, not blanket layout approval. If a required control/state is absent, identify exact gap and obtain targeted design approval before creating it. No edits to Figma in this planning task.

### 9.2 Screen mapping (provisional, exact file names NOT verified)
| Existing surface | Integration | Design constraint |
|---|---|---|
| Club administration Events / roster | Real attendance roster, counts, scoped controls | Preserve existing structure and search/filter layout |
| QR scanner and short-code input | Camera scan and fallback code call same backend endpoint | Reuse exact scanner/modal; no manual in-person fallback |
| Online event attendance | Manual presence/correction for eligible confirmed participants | Preserve actual online UI |
| Admin certificate area | Finalize and batch issue, count and locked state | Verify actual controls; missing separate finalization UI requires approval or exact existing equivalent |
| Student invitations | Existing QR/short code and private online link | Preserve; ensure post-end credential access until finalized if necessary |
| Student Profile event history | API-backed all-category event records | Not dashboard; no membership/board duplication |
| Student Profile calendar | Actual event schedules/history, state indicators | Preserve calendar and navigation; no membership events |
| Student certificate list/view/download | Exact template and owned PDF | Same design for organizer and attendee |
| Supervisor/Deanship event detail | Read-only scoped oversight where design supports it | No write controls or invented page |
| Student Clubs/membership cards | No Sprint 10 redesign | Preserve expired stamp and all membership behavior |

Earlier Sprint 9 docs named `src/admin/Events.tsx`, `src/pages/Invites.tsx`, `src/pages/Dashboard.tsx`, `src/pages/EventCalendar.tsx` in older Figma; these are historical references, not verified paths in latest imported Make. `apps/web/src/App.tsx` shows existing StudentProfile lazy route; locate actual child components. Prior Figma retrieval returned first 200 of 372 source references and no images; exact attendance/certificate/profile files and template assets remain unverified. Obtain full Make source ZIP or accessible exact resources at 10A, record source path → target component → assets → endpoint → state. Do not treat this preliminary ledger as exact visual sign-off.

### 9.3 Interaction checklist
Loading/empty/error states, camera permission denied and short-code fallback, duplicate scan, invalid/revoked credential, correct timing and disabled controls, manual online correction only, finalization and issuance counts, no attendees, organizer wording, private downloads, history/calendar categories and accurate noncertificate labels. Use actual Figma components where available; missing state design is a targeted blocker, not a license to improvise. Verify browser/device responsive behavior and actual PDF output against exact template. No fake data or fake success in production.

## 10. Detailed stage-by-stage implementation plan
### 10.A — Baseline, migration and attendance backend
Fetch main and verify current branch/clean tree; create feature branch using normal team workflow. Review exact source and outstanding Figma assets in one baseline pass. Confirm time/conclusion and organizer/cancellation invariants, existing guard/lock/credential helper contracts, migration state and shared types. Add models/migration, attendance service/controllers, scoped roster and checks, finalization, tests. Gate: migration applies to test DB; attendance flows and targeted regression pass; no Figma improvisation.
### 10.B — Certificates and PDF
Implement atomic batch, snapshot, duplicate handling, own reads/download and scoped issuance overview. Retrieve exact template before renderer implementation; verify both participant types, archival persistence and PDF. Gate: certificate scenarios and integration tests pass; no mock certificate.
### 10.C — Event-only activity API
Implement student history/calendar data with stable pagination/range and event categories, correct lifecycle and historical semantics. Gate: all relevant event statuses represented truthfully, no membership or board records, ownership tested.
### 10.D — Exact Figma frontend integration
Connect existing admin scanner/code/manual/finalization/issuance and student profile history/calendar/certificate components using shared client. Preserve existing invitation, membership, dashboard and payment UI. Resolve only actual missing design elements with Lana. Mobile follows established sprint policy; assess existing shared clients and record any parity handoff rather than silently omitting required screens. Gate: complete real browser workflows and visual comparisons, correct error states and PDF download.
### 10.E — Regression and closeout
Run full backend/frontend/build/lint and applicable E2E with isolated DB. Verify migration on fresh and existing test fixtures. Demo both modes, organizer, collaborator permission, noncertificate and history, existing payment/refund and expired card. Review coherent diff, update companion with actual implementation evidence, merge via PR/team review; sync personal branches after merge. No per-line approval gates; report one consolidated result per stage with failures fixed or explicit blockers.

## 11. Acceptance test matrix and evidence
| ID | Scenario / invariant |
|---|---|
| T01 | In-person certificate event: valid QR and valid short code check in confirmed participants; organizer included |
| T02 | Wrong event, malformed, revoked, wrong revision/generation, pending/expired/cancelled/unregistered rejected |
| T03 | Repeated/concurrent scan/code produces one mark with preserved attribution; rate limit invalid attempts |
| T04 | Before start rejected; exact start allowed; after conclusion before finalize allowed; missing schedule fails closed |
| T05 | Online manual present/correction works; online QR and in-person manual rejected; noncertificate attendance denied |
| T06 | Primary and accepted collaborator write; unrelated/admin assignment ended, ordinary student, supervisor, Deanship denied; read scope preserved |
| T07 | Finalization only primary after conclusion; repeated finalize safe; competing check-in cannot write after lock; absent derived correctly |
| T08 | Batch only primary after conclusion/finalization; every eligible present participant receives exactly one; nonpresent/ineligible excluded |
| T09 | Concurrent/repeated batch, zero recipients and forced transaction failure; no partial/duplicate issuance |
| T10 | Same template with accurate organizer vs attendee text, immutable snapshot, correct PDF and safe filename |
| T11 | Own certificate list/detail/download; foreign ID denied; private cache; repeat download works after archive/profile changes |
| T12 | Event history all categories, past/current/cancelled/withdrawn and organizer roles; no false attendance, no membership/board records |
| T13 | Calendar date/range/multiday/time-zone, stable pagination, no other student data or secrets |
| T14 | Legacy/no-registration/cancelled events do not fabricate attendance/certificates; existing online links unchanged |
| T15 | Existing capacity, organizer sync, invitation revision/revocation, payment/refund, archival, membership/card workflows pass |
| T16 | Figma exact layout/assets, scanner fallback, online controls, locked/empty/error states, profile not dashboard, expired card unaffected |
| T17 | Migration fresh/existing fixture; no destructive changes; build/lint/shared types and applicable mobile client compatibility |

Use actual Jest/Supertest and real isolated PostgreSQL integration conventions, frontend test framework and existing E2E infrastructure. Do not rely solely on mocked Prisma for concurrency/invariants. Capture commands, commit, test DB name (not credentials), results, migration and known gaps. Run focused tests per stage, full regression at closeout and major integration boundary if warranted. Never claim pass without execution. No production/dev data reset. Definition of done: migration, API rules, tests, real UI where relevant, reviewed PR and demo.

## 12. Future sprints and exclusions
Sprint 11: consider certificate-issued notification, attendance/issuance dashboard summary and protected deep links within general notification/dashboard scope; preserve existing event notifications and dedup rules. Sprint 12: audit sensitive attendance/issuance actions, permission matrix, security hardening, mobile parity and release. No certificate revocation, public verification, external sharing, automated attendance integrations, AI, employment portfolio redesign, separate organizer template, manual in-person override, membership/board activity history or broad notification/dashboard redesign in Sprint 10.

## 13. Technical assumptions, tradeoffs and handoff sign-off
Approved policy: D10-01 through D10-07 in companion. Proposed implementation choices: separate finalization and issuance calls, finalization after conclusion, irreversible finalization, online correction representation, frozen eligible set, zero-recipient batch completion, certificate numbering/snapshot/template version, endpoint names and error mapping, derived absent state, server-side PDF and rate limiting. These are not independently approved UI changes. Validate against actual source and exact design; escalate only genuine business conflicts. No invented time fallback, no new legacy eligibility or post-start cancellation policy. Exact Figma template/control mapping is the primary unresolved blocker; baseline audit is targeted rather than exhaustive. No code, schema, GitHub branch, live database or Figma edits performed by this document. Previous remote synchronization is not local workspace verification. Implementation owner not assigned here.

## 14. Sources and decision traceability
* Repository: https://github.com/LanaHawash/ClubHub/tree/010cc37bd8d6d08a8f704d0778f8ec71e19775c0
* `docs/clubs-platform-sprint-plan.md`, Sprint 10 stories 10.1–10.4 (original scope).
* `docs/sprint-6-membership-applications-payments-specifications.md` and `docs/sprint-6-logic-changes.md` (actual heading structure retrieved; organizational model, not copied business content).
* `docs/sprint-9-logic-changes.md`, D9-13/14/17/18/21/22/23 and previous-sprint crosswalk; `docs/sprint-9-final-acceptance.md` (reported evidence).
* Actual schema, roster, invitation, lifecycle and time source paths in §1.3; credential format and eligibility helpers reopened during document preparation.
* Lana's seven decisions and event-only Student Profile clarification, 15 December 2026 planning conversation.
* Latest Figma Make URL in §9; incomplete retrieval explicitly recorded. Earlier Figma design references are not a replacement for latest source.


## Sprint 10C — Student Activity History and Calendar Implementation Report
- **Completion date:** December 18, 2026
- **Implementation status:** Backend completed and regression verified.
- **Frontend integration:** Scheduled for Sprint 10D.

### Implemented functionality

- Authenticated student activity retrieval through `GET /students/me/activity`.
- Event-only activity history covering all existing event categories.
- Current and historical registration states.
- Registration generations and lifecycle transitions.
- Voluntary and material-change withdrawal history.
- Historical attendee and organizer participation.
- Verified attendance and finalized attendance outcomes.
- Earned certificate references supporting historical v1 and customizable v2 certificates.
- Historical event reconstruction using verified publication approvals, applied revisions and immutable certificate snapshots.
- Preservation of earned activity following supported club archival, membership expiration and board turnover.
- Category filtering and deterministic pagination.
- Calendar date-range filtering using the Asia/Hebron timezone.
- Multiday event overlap and daylight-saving handling.
- Explicit privacy-safe response projections.
- Read-only activity retrieval without payment reconciliation or certificate rendering.

### Database and architecture

The implementation reuses existing database models and lifecycle records. No new database migrations, ActivityHistory tables or external dependencies were introduced for Sprint 10C.

### Defects identified and corrected

**BUG-10C-01 — Original publication history reconstruction**

Implemented historical publication recovery using completed approval rounds, publication timestamps, consistent proposal snapshots and the authoritative applied revision chain.

**BUG-10C-02 — PostgreSQL session timezone conversion**

Corrected the shared event conclusion helper to return epoch milliseconds for date-only conclusions, eliminating the observed session-dependent timestamp decoding error while preserving the existing conclusion priority and Asia/Hebron timezone.

### Automated QA results

| Test suite | Passed | Total |
|---|---:|---:|
| Student activity unit tests | 32 | 32 |
| Student activity integration tests — T12 | 64 | 64 |
| Student calendar integration tests — T13 | 26 | 26 |
| Sprint 10C total | 122 | 122 |
| Full backend regression | 2092 | 2092 |

Full backend regression: 77 of 77 test suites passed.

Backend build and TypeScript compilation passed.

All automated integration tests were executed against the isolated `clubhub_test` database on localhost port 5433.

### Remaining considerations

- Pending registration expiration continues to rely on the existing expiration scheduler.
- Historical information without reliable stored evidence is not reconstructed.
- Historical publication recovery relies on retained approval evidence and existing publication invariants.
- Large participant sets passed functional integration testing; production-scale performance benchmarking remains outstanding.
- The PostgreSQL client.query deprecation warning remains an existing technical maintenance consideration.
- Student Profile activity and calendar integration, Figma alignment and manual browser certificate verification remain scheduled for Sprint 10D.

### Conclusion

Sprint 10C backend implementation and automated verification are complete. All 122 new activity and calendar tests and all 2092 backend regression tests passed. Frontend acceptance verification remains part of Sprint 10D.