# ClubHub — Sprint 9: Event registrations, capacity and financial lifecycle

**Implementation owner:** Zina · **Business owner:** Lana · **Approved rules:** 6 December 2026

**Baseline reviewed:** `main` at `b52813fd573803beae4cafe45d981bf160585c3a` (merge of Sprint 8). This is a planning specification, not a claim of completed implementation. New contracts and names below are proposed implementation targets; existing paths are distinguished explicitly. Read the companion `sprint-9-logic-changes.md` before coding.

- GitHub: https://github.com/LanaHawash/ClubHub.git
- Baseline: https://github.com/LanaHawash/ClubHub/tree/b52813fd573803beae4cafe45d981bf160585c3a
- Figma Make: https://www.figma.com/make/n1jp7qLNGPogwxWy0lVVg0/University-Club-Hub-Interface?fullscreen=1&t=jo5iDdAmS2yZkvRk-1&code-node-id=0-6

## 1. Authority, scope and mandatory working rules

The original `docs/clubs-platform-sprint-plan.md` is historical, not the current complete business contract. Read `docs/sprint-logic-changes.md`, `docs/sprint-5-membership-specifications.md`, `docs/sprint-5-architecture-closeout.md`, `docs/sprint-5d-lifecycle-verification.md`, `docs/sprint-6-logic-changes.md`, `docs/sprint-6-membership-applications-payments-specifications.md`, `docs/sprint-8-events-approvals-specifications.md`, `docs/sprint-8-logic-changes.md`, and `docs/data-integration-tracker.md`. Later approved decisions supersede earlier conflicting ones; never rewrite historical documents to hide deviations. Source code shows implementation, not necessarily correct behavior. If an approved earlier rule conflicts with this specification, stop that slice, show the exact file/line and ask Lana. Do not silently change prior logic.

Sprint 9 delivers registrations (free/paid), automatic board participation, capacity, expiry, roster, withdrawals/refunds, cancellation approval, published-event revisions, archive protection, event finances, invitation generation and necessary event-specific notifications. Sprint 10 implements actual check-in, attendance, certificate issuance and activity history; Sprint 11 general notifications and dashboards; Sprint 12 broad hardening and mobile parity. Do not implement unrelated features, a live payment gateway, shared club login, revenue sharing, waitlist, attendance scanner or fake future features. Maintain shared backend contracts for mobile; check existing mobile structure before deciding the exact mobile integration, following original mobile-trails-web plan unless Lana directs otherwise.

### 1.1 Non-negotiable Figma implementation policy

**Retrieve the actual Figma Make React source before any frontend change. Do not approximate the screenshots, reconstruct the design, substitute components, change dimensions or redesign it.** Lana spent substantial time on the approved design. Preserve exact existing Figma components, colors, typography, widths, heights, margins, padding, icons, assets, responsive behavior, layouts and interactions. Reuse current ClubHub implementations where they already reproduce that design. Compare original source with current web components and port only the missing relevant pieces. Adapt data/handlers to actual typed backend APIs, not Figma's demo store. Do not copy seeded demo users, amounts, fake counts, demo payment confirmation, local mock authorization, random IDs or toast-only success. Never remove an approved visual component simply because it belongs to a later sprint: retain it as a clearly nonfunctional placeholder where applicable. Explicitly authorized deviations only: organizer badge/CTA, withdrawal/refund request and approval controls, cash-refund table and confirmation, cancellation request/recommendation workflow, material-revision freeze/status, archive blocker message, collaborator read-only finance, distinction between organizers and seat occupants, removal/disablement of unauthorized individual removal and demo payment/reminder actions, and actual invitation eligibility. Correct obsolete wording/currency where required by approved logic. No broader visual change is authorized. If access to exact source is unavailable, ask Lana for it; do not invent a substitute. Before marking frontend done, show equivalent screens/states side by side, including responsive sizes, and record any mismatch for Lana's approval.

### 1.2 Partner collaboration protocol

Work in small tested milestones. At start and after every push, inspect the actual GitHub branch and commit rather than assuming local changes exist. Give Zina exact PowerShell commands from ClubHub root, e.g. `code apps/api/src/modules/events/event-eligibility.service.ts`; never tell her to open a file whose existence has not been verified (new paths are marked CREATE). Request terminal output for git state, migration status, test failures, database target safety, CI/build and push verification. For routine successful steps, accept `Passed, next`; on failure ask for complete error output, without secrets. Do not instruct her to overwrite work, reset development DB, force push, delete migration history or copy Lana's DB. Back up her own DB and inspect actual records before manual tests. Each milestone ends with automated checks, git diff review, commit, push and review of remote diff. No frontend work until backend milestone 9I passes. If a test fails, compare it against approved rules: if correct, fix backend; if wrong, document why and fix test. Never weaken assertions, skip tests, mock away concurrency or change expected behavior merely to turn tests green.

## 2. Baseline assessment and verification gate

Direct source inspection at the pinned commit established the following (not a full execution audit):

| Existing evidence | Finding / consequence |
|---|---|
| `apps/api/prisma/schema.prisma` | `Event`, `EventClub`, `EventApproval`, `EventEligibleFaculty`, `EventEligibleMajor`, `EventRegistration`, `Payment`, `PaymentAttempt`, `PaymentProviderEvent` already exist. Do not duplicate. |
| `EventRegistration` | unique `(eventId,accountId)`, indexes `(eventId,status)`, `(accountId,status)`, default CONFIRMED, paymentStatus, amountDue, registeredAt. Default must not accidentally confirm paid registration. |
| `Payment` | Nullable membershipApplicationId and eventRegistrationId; shared methods/providers/status, amount/currency, referenceKey, providerPaymentId, confirmer, attempts. Verify existing SQL XOR constraint. |
| `PaymentAttempt` | nominalDeadlineAt, processingGraceEndsAt, provider/receipt timestamps, failure codes, refundReference, unique idempotency key. Reuse. |
| `PaymentStatus` | AWAITING_CASH, PROCESSING, CONFIRMED, FAILED, EXPIRED, REFUND_REQUIRED, REFUNDED. Do not create parallel payment model. |
| `event-eligibility.service.ts` | Active STUDENT and UniversityStudent; public visibility; active membership across organizer and accepted current-revision collaborators; faculty OR major and membership AND; decimal ILS quote; currently `canRegister: false`. |
| `event-public-state.ts` | PUBLISHED, exact cutoff/start, active participating clubs; historical completed events remain visible. Registration states NOT_REQUIRED/OPEN/CLOSED/UNAVAILABLE. Extend for freeze/full without breaking period semantics. |
| `payment-confirmation.service.ts` | Ordinary membership confirmation checks membership target, explicitly rejects event target, creates Membership transactionally. Preserve it. |
| `payments.service.ts` | Membership cash flow locks and rechecks club administrator authority, prevents self-confirmation, uses frozen amounts. Keep intact; event-specific fulfillment separate. |
| `event-proposal-snapshot.ts` | Snapshot already serializes schedule, content, eligibility, fees, capacity, certificate flag and accepted collaborators. Reuse format, not live mutation during proposed revision. |
| `events.module.ts`, `payments.module.ts` | Existing Nest modules; payments exports services; both import ClubsModule. Avoid dependency cycle via small shared transactional event-core module/helpers. |
| `club-finances.controller.ts`, `club-finances.service.ts` | Existing membership finance endpoint and aggregation; expenses currently null in inspected service. Extend, not replace. |
| Figma `src/store.tsx` | Demo registration, capacity, QR/attendance, expense filing, cancellation. Demo expense helper starts from event start; approved production rule uses event conclusion. Demo individual roster removal and reminder are not authorized. |
| GitHub branch metadata | `main` reported unprotected, contrary to Sprint 0 plan; record and have maintainers address, not a reason to overwrite branches. |

### 2.1 Verify Sprints 0–8 before implementation (9A)

Source paths below are audit targets, not proof of all tests passing. For each, record controller → service → schema/migration → real UI call → test evidence. Review actual latest main and Zina branch; if main advanced, diff pinned commit. Review CI and local test output. Record missing/partial requirements with exact evidence; report blockers before depending on them.

| Sprint | Verify |
|---|---|
| 0 | Health/DB, startup, env, migrations, CI/test scripts, shared errors/time, web/mobile shells; branch protection gap. |
| 1 | `apps/api/src/modules/auth/` login/refresh/logout/me, JWT and role guards; `university/` public faculty/major reads and Deanship writes. |
| 2 | `auth/`, `students/`, `supervisors/` registration/verification/reset/profile, active accounts, role scope. |
| 3–4 | `clubs/clubs.service.ts`, `club-admin-assignments.service.ts`, `board-appointments.service.ts`, `club-eligibility.service.ts`, `public-club-leadership.controller.ts`, labels, images, actual student-account administrator routing. Verify date-bound effective appointments and paid coverage as approved. |
| 5 | `clubs/membership-window-reconciler.service.ts`, `clubs.service.ts`, fee/window models, existing availability/pricing tests. Rolling membership, not academic periods. |
| 6 | `membership-applications/`, `payments/`, `clubs/board-nominations.service.ts`; ordinary and nominee payments, grace, no self-confirmation, quote snapshots, deadlines, retries, idempotence, expiry. |
| 7 | `students/student-photo.*`, `clubs/club-members.*`, membership card components and download utilities, member scope, expiry. |
| 8 | `events/` draft/validation, collaboration revision consent, supervisor+Deanship rounds, public visibility, eligibility and private link, edit/delete limits; `events-http.integration.spec.ts`, `events-management.integration.spec.ts`. Verify all live UI paths and placeholders. |

No full prior-sprint audit or local test execution was performed in preparing this document; 9A is a required gate, not an optional follow-up. No existing row may be treated as real attendance/payment merely because present in a development database.

### 2.2 Start and safely synchronize (PowerShell, ClubHub root)

```powershell
git status -sb
git fetch origin --prune
git branch -vv
git log -1 --oneline origin/main
git log -1 --oneline HEAD
git rev-list --left-right --count HEAD...origin/main
```

Send output. If dirty or divergent, inspect and preserve work; agree on normal merge/rebase approach with Zina before changing branches. On clean synchronized main, use `git switch main`, `git pull --ff-only origin main`, then `git switch -c feature/sprint-9-event-registrations` (if already exists, switch to it, do not recreate). No force push. Inspect `package.json`, `apps/api/package.json`, `apps/web/package.json`, compose configuration, Prisma config and existing test setup; use project's actual package manager/scripts. Example commands only after confirming compose service/user/database names:

```powershell
docker compose ps
New-Item -ItemType Directory -Force backups | Out-Null
docker compose exec -T postgres pg_dump -U clubhub -d clubhub_dev -Fc -f /tmp/clubhub_pre_s9.dump
docker compose cp postgres:/tmp/clubhub_pre_s9.dump ./backups/clubhub_pre_s9.dump
Get-Item ./backups/clubhub_pre_s9.dump
cd apps/api
npx prisma migrate status
npx prisma generate
cd ../..
```

Check exit codes; backup stays local, never commit it or .env. Use Prisma Studio/read-only SQL to inspect Event, EventRegistration, EventClub, Payment, PaymentAttempt, BoardAppointment, Membership, ClubAdminAssignment and statuses/counts. Share redacted counts/IDs only; no password, token, meeting link, database URL or card details. If legacy paid/pending/confirmed registrations exist without trustworthy snapshots, report them before migration; do not infer paid status or issue invitations for historical data.

## 3. Approved business rules (BR9)

| ID | Rule |
|---|---|
| BR9-01 | Only active student accounts with existing university identity can register; public visitors see events, sign in to act. Use existing public visibility and academic OR / membership AND eligibility. |
| BR9-02 | Only PUBLISHED, future, registration-required events accepting registrations, with available attendee capacity, allow new ordinary registration. Informational events have no ordinary registration/payment/attendance. |
| BR9-03 | Active membership of organizer or accepted current-revision collaborator qualifies for member pricing. At ordinary registration freeze tier, amount, currency, eligibility evidence and revision. Membership expiry afterward does not invalidate quote or confirmed seat. Fresh registration after termination re-evaluates. |
| BR9-04 | Free or zero-priced tier confirms immediately. Paid registration starts pending, no seat held. ILS decimal amounts from server only. |
| BR9-05 | Effective board members of organizer and accepted collaborators automatically participate as ORGANIZER, fee-exempt, no capacity usage, no ordinary register/pay/withdraw CTA, no academic attendee restrictions; ordinary board membership does not grant admin rights. One participation per account/event even for multiple clubs. |
| BR9-06 | Synchronize organizer participation at publication and board/collaboration/account/coverage changes until start; preserve historical state at start. New board appointment converts existing ordinary participation, frees its seat and refunds any captured amount. Losing last qualifying board role revokes organizer access; no automatic paid attendee or charge. |
| BR9-07 | Confirmed ordinary attendees alone occupy capacity (free and paid); null capacity is unlimited. First successful transaction wins. No overbooking, even simultaneous cash/online/free/revision operations. |
| BR9-08 | Pending cash/failed-online registrations may remain pending while full; no payment initiation/collection while full. If payment confirmation loses capacity race, reject attempt and cancel affected registration; any captured money refunded. Pending online attempts lose grace entitlement when event becomes full; cannot later revive that attempt even if a seat opens. |
| BR9-09 | Nominal payment deadline equals registrationDeadlineAt. Cash/new online initiation/new registration and ordinary withdrawal require now strictly before deadline and start. Cash has no grace. |
| BR9-10 | Online initiated before cutoff may finish within 30 minutes, capped strictly before event start, only if capacity remains and attempt was not invalidated. On full, cancellation, stale generation or other ineligible success, reconcile/refund captured funds, no seat. |
| BR9-11 | Student can cancel own free confirmed or unpaid cash/failed-online registration before cutoff; cannot cancel unresolved online payment. No arbitrary organizer removal of any individual. |
| BR9-12 | Confirmed paid student may request withdrawal before cutoff. Primary organizer approves/declines; approval alone does not release seat. Physical refund confirmed by authorized admin or verified online refund success cancels registration and releases seat atomically. |
| BR9-13 | If approved voluntary cash refund not collected by cutoff, expire request and keep confirmed registration/seat; no fictional debit. Online refund started before cutoff can reconcile afterward; do not reopen cancellation after deadline. |
| BR9-14 | Primary organizer only collects cash and handles refunds/expenses. Two effective admins use own accounts; no self-confirmation. Collaborators and assigned supervisors and Deanship view roster and event financial information read-only, no ordinary money operation. Unrelated roles denied. |
| BR9-15 | Primary organizer receives all event income/expense entries in its balance. Collaborator sees informational aggregate outcome only, no duplicated ledger. |
| BR9-16 | Seven days after event conclusion to enter expenses; after filing or cutoff lock expense edits. Refund obligations may settle after lock. |
| BR9-17 | Primary organizer cancellation requires Deanship approval; supervisors and accepted collaborator admins may recommend to both; organizer acceptance forwards request, never bypasses Deanship. Deanship can cancel directly with reason. Cancellation irreversible. |
| BR9-18 | Whole-event cancellation cancels all participation immediately; free/unpaid no refund; captured payments fully refunded; processing reconciled, refund if captured; physical refunds marked due until actually returned, may complete after cutoff. Notify affected students. |
| BR9-19 | Minor title/description corrections and cover edit permitted without reapproval; meeting-link update keeps Sprint 8 exception. Material schedule/venue/mode/capacity/collaborator/certificate change uses separate proposed revision; current approved version remains visible, new registrations and payment initiation/cash confirmation frozen. |
| BR9-20 | Fees, free/paid configuration and academic/membership eligibility immutable after first publication. Capacity cannot decrease below confirmed ordinary count; check at submit and commit. No repricing confirmed or pending quotes. |
| BR9-21 | Material proposal requires applicable collaborator consent and current supervisor/Deanship approvals; rejection restores old operation subject to cutoff. Reconcile already-processing payments safely against old approved terms; recheck capacity before applying revision. |
| BR9-22 | Notify affected confirmed participants of material changes; permit exceptional withdrawal/full refund before revised start even if ordinary cutoff passed. Existing seats retained until refund completes. |
| BR9-23 | No archive while club organizes or is accepted collaborator of active upcoming event; resolve/cancel event first. Protect historical records. |
| BR9-24 | In-person certificate event: confirmed attendee/organizer gets secure QR+short code. Online event: confirmed participants receive private meeting-link invitation; manual attendance only for certificate online events in Sprint 10. In-person no certificate: no invitation/attendance. |
| BR9-25 | Attendance mandatory for certificate; scan or short code for in-person; online certificate manual attendance. Sprint 10 issues certificates after event concludes only for actually attended participants. No automatic certificate for board role. |
| BR9-26 | Automatic event-specific persisted notifications only; no organizer manual reminders. General notification system deferred; maintain trigger inventory. |

### 3.1 Technical defaults (implementation decisions, not additional Lana approvals)

Use university time conventions in existing `event-time.ts`; compare exact instants on server (strict `<` cutoff), not device time. Expense conclusion uses endsAt, else end of local endDate, else existing hasEventEnded convention (start if no end). Seven days = 168 hours after that instant; verify legacy date-only handling. For cancellation before event, no fabricated expense window: existing refund obligations remain payable; if actual pre-cancellation expenses need reporting, flag for Lana rather than invent accounting policy. Exceptional material-change withdrawal window starts at approved revision application and ends at revised startsAt, no ordinary reopening. Existing cash refund requests already approved remain tracked, avoid overlapping refund obligations. During freeze, ordinary cancellation may proceed if deadline not passed; expiry follows existing cutoff; revision does not silently extend old registration deadlines. A changed cutoff is material; use existing approved validation, no new enrollment after start. Treat change to registration-required flag after publication as immutable technical default to avoid invalidating existing participants; if needed request Lana approval. No published revision or cancellation request may race to overwrite terminal state. Rejected proposals can be corrected/resubmitted in a fresh round. No new participant after start; organizer membership loss before start cancels organizer record without converting automatically to attendee. If an already-paid attendee becomes organizer, refund independent of organizer access and preserve payment evidence. No self-refund confirmation; another effective organizer admin handles it. These defaults are explicit so Zina can flag conflicts rather than guessing.

## 4. Workflows and state transitions

### 4.1 Student registration and organizer synchronization

Public card/modal uses actual event detail and availability. For signed-in student load existing personalized quote plus own participation. Render organizer badge first (even if full, no ordinary payment); confirmed attendee state next; pending payment with appropriate continue/cancel controls next; otherwise eligible CTA or reason. Guest sign-in, informational no CTA. On POST server locks event, checks active identity/public state, capacity, latest eligibility and board status using transaction; deduplicates existing live record, never overwrites frozen quote. Create new generation of same registration row only after prior terminal attempt/refund resolved. For zero price set CONFIRMED and NOT_REQUIRED; paid PENDING_PAYMENT and PENDING; snapshot nominal cutoff, revision and tier. Generate invitation when eligible and confirmed. Student dashboards/calendar/profile show server-derived own registrations and organizers, not demo counts. Organizer sync: collect effective appointments with existing date/coverage rules in organizer+accepted collaborators; dedup accounts; reconcile on publication/revision, board mutations, scheduled start/end/coverage transitions and lazy read/write reconciliation (job is safety net). Persist role and qualifying club IDs; revoke stale invitations. Historical events never automatically backfill organizers. Informational events can still appear as board duties, with no ordinary invitations or attendance.

### 4.2 Payment flow

Choose cash or online using existing PaymentSelectionModal/PaymentUI; event-specific payment routes. Cash selection creates/reuses one AWAITING_CASH payment; no seat; show amount/deadline and no guaranteed seat. Primary admin confirms only after receipt, capacity check before collecting in UI and authoritative lock at confirmation. If race after physical receipt, do not mark paid/confirmed seat; record/refund received money rather than hide it. Online initiation creates/reuses logical payment and one unresolved attempt, frozen amount; provider call outside long DB lock using idempotency reference. Use simulated provider only; no real card data. Verified callback routes by exclusive target, not client-provided type. Event fulfillment locks event and registration, checks generation, deadlines, capacity, payment amount/currency, cancellation/freeze and attempt invalidation. During freeze pre-existing attempts may settle under old approved terms, not proposed terms; invalidate if full. Atomically confirm payment and registration and create notification/invitation. On failed outcome leave pending if eligible and before cutoff, allow retry. No new attempt if unresolved/unknown; repeat callback harmless. On full mark other active attempts permanently invalidated in same event transaction; pending cash may remain until cutoff. Provider success on invalidated/expired/cancelled attempt creates refund obligation and never resurrects seat. Preserve provider event receipt and verification. Expiry job closes unpaid and uninitiated payments at cutoff, qualifying in-flight attempts at grace end; query/read reconciliation prevents stale state if job late. No membership activation from event target.

### 4.3 Withdrawals

Free confirmed -> cancelled and release seat, pending unpaid -> cancelled, failed attempt history kept. Paid confirmed -> withdrawal REQUESTED; organizer APPROVED (refund due) or DECLINED (confirmed remains). Approved cash student notified to collect before cutoff; organizer clicks confirmation modal only after repayment; atomic refund completed + registration cancelled + seat released. Approved online initiate provider refund with idempotency; verified success same atomic transition. Refund failure leaves obligation and seat intact; retry safely, no double refund. Expire uncollected voluntary cash request at cutoff and retain confirmed seat, unless whole-event cancellation or material-change exception supersedes it. Reject new ordinary request at cutoff; a previously initiated external refund still reconciles. Cancelled registration keeps history, invitation revoked. No admin arbitrary removal/reject button. A student may re-register before cutoff only once prior payment/refund is resolved, new quote/generation.

### 4.4 Cancellation

Supervisor/collaborator sends reason to primary organizer + Deanship. Primary may decline recommendation (does not restrict Deanship) or forward as formal request. Primary may independently request with reason. Deanship approves/declines, or directly cancels with reason. Request/recommendation alone does not cancel; current event remains operational unless material freeze applies. Actual cancellation locks event, sets CANCELLED, reason/actor/time, supersedes revision and pending requests, cancels registrations including organizers, revokes invitations, invalidates attempts, creates exactly one full-refund obligation per captured payment (merge existing withdrawal obligation), notifies recipients. Paid cash refund table separate from registration roster; confirm physical refund individually, irreversible after actual completion. Online refunds provider-backed, processing/failure visible and retryable. Cash refunds can complete after cutoff/start; no seat restored after cancellation. No normal cancellation after event concluded (technical boundary; extraordinary cases report to Lana). Preserve event in authorized management/history.

### 4.5 Published revision

Keep current Event row and accepted EventClub rows as public approved truth. Proposed snapshot contains all candidate material fields and candidate participants; new consent/approval round stored separately, do not mutate live revision/collaborators during review. Freeze new registration/payment initiation/cash confirmation at proposal submission; minor corrections and meeting-link updates must not be accidentally overwritten by stale candidate snapshot (merge untouched fields or lock minor edits during pending review, document chosen handling). Use existing Sprint 8 reviewer selection, revision-specific consent and parallel approval, current supervisor validity and active clubs. Reject candidate -> preserve old Event, unfreeze subject to deadlines; approve all -> under event lock revalidate proposal, confirmed ordinary count, immutable fees/eligibility, active clubs, dates and current approvals; promote atomically, synchronize organizers, revoke/reissue invitations as required, notify participants, allow material-change withdrawal. If validation fails, do not partially publish; return conflict and require corrected proposal/round. Existing pending quotes remain frozen and no new deadline is silently granted; if new deadline earlier, enforce earlier cutoff, respect already in-flight provider reconciliation. Existing confirmed students remain registered even if removed collaborator changes their original eligibility. Material changes permit withdrawal/full refund without punishing student for organizer change; apply exceptional cutoff before revised start. If organizer recommendation/approval is required for ordinary withdrawals, do not use it to block guaranteed material-change refund (technical default implementing approved full-refund opportunity). Existing registration revision snapshots remain immutable.

### 4.6 Finances

Primary club only: balance = recognized membership receipts + event receipts − completed refunds − recorded event expenses (plus any preexisting legitimate ledger adjustments; do not redefine membership aggregation). Use gross captured/confirmed receipts and actual completed refunds, separate outstanding refund liability and pending payment; never count organizer/free/pending as revenue or count same provider capture twice. Late capture with no seat must show matching liability, not earned event income; report separately if ledger captures gross. Collaborator event overview read-only totals, no contribution to its balance. Expense label and positive decimal ILS amount; owner records actual costs after conclusion within seven-day period, may edit/delete unfiled rows; explicit file action locks early as Figma, automatic cutoff locks even if not filed. Final report shows gross/refunds/net revenue/expenses/net contribution and outstanding liabilities; later refund settlement changes financial totals, not locked expenses. No arbitrary negative/duplicate fake expense. Do not create new finance subsystem if an existing ledger found at 9A.

### 4.7 Invitations and notifications

Use cryptographically random opaque QR payload plus unique short code (not student ID, guessable counter or demo random string). Store protected token/code or secure digest with retrievable authorized presentation; never log secrets. One active invitation per registration generation; revoke on cancellation, organizer loss or material mode/certificate changes; regenerate only when needed. Online link returned only by authenticated participant-scoped endpoint, not public detail/list, roster CSV or logs. No link until configured; show waiting state. Board members also receive invitation when applicable. Sprint 10 verifies code ownership/event/active registration and one-time check-in, records attendance and issues certificates only after conclusion. Sprint 9 only issues invitation. Notifications stored transactionally or via outbox, unique dedup key per event transition/recipient; avoid sending twice on repeated job/callback. Student private messages contain safe details, not QR/link/token; link to protected detail page. Existing event inbox remains integrated, general notification architecture deferred.

## 5. Database implementation (9B)

Exact proposed target below; reuse existing schema/table names and migrate additively. Inspect existing migrations for target XOR, partial unique indexes, database triggers and defaults before adding. Do not duplicate constraints. New schema names are technical defaults; map to equivalent existing structures if found and update contract before implementation.

| Table/model | Change |
|---|---|
| Event | Keep existing fields/status. Add `cancelledAt`, `cancelledByAccountId`, `cancellationReason` nullable; `registrationFrozenAt` nullable (or derive from active submitted revision); `expensesFiledAt`, `expensesFiledByAccountId` nullable. Use FK to Account Restrict. No new approved status. |
| EventRegistration | Keep unique event/account; add participationType ATTENDEE/ORGANIZER (default ATTENDEE), generation Int default 1, quotedTier MEMBER/NON_MEMBER/ORGANIZER nullable for legacy, currency char(3), eligibilitySnapshot Json?, registeredRevision Int?, paymentDeadlineAt timestamptz?, confirmedAt, cancelledAt, endReason enum?, organizerClubIds Json? (validated UUID array); extend status with EXPIRED if useful (target EXPIRED); remove implicit CONFIRMED default after explicit backfill, require explicit status on creates. Keep paymentStatus projection coherent; add REFUND_REQUIRED/REFUND_PROCESSING if needed for display or derive from refund record. amountDue is frozen quote for current generation. |
| EventRegistrationHistory (CREATE) | id, registrationId FK, generation, kind (CREATED/CONFIRMED/EXPIRED/CANCELLED/CONVERTED/REVOKED), revision, snapshot Json (tier/amount/currency/role/status/deadline and qualifying clubs), reason, actorId?, occurredAt. Unique deterministic transitionKey. Append on transition; preserve before generation changes. |
| Payment | Reuse eventRegistrationId; add nullable `eventRegistrationGeneration` for event target (membership null); link to frozen generation, do not reinterpret old payment after re-registration. Existing amount/status fields retained; XOR target verified. |
| PaymentAttempt | Reuse deadline/refund fields; add nullable `eventInvalidatedAt`, `eventInvalidationReason` (CAPACITY_FILLED/EVENT_CANCELLED/REGISTRATION_TERMINATED etc), permanent for that attempt. No change to membership timing. |
| EventWithdrawalRequest (CREATE) | registrationId, generation, requestedById, reason? (optional ordinary, required if user wants), kind VOLUNTARY/MATERIAL_CHANGE, status REQUESTED/APPROVED/DECLINED/EXPIRED/COMPLETED/SUPERSEDED, requestedAt, decidedAt/by, decisionNote?, deadlineAt, completedAt, revisionId?; one live request per generation via partial unique. |
| EventRefund (CREATE) | paymentId unique FK, registrationId, generation, withdrawalRequestId?, reason VOLUNTARY/EVENT_CANCELLED/CAPACITY/ORGANIZER_CONVERSION/MATERIAL_CHANGE/LATE_CAPTURE, amount Decimal(10,2), currency, method, status REQUIRED/PROCESSING/COMPLETED/FAILED, providerRefundRef?, idempotencyKey unique, requestedAt, completedAt?, completedById?, lastErrorSafe?, updatedAt. One full refund per payment; reuse record if cancellation supersedes request. No separate event-payment table. |
| EventRevision (CREATE) | eventId FK, baseRevision, proposedRevision, round, snapshot Json, state DRAFT/AWAITING_COLLABORATORS/PENDING_APPROVAL/REJECTED/APPLIED/SUPERSEDED, createdById, createdAt, submittedAt?, resolvedAt?, note?; one active proposal per event via partial unique; unique event/proposedRevision. |
| EventRevisionCollaborator (CREATE) | revisionId, clubId, status PENDING/ACCEPTED/DECLINED, acceptedById?, decidedAt?, unique revisionId+clubId. Keep live EventClub untouched until apply. |
| EventApproval | Add nullable `eventRevisionId` FK if reusing existing approval rows/rounds; keep existing `(eventId,round,reviewerKey)` uniqueness and allocate rounds monotonically. Candidate snapshot and reviewer scope remain distinct from live version. |
| EventCancellationRequest (CREATE) | eventId, requesterAccountId, requesterClubId?, kind RECOMMENDATION/FORMAL, reason, status REQUESTED/FORWARDED/DECLINED/APPROVED/SUPERSEDED, organizerDecisionById?/At?, deanshipDecisionById?/At?, decisionNote?, createdAt, updatedAt; avoid duplicate active formal requests. |
| EventExpense (CREATE if absent) | eventId FK, label varchar, amount Decimal(10,2), currency ILS, createdById, updatedById?, createdAt, updatedAt, removedAt? (soft remove); index eventId+removedAt. |
| EventInvitation (CREATE) | registrationId, generation, kind QR/ONLINE, opaqueToken protected or encrypted nullable, tokenDigest unique nullable, shortCode protected/unique per event nullable, issuedAt, revokedAt?, revision, createdAt; one active invitation per registration generation; store eventId if needed for short-code uniqueness; no attendance field pretending used. Online link stays on Event. |
| EventNotification (CREATE only if no suitable existing persisted inbox) | recipientAccountId, eventId?, kind, safe title/body, target reference, dedupKey unique, createdAt, readAt?; index recipient+readAt+createdAt. Use shared recipient model, plan migration to general notification in Sprint 11. |

All new records use UUID PK, timestamps, restrictive FKs and indexes for job queries; Prisma relation reverse fields added. SQL constraints: nonnegative amountDue, positive expense/refund amounts, currency ILS for event records, organizer amountDue=0 and no ordinary payment creation, one live withdrawal/active revision/active invitation, one live payment attempt per registration generation as applicable. Payment XOR target constraint: exactly one of membershipApplicationId/eventRegistrationId; generation only for event target. Do not impose new membership statuses or mutate previous records. Cross-row capacity invariant via transaction lock, not a CHECK subquery. Legacy rows: inspect first; nullable new snapshot fields are intentional for legacy history, require complete snapshot for newly created records; do not mass mark confirmed rows paid or generate fake history/QR. If active legacy records lack provenance, halt affected migration and show Lana. Backfill only evidence-supported values. Do not edit existing applied migrations. Generate new migration, inspect SQL for destructive operations, run on separate test DB and backed-up dev DB only after verification.

```powershell
cd apps/api
code prisma/schema.prisma
npx prisma migrate dev --create-only --name sprint_9_event_lifecycle
# Inspect the generated migration.sql before applying. Never accept a reset prompt.
npx prisma migrate deploy
npx prisma generate
npx prisma migrate status
cd ../..
```

Verify row counts and FK/index/check constraints before/after, migration on fresh test DB and populated copy; no loss of existing members, payments or events. Never edit generated Prisma client manually.

## 6. Concurrency, security and reconciliation

Use one event-scoped database row lock (`SELECT id FROM "Event" WHERE id = ... FOR UPDATE`) in every capacity-affecting operation, including free registration, cash/online fulfillment, organizer conversion, withdrawal/refund completion, revision application, cancellation and expiry. Use existing lock convention and deterministic ordering: participating clubs sorted UUID (when needed for archive/approval), event(s) sorted UUID, registration, payment/attempt/refund, actor authorization rows; verify against existing membership and board lock order before adopting. Avoid nested reverse lock order or cross-module cyclic imports. Re-read all conditions after locks and use DB transaction time; no client timestamp. Count confirmed ATTENDEE only. On transition to full invalidate unresolved online attempts (except successful winner) in same transaction; preserve attempt terminal reason, enqueue safe reconciliation. Use conditional updates and unique keys; retry serialization/deadlock safely with bounded retry, never repeat external payment blindly. External calls outside transaction; persistent intent/idempotency and callback verification. All financial paths maintain exact decimal strings; no floating math, no client-supplied amount/role/owner. Reject unauthorized event IDs (including cross-club, stale admin, archived club). Scope roster and cash confirmations separately; staff readonly. Archive race: archive and publication/revision share club locks and recheck active upcoming events, not merely preflight read. Job intervals use existing scheduler conventions, reconcile on reads/writes as needed. Verify no payment provider secret/raw card data/QR token/meeting URL is exposed publicly. CSV export uses authorized roster and escapes formula-leading cells. Safe errors use existing API envelope, 401/403/404/409/400 consistently. No arbitrary admin registration deletion.

## 7. API contract inventory

Paths below are Nest controller paths without Vite `/api` proxy prefix, consistent with reviewed code. Do not add `/api/v1` blindly. Existing = verified decorator path at pinned commit; NEW = proposed exact route, not already implemented. All identifiers UUID validated. Decimal money serialized strings, dates ISO UTC, pagination reuse existing conventions (verify actual envelope at 9A). Success use 200/201 according to existing controller conventions; repeat safe operations return same resource. Requests do not accept accountId/amount/role from client when derived from session/quote.

### 7.1 Existing routes to reuse or extend

| Method/path | Change and consumer |
|---|---|
| GET `/events`, `/events/:id`, `/clubs/:clubId/events` | Extend public projection confirmedAttendeeCount, remainingSeats/null, capacity, registration state, frozen flag; no private participant data/link. Home, Events, ClubPage, EventCard/Modal/Feed. |
| GET `/events/:id/eligibility/me` | Extend existing personalized quote with canRegister, reasons, own registration summary, organizer status, availability. useStudentEventQuote/EventModal. |
| GET `/events/:id/manage`, `/clubs/:clubId/events/manage` | Extend actual scoped event details/management list for counts, finance summary, revision/cancellation state; ClubAdminEvents/Detail. |
| POST `/events`, PUT `/events/:id`, DELETE `/events/:id` | Existing draft create/save/delete remain; published PUT only minor allowlisted fields; material use new route below. No draft deletion after submission/history. |
| POST `/events/:id/clubs`, DELETE `/events/:id/clubs/:clubId`, PATCH `/events/:id/clubs/:clubId/accept`, PATCH `/events/:id/clubs/:clubId/decline`, GET `/events/:id/clubs` | Preserve original draft/consent flow; published collaboration change via candidate revision routes, never mutate live collaborators. |
| GET `/clubs/:clubId/event-invitations` | Existing collaboration inbox; extend/read revision invitation status where appropriate; not student QR route. |
| PATCH `/events/:id/submit`, `/events/:id/approve`, `/events/:id/reject` | Preserve initial approval flow; candidate routes separate to prevent old approval applying to wrong revision. |
| PATCH `/events/:id/meeting-link` | Existing narrow published update; notify confirmed participants, private retrieval below. |
| POST `/payments/provider-events/simulated` | Extend verified callback service dispatch based on stored exclusive target; membership behavior unchanged. |
| POST `/membership-applications/:id/payments/cash`, GET `/clubs/:clubId/admin/payments/cash` | Existing membership payment routes remain membership-only; do not repurpose them for event target. |
| GET `/clubs/:clubId/admin/finances/memberships` | Existing membership aggregation unchanged; event finance below. |

Other existing exact decorators (online initiation, cash confirm, approval reads, archive, simulation, student and finance endpoints) must be extracted at 9A from their controllers before reuse; previous inspection did not capture multiline decorator paths. Do not invent their existing names. Reuse provider implementation and actual simulation guard rather than add unverified duplicate callback paths.

### 7.2 New routes: registration and payment

| Method/path | Input → response / auth / UI |
|---|---|
| GET `/events/:id/availability` | Public published event only → `{capacity,confirmedAttendeeCount,remainingSeats,registrationState,frozen,cutoffAt}`; EventModal/card. |
| POST `/events/:id/registrations` | `{}` → own registration view; active STUDENT; create/reuse, server quote; EventModal. |
| GET `/students/me/registrations` | optional status/period filters + pagination → own rows incl organizer, event summary, payment/withdrawal/invite flags; Dashboard/calendar/profile. |
| GET `/event-registrations/:id` | owner only → own detailed registration/quote/deadline/current payment status, allowed actions; modal/Payment polling. |
| POST `/event-registrations/:id/cancel` | `{}` → cancelled own free/unpaid row; before cutoff, no unresolved payment; EventModal. |
| POST `/event-registrations/:id/payments/cash` | `{}` → payment id/status/amount/deadline; owner pending paid attendee, capacity available; PaymentSelectionModal. |
| POST `/event-registrations/:id/payments/online` | `{}` → paymentId, attemptId, provider session/redirect safe fields, state and graceEndsAt; owner; Payment page. |
| GET `/event-registrations/:id/payments` | owner → safe payment/attempt history incl refund status; Payment/Dashboard. |
| GET `/events/:id/registrations` | scoped organizer/collaborator admin, current participating supervisors, Deanship; filters `status`, `participationType`, search/pagination; roster safe fields; ClubAdminEventDetail/staff. |
| GET `/events/:id/payments/cash` | primary effective admin → pending cash rows, amounts and collectability; EventDetail/ClubAdminPayments. |
| POST `/events/:id/payments/:paymentId/confirm-cash` | `{}` → confirmed registration/payment or capacity conflict; primary admin only, no self-confirmation; CashPaymentConfirmationModal. |

Own registration view minimum: id,eventId,generation,participationType,status,paymentStatus,amountDue,currency,tier,registeredRevision,registeredAt,confirmedAt,paymentDeadlineAt,cancelledAt,endReason,withdrawalSummary,invitationAvailable,canCancel,canPay,canRequestWithdrawal. Roster row: id, safe student name/university ID/major (email only if approved existing roster contract), role, status, paid state, registeredAt; financial details scoped to primary organizer, aggregate information for collaborators/staff. No public roster.

### 7.3 New routes: refunds, cancellation, revisions

| Method/path | Input → response / permission / consumer |
|---|---|
| POST `/event-registrations/:id/withdrawals` | `{reason?}` → request; owner confirmed paid, permitted cutoff or material exception; Quit the event. |
| GET `/events/:id/withdrawals` | filter status/pagination → requests; primary admin; inbox/refund panel. |
| PATCH `/events/:id/withdrawals/:requestId/decision` | `{decision:'APPROVE'|'DECLINE',note?}` → request/refund state; primary admin; no arbitrary cancellation. |
| GET `/events/:id/refunds` | status/method filters → refund obligations; primary admin (staff/collaborators aggregate only); refund table. |
| POST `/events/:id/refunds/:refundId/confirm-cash` | `{confirmed:true}` → completed refund, registration result; primary admin, actual repayment, no self; confirmation modal. |
| POST `/events/:id/refunds/:refundId/retry-online` | `{}` → current provider refund status; primary admin; only eligible retry, dedup. |
| POST `/events/:id/cancellation-requests` | `{reason}` → FORMAL (primary) or RECOMMENDATION (collaborator/supervisor), inferred role; management/staff. |
| GET `/events/:id/cancellation-requests` | scoped parties → requests/decisions; inbox/staff. |
| PATCH `/events/:id/cancellation-requests/:requestId/organizer-decision` | `{decision:'FORWARD'|'DECLINE',note?}` → recommendation state; primary only. |
| PATCH `/events/:id/cancellation-requests/:requestId/deanship-decision` | `{decision:'APPROVE'|'DECLINE',note?}` → state/event; Deanship only; approve cancels atomically. |
| POST `/events/:id/cancel` | `{reason}` → CANCELLED event; Deanship direct only. |
| POST `/events/:id/revisions` | candidate fields (date/time/mode/location/capacity/certificate/collaboratingClubIds/deadline; no fee/eligibility) plus baseRevision → draft; primary only. |
| PUT `/events/:id/revisions/:revisionId` | same allowlisted candidate changes → draft; primary; edits invalidate stale candidate consent. |
| GET `/events/:id/revisions/:revisionId` | candidate snapshot, round, consent/approval states; scoped primary/affected collaborators/current reviewers/Deanship. |
| PATCH `/events/:id/revisions/:revisionId/submit` | `{}` → pending consent/approval, freeze; primary. |
| PATCH `/events/:id/revisions/:revisionId/clubs/:clubId/decision` | `{decision:'ACCEPT'|'DECLINE',note?}` → consent; effective invited club admin only. |
| PATCH `/events/:id/revisions/:revisionId/approve` | `{note?}` → round status/applied when all approve; current required reviewer only. |
| PATCH `/events/:id/revisions/:revisionId/reject` | `{note}` → rejected/unfreeze; current required reviewer only. |

Reuse existing approval reads/inbox with candidate revision ID included. Ensure approval/rejection links never accidentally target live event initial round. Use existing archive route and extend service to return 409 `CLUB_HAS_UPCOMING_EVENTS` with safe `{id,title,startsAt}` array. No extra archive endpoint.

### 7.4 New routes: finances, invitations, notifications

| Method/path | Input → response / scope / UI |
|---|---|
| GET `/events/:id/finances` | aggregate grossRevenue, completedRefunds, refundDue, pendingAmount, expenses, netRevenue, netContribution, expenseWindow state; primary and scoped collaborators/staff readonly. |
| GET `/clubs/:clubId/admin/finances/events` | primary club event ledger summaries + collaborator informational section; primary effective admin; ClubAdminMoney. |
| GET `/events/:id/expenses` | expense rows, window starts/ends/filed state; primary, scoped readonly staff/collaborators. |
| POST `/events/:id/expenses` | `{label,amount}` decimal string → expense; primary, open/unfiled. |
| PATCH `/events/:id/expenses/:expenseId` | `{label?,amount?}` → expense; same scope. |
| DELETE `/events/:id/expenses/:expenseId` | soft remove; same scope; no after lock. |
| POST `/events/:id/expenses/file` | `{}` → filedAt and final summary; primary; lock idempotently. |
| GET `/students/me/event-invitations` | own active confirmed QR/online invitations, event summaries, readiness; dashboard invites. |
| GET `/event-registrations/:id/invitation` | owner confirmed active participation → `{kind,qrPayload?,shortCode?,meetingLink?,ready}`; private no-store; revoked/other user denied. |
| GET `/students/me/event-notifications` | own event notifications (or reuse equivalent existing inbox if verified), pagination/read state; DashboardNotifications. |
| PATCH `/students/me/event-notifications/:id/read` | `{}` → own read state; idempotent. |

Staff/club event notifications may reuse existing inbox or use `GET /event-notifications/me` and `PATCH /event-notifications/:id/read` for all authenticated roles (prefer unified endpoints if no existing equivalent; student aliases unnecessary). Decide consistent route during 9A inventory, document actual chosen one; no duplicate notification stores. Provider refund integration: extend provider interface with refund(idempotencyKey, providerPaymentId, amount) and verified outcome handling. Use existing simulated provider event route if DTO supports refund event types safely; otherwise explicitly add POST `/payments/provider-events/simulated-refunds` with same verification/feature guards, event refund id/reference and provider event unique ID. No public unguarded success endpoint. Actual simulated refund contract must be tested before frontend.

Suggested stable error codes: EVENT_NOT_OPEN, EVENT_FULL, EVENT_REVISION_PENDING, EVENT_CANCELLED, REGISTRATION_DEADLINE_PASSED, INELIGIBLE, ORGANIZER_PARTICIPATION, PAYMENT_ALREADY_PROCESSING, PAYMENT_AMOUNT_MISMATCH, SELF_CONFIRMATION_FORBIDDEN, WITHDRAWAL_NOT_ALLOWED, REFUND_NOT_DUE, EXPENSE_WINDOW_CLOSED, IMMUTABLE_PUBLISHED_FIELD, CAPACITY_BELOW_CONFIRMED, CLUB_HAS_UPCOMING_EVENTS. Reuse existing equivalents instead of duplicating names. 409 for state conflict; 403 for role/ownership or eligibility as existing convention; 404 for inaccessible private resource where appropriate.

## 8. File-by-file backend plan

All paths relative to ClubHub root. MODIFY = existing verified file inventory; CREATE = proposed new file. No deletion/replacement of prior modules authorized. Inspect call graph first, preserve existing exports, wire Nest dependency injection and test module providers.

| Action | Path(s) | Responsibility |
|---|---|---|
| MODIFY | `apps/api/prisma/schema.prisma` | Models/relations above, additive migration generated under `apps/api/prisma/migrations/`. |
| MODIFY | `apps/api/src/modules/events/event-eligibility.service.ts`, `event-public-state.ts` (same directory) | Reusable transaction-aware eligibility/quote, freeze/capacity/own state. |
| MODIFY | `apps/api/src/modules/events/events.service.ts`, `events.controller.ts`, `event-eligibility.controller.ts` | Public/own projections, availability. |
| CREATE | `apps/api/src/modules/events/event-registrations.service.ts`, `event-registrations.controller.ts`, `event-registration-lifecycle.service.ts`, `event-organizer-participation.service.ts` | Registration writes/reads, expiry, organizer synchronization. |
| CREATE | `apps/api/src/shared/events/event-lock.ts`, `event-capacity.ts`, `event-registration-state.ts` (same directory) | Shared transaction helpers consumed by events/payments/club archive, avoid import cycles. |
| MODIFY | `apps/api/src/modules/events/events.module.ts` | Register services/controllers; shared dependency wiring. |
| MODIFY | `apps/api/src/modules/events/event-management.service.ts`, `event-management.controller.ts`, `club-event-management.controller.ts`, `event-approval.service.ts`, `event-approval-read.service.ts`, `event-approval-round.ts`, `event-proposal-snapshot.ts`, `event-reviewers.ts` | Published minor allowlist, existing approval integration and proposal isolation, publication organizer hook; preserve initial flows. |
| CREATE | `apps/api/src/modules/events/event-revisions.service.ts`, `event-revisions.controller.ts`, `event-cancellations.service.ts`, `event-cancellations.controller.ts`, `event-withdrawals.service.ts`, `event-withdrawals.controller.ts` | Candidate revision, requests and terminal transitions. |
| MODIFY | `apps/api/src/modules/payments/payment-provider-events.service.ts`, `payment-provider-events.controller.ts`, `online-payments.service.ts`, `simulated-payment-timeout.service.ts`, `payment-simulation.service.ts`, `payments.module.ts` | Target dispatch, event initiation/expiry and simulation, preserve membership branch. |
| CREATE | `apps/api/src/modules/payments/event-payments.service.ts`, `event-payments.controller.ts`, `event-payment-confirmation.service.ts`, `event-refunds.service.ts`, `event-refunds.controller.ts` | Event-specific cash/online fulfillment/refund. Do not call ordinary membership confirmation. |
| MODIFY | `apps/api/src/modules/payments/providers/payment-provider.interface.ts`, `simulated-payment.provider.ts`, `simulated-payment.provider.spec.ts` | Idempotent simulated refund operation and verification. |
| REUSE unchanged unless verified needed | `apps/api/src/modules/payments/payment-confirmation.service.ts`, `payments.service.ts`, `board-payment-confirmation.service.ts`, `board-payments.service.ts` | Existing membership fulfillment and scope. Regression tests mandatory. |
| MODIFY | `apps/api/src/modules/clubs/clubs.service.ts`, `clubs.controller.ts`, `board-appointments.service.ts`, `club-admin-assignments.service.ts` | Archive guard, organizer sync trigger as appropriate, reuse existing permission service (do not change approved predicates). |
| MODIFY | `apps/api/src/modules/clubs/club-finances.service.ts`, `club-finances.controller.ts` | Add event contribution and list; keep membership endpoint behavior. |
| CREATE | `apps/api/src/modules/events/event-finances.service.ts`, `event-finances.controller.ts`, `event-invitations.service.ts`, `event-invitations.controller.ts`, `event-notifications.service.ts`, `event-notifications.controller.ts` | Expense/finance, invitations and minimal notification foundation. |
| CREATE | `apps/api/src/modules/events/dto/event-registration.dto.ts`, `event-revision.dto.ts`, `event-cancellation-request.dto.ts`, `event-withdrawal.dto.ts`, `event-expense.dto.ts`, `event-registration-query.dto.ts` | Validate DTOs, allowlist fields, UUIDs, money, reasons, pagination. |
| CREATE | `apps/api/src/modules/payments/dto/event-refund.dto.ts` | Confirm/retry/provider refund validation as needed. |

Paths in a row with repeated bare filenames are in the same directory as the first fully qualified path. Check application root module, actual scheduler, `apps/api/src/modules/membership-applications/membership-lifecycle.service.ts`, and existing board lifecycle/coverage hooks before wiring scheduled organizer sync; do not modify membership job semantics. Register new lifecycle scheduler in existing module pattern, not duplicate cron framework. If shared Nest provider dependencies require a dedicated module, create `apps/api/src/shared/events/event-core.module.ts` with only shared transactional services; document final imports. Do not import EventsModule and PaymentsModule into each other. Exact additional root/scheduler files to modify must be identified in 9A; no unverified existing filename asserted.

## 9. Automated backend verification (before frontend)

Create tests under existing API test conventions:

- `apps/api/test/event-registrations.integration.spec.ts`: T01–T12.
- `apps/api/test/event-payments.integration.spec.ts`: T13–T25.
- `apps/api/test/event-withdrawals-refunds.integration.spec.ts`: T26–T34.
- `apps/api/test/event-revisions-cancellation.integration.spec.ts`: T35–T47.
- `apps/api/test/event-finances-invitations.integration.spec.ts`: T48–T60.
- Extend `apps/api/test/events-http.integration.spec.ts`, `events-management.integration.spec.ts` for HTTP permissions/backward compatibility; extend existing provider, eligibility/public-state unit tests. Use real PostgreSQL test DB, deterministic clock/test fixtures, independent concurrent requests with `Promise.all`, assert final DB counts and financial totals, not only HTTP success. Never run destructive tests on dev DB.

| Test | Required assertion |
|---|---|
| T01 | Visitor denied write; inactive/nonstudent denied; approved public read unaffected. |
| T02 | Academic OR and membership AND, accepted collaborator only, expired/future member excluded. |
| T03 | Free/zero-tier confirms once; no payment row; repeated POST same record. |
| T04 | Paid creates pending, zero seat use, immutable decimal quote after membership expiry. |
| T05 | Full/closed/not-required/draft/legacy/past cannot create ordinary registration. |
| T06 | Unlimited capacity null; correct counts for free/paid. |
| T07 | 50 seats + 10 organizer + 8 collaborator organizer = 68 participants, 50 occupied; duplicate board identities dedup. |
| T08 | Ordinary board member not admin; organizer no pay/register/withdraw. |
| T09 | Publication and future board start/end sync; historical not backfilled. |
| T10 | Paid attendee becomes organizer, seat released, refund due; membership unchanged. |
| T11 | Organizer loses last role before start, access revoked; remaining qualifying club retains access. |
| T12 | Two free requests last seat -> one confirmed; same user concurrent POST dedup. |
| T13 | Cash selection idempotent; amount server frozen, no seat before confirmation. |
| T14 | Primary cash confirm creates seat, not membership, records actor. |
| T15 | Collaborator/supervisor/Deanship/unrelated/revoked admin cash denied; no self-confirmation. |
| T16 | Two admins confirm same payment once; original actor retained. |
| T17 | Concurrent free/cash/online final seat, never exceed capacity. |
| T18 | Pending cash while full blocked; can retry if seat opens before cutoff; failed attempted confirmation terminal as specified. |
| T19 | Online verified success creates seat; repeat event ignored; mismatched amount/currency rejected. |
| T20 | Failed online retry; unresolved attempt blocks duplicate/method switch; no double charge. |
| T21 | Cash and new initiation denied exactly at deadline; unpaid expiry job idempotent. |
| T22 | Pre-cutoff online within grace and before start succeeds if seat remains. |
| T23 | Full transition invalidates other processing attempts even if later seat opens; late capture refund required. |
| T24 | Callback after grace/start/cancel/old generation cannot resurrect registration; funds reconciled. |
| T25 | Membership ordinary/nominee cash/online/grace/self-confirmation regressions pass unchanged. |
| T26 | Free/unpaid self-cancel before cutoff, free seat released; cutoff denies; no admin removal. |
| T27 | Processing payment cannot cancel; failed can cancel/retry. |
| T28 | Paid withdrawal requested/approved keeps seat; declined keeps confirmed. |
| T29 | Actual cash refund confirmation releases seat exactly once; actor recorded; unauthorized/self denied. |
| T30 | Online refund success verified and idempotent; failure leaves obligation and seat; retry safe. |
| T31 | Approved voluntary cash not collected expires at cutoff; no debit/seat release. |
| T32 | Online refund already initiated reconciles after cutoff; no duplicate. |
| T33 | Re-registration new generation with new quote; old payment/QR cannot apply. |
| T34 | Concurrent withdrawal/refund/cancel/confirmation produces consistent terminal state. |
| T35 | Recommendation/forward/decline roles; organizer cannot directly cancel; Deanship can. |
| T36 | Cancellation reason required; no restoration; cancelled free/pending/organizer immediate. |
| T37 | Whole-event cash refund due vs completed; online capture/late callback refund; dedup existing withdrawal. |
| T38 | Cancellation while revision pending supersedes candidate and freezes terminal state. |
| T39 | Minor fields update without review; fees/free/paid/eligibility immutable. |
| T40 | Candidate remains separate from public approved version; freeze new/pay/cash; old participants retain access. |
| T41 | Pre-existing processing payment safely reconciles on old version; capacity invalidation respected. |
| T42 | Candidate consent revision-specific, current supervisor+Deanship parallel approval; stale reviewer denied. |
| T43 | Rejection leaves old version, unfreezes only if open; final promotion atomic. |
| T44 | Capacity below confirmed rejected at submit and apply; increase/unlimited okay. |
| T45 | Material changes preserve quote/confirmed eligibility; exceptional withdrawal after cutoff before revised start. |
| T46 | Collaborator change synchronizes organizers, preserves financial ownership and prior attendee quote. |
| T47 | Archive blocker primary/collaborator upcoming, race with publication; cancelled/completed history retained. |
| T48 | Primary ledger membership + event revenue minus actual refunds/expenses; collaborator zero balance contribution. |
| T49 | Free/organizer/pending excluded; late captured liability not earned; no duplicate revenue. |
| T50 | Expense window starts at conclusion, positive decimal, early filing lock, exact seven-day cutoff. |
| T51 | Collaborator/staff cannot mutate expenses; refunds settle after filing/cutoff. |
| T52 | QR only confirmed in-person certificate participants incl organizers; unique and no demo. |
| T53 | Online meeting link private to confirmed participant, no public leak; update notice. |
| T54 | No QR/no attendance for in-person noncertificate; online no certificate no attendance. |
| T55 | Cancelled/revoked/generation change invalidates invitation; revised mode/certificate correct. |
| T56 | Roster role scope and safe CSV, own registration privacy. |
| T57 | Automatic notifications correct recipients and dedup repeated callback/job. |
| T58 | No manual reminder or attendance/certificate issuing API introduced. |
| T59 | Fresh and populated migration preserve membership/board/events/payment data; constraints reject invalid target/duplicates. |
| T60 | Full previous test suite, API/web builds, lint and configured CI pass. |

### 9.1 Safe test commands (adapt to verified scripts)

From root inspect `Get-Content apps/api/package.json`, `Get-Content apps/web/package.json`, `Get-Content apps/api/test/jest-e2e.json`. Existing project has used `npm run test -- --runInBand`. Confirm database URL loading and separate `clubhub_test` DB, never echo URL. Example PowerShell guard used with project dotenv convention:

```powershell
cd apps/api
$previousDatabaseUrl = $env:DATABASE_URL
try {
  $devDatabaseUrl = node -r dotenv/config -p "process.env.DATABASE_URL"
  if (-not $devDatabaseUrl -or $devDatabaseUrl -eq 'undefined') { throw 'DATABASE_URL not found' }
  $testDatabaseUri = [System.UriBuilder]::new($devDatabaseUrl)
  $testDatabaseUri.Path = '/clubhub_test'
  $env:DATABASE_URL = $testDatabaseUri.Uri.AbsoluteUri
  if (([System.Uri]$env:DATABASE_URL).AbsolutePath -ne '/clubhub_test') { throw 'Unsafe database target' }
  # Verify host is the intended local test PostgreSQL and test setup honors env before proceeding.
  npx prisma migrate deploy
  if ($LASTEXITCODE -ne 0) { throw 'Test migration failed' }
  npm run test -- --runInBand
  if ($LASTEXITCODE -ne 0) { throw 'Tests failed' }
  # Run the verified integration/e2e script as well; unit command alone may not include test/.
} finally {
  if ($null -eq $previousDatabaseUrl) { Remove-Item Env:DATABASE_URL -ErrorAction SilentlyContinue }
  else { $env:DATABASE_URL = $previousDatabaseUrl }
}
npm run build
cd ../..
```

Inspect test setup before execution to ensure no dotenv override can redirect to development. If test DB missing, create isolated DB using project documented process. Never use `prisma migrate reset` on dev. Run targeted tests after each slice and whole regression before frontend. Request exact output, counts, exit code, failing tests. Do not claim green without evidence.

## 10. Frontend integration (9J; only after 9I green)

Retrieve Figma Make source again using link in header; inspect exact current GitHub files before editing. Compare each Figma source component to existing ClubHub implementation. No Figma demo store or hardcoded data. The following mapping is based on retrieved Figma source and repository inventory; new files are proposed, not existing. Do not copy a whole alternative app shell or replace auth/routing.

| Figma source | Existing ClubHub path (MODIFY or REUSE) | Integration |
|---|---|---|
| `src/pages/Events.tsx`, `src/ui.tsx` | `apps/web/src/pages/Events.tsx`, `apps/web/src/components/EventModal.tsx`, `EventCard.tsx`, `EventFeed.tsx`, `EventPrice.tsx` (same components directory) | Public event feed/detail, actual capacity, quote, status, CTA priority. Authorized organizer-colored badge: “You're a board member of this club. Your attendance is granted.” Keep price display. |
| `src/pages/Home.tsx`, `src/pages/ClubPage.tsx` | `apps/web/src/pages/Home.tsx`, `apps/web/src/pages/ClubPage.tsx` | Same event cards/modal across entry points; real capacity and public state. |
| `src/pages/Payment.tsx` | `apps/web/src/pages/Payment.tsx`, `apps/web/src/components/PaymentSelectionModal.tsx`, `PaymentUI.tsx` (same directory) | Reuse payment styles; distinguish event target from membership route; safe pending/failure/retry/confirmed state; never demo-confirm. |
| `src/pages/Dashboard.tsx`, `src/pages/EventCalendar.tsx`, `src/pages/Profile.tsx`, `src/pages/Invites.tsx` | `apps/web/src/pages/Dashboard.tsx`, `apps/web/src/pages/StudentProfile.tsx`; inspect current dashboard sections before adding missing components | Show confirmed/pending events, organizer duties, date/calendar, payment and withdrawal status, invitations and history. No fake attendance/certificates. |
| `src/admin/Events.tsx` | `apps/web/src/staff/ClubAdminEvents.tsx`, `ClubAdminEventDetail.tsx`, `EventRegistrationProgress.tsx`, `EventAdminUI.tsx` (same directory) | Exact event detail/roster/stats/search/export; primary cash confirmation; separate organizers/occupied seats; authorized withdrawal/refund/cancellation/revision controls. Keep attendance/certificate UI disabled for Sprint 10. |
| `src/admin/EventEditor.tsx` | `apps/web/src/staff/ClubAdminEventEditor.tsx`, `EventCollaborations.tsx`, `EventApprovalTracking.tsx`, `EventSubmissionBlockers.tsx` (same directory); `apps/web/src/utils/eventEditorForm.ts`, `eventEditorTime.ts`, `eventEditorValidation.ts` (same directory) | Published immutable fields disabled; minor vs material edit path; candidate state and consent/review status. Keep existing creation and draft behavior. |
| `src/admin/Payments.tsx`, `src/admin/Inbox.tsx` | `apps/web/src/staff/ClubAdminPayments.tsx`, `ClubAdminInbox.tsx`, `CashPaymentConfirmationModal.tsx` (same directory) | Event cash queue, refund requests and due table; distinguish membership and event target; real notifications/decisions. |
| `src/admin/Expenses.tsx`, `src/admin/Overview.tsx` | `apps/web/src/staff/EventExpensesPanel.tsx`, `ClubAdminMoney.tsx`, `ClubFinanceHistory.tsx`, `ClubAdminOverview.tsx` (same directory); `apps/web/src/hooks/useClubFinances.ts`, `useClubOverviewEvents.ts` (same directory) | Existing expense design, seven-day server window, file lock, true income/refunds/net; collaborator informational totals, no duplicated ledger. |
| `src/staff/Approvals.tsx`, `src/staff/Clubs.tsx`, `src/staff/Notifications.tsx` | `apps/web/src/staff/StaffApprovals.tsx`, `ClubsManagementPage.tsx`, `ClubManagementDetailPage.tsx`, `SupervisorClubsPage.tsx` (same directory), `apps/web/src/deanship/DeanshipApp.tsx` | Candidate revision review, cancellation recommendations/Deanship decision, read-only roster/finance, archive blockers. Use current staff shell. |
| `src/App.tsx`, `src/admin/AdminApp.tsx`, `src/staff/StaffApp.tsx`, `src/index.css` | `apps/web/src/App.tsx`, `apps/web/src/staff/ClubAdminDashboard.tsx`, `StaffApp.tsx` (same directory), `apps/web/src/index.css` | Preserve current routes/auth/roles; add event payment/invitation route only if required; retain exact styling. |

### 10.1 Explicit new frontend files (proposed)

Create only when no existing equivalent is found; if equivalent exists, extend it and record actual path. Use original Figma JSX/classes/assets for existing designs; new authorized elements follow same tokens and components.

- `apps/web/src/api/eventRegistrations.ts`, `apps/web/src/api/eventRegistrations.types.ts`: typed registration/availability/roster/withdrawal/invitation requests and views.
- `apps/web/src/api/eventPayments.ts`, `apps/web/src/api/eventPayments.types.ts`: event-specific cash/online/refund APIs; reuse existing client/headers/error conventions. Extend `apps/web/src/api/events.ts`, `apps/web/src/api/events.types.ts`, `apps/web/src/api/clubFinances.ts`, `apps/web/src/api/clubFinances.types.ts` instead of duplicating existing event/finance APIs.
- `apps/web/src/hooks/useStudentEventRegistrations.ts`, `apps/web/src/hooks/useEventRegistrationStatus.ts`, `apps/web/src/hooks/useEventRoster.ts`: server query/polling and refresh on changes. Extend existing `apps/web/src/hooks/useStudentEventQuote.ts` for own participation and availability.
- `apps/web/src/components/StudentEventInvitations.tsx`: port exact Figma `src/pages/Invites.tsx` invitation card/modal and QR component, online link for all confirmed online participants (approved extension). If actual route already exists, use that component instead. Keep certificate issued/check-in indicators as placeholders.
- `apps/web/src/components/EventWithdrawalModal.tsx`: authorized Quit the event confirmation, request status and refund instructions, no direct paid cancellation.
- `apps/web/src/staff/EventRegistrationRoster.tsx`: extracted exact Figma roster if existing detail does not already contain it; no duplicate layout.
- `apps/web/src/staff/EventRefundsPanel.tsx`, `apps/web/src/staff/EventCancellationRequestsPanel.tsx`, `apps/web/src/staff/EventRevisionReviewPanel.tsx`: authorized new workflow components using existing EventAdminUI, buttons, panels and modal patterns. Reuse existing cash confirmation modal if it can express refund confirmation without conflating payment and refund.
- `apps/web/src/api/eventNotifications.ts`: minimal persisted event notifications; extend `apps/web/src/components/DashboardNotifications.tsx` and relevant existing inbox rather than build general notification center.

No file deletion. Do not replace global styles, router, design system, existing login, membership dashboard or board nomination UI. New styling only for authorized elements; report exact class/asset changes. For mobile, inspect actual Expo project and reuse shared API contracts; preserve previous mobile functionality and record event parity in tracker if deferred by official sprint cadence.

### 10.2 UI state and integration checks

| Screen/state | Acceptance |
|---|---|
| Guest event modal | Sign-in action, no private details. |
| Informational event | No ordinary registration/pay; organizer duty appears if applicable. |
| Eligible free/zero-tier | One click confirm, actual remaining seats changes, dashboard/calendar updated. |
| Paid cash pending | Amount in ILS, server deadline, warning no seat guaranteed, cancel/continue state. |
| Online | Real simulation flow via provider, pending/retry/failure/confirmed; refresh survives navigation, no card data persistence. |
| Full or closed | Correct disabled CTA/reason; stale browser receives conflict and refreshes; organizer badge still present. |
| Board organizer | Exact authorized badge, dashboard/profile/calendar and invitation, no payment/seat use, normal prices still shown. |
| Withdrawal | Gold/red Quit the event, request/approved/declined/refund pending/completed; seat only released at actual refund. |
| Club roster | Real counts, search/CSV, organizer distinguished, cash actions primary only, no arbitrary remove. |
| Revision | Old public content visible, frozen CTA; staff review exact candidate; approved changes notify; fees/eligibility locked. |
| Cancellation | Reason modal preserved, request/Deanship decision, cancelled state and actual refund table; no restore. |
| Finance | Primary balance reflects event income/refunds/expenses, collaborator read-only totals; accurate seven-day window and locked edits. |
| Invitations | QR and short code for confirmed in-person certificate event; online private link; no QR for noncertificate or online, revoked not usable. |
| Staff/Deanship | Scoped views, no cash/expense buttons; Deanship direct cancellation and approval; archive conflict list. |
| Future features | Preserve original visuals as clearly disabled placeholders; no toast-only success, fake certificate, scanner or manual reminder. |

Use backend state as authoritative; invalidate/reload related queries after mutations and poll pending payments/refunds and roster only where needed. Use actual error responses, loading/empty/error states and no false success. No browser-only authorization, price calculations, seat reservations or expiry. Keep responsive Figma layout at desktop/mobile sizes. Confirm UI after real API response with browser network inspection and DB state; never trust visual count alone.

## 11. Milestones, commands and GitHub checkpoints

| Milestone | Implement in order | Verification gate before push |
|---|---|---|
| 9A | Sync, inspect source/previous docs/actual scripts and Figma, baseline DB and tests | Send git/migration/test outputs and prior-sprint matrix; blockers resolved or documented with Lana. |
| 9B | Schema, constraints, migrations | Fresh/populated test DB migration, row counts, T59; dev backup verified. |
| 9C | Eligibility, organizer sync, free registration, capacity/roster | T01–T12, T56; real concurrent test. |
| 9D | Paid registration, cash/online, expiry/attempt invalidation | T13–T25; membership/nominee regression. |
| 9E | Withdrawal/refund | T26–T34; real simulator refund lifecycle. |
| 9F | Cancellation/revision/archive | T35–T47; old approval workflows regressions. |
| 9G | Event finance and expenses | T48–T51; ledger reconciliation and lock. |
| 9H | Invitations and notifications | T52–T58; private data checks. |
| 9I | Full backend regression and build | All T01–T60 applicable backend, HTTP integration, migration and lint pass; no frontend integration before. |
| 9J | Exact Figma source integration | Web typecheck/build, component/interaction tests, real API, screen-by-screen visual comparison. |
| 9K | Full manual verification and PR | Real DB scenarios, full regression, clean diff/CI, partner review, merge only after acceptance. |

At each milestone, provide commands one step at a time. Examples from root: `code apps/api/src/modules/events/event-registrations.service.ts` only after creating file; `code apps/web/src/components/EventModal.tsx` only in 9J. Inspect actual scripts, run targeted Jest tests by real path, then configured integration/e2e script. Run API and web builds with actual package scripts. After verified slice:

```powershell
git status -sb
git diff --stat
git diff --check
# Review git diff, stage explicit intended paths only; never stage secrets/backups.
git add <verified-path-1> <verified-path-2>
git diff --cached --stat
git commit -m "Sprint 9C: implement organizer participation and registrations"
git push -u origin feature/sprint-9-event-registrations
git status -sb
git log -1 --oneline
```

Replace placeholders and commit message with actual milestone; on subsequent pushes `git push` suffices if upstream correct. Ask Zina for push output and commit hash; inspect remote commit/diff and relevant source before next instructions. If she works on a different agreed branch, use its actual name. No forced update, no auto-merge, no claim that unpushed changes are visible. Add both sprint documents to `docs/` and update tracker only when evidence supports completion.

### 11.1 Manual verification using Zina's database

Ask Zina to inspect actual redacted records and select test fixtures: one active organizer club with two effective admins, accepted collaborator and supervisor, eligible and ineligible students, active/expired memberships, board member in both clubs, free event and paid event with last seat, unlimited event, online and certificate event, event with deadline and conclusion suitable for testing. Create controlled fixtures via existing UI/API in dev only if missing; never overwrite real records or rely on Lana's IDs. Use separate test DB for artificial clock and races. Verify each role by signing in through real flow. For frontend screenshots use real records; do not expose credentials or QR payloads in shared screenshots. Test guest, free, cash, online, expired, full, board organizer, withdrawal, refund, revision rejection and approval, cancellation by Deanship, collaborator readonly, archive blocker, expenses locked, invitation privacy. Record actual event/registration IDs (redacted if sharing), expected and observed states, DB counts and financial totals, screenshot references and commit. Run both builds and full configured tests again after frontend. Review PR with Lana/Zina; no merge if failed.

## 12. Definition of done and handoff

- Approved BR9 rules implemented and traced to tests; actual paths/routes documented, no fake implementations or hidden deviations.
- All prerequisite findings resolved or explicitly accepted; no regressions in previous sprint code, no DB loss.
- Actual migration verified on fresh and populated test DB and backed-up dev; no generated files manually edited.
- Real provider simulation, idempotency, capacity races, refunds, event changes and archive protection tested; no real money/card details used.
- Figma exact source preserved; authorized extensions reviewed, real backend integrated, later features not faked.
- Every milestone pushed and remote commit inspected; PR reviewed, CI/build/tests green, original sprint plan untouched.
- Sprint 10 receives registration roles/generations, secure invitations, attendance scope and certificate configuration; implement one-time check-in/short code and manual online certificate attendance; certificates only for attended participants after event ends; activity history includes organizer roles without claiming attendance before verification.
- Sprint 11 receives notification inventory in companion document, dedup keys, current event notification persistence and migration plan; no manual organizer reminder feature authorized now. Sprint 12 receives permission/audit/hardening and mobile parity tasks.

**Preparation limitation:** this document is a detailed implementation target, not a completed source-code audit or executable patch. Exact previously uninspected route decorators, scheduler wiring, migrations, local data and test scripts require milestone 9A verification. No tests were executed and no GitHub changes were made during preparation. Technical defaults are marked above; do not reinterpret them as Lana-approved new business policy. If an edge case contradicts existing approved behavior, report it with evidence rather than improvising.


docs/sprint-9-event-registrations-capacity-specifications.md