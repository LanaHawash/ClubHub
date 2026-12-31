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

## 10. Sprint 11G — Approved CV architecture redesign

**Date:** 24 December 2026

**Status:** Business requirements approved; implementation and verification pending.

**Supersedes:** Sprint 11 specifications Section 8, CV-related AI deferral in Section 10, logic changes LC11-15 through LC11-17, CV-related AI deferral in logic changes Section 5, and the previous 11G scope in Section 9 of this document.

All unrelated Sprint 11 requirements and earlier sprint business rules remain unchanged.

### 10.1. Feature purpose

ClubHub provides an on-demand professional CV generator that helps students present their academic information, extracurricular achievements, leadership experience, certificates and relevant skills.

ClubHub's primary contribution is its authoritative extracurricular activity history. The generated CV should strengthen the student's professional profile through accurate and meaningful presentation of these achievements.

The feature is not a persistent CV management system.

### 10.2. Student workflow

1. The student opens the CV builder.
2. Existing reusable personal and academic information is prefilled.
3. The student completes or updates missing information.
4. AI assists with describing academic projects based on information supplied by the student.
5. The student presses Generate CV.
6. Reusable information is saved automatically.
7. Current eligible ClubHub achievements are retrieved.
8. Relevant skills are suggested using available evidence.
9. A temporary CV document is generated.
10. The student reviews and edits the document using the editor and live preview.
11. The student selects a professional template and exports the reviewed document.

Returning to the CV builder retrieves reusable information without restoring the previous generated preview.

Each new generation retrieves current ClubHub achievements.

### 10.3. Reusable information and persistence

Reuse the existing StudentCvDraft database table.

Its revised responsibility is storing reusable student-entered information rather than complete generated CV documents.

Reusable information includes:

- Personal contact information and professional profile links.
- GPA and applicable grading scale.
- Graduation information.
- Academic projects and student-approved descriptions.
- Manually entered skills and languages.

Authoritative university identity and extracurricular achievements are retrieved from their existing sources rather than duplicated in reusable storage.

Generated documents, temporary AI suggestions, verified achievement selections, preview exclusions and template selections are not persisted as CV drafts.

Removing an item from the generated document does not delete its original source or reusable information.

Retain the existing simple version-checking mechanism to prevent accidental overwriting of reusable information.

No additional Save button is required. Reusable information is saved when Generate CV is pressed.

### 10.4. Authoritative ClubHub sources

Reuse existing student identity, membership, board appointment, event activity and certificate services.

Eligible automatic content includes:

- Actual historical and active memberships.
- Effective historical and current leadership appointments.
- Verified finalized attendance.
- Verified organizer participation.
- Valid issued certificates.

Exclude registrations without verified attendance, pending nominations, payment records and other records that do not establish an earned achievement.

Preserve historical event titles, dates and participation roles corresponding to the student's actual experience.

Unavailable or invalid individual evidence must not prevent independent valid achievements from being retrieved.

Do not modify existing attendance, certificate, membership, payment or event eligibility rules for CV generation.

### 10.5. Achievement deduplication

Use existing registration identifiers internally to associate attendance and certificate records belonging to the same participation.

Do not match records solely by event title.

Present associated records as one meaningful achievement while preserving relevant certificate information, dates and the distinction between attendee and organizer.

No additional database relation or migration is required for this association.

### 10.6. AI assistance

AI-assisted CV functionality is included in Sprint 11G.

Academic project assistance uses student-provided information to produce professional descriptions reflecting the student's actual work and contributions.

Skill suggestions use available evidence from:

- Event titles.
- Event descriptions.
- Existing event classifications.
- Participation roles.
- Leadership positions.
- Academic project information.

Historical event information must correspond to the relevant participation revision where available.

AI must not invent achievements, qualifications, technologies, responsibilities or proficiency levels.

Attendance at a workshop does not independently establish professional proficiency.

Students review AI-generated descriptions and skill suggestions before export.

AI-generated suggestions remain temporary unless explicitly retained as reusable student information.

The AI provider, integration mechanism and failure-handling details require implementation review.

### 10.7. Temporary document editor

Provide an editor with a corresponding live CV preview.

Eligible ClubHub achievements are included automatically during generation.

Students may remove individual achievements, certificates, skills and other applicable entries from the generated document.

Removal controls should remain unobtrusive, with hover and keyboard-focus accessibility and an appropriate mobile interaction.

Removing an item affects only the current generated document.

Do not introduce unnecessary navigation entries or additional action buttons.

### 10.8. Professional templates and export

Provide two professional templates:

1. IEEE-inspired professional CV.
2. Modern professional CV.

Both templates consume the same normalized document content.

Switching templates changes presentation only. It does not regenerate achievements, repeat AI requests or change document information.

Support PDF and genuinely editable DOCX exports.

Exports represent the reviewed document at the time of export.

Preserve safe document text, valid hyperlinks, correct file types, safe filenames and authorization.

Do not create public CV URLs or modify original verified records.

An exported CV is not an official university transcript.

### 10.9. Removal of obsolete architecture

Remove CV-specific evidence locking and dependency-discovery mechanisms introduced for persistent verified selections.

Remove the CV-specific use of event transaction retry coordination where it served the abandoned evidence-locking requirement.

Saving reusable information must not require locking or revalidating extracurricular records.

Do not introduce advisory locks, database triggers or phantom-insertion protection for CV generation.

Preserve ordinary authentication, authorization, ownership validation, input validation, database integrity and consistent source retrieval.

Existing event, membership, payment and certificate concurrency mechanisms remain unchanged.

Do not rewrite applied migrations.

### 10.10. Implementation sequence

| Phase | Scope |
|---|---|
| 11G-A | Repository audit, approved documentation and obsolete architecture cleanup |
| 11G-B | Reusable information and extracurricular source integration |
| 11G-C | AI-assisted projects and skill suggestions |
| 11G-D | On-demand generation, professional templates and exports |
| 11G-E | Frontend editor, live preview and individual item removal |
| 11G-F | Acceptance testing, regression testing and final verification |

### 10.11. Acceptance criteria

| ID | Required behavior |
|---|---|
| CV-R01 | Reusable student information persists correctly. |
| CV-R02 | Generated CV documents and temporary exclusions are not persisted. |
| CV-R03 | Newly earned achievements appear during subsequent generation. |
| CV-R04 | Preview removal does not modify authoritative records or reusable information. |
| CV-R05 | Saving reusable information does not require extracurricular evidence retrieval. |
| CV-R06 | Template switching preserves identical document content. |
| CV-R07 | AI suggestions remain grounded in actual student information and available evidence. |
| CV-R08 | PDF and DOCX exports reflect the reviewed document. |
| CV-R09 | Returning students receive prefilled information without restoring an old preview. |
| CV-R10 | CV generation does not use explicit evidence locks. |
| CV-R11 | Associated attendance and certificate records do not create duplicate achievements. |
| CV-R12 | Historical event dates and participation roles remain accurate. |
| CV-R13 | Unauthorized accounts cannot access another student's information. |
| CV-R14 | Simple version checking protects reusable information from accidental overwrites. |
| CV-R15 | Invalid individual evidence does not suppress independent valid achievements. |
| CV-R16 | Existing Sprint 1–10 and unrelated Sprint 11 functionality remains unaffected. |

### 10.12. Implementation safeguards

Preserve the pre-redesign implementation in the dedicated backup branch.

Retire automated tests that exclusively enforce abandoned CV-specific locking requirements.

Retain and adapt tests covering authentication, authorization, historical evidence, input validation, persistence, version conflicts and database integrity.

New dependencies, AI provider selection, additional business rules and significant UI changes require review before implementation.

No implementation or release-completion claim is made until the corresponding verification passes.
code docs/sprint-11-implementation-refinements.md