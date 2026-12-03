BEGIN;

-- Sprint 8 historical event reconciliation.
-- Match verified historical identities rather than environment-specific UUIDs.
-- Preserve original event data without fabricating approvals.

UPDATE "Event" e
SET
    "legacyHistorical" = TRUE,
    "legacyReviewNote" =
        'Historical published event imported before the Sprint 8 approval workflow. '
        'Original source URL retained. '
        'Exact event start time and staff approval details are unverified.'
FROM "Club" c,
(
    VALUES
    (
        'Medical Laboratory Students'' Association',
        'Medical Laboratory Awareness Initiative',
        DATE '2024-10-31',
        'https://fmhs.najah.edu/en/students/students-activities/2024/11/07/najah-national-universitys-medical-laboratory-students-association-conducts-awareness-initiative-mothers-school-society/'
    ),
    (
        'Engineers Without Borders',
        'Your Professional Journey: From an Effective Resume to the Job Market',
        DATE '2024-11-20',
        'https://www.najah.edu/en/about/history-and-traditions/campus-life/deanship-student-affairs/news-activities/2024/11/24/deanship-of-student-affairs-and-engineers-without-borders-launch-training-workshop-on-professional-development/'
    ),
    (
        'Institute of Electrical and Electronics Engineers',
        'How to Be Ready for the Job Market?',
        DATE '2025-02-26',
        'https://www.najah.edu/en/about/history-and-traditions/campus-life/deanship-student-affairs/news-activities/2025/03/05/ieee-student-branch-at-an-najah-university-organizes-a-workshop-on-job-market-readiness/'
    ),
    (
        'Language Resource Center',
        'Sign Language Awareness Event',
        DATE '2025-03-03',
        'https://lrc.najah.edu/en/news/2025/03/18/sign-language-awareness-event/'
    ),
    (
        'Palestinian Medical Students'' Association',
        'R.I.S.E. 2 H.E.A.L. Awareness Campaign',
        DATE '2025-12-17',
        'https://fmhs.najah.edu/en/students/students-activities/2025/12/21/faculty-medicine-and-deanship-student-affairs-conclude-rise-2-hel-awareness-campaign/'
    ),
    (
        'Palestinian Medical Students'' Association',
        'Pink October IV',
        DATE '2026-10-27',
        'https://pmsa-nablus.com/'
    )
) AS known_event(club_name, title, start_date, source_url)
WHERE e."clubId" = c.id
AND c.name = known_event.club_name
AND e.title = known_event.title
AND e."startDate" = known_event.start_date
AND e."sourceUrl" = known_event.source_url
AND e.status = 'PUBLISHED'
AND e."approvalRound" = 0
AND e."createdByAccountId" IS NULL
AND COALESCE(e."endDate", e."startDate")
    < (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Hebron')::date
AND e."legacyHistorical" = FALSE;

COMMIT;