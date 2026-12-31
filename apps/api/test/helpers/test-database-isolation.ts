import { Client } from 'pg';

import {
  assertSafeTestDatabaseUrl,
} from './test-database-safety';

/**
 * Every application table in the migrated
 * test database.
 *
 * Never include _prisma_migrations.
 *
 * Future schema changes must explicitly
 * update this inventory.
 */
export const TEST_APPLICATION_TABLES = [
  'Account',
  'Announcement',
  'AnnouncementFacultyTarget',
  'AnnouncementMajorTarget',
  'Attendance',
  'BoardAppointment',
  'BoardNomination',
  'Certificate',
  'Club',
  'ClubAdminAssignment',
  'ClubConversation',
'ClubConversationReadState',
'ClubEligibleMajor',
'ClubGroupConversation',
'ClubGroupMessage',
'ClubGroupReadState',
'ClubLabel',
  'ClubMembershipFeeBoundaryGuard',
  'ClubMembershipFeeVersion',
  'ClubMembershipSettings',
  'ClubMessage',
  'ClubRegistrationWindow',
  'EmailVerification',
  'Event',
  'EventApproval',
  'EventCancellationRequest',
  'EventClub',
  'EventEligibleFaculty',
  'EventEligibleMajor',
  'EventExpense',
  'EventInvitation',
  'EventNotification',
  'EventRefund',
  'EventRegistration',
  'EventRegistrationHistory',
  'EventRevision',
  'EventRevisionCollaborator',
  'EventWithdrawalRequest',
  'Faculty',
  'Label',
  'Major',
  'Membership',
  'MembershipApplication',
  'PasswordResetToken',
  'Payment',
  'PaymentAttempt',
  'PaymentProviderEvent',
  'RefreshSession',
    'RefreshTokenHistory',
  'ReminderActivation',
  'StaffConversation',
  'StaffConversationParticipant',
  'StaffMessage',
  'SupervisorProfile',
  'StudentCvDraft',
  'UniversityStudent',
] as const;

const MIGRATION_TABLE =
  '_prisma_migrations';

/**
 * Shared PostgreSQL advisory lock identity.
 *
 * All integration suites must use this
 * same lock before clearing fixtures.
 */
const LOCK_NAMESPACE = 9140;

const LOCK_RESOURCE = 1;

export interface TestDatabaseIdentity {
  databaseName: string;
  schemaName: string;
}

export interface TestDatabaseIsolationSession {
  close(options?: { preserveFixtures: boolean }): Promise<void>;
}

/**
 * Destructive test cleanup requires explicit
 * authorization in the current process.
 */
export function assertTestCleanupAuthorized(): void {
  assertSafeTestDatabaseUrl();

  if (
    process.env.NODE_ENV !== 'test'
  ) {
    throw new Error(
      'Database fixture cleanup is restricted to NODE_ENV=test.',
    );
  }

  if (
    process.env.CLUBHUB_TEST_ALLOW_RESET !==
    '1'
  ) {
    throw new Error(
      'Test fixture cleanup requires CLUBHUB_TEST_ALLOW_RESET=1.',
    );
  }
}

/**
 * Verify the actual database identity.
 *
 * Exported independently for unit testing.
 */
export function assertTestDatabaseIdentity(
  identity: TestDatabaseIdentity,
): void {
  if (
    identity.databaseName !==
      'clubhub_test' ||

    identity.schemaName !==
      'public'
  ) {
    throw new Error(
      'Unsafe connected database. Fixture cleanup refused.',
    );
  }
}

/**
 * Refuse cleanup if the actual database
 * contains unexpected or missing tables.
 *
 * This prevents future migrations from
 * silently introducing unreviewed cleanup.
 */
export function assertExpectedTestTables(
  actualTables: readonly string[],
): void {
  const expected =
    new Set<string>([
      ...TEST_APPLICATION_TABLES,

      MIGRATION_TABLE,
    ]);

  const actual =
    new Set(actualTables);

  const unexpected =
    [...actual].filter(
      table => !expected.has(table),
    );

  const missing =
    [...expected].filter(
      table => !actual.has(table),
    );

  if (
    unexpected.length > 0 ||

    missing.length > 0
  ) {
    throw new Error(
      [
        'Test database table inventory mismatch.',

        `Unexpected tables: ${unexpected.join(', ') || 'none'}.`,

        `Missing tables: ${missing.join(', ') || 'none'}.`,

        'Review the fixture isolation inventory before continuing.',
      ].join(' '),
    );
  }
}

/**
 * Build cleanup SQL exclusively from the
 * reviewed static application table list.
 *
 * No caller-supplied table names.
 * No CASCADE.
 * No trigger disabling.
 * No schema deletion.
 */
export function buildTestCleanupSql(): string {
  const tables =
    TEST_APPLICATION_TABLES.map(
      table => `"public"."${table}"`,
    );

  return [
    'TRUNCATE TABLE',

    tables.join(', '),

    'RESTART IDENTITY RESTRICT;',
  ].join(' ');
}

async function verifyConnectedDatabase(
  client: Client,
): Promise<void> {
  const result =
    await client.query<TestDatabaseIdentity>(
      `
        SELECT
          current_database() AS "databaseName",
          current_schema() AS "schemaName"
      `,
    );

  if (
    result.rows.length !== 1
  ) {
    throw new Error(
      'Unable to verify connected test database.',
    );
  }

  assertTestDatabaseIdentity(
    result.rows[0],
  );
}

async function verifyTableInventory(
  client: Client,
): Promise<void> {
  const result =
    await client.query<{
      tablename: string;
    }>(
      `
        SELECT tablename
        FROM pg_tables
        WHERE schemaname = 'public'
        ORDER BY tablename
      `,
    );

  assertExpectedTestTables(
    result.rows.map(
      row => row.tablename,
    ),
  );
}

async function clearTestFixtures(
  client: Client,
): Promise<void> {
  assertTestCleanupAuthorized();

  await verifyConnectedDatabase(
    client,
  );

  await client.query('BEGIN');

  try {
    await client.query(
      "SET LOCAL lock_timeout = '2s'",
    );

    await client.query(
      "SET LOCAL statement_timeout = '3s'",
    );

    await verifyTableInventory(
      client,
    );

    await client.query(
      buildTestCleanupSql(),
    );

    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');

    throw error;
  }
}

/**
 * Begin one isolated integration suite.
 *
 * The dedicated PostgreSQL session retains
 * its advisory lock throughout the suite.
 */
export async function beginTestDatabaseIsolation():
  Promise<TestDatabaseIsolationSession> {
  assertTestCleanupAuthorized();

  const target =
    assertSafeTestDatabaseUrl();

  const client =
    new Client({
      connectionString:
        target.toString(),

      connectionTimeoutMillis:
        1500,
    });

  let lockAcquired = false;

  try {
    await client.connect();

    await verifyConnectedDatabase(
      client,
    );

    const result =
      await client.query<{
        acquired: boolean;
      }>(
        `
          SELECT pg_try_advisory_lock(
            $1::integer,
            $2::integer
          ) AS acquired
        `,
        [
          LOCK_NAMESPACE,

          LOCK_RESOURCE,
        ],
      );

    lockAcquired =
      result.rows[0]?.acquired === true;

    if (!lockAcquired) {
      throw new Error(
        'Another integration suite is using clubhub_test. Concurrent suite cleanup refused.',
      );
    }

    await clearTestFixtures(
      client,
    );
  } catch (error) {
    try {
      if (lockAcquired) {
        await client.query(
          `
            SELECT pg_advisory_unlock(
              $1::integer,
              $2::integer
            )
          `,
          [
            LOCK_NAMESPACE,

            LOCK_RESOURCE,
          ],
        );
      }
    } finally {
      await client.end();
    }

    throw error;
  }

  let closed = false;

  return {
    async close(options?: { preserveFixtures: boolean }): Promise<void> {
      if (closed) {
        return;
      }

      closed = true;

      try {
        if (!options?.preserveFixtures) {
          await clearTestFixtures(client);
        }
      } finally {
        try {
          await client.query(
            `
              SELECT pg_advisory_unlock(
                $1::integer,
                $2::integer
              )
            `,
            [
              LOCK_NAMESPACE,

              LOCK_RESOURCE,
            ],
          );
        } finally {
          await client.end();
        }
      }
    },
  };
}
