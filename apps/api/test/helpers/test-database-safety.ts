import type {
  PrismaService,
} from '../../src/shared/prisma/prisma.service';

const ALLOWED_DATABASE_NAME =
  'clubhub_test';

const ALLOWED_DATABASE_HOSTS =
  new Set([
    'localhost',
    '127.0.0.1',
  ]);

const ALLOWED_DATABASE_PORT =
  '5433';

/**
 * Validate the explicitly configured integration
 * test database before opening a connection.
 *
 * Never fall back to the application's
 * development database configuration.
 */
export function assertSafeTestDatabaseUrl(
  databaseUrl: string | undefined =
    process.env.DATABASE_URL,
): URL {
  if (!databaseUrl) {
    throw new Error(
      'DATABASE_URL must be explicitly configured for integration tests.',
    );
  }

  let target: URL;

  try {
    target = new URL(databaseUrl);
  } catch {
    throw new Error(
      'Invalid integration test database URL.',
    );
  }

  if (
    ![
      'postgres:',
      'postgresql:',
    ].includes(target.protocol) ||

    !ALLOWED_DATABASE_HOSTS.has(
      target.hostname,
    ) ||

    target.port !==
      ALLOWED_DATABASE_PORT ||

    target.pathname !==
      `/${ALLOWED_DATABASE_NAME}`
  ) {
    throw new Error(
      'Unsafe database target. Integration tests require localhost:5433/clubhub_test.',
    );
  }

  /*
   * Reject connection parameters capable of
   * overriding the validated connection target
   * or selecting another database schema.
   */
  for (
    const key of target.searchParams.keys()
  ) {
    const normalizedKey =
      key.toLowerCase();

    if (
      [
        'host',
        'hostaddr',
        'port',
        'dbname',
        'database',
        'options',
      ].includes(normalizedKey)
    ) {
      throw new Error(
        'Unsafe integration test database connection parameter.',
      );
    }

    if (
      normalizedKey === 'schema' &&

      target.searchParams.get(key) !==
        'public'
    ) {
      throw new Error(
        'Integration tests require the public database schema.',
      );
    }
  }

  return target;
}

/**
 * Validate the actual connected PostgreSQL
 * database independently of the URL.
 */
export async function assertConnectedTestDatabase(
  prisma: PrismaService,
): Promise<void> {
  assertSafeTestDatabaseUrl();

  const rows =
    await prisma.$queryRaw<
      Array<{
        databaseName: string;
        schemaName: string;
      }>
    >`
      SELECT
        current_database() AS "databaseName",
        current_schema() AS "schemaName"
    `;

  const identity = rows[0];

  if (
    rows.length !== 1 ||

    !identity ||

    identity.databaseName !==
      ALLOWED_DATABASE_NAME ||

    identity.schemaName !== 'public'
  ) {
    throw new Error(
      'Unsafe connected database. Test operations have been refused.',
    );
  }
}