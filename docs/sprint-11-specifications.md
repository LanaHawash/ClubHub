# Sprint 11 — Notifications, communication and student portfolio

**Repository:** LanaHawash/ClubHub  
**Baseline:** main, `caa603a8f559edd73561400b800c0bb9ad258578` (verified 22 December 2026)  
**Status:** Business scope approved; implementation pending. This is a specification, not a claim of completed implementation.

## 1. Baseline and implementation strategy

Preserve Sprints 1–10. Use the existing NestJS/Prisma backend and React frontend. The original plan's stories 11.1–11.3 (notification generation, management and dashboards) are extended by the approved features below. Historical specifications in `docs/` remain authoritative except where the companion logic-change document explicitly overrides them.

Evidence is pinned to the baseline commit. Source paths below are relative to the repository. **Verified** means source excerpts were inspected; **located** means the file exists in the recursive tree but its complete transition logic still needs tracing. Proposed new filenames are not existing files. No tests or migrations were executed during planning.

| Area | Existing evidence | Required action |
|---|---|---|
| Notification persistence | `apps/api/prisma/schema.prisma`, EventNotification at lines 1025–1050, recipient and read indexes | Extend/consolidate into general notifications; preserve historical records |
| Notification UI | `apps/web/src/components/DashboardNotifications.tsx`, lines 110–111 disabled delete; lines 207–208 event-specific target check | Enable deletion, generalize targets and labels |
| Student dashboard | `apps/web/src/pages/Dashboard.tsx`, lines 93–94 hook, 364–376 right panel | Preserve layout; add two-sided communication panel and CV entry |
| Staff notifications | `apps/web/src/staff/StaffApp.tsx`, lines 191–198 badge, 316–322 notification page | Generalize existing resource and destinations |
| Homepage | `apps/web/src/pages/Home.tsx`, lines 445–483 sample announcements | Replace sample data, preserve existing section |
| Academic targeting | schema lines 131–162 Faculty, Major.facultyId, UniversityStudent.majorId | Reuse authoritative relations |
| Messaging | `apps/web/src/pages/ClubPage.tsx` line 1553 mailto link | Add internal conversation entry; preserve contact email if useful |
| Attendance | `apps/api/src/modules/events/event-attendance.service.ts` lines 586–768 finalization, PRESENT/ABSENT snapshot | Notify final outcomes only; verify certificate gate |
| Certificates | `apps/api/src/modules/events/event-certificates.service.ts` issueCertificates at 1041 | Emit after successful issuance, not preview |
| Meeting link | `apps/api/src/modules/events/event-management.service.ts` updateMeetingLink at 3004, transition notification around 3143–3156 | Reuse existing transition producer; distinguish first availability and changes |
| Native dialogs | `apps/web/src/staff/BoardAppointmentsPanel.tsx` 505–506; `apps/web/src/pages/ClubPage.tsx` 460–475 | Replace confirmed native confirmations; scan remaining frontend |
| UI primitives | `apps/web/src/components/FigmaUI.tsx` Btn, Chip, SectionHead | Reuse theme; inspect existing modal patterns |

## 2. 11A — Unified notification foundation

Extend the existing event notification infrastructure rather than introduce two permanent inboxes. Inspect all references to EventNotification and shared event producers before migration. Proposed general Notification entity: ID, recipient account, kind, category, title, body, typed target/reference, createdAt, readAt, deletedAt, unique deduplication key. Event ID becomes optional for non-event targets. Preserve legacy IDs, recipients, kinds, references, timestamps and read state. Use an additive migration and compatibility adapter until all consumers are switched; verify row counts and mappings before retiring legacy storage. Never edit applied migrations or reset development data.

Proposed files: `apps/api/src/modules/notifications/{notifications.module,notifications.service,notifications.controller}.ts`, DTOs and producer helper. Register in application module; reuse authentication and active-account guards. Proposed endpoints GET /notifications/me (filter all/read/unread, pagination, unread count), PATCH /notifications/:id/read, PATCH /notifications/me/read-all, DELETE /notifications/:id. Retain legacy event endpoints during migration if needed. Scope every operation to authenticated recipient; deletion is recipient-only soft deletion and must not allow retries to resurrect notices. Stable ordering by creation and ID; read operations idempotent. No automatic historical backfill. Keep notices until deleted.

Extend `useEventNotifications`, `eventNotificationTarget`, `EventNotificationDestination` and `DashboardNotifications` (rename only after all consumers migrate). Typed allowlisted targets for membership, application, payment, nomination, club, event, revision, invitation, refund, certificate, staff action. Opening marks read; destination authorization is independent. Missing or inaccessible target shows themed explanation. Never include meeting URLs, credentials or sensitive provider payloads. Announcements and messages are excluded from this model.

Producer must run within authoritative transaction or durable outbox with retry; unique key uses recipient + business occurrence + kind, not message text. No duplicate notifications on callbacks, repeated saves or scheduler restarts. Combine simultaneous payment and successful activation/seat confirmation; never claim success before authoritative state commits.

## 3. 11B — Business trigger registry

Each row is an approved logical case, not necessarily a separate message. Map to actual committed state changes and existing producers before editing. Unsupported conditional states must be marked not applicable rather than invented. All student destinations are the specific owned record; staff destinations are the existing authorized action panel/record. Concise title/body, amount and currency from authoritative records. Existing event notifications must be preserved or extended, not duplicated.

| IDs | Trigger and recipient | Destination / rule |
|---|---|---|
| M01–04 | Application submitted; free activation; paid activation; renewal — student | Application/membership; combine payment success |
| M05–10 | 7-day and 1-day expiry reminders; effective expiry; early termination; former club opens; closing reminder | Membership/club; eligibility rechecked |
| M11–15 | Window closes affecting unpaid application; application expiry/cancellation; relevant deadline change; archive affecting membership | Application/history; no generic broadcast |
| P01–03 | Membership/event/board payment confirmed | Payment and resulting membership/seat/nomination |
| P04–08 | Definitive failed attempt; deadline reminder; unpaid expiry; cancellation; definitive processing timeout | Retryable obligation stays visible; no premature failure |
| P09–13 | Late capture; reconciliation; capacity invalidation; changed cash deadline; supported provider reversal | Financial record; never imply no money moved if captured |
| R01–04 | Withdrawal submitted/approved/rejected/expired | Withdrawal details |
| R05–10 | Refund entitlement; processing; cash collection availability if supported; completed; failed; reconciliation | Refund details; no invented collection state |
| R11–13 | Exceptional withdrawal deadline reminder/expiry; cancellation refund obligation | Withdrawal/refund; combine related outcomes |
| E01–06 | Free/paid seat confirmed; awaiting payment; payment deadline; registration expiry; capacity loss | Registration; combine P cases |
| E07–10 | Withdrawal completed; invitation received/revoked; organizer assigned | Registration/invitation/organizer record |
| E11 | Organizer removed | No standalone routine notice; other applicable consequence still notified |
| E12–16 | Event tomorrow; first online link available; changed link; event cancelled; pending registration cancelled | Event/access/registration; never embed private URL |
| V01–10 | Proposed revision; freeze; reschedule; location/mode/other material change; rejection; withdrawal; exceptional withdrawal entitlement; resumption | Combine per transition; old approved event remains authoritative until applied |
| A01–02 | Finalized present/absent | Certificate-enabled event only; attendance detail |
| A03 | Unrecorded final attendance | Removed; unmarked becomes absent on legitimate finalization |
| A04–06 | Participant/organizer certificate issued; multiple certificates for same student | Individual certificate or collection for grouped issuance |
| B01–06 | Nomination created; deadline; payment confirmed; qualification completed; expired; cancelled/withdrawn | Nomination; direct appointment has no artificial payment |
| B07–14 | Appointment confirmed; term begins; term ending; ended; early termination; changed position/dates; admin access granted/removed | Board/assignment detail; respect other active assignments |

### Source integration map

Paths in this table are under `apps/api/src/modules/` unless stated otherwise. Located files require full method/transaction tracing before edits.

| Domain | Existing files to extend/check | Integration boundary |
|---|---|---|
| Membership | `membership-applications/membership-applications.service.ts`, `membership-lifecycle.service.ts` in same folder; `clubs/membership-window-reconciler.service.ts`, `clubs/clubs.service.ts`, `clubs/club-eligibility.service.ts` | Effective lifecycle/window transition, eligibility and renewal |
| Board | `clubs/board-appointments.service.ts`, `board-nominations.service.ts`, `club-admin-assignments.service.ts` in same folder | Actual appointment/nomination/assignment changes |
| Payments | `payments/payment-confirmation.service.ts` (confirmOrdinaryPayment), `board-payment-confirmation.service.ts` (confirmBoardPayment), `event-payment-confirmation.service.ts` (confirm), `payments.service.ts`, `board-payments.service.ts`, `event-payments.service.ts`, `online-payments.service.ts`, `event-online-payments.service.ts`, `payment-provider-events.service.ts`, `event-payment-provider-events.service.ts` | Committed outcome, not request initiation; existing capacity producer |
| Expiry | `payments/event-payment-expiration.service.ts`, `event-payment-expiration.scheduler.ts`, `simulated-payment-timeout.service.ts` | Definitive expiry/timeout |
| Refund | `payments/event-refunds.service.ts` (confirmCashRefund), `event-online-refunds.service.ts`, `event-refund-provider-events.service.ts`, `event-withdrawal-expiration.service.ts`, `event-withdrawal-recovery.scheduler.ts`; `events/event-withdrawals.service.ts`, `event-cancellation-settlement.service.ts` | Authoritative refund/withdrawal transitions; reuse financial notifications |
| Events | `events/event-registrations.service.ts`, `event-registration-lifecycle.service.ts`, `event-invitations.service.ts`, `event-organizer-participation.service.ts`, `event-management.service.ts`, `event-approval.service.ts`, `event-revisions.service.ts`, `event-revision-decisions.service.ts`, `event-cancellation.service.ts` | Existing transition and recipient rules; preserve freeze/approval/refund logic |
| Attendance/certificates | `events/event-attendance.service.ts`, `event-certificates.service.ts`, `event-certificate-configuration.service.ts` | Final snapshot and successful issuance only |
| Shared producers | `apps/api/src/shared/events/event-transition-notifications.ts`, `event-capacity-notifications.ts`, `event-financial-notifications.ts` (imports verified); locate recipient helpers | Central adapter and deduplication; enumerate every caller |
| Supervisors | `supervisors/supervisors.service.ts` | Assignment changes within current authority |

### Staff registry

Club administrators: collaboration invitation received/accepted/declined, collaborator removed, event approved/rejected/published, revision consent required/approved/rejected, cancellation recommendation and decision, actionable cash payment/deadline (summarize high volume), refund action/failure, reconciliation, operational registration window opening/closing, attendance ready, certificates ready, applicable expense deadline, assignment changes. Supervisors: assigned event/revision/cancellation requiring review, changed proposal requiring renewed action, assignment added/removed. Deanship: event/revision/cancellation requiring decision, nomination expiry, insufficient administrator coverage/no effective administrator, upcoming coverage risk, financial exception only within existing authority. No routine per-student registrations, no ordinary student payment notices to supervisors, no message or announcement notices. Deep link to existing invitation, finance/refund, approval, roster, certificate or assignment panel. Recheck current authorization.

## 4. 11C — Automatic reminders

Reuse existing scheduler and lifecycle reconciliation patterns; proposed reminders service with persisted occurrence keys. Run independent of frontend/login; transactionally revalidate current state and deadline. Do not send obsolete reminders after deadline changes, renewal, payment, withdrawal or cancellation. No historical flood at deployment; establish activation watermark and process only currently relevant reminders. Use existing authoritative timezone; test boundary instants and restart/concurrency.

| Reminder | Timing and eligibility |
|---|---|
| Membership expiry | 7 days and 24 hours before; effective expiry notice; suppress if renewed |
| Former club renewal | Effective registration opening; eligible former members only; if expiry occurs while open, combine with renewal availability |
| Renewal closing | 24 hours before; no already renewed, pending renewal, ineligible or archived club |
| Membership/event payment | 24 hours before actionable deadline; short windows use initial notice and expiry only |
| Board nomination | 24 hours before expiry; still pending |
| Board term | Effective start, 7 days before end, effective end |
| Event | 24 hours before; confirmed participants only, current schedule |
| Exceptional withdrawal | 24 hours before; entitlement still unused |
| Expense submission | 24 hours before existing supported deadline, incomplete only |
| Attendance/certificate | Once actionable after event / issuance available; certificate-enabled events only, incomplete work only |

No notifications for mere views/downloads, minor copy edits, draft saves or every newly published event. Online link first addition and real change notify currently authorized participants; same URL save does not. Invitations reflect current access information under existing authorization.

## 5. 11D — Student payment panel

Keep pending cash/online obligations, processing, confirmed, refunded and captured/reconciliation records. Hide finalized failed/expired/cancelled unpaid obligations and failed attempts without transfer from primary panel. If an attempt fails but obligation remains retryable, keep obligation. Preserve all database records, staff finance history and related application/registration details. Inspect `Dashboard.tsx`, `Payment.tsx`, `EventPaymentHistory.tsx`, `EventPaymentPanel.tsx`, `MembershipApplications.tsx`, `BoardNominationMembership.tsx` and their API clients. Do not globally filter staff payment endpoints. Pending entries retain amount, purpose, deadline and authorized payment/retry action. Test late capture and refund cases.

## 6. 11E — Messaging

New conversation/message persistence and API; no dedicated models were identified in earlier schema review. Recheck full schema before migration. One conversation per student and club, unique pair; message stores actual sender account, side, plain text, timestamp; read state per authorized viewer (recommended per-account read cursor for staff, independent student cursor). Student may initiate with active club without membership; authorized current club admins may reply; student may reply repeatedly. No arbitrary admin-initiated outreach, attachments, student-to-student chat or supervisor/Deanship access by default. Former admins lose access immediately; history stays with club. Student sees club name; internal author retained. Archived club conversations read-only where existing access permits (implementation default).

Proposed `modules/messages/` controller/service/DTOs: list conversations, list paginated messages, create/find conversation, send, mark read, unread count. Enforce ownership/current assignment on every operation; validate length, escape content, rate limit and prevent duplicate send on retry. No persistent notification on message receipt. Badge counts unread messages, not conversations. Use polling/refresh initially (implementation default), no websocket requirement.

Extend `ClubPage.tsx` contact action, `Dashboard.tsx` right panel with bell/envelope flip and reduced-motion support, `ClubAdminDashboard.tsx` and `ClubAdminInbox.tsx` with separate Messages and Notifications entries/badges while retaining invitations. Inspect `StaffApp.tsx` and `DeanshipApp.tsx` for existing messaging surfaces; do not invent Deanship private conversation authority. Clear account-scoped caches on logout/switch.

## 7. 11F — Announcements

New Announcement persistence, audience relations and Deanship-only management API. Fields: title, content, category, normal/important priority, optional safe link, author, status (draft/published/withdrawn), publishedAt, optional displayUntil, role/faculty/major targets. Expiration derived from current time; retain history. Draft editable/deletable; published immutable; correct by withdraw and republish. Categories academic calendar, policy, registration, opportunities, operations, staff instructions/general public-safe institutional notices. No confidential content, individual transactions or club advertising.

Visitors see all published non-expired announcements. Authenticated homepage shows matching all-users, roles, faculties or majors (OR across selected targets; no duplicates). Faculty/major targeting uses UniversityStudent -> Major -> Faculty. Targeting is personalization, NOT confidentiality because public visitors see all. Validate IDs and audience combinations; no individual targeting. Expired/withdrawn/draft invisible on homepage. Optional display-until must be after publication; enforce server-side even without scheduler. No notification records, read badges or dashboard announcement panel.

Extend `Home.tsx` sample announcement section (445–483); preserve homepage design and replace hardcoded content with API. Extend actual Deanship navigation/routing (`StaffApp.tsx`, `deanship/DeanshipApp.tsx`, `App.tsx` — inspect which is mounted) with management page. Reuse `university/university.service.ts` and academic lookup APIs. Proposed `modules/announcements/` and `staff/AnnouncementsManagementPage.tsx`. Public list endpoint with optional authenticated identity; do not treat invalid credentials as anonymous. Staff list includes history; publish/withdraw require authorization and themed confirmation.

## 8. 11G — CV builder

New My CV entry in student dashboard; reuse `ClubFolders.tsx` where appropriate. Source verified data from `events/student-event-activity.service.ts`, `student-certificates.service.ts`, membership history and board appointment queries, `students/students.service.ts`. Do not equate registration with attendance. Include actual historical/active membership, effective leadership, verified attendance, verified organizer participation, issued certificates. Exclude pending nominations, future registration, withdrawn/expired/unattended events. Events without verified attendance cannot be automatically claimed as attended; student may add manual experience separately. Do not fabricate verification for non-certificate events.

One saved draft per student (initial scope), selected/reordered verified entries and editable descriptions, manual GPA, expected graduation, contact, summary, education additions, skills, languages, projects, internships and LinkedIn URL. Official name/major/university and verified facts remain protected; selection/hiding allowed. Manual claims distinguishable within builder. Revalidate referenced records on preview/export; handle missing/revoked records explicitly. Avoid duplicate workshop/certificate entries by default. No AI dependency; AI writing deferred to Sprint 13. LinkedIn URL and simple sharing assistance only; no authenticated posting or GitHub integration.

Proposed `modules/cv/` service/controller/export providers and draft schema; student-only read/write/preview/export. One professional ATS-friendly template, PDF and editable DOCX generated from same normalized draft. Investigate `events/certificate-pdf.service.ts` and `certificate-chromium-renderer.service.ts` for reusable rendering infrastructure without coupling CV to certificate issuance. DOCX must contain real paragraphs/headings/lists and editable hyperlink, not screenshot. Use maintained Node document library after dependency review. Validate links, escape content, prevent remote-resource injection, set safe filenames and correct MIME types. No public CV URL; no change to verified source records. Exported Word copy freely editable, not official transcript.

## 9. 11H — Frontend integration and themed feedback

Confirmed native calls: `staff/BoardAppointmentsPanel.tsx:506` endAppointment and `pages/ClubPage.tsx:475` cancel cash application. Full scan still required: `git grep -n -E '(confirm|alert|prompt)[[:space:]]*\(' -- apps/web/src` plus aliases/AST review. Inspect existing `CashPaymentConfirmationModal.tsx`, `BoardNominationWithdrawalModal.tsx`, `EventAdminUI.tsx`, `FigmaUI.tsx` and other modal patterns. Reuse or create shared confirmation/form/toast components. Preserve cancel semantics, async loading, error handling, focus restoration, keyboard accessibility, no double submit. Destructive operations show accurate consequences; attendance finalization shows present/absent counts and explicit confirmation (including all absent). No ordinary native browser dialogs; browser security/file pickers exempt.

Audit existing dashboards, not rebuild: `Dashboard.tsx`, `ClubAdminDashboard.tsx`, `ClubAdminOverview.tsx`, `SupervisorOverview.tsx`, `DeanshipOverview.tsx`, `StaffApp.tsx`, `DeanshipApp.tsx`, overview hooks and routes. Verify real data, permissions, navigation, loading/empty/error states, refresh after actions, disabled placeholders and statistics. Add backend operations only for actual approved gaps. Preserve Figma styling; latest Figma not independently inspected here.

## 10. 11I — Acceptance and regression gates

Before coding: sync from pinned main, inspect package scripts, full schema and migration history, enumerate all producer callers and lifecycle methods; classify registry cases Existing/Extend/New/Combined/Not applicable. Record exact method and transaction for every case in implementation checklist. Do not claim unsupported states. Run baseline tests against isolated clubhub_test, never development DB. Backup development DB before applying additive migrations; verify migration checksums and legacy notification counts.

For each milestone add unit/service and HTTP authorization tests, frontend tests where supported, and manual acceptance. Required scenarios: cross-account notification access denied; mark/read-all/delete idempotent; migration preserves history; callback/restart concurrency no duplicate; renewal suppresses stale reminders; deadline change and late capture; pending panel visibility; refund success/failure; revision freeze and applied schedule; first/changed/same online link; attendance present/absent only on certificate events; successful issuance only; former admin denied messaging; independent unread badges; visitor sees all public announcements, logged-in faculty/major OR filtering, expiry boundary, draft/withdrawal exclusion; non-Deanship writes denied; CV verified facts protected, PDF/DOCX parseable and editable, unauthorized export denied; native dialog scan clean; role navigation and existing Sprint 1–10 workflows pass.

Run existing backend and frontend build/test/lint scripts as defined in package.json; record exact commands/results. Verify clean database migration and upgrade from existing data. Manual web walkthrough all four roles. Android push, mobile UI parity, AI and advanced integrations deferred. No release claim until tests pass.

## 11. Remaining baseline verification (implementation entry gate)

This review verified the main SHA, non-truncated repository tree and selected source excerpts, including actual native dialog calls, homepage samples, schema academic relations, notification UI and attendance snapshot logic. It did not read every service body or every historical specification anew, exhaustively scan all frontend source, run tests, inspect local database, or retrieve latest Figma. The source map is a concrete starting point, not an exhaustive verified method-level crosswalk. Resolve these gaps before implementing each affected milestone; no business decision needs reopening unless actual code conflicts with approved rules. Proposed API names, migration adapter, polling, per-account staff read cursor and archived conversation behavior are engineering defaults, not separately approved policies.
## Sprint 11 Scope Amendment — Student CV Deferral

Decision date: 31 December 2026

### Retained in Sprint 11

- Student CV database foundation.
- Reusable CV draft persistence and validation.
- Student achievement source retrieval.
- Achievement eligibility and categorization.
- Existing CV backend authorization and tests.

### Deferred to Sprint 13

- Student-facing CV builder.
- Reusable personal and academic information interface.
- CV generation, editing and live preview.
- Professional CV templates.
- PDF and DOCX export.
- AI-assisted CV generation and refinement.

### Implementation constraints

The existing CV backend foundation shall remain intact
and available for reuse during Sprint 13.

The student-facing CV feature shall not be required
for Sprint 11 acceptance or completion.

Previously approved CV requirements remain valid
unless explicitly revised during Sprint 13.

This amendment supersedes earlier Sprint 11 delivery
requirements for the deferred CV components.