# ClubHub — Sprint 9 logic changes and implementation decisions

**Companion:** `sprint-9-event-registrations-capacity-specifications.md`  
**Approved by Lana:** 6 December 2026 · **Implementation owner:** Zina  
**Source baseline:** `main` at `b52813fd573803beae4cafe45d981bf160585c3a`  
**GitHub:** https://github.com/LanaHawash/ClubHub.git  
**Figma Make:** https://www.figma.com/make/n1jp7qLNGPogwxWy0lVVg0/University-Club-Hub-Interface?fullscreen=1&t=jo5iDdAmS2yZkvRk-1&code-node-id=0-6

## 1. Document policy

Do not modify the original sprint plan or rewrite historical Sprint 5/6/8 decisions. This companion records approved departures, refinements and implementation boundaries. Status APPROVED means Lana confirmed business behavior, not code exists or tests passed. BASELINE VERIFIED means specific source inspected, not runtime verified. TECHNICAL DEFAULT means proposed representation/operational choice documented for review. IMPLEMENTED — VERIFIED may be added only after code diff, actual tests, review and merge. No new Sprint 9 item has that status yet. The detailed specification controls execution; any future business change requires a dated amendment in both files, with affected tests and migration impact.

## 2. Original story crosswalk

| ID | Original plan | Approved Sprint 9 rule | State / tests |
|---|---|---|---|
| D9-01 | 9.1 free registration, new EventRegistration | Existing model reused; free or zero-priced tier immediately confirmed; eligible active student only, server quote and actual capacity. | RETAINED + clarified; T01–06 |
| D9-02 | 9.1 deadline/full/duplicate | Exact cutoff and start, public PUBLISHED state; idempotent one row per event/account, historical generation snapshots. | EXTENDED; T05,T12,T33 |
| D9-03 | 9.2 paid registration pending | Freeze amount/tier/eligibility/revision at creation; membership expiration does not reprice; fresh registration recalculates. | APPROVED A1; T04,T33 |
| D9-04 | 9.2 reuse payment module | Reuse Payment/Attempt/provider event/interface; event fulfillment confirms registration, never Membership or BoardNomination; preserve membership paths. | APPROVED; T13–25 |
| D9-05 | 9.3 only confirmed paid registrations count | Confirmed ordinary attendees, including free, consume seats; organizer participation never counts; pending holds none. | CLARIFIED + extended; T06–12,T17 |
| D9-06 | 9.3 full at payment, refuse/cancel | Pending unpaid may remain until cutoff and may act when space opens; refuse collection while full, attempted capacity loser cancelled, invalidate already-processing attempts permanently when event becomes full; refund any captured funds. | APPROVED A4/A3 amendment; T18,T23–24 |
| D9-07 | 9.4 expiry | Payment deadline = registration cutoff. Cash/new online no grace. Pre-cutoff online max 30 minutes, strictly before start, capacity available and never invalidated. | APPROVED A2/A3; T21–24 |
| D9-08 | 9.5 roster organizing clubs/staff | Primary and accepted collaborator admins, their current supervisors, Deanship read scoped roster. Primary only cash/refund/expense operations. Ordinary student sees own only. | APPROVED; T15,T56 |
| D9-09 | 9.6 published edit unresolved | Current approved version remains visible, freeze new registration/payment/cash during material review. Separate proposed revision; approvals and consent preserved. | APPROVED C/B3; T39–46 |
| D9-10 | 9.6 change fees/eligibility unresolved | Published fee amounts, free/paid and eligibility immutable from publication; never reprice old registrations; capacity cannot drop below confirmed ordinary seats. | APPROVED; T39,T44–45 |
| D9-11 | 9.6 changes affect existing students | Preserve confirmed registration and frozen terms; material changes notify and permit exceptional full-refund withdrawal before revised start, even after old cutoff. | APPROVED B4; T45 |
| D9-12 | 9.6 cancellation unresolved | Primary request needs Deanship approval; Deanship direct cancellation; supervisors and collaborator admins recommend to both, organizer may forward/decline, no bypass. Mandatory reason, irreversible. | APPROVED B7; T35–38 |
| D9-13 | No organizer participation story | Effective board members of primary/accepted collaborators auto-assigned ORGANIZER, free, excluded from capacity, on dashboard/calendar/profile, invitation eligible, no extra admin authority. | NEW APPROVED; T07–11 |
| D9-14 | No board changes rule | Synchronize through start; dedup across clubs; paid attendee converted to organizer releases seat/full refund; revoked organizer access if no qualifying role remains. | APPROVED B1; T09–11,T46 |
| D9-15 | Student cancellation unresolved | Free and unpaid self-cancel before registration closes, not event start; failed online cancel/retry; unresolved online cannot cancel; no arbitrary admin individual removal. | APPROVED; T26–27 |
| D9-16 | Student paid cancellation/refunds unresolved | Quit the event request; organizer approves/declines; actual refund completion cancels seat, not request or approval. Uncollected voluntary cash request expires at cutoff; in-flight refund reconciles. | APPROVED B2; T28–34 |
| D9-17 | Whole-event refunds unresolved | Cancel participation immediately, no refund for unpaid/free, capture reconciliation and full online refund, cash refund due until physically paid with confirmation. Allow post-cutoff settlement. | APPROVED; T36–38 |
| D9-18 | No archive guard for existing participants | Block club archival while organizing/accepted collaborator in upcoming active event; return dates/titles, resolve/cancel first. Preserve history. | NEW APPROVED; T47 |
| D9-19 | No finance detail in original 9 | Primary club receives event income and expenses in its budget; collaborator sees informational totals only. No revenue sharing/duplicate ledger. | NEW APPROVED; T48–49 |
| D9-20 | Figma expense workflow | Actual expense entry after conclusion for seven days, file/lock; refund obligations can settle later. | APPROVED B6; T50–51 |
| D9-21 | Sprint 10 attendance/certificate | Generate secure QR + short code in Sprint 9 for confirmed in-person certificate participants, including organizers; online private link for confirmed online participants; no QR for online/noncertificate. | APPROVED; T52–55 |
| D9-22 | Sprint 10 attendance generally | No attendance for in-person or online noncertificate events; manual only online certificate event; QR/short code in-person certificate event; issue after actual attendance and conclusion. | APPROVED B5, Sprint 10 handoff |
| D9-23 | Sprint 11 notifications | Necessary automatic event-specific persistent notifications now; no manual reminder. General system and prior trigger review Sprint 11. | APPROVED; T57–58 |

## 3. Earlier sprint rules preserved or amended

| Earlier source | Rule and consequence |
|---|---|
| Sprint 3.5 / `sprint-logic-changes.md` | No shared CLUB login. Named student administrator assignments linked to current board appointments, PRESIDENT/SECOND_ADMIN permission slots. Do not grant board organizers admin privilege. |
| Sprint 4 | GENERAL/FACULTY_BASED/MAJOR_BASED club eligibility; events already have own academic OR and membership AND restrictions. Do not create competing generic eligibility table. |
| Sprint 5 | Rolling membership one year, current time coverage, versioned fees/windows, no academic membership periods. Event registration independent of membership windows and their 14-day rule. |
| Sprint 6 | Logical Payment + attempts/provider events, simulated online, exact decimal ILS, idempotence, provider verification, no raw card data, no ordinary cash reject/self-confirmation. Reuse infrastructure, separate event fulfillment. Deanship board-nominee cash exception does not extend to event cash. |
| Sprint 6 grace | Existing membership 30-minute rule preserved unchanged. Event grace has event-start and capacity constraints; invalidated attempt cannot regain entitlement. |
| Sprint 6 board nomination | Provisional nominees not effective board participants; official covered appointments only; prepaid future coverage not active prematurely. Preserve existing board authorization/coverage rules. |
| Sprint 7 | Student profile/photos/member lists/cards remain; organizer participation is not a membership and does not alter card expiry. |
| Sprint 8 collaboration | Primary organizer, invited collaborators explicitly accept exact revision; no general collaborator edit rights; parallel current supervisor and Deanship approvals, auto publication. Candidate revisions separate from live event. |
| Sprint 8 publication | Preserve PUBLISHED enum and historical public visibility; minor corrections and private link exception; full material revision workflow now implemented with freeze, no fee/eligibility changes. |
| Sprint 8 archived club visibility | Extend with archive precondition; never silently hide active upcoming event with paid participants. Historical completed events remain. |
| Sprint 8 registration display | `canRegister:false` and unknown actual seats were deliberate deferral. Replace with actual capacity and eligibility, not fake counts. |
| Sprint 8 no-registration mode | Informational event remains free, no ordinary registration/payment/QR; organizer duties still shown. |
| Sprint 8 deferred notifications/audit | Only event-specific persistent triggers now. Broad notification center Sprint 11, audit log hardening Sprint 12; preserve actor/time/revision financial history now. |

## 4. Figma workflow crosswalk and authorized changes

Retrieved Figma Make source includes `src/store.tsx`, `src/admin/Events.tsx`, `src/admin/Expenses.tsx`, `src/admin/EventEditor.tsx`, `src/pages/Events.tsx`, `src/pages/Payment.tsx`, `src/pages/Dashboard.tsx`, `src/pages/EventCalendar.tsx`, `src/pages/Invites.tsx`. The prototype's local state is demonstration only. Source review showed pending registration message contradiction, demo organizer confirmation, roster reject/remove, QR/attendance and certificate state, manual reminders and expense window based on start timestamp. Production follows approved rules rather than those demo behaviors.

| UI | Authorized change / preservation |
|---|---|
| Event modal | Preserve exact pricing and layout; board organizer special-colored CTA text “You're a board member of this club. Your attendance is granted.” Real capacity/eligibility. |
| Student payment | Existing selection and payment design; real event target, no demo confirmation or raw card data persistence; pending does not hold seat. |
| Student event/dashboard | Add actual organizer duties and gold/red Quit the event; request/refund status and safe cancellation cutoff. |
| Admin roster | Preserve Figma structure/search/stats/export; distinguish organizer participation; disable/remove arbitrary individual deletion/reject and demo actions. |
| Admin inbox/refund | Add approve/decline voluntary requests, refund-due cash table, explicit physical repayment confirmation and provider-backed online refund status. |
| Event cancellation | Preserve reason modal; organizer request and staff recommendation/Deanship approval controls authorized. |
| Published edit | Preserve editor; freeze/immutable fields/candidate review indicators authorized. |
| Club finance | Preserve actual Figma expense panel and filing flow; primary ledger and read-only collaborator totals; approved window uses conclusion, not demo start. |
| Invitations | Reuse exact QR card/modal, real opaque token and code; private online link; no QR if not applicable. |
| Attendance/certificates | Keep future visuals as disabled placeholders, no working scanner/issuance until Sprint 10. |
| Reminders | No manual organizer reminder; disabled future placeholder only if present in approved layout, no fake send. |
| Archive | Authorized conflict message listing upcoming events and dates. |

**Non-negotiable:** retrieve exact React source from linked Figma Make, reuse original components and exact styling, widths/heights, spacing, colors, typography, assets and responsive behavior. Do not visually approximate from screenshots, replace layouts, remove approved sections or invent components except authorized additions. Never use demo data as real application state. If access fails, ask Lana. The detailed specification includes exact integration paths and checks. No other visual change is authorized.

## 5. Technical defaults and verified limitations

These are proposed implementation representations, not new business decisions. Reuse existing EventRegistration, Payment, PaymentAttempt, PaymentProviderEvent and EventApproval; add minimal registration generation/history, withdrawal/refund, revision/candidate consent, cancellation request, expense, invitation and event notification structures as detailed in companion. Existing unique event/account preserved; avoid implicit confirmed default. Event-scoped transaction locks serialize capacity, refund seat release and revisions; lock club/event consistently for archive race. No duplicate EventPayment table. Use old approved event state during review; candidate revision not public. Existing membership confirmation explicitly rejects event target and activates membership; event fulfillment separate. Existing club finance service currently handles membership finances, no verified event expense implementation. Existing refund statuses and grace fields reused. Do not infer unseen migrations, endpoints or root scheduler files; extract actual decorators/scripts and verify at milestone 9A. `main` branch metadata reported unprotected; maintainer review needed. Full prior-sprint audit, local DB inspection and independent tests are not completed during document preparation. No GitHub writes made.

Technical defaults needing validation against source (not business-policy changes): exact time comparison, expense end fallback for no end, early filing lock matching Figma, no fabricated expenses for cancelled-before-start events, immutable registration-required flag after publication, no ordinary post-conclusion cancellation, material-change refund exception ends before revised start, no automatic new attendee after loss of organizer eligibility, no self-refund confirmation, no payment deadline silently extended by revision. If these conflict with approved historical rules or real business cases, show Lana evidence before coding affected slice. No further generic business questionnaire required.

## 6. Notification integration tracker (Sprint 9 / 11 handoff)

This appendix is a requirements inventory, not a claim notifications already exist. At 9A inspect existing event inbox and notification files and update status/source route for each trigger. At Sprint 11 audit all actual endpoints and service transitions from Sprints 0–10, decide delivery/preferences and converge event notification storage into general model without losing read history or duplicating sends. Trigger on committed transitions, not button clicks or repeated polling. Dedup by transition ID + recipient; actor and target scoped. No raw payment secrets, QR/meeting link or private profile data in notification text. Use protected deep links. Keep existing email verification/password flows separate from general notifications.

| Trigger / source area | Recipient | Required timing / status |
|---|---|---|
| Account registration verification / auth | Registering student | Existing auth email mechanism; verify, not duplicate general notification |
| Password reset / auth | Account owner | Existing secure email flow; verify |
| Account activation/deactivation / accounts/students/supervisors | Affected account (where accessible) | Sprint 11 review |
| Supervisor assigned/reassigned / clubs | Affected supervisors, relevant club admins | Sprint 11 review |
| Club activated/archived / clubs | Affected administrators/board, membership students as appropriate | Sprint 11 review; S9 archive blocker is immediate API error |
| Board appointment created/updated/ended / clubs | Affected student | Sprint 11 review |
| Administrator assigned/revoked / clubs | Affected student administrator | Sprint 11 review |
| Membership window opens/extends/closes or policy changes / clubs | Relevant applicants/students | Sprint 11 review, avoid broad spam |
| Fee change effective / clubs | Relevant eligible students/applicants as approved | Sprint 11 review, preserve fee snapshots |
| Membership application created/pending / membership-applications | Applicant | Sprint 11 review |
| Membership payment cash selected/confirmed / payments | Applicant, relevant club admins | Sprint 11 review; existing UI state verified separately |
| Membership online processing/success/failure/reconciliation/refund / payments | Applicant, authorized financial actor if action required | Sprint 11 review |
| Membership application expires/window closes / lifecycle | Applicant | Sprint 11 review |
| Membership activated / payments | Student | Sprint 11 review |
| Membership approaching expiry/expired / membership lifecycle | Student | Sprint 11 review |
| Board nomination created / clubs | Nominee | Sprint 11 review existing dashboard/inbox |
| Board nomination payment due/confirmed/failed/expired/withdrawn/qualified / clubs/payments | Nominee, Deanship where relevant | Sprint 11 review |
| Event collaboration invitation/revision consent / events | Invited effective admins | Existing Sprint 8 inbox plus S9 candidate flow; verify |
| Collaboration accept/decline/remove / events | Primary organizer, affected collaborator | Existing Sprint 8 plus S9 revision transitions; verify |
| Event submission/new approval round / events | Current required reviewers | Existing Sprint 8 plus S9 candidate round; verify |
| Event rejection/approval/publication / events | Primary and participating club admins | Existing Sprint 8 plus S9; verify |
| Organizer participation added/revoked/converted / event organizer sync | Affected board member | S9 automatic |
| Free registration confirmed / event registrations | Student | S9 automatic |
| Paid registration created, cash selected / event payments | Student; primary admin action queue | S9 automatic where action required |
| Online payment processing/success/failure / provider events | Student | S9 automatic, no duplicates |
| Cash payment confirmed / event payments | Student | S9 automatic |
| Registration expires / event lifecycle | Student | S9 automatic |
| Last-seat conflict/payment invalidated / capacity | Affected pending/processing student | S9 automatic |
| Student free/unpaid cancellation / registrations | Student | S9 automatic confirmation |
| Withdrawal request / withdrawals | Primary effective admins | S9 automatic |
| Withdrawal approved/declined/expired / withdrawals | Student | S9 automatic |
| Cash refund due / refunds | Student (collection instructions), primary admin queue | S9 automatic |
| Online refund processing/failure/completed / refunds | Student, primary admin if action needed | S9 automatic |
| Cash refund completed / refunds | Student | S9 automatic |
| Cancellation recommendation / cancellations | Primary admins and Deanship | S9 automatic |
| Recommendation forwarded/declined / cancellations | Requester, Deanship as relevant | S9 automatic |
| Formal cancellation requested / cancellations | Deanship | S9 automatic |
| Deanship cancellation request decision / cancellations | Requester and primary admins | S9 automatic |
| Whole event cancelled / cancellations | All affected registrants/organizers, participating admins/supervisors | S9 automatic, include refund instructions safely |
| Material revision submitted / revisions | Candidate collaborators/reviewers; affected students freeze notice if relevant | S9 automatic |
| Material revision rejected/applied / revisions | Primary and relevant parties; affected confirmed participants on application | S9 automatic |
| Material change refund opportunity / revisions | Affected confirmed participants | S9 automatic, clear exception deadline |
| Meeting link updated/available / events | Authorized confirmed participants | S9 automatic, link accessed privately |
| Invitation issued/revoked / invitations | Participant | S9 automatic where useful; merge with confirmation to avoid duplicate |
| Expense window opens/approaches lock/filed/locked / finances | Primary admin | Sprint 11 review; S9 UI reads real window, no manual reminder |
| Attendance recorded/corrected / Sprint 10 | Participant as approved | Sprint 10–11 review |
| Certificate issued / Sprint 10 | Actual attendee | Sprint 10–11 integration |
| General notification read/unread/preferences/push / Sprint 11 | Account holder | Deferred |
| Deanship announcements / Sprint 11 | Approved audience | Deferred, decision required in Sprint 11 |

For each future trigger record actual file/service/endpoint, recipient authorization, dedup key, body/deep link, delivery channel, test ID and implemented status. Do not mark deferred triggers implemented simply because Figma demo notification exists. No manual organizer send reminder in Sprint 9.

## 7. Sprint 10 and 12 implications

Sprint 10 consumes registration participationType/generation and EventInvitation. One-time secure QR scan or short code entry validates event and current confirmed participation, no duplicate attendance; online certificate event manual attendance only. Attendance required for both ordinary and organizer certificates, issue after event conclusion, no fake historical records. In-person/online events without certificates require no attendance. Activity history distinguishes organizer work from ordinary registration and verified attendance. Sprint 12 audit/permissions include cash collection, refunds, expense filing, revision decisions, cancellation, organizer assignment, invitation access and archive guards, with authenticated actors and preserved history; avoid inventing audit records for past events. Mobile parity and hardening remain on official plan.

## 8. Closeout ledger

| Milestone | Status at document creation | Required evidence |
|---|---|---|
| 9A baseline | Partial source review only | actual commit, prior-sprint audit, migration/test output |
| 9B–9H backend slices | Not implemented | per-slice tests, migrations, remote commits |
| 9I backend gate | Not run | full isolated DB regression and build |
| 9J exact Figma frontend | Not implemented | actual Figma source comparison, API wiring, visual/functional tests |
| 9K closeout | Not started | real local data verification, CI, PR review and merge |

Update this ledger only after proof. Preserve exact paths, business rule IDs and deviations in commit notes. No repository change was made by the document author.



## Amendment — 10 December 2026: Publication-time organizer participation

**Business owner:** Lana
**Implementation owner:** Zina
**Status:** APPROVED — implementation pending verification.

This amendment supersedes the continuous organizer synchronization requirements in BR9-06, D9-13, D9-14 and any conflicting Sprint 9 acceptance criteria.

1. Organizer eligibility is evaluated once when an event is officially published.
2. Effective board members of the primary organizing club and all accepted collaborating clubs are automatically registered as confirmed organizers.
3. Organizers pay no event registration fees and consume no attendee capacity.
4. A student qualifying through multiple participating clubs receives one event participation record.
5. Subsequent board appointment changes, membership expiration or board membership payments do not modify existing organizer participation.
6. Newly appointed board members do not automatically become organizers of previously published events.
7. When a new collaborating club officially joins through an approved material revision, its effective board members are captured at that time.
8. Organizer participation is preserved as part of the student's historical event participation records.
9. Organizer participation does not grant continuing club administrative permissions.
10. Existing invitation eligibility, security and lifecycle rules remain applicable.
11. Event-wide notifications include all applicable participants, regardless of organizer or attendee participation type.
12. Ordinary student registration, eligibility, pricing, capacity, payment, withdrawal and refund rules remain unchanged.
13. Public event interfaces identify organizing clubs rather than individual organizers.
14. Automatic organizer registration does not constitute verified attendance. Attendance and certificates remain within Sprint 10.
15. No student account deactivation functionality is introduced by this amendment.

### Implementation impact

Remove continuous organizer eligibility reconciliation, including scheduled, board-change, payment-triggered and read-triggered reevaluation.

Retain existing organizer registration, deduplication, invitation and historical participation mechanisms.

Reuse the existing attendee-to-organizer conversion and financial reconciliation mechanisms where applicable to newly approved collaboration.

The exact-start reconciliation limitation C-01 is superseded because organizer eligibility is no longer evaluated at the event-start boundary.

### Database and frontend boundaries

- No new database tables, columns, enums or migrations.
- Preserve the existing notification inbox index migration.
- Preserve all existing student participation and financial history.
- Follow the approved Figma design without introducing additional calendar components.
- Update affected acceptance tests to reflect this amendment without weakening unrelated coverage.