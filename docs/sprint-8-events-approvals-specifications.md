# ClubHub — Sprint 8: Events and Approvals

**Specification and implementation handoff | 1 December 2026**  
**Status:** Business decisions agreed in planning; implementation contracts below are proposed technical defaults unless explicitly marked approved. No code or database migration has been executed by this document's author.

**Companion:** [Sprint 8 logic changes](./sprint-8-logic-changes.md). Read both before coding. Keep the original sprint plan unchanged. The latest approved business decisions take precedence over earlier documents and prototype behavior. Do not turn a prototype's local state into production logic.

## 1. Objective, sources and boundaries

Deliver a complete event proposal → collaboration consent → parallel staff approval → automatic public publication flow, with real database persistence, authorization, rejection history, public browsing and the actual Figma React UI. A student can see the correct event price and eligibility, but cannot actually register/pay until Sprint 9.

Sources: [GitHub main](https://github.com/LanaHawash/ClubHub/tree/main) (reviewed tree SHA `58573543ece3cbc977a328287aa44614c3eb9ea9`, tree SHA not commit SHA); `docs/clubs-platform-sprint-plan.md` stories 8.1–8.6, `docs/sprint-logic-changes.md`, `docs/sprint-6-logic-changes.md`, `docs/sprint-6-membership-applications-payments-specifications.md`, `docs/data-integration-tracker.md`; [Figma Make](https://www.figma.com/make/n1jp7qLNGPogwxWy0lVVg0/University-Club-Hub-Interface) exported React source. Sprint 7 completion is reported by the team. This is a source review, not a locally executed regression suite. Verify current HEAD and working tree before beginning.

| Deliver now | Explicitly defer |
|---|---|
| Draft CRUD, event images, scheduling, delivery, registration configuration, fees and eligibility | Actual reservations, registration list, live capacity allocation, payment processing, expiry: Sprint 9 |
| Joint event invitations and explicit consent | Event revenue sharing/settlement (not specified; do not invent) |
| Staff decisions, revision safety, history, automatic publication | Published-event material changes, reapproval with existing registrants, cancellation/refunds: Sprint 9 |
| Public browsing and personalized price/eligibility | QR invitations, attendance, certificate generation: Sprint 10 |
| Private meeting-link storage and narrow update | Confirmed registrant access to meeting links: Sprint 9; embedded video meeting integration: future optional |
| Existing UI integration, errors, empty states, provenance of historical records | General notifications/dashboard aggregation: Sprint 11; generic audit log: Sprint 12 |

Do not build a workflow engine, new account type, duplicated membership subsystem, second payment module, generic event bus, live WebSocket infrastructure or category administration CRUD. Use small transactions and established NestJS/Prisma patterns. Mobile parity remains Sprint 12 per project handoff; no new mobile implementation in this slice unless the team already has one.

## 2. Baseline and reuse map

| Existing source (repository-relative) | Current evidence and action |
|---|---|
| `apps/api/prisma/schema.prisma` | Event, EventRegistration, Payment, Club, Account, SupervisorProfile, existing memberships and university records; extend, do not recreate. |
| `apps/api/prisma/migrations/20261012102409_add_events/migration.sql` | Existing event migration; never edit applied migration. |
| `apps/api/prisma/seeds/events-seed.sql` | Historical PUBLISHED events inserted by club name join; verify unmatched source clubs and duplicate seed execution. |
| `apps/api/src/modules/events/events.controller.ts` | GET list and detail only; extend. |
| `apps/api/src/modules/events/events.service.ts` | PUBLISHED visibility, upcoming/past UTC date comparison, archived-club history; refine. |
| `apps/api/src/modules/events/events.module.ts` | Register added controllers/providers; import existing AuthModule and ClubsModule. |
| `apps/api/src/modules/clubs/club-admin-assignments.service.ts` | `assertCanManageClub(clubId, accountId, db?)` enforces active STUDENT, current board, nonrevoked grant, ACTIVE club and active membership. Reuse inside transactions. |
| `apps/api/src/modules/clubs/clubs.module.ts` | Exports admin assignments and existing club services; do not duplicate them. |
| `apps/api/src/modules/auth/jwt-auth.guard.ts`, `roles.guard.ts`, `roles.decorator.ts` | Existing auth conventions; derive actor from `request.user.id`. |
| `apps/api/src/shared/membership/membership-time.ts` | `Asia/Hebron`, half-open membership interval; reuse timezone and active predicate, not membership application deadlines. |
| `apps/api/src/shared/uploads/image-validation.ts` | Reuse existing validation and limits; reference `club-images.controller.ts` for filesystem pattern. |
| `apps/web/src/staff/ClubAdminDashboard.tsx` | Existing Events navigation but no event content branch; add one. |
| `apps/web/src/staff/StaffApp.tsx`, `apps/web/src/deanship/DeanshipApp.tsx` | Existing Approvals navigation; mount shared real component wherever route is active. Verify actual route in App. |
| `apps/web/src/pages/Events.tsx`, `components/EventFeed.tsx`, `components/EventModal.tsx`, `components/EventCard.tsx` | Real public API, period tabs/filter/modal; retain layout, extend contract. Registration CTA disabled. |
| `apps/web/src/pages/Home.tsx` | Real upcoming feed plus hardcoded featured carousel; currently maps `seatsLeft` to capacity, which is not actual availability. Remove mock. |
| `apps/web/src/pages/ClubPage.tsx` | Upcoming events placeholder; connect real club endpoint. |
| `apps/web/src/App.tsx` | Existing auth/session refresh and page navigation; pass student access token and club navigation callbacks, do not replace App. |
| `apps/api/src/main.ts` | Existing global ValidationPipe (whitelist, forbid unknown, transform), no global `/api/v1` prefix. Browser `/api` proxy convention must remain. |

Previous decisions: club administrators are two individual STUDENT accounts (PRESIDENT, SECOND_ADMIN), not a shared CLUB login; board position is not equivalent to authorization; rolling memberships use `activatedAt <= now < expiresAt`; pending applications and future prepaid memberships are not active. Use existing university identity and faculty/major relationships, not a new student profile model. Do not modify Sprint 6 membership payment or board-nomination logic. Currency ILS; no dollars, fake bank cards or demo event rows in production screens.

## 3. Business rules (approved and selected technical defaults)

`BR-01` **Organizer.** One primary organizer (`Event.clubId`) owns the event. Both current authorized admins of that club may create/manage. Creator identity is provenance only and does not restrict later authorized admins. Collaborators cannot edit, submit, remove others or publish. All participating clubs must be ACTIVE and have an active assigned supervisor at submission. A club may host events open to students outside its membership eligibility.

`BR-02` **Consent.** Explicit acceptance by an authorized admin of every invited collaborating club is required before staff approval. Pending or declined invitations never count as participating consent. A declined invitation can be removed by organizer or explicitly reinvited. No self-invite, duplicate, archived club, or adding the organizer as collaborator. Invitation target is a club, not a named student, so either current authorized administrator may respond; record actor and time. No collaborator may change event content. A collaboration invite is an event-specific inbox, not Sprint 11 general notifications.

`BR-03` **Parallel approvals.** Every distinct active supervisor assigned to any participating club, plus one Deanship decision, is required. No sequencing. A supervisor covering several clubs decides once. Both staff roles may approve or reject directly, without club-admin privileges. Only final required approval automatically publishes, atomically. No separate publish button. The Deanship approval is one institutional decision by an authenticated active Deanship account; do not require every Deanship user to vote.

`BR-04` **Editable pending proposals.** Organizer can save changes without a manual withdrawal workflow. A staff decision must apply only to the exact version seen. Technical default for ambiguity after partial approval: any changed submitted content resets **all** staff approvals, even already-approved ones; preserve historical decisions. If no staff has decided, still invalidate the previous version and update queues immediately. If collaborators exist, changed content requires fresh consent (see BR-05); no silent reuse. A no-op save does not reset anything. A published event cannot use this editing path.

`BR-05` **Versioned consent (technical default).** Invitees consent to the exact event proposal revision, including participating club set, price, dates, eligibility and certificate flag. Any actual prepublication content or club-set change increments revision and returns existing accepted invitations to PENDING; previously declined ones remain declined until explicit reinvite. If an event was already submitted, retain submit intent and automatically open a new staff round once all collaborators accept and validation succeeds. During renewed consent, display `AWAITING_COLLABORATORS`, no staff decision permitted. Organizer may save corrections even while awaiting consent. On rejected events clear submit intent; explicit resubmit is required. If rejected and no content changed, still create a fresh round. These details resolve previously unspecified cases conservatively and should not be changed silently.

`BR-06` **Rejection.** Trimmed nonempty explanatory note required (reason, suggested corrections, etc.); approve note optional. A rejection closes that round immediately, event becomes REJECTED, all other pending votes become SUPERSEDED, recorded approvals/rejection remain intact. Organizer sees reasons and may edit/resubmit; no permanent cancellation implied. Staff My decisions lists actual decisions, including older versions. General audit log deferred.

`BR-07` **Published edits.** Sprint 8 locks published content except an online meeting-link update (restricted endpoint); never expose a generic edit bypass. Approved future policy: title/description corrections and cover-image changes can go live without reapproval; material changes such as dates/time, venue/mode, eligibility, fee, capacity, certificate or collaborating clubs require reapproval and affected students must be notified. Implement this distinction with registration and payment consequences in Sprint 9, not now. Do not claim unrestricted edits are implemented. Cancellation likewise Sprint 9.

`BR-08` **Fees.** Retain `isFree`, `memberFee`, `nonMemberFee`, `currency=ILS`. No discount engine. Free = both zero. Paid = at least one applicable positive tier; technical default allow member fee zero with paid nonmember tier, and require member fee <= nonmember fee for all-student events. For members-only paid event, member fee >0, nonmember fee stored 0 and not offered. Same prices allowed. Exact Decimal(10,2), reject negatives, overflow and >2 decimals; no floating arithmetic. A member of ANY participating club receives member price (technical default consistent with joint eligibility); nonmember gets nonmember price. Membership evaluated at request time with active interval, not historical or pending membership. Sprint 9 freezes applicable tier and amount at registration. Public displays both applicable prices; student sees own price with membership label and ILS. Ineligible students see reason, no actionable quote. Free events show Free, not 0 ILS. Do not multiply fee by capacity to fabricate collected revenue.

`BR-09` **Eligibility.** Empty academic selections mean unrestricted. Match selected faculty OR selected major; combine that result with membership condition using AND. Members-only means active membership in any participating club (organizer included). Independent of club classification and membership application eligibility. Active verified student account required to actually register later. Faculty and major IDs validated against existing records; reject duplicates, missing references. Only members-only restriction is represented by existing `EventEligibility` enum (ALL_STUDENTS/CLUB_MEMBERS); academic relations are independent.

`BR-10` **Categories.** Retain WORKSHOP, SEMINAR, CAMPAIGN, CONFERENCE, SOCIAL, VOLUNTEERING, OTHER; add COMPETITION, TALK, PERFORMANCE. Preserve all historical values. More categories can be added by reviewed enum migration later, not runtime free-text or admin CRUD in this sprint.

`BR-11` **Schedule.** New events require exact start date and time and future start on submission and final approval. End is optional; optional end date alone or end date/time accepted, duration control may derive end timestamp rather than store another independent field. Store actual instants for new events, use Asia/Hebron for display and local date conversion. Deadline is exact instant, strictly after current time and strictly before event start on submission and final approval. End date cannot precede start local date; exact end must be after start. Technical default: date-only end is exclusive midnight after that local date; if no end provided, classify event as past after start (do not pretend an end time is known; display started). Existing legacy dates can lack exact time. Reject invalid calendar dates, missing timezone, ambiguous/nonexistent DST local times unless a valid explicit offset resolves ambiguity. Avoid fixed +03:00 or browser timezone. On exact deadline registration closed; exact start means not upcoming. No stored COMPLETED status or daily rollover job.

`BR-12` **Registration modes.** Informational/no-registration events are legitimate public announcements (e.g. exhibition). Registration required, unlimited; registration required, limited. Retain `registrationOpen` as configured registration enabled flag, not derived live availability. Technical default: no-registration events have capacity/deadline null, no fee, no certificate or registration-based eligibility restrictions; allow public attendance without signup; online no-registration event not supported until a public access policy is defined. Registration required: deadline mandatory; capacity null or positive integer, never zero. No new registration actions in Sprint 8. Server returns derived `registrationState` (NOT_REQUIRED, OPEN, CLOSED, UNAVAILABLE as applicable; use OPEN only when published and now < deadline/start and registration enabled). UI does not imply seats are available merely because capacity is known.

`BR-13` **Delivery.** IN_PERSON requires physical location and no meetingLink; ONLINE requires platform name in location and optional HTTPS meetingLink (Figma allows later provision; require before actual online attendance in later sprint). No Zoom/Teams integration. Never return meetingLink publicly, including to signed-in but unregistered students; authorized organizer/collaborator/staff may see private proposal details. A published online organizer may set/replace/clear meetingLink via dedicated endpoint before event ends; no reapproval; future notifications Sprint 9/11. Reject unsafe URL schemes, credentials in URL, excessive length; no fetching remote meeting links.

`BR-14` **Certificates and attendance.** Store boolean `issuesCertificate`, default false. Figma's in-person certificate event uses QR invitation/check-in; online events use meeting link and manual attendance; in-person without certificate manual attendance. Sprint 10 decides actual issuance mechanics, QR validity begins at event start (not calendar midnight). No QR generation or attendance rows now.

`BR-15` **Drafts.** Figma requires title at least 3 chars even for save, max 70 for new title; allow incomplete description, scheduling, location/registration config in draft. Full validation on submit and final publication. Never replace missing real information with TBC or fake dates in persistence; null means unknown. Legacy long titles retained. Reject unsafe/oversize payloads. Draft deletion only for never-submitted drafts without historical approvals/registrations/payments; delete dependent proposal-only rows transactionally. Rejected/previously submitted events retain history; no delete shortcut.

`BR-16` **History.** Legacy historical events must be retained/reconciled, including real past approvals when evidence exists. Do not erase or invent facts, do not assign contemporary reviewers as if they approved years ago. See migration procedure. Preserve source URL. Legacy exception is not available through normal event creation.

`BR-17` **Visibility.** Public list/detail only PUBLISHED, never drafts/pending/rejected/cancelled or private fields. Upcoming events require primary organizer and accepted collaborating clubs active; historical published events remain visible when clubs archive. Technical default: a pending archived participant or missing/reassigned supervisor invalidates pending approval round, cannot publish; organizer must resolve or remove collaborator then resubmit/reconsent as necessary. Existing published historical records remain untouched. Supervisors only see their required review and authorized assigned-club event views; Deanship sees all management records read-only except staff decisions. Ordinary students cannot call management endpoints.

## 4. Lifecycle and concurrency

```mermaid
stateDiagram-v2
    [*] --> DRAFT
    DRAFT --> DRAFT: save / invite / consent
    DRAFT --> PENDING_APPROVAL: submit with all consents
    PENDING_APPROVAL --> PENDING_APPROVAL: partial approval or edit and new round
    PENDING_APPROVAL --> AWAITING_COLLABORATORS: edit invalidates consent
    AWAITING_COLLABORATORS --> PENDING_APPROVAL: all consent and validation passes
    AWAITING_COLLABORATORS --> AWAITING_COLLABORATORS: edit or decline
    PENDING_APPROVAL --> REJECTED: reject
    REJECTED --> DRAFT: edit
    REJECTED --> PENDING_APPROVAL: resubmit with current consents
    PENDING_APPROVAL --> PUBLISHED: last required approval
    PUBLISHED --> PUBLISHED: meeting link only in Sprint 8
    PUBLISHED --> CANCELLED: Sprint 9 only
```

AWAITING_COLLABORATORS is a submitted proposal waiting for renewed consent, not a second generic workflow. Initial draft submit with missing consent returns 409 and remains draft. If all renewed consents arrive after deadline/start or supervisor becomes unavailable, retain awaiting state with blocker; organizer edits to resolve, or explicit submit retries once valid. REJECTED edit moves to DRAFT, no automatic submission; reject reason remains via history. Deletion never allowed after a round existed. Store `revision` (content version, starts 1) and `approvalRound` (starts 0; increments only when creating staff rows). `revision` also used for invitation responses; approval mutation requires both revision and round. All organizer mutations require expectedRevision; approval/consent endpoints derive actors and require expected version. On mismatch 409, refetch and explicitly reconfirm; never automatically replay a stale approval. No-op save returns same revision. Use a row lock on Event (`SELECT ... FOR UPDATE` with parameterized Prisma SQL) in a transaction for proposal changes, invitations, decisions, publication and deletion. Check permission and state after lock. Read current supervisor assignments and active account/club inside transaction; serialize relevant club status/supervisor changes by locking participating Club rows in stable ID order before validating publication (do not introduce reverse lock order elsewhere; review existing transactions). Use serializable transaction/retry on serialization errors where necessary, bounded retries; no blind mutation retries from UI. An edit and final approval racing: whichever obtains lock first commits; if approval wins, edit returns 409 published; if edit wins, old approval returns 409 stale. Two staff approvals racing: exactly one publication, one publishedAt. Two admins consenting: same decision idempotent; opposite/repeated stale responses conflict. Same actor repeat approval for same round/decision returns current result without changing time; conflicting decision returns 409. Old round never counts. If supervisor mapping changes before final publication, supersede round and build a fresh one using current mappings if eligible; return explicit refreshed state, not false success. No silent approval transfer. Queue read excludes outdated assignments; service can reconcile on management/staff queue read or explicit submit retry; choose one deterministic reconciliation helper and test. No background workflow framework.

## 5. Database contract and migration

### 5.1 Existing models: additive changes

`Event`: retain ID UUID, `clubId` required relation, title, description, category, status, startDate/endDate (legacy date-only compatibility), startTime/endTime (legacy HH:mm projection), location, imageUrl, sourceUrl, registrationOpen, registrationDeadline (legacy date-only), eligibility, capacity, isFree, memberFee/nonMemberFee Decimal(10,2), currency, registrations, timestamps. Add/extend:

| Field | Prisma type / default | Meaning |
|---|---|---|
| status | EventStatus | DRAFT, AWAITING_COLLABORATORS, PENDING_APPROVAL, REJECTED, PUBLISHED, CANCELLED |
| category | EventCategory | append three categories above |
| createdByAccountId | String? @db.Uuid | FK Account Restrict; required by service for new events, nullable legacy |
| deliveryMode | EventDeliveryMode? | IN_PERSON/ONLINE; null allowed draft/unknown legacy, required new submit |
| meetingLink | String? @db.Text | private, HTTPS |
| issuesCertificate | Boolean @default(false) | future configuration |
| startsAt, endsAt | DateTime? @db.Timestamptz(6) | authoritative new precise schedule |
| registrationDeadlineAt | DateTime? @db.Timestamptz(6) | authoritative new deadline |
| revision | Int @default(1) | content version |
| approvalRound | Int @default(0) | round counter |
| submittedAt, publishedAt | DateTime? @db.Timestamptz(6) | submission intent/latest publication |
| legacyHistorical | Boolean @default(false) | migration/manual repair only, never user DTO |
| legacyReviewNote | String? @db.Text | historical provenance/unknowns; private |

Make legacy `startDate` nullable to permit incomplete drafts; existing public readers must tolerate null only for nonpublic/new draft; legacy published requires at least known startDate. Keep old date/time columns through Sprint 8; derive them from precise timestamps for new writes in university timezone, never accept independent conflicting fields. End date-only supplied as separate local `endDate` with `endsAt` null; derive effective end boundary from calendar date. RegistrationDeadline old date derived from exact timestamp. Legacy existing `startTime` may be absent; no invented midnight start for historical UI. Preserve existing indexes; add `[status, startsAt]`, `[clubId,status]`. Add inverse relations to Account, Club, Faculty, Major, SupervisorProfile as required by Prisma. No schema reset, no change to generated files by hand.

### 5.2 New models (all UUID PK, createdAt/updatedAt timestamptz; Restrict historical FKs)

| Model | Fields beyond common columns | Constraints |
|---|---|---|
| EventClub | eventId FK Event, clubId FK Club, status PENDING/ACCEPTED/DECLINED, invitedByAccountId FK Account, respondedByAccountId nullable FK Account, respondedAt nullable, acceptedRevision Int?, responseNote String? | unique(eventId,clubId); index(clubId,status); organizer not stored here; consent only current revision |
| EventApproval | eventId FK, round Int, revision Int, reviewerKey String (`SUPERVISOR:<profileUUID>` or `DEANSHIP`), reviewerType SUPERVISOR/DEANSHIP, supervisorId nullable FK SupervisorProfile, reviewerAccountId nullable FK Account (assigned supervisor account snapshot; null institutional Deanship until decision), coveredClubIds UUID array (snapshot of clubs covered), proposalSnapshot Json (immutable submitted content), status PENDING/APPROVED/REJECTED/SUPERSEDED, note nullable Text, decidedAt nullable timestamptz, supersededAt nullable timestamptz | unique(eventId,round,reviewerKey); index(reviewerAccountId,status); index(eventId,round); supervisor required only for supervisor type; actual decision immutable |
| EventEligibleFaculty | eventId FK, facultyId FK | unique(eventId,facultyId), index(facultyId) |
| EventEligibleMajor | eventId FK, majorId FK | unique(eventId,majorId), index(majorId) |

Use reviewerKey to avoid nullable unique ambiguity; no separate row per club when same supervisor. coveredClubIds is a historical snapshot, not authorization source. No additional generic approval tables. Supersede undecided rows only; retain actual approved/rejected status and mark round supersededAt on all obsolete rows, so My decisions can show history correctly. On rejection, mark nondeciders superseded; current round closed by event state. On published rows, all required statuses APPROVED and current revision; legacy exception explicit. EventClub represents current invitation state, not a full invitation history ledger; audit details beyond current response deferred Sprint 12. If evidence for historical approvals lacks exact decision time, allow null decidedAt only for manually imported legacy row with provenance; don't invent date. Technical default: legacy actual decision rows may use round 1 and revision 1 only if verified reviewer and scope are known; otherwise keep evidence in legacyReviewNote without representing a false complete approval chain.

### 5.3 Existing EventRegistration and Payment: no replacement

EventRegistration already has eventId/accountId, status CONFIRMED/PENDING_PAYMENT/CANCELLED, EventPaymentStatus, amountDue, registeredAt, payments and unique(eventId,accountId). Payment already supports membershipApplicationId OR eventRegistrationId and attempts/provider events. Verify existing XOR constraint in migration history, do not alter working membership code. Sprint 9 adds event-specific quote tier/deadline/expiry rules and decides whether duplicate cancellation can reactivate. No new registration/payment writes in Sprint 8. Do not treat seeded registrations as live seat counts unless verified. Future payment confirmation transaction must not overbook and must not call membership activation for an event target.

```mermaid
erDiagram
    CLUB ||--o{ EVENT : primary_organizer
    EVENT ||--o{ EVENT_CLUB : invites
    CLUB ||--o{ EVENT_CLUB : collaborates
    ACCOUNT ||--o{ EVENT : creates
    EVENT ||--o{ EVENT_APPROVAL : review_rounds
    SUPERVISOR_PROFILE o|--o{ EVENT_APPROVAL : assigned
    ACCOUNT o|--o{ EVENT_APPROVAL : decides
    EVENT ||--o{ EVENT_ELIGIBLE_FACULTY : selects
    FACULTY ||--o{ EVENT_ELIGIBLE_FACULTY : matches
    EVENT ||--o{ EVENT_ELIGIBLE_MAJOR : selects
    MAJOR ||--o{ EVENT_ELIGIBLE_MAJOR : matches
    EVENT ||--o{ EVENT_REGISTRATION : future_registration
    ACCOUNT ||--o{ EVENT_REGISTRATION : student
    EVENT_REGISTRATION o|--o{ PAYMENT : future_payment
```

### 5.4 Historical migration and recovery (mandatory gate 8A)

1. Fetch main, clean working tree, create `feature/sprint-8-events-approvals` from current approved main. Use normal Git workflow; no force push. Record `git rev-parse HEAD` in implementation PR. Back up `clubhub_dev` before any schema changes using PostgreSQL custom-format dump, verify backup readable; never commit dump or credentials. Test restore in separate scratch DB. Inventory all Event rows and counts by status/club, registrations/payments, nullable fields, duplicate titles/sourceUrl, source URLs, orphan references and unmatched club names in `events-seed.sql`/original import. Existing FK means actual null/orphan clubId would indicate older external data or drift; unmatched seed joins may have silently omitted events, not necessarily orphaned rows. Inspect real DB, not assume seed equals current data.
2. Create additive migration (`npx prisma migrate dev --name sprint_8_events_approvals --create-only` from `apps/api` against verified local dev database). Review SQL; no DROP TABLE, destructive replacement or reset. PostgreSQL enum additions may require separate migration before using new enum values in same transaction; test fresh and existing DB. Add fields/relations, mark preexisting historical published rows legacy only after classification, preserve IDs and old data. If existing published future rows lack evidence, reconcile before enabling public publication; do not silently grandfather future mock events. Do not use blanket `UPDATE` to fabricate timestamps or approvals.
3. Create `apps/api/prisma/seeds/sprint-8-legacy-events-reconciliation.sql` (reviewed manual DML, transaction, explicit stable event IDs/source identity, idempotent guards). For each row record old value, corrected value, reason/source, known organizer, known date/time, delivery, price, evidence of approval. Restore missing real historical events with verified club mapping (create club only via established governance if genuinely needed). Use explicit mapping instead of fuzzy guesses. If approval happened and reliable evidence identifies reviewer/decision/date, import it and note provenance; if unknown, document what is known, leave unknown fields null and retain legacy marker. Do not invent approvals to satisfy schema; do not delete records with registrations/payments. If demonstrably duplicate disposable seed records, prefer preserving and mapping; deletion only after team-approved reconciliation and backup, no dependent history. Preserve public historical reports even when some details unknown. Never rerun original bulk seed blindly; make corrected event seed idempotent for new environments, use real historical source identities. Keep a reconciliation report in `docs/sprint-8-legacy-events-reconciliation.md` (create during implementation, no personal data dumps).
4. Verify before/after counts and ID preservation, no broken FKs, all old payment/membership behavior unchanged, historical published rows visible and unknown times shown as TBA. Apply `npx prisma migrate deploy` for teammates after reviewing migration; `npx prisma generate`, `npm run build`. Use existing Prisma config; inspect package scripts. Never point destructive tests at dev. Preserve backup until verified. Data cleanup cannot be completed from source alone; team must inspect local data and evidence. This is a real implementation gate, not permission to guess.

## 6. API contract (browser `/api`, Nest routes without `/api` prefix)

Use JSON camelCase and UUIDs. Existing list returns array; preserve compatibility, add optional filters without wrapping array unexpectedly. New management/queue list use `{items,total,page,limit}` (page default 1, limit 20, max 100; invalid values 400); public list optional page/limit together, defaults retain existing full array for compatibility, cap only when callers explicitly page. Stable sort by startsAt or legacy startDate and id. Public API projection explicitly selects fields; never spread Prisma Event row containing meetingLink/reviewer details. Public routes remain anonymous; personalized route is separate JWT STUDENT endpoint. `@Param(..., ParseUUIDPipe)`; static routes declared before parameter routes where needed. Use existing Nest errors (statusCode/message/error); add stable error identifiers in response object for conflict cases rather than replacing global error format. 400 malformed input, 401 missing/invalid authentication, 403 wrong role/ownership, 404 unknown or public-hidden record, 409 stale revision/invalid lifecycle/consent blocker; 201 create, 200 other actions, 204 delete. Explicit `expectedRevision` and `expectedRound` integers; no client supplied actor or status. For delete use `?expectedRevision=N` to avoid unreliable DELETE bodies.

### 6.1 Routes and authorization

| Method & path (relative) | Actor | Body/query and result |
|---|---|---|
| GET `/events` | Anyone | period=upcoming/past/all (omitted all), category, clubId (organizer or accepted collaborator), from/to ISO local dates inclusive, optional page/limit; PublicEvent[] |
| GET `/events/:id` | Anyone | PublicEvent or 404 |
| GET `/clubs/:clubId/events` | Anyone | same filters scoped to club; PublicEvent[] |
| GET `/events/:id/eligibility/me` | STUDENT | StudentEventQuote, only public-visible event; not a reservation |
| GET `/clubs/:clubId/events/manage` | authorized admin of club | page/limit/status; owned plus accepted/invited collaborations (label invitation status), ManagementEvent summary |
| GET `/events/:id/manage` | organizer admin, invited collaborator admin, assigned supervisor scoped, Deanship | ManagementEvent with permissions; invitees only for their own invitation and proposal, no unrelated private data |
| POST `/events` | organizer admin | CreateEventDto incl organizerClubId, draft content; returns ManagementEvent |
| PUT `/events/:id` | organizer admin | SaveEventDto full editable content + expectedRevision; returns updated ManagementEvent; draft/rejected/awaiting/pending only |
| DELETE `/events/:id` | organizer admin | expectedRevision query; never-submitted draft only; 204 |
| GET `/events/:id/clubs` | scoped management actors | organizer + invitation status, response info as authorized |
| POST `/events/:id/clubs` | organizer admin | `{clubId,expectedRevision}` add or reinvite declined; returns updated ManagementEvent |
| DELETE `/events/:id/clubs/:clubId` | organizer admin | expectedRevision query; remove collaborator only; returns ManagementEvent |
| GET `/clubs/:clubId/event-invitations` | authorized admin of invited club | page/limit/status; real event-specific inbox |
| PATCH `/events/:id/clubs/:clubId/accept` | authorized admin of invitee | `{expectedRevision}`; returns current invitation and event state |
| PATCH `/events/:id/clubs/:clubId/decline` | same | `{expectedRevision,note?}`; returns state; note optional |
| PATCH `/events/:id/submit` | organizer admin | `{expectedRevision}`; creates round, or 409 blockers; current ManagementEvent |
| GET `/events/:id/approvals` | scoped organizer/collaborator admin, assigned reviewer, Deanship | current round and previous history, scoped reviewer info; no public access |
| GET `/approvals/pending` | SUPERVISOR/DEANSHIP | page/limit; only current undecided required approvals, with proposal snapshot |
| GET `/approvals/history` | SUPERVISOR/DEANSHIP | page/limit; actual actor's decisions (Deanship own account, not all decisions); historical snapshot summary |
| PATCH `/events/:id/approve` | required reviewer | `{expectedRevision,expectedRound,note?}`; current decision/event status/publication time |
| PATCH `/events/:id/reject` | required reviewer | `{expectedRevision,expectedRound,note}`; trimmed required reason; current status |
| PATCH `/events/:id/meeting-link` | organizer admin | `{expectedRevision,expectedUpdatedAt:string,meetingLink: string|null}`; published ONLINE only, before end; require expectedRevision; keep approved content revision unchanged because link is excluded from approval snapshot; use expected current meetingLink or updatedAt in DTO to avoid lost updates between admins; no new approval round |
| POST `/clubs/:clubId/event-images/upload` | authorized admin | multipart `file`; `{url}` |
| GET `/events/images/:filename` | public image read | validated random filename, binary image, nosniff; cover images only, never upload private documents |

Technical default: image upload access guarded, URL read public as for existing club covers; image itself can be reachable before proposal publication if URL known. No event metadata disclosed. Use separate directory `uploads/event-images`, size limit inherited (5 MiB), JPEG/PNG/WebP signature validation, UUID filename. Reject data URLs in event records; allow validated HTTPS cover URL or own upload URL. No server fetching arbitrary URLs. Local development storage only; persistent storage/orphan cleanup future hardening. Do not reuse Deanship-only upload endpoint by weakening its guard.

### 6.2 Request shapes and validation

```ts
// Wire contract, not copy-paste Prisma schema.
type EventContent = {
  title: string; description?: string | null; category?: EventCategory | null;
  startsAt?: string | null; endsAt?: string | null; endDate?: string | null; // YYYY-MM-DD if end time unknown
  deliveryMode?: 'IN_PERSON' | 'ONLINE' | null;
  location?: string | null; meetingLink?: string | null; imageUrl?: string | null;
  registrationOpen: boolean; registrationDeadlineAt?: string | null;
  capacity?: number | null; eligibility: 'ALL_STUDENTS' | 'CLUB_MEMBERS';
  eligibleFacultyIds: string[]; eligibleMajorIds: string[];
  isFree: boolean; memberFee: string; nonMemberFee: string;
  issuesCertificate: boolean;
};
type CreateEventDto = EventContent & { organizerClubId: string };
type SaveEventDto = EventContent & { expectedRevision: number };
```

Persist description as empty string for draft if existing column non-null; category draft default OTHER if not selected (UI default Workshop, never silently change category on submit). Exact timestamps ISO 8601 with offset or Z; server verifies date and frontend uses explicit Asia/Hebron conversions. If endsAt and endDate both supplied must match local day, otherwise 400. Draft validation still checks structural types, title length 3–70, description max 10,000, location max 255, URLs max 2048, array max 100 unique UUIDs, fee decimal string up to 8 integer and 2 fraction digits, capacity positive integer <= PostgreSQL Int max, notes max 2000. Draft incomplete values permitted; no invalid UUID/unsafe URL. Normalize whitespace; use decimal canonical string with two places in responses. Currency fixed ILS, not input. Full submit validation: description >=20, category selected, valid future exact start, location/mode, fee invariants, deadline/capacity/eligibility mode rules, active clubs, all accepted current revision, active supervisors. Do not accept `clubId`, `status`, `publishedAt`, `legacyHistorical`, `sourceUrl` on organizer create/edit except organizerClubId on create; sourceUrl legacy-only in this sprint. Collaborator changes are separate endpoints, never hidden inside save. Send complete editable form on PUT, missing required booleans/arrays/fees rejected; optional fields normalized to null; preserve server-only fields. If user sends invalid no-op save, validate before comparison. Same content uses canonical sorted IDs, normalized money and timestamp values to detect no-op.

### 6.3 Response projections

```ts
type PublicEvent = {
  id: string; title: string; description: string; category: EventCategory;
  status: 'PUBLISHED'; club: {id:string;name:string;logoUrl:string|null;classification:string};
  collaborators: {id:string;name:string;logoUrl:string|null}[];
  startDate:string; endDate:string|null; startTime:string|null; endTime:string|null;
  startsAt:string|null; endsAt:string|null; location:string|null;
  deliveryMode:'IN_PERSON'|'ONLINE'|null; imageUrl:string|null; sourceUrl:string|null;
  registrationOpen:boolean; registrationDeadline:string|null; registrationDeadlineAt:string|null;
  registrationState:'NOT_REQUIRED'|'OPEN'|'CLOSED'|'UNAVAILABLE';
  capacity:number|null; seatsLeft:null; // until Sprint 9, no fabricated availability
  eligibility:'ALL_STUDENTS'|'CLUB_MEMBERS';
  eligibleFaculties:{id:string;name:string}[]; eligibleMajors:{id:string;name:string}[];
  isFree:boolean; memberFee:string; nonMemberFee:string; currency:'ILS';
  issuesCertificate:boolean; publishedAt:string|null; period:'upcoming'|'past';
};
type StudentEventQuote = {
  eventId:string; eligible:boolean; reasons:('ACADEMIC_RESTRICTION'|'MEMBERSHIP_REQUIRED'|'INACTIVE_ACCOUNT')[];
  isMember:boolean; tier:'MEMBER'|'NON_MEMBER'|null; amount:string|null; currency:'ILS';
  registrationState:PublicEvent['registrationState']; canRegister:false; // actual registration deferred
};
```

ManagementEvent uses equivalent content fields (nullable incomplete values) + revision, approvalRound, status, organizer identity, meetingLink, consent list, staff round summary/history, submittedAt, publishedAt, updatedAt, permissions `{canEdit,canDelete,canSubmit,canRespond,canUpdateMeetingLink,canApprove,canReject}`, blockers as stable code list. Do not use `PublicEvent & {status:...}` intersection with PUBLISHED; separate type. Include current approval rows with reviewer display name/role, covered clubs, decision, note, decidedAt, revision/round, supersededAt. Do not return password/email/university IDs or other unrelated sensitive fields. Store the small immutable review snapshot of visible proposal (title, description, schedule, fees, eligibility, clubs, mode, capacity, certificate, location, image reference; no meetingLink needed for history) on each EventApproval as `proposalSnapshot Json` (defined in 5.2); avoids displaying revised content as what historical reviewer saw. Capture at round creation, never overwrite. Historical evidence may omit unknown snapshot fields. Consent view shows current proposal and expected revision; history not fabricated. Staff decision response can use `{eventId,status,revision,approvalRound,publishedAt,decision}`. Conflict error codes: STALE_EVENT_REVISION, STALE_APPROVAL_ROUND, EVENT_NOT_EDITABLE, COLLABORATION_PENDING, COLLABORATION_DECLINED, SUPERVISOR_REQUIRED, EVENT_DEADLINE_PASSED, REVIEWER_CHANGED, ALREADY_DECIDED, EVENT_NOT_DELETABLE. Validation errors include field messages using current Nest style. Public filter unknown period/category 400. `from > to` 400. Public legacy missing time handled by local date fallback. Public route must not serialize `createdByAccountId`, invitation response notes, reviewer account IDs, legacyReviewNote, proposalSnapshot, meetingLink, registrations or payment info.

### 6.4 Example flow

Create draft A → invite B → B accepts revision 2 → A submits revision 2 round 1 → supervisor S (covers both) approves → A corrects description at revision 2 → revision 3, round 1 superseded, B needs fresh consent → B accepts revision 3 → round 2 opens automatically → Deanship approves → S approves → PUBLISHED exactly once. A tries generic PUT: 409. Student member of B sees member fee; visitor sees both tiers; registration CTA disabled until Sprint 9. If Deanship rejects round 2 instead, reason visible, no publication; A edits/resubmits with new consent/round as applicable.

## 7. Authorization matrix

| Action | Visitor | Student ordinary | Organizer admin | Collaborator admin | Assigned supervisor | Deanship |
|---|---|---|---|---|---|---|
| Public events | Yes | Yes | Yes | Yes | Yes | Yes |
| Own eligibility/price | No | Yes | Yes as student | Yes as student | No | No |
| Draft/create/edit/delete | No | No | Yes scoped | No | No | No |
| Invite/remove/submit | No | No | Yes scoped | No | No | No |
| Accept/decline | No | No | No for own event | Yes own invite | No | No |
| Private details/history | No | No | Own | Invited/accepted scoped | Assigned scoped | All |
| Approve/reject | No | No | No | No | Required reviewer only | Required institutional decision |
| Published meeting link edit | No | No | Own ONLINE | No | No | No |

Account role alone never grants student admin actions. Recheck current active membership/board/grant for every call. Archived club cannot create/submit/accept/manage write. Removed invite no longer grants access. Declined invite may see its own response until removed, but no future private event changes (technical default). Staff cannot approve after role deactivation/reassignment. Historical My decisions own actor can see stored snapshot without regaining access to current unrelated event. GET list filters by actor at DB query or service scope, not frontend. Never trust organizerClubId to authorize operations on unrelated event. Reject cross-club ID guessing. Use current active staff account check even if JWT still valid.

## 8. Backend implementation file ledger

All paths below relative to repository root. CREATE paths are proposed exact names; MODIFY existing paths verified in tree. Do not replace entire existing modules; extend indicated functions. Keep controller thin and service authoritative. New DTOs use class-validator and existing ValidationPipe. No manually editing `src/generated/prisma`.

| Action | Path | Required change |
|---|---|---|
| MODIFY | `apps/api/prisma/schema.prisma` | Models/enums/relations/indexes from §5 |
| CREATE | `apps/api/prisma/migrations/<generated_timestamp>_sprint_8_events_approvals/migration.sql` | additive reviewed migration; additional enum/backfill migration if PostgreSQL requires |
| MODIFY | `apps/api/prisma/seeds/events-seed.sql` | deterministic safe seed behavior and historical marker; preserve records/source |
| CREATE | `apps/api/prisma/seeds/sprint-8-legacy-events-reconciliation.sql` | team-reviewed data repair |
| CREATE | `apps/api/src/modules/events/dto/create-event.dto.ts` | EventContent + organizerClubId |
| CREATE | `apps/api/src/modules/events/dto/save-event.dto.ts` | full EventContent + revision |
| CREATE | `apps/api/src/modules/events/dto/event-query.dto.ts` | period/category/club/date/pagination validation |
| CREATE | `apps/api/src/modules/events/dto/event-actions.dto.ts` | versioned submit/invite/consent/approval/meeting link DTOs; shared content class if useful |
| CREATE | `apps/api/src/modules/events/event-time.ts` | exact times, local date projections, effective end, legacy fallback |
| CREATE | `apps/api/src/modules/events/event-validation.ts` | draft/full validation and normalized equality |
| CREATE | `apps/api/src/modules/events/event-eligibility.service.ts` | faculty/major and active memberships across participant IDs, Decimal quote |
| MODIFY | `apps/api/src/modules/events/events.service.ts` | public safe projection/list/detail, management CRUD, ownership, image references, lock helper; remove UTC-midnight filter |
| CREATE | `apps/api/src/modules/events/event-approvals.service.ts` | collaboration changes/consent, revision invalidation, round creation, reviewer reconciliation, decisions, final publication, snapshots |
| MODIFY | `apps/api/src/modules/events/events.controller.ts` | public endpoints and authenticated event management/actions; explicit guards |
| CREATE | `apps/api/src/modules/events/event-approvals.controller.ts` | `/approvals/pending`, `/approvals/history` |
| CREATE | `apps/api/src/modules/events/club-events.controller.ts` | `/clubs/:clubId/events`, manage and invitations paths; no ClubsModule dependency cycle |
| CREATE | `apps/api/src/modules/events/event-images.controller.ts` | upload/read with existing image validator and admin grant |
| MODIFY | `apps/api/src/modules/events/events.module.ts` | import AuthModule, ClubsModule; register all above; use existing Prisma injection convention |
| CREATE | `apps/api/src/modules/events/event-time.spec.ts` | boundary/DST tests |
| CREATE | `apps/api/src/modules/events/event-validation.spec.ts` | DTO/domain validation cases |
| CREATE | `apps/api/src/modules/events/event-eligibility.service.spec.ts` | academic/member/pricing tests |
| CREATE | `apps/api/test/events-approvals.integration.spec.ts` | real PostgreSQL state, ownership, races, legacy visibility |
| MODIFY | `docs/data-integration-tracker.md` | mark verified items only after end-to-end checks; retain future items |

Avoid circular dependencies between EventsService and EventApprovalsService: events service owns CRUD/projection; approval service owns transition functions accepting transaction client and normalized proposal, no callback to EventsService; controller orchestrates reads/writes or service calls one direction. Use existing `assertCanManageClub` transaction argument. Do not modify `club-admin-assignments.service.ts`, `club-eligibility.service.ts`, auth, membership/payments controllers unless a separately justified defect is found. Club reassignment/archive handling should initially be reconciliation at event service boundary, not broad changes to ClubsService; verify locks/ordering against existing code. No generic repository class just because original architecture plan mentions repository layer; follow existing direct Prisma service convention.

## 9. Figma React integration and file ledger

Actual source was retrieved from Figma Make. Use JSX/layout, responsive behavior, typography, colors, icons and component structure directly from exported files, adapted to existing styles. Do not copy mock `CLUBS`, `FACULTIES`, `IMAGES`, `NOW`, `useStore`, `saveEvent`, `eventStats`, `evStatus`, fake IDs or base64 data URLs. Existing `App.tsx`, navigation, authenticated account and previous user-requested differences are authoritative. Preserve visual design except approved changes: two ILS prices, collaboration controls/inbox, expanded categories, optional end, no-registration mode, version-safe approvals and disabled future actions.

| Action | Target repository path | Figma source / exact work |
|---|---|---|
| CREATE | `apps/web/src/api/events.types.ts` | canonical API types from §6; no duplicated ApiEvent definitions |
| CREATE | `apps/web/src/api/events.ts` | fetch list/detail/quote/manage/CRUD/invites/approve/reject/upload; bearer token on protected requests; error parsing, abort support |
| CREATE | `apps/web/src/utils/eventDates.ts` | Asia/Hebron datetime-local conversion, formatting, legacy calendar fallback; no hardcoded offset |
| CREATE | `apps/web/src/staff/ClubAdminEvents.tsx` | port Figma `src/admin/Events.tsx` list/detail, local view navigation, real data and state badges |
| CREATE | `apps/web/src/staff/ClubAdminEventEditor.tsx` | port Figma `src/admin/EventEditor.tsx`, preserve Panels/Fields, replace mock data and save handlers; real university selectors and fee fields |
| CREATE | `apps/web/src/staff/EventCollaborationsPanel.tsx` | extension in Figma style within editor/detail: invite active clubs, current consent, remove/reinvite; no collaborator edit rights |
| CREATE | `apps/web/src/staff/EventInvitations.tsx` | event inbox using Figma `src/admin/Inbox.tsx` styling; actual accept/decline and proposal preview |
| CREATE | `apps/web/src/staff/EventApprovals.tsx` | port Figma `src/staff/Approvals.tsx`; Waiting/My decisions, review details, all required supervisors, rejection note, stale version handling |
| MODIFY | `apps/web/src/staff/ClubAdminDashboard.tsx` | add Events branch and event invitation access, keep members/payments/club/overview unchanged |
| MODIFY | `apps/web/src/staff/StaffApp.tsx` | mount EventApprovals in approvals section for current role, retain clubs/supervisors |
| MODIFY | `apps/web/src/deanship/DeanshipApp.tsx` | wire approvals if this shell is actually mounted; do not create duplicate navigation route if unused |
| MODIFY | `apps/web/src/App.tsx` | pass current student token and club navigation to event public screens; preserve auth/session and staff routing |
| MODIFY | `apps/web/src/pages/Events.tsx` | use canonical API mapper, retain period/category/filter UI and real detail modal; optional club/date filter and paging without truncation |
| MODIFY | `apps/web/src/components/EventFeed.tsx` | shared mapping; show actual two-tier/public or personalized amount, no fake seats; retain list design |
| MODIFY | `apps/web/src/components/EventCard.tsx` | real date/time/category/organizer/image; preserve layout |
| MODIFY | `apps/web/src/components/EventModal.tsx` | remove fixed +03:00 deadline, use server state; show organizer and collaborators, mode, optional end/certificate, academic/member restrictions, quote on open for signed-in student; real View club action; registration still disabled |
| MODIFY | `apps/web/src/pages/Home.tsx` | remove hardcoded featured event imports/array; use first up to 3 published upcoming events (technical default, no featured flag), preserve carousel; zero empty state, one no controls, many safe index/reset; remove `seatsLeft: event.capacity` |
| MODIFY | `apps/web/src/pages/ClubPage.tsx` | replace Upcoming events placeholder with club-scoped public feed; include collaborator events; reuse modal |
| CREATE if needed | `apps/web/src/staff/EventImageUpload.tsx` | adapt current `ClubImageUpload.tsx` and Figma upload layout; event route and token; preview, remove, file limits, disable save during upload |

Calendar: Figma `src/pages/EventCalendar.tsx` exists but current GitHub no separate calendar page. Sprint 8 keeps existing Events period/list route and Home Full calendar navigation; optional calendar layout is not required by approved scope. Do not add unrelated navigation. Figma source files `src/data.ts`, `src/store.tsx`, `src/pages/Payment.tsx`, `src/pages/Invites.tsx`, `src/pages/Dashboard.tsx`, `src/admin/Expenses.tsx` are evidence of future workflow only, not copied as live data/logic now.

Editor interaction: save draft vs submit separate; show full field validation and server blockers; paid toggle reveals member and nonmember ILS inputs (members-only hides irrelevant tier), free resets both; show optional end date/time, date/time local to university, registration not required disables incompatible controls, limited/unlimited selection, explicit faculty/major chips and membership flag, online mode shows platform/link; preserve Figma preview, no invented revenue/registration figures. Edit published button absent except meeting link. Pending edit displays warning that staff approvals and consent reset; no manual withdrawal. Invitee preview is read-only with accept/decline and stale reload. Approval cards show current revision and round, exact event details, required supervisor coverage, rejection note field, optional approval note, My decisions actual immutable snapshots. Poll active queues approximately every 15 seconds and on focus, refresh on mutations; stop on unmount, do not overwrite unsaved editor inputs; no WebSockets. Disable buttons while submitting. Handle 409 by reloading, preserving local edits for comparison and requiring explicit new action. Loading/error/empty states distinct; no fallback demo data. Responsive and keyboard-accessible modal/focus behavior. No UI fake success if request fails. Never put meeting link on public modal or page HTML.

## 10. Implementation sequence and gates

Use one small reviewed slice at a time. Original 8.1–8.6 mapping retained. Backend first then actual Figma integration, as agreed. Do not start next slice until current tests pass. Suggested commands (Windows PowerShell, repo root unless stated):

```powershell
git switch main
git pull --ff-only origin main
git switch -c feature/sprint-8-events-approvals
# After backup and verified local DB target:
cd apps/api
npx prisma migrate dev --name sprint_8_events_approvals --create-only
# Inspect SQL, then apply reviewed migration using migrate deploy
npx prisma migrate deploy
npx prisma generate
npm run build
```

Never use migrate reset, db push --accept-data-loss, or destructive test commands on dev. Existing test commands must be checked in package.json; local test DB is `clubhub_test`, separate from `clubhub_dev`. From `apps/api` derive test URL from local dev only after verifying localhost/127.0.0.1:5433 and `/clubhub_dev`; replace path with `/clubhub_test`, assert target, save/restore env in try/finally, deploy migrations to test DB, run existing Jest suite and targeted new tests. Do not print credentials. If local setup differs, verify actual test isolation rather than hardcoding unknown credentials. Run `npm run build` in `apps/web` too; run configured lint/tests where available. No tests have been executed in this planning handoff.

| Slice | Work and gate |
|---|---|
| 8A Schema & data | backup, inventory, additive migration, generate Prisma, reconcile history, fresh/existing DB tests; gate counts/FKs and all earlier regression tests |
| 8B Draft CRUD | DTO/time/validation, ownership, management projections, image upload; gate T01–T08 and T34 |
| 8C Joint events & eligibility | consent/invitations, academic relations, price quote; gate T09–T18 |
| 8D Approvals | submit, deduplicated reviewers, revision reset, reapproval rounds, reject/history, publication, stale/concurrent cases; gate T19–T33 |
| 8E Public API | safe projections, filters/history/archive/time, eligibility and no fake capacity; gate T35–T42 and full regression |
| 8F Club admin UI | port actual Figma editor/list/details/inbox, real uploads and APIs; visual check T43–T48 |
| 8G Staff/public UI | actual approval screens, Home/Events/ClubPage, price and privacy, end-to-end demo; gate T49–T56, both builds and regression, PR review |

## 11. Acceptance tests (minimum)

| ID | Scenario / expected result |
|---|---|
| T01 | Ordinary student, expired/revoked/future board member, CLUB role or other club admin cannot create/manage; current PRESIDENT and SECOND_ADMIN can. |
| T02 | Create incomplete draft with valid title; server owns ID, status, organizer and actor; no public visibility. |
| T03 | Draft save accepts incomplete description/location, but malformed UUID/time/URL/fee/unknown fields rejected. |
| T04 | Submit incomplete, past start, invalid deadline equality or end before start rejected; no approval rows. |
| T05 | Exact local date/time round trips Asia/Hebron; winter/summer offset, DST gap/fold, midnight boundary tested. |
| T06 | No registration free exhibition allowed with null capacity/deadline; incompatible paid/cert/restrictions blocked. |
| T07 | Limited capacity >0, unlimited null; invalid zero/negative/fraction blocked; pricing precision tested. |
| T08 | Never-submitted draft deletes with dependent proposal rows; previously reviewed/registration-linked draft cannot delete. |
| T09 | Invite active collaborator, duplicate/self/archived forbidden; organizer cannot accept for invitee. |
| T10 | Invitee current admin accepts; ordinary student/other club denied; invitee cannot edit/submit. |
| T11 | Decline blocks submit, removal/reinvite permitted; no public invitation leak. |
| T12 | Submit requires all accepted at current revision; pending consent remains draft. |
| T13 | Change content/club set resets consent, stale accept 409; identical save no reset. |
| T14 | Faculty OR major match; empty academic unrestricted; independent of organizer club classification. |
| T15 | Members-only requires active membership in organizer or accepted collaborator; expired/future/pending not sufficient. |
| T16 | Academic AND membership intersection; ineligible reason/quote null. |
| T17 | Two prices personalized for active member/nonmember; member of collaborator qualifies; fixed ILS exact Decimal. |
| T18 | Free and members-only price rules, no duplicate eligibility links. |
| T19 | Submit single club creates one supervisor + one Deanship row. |
| T20 | Joint clubs with same supervisor create one distinct supervisor row covering both; different supervisors each required. |
| T21 | Parallel order supervisor first or Deanship first both work; partial not public. |
| T22 | Final approval publishes atomically once, publishedAt set, public visible. |
| T23 | Reject requires trimmed nonempty reason; pending others superseded; old decisions retained. |
| T24 | Correct rejected event and resubmit creates fresh round; no previous votes reused. |
| T25 | Edit pending before votes automatically updates round and staff preview, no withdrawal. |
| T26 | Edit pending after partial vote resets all, previous My decisions preserved with old snapshot. |
| T27 | Joint pending edit waits for renewed consent, then auto-opens fresh round; decline keeps blocker. |
| T28 | Stale reviewer revision/round returns 409; wrong/unassigned/inactive supervisor forbidden. |
| T29 | Concurrent final approvals publish once; retry same decision idempotent, conflicting decision rejected. |
| T30 | Race edit vs final approval serialized; no stale content publication. |
| T31 | Reassignment/archived collaborator/missing supervisor blocks stale publication; new round when valid, no old vote transferred. |
| T32 | Deadline/start passed before final approval prevents publication; organizer can correct future schedule. |
| T33 | Published generic edit/delete/submit blocked; narrow online link update works only organizer, valid HTTPS, no reapproval; in-person rejected. |
| T34 | Image allowed JPEG/PNG/WebP, too large/invalid signature/unauthorized rejected; safe filename, nosniff and no path traversal. |
| T35 | Public list/detail hides draft/pending/rejected/cancelled and private fields, including meetingLink and reviewer history. |
| T36 | Public period/category/date/club filters, organizer and collaborator inclusion, stable sorting/pagination compatibility. |
| T37 | Archived organizer or collaborator hides upcoming; completed historical records remain visible. |
| T38 | Legacy published date-only retained, unknown time displayed as unknown, no fabricated approvals. |
| T39 | Legacy migration preserves IDs and dependent registration/payment FKs, fresh migrate works. |
| T40 | No-registration event shows informational state, no reserve CTA; exact deadline closed. |
| T41 | Seats left unknown, no fake full/available count; no registration/payment endpoint invoked. |
| T42 | Personalized quote protected by STUDENT JWT; public still anonymous, inactive account blocked. |
| T43 | Figma organizer list/editor/preview styling preserved; actual fields, dual ILS prices, all categories. |
| T44 | Save draft, reload, edit, image preview, failure retry, no mock row or fake success. |
| T45 | Real faculty/major/club selection; no hardcoded IDs; server validation shown. |
| T46 | Two club admins see shared persisted event; invitee accepts in real inbox; collaborator read-only. |
| T47 | Pending edit UI warns reset, stale state handled without overwriting unsaved changes. |
| T48 | Published screen no generic edit; private meeting link only allowed action. |
| T49 | Actual Figma Waiting/My decisions tabs for supervisor/Deanship, shared supervisor shown once. |
| T50 | Staff sees latest revision after refresh/poll, stale button cannot approve; note validation. |
| T51 | Full joint event demo rejection → correction → consent → parallel approval → public. |
| T52 | Home carousel zero/one/many real published upcoming, no fake slides/seat counts. |
| T53 | Club profile events real and modal links to organizer/collaborator; Events filters and past tab work. |
| T54 | Student member vs nonmember price, visitor both, eligibility reasons, no registration yet. |
| T55 | Keyboard/modal focus/responsive layout; loading/error/empty states; no private field leakage. |
| T56 | All existing auth/clubs/board/membership/payment/card/photo/finance tests and API/web builds pass; no regressions. |

## 12. Future-sprint handoff (mandatory, not implemented now)

**Sprint 9:** Register only published visible event, registration required and now before exact cutoff/start, eligible student; recheck active membership across participants and quote tier server-side; freeze price/currency and eligibility at registration according to approved policy. Reuse existing EventRegistration and Payment/PaymentAttempt/provider callback architecture. Confirm free seat atomically; paid pending holds no seat under original plan; verified payment/cash confirmation must allocate seat transactionally, late/full paid charge reconciliation/refund handled without membership activation. Do not inherit 14-day or 30-minute membership grace automatically. Decide event-specific payment deadline/grace, cancellation/refund, organizer/collaborator registration list and cash authority before coding; recommended primary organizer collects, not Deanship, no revenue sharing invented. Implement public material changes reapproval and student notifications, retaining old approved version until safe transition policy chosen; no silent fee repricing or reservation loss. Minor title/description/cover updates immediate, meeting link exception retained. Confirmed registrants only get meeting link; cancellation and notification policy explicitly specified before implementation. Use actual Figma payment/invites UI, not mock store.

**Sprint 10:** QR invitations/check-in start at exact startsAt, in-person certificate events use QR per Figma; manual attendance for others; confirm attendance only for eligible confirmed registrations (decide walk-in event handling separately), certificate flag controls issuance, no duplicates, activity timeline. No invented historical attendance. **Sprint 11:** General notifications for collaboration invitation/decision, event submission, rejection, publication, material changes, cancellation, meeting link updates and registration/payment events; deliver idempotently to scoped recipients. Sprint 9 must already ensure required event-change notifications via minimal appropriate mechanism; Sprint 11 consolidates. Dashboard approval/registration counts from actual data. **Sprint 12:** Generic AuditLog records actor account, club, event ID, action, old/new revision/round, consent/decision note, timestamp, publication, meeting-link changes (redact actual secret URL), future fee/cancel/refund actions; do not fabricate earlier history. Preserve EventApproval snapshots and actor fields now for traceability. Permission matrix, durable image storage, orphan cleanup, deployment hardening and mobile parity. Do not forget individual STUDENT admins, never shared account attribution.

## 13. Definition of done and sign-off

Reviewed PR into main, all slice gates/test suite and builds passing against isolated test DB, migration applies to teammate's existing database without data loss, reconciliation report and actual source/commit references recorded, real UI verified by team against exported Figma, original sprint plan unchanged, tracker updated with actual status. Demo: organizer drafts joint online or in-person event, invites collaborator, collaborator accepts, staff approves in either order, pending edit resets decisions, rejection history retained, resubmission publishes only when complete, public/home/club shows event, two students see correct ILS price, registration action still honestly deferred. No implementation claim before tests and merge.

### Technical defaults requiring team awareness (not new unapproved business scope)

Pending edits after one reviewer approved reset all votes; collaborator consent versioning and automatic resumed submission; same supervisor dedup snapshot; one institutional Deanship decision; member tier any participating club; price zero tier/order constraints; informational event compatibility; optional meeting link until later attendance; date-only end boundary and no-end past classification; public array compatibility; first three real upcoming featured events; image URL public-by-possession; exact DTO/file names and concurrency strategy. These are selected to make implementation deterministic, not facts independently approved in conversation. If team objects, amend both docs before coding rather than silently changing behavior. Historical data/evidence and full local regression remain unverified; route mounting and actual package scripts must be checked during 8A/8F. No new implementation files were created in GitHub by this handoff.
