import { randomUUID } from 'node:crypto';
import { Test, type TestingModule } from '@nestjs/testing';
import { AppModule } from '../../src/app.module';
import { PrismaService } from '../../src/shared/prisma/prisma.service';
import { createClub, createStudents } from './notification-fixtures';
import {
  assertSafeTestDatabaseUrl,
  assertConnectedTestDatabase,
} from './test-database-safety';
import {
  trackTestDatabaseResource,
  closeTestDatabaseResource,
} from './test-database-resource';

export const hour = (offset: number) => new Date(Date.now() + offset * 3600000);
export function reminderSuite() {
  jest.setTimeout(60000);
  let module: TestingModule;
  let db: PrismaService;
  beforeAll(async () => {
    assertSafeTestDatabaseUrl();
    module = trackTestDatabaseResource(
      await Test.createTestingModule({ imports: [AppModule] }).compile(),
      (m) => m.close(),
    );
    db = module.get(PrismaService);
    await assertConnectedTestDatabase(db);
  });
  afterAll(async () => {
    if (module) await closeTestDatabaseResource(module);
  });
  return async () => {
    const clubId = (await createClub(db, randomUUID())).id;
    const {
      accounts: [student, admin],
    } = await createStudents(db, 2);
    const staff = await db.account.create({
      data: {
        email: randomUUID() + '@example.com',
        passwordHash: 'fixture',
        role: 'DEANSHIP',
      },
    });
    return { db, module, clubId, student, admin, staff };
  };
}
