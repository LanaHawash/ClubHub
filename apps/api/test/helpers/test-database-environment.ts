import { TestEnvironment } from 'jest-environment-node';
import type {
  EnvironmentContext,
  JestEnvironmentConfig,
} from '@jest/environment';
import {
  beginTestDatabaseIsolation,
  type TestDatabaseIsolationSession,
} from './test-database-isolation';
import type {} from './test-database-resource';

export default class TestDatabaseEnvironment extends TestEnvironment {
  private readonly needsIsolation: boolean;
  private session?: TestDatabaseIsolationSession;

  constructor(config: JestEnvironmentConfig, context: EnvironmentContext) {
    super(config, context);
    this.needsIsolation = /(?:\.integration\.spec\.ts|\.e2e-spec\.ts)$/.test(
      context.testPath,
    );
  }

  async setup(): Promise<void> {
    await super.setup();
    if (this.needsIsolation) {
      this.global.testDatabaseResources = new Map();
      this.session = await beginTestDatabaseIsolation();
    }
  }

  async teardown(): Promise<void> {
    const errors: unknown[] = [];
    try {
      const resources = this.global.testDatabaseResources;
      if (resources) {
        for (const close of [...resources.values()].reverse()) {
          try {
            await close();
          } catch (error) {
            errors.push(error);
          }
        }
        resources.clear();
      }
      try {
        await this.session?.close({ preserveFixtures: errors.length > 0 });
      } catch (error) {
        errors.push(error);
      }
    } finally {
      await super.teardown();
    }
    if (errors.length) {
      throw new Error(
        `Database test teardown failed: ${errors.map((error) => String(error)).join('; ')}`,
        { cause: new AggregateError(errors) },
      );
    }
  }
}
