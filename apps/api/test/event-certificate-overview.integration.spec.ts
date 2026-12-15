import * as lock from '../src/shared/events/event-lock';
import { INestApplication, ValidationPipe } from '@nestjs/common';

import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';

import request from 'supertest';
import { randomUUID } from 'node:crypto';

import { AppModule } from '../src/app.module';

import { ClubAdminAssignmentsService } from '../src/modules/clubs/club-admin-assignments.service';

import { PrismaService } from '../src/shared/prisma/prisma.service';

import { getLocalBoardDate } from '../src/shared/membership/board-term';

import { trackTestDatabaseResource } from './helpers/test-database-resource';

import { assertSafeTestDatabaseUrl } from './helpers/test-database-safety';

describe('Scoped event certificate overview', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  let studentToken: string;
  let deanshipToken: string;

  let partnerSupervisor: string, outsideSupervisor: string;

  async function createEffectiveAdmin(clubId: string, deanshipId: string) {
    const suffix = randomUUID().slice(0, 8);
    const now = Date.now();
    const day = 86_400_000;

    const faculty = await prisma.faculty.create({
      data: {
        name: `S10 Admin Faculty ${suffix}`,
      },
    });

    const major = await prisma.major.create({
      data: {
        name: `S10 Admin Major ${suffix}`,
        facultyId: faculty.id,
      },
    });

    const email = `s10-admin-${suffix}@example.com`;

    const student = await prisma.universityStudent.create({
      data: {
        email,
        universityId: `S10A${suffix}`,
        fullName: 'Sprint 10 Test Administrator',
        majorId: major.id,
      },
    });

    const account = await prisma.account.create({
      data: {
        email,
        role: 'STUDENT',
        status: 'ACTIVE',
        passwordHash: 'integration-test-only',
        universityStudentId: student.id,
      },
    });

    await prisma.membership.create({
      data: {
        clubId,
        studentId: student.id,
        activatedAt: new Date(now - 30 * day),
        expiresAt: new Date(now + 300 * day),
      },
    });

    const appointment = await prisma.boardAppointment.create({
      data: {
        clubId,
        studentId: student.id,
        position: 'Board Member',

        startDate: getLocalBoardDate(new Date(now - day)),

        endDate: getLocalBoardDate(new Date(now + 90 * day)),
      },
    });

    const adminService = app.get(ClubAdminAssignmentsService);

    await adminService.assignAdmin(
      clubId,
      {
        boardAppointmentId: appointment.id,
        position: 'SECOND_ADMIN',
      },
      deanshipId,
    );

    const token = await createAccessToken(account.id, 'STUDENT');

    return {
      account,
      student,
      appointment,
      token,
    };
  }

  async function createAccessToken(
    accountId: string,
    role: string,
  ): Promise<string> {
    const config = app.get(ConfigService);
    const jwt = new JwtService();

    return jwt.signAsync(
      {
        sub: accountId,
        role,
        purpose: 'access',
      },
      {
        secret: config.getOrThrow<string>('JWT_ACCESS_SECRET'),
        expiresIn: '30m',
      },
    );
  }

  beforeAll(async () => {
    assertSafeTestDatabaseUrl();
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = trackTestDatabaseResource(
      moduleRef.createNestApplication(),
      (application) => application.close(),
    );

    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );

    await app.init();
    await app.listen(0, '127.0.0.1');

    prisma = app.get(PrismaService);

    const dean = await staff('DEANSHIP');
    deanId = dean.id;
    deanshipToken = await createAccessToken(dean.id, dean.role);
    primary = await club();
    partner = await club();
    const unrelated = await club();
    admin = await createEffectiveAdmin(primary.id, deanId);
    collaborator = await createEffectiveAdmin(partner.id, deanId);
    outsider = await createEffectiveAdmin(unrelated.id, deanId);
    supervisorToken = await assignSupervisor(primary.id);
    partnerSupervisor = await assignSupervisor(partner.id);
    outsideSupervisor = await assignSupervisor(unrelated.id);
    {
      const email = randomUUID() + '@example.com';
      const row = await prisma.account.create({
        data: {
          role: 'STUDENT',
          email,
          status: 'ACTIVE',
          passwordHash: 'test-only',
          universityStudent: {
            create: {
              email,
              universityId: 'QB' + randomUUID().slice(0, 8),
              fullName: 'Overview attendee',
              majorId: admin.student.majorId,
            },
          },
        },
      });
      attendeeAccountId = row.id;
    }
    studentToken = await createAccessToken(attendeeAccountId, 'STUDENT');
  }, 30000);

  const staff = (role: 'SUPERVISOR' | 'DEANSHIP') =>
    prisma.account.create({
      data: {
        role,
        email: randomUUID() + '@example.com',
        status: 'ACTIVE',
        passwordHash: 'test-only',
      },
    });
  async function assignSupervisor(clubId: string) {
    const account = await staff('SUPERVISOR');
    const faculty = await prisma.faculty.create({
      data: { name: 'QA ' + randomUUID() },
    });
    const profile = await prisma.supervisorProfile.create({
      data: { accountId: account.id, facultyId: faculty.id, fullName: 'QA supervisor' },
    });
    await prisma.club.update({
      where: { id: clubId },
      data: { supervisorId: profile.id },
    });
    return createAccessToken(account.id, account.role);
  }

  const club = () =>
    prisma.club.create({
      data: {
        name: 'Batch ' + randomUUID(),
        classification: 'GENERAL',
        description: 'QA club',
        contactEmail: randomUUID() + '@example.com',
      },
    });
  let attendeeAccountId: string;
  type Admin = Awaited<ReturnType<typeof createEffectiveAdmin>>;
  let admin: Admin, collaborator: Admin, outsider: Admin;
  let primary: Awaited<ReturnType<typeof club>>, partner: typeof primary;
  let deanId: string, supervisorToken: string;

  const post = (id: string, path: string, token = admin.token) =>
    request(app.getHttpServer())
      .post('/events/' + id + '/' + path)
      .set('Authorization', 'Bearer ' + token);
  const issue = (id: string, token = admin.token) =>
    post(id, 'certificates', token);
  const mark = (id: string, registrationId: string, present = true) =>
    post(id, 'attendance/manual').send({ registrationId, present });
  const finalize = (id: string) => post(id, 'attendance/finalize').expect(200);
  const read = (id: string) =>
    prisma.event.findUniqueOrThrow({ where: { id } });
  const rows = (eventId: string) =>
    prisma.certificate.findMany({
      where: { registration: { eventId } },
      orderBy: { id: 'asc' },
    });
  async function empty(id: string) {
    expect(await rows(id)).toHaveLength(0);
    expect(await read(id)).toMatchObject({
      certificatesIssuedAt: null,
      certificatesIssuedByAccountId: null,
    });
  }
  async function fixture(clubId = primary.id) {
    const now = Date.now(),
      startsAt = new Date(now - 7200000),
      endsAt = new Date(now - 3600000);
    const event = await prisma.event.create({
      data: {
        clubId,
        createdByAccountId: deanId,
        status: 'PUBLISHED',
        publishedAt: new Date(now - 86400000),
        approvalRound: 1,
        title: 'Certificate QA',
        description: 'Integration',
        category: 'WORKSHOP',
        startsAt,
        endsAt,
        startDate: getLocalBoardDate(startsAt),
        endDate: getLocalBoardDate(endsAt),
        deliveryMode: 'ONLINE',
        meetingLink: 'https://example.com/private',
        location: 'Online',
        registrationOpen: true,
        registrationDeadlineAt: new Date(now - 10800000),
        capacity: 10,
        issuesCertificate: true,
        isFree: true,
        memberFee: '0.00',
        nonMemberFee: '0.00',
        revision: 2,
      },
    });
    const add = (accountId: string, organizer = false) =>
      prisma.eventRegistration.create({
        data: {
          eventId: event.id,
          accountId,
          status: 'CONFIRMED',
          generation: 2,
          registeredRevision: event.revision,
          registeredAt: new Date(now - 18000000),
          confirmedAt: new Date(now - 14400000),
          paymentStatus: 'NOT_REQUIRED',
          amountDue: '0.00',
          participationType: organizer ? 'ORGANIZER' : 'ATTENDEE',
          organizerClubIds: organizer ? [clubId] : [],
          quotedTier: organizer ? 'ORGANIZER' : 'NON_MEMBER',
          eligibilitySnapshot: { eligible: true },
        },
      });
    const attendee = await add(attendeeAccountId);
    return { event, id: event.id, attendee, add };
  }
  async function joint(id: string) {
    await prisma.eventClub.create({
      data: {
        eventId: id,
        clubId: partner.id,
        status: 'ACCEPTED',
        acceptedRevision: 2,
        invitedByAccountId: admin.account.id,
        respondedByAccountId: collaborator.account.id,
        respondedAt: new Date(),
      },
    });
  }
  async function ready() {
    const f = await fixture();
    await joint(f.id);
    const organizer = await f.add(admin.account.id, true);
    await mark(f.id, f.attendee.id).expect(200);
    await mark(f.id, organizer.id).expect(200);
    await finalize(f.id);
    return { ...f, organizer };
  }
  afterEach(() => {
    jest.restoreAllMocks();
  });

  const get = (path: string, token: string) =>
    request(app.getHttpServer()).get(path).set('Authorization', 'Bearer ' + token);
  const overview = (id: string, token = admin.token) =>
    get('/events/' + id + '/certificates', token);
  const view = (id: string, token = admin.token) =>
    overview(id, token).expect(200)
      .expect('Cache-Control', 'private, no-store')
      .expect('Pragma', 'no-cache');
  const roster = (id: string, token: string) =>
    get('/events/' + id + '/registrations', token);

  async function denied(id: string, token: string) {
    await roster(id, token).expect(403);
    await overview(id, token).expect(403);
    await issue(id, token).expect(403);
  }

  it('keeps the roster read scope and financial boundary separate from issuance', async () => {
    const { id } = await ready();
    const path = '/events/' + id + '/certificates';
    await request(app.getHttpServer()).get(path).expect(401);
    await request(app.getHttpServer()).post(path).expect(401);
    await overview('invalid').expect(400);
    await overview(randomUUID()).expect(404);

    for (const [token, access] of [
      [admin.token, 'PRIMARY_ADMIN'],
      [collaborator.token, 'COLLABORATOR_ADMIN'],
      [supervisorToken, 'SUPERVISOR'],
      [partnerSupervisor, 'SUPERVISOR'],
      [deanshipToken, 'DEANSHIP'],
    ]) {
      const primaryAccess = access === 'PRIMARY_ADMIN';
      const prior = (await roster(id, token).expect(200)).body;
      expect(prior).toMatchObject({ access, canViewFinancialDetails: primaryAccess });
      expect(prior.items).toHaveLength(2);
      for (const row of prior.items) {
        expect('amountDue' in row).toBe(primaryAccess);
        expect('currency' in row).toBe(primaryAccess);
      }
      expect((await view(id, token)).body).toMatchObject({
        access, state: 'FINALIZED', canIssue: primaryAccess,
        summary: { eligibleCount: 2, issuedCount: 0 }, items: [],
      });
      if (!primaryAccess) await issue(id, token).expect(403);
    }
    for (const token of [studentToken, outsider.token, outsideSupervisor]) {
      await denied(id, token);
    }
    await empty(id);
    const first = (await issue(id).expect(200)).body;
    expect(first).toMatchObject({ alreadyIssued: false, issuedCount: 2 });
    expect((await issue(id).expect(200)).body).toEqual({ ...first, alreadyIssued: true });
    for (const token of [collaborator.token, supervisorToken, partnerSupervisor, deanshipToken]) {
      const body = (await view(id, token)).body;
      expect(body).toMatchObject({ state: 'ISSUED', canIssue: false });
      expect(body.items).toHaveLength(2);
      await issue(id, token).expect(403);
    }
  });

  it.each(['pending', 'obsolete'])('excludes %s collaboration from both read scopes', async mode => {
    const { id } = await fixture();
    const accepted = mode === 'obsolete';
    await prisma.eventClub.create({
      data: {
        eventId: id, clubId: partner.id, invitedByAccountId: admin.account.id,
        status: accepted ? 'ACCEPTED' : 'PENDING',
        acceptedRevision: accepted ? 1 : null,
        respondedByAccountId: accepted ? collaborator.account.id : null,
        respondedAt: accepted ? new Date() : null,
      },
    });
    await finalize(id);
    await denied(id, collaborator.token);
    await denied(id, partnerSupervisor);
    await empty(id);
  });

  it.each(['revoked', 'expired'])('rechecks %s authority on GET and POST', async mode => {
    const c = await club();
    const actor = await createEffectiveAdmin(c.id, deanId);
    const { id } = await fixture(c.id);
    await post(id, 'attendance/finalize', actor.token).expect(200);
    expect((await view(id, actor.token)).body.canIssue).toBe(true);
    if (mode === 'revoked') {
      const result = await prisma.clubAdminAssignment.updateMany({
        where: { clubId: c.id, accountId: actor.account.id, revokedAt: null },
        data: { revokedAt: new Date(), revokedById: deanId },
      });
      expect(result.count).toBe(1);
    } else {
      await prisma.boardAppointment.update({
        where: { id: actor.appointment.id },
        data: {
          startDate: getLocalBoardDate(new Date(Date.now() - 10 * 86400000)),
          endDate: getLocalBoardDate(new Date(Date.now() - 86400000)),
        },
      });
    }
    await denied(id, actor.token);
    await empty(id);
  });

  it('requires conclusion and finalization, then uses frozen eligibility despite live status drift', async () => {
    const { id, event, attendee } = await fixture();
    const time = jest.spyOn(lock, 'getEventTransactionTime')
      .mockResolvedValue(new Date(event.endsAt!.getTime() - 1));
    await mark(id, attendee.id).expect(200);
    const open = {
      state: 'NOT_FINALIZED', canIssue: false, attendanceFinalizedAt: null,
      certificatesIssuedAt: null, summary: { eligibleCount: null, issuedCount: 0 }, items: [],
    };
    expect((await view(id)).body).toMatchObject({ ...open, concluded: false });
    await issue(id).expect(409);
    time.mockResolvedValue(event.endsAt!);
    expect((await view(id)).body).toMatchObject({ ...open, concluded: true });
    await issue(id).expect(409);
    await finalize(id);
    // Direct defensive fixture: no registration lifecycle change is requested from the API.
    await prisma.eventRegistration.update({
      where: { id: attendee.id }, data: { status: 'CANCELLED' },
    });
    expect((await view(id)).body).toMatchObject({
      state: 'FINALIZED', concluded: true, canIssue: true,
      attendanceFinalizedAt: event.endsAt!.toISOString(),
      summary: { eligibleCount: 1, issuedCount: 0 }, items: [],
    });
    await issue(id).expect(200);
    expect((await view(id)).body).toMatchObject({
      state: 'ISSUED', canIssue: false, summary: { eligibleCount: 1, issuedCount: 1 },
    });
  });

  it('distinguishes unissued and completed empty batches with the existing start fallback', async () => {
    const { id, event } = await fixture();
    await prisma.event.update({ where: { id }, data: { endsAt: null, endDate: null } });
    jest.spyOn(lock, 'getEventTransactionTime').mockResolvedValue(event.startsAt!);
    await finalize(id);
    const counts = { eligibleCount: 0, issuedCount: 0 };
    expect((await view(id)).body).toMatchObject({
      state: 'FINALIZED', concluded: true, canIssue: true, summary: counts,
      certificatesIssuedAt: null, items: [],
    });
    const batch = (await issue(id).expect(200)).body;
    expect((await view(id)).body).toMatchObject({
      state: 'ISSUED', canIssue: false, summary: counts,
      certificatesIssuedAt: batch.issuedAt, items: [],
      pagination: { total: 0, totalPages: 0 },
    });
  });

  it.each([
    { issuesCertificate: false },
    { status: 'CANCELLED' as const, cancelledAt: new Date() },
    { legacyHistorical: true },
    { registrationOpen: false },
  ])('reports non-applicable state for %j', async data => {
    const { id } = await fixture();
    await prisma.event.update({ where: { id }, data });
    expect((await view(id)).body).toMatchObject({
      state: 'NOT_APPLICABLE', canIssue: false,
      summary: { eligibleCount: null, issuedCount: 0 }, items: [],
    });
    await issue(id).expect(409);
    await empty(id);
  });

  it('scopes tied pages to the event and projects only immutable recipient summaries', async () => {
    const f = await ready();
    const second = await ready();
    await issue(f.id).expect(200);
    await issue(second.id).expect(200);
    const batch = await rows(f.id);
    expect(batch).toHaveLength(2);
    expect(batch[0].issuedAt).toEqual(batch[1].issuedAt);
    const saved = await read(f.id);
    // Test-only historical changes and sensitive extra fields must not enter the projection.
    await prisma.universityStudent.update({
      where: { id: admin.student.id }, data: { fullName: 'Renamed ' + randomUUID() },
    });
    const marker = randomUUID();
    const source = JSON.parse(JSON.stringify(batch[0].snapshot));
    await prisma.certificate.update({
      where: { id: batch[0].id },
      data: { snapshot: {
        ...source, tokenDigest: marker, shortCode: marker, opaqueToken: marker,
        payment: marker, meetingLink: marker,
      } },
    });
    // rows() orders by ID ascending. All certificates in this batch share one timestamp.
    const expected = [...batch].reverse().map(c => {
      const s = JSON.parse(JSON.stringify(c.snapshot));
      return {
        id: c.id, certificateNumber: c.certificateNumber, recipientName: s.recipient.name,
        participationType: s.participation.type, issuedAt: c.issuedAt.toISOString(),
      };
    });
    expect(expected.map(item => item.participationType).sort()).toEqual(['ATTENDEE', 'ORGANIZER']);
    for (const token of [admin.token, collaborator.token, supervisorToken, deanshipToken]) {
      const response = await view(f.id, token);
      expect(response.text).not.toContain(marker);
      expect(response.body).toEqual({
        eventId: f.id, eventTitle: saved.title, access: expect.any(String),
        state: 'ISSUED', concluded: true, canIssue: false,
        attendanceFinalizedAt: saved.attendanceFinalizedAt!.toISOString(),
        certificatesIssuedAt: saved.certificatesIssuedAt!.toISOString(),
        summary: { eligibleCount: 2, issuedCount: 2 }, items: expected,
        pagination: { page: 1, limit: 20, total: 2, totalPages: 1 },
      });
    }
    for (const page of [1, 2, 3, 1]) {
      const result = await overview(f.id).query({ page, limit: 1 }).expect(200);
      expect(result.body).toMatchObject({
        items: expected.slice(page - 1, page),
        summary: { eligibleCount: 2, issuedCount: 2 },
        pagination: { page, limit: 1, total: 2, totalPages: 2 },
      });
    }
    const own = batch.find(c => c.registrationId === f.attendee.id)!;
    const foreign = batch.find(c => c.registrationId === f.organizer.id)!;
    await get('/certificates/' + own.id, studentToken).expect(200);
    await get('/certificates/' + foreign.id, studentToken).expect(404);
    await get('/certificates/' + own.id, admin.token).expect(404);
    await get('/students/me/certificates', supervisorToken).expect(403);
  });

  it('rejects invalid pagination and unsafe offsets', async () => {
    const { id } = await fixture();
    for (const query of [
      { page: 0 }, { page: -1 }, { page: 1.5 }, { page: 'abc' },
      { limit: 0 }, { limit: -2 }, { limit: 2.5 }, { limit: 101 },
      { page: 2147483649, limit: 1 }, { page: '9007199254740992' },
    ]) {
      await overview(id).query(query).expect(400);
    }
  });

  it.each([
    'recipient.studentId', 'recipient.accountId', 'certificateNumber', 'event.id',
    'participation.registrationId', 'participation.generation', 'attendance.id',
  ])('rejects a contradictory %s without exposing recipient data', async field => {
    const { id, attendee } = await ready();
    await issue(id).expect(200);
    const c = (await rows(id)).find(row => row.registrationId === attendee.id)!;
    const snapshot = JSON.parse(JSON.stringify(c.snapshot));
    const marker = randomUUID();
    snapshot.recipient.name = marker;
    const [section, key] = field.split('.');
    if (field === 'recipient.studentId') snapshot.recipient.studentId = admin.student.id;
    else if (field === 'recipient.accountId') snapshot.recipient.accountId = admin.account.id;
    else if (field === 'participation.generation') snapshot.participation.generation++;
    else if (key) snapshot[section][key] = randomUUID();
    else snapshot[section] = randomUUID();
    await prisma.certificate.update({ where: { id: c.id }, data: { snapshot } });
    const result = await overview(id).expect(409);
    expect(result.body.code).toBe('CERTIFICATE_SNAPSHOT_INVALID');
    expect(result.text).not.toContain(marker);
    expect(result.text).not.toContain(c.certificateNumber);
    expect(result.body).not.toHaveProperty('items');
  });

  it('does not advertise issuance when POST rejects existing rows without a batch marker', async () => {
    const { id } = await ready();
    await issue(id).expect(200);
    const batch = await rows(id);
    // Defensive fixture matching the original batch suite's orphaned-row test.
    await prisma.event.update({
      where: { id },
      data: { certificatesIssuedAt: null, certificatesIssuedByAccountId: null },
    });
    const result = await overview(id);
    expect((await issue(id).expect(409)).body.code).toBe('CERTIFICATE_BATCH_INCONSISTENT');
    expect(await rows(id)).toEqual(batch);
    // Either a safe conflict or a disabled action preserves the permission invariant.
    if (result.status === 409) {
      expect(result.body).not.toHaveProperty('items');
    } else {
      expect(result.status).toBe(200);
      expect(result.body.canIssue).toBe(false);
    }
  });
});
