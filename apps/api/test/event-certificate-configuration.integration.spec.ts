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

import {
  Prisma,
  EventRegistrationStatus,
} from '../src/generated/prisma/client';
import { customCertificate } from './helpers/custom-certificate';
import { generateEventInvitationCredentials } from '../src/shared/events/event-invitation-credentials';
import {
  digestEventInvitationShortCode,
  protectEventInvitationCredentials,
} from '../src/shared/events/event-invitation-protection';
import { isDeepStrictEqual } from 'node:util';
import { assertSafeTestDatabaseUrl } from './helpers/test-database-safety';
import { createDefaultCertificateConfiguration as defaults } from '../src/shared/events/event-certificate-configuration';

describe('Shared certificate configuration and immutable issuance', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  let studentToken: string;
  let deanshipToken: string;

  let clubToken: string;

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
    const supervisor = await staff('SUPERVISOR');
    supervisorToken = await createAccessToken(supervisor.id, supervisor.role);
    const legacy = await staff('CLUB');
    clubToken = await createAccessToken(legacy.id, legacy.role);
    primary = await club();
    partner = await club();
    admin = await createEffectiveAdmin(primary.id, deanId);
    collaborator = await createEffectiveAdmin(partner.id, deanId);
    outsider = await createEffectiveAdmin((await club()).id, deanId);
    for (let i = 0; i < 2; i++) {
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
              fullName: 'Recipient ' + i,
              majorId: admin.student.majorId,
            },
          },
        },
      });
      students.push(row.id);
    }
    studentToken = await createAccessToken(students[0], 'STUDENT');
  }, 30000);

  const staff = (role: 'SUPERVISOR' | 'DEANSHIP' | 'CLUB') =>
    prisma.account.create({
      data: {
        role,
        email: randomUUID() + '@example.com',
        status: 'ACTIVE',
        passwordHash: 'test-only',
      },
    });
  const club = () =>
    prisma.club.create({
      data: {
        name: 'Batch ' + randomUUID(),
        classification: 'GENERAL',
        description: 'QA club',
        contactEmail: randomUUID() + '@example.com',
      },
    });
  const students: string[] = [];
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
    const add = (
      accountId: string,
      status: EventRegistrationStatus = 'CONFIRMED',
      organizer = false,
    ) =>
      prisma.eventRegistration.create({
        data: {
          eventId: event.id,
          accountId,
          status,
          generation: 2,
          registeredRevision: event.revision,
          registeredAt: new Date(now - 18000000),
          confirmedAt: status === 'CONFIRMED' ? new Date(now - 14400000) : null,
          paymentStatus:
            status === 'PENDING_PAYMENT' ? 'PENDING' : 'NOT_REQUIRED',
          amountDue: status === 'PENDING_PAYMENT' ? '10.00' : '0.00',
          participationType: organizer ? 'ORGANIZER' : 'ATTENDEE',
          organizerClubIds: organizer ? [clubId] : [],
          quotedTier: organizer ? 'ORGANIZER' : 'NON_MEMBER',
          eligibilitySnapshot: { eligible: true },
        },
      });
    const attendee = await add(students[0]);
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
  const listPath = '/students/me/certificates';
  const detailPath = (id: string) => '/certificates/' + id;
  const get = (path: string, token = studentToken) =>
    request(app.getHttpServer())
      .get(path)
      .set('Authorization', 'Bearer ' + token);
  const own = (path: string, token = studentToken) =>
    get(path, token)
      .expect(200)
      .expect('Cache-Control', 'private, no-store')
      .expect('Pragma', 'no-cache');
  type Certificate = Awaited<ReturnType<typeof rows>>[number];

  const path = (id: string) => '/events/' + id + '/certificate-configuration';
  const fetchConfig = (id: string, token = admin.token) => get(path(id), token);
  const put = (id: string, body: object, token = admin.token) =>
    request(app.getHttpServer()).put(path(id)).set('Authorization', 'Bearer ' + token).send(body);
  const edit = (id: string, certificateConfiguration: unknown, token = admin.token) =>
    put(id, { certificateConfiguration }, token);
  const overview = (id: string) => get('/events/' + id + '/certificates', admin.token);
  const create = (body: object, token = admin.token) =>
    request(app.getHttpServer()).post('/events').set('Authorization', 'Bearer ' + token)
      .send({ organizerClubId: primary.id, ...body });

  function content() {
    const now = Date.now();
    return {
      title: 'Workshop ' + randomUUID(), description: 'Public description',
      category: 'WORKSHOP', deliveryMode: 'IN_PERSON', location: 'Workshop room',
      startsAt: new Date(now + 30 * 86400000).toISOString(),
      endsAt: new Date(now + 30 * 86400000 + 3600000).toISOString(),
      registrationDeadlineAt: new Date(now + 29 * 86400000).toISOString(),
      registrationOpen: true, capacity: 50, eligibility: 'ALL_STUDENTS',
      eligibleFacultyIds: [], eligibleMajorIds: [], isFree: false,
      memberFee: '10.00', nonMemberFee: '20.00', issuesCertificate: true,
    };
  }

  it('creates a normalized custom design and preserves it through ordinary draft saves', async () => {
    const dto = content();
    const input = customCertificate('  Custom title  ');
    input.appearance.accentColor = '#ab12cd';
    const { id } = (await create({ ...dto, certificateConfiguration: input }).expect(201)).body;
    const expected = customCertificate('Custom title');
    expect(await read(id)).toMatchObject({
      status: 'DRAFT', description: dto.description, certificateConfiguration: expected,
    });
    const save = async (issuesCertificate: boolean, expectedRevision: number) => {
      await request(app.getHttpServer()).put('/events/' + id)
        .set('Authorization', 'Bearer ' + admin.token)
        .send({ ...dto, title: 'Draft revision ' + expectedRevision, expectedRevision, issuesCertificate })
        .expect(200);
      return (await read(id)).certificateConfiguration;
    };
    expect(await save(true, 1)).toEqual(expected);
    expect(await save(false, 2)).toBeNull();
    await fetchConfig(id).expect(409);
    expect(await save(true, 3)).toEqual(defaults());
  });

  it('defaults enabled creations and leaves disabled creations unconfigured', async () => {
    for (const enabled of [true, false]) {
      const result = await create({ ...content(), issuesCertificate: enabled }).expect(201);
      expect((await read(result.body.id)).certificateConfiguration).toEqual(enabled ? defaults() : null);
    }
  });

  it('rejects unauthorized, inapplicable and invalid creation without inserting drafts', async () => {
    const dto = content();
    const certificateConfiguration = customCertificate();
    await create({ ...dto, certificateConfiguration }, outsider.token).expect(403);
    const disabled = await create({ ...dto, issuesCertificate: false, certificateConfiguration }).expect(400);
    expect(disabled.body.code).toBe('CERTIFICATE_CONFIGURATION_NOT_APPLICABLE');
    await create({ ...dto, certificateConfiguration: { ...certificateConfiguration, recipientName: 'Fake' } })
      .expect(400);
    expect(await prisma.event.count({ where: { title: dto.title } })).toBe(0);
  });

  it('protects reads and writes from anonymous, staff, student and unrelated admin access', async () => {
    const { id } = await fixture();
    await request(app.getHttpServer()).get(path(id)).expect(401);
    await request(app.getHttpServer()).put(path(id)).send({ certificateConfiguration: defaults() }).expect(401);
    for (const token of [studentToken, outsider.token, clubToken, deanshipToken, supervisorToken]) {
      await fetchConfig(id, token).expect(403);
      await edit(id, defaults(), token).expect(403);
    }
    for (const [target, status] of [['bad-id', 400], [randomUUID(), 404]] as const) {
      await fetchConfig(target).expect(status);
      await edit(target, defaults()).expect(status);
    }
    expect((await read(id)).certificateConfiguration).toBeNull();
  });

  it.each(['PENDING', 'DECLINED', 'STALE'] as const)(
    'excludes a %s collaborating club from both routes', async state => {
      const { id } = await fixture();
      await joint(id);
      await prisma.eventClub.updateMany({
        where: { eventId: id, clubId: partner.id },
        data: state === 'STALE' ? { acceptedRevision: 1 } : {
          status: state, acceptedRevision: null,
          ...(state === 'PENDING' ? { respondedByAccountId: null, respondedAt: null } : {}),
        },
      });
      await fetchConfig(id, collaborator.token).expect(403);
      await edit(id, defaults(), collaborator.token).expect(403);
    },
  );

  it.each(['disabled', 'legacy', 'cancelled'])('rejects configuration for %s events', async kind => {
    const { id } = await fixture();
    // Defensive fixtures for otherwise unreachable historical states.
    await prisma.event.update({
      where: { id },
      data: kind === 'disabled' ? { issuesCertificate: false }
        : kind === 'legacy' ? { legacyHistorical: true }
        : { status: 'CANCELLED', cancelledAt: new Date() },
    });
    for (const response of [await fetchConfig(id), await edit(id, defaults())]) {
      expect(response.status).toBe(409);
      expect(response.body.code).toBe('CERTIFICATE_CONFIGURATION_NOT_APPLICABLE');
    }
  });

  it('rejects invalid envelopes, nested identity overrides and unrelated event edits atomically', async () => {
    const { id } = await fixture();
    const config = customCertificate();
    await edit(id, config).expect(200);
    const before = await read(id);
    for (const body of [{}, { certificateConfiguration: config, title: 'Other event' },
      { certificateConfiguration: config, accountId: admin.account.id }]) {
      await put(id, body).expect(400);
    }
    for (const input of [null, [], 'bad', { ...config, recipientName: 'Fake' },
      { ...config, eventTitle: 'Other' }, { ...config, presenter: { name: 'X', studentId: 'fake' } },
      { ...config, appearance: { ...config.appearance, accentColor: 'red' } }]) {
      await edit(id, input).expect(400);
    }
    expect(await read(id)).toEqual(before);
  });

  async function unrelatedState(id: string) {
    const event = await read(id);
    const { updatedAt, certificateConfiguration, ...unrelated } = event;
    void updatedAt;
    void certificateConfiguration;
    return {
      unrelated,
      registrations: await prisma.eventRegistration.findMany({
        where: { eventId: id }, orderBy: { id: 'asc' },
        include: { payments: true, invitations: true, attendanceRecords: true },
      }),
      collaborations: await prisma.eventClub.findMany({ where: { eventId: id } }),
      approvals: await prisma.eventApproval.findMany({ where: { eventId: id } }),
      revisions: await prisma.eventRevision.findMany({ where: { eventId: id } }),
    };
  }

  it('shares one private design without changing finalized attendance or public event state', async () => {
    const f = await fixture();
    await joint(f.id);
    const initial = await fetchConfig(f.id).expect(200)
      .expect('Cache-Control', 'private, no-store').expect('Pragma', 'no-cache');
    expect(initial.body).toEqual({
      eventId: f.id, certificateConfiguration: defaults(), locked: false,
      certificatesIssuedAt: null, canEdit: true,
    });
    expect((await read(f.id)).certificateConfiguration).toBeNull();
    await edit(f.id, customCertificate('First')).expect(200);
    expect((await fetchConfig(f.id, collaborator.token).expect(200)).body.certificateConfiguration)
      .toEqual(customCertificate('First'));
    await mark(f.id, f.attendee.id).expect(200);
    await finalize(f.id);
    const before = await unrelatedState(f.id);
    const saved = await edit(f.id, customCertificate('  Final  '), collaborator.token)
      .expect(200).expect('Cache-Control', 'private, no-store').expect('Pragma', 'no-cache');
    expect(saved.body).toEqual({ ...initial.body, certificateConfiguration: customCertificate('Final') });
    expect((await fetchConfig(f.id).expect(200)).body).toEqual(saved.body);
    expect(await unrelatedState(f.id)).toEqual(before);
    await issue(f.id, collaborator.token).expect(403);
    await empty(f.id);
  });

  it('preserves an existing paid registration and protected QR credentials', async () => {
    // Seed the pre-existing financial and invitation state directly. Only the edit uses HTTP.
    const { id, attendee, event } = await fixture();
    await prisma.event.update({
      where: { id },
      data: {
        deliveryMode: 'IN_PERSON', location: 'Hall', meetingLink: null,
        isFree: false, memberFee: '10.00', nonMemberFee: '20.00',
      },
    });
    await prisma.eventRegistration.update({
      where: { id: attendee.id }, data: { paymentStatus: 'PAID', amountDue: '20.00' },
    });
    await prisma.payment.create({
      data: {
        eventRegistrationId: attendee.id, eventRegistrationGeneration: attendee.generation,
        method: 'IN_PERSON', provider: 'MANUAL', status: 'CONFIRMED',
        amount: '20.00', currency: 'ILS', confirmedAt: new Date(), confirmedByAccountId: admin.account.id,
      },
    });
    const credentials = generateEventInvitationCredentials();
    const context = { eventId: id, registrationId: attendee.id, generation: attendee.generation };
    await prisma.eventInvitation.create({
      data: {
        ...context, revision: event.revision, kind: 'QR',
        opaqueToken: protectEventInvitationCredentials(credentials, context),
        tokenDigest: credentials.tokenDigest,
        shortCode: digestEventInvitationShortCode(id, credentials.shortCode),
      },
    });
    const before = await unrelatedState(id);
    expect(before.registrations[0].payments).toHaveLength(1);
    expect(before.registrations[0].invitations).toHaveLength(1);
    const result = await edit(id, customCertificate()).expect(200);
    expect(result.text).not.toContain(credentials.tokenDigest);
    expect(result.body.certificateConfiguration).toEqual(customCertificate());
    // Keep credential values out of failure diffs.
    expect(isDeepStrictEqual(await unrelatedState(id), before)).toBe(true);
  });

  it('rechecks administrator effectiveness even with an unexpired access token', async () => {
    const c = await club();
    const actor = await createEffectiveAdmin(c.id, deanId);
    const { id } = await fixture(c.id);
    await fetchConfig(id, actor.token).expect(200);
    await prisma.boardAppointment.update({
      where: { id: actor.appointment.id },
      data: {
        startDate: getLocalBoardDate(new Date(Date.now() - 10 * 86400000)),
        endDate: getLocalBoardDate(new Date(Date.now() - 86400000)),
      },
    });
    await fetchConfig(id, actor.token).expect(403);
    await edit(id, customCertificate(), actor.token).expect(403);
  });

  async function finalized() {
    const f = await fixture();
    await mark(f.id, f.attendee.id).expect(200);
    await finalize(f.id);
    return f;
  }

  async function locked(id: string, token: string, design: object, issuedAt: string) {
    const result = await fetchConfig(id, token).expect(200);
    expect(result.body).toEqual({
      eventId: id, locked: true, canEdit: false, certificatesIssuedAt: issuedAt,
      certificateConfiguration: design,
    });
    const blocked = await edit(id, customCertificate('Too late'), token).expect(409);
    expect(blocked.body.code).toBe('CERTIFICATE_CONFIGURATION_LOCKED');
  }

  it('freezes the final shared design for every verified role with official identity and provenance', async () => {
    const f = await fixture();
    await joint(f.id);
    const organizer = await f.add(admin.account.id, 'CONFIRMED', true);
    await f.add(students[1]); // Confirmed but absent.
    await edit(f.id, customCertificate('Superseded')).expect(200);
    for (const reg of [f.attendee, organizer]) await mark(f.id, reg.id).expect(200);
    await finalize(f.id);
    const design = customCertificate('Final workshop design');
    await edit(f.id, design, collaborator.token).expect(200);
    const first = await issue(f.id).expect(200);
    expect(first.body).toMatchObject({ issuedCount: 2, alreadyIssued: false });
    const batch = await rows(f.id);
    expect(batch).toHaveLength(2);
    for (const [reg, token, name] of [
      [f.attendee, studentToken, 'Recipient 0'],
      [organizer, admin.token, admin.student.fullName],
    ] as const) {
      const record = batch.find(c => c.registrationId === reg.id)!;
      const account = await prisma.account.findUniqueOrThrow({ where: { id: reg.accountId } });
      const attendance = await prisma.attendance.findUniqueOrThrow({ where: { id: record.attendanceId } });
      expect(attendance.registrationId).toBe(reg.id);
      expect(record.snapshot).toMatchObject({
        version: 2, certificateConfiguration: design,
        certificateNumber: record.certificateNumber, templateVersion: record.templateVersion,
        issuedAt: first.body.issuedAt,
        recipient: { accountId: reg.accountId, studentId: account.universityStudentId, name },
        event: {
          id: f.id, title: f.event.title, revision: f.event.revision,
          startsAt: f.event.startsAt!.toISOString(), endsAt: f.event.endsAt!.toISOString(),
        },
        participation: { registrationId: reg.id, generation: reg.generation, type: reg.participationType },
        attendance: { id: attendance.id, markedAt: attendance.markedAt!.toISOString() },
        primaryClub: { id: primary.id, name: primary.name },
        collaboratingClubs: [{ id: partner.id, name: partner.name }],
      });
      const detail = (await own(detailPath(record.id), token)).body;
      expect(detail).toMatchObject({
        certificateConfiguration: design, recipientName: name, participationType: reg.participationType,
      });
      const foreign = token === studentToken ? admin.token : studentToken;
      await get(detailPath(record.id), foreign).expect(404);
      await get(detailPath(record.id) + '/download', foreign).expect(404);
    }
    for (const token of [admin.token, collaborator.token]) {
      await locked(f.id, token, design, first.body.issuedAt);
    }
    expect((await issue(f.id).expect(200)).body).toEqual({ ...first.body, alreadyIssued: true });
    expect(await rows(f.id)).toEqual(batch);
  }, 30000);

  it('locks both administrators even when no certificates were inserted', async () => {
    const { id } = await fixture();
    await joint(id);
    await finalize(id);
    const design = customCertificate();
    await edit(id, design, collaborator.token).expect(200);
    const response = await issue(id).expect(200);
    expect(response.body.issuedCount).toBe(0);
    for (const token of [admin.token, collaborator.token]) {
      await locked(id, token, design, response.body.issuedAt);
    }
    expect(await rows(id)).toHaveLength(0);
    expect((await read(id)).certificateConfiguration).toEqual(design);
  });

  it('materializes a default design when issuing a previously unconfigured event', async () => {
    const { id } = await finalized();
    expect((await read(id)).certificateConfiguration).toBeNull();
    await issue(id).expect(200);
    expect((await read(id)).certificateConfiguration).toEqual(defaults());
    const [cert] = await rows(id);
    expect(cert.snapshot).toMatchObject({ version: 2, certificateConfiguration: defaults() });
  });

  it('rejects invalid stored configuration atomically and allows a corrected first issuance', async () => {
    const { id } = await finalized();
    await prisma.event.update({
      where: { id }, data: { certificateConfiguration: { version: 99, recipientName: 'Override' } },
    });
    const failed = await issue(id).expect(400);
    expect(failed.body.code).toBe('INVALID_CERTIFICATE_CONFIGURATION');
    await empty(id);
    await edit(id, customCertificate()).expect(200);
    expect((await issue(id).expect(200)).body).toMatchObject({ issuedCount: 1, alreadyIssued: false });
  });

  it('serializes a simultaneous edit and issuance without losing an acknowledged design', async () => {
    const { id } = await finalized();
    const old = customCertificate('Before');
    const next = customCertificate('After');
    await edit(id, old).expect(200);
    const [update, batch] = await Promise.all([edit(id, next), issue(id).expect(200)]);
    expect([200, 409]).toContain(update.status);
    if (update.status === 409) expect(update.body.code).toBe('CERTIFICATE_CONFIGURATION_LOCKED');
    const design = update.status === 200 ? next : old;
    expect((await read(id)).certificateConfiguration).toEqual(design);
    const certificates = await rows(id);
    expect(certificates).toHaveLength(1);
    expect(certificates[0].snapshot).toMatchObject({ version: 2, certificateConfiguration: design });
    await locked(id, admin.token, design, batch.body.issuedAt);
  }, 30000);

  it('reads immutable owner detail after defensive changes to the event, design and official labels', async () => {
    const c = await club();
    const actor = await createEffectiveAdmin(c.id, deanId);
    const f = await fixture(c.id);
    const reg = await f.add(actor.account.id, 'CONFIRMED', true);
    await post(f.id, 'attendance/manual', actor.token)
      .send({ registrationId: reg.id, present: true }).expect(200);
    await post(f.id, 'attendance/finalize', actor.token).expect(200);
    await edit(f.id, customCertificate(), actor.token).expect(200);
    await issue(f.id, actor.token).expect(200);
    const [cert] = await rows(f.id);
    const original = (await own(detailPath(cert.id), actor.token)).body;
    expect(original.certificateConfiguration).toEqual(customCertificate());
    // Direct database fixtures simulate later changes that the configuration endpoint forbids.
    const changed = customCertificate('Replacement');
    changed.presenter.affiliation = 'New affiliation';
    changed.appearance.textColor = '#FF0000';
    await prisma.event.update({
      where: { id: f.id }, data: { certificateConfiguration: changed, title: 'Changed title' },
    });
    await prisma.club.update({ where: { id: c.id }, data: { name: 'Changed ' + c.id } });
    await prisma.universityStudent.update({
      where: { id: actor.student.id }, data: { fullName: 'Updated profile' },
    });
    expect((await own(detailPath(cert.id), actor.token)).body).toEqual(original);
    expect(await rows(f.id)).toEqual([cert]);
  });

  async function replaceSnapshot(cert: Certificate, snapshot: Prisma.InputJsonObject) {
    await prisma.certificate.update({ where: { id: cert.id }, data: { snapshot } });
  }

 it('keeps a defensive v1 fixture readable without borrowing the current event design', async () => {
  const { id } = await finalized();

  await edit(id, customCertificate()).expect(200);

  await issue(id).expect(200);

  const [cert] = await rows(id);

  expect(cert.templateVersion).toBe(
    'clubhub-certificate-v2',
  );

  const {
    certificateConfiguration,
    ...legacy
  } = cert.snapshot as Prisma.InputJsonObject;

  expect(certificateConfiguration).toEqual(
    customCertificate(),
  );

  const legacyTemplateVersion =
    'clubhub-certificate-v1';

  await prisma.certificate.update({
    where: {
      id: cert.id,
    },

    data: {
      templateVersion: legacyTemplateVersion,

      snapshot: {
        ...legacy,

        version: 1,

        templateVersion: legacyTemplateVersion,
      },
    },
  });

  const result = await own(
    detailPath(cert.id),
  );

  expect(result.body.recipientName).toBe(
    'Recipient 0',
  );

  expect(result.body.templateVersion).toBe(
    legacyTemplateVersion,
  );

  expect(result.body.documentAvailable).toBe(true);

  expect(result.body).not.toHaveProperty(
    'certificateConfiguration',
  );

  await overview(id).expect(200);

  await own(
    detailPath(cert.id) + '/download',
  ).expect('Content-Type', 'application/pdf');
});

  it.each(['missing', 'invalid', 'unknown version'])(
    'rejects %s snapshot data without exposing private design content', async kind => {
      const { id } = await finalized();
      await issue(id).expect(200);
      const [cert] = await rows(id);
      const marker = randomUUID();
      const snapshot = JSON.parse(JSON.stringify(cert.snapshot));
      snapshot.recipient.name = marker;
      if (kind === 'missing') delete snapshot.certificateConfiguration;
      else if (kind === 'invalid') snapshot.certificateConfiguration.recipientName = marker;
      else snapshot.version = 999;
      await replaceSnapshot(cert, snapshot);
      try {
        await get(detailPath(cert.id), admin.token).expect(404);
        for (const route of [detailPath(cert.id), detailPath(cert.id) + '/download', listPath]) {
          const response = await get(route).expect(500);
          expect(response.body.code).toBe('CERTIFICATE_SNAPSHOT_INVALID');
          expect(response.text).not.toContain(marker);
        }
        const result = await overview(id).expect(409);
        expect(result.body.code).toBe('CERTIFICATE_SNAPSHOT_INVALID');
        expect(result.text).not.toContain(marker);
      } finally {
        await replaceSnapshot(cert, cert.snapshot as Prisma.InputJsonObject);
      }
    },
  );
});
