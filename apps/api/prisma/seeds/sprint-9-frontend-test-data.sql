BEGIN;

SET LOCAL TIME ZONE 'Asia/Hebron';

-- =====================================================
-- SAFETY CHECK
-- =====================================================

DO $$
BEGIN
    IF current_database() <> 'clubhub_dev' THEN
        RAISE EXCEPTION
            'This seed must only run on clubhub_dev';
    END IF;

    IF EXISTS (
        SELECT 1 FROM "Club"
        WHERE "name" IN (
            'TEST-S9 Engineering Club',
            'TEST-S9 Collaboration Club'
        )
    ) OR EXISTS (
        SELECT 1 FROM "Account"
        WHERE "email" LIKE 'test-s9-%@example.test'
    ) THEN
        RAISE EXCEPTION
            'Sprint 9 test data already exists. Do not seed twice.';
    END IF;
END $$;

-- =====================================================
-- TEST FIXTURE CONFIGURATION
-- =====================================================

CREATE TEMP TABLE s9_config
ON COMMIT DROP AS
SELECT
    now() AS current_time,

    gen_random_uuid() AS primary_club_id,
    gen_random_uuid() AS collaborator_club_id,

    (
        SELECT "id"
        FROM "Account"
        WHERE "role" = 'DEANSHIP'
          AND "status" = 'ACTIVE'
        ORDER BY "createdAt"
        LIMIT 1
    ) AS deanship_id,

    (
        SELECT "id"
        FROM "Faculty"
        WHERE "name" = 'Faculty of Engineering'
    ) AS engineering_faculty_id,

    (
        SELECT "id"
        FROM "Major"
        WHERE "name" = 'Computer Engineering'
        LIMIT 1
    ) AS engineering_major_id,

    (
        SELECT "id"
        FROM "Major"
        WHERE "name" = 'Electrical Engineering'
        LIMIT 1
    ) AS electrical_major_id,

    (
        SELECT "id"
        FROM "Major"
        WHERE "name" = 'Accounting'
        LIMIT 1
    ) AS accounting_major_id;

DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM s9_config
        WHERE deanship_id IS NULL
           OR engineering_faculty_id IS NULL
           OR engineering_major_id IS NULL
           OR electrical_major_id IS NULL
           OR accounting_major_id IS NULL
    ) THEN
        RAISE EXCEPTION 'Required reference data is missing';
    END IF;
END $$;

-- =====================================================
-- CREATE TEST STUDENT IDENTITIES
-- =====================================================

CREATE TEMP TABLE s9_students (
    code TEXT PRIMARY KEY,
    student_id UUID,
    account_id UUID,
    full_name TEXT,
    university_id TEXT,
    email TEXT,
    major_id UUID
) ON COMMIT DROP;

INSERT INTO s9_students
SELECT
    v.code,
    gen_random_uuid(),
    gen_random_uuid(),
    'Sprint 9 Test Student ' || upper(v.code),
    '9900000' || v.number,
    'test-s9-' || v.code || '@example.test',
    CASE
        WHEN v.code = 'd'
            THEN c.accounting_major_id
        WHEN v.code = 'i'
            THEN c.electrical_major_id
        ELSE c.engineering_major_id
    END
FROM (
    VALUES
        ('a', '01'),
        ('b', '02'),
        ('c', '03'),
        ('d', '04'),
        ('e', '05'),
        ('f', '06'),
        ('g', '07'),
        ('h', '08'),
        ('i', '09')
) AS v(code, number)
CROSS JOIN s9_config c;

INSERT INTO "UniversityStudent" (
    "id",
    "universityId",
    "email",
    "fullName",
    "majorId",
    "createdAt",
    "updatedAt"
)
SELECT
    student_id,
    university_id,
    email,
    full_name,
    major_id,
    now(),
    now()
FROM s9_students;

INSERT INTO "Account" (
    "id",
    "email",
    "passwordHash",
    "role",
    "status",
    "universityStudentId",
    "createdAt",
    "updatedAt"
)
SELECT
    account_id,
    email,
    :'test_password_hash',
    'STUDENT',
    'ACTIVE',
    student_id,
    now(),
    now()
FROM s9_students;

-- =====================================================
-- CREATE TWO TEST CLUBS
-- =====================================================

INSERT INTO "Club" (
    "id",
    "name",
    "description",
    "classification",
    "status",
    "contactEmail",
    "createdAt",
    "updatedAt"
)
SELECT
    primary_club_id,
    'TEST-S9 Engineering Club',
    'Development-only club for Sprint 9 frontend testing.',
    'GENERAL'::"ClubClassification",
'ACTIVE'::"ClubStatus",
    'test-s9-club@example.test',
    now(),
    now()
FROM s9_config

UNION ALL

SELECT
    collaborator_club_id,
    'TEST-S9 Collaboration Club',
    'Development-only collaborating club.',
    'GENERAL',
    'ACTIVE',
    'test-s9-collab@example.test',
    now(),
    now()
FROM s9_config;

-- =====================================================
-- MEMBERSHIP CONFIGURATION
-- =====================================================

INSERT INTO "ClubMembershipSettings" (
    "id",
    "clubId",
    "registrationMode",
    "pendingFirstTimeFee",
    "pendingRenewalFee",
    "currency",
    "createdAt",
    "updatedAt"
)
SELECT
    gen_random_uuid(),
    clubs.club_id,
    'ALWAYS_OPEN',
    30,
    20,
    'ILS',
    now(),
    now()
FROM s9_config c
CROSS JOIN LATERAL (
    VALUES
        (c.primary_club_id),
        (c.collaborator_club_id)
) clubs(club_id);

INSERT INTO "ClubMembershipFeeVersion" (
    "id",
    "clubId",
    "firstTimeFee",
    "renewalFee",
    "currency",
    "effectiveAt",
    "createdById",
    "createdAt",
    "updatedAt"
)
SELECT
    gen_random_uuid(),
    clubs.club_id,
    30,
    20,
    'ILS',
    now() - interval '30 days',
    c.deanship_id,
    now(),
    now()
FROM s9_config c
CROSS JOIN LATERAL (
    VALUES
        (c.primary_club_id),
        (c.collaborator_club_id)
) clubs(club_id);

-- =====================================================
-- ACTIVE MEMBERSHIPS
-- C = ordinary member
-- E = board member
-- H = club president
-- =====================================================

INSERT INTO "Membership" (
    "id",
    "clubId",
    "studentId",
    "activatedAt",
    "expiresAt",
    "confirmedPaymentAt",
    "createdAt",
    "updatedAt"
)
SELECT
    gen_random_uuid(),
    c.primary_club_id,
    s.student_id,
    now() - interval '30 days',
    now() + interval '300 days',
    now() - interval '30 days',
    now(),
    now()
FROM s9_students s
CROSS JOIN s9_config c
WHERE s.code IN ('c', 'e', 'h');

-- =====================================================
-- BOARD APPOINTMENTS
-- =====================================================

CREATE TEMP TABLE s9_board
ON COMMIT DROP AS
SELECT
    gen_random_uuid() AS appointment_id,
    s.student_id,
    s.account_id,
    s.code,
    c.primary_club_id AS club_id
FROM s9_students s
CROSS JOIN s9_config c
WHERE s.code IN ('e', 'h');

INSERT INTO "BoardAppointment" (
    "id",
    "clubId",
    "studentId",
    "position",
    "startDate",
    "endDate",
    "createdAt",
    "updatedAt"
)
SELECT
    appointment_id,
    club_id,
    student_id,
    CASE
        WHEN code = 'h' THEN 'President'
        ELSE 'Board Member'
    END,
    current_date - 10,
    current_date + 180,
    now(),
    now()
FROM s9_board;

INSERT INTO "ClubAdminAssignment" (
    "id",
    "clubId",
    "accountId",
    "boardAppointmentId",
    "position",
    "assignedAt",
    "assignedById",
    "createdAt",
    "updatedAt"
)
SELECT
    gen_random_uuid(),
    b.club_id,
    b.account_id,
    b.appointment_id,
    'PRESIDENT',
    now(),
    c.deanship_id,
    now(),
    now()
FROM s9_board b
CROSS JOIN s9_config c
WHERE b.code = 'h';

-- =====================================================
-- DEFINE TEST EVENTS
-- =====================================================

CREATE TEMP TABLE s9_events (
    code TEXT PRIMARY KEY,
    event_id UUID DEFAULT gen_random_uuid(),
    title TEXT,
    capacity INTEGER,
    registration_open BOOLEAN,
    is_free BOOLEAN,
    member_fee NUMERIC,
    non_member_fee NUMERIC,
    days_from_now INTEGER
) ON COMMIT DROP;

INSERT INTO s9_events (
    code,
    title,
    capacity,
    registration_open,
    is_free,
    member_fee,
    non_member_fee,
    days_from_now
)
VALUES
(
    'free', 'TEST-S9 - Free Workshop',
    20, true, true, 0, 0, 10
),
(
    'paid', 'TEST-S9 - Paid Workshop',
    30, true, false, 20, 40, 11
),
(
    'unlimited', 'TEST-S9 - Unlimited Seminar',
    NULL, true, true, 0, 0, 12
),
(
    'full', 'TEST-S9 - Fully Booked',
    2, true, true, 0, 0, 13
),
(
    'last', 'TEST-S9 - Last Available Seat',
    2, true, true, 0, 0, 14
),
(
    'members', 'TEST-S9 - Members Only',
    20, true, true, 0, 0, 15
),
(
    'faculty', 'TEST-S9 - Engineering Only',
    20, true, true, 0, 0, 16
),
(
    'major', 'TEST-S9 - Computer Engineering Only',
    20, true, true, 0, 0, 17
),
(
    'frozen', 'TEST-S9 - Frozen Registration',
    20, true, true, 0, 0, 18
),
(
    'closed', 'TEST-S9 - Closed Registration',
    20, true, true, 0, 0, 19
),
(
    'open', 'TEST-S9 - Open Lecture',
    NULL, false, true, 0, 0, 20
),
(
    'past', 'TEST-S9 - Past Event',
    NULL, false, true, 0, 0, -10
),
(
    'online', 'TEST-S9 - Online Event',
    30, true, true, 0, 0, 21
),
(
    'collab', 'TEST-S9 - Collaborative Event',
    30, true, true, 0, 0, 22
),
(
    'organizer', 'TEST-S9 - Organizer Participation',
    20, true, false, 20, 40, 23
),
(
    'registered', 'TEST-S9 - Already Registered',
    20, true, true, 0, 0, 24
),
(
    'pending', 'TEST-S9 - Pending Payment',
    20, true, false, 20, 40, 25
),
(
    'expired', 'TEST-S9 - Expired Registration',
    20, true, false, 20, 40, 26
);

-- =====================================================
-- INSERT EVENTS
-- =====================================================

INSERT INTO "Event" (
    "id",
    "clubId",
    "createdByAccountId",
    "title",
    "description",
    "category",
    "status",
    "startDate",
    "endDate",
    "startTime",
    "endTime",
    "startsAt",
    "endsAt",
    "deliveryMode",
    "location",
    "registrationOpen",
    "registrationDeadline",
    "registrationDeadlineAt",
    "registrationFrozenAt",
    "eligibility",
    "capacity",
    "isFree",
    "memberFee",
    "nonMemberFee",
    "currency",
    "issuesCertificate",
    "revision",
    "approvalRound",
    "submittedAt",
    "publishedAt",
    "legacyHistorical",
    "createdAt",
    "updatedAt"
)
SELECT
    e.event_id,
    c.primary_club_id,
    s.account_id,
    e.title,
    'Development fixture: ' || e.title,
    'WORKSHOP',
    'PUBLISHED',

    current_date + e.days_from_now,
    current_date + e.days_from_now,
    '10:00',
    '12:00',

    (
        current_date + e.days_from_now
    ) + time '10:00',

    (
        current_date + e.days_from_now
    ) + time '12:00',

    CASE
        WHEN e.code = 'online'
            THEN 'ONLINE'::"EventDeliveryMode"
        ELSE 'IN_PERSON'::"EventDeliveryMode"
    END,

    CASE
        WHEN e.code = 'online' THEN NULL
        ELSE 'Test University Hall'
    END,

    e.registration_open,

    CASE
        WHEN e.code = 'closed'
            THEN current_date - 1
        WHEN e.registration_open
            THEN current_date + e.days_from_now - 1
        ELSE NULL
    END,

    CASE
        WHEN e.code = 'closed'
            THEN now() - interval '1 day'
        WHEN e.registration_open
            THEN (
                current_date + e.days_from_now - 1
            ) + time '18:00'
        ELSE NULL
    END,

    CASE
        WHEN e.code = 'frozen' THEN now()
        ELSE NULL
    END,

    CASE
        WHEN e.code = 'members'
            THEN 'CLUB_MEMBERS'::"EventEligibility"
        ELSE 'ALL_STUDENTS'::"EventEligibility"
    END,

    e.capacity,
    e.is_free,
    e.member_fee,
    e.non_member_fee,
    'ILS',
    true,
    1,
    1,
    now() - interval '20 days',
    now() - interval '19 days',
    false,
    now(),
    now()

FROM s9_events e
CROSS JOIN s9_config c
CROSS JOIN (
    SELECT account_id
    FROM s9_students
    WHERE code = 'h'
) s;

-- =====================================================
-- ACADEMIC ELIGIBILITY
-- =====================================================

INSERT INTO "EventEligibleFaculty" (
    "id",
    "eventId",
    "facultyId",
    "createdAt",
    "updatedAt"
)
SELECT
    gen_random_uuid(),
    e.event_id,
    c.engineering_faculty_id,
    now(),
    now()
FROM s9_events e
CROSS JOIN s9_config c
WHERE e.code = 'faculty';

INSERT INTO "EventEligibleMajor" (
    "id",
    "eventId",
    "majorId",
    "createdAt",
    "updatedAt"
)
SELECT
    gen_random_uuid(),
    e.event_id,
    c.engineering_major_id,
    now(),
    now()
FROM s9_events e
CROSS JOIN s9_config c
WHERE e.code = 'major';

-- =====================================================
-- COLLABORATIVE EVENT
-- =====================================================

INSERT INTO "EventClub" (
    "id",
    "eventId",
    "clubId",
    "status",
    "invitedByAccountId",
    "respondedByAccountId",
    "respondedAt",
    "acceptedRevision",
    "createdAt",
    "updatedAt"
)
SELECT
    gen_random_uuid(),
    e.event_id,
    c.collaborator_club_id,
    'ACCEPTED',
    h.account_id,
    c.deanship_id,
    now() - interval '20 days',
    1,
    now(),
    now()
FROM s9_events e
CROSS JOIN s9_config c
CROSS JOIN (
    SELECT account_id
    FROM s9_students
    WHERE code = 'h'
) h
WHERE e.code = 'collab';

-- =====================================================
-- PREEXISTING ATTENDEE REGISTRATIONS
-- =====================================================

CREATE TEMP TABLE s9_registrations (
    event_code TEXT,
    student_code TEXT,
    registration_status "EventRegistrationStatus",
    payment_status "EventPaymentStatus",
    amount_due NUMERIC
) ON COMMIT DROP;

INSERT INTO s9_registrations
VALUES
    ('full', 'f', 'CONFIRMED', 'NOT_REQUIRED', 0),
    ('full', 'g', 'CONFIRMED', 'NOT_REQUIRED', 0),

    ('last', 'f', 'CONFIRMED', 'NOT_REQUIRED', 0),

    ('registered', 'a', 'CONFIRMED', 'NOT_REQUIRED', 0),

    ('pending', 'a', 'PENDING_PAYMENT', 'PENDING', 40),

    ('pending', 'g', 'PENDING_PAYMENT', 'PENDING', 40),

    ('expired', 'a', 'EXPIRED', 'FAILED', 40);

INSERT INTO "EventRegistration" (
    "id",
    "eventId",
    "accountId",
    "participationType",
    "generation",
    "quotedTier",
    "currency",
    "eligibilitySnapshot",
    "registeredRevision",
    "paymentDeadlineAt",
    "confirmedAt",
    "endReason",
    "status",
    "paymentStatus",
    "amountDue",
    "registeredAt",
    "createdAt",
    "updatedAt"
)
SELECT
    gen_random_uuid(),
    e.event_id,
    s.account_id,
    'ATTENDEE',
    1,
    'NON_MEMBER',
    'ILS',
    jsonb_build_object(
        'eligible', true,
        'isMember', false,
        'tier', 'NON_MEMBER'
    ),
    1,

    CASE
        WHEN r.registration_status = 'EXPIRED'
            THEN now() - interval '1 day'
        WHEN r.amount_due > 0
            THEN now() + interval '2 days'
        ELSE NULL
    END,

    CASE
        WHEN r.registration_status = 'CONFIRMED'
            THEN now() - interval '2 days'
        ELSE NULL
    END,

    CASE
        WHEN r.registration_status = 'EXPIRED'
            THEN 'PAYMENT_DEADLINE_EXPIRED'
                ::"EventRegistrationEndReason"
        ELSE NULL
    END,

    r.registration_status,
    r.payment_status,
    r.amount_due,

    now() - interval '3 days',
    now() - interval '3 days',
    now()

FROM s9_registrations r
JOIN s9_events e
    ON e.code = r.event_code
JOIN s9_students s
    ON s.code = r.student_code;

-- =====================================================
-- STORED ORGANIZER PARTICIPATION
-- Organizers do not occupy attendee capacity.
-- =====================================================

INSERT INTO "EventRegistration" (
    "id",
    "eventId",
    "accountId",
    "participationType",
    "generation",
    "quotedTier",
    "currency",
    "registeredRevision",
    "organizerClubIds",
    "confirmedAt",
    "status",
    "paymentStatus",
    "amountDue",
    "registeredAt",
    "createdAt",
    "updatedAt"
)
SELECT
    gen_random_uuid(),
    e.event_id,
    s.account_id,
    'ORGANIZER',
    1,
    'ORGANIZER',
    'ILS',
    1,
    jsonb_build_array(c.primary_club_id),
    now() - interval '2 days',
    'CONFIRMED',
    'NOT_REQUIRED',
    0,
    now() - interval '2 days',
    now() - interval '2 days',
    now()

FROM s9_events e
CROSS JOIN s9_config c
CROSS JOIN s9_students s
WHERE e.code = 'organizer'
  AND s.code IN ('e', 'h');

-- =====================================================
-- REGISTRATION HISTORY
-- =====================================================

INSERT INTO "EventRegistrationHistory" (
    "id",
    "registrationId",
    "generation",
    "kind",
    "revision",
    "snapshot",
    "reason",
    "actorId",
    "transitionKey",
    "occurredAt"
)
SELECT
    gen_random_uuid(),
    r."id",
    r."generation",
    CASE
        WHEN r."status" = 'CONFIRMED'
            THEN 'CONFIRMED'
                ::"EventRegistrationHistoryKind"
        WHEN r."status" = 'EXPIRED'
            THEN 'EXPIRED'
                ::"EventRegistrationHistoryKind"
        ELSE 'CREATED'
                ::"EventRegistrationHistoryKind"
    END,
    1,
    to_jsonb(r),
    'SPRINT9_TEST_FIXTURE',
    r."accountId",
    's9-test:' || r."id"::text,
    r."registeredAt"

FROM "EventRegistration" r
JOIN s9_events e
    ON e.event_id = r."eventId";

-- =====================================================
-- VERIFY INSERTED DATA
-- =====================================================

SELECT
    "universityId",
    "fullName",
    "email"
FROM "UniversityStudent"
WHERE "email" LIKE 'test-s9-%@example.test'
ORDER BY "universityId";

SELECT
    e."title",
    e."capacity",
    COUNT(r."id") FILTER (
        WHERE r."participationType" = 'ATTENDEE'
          AND r."status" = 'CONFIRMED'
    ) AS confirmed_attendees,
    COUNT(r."id") FILTER (
        WHERE r."participationType" = 'ORGANIZER'
          AND r."status" = 'CONFIRMED'
    ) AS organizers

FROM "Event" e
LEFT JOIN "EventRegistration" r
    ON r."eventId" = e."id"

WHERE e."title" LIKE 'TEST-S9 - %'

GROUP BY e."id", e."title", e."capacity"

ORDER BY e."title";

COMMIT;