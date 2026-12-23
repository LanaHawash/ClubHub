# Sprint 11 — Implementation Refinements

**Date:** 24 December 2026
**Branch:** `feature/sprint-11`
**Scope:** Implementation refinements through Sprint 11F.

## 1. Relationship to existing specifications

This document supplements:

- `sprint-11-specifications.md`
- `sprint-11-logic-changes.md`

The original documents remain unchanged to preserve the planning and decision history.

Where an explicitly approved correction in this document conflicts with an earlier specification, the corrected rule takes precedence. All unrelated business rules remain unchanged.

## 2. Announcement academic audience correction

**Supersedes:** Sprint 11 specifications, Section 7, and logic change LC11-13.

Announcement management remains exclusively available to Deanship.

Supported audience selections:

- All students.
- Selected faculties.
- Selected majors.
- Combined faculty and major selections.

Academic targets use OR matching. Matching multiple selections does not duplicate an announcement.

Account-role targeting is no longer supported. Individual account targeting is not supported.

### Homepage visibility

| Viewer | Announcement visibility |
|---|---|
| Visitor | All active published announcements |
| Student | All-students announcements and matching academic announcements |
| Student club administrator | Same academic matching as other students |
| Supervisor | All active published announcements |
| Deanship | All active published announcements |

Academic targeting provides personalization, not confidentiality.

Existing student, faculty, major and account-role structures remain unchanged.

The announcement-specific role-targeting relation was removed through a new corrective migration. Previously applied migrations were not rewritten.

## 3. Announcement lifecycle refinements

**Extends:** LC11-12 and LC11-14.

- Announcements appear exclusively in the existing homepage announcement section.
- Announcements do not generate persistent notifications or unread badges.
- Draft announcements may be edited or deleted.
- Published announcements are immutable.
- Published announcements may be withdrawn, including after expiration.
- Expired, withdrawn and draft announcements are excluded from the homepage.
- Expired and withdrawn announcements remain available in Deanship history.
- Expiration is derived from the display-until timestamp rather than stored as a separate lifecycle state.
- Announcements without expiration remain visible until withdrawn.

### Republication

A withdrawn announcement may be corrected through a linked replacement draft.

The replacement copies the original content, category, priority, external link and academic audience. Its expiration is cleared.

Only one direct replacement may exist at a time. Deleting an unpublished replacement permits another replacement draft.

Original publication and withdrawal history remain preserved.

## 4. Announcement editing refinements

Draft updates submit only fields whose normalized values differ from the original draft.

Equivalent title, content and external-link values are excluded from unrelated updates.

Restoring the original expiration value must not overwrite the stored timestamp or another administrator's unrelated changes.

Academic audience fields are treated as one coherent update group.

Unchanged expired timestamps do not prevent unrelated draft edits.

Changed expiration values must satisfy applicable validation, including local date and time validity.

Concurrent edits to the same field retain last-writer-wins behavior.

## 5. Announcement frontend integration

The existing homepage announcement section is connected to the announcement API.

Deanship management supports creation, editing, publication, withdrawal, draft deletion and replacement preparation.

The implementation includes:

- Loading, empty, error and retry states.
- Pagination and refresh.
- Safe optional external links.
- Plain-text content rendering.
- Academic audience selection.
- Themed action confirmations.
- Keyboard accessibility and focus restoration.
- Session isolation and authorization-loss handling.
- Homepage expiration-boundary handling.

No separate student dashboard announcement panel was introduced.

## 6. Messaging implementation refinements

**Extends:** Sprint 11 specifications, Section 6, and LC11-10–11.

### Scroll behavior

Conversations initially open at the newest messages.

When the reader is at or near the bottom, new arrivals may be followed automatically. The existing bottom tolerance is 24 pixels.

When the reader is viewing older messages, incoming messages and send-triggered history refresh must not force the conversation to the bottom.

Older-message pagination preserves the visible message anchor.

### Read acknowledgment

Read acknowledgment depends on qualifying message visibility while the conversation is active and the document is visible and focused.

The existing minimum intersection threshold is 10 percent.

Read cursors remain cumulative.

Receiving, rendering or sending a message must not independently acknowledge unseen newer messages.

Obsolete observer callbacks and removed message elements must not advance the active read cursor.

Authorization loss and conversation identity changes invalidate previous observation and scroll state.

### Administrator navigation

The implemented club administrator interface preserves the existing six-entry navigation.

Messaging and notifications are presented through the existing Messages navigation entry, with separate content sections and independent unread badges.

Existing revision and collaboration invitation workflows remain available.

This differs from the original specification proposing separate Messages and Notifications navigation entries.

**Decision status:** Implemented and regression-tested; explicit specification approval remains pending.

## 7. Automated verification

Verification recorded on 24 December 2026.

| Verification | Result |
|---|---|
| Backend regression | 2945/2945 passed |
| Backend E2E | 1/1 passed |
| Standard frontend regression | 384/384 passed |
| Serial frontend regression | 384/384 passed |
| Announcement frontend tests | 145/145 passed |
| Repeated messaging verification | 60/60 passed |
| Backend production build | Passed |
| Frontend production build | Passed |
| TypeScript verification | Passed |
| Git whitespace verification | Passed for checked tracked changes |

Total unique automated tests: **3330**.

Announcement tests are included in the frontend regression total. Repeated executions are not counted as additional unique tests.

## 8. Outstanding verification and known limitations

The existing automated regression passed. The following work remains outstanding:

- Permanent deterministic messaging scroll-race tests.
- Controlled obsolete observer callback verification.
- Additional scroll-position verification during resize and layout changes.
- Fresh database migration replay.
- Live frontend-to-backend acceptance.
- Complete role-based manual walkthrough.
- Cross-browser and physical mobile verification.
- Notification destination and interaction alignment during Sprint 11H.

Announcement frontend expiration uses the client clock in addition to authoritative backend filtering. Significant client clock differences may affect presentation.

The existing unsupported standalone CLUB account workflow was not expanded. Club administrators continue to operate through authorized student accounts.

Unrelated Prisma schema and database drift was excluded from the announcement corrective migration and remains a separate maintenance concern.

Existing automated test success does not constitute final release acceptance.

## 9. Remaining Sprint 11 scope

### 11G — CV builder

Implement verified extracurricular activity selection, manual academic and professional entries, saved CV draft, preview, PDF export and editable DOCX export.

### 11H — Frontend integration and themed feedback

Complete notification destination integration, replace remaining ordinary native dialogs, and verify existing role dashboards without unnecessary redesign or navigation additions.

### 11I — Final acceptance

Complete outstanding deterministic tests, migration verification, live integration testing, manual role walkthroughs and full project regression.

AI-assisted CV writing, advanced external integrations and Android push delivery remain deferred according to the original sprint specifications.