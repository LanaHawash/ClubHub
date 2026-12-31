# Sprint 11 — Logic changes and deviations

**Baseline:** `main` at `caa603a8f559edd73561400b800c0bb9ad258578`  
**Status:** Approved business decisions; implementation pending. Companion: `sprint-11-specifications.md`.

## 1. Relationship to earlier sprints

The original `docs/clubs-platform-sprint-plan.md` Sprint 11 covers notification generation, management and role dashboards. The detailed rules evolved through `sprint-logic-changes.md`, Sprint 5 membership specifications, Sprint 6 membership/payment logic, Sprint 8 approvals, Sprint 9 registrations/revisions/refunds and Sprint 10 attendance/certificates. Preserve these rules except for the explicit changes below. Do not interpret notification work as permission to change eligibility, financial settlement, approval, capacity, attendance or authorization rules silently.

| Earlier foundation | Sprint 11 impact |
|---|---|
| Individual administrator assignments | Recipient resolution and club-owned conversations use current authorization, not shared accounts |
| Membership windows, fee versions and eligibility | Effective opening/expiry and eligible renewal reminders; no new fee rules |
| Payment attempts, retries, grace periods, nominations | Pending obligations remain visible; notifications reflect authoritative outcomes |
| Event approvals and collaboration | Existing review queues and decisions remain; concise actionable notices |
| Material revisions, freezes, withdrawal/refunds | Preserve old approved event until applied; reuse existing notices and entitlements |
| Attendance and certificate issuance | Final present/absent only, certificate-enabled events; successful issuance notice |

## 2. Approved changes

| ID | Previous assumption | Final rule |
|---|---|---|
| LC11-01 | Event-specific notifications / generic original triggers | Unified persistent lifecycle notification center; migrate history and read state; no duplicate systems |
| LC11-02 | Limited notification management | All/read/unread, mark one/all read, individual delete, protected deep links; keep until deleted |
| LC11-03 | Generic scheduled reminders | Backend eligibility-aware deduplicated reminders; 7-day and 24-hour membership expiry, effective expiry, eligible former club reopening and closing; suppress after renewal |
| LC11-04 | Payment panel includes unsuccessful attempts, or earlier proposal hides pending | Keep pending/processing obligations and actual transactions including refunds/reconciliation; hide finalized unsuccessful unpaid records from primary panel only |
| LC11-05 | Event organizer removal notice proposed | Keep organizer assignment E10; remove standalone E11; other significant consequences still notified |
| LC11-06 | Online event URL may be appended later | Notify first availability and actual URL change; authorized invitation/event access updated; no private URL in notice |
| LC11-07 | Unrecorded attendance notice proposed | Remove A03; unmarked becomes absent on legitimate finalization; only certificate-enabled events receive attendance notices/reminders; confirmation shows present/absent counts |
| LC11-08 | Certificates silently appear | Notify successful participant/organizer issuance; group multiple certificates for same student where appropriate |
| LC11-09 | Staff notices may duplicate existing queues | Concise notices deep-link to specific authorized action/record; no routine high-volume student activity spam |
| LC11-10 | External club contact only | Persistent two-way student–club messaging; one conversation per pair; current admins reply, club identity shown, actual sender recorded |
| LC11-11 | Messages could generate notifications | Separate unread message count and read state; student bell/envelope flip, staff Messages badge; no persistent message notifications |
| LC11-12 | Announcements proposed in dashboard notifications | Explicitly rejected. Existing homepage announcement section only, for visitors and authenticated users; no notification records or dashboard injection |
| LC11-13 | Role-only announcement targeting | Deanship-only management; all users/students, roles, faculties and majors; OR matching, deduplicated; visitors see all published active announcements |
| LC11-14 | Published announcement correction | Withdraw and republish; optional display-until date; expired/withdrawn history retained for Deanship |
| LC11-15 | No CV feature in original plan | My CV with verified extracurricular selection, manual academic/professional fields, saved draft, preview and LinkedIn URL |
| LC11-16 | PDF-only export proposed | PDF plus genuinely editable DOCX from same draft; exported copy freely editable, verified source facts protected |
| LC11-17 | AI-assisted CV in current sprint | Basic CV independent of AI; AI writing Sprint 13, advanced LinkedIn and GitHub deferred |
| LC11-18 | Native browser confirmations | Replace ordinary alert/confirm/prompt with themed modal/toast/form across all roles |
| LC11-19 | Dashboard rebuild implied by original plan | Verify and complete existing integrations; preserve working backend and design |
| LC11-20 | Android push unresolved | Persistent in-app notifications first; mobile UI parity/push later |

## 3. Non-negotiable invariants

- Announcements are public information even when targeted: logged-out visitors see all active published announcements. Never publish confidential staff/student information. Expiry removes homepage visibility, not administrative history.
- Messages, announcements, immediate UI feedback and persistent system notifications are distinct mechanisms. No cross-counting or duplicate notices.
- Notification creation follows committed business transitions; reading/deleting never performs business actions. Historical records preserved; no retrospective flood.
- Pending payment is not a finalized failure. Never delete payment attempts or hide actual captured funds because local expiry occurred. Staff financial access remains unchanged.
- Event revisions retain existing consent/approval/freeze/withdrawal rules. Refund notices reflect real states, not invented states.
- Attendance finalization has present/absent outcomes only; do not introduce a third final status. Non-certificate events do not gain attendance workflow merely for CV generation.
- CV auto-population uses verified participation, not registration; manual entries remain student claims. External Word edits are not institutional verification.

## 4. Source evidence and implementation implications

Fresh main/tree inspection confirmed baseline SHA. `schema.prisma` lines 131–162 establish academic relations and 1025–1050 event notification persistence. `Home.tsx` 445–483 contains sample announcements; `DashboardNotifications.tsx` 110–111 disabled deletion and 207–208 event-only navigation; `Dashboard.tsx` 364–376 existing right panel. `ClubPage.tsx` 1553 uses mailto. `BoardAppointmentsPanel.tsx` 506 and `ClubPage.tsx` 475 contain native confirmations. `event-attendance.service.ts` 586–768 finalization constructs present/absent snapshot; `event-management.service.ts` 3004 onward includes meeting-link update and transition notification. These are concrete extension/replacement points, not evidence that all Sprint 10 behavior passed tests.

Implementation sequence 11A–11I and complete logical trigger inventory are in the companion specification. Proposed new modules, endpoints and storage names are engineering choices; use existing conventions where compatible. Before edits, trace actual transaction boundaries, existing notification producers and recipient helpers, all supported refund states, certificate gate and dashboard routes. No unsupported business state should be added just to match a notification example.

## 5. Future sprint implications

Sprint 12: audit logs must cover announcement publication/withdrawal, actual message author, notification migration and significant business actions as appropriate; security review covers new ownership and export endpoints. Android parity should consume shared notification, message, announcement and CV APIs. Push delivery is separate from persistence. Production configuration and deployment remain release work. Sprint 13: optional AI-assisted CV wording, with student review and no invented achievements; no AI dependency for exports. Advanced LinkedIn posting requires separate permission/API review; GitHub integration deferred.

## 6. Verification limitations and engineering defaults

Business decisions are approved, including announcement expiration, OR targeting, unread message count and attendance confirmation counts. Fresh review was targeted, not exhaustive: full lifecycle transition crosswalk, complete native-dialog scan, latest Figma, local database and automated tests remain unverified. No repository changes were made. Proposed polling, per-account staff message read cursor, read-only archived conversations and API naming are implementation defaults selected for simplicity; confirm compatibility with existing access rules during implementation. If actual source conflicts with an approved rule, document the conflict before changing earlier business logic.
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