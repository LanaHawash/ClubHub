import { randomUUID } from 'node:crypto';
import { ValidationPipe, type INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { AppModule } from '../../src/app.module';
import { MessagesService } from '../../src/modules/messages/messages.service';
import { MessagingSide } from '../../src/modules/messages/dto/messages.dto';
import { ClubAdminAssignmentsService } from '../../src/modules/clubs/club-admin-assignments.service';
import { PrismaService } from '../../src/shared/prisma/prisma.service';
import { createClub, createStudents } from './notification-fixtures';
import {
  assertConnectedTestDatabase,
  assertSafeTestDatabaseUrl,
} from './test-database-safety';
import {
  trackTestDatabaseResource,
  closeTestDatabaseResource,
} from './test-database-resource';

export const student = { side: MessagingSide.STUDENT };
export const message = (
  body = 'hello',
  clientMessageId: string = randomUUID(),
) => ({ ...student, body, clientMessageId });
export function messagingSuite(configure?: (app: INestApplication) => void) {
  jest.setTimeout(60000);
  let app: INestApplication;
  beforeAll(async () => {
    assertSafeTestDatabaseUrl();
    const mod = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = trackTestDatabaseResource(mod.createNestApplication(), (a) =>
      a.close(),
    );
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await assertConnectedTestDatabase(app.get(PrismaService));
    configure?.(app);
    await app.init();
  });
  afterAll(async () => {
    if (app) await closeTestDatabaseResource(app);
  });
  afterEach(() => jest.restoreAllMocks());
  return async () => {
    const db = app.get(PrismaService),
      service = app.get(MessagesService),
      admins = app.get(ClubAdminAssignmentsService);
    const {
      accounts: [owner, other, admin, second],
    } = await createStudents(db, 4);
    const staff = (role: 'DEANSHIP' | 'SUPERVISOR') =>
      db.account.create({
        data: {
          role,
          email: randomUUID() + '@example.test',
          passwordHash: 'fixture',
        },
      });
    const dean = await staff('DEANSHIP');
    const club = await createClub(db, randomUUID()),
      scope = { side: MessagingSide.CLUB, clubId: club.id };
    const create = (account: string = owner.id, id = club.id) =>
      service.createConversation(account, id);
    const sign = (sub: string, role = 'STUDENT') =>
      new JwtService().sign(
        { sub, role, purpose: 'access' },
        {
          secret: app
            .get(ConfigService)
            .getOrThrow<string>('JWT_ACCESS_SECRET'),
          expiresIn: '10m',
        },
      );
    async function assign(
      person = admin,
      position: 'PRESIDENT' | 'SECOND_ADMIN' = 'PRESIDENT',
    ) {
      const common = { clubId: club.id, studentId: person.universityStudentId };
      const startDate = new Date(Date.now() - 7 * 86400000);
      const membership = await db.membership.create({
        data: {
          ...common,
          activatedAt: startDate,
          expiresAt: new Date(Date.now() + 360 * 86400000),
        },
      });
      const seat = await db.boardAppointment.create({
        data: {
          ...common,
          position,
          startDate,
          endDate: new Date(Date.now() + 100 * 86400000),
        },
      });
      await admins.assignAdmin(
        club.id,
        { position, boardAppointmentId: seat.id },
        dean.id,
      );
      const assignment = await db.clubAdminAssignment.findFirstOrThrow({
        where: { clubId: club.id, accountId: person.id, revokedAt: null },
      });
      return {
        membership,
        seat,
        assignment,
        revoke: () => admins.revokeAdmin(club.id, assignment.id, dean.id),
      };
    }
    const send = (id: string, body = 'hello') =>
      service.sendMessage(owner.id, id, message(body));
    const reply = (id: string, body = 'reply', account = admin.id) =>
      service.sendMessage(account, id, { ...message(body), ...scope });
    return {
      app,
      service,
      db,
      club,
      owner,
      other,
      admin,
      second,
      dean,
      staff,
      scope,
      create,
      assign,
      sign,
      send,
      reply,
      admins,
    };
  };
}
