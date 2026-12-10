import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, rmdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { Client } from 'pg';
import {
  assertTestCleanupAuthorized,
  assertTestDatabaseIdentity,
  beginTestDatabaseIsolation,
} from './test-database-isolation';
import { assertSafeTestDatabaseUrl } from './test-database-safety';

const run = promisify(execFile);
const root = resolve(__dirname, '../..');
const fixtureSource = `
const { appendFileSync } = require('node:fs');
const { Client } = require(${JSON.stringify(require.resolve('pg'))});
const mark = message => appendFileSync(process.env.CLUBHUB_LIFECYCLE_MARKER, message + '\\n');
mark('module');
describe('nested fixture writer', () => {
  beforeAll(async () => {
    const client = new Client({ connectionString: process.env.DATABASE_URL });
    globalThis.testDatabaseResources.set(client, async () => {
      const { rows } = await client.query('SELECT count(*)::int AS n FROM "Faculty" WHERE name=$1', ['Isolation process fixture']);
      await client.end();
      expect(rows[0].n).toBe(1);
      mark('disconnect');
      if (process.env.CLUBHUB_LIFECYCLE_MODE === 'close-fail') throw Error('fixture shutdown failed');
    });
    await client.connect();
    const { rows } = await client.query('SELECT pg_try_advisory_lock(9140, 1) AS acquired');
    expect(rows[0].acquired).toBe(false);
    await client.query('INSERT INTO "Faculty" (id, name, "updatedAt") VALUES (gen_random_uuid(), $1, now())', ['Isolation process fixture']);
    mark('nested-write');
    if (process.env.CLUBHUB_LIFECYCLE_MODE === 'setup-fail') throw Error('fixture setup failed');
  });
  it('runs the business test', () => {
    mark('body');
    expect(process.env.CLUBHUB_LIFECYCLE_MODE).not.toBe('body-fail');
  });
});
`;

describe('Jest process database isolation lifecycle', () => {
  let db: Client;
  let dir: string;
  let fixturePath: string;
  let markerPath: string;

  beforeAll(async () => {
    assertTestCleanupAuthorized();
    db = new Client({ connectionString: assertSafeTestDatabaseUrl().href });
    await db.connect();
    const { rows } = await db.query(
      'SELECT current_database() AS "databaseName", current_schema() AS "schemaName"',
    );
    assertTestDatabaseIdentity(rows[0]);
    dir = await mkdtemp(join(tmpdir(), 'clubhub-isolation-'));
    fixturePath = join(dir, 'writer.integration.spec.ts');
    await writeFile(fixturePath, fixtureSource);
  });

  beforeEach(async () => {
    markerPath = join(
      dir,
      expect.getState().currentTestName!.replace(/\W/g, '_'),
    );
  });

  afterAll(async () => {
    try {
      await db?.end();
    } finally {
      if (dir) {
        await Promise.all(
          [fixturePath, ...markerPaths].map((path) =>
            rm(path, { force: true }),
          ),
        );
        await rmdir(dir);
      }
    }
  });

  const markerPaths: string[] = [];
  async function child(mode: string, authorized = true) {
    markerPaths.push(markerPath);
    const config = {
      rootDir: root,
      roots: [dir],
      testRegex: '\\.integration\\.spec\\.ts$',
      testEnvironment: join(root, 'test/helpers/test-database-environment.ts'),
      transform: { '^.+\\.ts$': 'ts-jest' },
    };
    try {
      const { stdout, stderr } = await run(
        process.execPath,
        [
          require.resolve('jest/bin/jest'),
          '--runInBand',
          '--config',
          JSON.stringify(config),
          '--runTestsByPath',
          fixturePath,
        ],
        {
          cwd: root,
          env: {
            ...process.env,
            CLUBHUB_TEST_ALLOW_RESET: authorized ? '1' : '',
            CLUBHUB_LIFECYCLE_MODE: mode,
            CLUBHUB_LIFECYCLE_MARKER: markerPath,
          },
          timeout: 15000,
        },
      );
      return { code: 0, output: stdout + stderr };
    } catch (error) {
      const failure = error as {
        code?: number;
        stdout?: string;
        stderr?: string;
      };
      if (typeof failure.code !== 'number') throw error;
      return { code: failure.code, output: failure.stdout + failure.stderr! };
    }
  }

  async function fixtureCount() {
    const { rows } = await db.query(
      'SELECT count(*)::int AS n FROM "Faculty" WHERE name=$1',
      ['Isolation process fixture'],
    );
    return rows[0].n;
  }

  it('refuses a competing process before loading its fixture writer', async () => {
    const { rows } = await db.query(
      'SELECT pg_try_advisory_lock(9140, 1) AS acquired',
    );
    expect(rows[0].acquired).toBe(true);
    try {
      const result = await child('ok');
      expect(result.code).toBe(1);
      expect(result.output).toContain('Concurrent suite cleanup refused');
      expect(existsSync(markerPath)).toBe(false);
      expect(await fixtureCount()).toBe(0);
    } finally {
      await db.query('SELECT pg_advisory_unlock(9140, 1)');
    }
  });

  it('blocks nested fixture writes when initialization lacks reset authorization', async () => {
    const result = await child('ok', false);
    expect(result.code).toBe(1);
    expect(result.output).toContain('CLUBHUB_TEST_ALLOW_RESET=1');
    expect(existsSync(markerPath)).toBe(false);
    expect(await fixtureCount()).toBe(0);
  });

  it('releases its advisory lock when initialization fails after acquisition', async () => {
    await db.query('BEGIN');
    try {
      await db.query('LOCK TABLE "Faculty" IN ACCESS SHARE MODE');
      const result = await child('ok');
      expect(result.code).toBe(1);
      expect(result.output).toContain('lock timeout');
      expect(existsSync(markerPath)).toBe(false);
      const { rows } = await db.query(
        'SELECT pg_try_advisory_xact_lock(9140, 1) AS acquired',
      );
      expect(rows[0].acquired).toBe(true);
    } finally {
      await db.query('ROLLBACK');
    }
  });

  it.each(['ok', 'body-fail', 'setup-fail', 'ok-again'])(
    'cleans after a subprocess in mode %s',
    async (mode) => {
      const result = await child(mode);
      expect(result.code).toBe(mode.endsWith('-fail') ? 1 : 0);
      const markers = (await readFile(markerPath, 'utf8')).trim().split('\n');
      expect(markers).toEqual([
        'module',
        'nested-write',
        ...(mode === 'setup-fail' ? [] : ['body']),
        'disconnect',
      ]);
      expect(await fixtureCount()).toBe(0);
    },
  );

  it('reports failed shutdown and preserves fixtures for inspection', async () => {
    try {
      const result = await child('close-fail');
      expect(result.code).toBe(1);
      expect(result.output).toContain('Database test teardown failed');
      expect(result.output).toContain('fixture shutdown failed');
      expect(await fixtureCount()).toBe(1);
    } finally {
      const session = await beginTestDatabaseIsolation();
      await session.close();
    }
  });
});
