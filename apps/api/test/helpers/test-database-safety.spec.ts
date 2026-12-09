import {
  assertSafeTestDatabaseUrl,
} from './test-database-safety';

describe('Integration test database safety', () => {
  it.each([
    'postgresql://user:password@localhost:5433/clubhub_test',

    'postgres://user:password@127.0.0.1:5433/clubhub_test',

    'postgresql://user:password@localhost:5433/clubhub_test?schema=public',
  ])(
    'accepts an explicitly configured local test database',
    databaseUrl => {
      expect(
        assertSafeTestDatabaseUrl(
          databaseUrl,
        ).pathname,
      ).toBe('/clubhub_test');
    },
  );

  it.each([
    '',

    'not-a-database-url',

    'postgresql://user:password@localhost:5433/clubhub_dev',

    'postgresql://user:password@localhost:5433/postgres',

    'postgresql://user:password@localhost:5432/clubhub_test',

    'postgresql://user:password@localhost/clubhub_test',

    'postgresql://user:password@remote.example.com:5433/clubhub_test',

    'postgresql://user:password@localhost:5433/clubhub_test_backup',

    'postgresql://user:password@localhost:5433/clubhub_test?schema=private',

    'postgresql://user:password@localhost:5433/clubhub_test?host=remote.example.com',

    'postgresql://user:password@localhost:5433/clubhub_test?port=5432',

    'postgresql://user:password@localhost:5433/clubhub_test?dbname=clubhub_dev',

    'postgresql://user:password@localhost:5433/clubhub_test?options=unsafe',

    'https://localhost:5433/clubhub_test',
  ])(
    'rejects an unsafe database configuration',
    databaseUrl => {
      expect(
        () =>
          assertSafeTestDatabaseUrl(
            databaseUrl,
          ),
      ).toThrow();
    },
  );
});