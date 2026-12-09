import { Client } from 'pg';

import {
  beginTestDatabaseIsolation,
  TEST_APPLICATION_TABLES,
} from './test-database-isolation';

import type {
  TestDatabaseIsolationSession,
} from './test-database-isolation';

import {
  assertSafeTestDatabaseUrl,
} from './test-database-safety';

describe('PostgreSQL test database isolation runtime', () => {
  let client: Client;

  let session:
    TestDatabaseIsolationSession | undefined;

  let originalMigrationCount: number;

  let originalTriggerCount: number;

  let originalConstraintCount: number;

  async function count(
    sql: string,
  ): Promise<number> {
    const result =
      await client.query<{
        count: string;
      }>(sql);

    return Number(
      result.rows[0].count,
    );
  }

  async function countMigrations():
    Promise<number> {
    return count(`
      SELECT COUNT(*)
      FROM public."_prisma_migrations"
      WHERE finished_at IS NOT NULL
      AND rolled_back_at IS NULL
    `);
  }

  async function countTriggers():
    Promise<number> {
    return count(`
      SELECT COUNT(*)
      FROM pg_trigger t
      JOIN pg_class c
        ON c.oid = t.tgrelid
      JOIN pg_namespace n
        ON n.oid = c.relnamespace
      WHERE n.nspname = 'public'
      AND NOT t.tgisinternal
    `);
  }

  async function countConstraints():
    Promise<number> {
    return count(`
      SELECT COUNT(*)
      FROM pg_constraint c
      JOIN pg_namespace n
        ON n.oid = c.connamespace
      WHERE n.nspname = 'public'
    `);
  }

  async function assertTablesEmpty():
    Promise<void> {
    for (
      const table of TEST_APPLICATION_TABLES
    ) {
      const rowCount =
        await count(`
          SELECT COUNT(*)
          FROM "public"."${table}"
        `);

      expect({
        table,
        rowCount,
      }).toEqual({
        table,
        rowCount: 0,
      });
    }
  }

  beforeAll(async () => {
    const target =
      assertSafeTestDatabaseUrl();

    if (
      process.env.CLUBHUB_TEST_ALLOW_RESET !==
      '1'
    ) {
      throw new Error(
        'Runtime isolation tests require explicit cleanup authorization.',
      );
    }

    client = new Client({
      connectionString:
        target.toString(),

      connectionTimeoutMillis:
        1500,
    });

    await client.connect();

    const identity =
      await client.query<{
        databaseName: string;
        schemaName: string;
      }>(`
        SELECT
          current_database() AS "databaseName",
          current_schema() AS "schemaName"
      `);

    expect(
      identity.rows,
    ).toEqual([
      {
        databaseName: 'clubhub_test',

        schemaName: 'public',
      },
    ]);

    originalMigrationCount =
      await countMigrations();

    originalTriggerCount =
      await countTriggers();

    originalConstraintCount =
      await countConstraints();

    expect(
      originalMigrationCount,
    ).toBeGreaterThan(0);
  });

  afterAll(async () => {
    try {
      if (session) {
        await session.close();

        session = undefined;
      }
    } finally {
      if (client) {
        await client.end();
      }
    }
  });

  it('cleans application fixtures while preserving the migrated schema', async () => {
    session =
      await beginTestDatabaseIsolation();

    await assertTablesEmpty();

    expect(
      await countMigrations(),
    ).toBe(
      originalMigrationCount,
    );

    expect(
      await countTriggers(),
    ).toBe(
      originalTriggerCount,
    );

    expect(
      await countConstraints(),
    ).toBe(
      originalConstraintCount,
    );

    await session.close();

    session = undefined;
  });

  it('rejects a competing isolation session', async () => {
    session =
      await beginTestDatabaseIsolation();

    try {
      await expect(
        beginTestDatabaseIsolation(),
      ).rejects.toThrow(
        'Another integration suite',
      );
    } finally {
      await session.close();

      session = undefined;
    }
  });

  it('releases its advisory lock after cleanup', async () => {
    session =
      await beginTestDatabaseIsolation();

    await session.close();

    session = undefined;

    const result =
      await client.query<{
        acquired: boolean;
      }>(`
        SELECT pg_try_advisory_lock(
          9140,
          1
        ) AS acquired
      `);

    try {
      expect(
        result.rows[0].acquired,
      ).toBe(true);
    } finally {
      if (
        result.rows[0].acquired
      ) {
        await client.query(`
          SELECT pg_advisory_unlock(
            9140,
            1
          )
        `);
      }
    }
  });

  it('supports repeated isolated sessions without changing database structure', async () => {
    for (
      let iteration = 0;
      iteration < 2;
      iteration++
    ) {
      session =
        await beginTestDatabaseIsolation();

      await assertTablesEmpty();

      await session.close();

      session = undefined;
    }

    expect(
      await countMigrations(),
    ).toBe(
      originalMigrationCount,
    );

    expect(
      await countTriggers(),
    ).toBe(
      originalTriggerCount,
    );

    expect(
      await countConstraints(),
    ).toBe(
      originalConstraintCount,
    );
  });
});