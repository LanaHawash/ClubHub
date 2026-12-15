# ClubHub — Sprint 10 Logic Changes, Clarifications, Exceptions & Future-Sprint Handoff

**Date:** 15 December 2026  
**Companion:** `sprint-10-attendance-certificates-activity-specifications.md`  
**Baseline:** `main` at `010cc37bd8d6d08a8f704d0778f8ec71e19775c0`  
**Business decisions:** Approved by Lana in Sprint 10 planning.  
**Implementation:** Not started by this planning task; owner not assigned here.

## 1. Status vocabulary and hierarchy

- **APPROVED:** Lana explicitly confirmed the business rule. Does not mean code exists or tests passed.
- **INHERITED:** Existing approved previous-sprint rule remains authoritative.
- **BASELINE VERIFIED:** Specific source retrieved and inspected; not equivalent to runtime verification.
- **TECHNICAL DEFAULT:** Proposed implementation representation, subject to source compatibility; not silently approved new business or visual policy.
- **PENDING VERIFICATION:** Exact source/design/runtime evidence is missing.
- **IMPLEMENTED — VERIFIED:** Reserved for actual code diff, executed tests, review and merge evidence; none assigned to new Sprint 10 features yet.

Keep the original plan and historical sprint files unchanged. This companion records approved amendments and their implementation implications; the companion specification controls execution. Latest explicit business decisions take precedence over original generic stories; newest Figma source governs appearance only. No implementation agent may resolve an actual business conflict by silently redefining approved behavior.

## 2. Master deviation register — original Sprint 10 stories

| ID | Original scope / issue | Approved rule | State / specification acceptance |
|---|---|---|---|
| D10-01 | 10.1 only after event starts; end boundary unspecified | Attendance starts at event start and remains recordable until administrator finalization, including after event end. No fixed correction deadline. | APPROVED, choice B; T04,T07 |
| D10-02 | 10.1 club admin; joint-event permissions unspecified | Primary and accepted collaborator administrators can collect attendance; only primary administrator finalizes and issues certificates. | APPROVED, choice B; T06–08 |
| D10-03 | 10.1 manual attendance generic; D9-22 restricted modes | In-person certificate attendance strictly QR or short code; no manual override by anyone, even primary admin. Online certificate attendance manual only. No attendance for noncertificate events. | APPROVED, choice A; INHERITED D9-21/22; T01–05 |
| D10-04 | 10.2 automatic vs selected recipients unresolved | Primary administrator initiates one manual batch after conclusion and finalization; all eligible verified attendees receive certificates, not individually selected students. | APPROVED, choice B; T07–09 |
| D10-05 | 10.2 organizer recognition unspecified | Confirmed organizers with verified attendance receive same certificate template, content identifies organizer instead of ordinary attendee. | APPROVED, choice B; T01,T08,T10 |
| D10-06 | 10.2 correction after issuance unspecified | Attendance permanently locked after issuance. No ordinary reopening, correction, revocation/replacement workflow in this sprint. | APPROVED, choice A; T07–09 |
| D10-07 | 10.4 activity history; optional expansion proposed | Activity history exclusively events of all existing categories, with registrations, event organizer participation, attendance and certificates. Actual Student Profile event history and calendar, not dashboard. Memberships, cards, expiration and board appointment history excluded. | APPROVED, choice A and explicit clarification; T12–13,T16 |
| D10-08 | 10.3 view/download own certificate | Preserve original ownership and document-content requirements; immutable historical record and repeat PDF download. | RETAINED; T10–11 |
| D10-09 | 10.1 new Attendance, 10.2 new Certificate | Current schema lacks these models; reuse existing EventRegistration, generation/history and EventInvitation, add minimal relations and lifecycle markers. No separate activity table. | TECHNICAL DEFAULT; T02–03,T09,T17 |
| D10-10 | 10.1 original GET/PUT attendance and PATCH registration attendance | Proposed single QR/code POST, online-only PATCH, separate finalization POST, scoped read; align actual route prefix/naming conventions. No generic in-person manual or bulk endpoint. | TECHNICAL DEFAULT; T01–07 |

The seven decisions are closed; do not reopen them as generic planning questions. D10-08 through D10-10 are retained scope or implementation proposals, not extra user approvals.

## 3. Prior-sprint amendments: exact rule-level crosswalk

| Earlier source / rule | Sprint 10 consequence |
|---|---|
| Sprint 3.5, `sprint-logic-changes.md`: named student admins; president/second admin permission slots, not shared CLUB login | Use authenticated account and effective ClubAdminAssignment. Attribute marks/finalization/issuance to actual actor. Ordinary board position does not grant admin rights. |
| Sprint 4 academic eligibility and effective board appointments | Registration already establishes eligible participant; attendance never creates a new eligibility rule or membership. Do not re-evaluate old academic/membership prices at check-in. |
| Sprint 5 rolling membership, versioned fees and windows | Membership lifecycle remains separate; expired membership cannot erase historical event achievement. No activity-history membership duplication. |
| Sprint 6 Payment/Attempt/provider abstraction, exact ILS, confirmation and membership activation | Paid registration confirmation is eligibility prerequisite, not proof of attendance. No new payment or provider workflow; no changes to cash/online/grace or board-nominee exceptions. |
| Sprint 7 member lists, profile, photo and membership cards | Preserve Clubs area and expired membership-card stamp. Reuse document-generation infrastructure only if compatible; no card layout reuse for certificate. |
| Sprint 8 published event schedule, approval/revision and collaboration | Authoritative PUBLISHED event and accepted collaborators for current revision govern attendance, not candidate data. Do not add competing approval or completed-event enum. |
| Sprint 8 informational/no-registration and legacy events | Preserve no ordinary registration/payment/QR semantics; do not backfill attendance or certificates from historical display records. Configuration conflict if a certificate event lacks an authorized attendance path must be resolved explicitly. |
| D9-01–07 registration status, capacity and payment grace | Only confirmed eligible participants; pending holds no seat and is never attendance-eligible. Attendance consumes no seats and does not change money or status. |
| D9-08 scoped roster | Reuse read access for primary/collaborator admins, current supervisors and Deanship. Primary-only financial details unchanged. Attendance write permissions narrower than read. |
| D9-09–11 material revision, freeze, immutable published fees and eligibility | Use current published revision and valid credential; obsolete revision cannot check in. Preserve registration freeze and refund exception behavior. |
| D9-12/17 cancellation and settlement | Cancelled events/registrations cannot collect attendance or issue certificates. Preserve refunds and historical states; no new post-conclusion cancellation policy inferred. |
| D9-13/14 organizer participation and board synchronization through start | Confirmed organizers may check in and receive organizer recognition; excluded from ordinary capacity. Do not recalculate historical role from current board appointments. |
| D9-15/16 student cancellation/paid withdrawal | Exclude cancelled/expired registrations and obsolete generations; preserve prior history without inventing attendance. No attendance feature may bypass withdrawal/refund lifecycle. |
| D9-18 archive guard | Preserve upcoming active event archive blocker. Historical earned certificates survive eventual archive. No new archive guard proposed for unissued certificates without business approval; surface any stranded-finalization conflict from actual source. |
| D9-19/20 finance and expense filing | No duplicate finance ledger or attendance-based income. Expense filing's seven-day window must not be copied to attendance; reuse existing authoritative event conclusion calculation only. |
| D9-21 secure QR/short code, private online links | Existing invitation credential format/protection/revision and generation rules are authoritative. Add validation/check-in, not parallel generation. Online links remain even for confirmed noncertificate online events. |
| D9-22 attendance/certificate handoff | Only certificate events track attendance; in-person QR/code, online manual; actual attendance and conclusion required. D10-01–06 refine timing, roles, batch and locking. |
| D9-23 event-specific persistent notifications | Preserve existing notification triggers and storage. Certificate-issued notification is Sprint 11 handoff unless an already approved trigger is found. No manual organizer reminder. |

This crosswalk is grounded in the original plan, retrieved Sprint 9 logic document and selected source inspection; it is not a claim that every prior-sprint file has been independently audited.

## 4. Additional refinements and not-new logic

| Topic | Clarification / status |
|---|---|
| Event end vs attendance end | Separate concepts; end of event does not automatically finalize or issue. D10-01. |
| Finalization vs issuance | Separate lifecycle states and proposed separate API actions. Finalization only after conclusion, irreversible in ordinary workflow; issuance requires finalization. Technical sequencing default consistent with approvals, verify exact UI. |
| Unmarked vs absent | Before finalization NOT_RECORDED; afterward eligible unmarked = ABSENT. Ineligible and noncertificate records are not absent. Proposed derived read representation. |
| Online correction | Explicit present/unmark before finalization only, attributable. Proposed technical behavior for manual online workflow; no in-person override. |
| Credential replay | Duplicate valid scan is idempotent; obsolete/wrong-event/revoked credentials fail. No student self-check-in. |
| Event generation | One current registration identity can have historical generations; record matching generation and revision, do not move presence across generations. |
| Certificates | One per student/event; same template, role-dependent recognition, immutable snapshot. No automatic clock-triggered issue. |
| Zero eligible recipients | Proposed atomic batch marker with zero count, locks event; repeat safe. No individual selection. |
| Historical data | Do not equate confirmed registration, paid status, past date or meeting-link click with attendance. |
| Student Profile | Event history/calendar only; existing membership cards and membership history remain separate. |
| Figma | Latest imported Make is visual source. Mock interactions are not policy; no new visuals without targeted approval. |

## 5. Withdrawn / canceled ideas — do not resurrect

| Rejected or excluded idea | Reason |
|---|---|
| Manual in-person attendance override (even with reason) | D10-03 choice A; QR/code mandatory. |
| Automatic certificate issuance at end | D10-04 choice B; primary initiates batch. |
| Individual recipient selection | D10-04; all verified eligible attendees included. |
| Primary-only attendance collection | D10-02; accepted collaborator admins can collect. |
| Collaborator finalization or issuance | D10-02; primary only. |
| Separate organizer template or identical attendee wording | D10-05; same template, distinct role wording. |
| Reopen attendance, Deanship override, revocation/replacement | D10-06; permanent lock after issuance, no formal correction workflow in scope. |
| Fixed post-event attendance deadline | D10-01; until finalization, not expense seven-day window. |
| Expanded membership/board activity timeline | D10-07 explicitly rejected; separate existing profile areas. |
| Dashboard as primary event history/calendar location | User clarified actual Student Profile. |
| Attendance for noncertificate events or automatic online presence | D9-22 inherited; no false claims. |
| New QR system, payment system or separate activity table | Reuse existing authoritative infrastructure; no duplication. |
| New visual interpretation or redesigned certificate | User requires exact Figma source. |

## 6. Source-level implementation impact ledger

| Area / actual baseline path or proposed module | Impact | Evidence state |
|---|---|---|
| `apps/api/prisma/schema.prisma` | Add Attendance, Certificate, method/status representation, lifecycle timestamps/actor relations | BASELINE VERIFIED: models absent; Event/Registration/Invitation present |
| `apps/api/src/modules/events/event-roster.service.ts` and controller | Reuse scoped access and participant data; add attendance read model without expanding finance disclosure | BASELINE VERIFIED |
| `event-invitations.service.ts` and controller | Reuse protected own credential read; confirm post-end availability through finalization | BASELINE VERIFIED for retrieved source; exact post-end UI pending |
| `event-registration-lifecycle.service.ts` | Generation/history and invitation revocation/reconciliation; preserve behavior | BASELINE VERIFIED |
| `apps/api/src/shared/events/event-invitation-credentials.ts` | Strict QR prefix, random token/digest, eight-character code alphabet | BASELINE VERIFIED |
| `event-invitation-eligibility.ts` | Published/noncancelled/nonlegacy/registration-enabled/current confirmed; online and in-person certificate modes | BASELINE VERIFIED |
| `event-invitation-protection.ts`, `event-invitation-lifecycle.ts`, `event-lock.ts`, retry helpers | Inspect exact protected short-code lookup and lock/clock contracts before adding mutations | PENDING VERIFICATION of full helper internals |
| `apps/api/src/modules/events/event-time.ts` | Asia/Hebron and ISO parsing; use existing effective conclusion helper elsewhere | BASELINE VERIFIED for timezone/parser; conclusion helper pending |
| Organizer participation, revisions, cancellations, archive guard, finances | Preserve state and time invariants, inspect any race/post-start conflict | PENDING targeted integration review |
| Proposed EventAttendance / EventCertificates / StudentEventActivity services/controllers | New scoped API and transactional logic | TECHNICAL DEFAULT; not implemented |
| Existing document/card generation infrastructure | Reuse compatible PDF/file helpers only, inspect concrete paths | PENDING VERIFICATION |
| `apps/web/src/App.tsx` | Existing StudentProfile route and frontend structure | BASELINE VERIFIED for retrieved App source |
| Actual admin attendance/scanner/certificate and Student Profile history/calendar components | Wire real data without visual changes | PENDING exact latest Make source/target path mapping |
| Shared API/types, tests, mobile client | Add compatible contracts; preserve existing clients; assess parity | PENDING current path/script verification |

No claim that the live database has been inspected. No source or migration has been changed. Sprint 9 acceptance report is historical evidence, not an independent regression run.

## 7. Future-sprint amendments and warnings

### Sprint 11 — Notifications and dashboards

| Trigger or read model | Handoff |
|---|---|
| Certificate batch committed | Consider one notification per recipient/certificate, dedup by durable identity; no credential or PDF secret in notification text. Use protected deep link. |
| Attendance finalized / issuance pending | Consider primary-admin dashboard count/action if approved; not an automatic certificate issuance trigger. |
| Student event activity | Dashboard may summarize existing event-only read model if design requires; do not relocate actual Profile history/calendar or duplicate membership records. |
| Existing event notifications | Preserve read history and dedup during general notification integration; no duplicate sends. |

Sprint 10 does not silently introduce new notification delivery, manual reminders or general dashboard redesign.

### Sprint 12 — Audit/security/mobile

Include actual attendance check-in, online correction, finalization and certificate issuance in audit and permission-matrix review. Use recorded actor, timestamp, event, registration/generation and method; never record raw QR or short code. Verify historical document ownership, private caching, rate limiting and mobile camera permissions/fallback. Preserve mobile/web shared API contracts; confirm remaining parity against established sprint policy. Formal revocation, public verification or external sharing are future product decisions, not approved Sprint 12 features by this document.

## 8. Data integrity and technical defaults (NOT silently approved user policy)

- Use existing event locks and transaction-time conventions; serialize check-in, online correction, finalization and issuance, retry consistently.
- Record presence once per registration/generation, certificate once per registration; enforce cross-row consistency and restrictive foreign keys. Freeze eligible set at finalization, relying on verified lifecycle guarantees or explicit snapshot if required.
- Add nullable finalization/issuance timestamps and actor IDs to Event, including zero-recipient completed batch. No new EventStatus.
- Proposed finalization after effective conclusion; no reopening. Resolve nullable end/time behavior using actual existing helper, never guess duration. Missing schedule fails closed.
- Immutable certificate snapshot, stable unique number and template version; PDF generated from committed snapshot or durable artifact if infrastructure requires. Exact template/role text and assets must be retrieved before implementing renderer.
- Use server-derived status/permissions, scoped paginated reads and existing error convention. Rate-limit invalid credential attempts without logging secrets. Short-code stored field is a digest in inspected service; validate exact protection helper algorithm rather than plaintext lookup.
- No historical fake attendance/certificate backfill; no destructive migration. Separate test database and safe migration recovery.
- Activity projection combines existing registration/history and new attendance/certificate; no ActivityHistory table, no membership or board appointment rows. Exact profile calendar filters and indicators depend on actual Figma.
- If existing archive/authorization rules could leave concluded unfinalized events without a primary admin, or if post-start cancellation/revision can invalidate finalized records, surface concrete evidence and seek targeted policy resolution. Do not add arbitrary new admin powers, archive rules or certificate revocation.

## 9. Sprint 10 delivery/verification map

| Stage | Main delivery | Evidence and gate |
|---|---|---|
| 10A | Baseline, migration, attendance, permissions, finalization | T01–07,T14,T17 targeted; actual source and migration check |
| 10B | Batch issuance, snapshot, PDF and own reads | T08–11; exact certificate template required |
| 10C | Event-only history/calendar API | T12–13; no membership duplication |
| 10D | Exact Figma frontend wiring | T16 and integrated user workflows; no mock success |
| 10E | Full regression, migration verification, review/merge | T15,T17 and full suite; report actual results |

Acceptance IDs refer to companion specification §11. One consolidated milestone review per stage, not one approval for every line or file. Fix test failures within stage, report actual unresolved blockers. Final closeout must include commit, commands/results, migration evidence, UI demo, remaining gaps and PR review. Do not assign IMPLEMENTED — VERIFIED before evidence exists.

## 10. Mandatory handoff template for each subsequent change

Use a short entry only for genuine business/contract deviation, not routine implementation details:

```text
Change ID / date:
Original rule and source:
Concrete conflict or new requirement:
Approved replacement rule and approver (or pending):
Affected schema/API/UI/permissions:
Regression and acceptance scenarios:
Implementation evidence (commit, executed tests, migration):
Future-sprint impact:
```

Update companion specification only where necessary; preserve original plan and prior decision history. Technical fixes that do not change policy belong in stage implementation evidence, not a new decision questionnaire.

## 11. Sources, non-modification policy and ownership

- Repository baseline: https://github.com/LanaHawash/ClubHub/tree/010cc37bd8d6d08a8f704d0778f8ec71e19775c0 . Earlier connector comparison showed `main`, `Lana`, `Zina` identical at this commit; no fresh local workspace or live DB check.
- Original `docs/clubs-platform-sprint-plan.md`, Sprint 10 stories and working agreements.
- Actual structure of `docs/sprint-6-membership-applications-payments-specifications.md` and `docs/sprint-6-logic-changes.md` retrieved and followed; no historical content rewritten.
- `docs/sprint-9-logic-changes.md` D9-01–23 and earlier-sprint crosswalk; `docs/sprint-9-final-acceptance.md` reports 1,765 tests passed, not independently rerun.
- Selected actual source paths in §6 and companion §1.3; prior-sprint exhaustive audit not completed.
- Seven explicit decisions from Lana and profile/event-only clarification in the 15 December 2026 conversation.
- Latest visual authority: https://www.figma.com/make/Hu6QufNMrwAnl6BdL1zUwt/Bootstrap-Imported-Project?t=j7sr0t3xKHQJv2ub-1 . Previous connector retrieval returned only first 200 of 372 source references, no images. Exact template, scanner, attendance controls and profile history/calendar source remain unverified. Full Make source access/ZIP is a prerequisite to exact frontend/PDF implementation; do not substitute older Make or approximate visually.

These two Markdown files are planning deliverables for placement under `docs/`. No GitHub commit, migration execution, production code change, Figma edit or independent test run was performed. Business scope is approved; proposed technical defaults and the design retrieval blocker are explicitly identified. No implementation owner or deadline has been silently assigned.
