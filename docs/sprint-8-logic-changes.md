# ClubHub — Sprint 8 Logic Changes, Clarifications, Exceptions & Future-Sprint Handoff

**Date:** 1 December 2026  
**Baseline:** `LanaHawash/ClubHub` main, reviewed tree SHA `58573543ece3cbc977a328287aa44614c3eb9ea9`; original `docs/clubs-platform-sprint-plan.md`; `docs/sprint-logic-changes.md`; `docs/sprint-6-logic-changes.md`; Sprint 6 specifications; exported Figma Make React source; Sprint 8 planning decisions.  
**Status:** agreed business decisions captured; selected technical defaults explicitly identified; no new implementation or migration executed.

> **Partner handoff:** Do not implement Sprint 8 from the original plan or Figma prototype alone. Read [the full Sprint 8 events and approvals specification](./sprint-8-events-approvals-specifications.md) first. It contains the exact paths, endpoint contracts, data fields, permissions, state/ER diagrams, slices and acceptance tests. This document records what changed, why, and what later sprints must respect. Preserve the original plan and older specifications as historical records.

## 1. Decision status and precedence

| State | Meaning |
|---|---|
| APPROVED — BUSINESS | Explicitly agreed by project owner in Sprint 8 planning; not a deployment claim |
| RETAINED | Existing business decision or current implementation that must not regress |
| SUPERSEDED | Earlier rule replaced by later decision |
| EXTENDED | New detail expands original feature |
| TECHNICAL DEFAULT — REVIEW | Deterministic implementation selection where the owner did not specify every edge case; review before coding, do not silently change |
| DEFERRED | Assigned to later sprint, not an excuse to implement prematurely |
| IMPLEMENTED — VERIFIED | Only after actual diff/tests/local UI verification/merge, none of the new changes are yet marked this way |

Current GitHub is the implementation baseline; later explicitly approved business rules supersede contradictory earlier documents. Figma React is visual/component source, not an authoritative database, auth or concurrency mechanism. Source-derived observations are separated from proposed decisions. Current main tree verified; commit SHA and local data/test results still must be recorded at implementation start.

## 2. Master deviation register — original Sprint 8 stories

| ID | Original rule/story | Agreed rule or explicit default | State | Implementation/test |
|---|---|---|---|---|
| D8-01 | 8.1 basic Event table | Extend actual existing Event, do not recreate; retain historical IDs and data | RETAINED/EXTENDED | schema, migration; T02,T38–39 |
| D8-02 | 8.1 generic Club role | Both individually authorized STUDENT admins of primary organizer, active board/grant/membership required | RETAINED from Sprints 3–7 | existing assertCanManageClub; T01 |
| D8-03 | 8.1 draft only edit | Draft/rejected and pending prepublication content editable without manual withdrawal | SUPERSEDED — APPROVED | revision-safe PUT; T24–27,T30 |
| D8-04 | 8.1 draft deletion | Never-submitted draft only, no dependent registration/payment/history; no deletion of rejected/history | TECHNICAL DEFAULT — REVIEW | T08 |
| D8-05 | 8.1 fee zero = free, single fee | Retain separate member and nonmember ILS fees; personalized price, not discount calculation | SUPERSEDED — APPROVED | existing fee fields, quote; T17–18,T54 |
| D8-06 | 8.1 positive capacity | Positive limit or unlimited null; informational event requires no registration | EXTENDED — APPROVED | registration config; T06–07,T40 |
| D8-07 | 8.1 generic date/time/deadline | Exact start and registration cutoff, optional end date or exact end; university-local display | EXTENDED — APPROVED | startsAt, registrationDeadlineAt, time helper; T04–05 |
| D8-08 | 8.1 mandatory fields open | Real Figma form, academic eligibility, membership restriction, online mode, cover, certificate flag | EXTENDED — APPROVED; detailed validation technical default | T03–07,T14–18,T43–45 |
| D8-09 | 8.2 EventClub with organizer/collaborator | Existing Event.clubId primary owner; new EventClub contains collaborators only | TECHNICAL DEFAULT — REVIEW | schema; T09–12 |
| D8-10 | 8.2 collaborating clubs | Explicit acceptance by each invited club's authorized admin before staff approval; no edit rights | EXTENDED — APPROVED | invitations and inbox; T09–12,T46 |
| D8-11 | 8.3 submission locks draft | Pending edit updates proposal rather than requiring withdrawal; stale approval invalidated | SUPERSEDED — APPROVED | revisions; T25–30 |
| D8-12 | 8.3 one approval per participating supervisor + Deanship | Deduplicate same supervisor covering multiple clubs; one action per distinct supervisor | CLARIFIED — APPROVED | EventApproval unique key/covered clubs; T19–20 |
| D8-13 | 8.4 approval order open | Parallel, any order, auto publish only after all required approve | APPROVED | T21–22,T29 |
| D8-14 | 8.4 approval/rejection note required | Rejection nonempty explanation; approve note optional | CLARIFIED — APPROVED | T23,T50 |
| D8-15 | 8.4 approved status | Keep existing PUBLISHED enum and add pending/rejected/awaiting consent; no second approved status or stored completed status | TECHNICAL DEFAULT — REVIEW | schema, public contract; T22,T35 |
| D8-16 | 8.5 rejection returns to draft | Preserve REJECTED status with note; editing becomes draft; resubmit fresh round; retain decisions and snapshots | APPROVED + TECHNICAL DEFAULT | T23–24,T49 |
| D8-17 | 8.6 public browsing approved upcoming | Preserve existing past/upcoming browsing and archived-club history; include organizer/collaborators and real filters | RETAINED/EXTENDED | T35–38,T53 |
| D8-18 | 8.6 event details | Public projection hides online links, private reviewers and invitations; own quote separate protected API | EXTENDED | T35,T42,T54 |
| D8-19 | Approved event edits unresolved | Minor title/description/cover edits no reapproval; material changes require reapproval and student notifications; Sprint 8 lock except link, full edit workflow Sprint 9 | APPROVED + DEFERRED | T33,T48; S9 handoff |
| D8-20 | Original plan lacks image upload | Reuse existing image validation; event-scoped admin upload, local storage development only | EXTENDED — APPROVED form, technical contract | T34,T44 |
| D8-21 | Original plan lacks legacy migration | Reconcile historical/seed records deliberately; retain real approval evidence and historical source; no destructive reset or fabricated facts | APPROVED | T38–39; reconciliation report |
| D8-22 | Original plan category unspecified | Retain seven DB categories; add Figma Competition/Talk/Performance as proposed; no removal and future enum extension possible | APPROVED retain/extend; exact additions technical default | T36,T43 |
| D8-23 | Original plan no event academic selectors | Faculty OR major, AND active membership if members-only; independent of club admission classification | EXTENDED — APPROVED | T14–16 |
| D8-24 | 8.3–8.5 generic history | Immutable past decisions and event snapshots, actor, revision, round; preserve Figma My decisions; generic audit deferred S12 | APPROVED + TECHNICAL DEFAULT | T23–28,T49 |
| D8-25 | 8.2 consent details not specified | Versioned consent reset on changed proposal; auto resume submitted event when renewed consents complete; no-op save stable | TECHNICAL DEFAULT — REVIEW | T13,T27 |
| D8-26 | 8.4 edits after partial approval ambiguous | Any changed prepublication proposal invalidates all staff approvals including prior partial votes; old round history retained | TECHNICAL DEFAULT — REVIEW (consistent with owner rejection of stale approvals) | T26,T30 |
| D8-27 | 8.6 registration display | Capacity config visible, actual seats unknown until S9; no mock seat counts or working reservation CTA | RETAINED scope | T41,T52,T54 |

## 3. Earlier-sprint crosswalk — do not regress

| Earlier decision/source | Sprint 8 consequence |
|---|---|
| Original 3.5 superseded by `docs/sprint-logic-changes.md` and S6 P6-01 | No shared club login; event authors/consent actors derived from authenticated individual STUDENT accounts. |
| Board-linked grants + Sprint 7 active membership gate | Call existing `ClubAdminAssignmentsService.assertCanManageClub` every protected write/read as applicable. Grant alone insufficient; creator history does not confer perpetual rights. |
| Club classification GENERAL/FACULTY_BASED/MAJOR_BASED supersedes generic EligibilityRule | Event academic restrictions independently configured; do not automatically copy club admission criteria or modify club eligibility tables. |
| Sprint 5 rolling memberships and S6 nominee prepaid coverage | For event membership tier, `activatedAt <= now < expiresAt`. Future prepaid, expired, nomination or pending payment is not active membership. |
| Sprint 6 fees, versioned quote and ILS | Event fees distinct from membership fees; no membership fee-version table reuse. Future registration price snapshot independent, ILS exact decimals. |
| Sprint 6 ordinary cash confirmation by two admins, exceptional nominee cash by Deanship | No event payment collection now. Sprint 9 determine organizer authority; do not generalize Deanship nominee exception to event cash. |
| Sprint 6 Payment/PaymentAttempt/provider event design, existing optional eventRegistrationId | Reuse in S9; target exclusivity and callback idempotence retained, do not create EventPayment parallel system or activate membership for event payment. |
| S6 14-day ordinary deadline, 30-minute processing grace, 72-hour board nomination | Membership-only timing; not automatically inherited by events. |
| S4 public club imagery, Sprint 7 photo upload | Shared image validator and safe filesystem convention; separate event upload authorization/directory, no weakening club/student photo guards. |
| S4/S6 visual fidelity and incremental port | Actual Figma React files, not inspiration or wholesale replacement. Preserve prior requested UI changes and existing auth/session/navigation. |
| Club archive rule (original 3.3 and current EventsService) | No new events for archived clubs, upcoming hidden, historical published visible. Extend to collaborators and pending approval reconciliation. |
| Prior historical records and audit separation | Keep historical approval provenance and actor attribution now; generic audit infrastructure Sprint 12. |

## 4. Figma-to-production reconciliation

| Figma source | Prototype behavior | Production rule |
|---|---|---|
| `src/admin/EventEditor.tsx` | Local saveEvent, one fee, five categories, mock date NOW, mock faculties/clubs, data URL upload | Actual editor layout + API DTO, dual ILS prices, union categories, server time, real reference IDs, safe upload URL |
| `src/admin/EventEditor.tsx` | Pending and published editable | Pending revision/approval reset; published generic editing locked in S8; only online link update |
| `src/admin/EventEditor.tsx` | Unlimited capacity, date/time, online link, certificate checkbox | Preserve these plus no-registration mode and optional end; validate on server |
| `src/admin/Events.tsx` | Demo registrations/attendance/certificates/cancel actions | Real management list/details/approval progress now; leave future actions clearly unavailable, not fake success |
| `src/admin/Inbox.tsx` | Demo inbox | Use visual pattern for real invitation accept/decline; general notifications remain S11 |
| `src/staff/Approvals.tsx` | Supervisor and Deanship boolean states; Waiting/My decisions | Distinct supervisor records, institutional Deanship vote, immutable revisions and snapshots, actual API queues |
| `src/store.tsx`, `src/data.ts` | Local mock account/membership/event state and payment/capacity calculations | Do not port store; use authenticated backend and typed API; future registration/payment logic S9 |
| `src/pages/Events.tsx`, `Home.tsx`, `ClubPage.tsx`, `EventCalendar.tsx` | Prototype browsing/calendar | Extend existing GitHub Events/Home/ClubPage components; retain existing list navigation, no extra calendar required by S8 |
| `src/pages/Invites.tsx`, `Payment.tsx`, `Dashboard.tsx` | QR/meeting access/payment/activity mock data | Future S9/S10 implementation using real registration/payment/attendance state |

GitHub-specific cleanup: `Home.tsx` has hardcoded featured event array and maps capacity to seatsLeft; remove both. `ClubPage.tsx` has upcoming events placeholder; connect club public API. `EventModal.tsx` uses fixed +03:00 cutoff and disabled reserve/view-club actions; use server registration state, real club navigation, retain disabled reserve. `Events.tsx` has real public fetch and full period list; reuse, do not replace. `EventFeed.tsx` includes categories absent in DB; reconcile through enum extension. `ClubAdminDashboard.tsx`, `StaffApp.tsx` and `DeanshipApp.tsx` already have relevant navigation; mount actual Figma components in active shell, no second auth/routing system.

## 5. Technical defaults for review, not silent business changes

The following resolve edge cases not explicitly answered in the planning discussion. They are included to give the implementing partner deterministic instructions, but may be amended by the team before coding. See full specification for exact details.

| ID | Default | Reason |
|---|---|---|
| TD8-01 | Pending edit after partial approval resets all approvals; even before votes, change round/version | A vote must represent exactly the reviewed content |
| TD8-02 | Collaborator accepts exact revision; content/club-set changes reset consent; auto resume submitted proposal once all accept | Explicit collaboration must remain meaningful |
| TD8-03 | AWAITING_COLLABORATORS only for previously submitted proposals requiring renewed consent; initial submit blocked while waiting | Avoid manual withdrawal and extra generic workflow |
| TD8-04 | Distinct supervisor snapshot, one institutional Deanship vote, actual acting account recorded | Avoid duplicate reviewer actions and preserve traceability |
| TD8-05 | Reassignment/archival invalidates stale pending round; current supervisor assignment required at decision/publication | Prevent obsolete authority from publishing |
| TD8-06 | Active member in any accepted participant club receives member price; member fee may be zero if nonmember fee positive; member fee <= nonmember fee | Consistent with joint eligibility and ordinary fee tiers, no discount engine |
| TD8-07 | Informational events free, no registration fee/capacity/deadline/certificate/registration restrictions; in-person only initially | Avoid implying paid unregistered access, certificates or private online links without a registration record |
| TD8-08 | Optional online link on submission, restricted published link update; confirmed registrant access later | Figma supports providing link later, avoids leaking private meeting credentials |
| TD8-09 | Optional exact end or date-only end; date-only ends at next local midnight; no end means no invented completion time | Supports legacy and requested optional end without another lifecycle job |
| TD8-10 | Preserve seven categories + COMPETITION/TALK/PERFORMANCE; future reviewed enum migration | No destructive seed/category change or premature admin CRUD |
| TD8-11 | Never-submitted draft deletion only; historical reviews retained | Accountability and FK safety |
| TD8-12 | Existing public array shape retained; paginated new management lists | Preserve current frontend compatibility |
| TD8-13 | First up to three actual upcoming events in existing featured carousel | No artificial featured management system or mock slides |
| TD8-14 | Cover image public-by-possession random URL, private event metadata separately guarded | Reuse existing development storage without complicated media ACLs |
| TD8-15 | Exact revision checks, transactional row locks, immutable review snapshots, bounded retry | Avoid stale votes and duplicate publication without workflow engine |
| TD8-16 | Historical rows with unknown facts remain explicitly legacy; actual evidence imported with provenance | Database intact, no fictional approval records |

## 6. Future sprint changes and dependencies

### Sprint 9 — Registration and capacity

Original 9.1–9.6 remain the main work. Extend requirements as follows:

- Validate event is PUBLISHED and publicly eligible for discovery, registration enabled, exact cutoff/start not reached, active verified student, academic OR + membership AND restriction. Registration not required events have no reservation CTA.
- Use personalized member/nonmember ILS price, active membership across organizer and accepted collaborators at registration time; store immutable tier/amount/currency snapshot. No client-selected price or generic discount engine. Decide membership expiry after registration and event-specific payment expiry/grace explicitly at Sprint 9 planning.
- Existing EventRegistration and Payment target relationship reused. Confirmed registrations alone consume capacity under original rule; pending cash/online holds no seat. Transactionally allocate last seat with payment confirmation; if external money captured but no seat, reconcile/refund rather than silently refuse already charged funds. Do not create membership for event payment. Preserve payment history and callback verification/idempotence.
- Published content edit implementation: title/description corrections and cover image can be applied without reapproval. Material dates/times, venue/mode, eligibility, fees, capacity, certificate availability, participants require new review, and affected students must be notified. The exact safe transition policy (old approved version remains live vs temporary unpublish, registration freeze, payment/refund policy) must be specified before implementing. Do not infer this from Figma local state. No silently repricing existing registrations. Online meeting link updates exception retained; confirmed registrants only may retrieve link. Cancellation and refunds also S9.
- Resolve joint-event registration list access, ordinary cash collection authority and cancellation authority. Default recommendation primary organizer handles money, no Deanship ordinary event cash, no revenue-sharing subsystem. Not yet an approved future business rule.
- Required change notifications cannot be postponed just because general notifications are S11; implement minimal appropriate delivery when changes become real, then consolidate in S11.

### Sprint 10 — Attendance, QR, certificates and activity

- `startsAt` is exact validity boundary for QR/check-in; no activation at midnight of event day.
- Preserve configured `issuesCertificate`, deliveryMode and event registration configuration. Figma in-person certificate event uses QR invitation/check-in; in-person without certificate manual; online uses meeting link/manual attendance. Implement against confirmed registrations, decide handling walk-ins separately. Never invent attendance for historical events.
- Certificate issuance/download and activity history remain Sprint 10; no duplicates, ownership protected. Meeting link itself is not proof of attendance. Optional embedded meeting integration remains future discussion, not Sprint 10 obligation.

### Sprint 11 — Notifications and dashboards

- General real notifications for invitations, acceptance/decline, submission/new round, rejection, publication, event edits/cancellation, meeting-link change, registration/payment outcomes; target authorized accounts and affected registered students, deduplicate. Event-specific inbox in S8 remains usable and may link to general notifications later.
- Replace any dashboard mock upcoming events, pending approvals, event revenue and registration figures with actual scoped data; no fake totals. Preserve Figma visual layouts.

### Sprint 12 — Audit, hardening and mobile parity

- Add generic AuditLog for event creation/update/delete, invitation/removal/accept/decline, submission, revision reset, approve/reject, automatic publication, meeting-link change (redacted URL), future material edits/cancellation/refund/payment/attendance actions. Record authenticated actor, event and club, revision/round, relevant old/new state and timestamp. Automatic publication attributed to triggering approval with system transition indicated. Do not rewrite previous decisions or fabricate audit rows for periods when logging did not exist. Use retained historical evidence separately.
- Permission matrix across roles and ownership, stale decision protection, transaction regression, image storage persistence/orphan cleanup, safe URLs, deployment hardening, mobile parity. Never resurrect shared account attribution.

## 7. Verification / sign-off and recordkeeping

No new changes are IMPLEMENTED — VERIFIED yet. Before marking complete record actual main commit and feature PR, additive migration ID, backup and reconciliation results, test database isolation, test results T01–T56 from companion, API/web build, and team visual sign-off against exported Figma. Existing local historical records and their source evidence have not been inspected; source seed file alone is not proof of database contents or approvals. Team must reconcile before migration closeout. Exact runtime staff shell and package scripts verified during implementation. No repository writes by this planning handoff.

Use the existing change log convention for new deviations:

```text
Date / Sprint slice / decision ID:
Original rule and source:
Reason and agreed new behavior:
Data/schema and migration:
API / authorization:
UI / Figma source and target path:
Concurrency, privacy, compatibility:
Tests and verification result:
Future sprint impact:
Status / PR / commit:
```

**Do not edit the original sprint plan to hide differences.** Update the two Sprint 8 documents together if a business decision changes. Mark tracker items done only when implemented and verified. The partner should execute the approved 8A–8G sequence, not expand Sprint 8 into registrations, payments, attendance, generic notifications or audit infrastructure.
