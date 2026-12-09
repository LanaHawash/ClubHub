import {
  beforeAll,
  expect,
} from '@jest/globals';

import {
  assertSafeTestDatabaseUrl,
} from './test-database-safety';

import {
  assertTestCleanupAuthorized,
  beginTestDatabaseIsolation,
} from './test-database-isolation';

import type {
  TestDatabaseIsolationSession,
} from './test-database-isolation';

const testPath =
  expect.getState().testPath ?? '';

const requiresDatabaseIsolation =
  testPath.endsWith(
    '.integration.spec.ts',
  ) ||
  testPath.endsWith(
    '.e2e-spec.ts',
  );

let session:
  TestDatabaseIsolationSession | undefined;

if (requiresDatabaseIsolation) {
  assertSafeTestDatabaseUrl();

  assertTestCleanupAuthorized();

  beforeAll(async () => {
    session =
      await beginTestDatabaseIsolation();
  });
}

/**
 * Called explicitly after the existing suite
 * has closed its application and Prisma
 * connections.
 */
export async function finishTestDatabaseIsolation():
  Promise<void> {
  if (!session) {
    return;
  }

  const activeSession = session;

  session = undefined;

  await activeSession.close();
}