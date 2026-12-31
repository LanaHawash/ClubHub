import {
  assertTestCleanupAuthorized,
  assertTestDatabaseIdentity,
  assertExpectedTestTables,
  buildTestCleanupSql,
  TEST_APPLICATION_TABLES,
} from './test-database-isolation';

describe('Test database isolation safety', () => {
  const validUrl =
    'postgresql://user:password@localhost:5433/clubhub_test';

  const expectedTables = [
    ...TEST_APPLICATION_TABLES,

    '_prisma_migrations',
  ];

  let previousDatabaseUrl:
    string | undefined;

  let previousNodeEnv:
    string | undefined;

  let previousResetPermission:
    string | undefined;

  beforeEach(() => {
    previousDatabaseUrl =
      process.env.DATABASE_URL;

    previousNodeEnv =
      process.env.NODE_ENV;

    previousResetPermission =
      process.env.CLUBHUB_TEST_ALLOW_RESET;

    process.env.DATABASE_URL =
      validUrl;

    process.env.NODE_ENV =
      'test';

    process.env.CLUBHUB_TEST_ALLOW_RESET =
      '1';
  });

  afterEach(() => {
    restoreEnvironment(
      'DATABASE_URL',
      previousDatabaseUrl,
    );

    restoreEnvironment(
      'NODE_ENV',
      previousNodeEnv,
    );

    restoreEnvironment(
      'CLUBHUB_TEST_ALLOW_RESET',
      previousResetPermission,
    );
  });

  function restoreEnvironment(
    name: string,

    value: string | undefined,
  ): void {
    if (value === undefined) {
      delete process.env[name];
    } else {
      process.env[name] = value;
    }
  }

  it('allows explicitly authorized test cleanup', () => {
    expect(
      assertTestCleanupAuthorized,
    ).not.toThrow();
  });

  it('rejects cleanup without explicit permission', () => {
    delete process.env.CLUBHUB_TEST_ALLOW_RESET;

    expect(
      assertTestCleanupAuthorized,
    ).toThrow();
  });

  it('rejects cleanup with permission disabled', () => {
    process.env.CLUBHUB_TEST_ALLOW_RESET =
      '0';

    expect(
      assertTestCleanupAuthorized,
    ).toThrow();
  });

  it('rejects cleanup in development mode', () => {
    process.env.NODE_ENV =
      'development';

    expect(
      assertTestCleanupAuthorized,
    ).toThrow();
  });

  it('rejects cleanup in production mode', () => {
    process.env.NODE_ENV =
      'production';

    expect(
      assertTestCleanupAuthorized,
    ).toThrow();
  });

  it('rejects the development database despite cleanup permission', () => {
    process.env.DATABASE_URL =
      'postgresql://user:password@localhost:5433/clubhub_dev';

    expect(
      assertTestCleanupAuthorized,
    ).toThrow();
  });

  it('accepts the actual public test database', () => {
    expect(
      () =>
        assertTestDatabaseIdentity({
          databaseName: 'clubhub_test',

          schemaName: 'public',
        }),
    ).not.toThrow();
  });

  it('rejects an actual development database connection', () => {
    expect(
      () =>
        assertTestDatabaseIdentity({
          databaseName: 'clubhub_dev',

          schemaName: 'public',
        }),
    ).toThrow();
  });

  it('rejects an unexpected connected schema', () => {
    expect(
      () =>
        assertTestDatabaseIdentity({
          databaseName: 'clubhub_test',

          schemaName: 'private',
        }),
    ).toThrow();
  });

  it('accepts the reviewed table inventory', () => {
    expect(
      () =>
        assertExpectedTestTables(
          expectedTables,
        ),
    ).not.toThrow();
  });

  it('rejects an unexpected future application table', () => {
    expect(
      () =>
        assertExpectedTestTables([
          ...expectedTables,

          'UnexpectedFutureTable',
        ]),
    ).toThrow(
      'UnexpectedFutureTable',
    );
  });

  it('rejects a missing application table', () => {
    expect(
      () =>
        assertExpectedTestTables(
          expectedTables.filter(
            table =>
              table !== 'Account',
          ),
        ),
    ).toThrow();
  });

  it('rejects missing Prisma migration history', () => {
    expect(
      () =>
        assertExpectedTestTables(
          TEST_APPLICATION_TABLES,
        ),
    ).toThrow();
  });

  it('preserves the Prisma migration table', () => {
    expect(
      buildTestCleanupSql(),
    ).not.toContain(
      '_prisma_migrations',
    );
  });

  it('never uses cascading cleanup', () => {
    const sql =
      buildTestCleanupSql();

    expect(sql).not.toContain(
      'CASCADE',
    );

    expect(sql).toContain(
      'RESTRICT',
    );
  });

  it('never disables database triggers', () => {
    const sql =
      buildTestCleanupSql();

    expect(sql).not.toContain(
      'DISABLE TRIGGER',
    );

    expect(sql).not.toContain(
      'session_replication_role',
    );
  });
it('includes all 56 reviewed application tables', () => {
  expect(TEST_APPLICATION_TABLES).toHaveLength(56);
    expect(TEST_APPLICATION_TABLES).toContain('StudentCvDraft');
    for (const table of [
      'Announcement',
      'AnnouncementFacultyTarget',
      'AnnouncementMajorTarget',
      'ClubGroupConversation',
'ClubGroupMessage',
'ClubGroupReadState',
'StaffConversation',
'StaffConversationParticipant',
'StaffMessage',
    ]) expect(TEST_APPLICATION_TABLES).toContain(table);
    expect(TEST_APPLICATION_TABLES).not.toContain('AnnouncementRoleTarget');
    expect(TEST_APPLICATION_TABLES).toContain('ClubConversation');
    expect(TEST_APPLICATION_TABLES).toContain('ClubConversationReadState');
    expect(TEST_APPLICATION_TABLES).toContain('ClubMessage');
    expect(TEST_APPLICATION_TABLES).toContain('Attendance');
    expect(TEST_APPLICATION_TABLES).toContain('Certificate');
    expect(TEST_APPLICATION_TABLES).toContain('ReminderActivation');

    const sql =
      buildTestCleanupSql();

    for (
      const table of TEST_APPLICATION_TABLES
    ) {
      expect(sql).toContain(
        `"public"."${table}"`,
      );
    }
  });

  it('does not delete the database or schema', () => {
    const sql =
      buildTestCleanupSql();

    expect(sql).not.toContain(
      'DROP DATABASE',
    );

    expect(sql).not.toContain(
      'DROP SCHEMA',
    );
  });
});
