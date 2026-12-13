# Sprint 9 — Final Acceptance Report

## 1. Sprint Overview

**Project:** ClubHub  
**Sprint:** Sprint 9 — Event Registrations and Capacity Management  
**Acceptance date:** December 13, 2026  
**Branch:** `feature/sprint-9-event-registrations`  
**Implementation commit:** `0a54f4a`  
**Status:** Implementation and regression testing completed; pending team review and merge.

## 2. Completed Functionality

### Event Registration

- Free and paid event registration.
- Academic and membership eligibility validation.
- Registration deadline enforcement.
- Capacity enforcement and concurrent registration protection.
- Pending payment expiration and reconciliation.
- Duplicate registration prevention.
- Organizer participation management.
- Administrative registration lists, filtering and CSV export.

### Payments and Refunds

- Cash payment confirmation.
- Simulated online payments.
- Payment timeout reconciliation.
- Student withdrawal workflows.
- Cash and simulated online refunds.
- Automatic simulated refund processing.
- Historical registration and payment generation protection.

### Event Management

- Minor modifications to published events.
- Material revision submission and approval workflows.
- Collaborating club decisions.
- Supervisor and Deanship review.
- Registration freezing during material revisions.
- Event cancellation requests and decisions.
- Registration and refund reconciliation following cancellation.

### Invitations and Notifications

- Student event invitations.
- Protected QR invitation generation.
- Online event access links.
- Account-scoped notifications.
- Notification pagination and read status.
- Navigation to relevant event and registration details.
- Historical notification handling.

### Financial Management

- Event financial summaries.
- Cash and online revenue breakdowns.
- Refund and outstanding liability reporting.
- Event expense creation, editing and removal.
- Expense filing window enforcement.
- Expense snapshot concurrency protection.
- Annual club financial reporting.

### Frontend Optimization

- Route-level lazy loading and code splitting.
- Reduced redundant payment and financial polling.
- Responsive financial reports and management layouts.
- Improved notification navigation.
- Improved cancelled-event and superseded-revision messaging.

## 3. Automated Verification

| Test category | Passed | Failed |
|---|---:|---:|
| Backend unit and integration tests | 1581 | 0 |
| Frontend automated tests | 183 | 0 |
| End-to-end tests | 1 | 0 |
| Total | 1765 | 0 |

The final complete backend regression run passed all 52 test suites and all 1581 tests.

Backend regression duration: 479.749 seconds.

Frontend and end-to-end results were obtained in separate recorded test runs.

## 4. Manual Browser Acceptance

The recorded browser acceptance checks included:

- Notification navigation and pagination.
- Payment polling optimization.
- Cancelled-event presentation.
- Financial reporting calculations.
- Responsive layouts.
- Concurrent expense modification protection.
- Unsaved expense filing protection.

All six designated browser acceptance groups were reported as passed.

### Final Capacity Demonstration

Event: TEST-S9 - Last Available Seat

Event ID: `062d413d-feaa-4bf0-b79e-003e2bc819c7`

| Property | Verified result |
|---|---|
| Capacity | 2 |
| Confirmed attendees | 2 |
| Remaining seats | 0 |
| Registration state | FULL |
| Confirmed database registrations | 2 |
| Overbooking | None |

The manual last-seat competition test was reported as successful. Subsequent API and database checks confirmed that the final number of confirmed attendees did not exceed the event capacity.

## 5. Build and Security Verification

| Verification | Result |
|---|---|
| API production build | Passed |
| Web production build | Passed |
| API lint | 0 errors, 92 warnings |
| Web lint | Passed |
| Git whitespace validation | Passed |
| Production dependency audit | 0 reported vulnerabilities |
| Full dependency audit | 18 moderate vulnerabilities |
| High or critical dependency vulnerabilities | 0 reported |

The main frontend JavaScript bundle was reduced from approximately 905.89 KB to 303.43 KB through code splitting, representing a reduction of approximately 66.5% in the main bundle.

This measurement does not represent the combined size of every lazy-loaded chunk.

## 6. Repository Verification

Implementation commit:

`0a54f4a`

Commit message:

`feat(sprint-9): complete event workflows, financial safeguards and regression testing`

The implementation commit contains:

- 61 changed files.
- 39 modified existing files.
- 22 newly created files.
- 12053 inserted lines.
- 2131 deleted lines.

At implementation verification, the local feature branch and its remote tracking branch were fully synchronized, with zero commits ahead or behind and a clean working tree.

No merge into the main branch was performed during this verification.

## 7. Known Limitations and Technical Debt

| Concern | Status |
|---|---|
| 18 moderate development dependency vulnerabilities | Deferred for compatible dependency updates |
| 92 API lint warnings | Non-blocking maintenance work |
| Authentication refresh 401 responses during session transitions | Root cause not fully investigated |
| Intermittent development watch-mode interruptions | Compiled-backend workaround available |
| PostgreSQL concurrent-query deprecation warning | Requires future investigation |
| Additional concurrency and authorization edge cases | Coverage not exhaustively verified |
| End-to-end test coverage | Limited to the root HTTP endpoint |
| Online payments and refunds | Simulated, not real financial transactions |
| QR attendance scanning | Deferred to Sprint 10 |

The successful automated tests establish that the tested scenarios pass. They do not establish the absence of all possible defects.

## 8. Development Startup Instructions

Start PostgreSQL from the repository root:

```powershell
docker compose up -d
```

Build the backend:

```powershell
npm run build:api
```

Start the compiled backend from `apps/api`:

```powershell
$env:NODE_ENV = "development"
$env:ENABLE_PAYMENT_SIMULATION = "true"
$env:ENABLE_AUTOMATIC_PAYMENT_SIMULATION = "true"
$env:ENABLE_AUTOMATIC_REFUND_SIMULATION = "true"

node --enable-source-maps dist/main.js
```

Confirm that NestJS has successfully started before starting the frontend.

From a separate terminal inside `apps/web`:

```powershell
npm run dev
```

Development services:

- Frontend: localhost:5173
- Backend: localhost:3000
- PostgreSQL: localhost:5433

Regression tests must use the isolated `clubhub_test` database, not `clubhub_dev`.

## 9. Sprint 10 Handover

Sprint 9 provides the registration, payment, invitation and event-management foundations for Sprint 10.

Attendance scanning, attendance confirmation and subsequent certificate workflows should be implemented according to the approved Sprint 10 requirements.

Existing registration, invitation, authorization and financial safeguards must be preserved.

## 10. Acceptance Decision

Sprint 9 implementation, recorded browser acceptance checks, automated regression testing and implementation GitHub submission are complete.

The sprint is ready for team review, subject to the documented limitations and any additional acceptance requirements identified by the team.

Final merge approval remains pending.