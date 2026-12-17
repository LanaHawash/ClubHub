import type { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/shared/prisma/prisma.service';
import { certificateActors, openCertificateApp, type Actors } from './helpers/certificate-workflow';
import { assertConnectedTestDatabase, assertSafeTestDatabaseUrl } from './helpers/test-database-safety';
import type { StudentEventActivityResponseDto as Page } from '../src/modules/events/dto/student-event-activity-response.dto';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { getLocalBoardDate } from '../src/shared/membership/board-term';
import { ClubsService } from '../src/modules/clubs/clubs.service';
import { EventApprovalService } from '../src/modules/events/event-approval.service';
import { EventManagementService } from '../src/modules/events/event-management.service';
import { EventRevisionsService } from '../src/modules/events/event-revisions.service';
import { EventRegistrationsService } from '../src/modules/events/event-registrations.service';
import { EventCancellationService } from '../src/modules/events/event-cancellation.service';
import { EventWithdrawalsService } from '../src/modules/events/event-withdrawals.service';
import { EventPaymentsService } from '../src/modules/payments/event-payments.service';
import { EventRefundsService } from '../src/modules/payments/event-refunds.service';
import { CertificatePdfService } from '../src/modules/events/certificate-pdf.service';
import { CertificateChromiumRendererService } from '../src/modules/events/certificate-chromium-renderer.service';
import {
  buildRegistrationHistorySnapshot, buildRegistrationTransitionKey,
} from '../src/modules/events/event-registration-lifecycle.service';
import { customCertificate } from './helpers/custom-certificate';
import { v1, v2 } from './helpers/certificate-rendering-samples';

jest.setTimeout(120_000);

const day = 86_400_000;
const secret = 'Private-QA-' + randomUUID();

// Strict recursive field and value checks, including nested arrays and serialized JSON.
function privateFields(body: unknown, sentinels: string[]) {
  const forbidden = /^(?:.*snapshot|.*token.*|.*credential.*|.*shortcode.*|qr.*|.*payment.*|.*refund.*|.*membership.*|.*appointment.*|.*accountid|studentid|universitystudentid|actorid|requestedbyid|decidedbyid|createdbyid|organizerclubids|markedby|issuedby|certificateconfiguration|configuration|meetinglink|invitation.*|amount.*|currency|tier|quotedtier|referencekey|decisionnote|reason|cancellationreason|transitionkey|email|fullname|recipientname|passwordhash|board.*)$/i;
  function walk(value: unknown) {
    if (!value || typeof value !== 'object') return;
    for (const [key, child] of Object.entries(value)) {
      expect(key).not.toMatch(forbidden);
      walk(child);
    }
  }
  walk(body);
  const serialized = JSON.stringify(body);
  for (const sentinel of sentinels) expect(serialized).not.toContain(sentinel);
}

describe('T12 owned student activity', () => {
  let app: INestApplication;
  let f: Actors;
  const path = '/students/me/activity';

  beforeAll(async () => {
    assertSafeTestDatabaseUrl();
    app = await openCertificateApp();
    await assertConnectedTestDatabase(app.get(PrismaService));
  });

  beforeEach(async () => { f = await certificateActors(app); });
  afterEach(() => { jest.restoreAllMocks(); });

  const registrations = () => app.get(EventRegistrationsService);
  const revisions = () => app.get(EventRevisionsService);
  const withdrawals = () => app.get(EventWithdrawalsService);

  async function list(token = f.studentToken): Promise<Page> {
    return (await f.own(path, token)).body;
  }

  async function one(token = f.studentToken) {
    const result = await list(token);
    expect(result.pagination).toEqual({ page: 1, limit: 20, total: 1, totalPages: 1 });
    expect(result.items).toHaveLength(1);
    return result.items[0];
  }

  async function staff(role: 'SUPERVISOR' | 'DEANSHIP' | 'CLUB' | 'STUDENT') {
    return f.prisma.account.create({ data: {
      email: randomUUID() + '@example.com', status: 'ACTIVE', role, passwordHash: 'qa-only',
    } });
  }

  // Normal publication and registration use the real reviewer and approval chain.
  async function published(paid = false) {
    const reviewer = (await staff('SUPERVISOR')).id;
    const faculty = await f.prisma.faculty.create({ data: { name: 'QA ' + randomUUID() } });
    const profile = await f.prisma.supervisorProfile.create({ data: {
      accountId: reviewer, facultyId: faculty.id, fullName: 'Activity reviewer',
    } });
    await f.prisma.club.updateMany({
      where: { id: { in: [f.primary.id, f.partner.id] } }, data: { supervisorId: profile.id },
    });
    const created = await f.create({
      ...f.content(), ...(paid ? {} : { isFree: true, memberFee: '0.00', nonMemberFee: '0.00' }),
    }).expect(201);
    const id: string = created.body.id;
    await app.get(EventManagementService).submitEvent(id, f.admin.account.id, 1);
    for (const actor of [reviewer, f.deanId]) {
      await app.get(EventApprovalService).decide(id, actor,
        { expectedRevision: 1, expectedRound: 1 }, 'APPROVED');
    }
    const event = await f.read(id);
    expect(event.status).toBe('PUBLISHED');
    return { id, reviewer, event };
  }

  async function propose(id: string, partner = false) {
    const live = await f.read(id);
    const start = new Date(live.startsAt!.getTime() + day);
    const draft = await revisions().createDraft(id, f.admin.account.id, {
      baseRevision: live.revision, startsAt: start.toISOString(),
      endsAt: new Date(start.getTime() + 3_600_000).toISOString(),
      registrationDeadlineAt: live.registrationDeadlineAt!.toISOString(),
      deliveryMode: 'IN_PERSON', location: 'New venue ' + live.revision,
      capacity: 50, issuesCertificate: true, collaboratingClubIds: partner ? [f.partner.id] : [],
    });
    await revisions().submitRevision(id, draft.id, f.admin.account.id);
    if (partner) {
      await revisions().decideCollaboration(id, draft.id, f.partner.id, f.collaborator.account.id, 'ACCEPT');
    }
    return { draft, start };
  }

  async function applyRevision(id: string, reviewer: string, partner = false) {
    const { draft, start } = await propose(id, partner);
    for (const actor of [reviewer, f.deanId]) {
      await revisions().decideRevision(id, draft.id, actor, 'APPROVE');
    }
    const applied = await f.prisma.eventRevision.findUniqueOrThrow({ where: { id: draft.id } });
    expect(applied.state).toBe('APPLIED');
    expect(applied.snapshot).toMatchObject({
      eventId: id, revision: draft.proposedRevision, startsAt: start.toISOString(),
    });
    expect((await f.read(id)).revision).toBe(draft.proposedRevision);
    return applied;
  }

  async function paidRegistration() {
    const { id } = await published(true);
    const reg = await registrations().register(id, f.students[0]);
    const payments = app.get(EventPaymentsService);
    const selected = await payments.selectCashPayment(f.students[0], reg.id);
    await payments.confirmCashPayment(f.admin.account.id, id, selected.payment.id);
    const payment = await f.prisma.payment.findUniqueOrThrow({ where: { id: selected.payment.id } });
    expect(payment.status).toBe('CONFIRMED');
    return { id, reg, payment };
  }

  // Existing historical online fixtures provide a concluded schedule. All
  // recording, correction, finalization and issuance go through production HTTP.
  async function present() {
    const fixture = await f.fixture();
    await f.mark(fixture.id, fixture.attendee.id).expect(200);
    return fixture;
  }

  async function issued() {
    const fixture = await present();
    const { id } = fixture;
    await f.edit(id, customCertificate(secret)).expect(200);
    await f.finalize(id);
    expect((await f.issue(id).expect(200)).body.issuedCount).toBe(1);
    const [cert] = await f.rows(id);
    return { ...fixture, cert };
  }

  it('A01 denies anonymous access', async () => {
    await request(app.getHttpServer()).get(path).expect(401);
  });

  it.each(['SUPERVISOR', 'DEANSHIP', 'CLUB'] as const)('A02-A04 denies %s', async role => {
    const account = await staff(role);
    await f.get(path, await f.createAccessToken(account.id, role)).expect(403);
  });

  it('A05 denies the existing token after disabling a student', async () => {
    await f.prisma.account.update({ where: { id: f.students[0] }, data: { status: 'DISABLED' } });
    await f.get(path).expect(401);
  });

  it('A06 denies a student account without a university identity', async () => {
    const account = await staff('STUDENT');
    await f.get(path, await f.createAccessToken(account.id, 'STUDENT')).expect(403);
  });

  it.each(['studentId', 'accountId'])('A07 rejects caller-controlled %s', async key => {
    await f.get(path).query({ [key]: f.students[1] }).expect(400);
  });

  it.each(['page=1e2', 'page=0x10', 'page=1.5', 'page=1&page=2', 'limit=5&limit=10',
    'category=TALK&category=OTHER', 'from=2026-01-01&from=2026-02-01'])(
    'rejects ambiguous HTTP query %s', async query => {
      await f.get(path + '?' + query).expect(400);
    },
  );

  it('A08 isolates different frozen outcomes for two students on the same event', async () => {
    const { id, attendee, add } = await present();
    const other = await add(f.students[1]);
    await f.finalize(id);
    const first = await one();
    const second = await one(await f.createAccessToken(f.students[1], 'STUDENT'));
    expect(first).toMatchObject({ registration: { id: attendee.id }, attendance: { state: 'PRESENT' } });
    expect(second).toMatchObject({ registration: { id: other.id }, attendance: { state: 'ABSENT' } });
    privateFields(first, [other.id, f.students[1], 'Recipient 1']);
    privateFields(second, [attendee.id, f.students[0], 'Recipient 0']);
  });

  it('A09 returns an empty private page even when a different student has activity', async () => {
    await f.fixture();
    expect(await list(await f.createAccessToken(f.students[1], 'STUDENT'))).toEqual({
      items: [], pagination: { page: 1, limit: 20, total: 0, totalPages: 0 },
    });
  });

  it('A10 exposes a confirmed attendee and the recorded lifecycle', async () => {
    const { id } = await published();
    const reg = await registrations().register(id, f.students[0]);
    const result = await one();
    expect(result.registration).toMatchObject({
      id: reg.id, generation: 1, status: 'CONFIRMED', participationType: 'ATTENDEE',
    });
    expect(result.history.map(row => row.kind).sort()).toEqual(['CONFIRMED', 'CREATED']);
    expect(result.certificate).toBeNull();
  });

  it('A11 exposes pending participation without a price or payment details', async () => {
    const { id } = await published(true);
    const reg = await registrations().register(id, f.students[0]);
    const result = await one();
    expect(result.registration).toMatchObject({ id: reg.id, status: 'PENDING_PAYMENT' });
    expect(result.attendance.state).toBe('INELIGIBLE');
    privateFields(result, [f.students[0], '"20.00"']);
  });

  it('A12 leaves overdue state untouched until the existing registration workflow reconciles it', async () => {
    const { id } = await published(true);
    const reg = await registrations().register(id, f.students[0]);
    // Advance only the persisted cutoff to represent a historical overdue attempt.
    await f.prisma.eventRegistration.update({
      where: { id: reg.id }, data: { paymentDeadlineAt: new Date(Date.now() - 60_000) },
    });
    expect((await one()).registration.status).toBe('PENDING_PAYMENT');
    await registrations().findMyRegistrations(f.students[0], { period: 'all' });
    const result = await one();
    expect(result.registration).toMatchObject({ status: 'EXPIRED', endReason: 'PAYMENT_DEADLINE_EXPIRED' });
    expect(result.history).toContainEqual(expect.objectContaining({ kind: 'EXPIRED', generation: 1 }));
    expect(result.attendance.state).toBe('INELIGIBLE');
  });

  it('A13 retains the student cancellation reason', async () => {
    const { id } = await published();
    const reg = await registrations().register(id, f.students[0]);
    await withdrawals().cancelRegistration(reg.id, f.students[0]);
    expect((await one()).registration).toMatchObject({ status: 'CANCELLED', endReason: 'STUDENT_CANCELLED' });
  });

  it('A14 recognizes voluntary withdrawal only after actual refund settlement', async () => {
    const { id, reg, payment } = await paidRegistration();
    const req = await withdrawals().requestWithdrawal(reg.id, f.students[0], secret);
    await withdrawals().decideWithdrawal(id, req.id, f.admin.account.id, 'APPROVE', secret);
    const refund = await f.prisma.eventRefund.findUniqueOrThrow({ where: { paymentId: payment.id } });
    expect((await one()).registration.status).toBe('CONFIRMED');
    await app.get(EventRefundsService).confirmCashRefund(id, refund.id, f.admin.account.id);
    const result = await one();
    expect(result.registration).toMatchObject({ status: 'CANCELLED', endReason: 'VOLUNTARY_WITHDRAWAL' });
    expect(result.withdrawals).toEqual([expect.objectContaining({
      kind: 'VOLUNTARY', status: 'COMPLETED', completedAt: expect.any(String), generation: 1,
    })]);
    privateFields(result, [secret, payment.id, payment.referenceKey, refund.id, req.id, f.admin.account.id]);
  });

  it('A15 preserves the material-change withdrawal after application', async () => {
    const { id, reviewer } = await published();
    const reg = await registrations().register(id, f.students[0]);
    await applyRevision(id, reviewer);
    await withdrawals().requestMaterialChangeWithdrawal(reg.id, f.students[0], secret);
    const result = await one();
    expect(result.registration).toMatchObject({ status: 'CANCELLED', endReason: 'MATERIAL_CHANGE_WITHDRAWAL' });
    expect(result.withdrawals).toEqual([expect.objectContaining({ kind: 'MATERIAL_CHANGE', status: 'COMPLETED' })]);
    privateFields(result, [secret]);
  });

  it('A16 keeps requested and declined withdrawals separate from completed exits', async () => {
    const { id, reg } = await paidRegistration();
    const req = await withdrawals().requestWithdrawal(reg.id, f.students[0], secret);
    for (const status of ['REQUESTED', 'DECLINED']) {
      if (status === 'DECLINED') {
        await withdrawals().decideWithdrawal(id, req.id, f.admin.account.id, 'DECLINE', secret);
      }
      const result = await one();
      expect(result.registration).toMatchObject({ status: 'CONFIRMED', endReason: null });
      expect(result.withdrawals).toEqual([expect.objectContaining({ status, completedAt: null })]);
      privateFields(result, [secret]);
    }
  });

  it('A17 keeps the event cancellation distinct from the resulting registration cancellation', async () => {
    const { id } = await published();
    await registrations().register(id, f.students[0]);
    await app.get(EventCancellationService).cancelDirectly(id, f.deanId, secret);
    const result = await one();
    expect(result).toMatchObject({
      event: { id, status: 'CANCELLED', cancelledAt: expect.any(String) },
      registration: { status: 'CANCELLED', endReason: 'EVENT_CANCELLED' },
      attendance: { state: 'INELIGIBLE' },
    });
    privateFields(result, [secret, f.deanId]);
  });

  it('A18 keeps one card and all recorded transitions after cancellation and re-registration', async () => {
    const { id } = await published();
    const first = await registrations().register(id, f.students[0]);
    await withdrawals().cancelRegistration(first.id, f.students[0]);
    const second = await registrations().register(id, f.students[0]);
    expect(second.id).toBe(first.id);
    const result = await one();
    expect(result.registration).toMatchObject({ id: first.id, generation: 2, status: 'CONFIRMED' });
    const recorded = await f.prisma.eventRegistrationHistory.findMany({
      where: { registrationId: first.id }, orderBy: [{ generation: 'asc' }, { occurredAt: 'asc' }, { id: 'asc' }],
    });
    expect(recorded).toHaveLength(5);
    expect(result.history.map(({ generation, kind, occurredAt }) => ({ generation, kind, occurredAt })))
      .toEqual(recorded.map(({ generation, kind, occurredAt }) =>
        ({ generation, kind, occurredAt: occurredAt.toISOString() })));
    expect(result.history).toContainEqual(expect.objectContaining({
      generation: 1, kind: 'CANCELLED', status: 'CANCELLED', endReason: 'STUDENT_CANCELLED',
    }));
  });

  it('A19 preserves attendee history when an approved partner brings an effective organizer', async () => {
    const { id, reviewer } = await published();
    const reg = await registrations().register(id, f.collaborator.account.id);
    await applyRevision(id, reviewer, true);
    const result = await one(f.collaborator.token);
    expect(result.registration).toMatchObject({ id: reg.id, generation: 2, participationType: 'ORGANIZER' });
    expect(result.history).toEqual(expect.arrayContaining([
      expect.objectContaining({ generation: 1, kind: 'CONVERTED', participationType: 'ATTENDEE' }),
      expect.objectContaining({ generation: 2, kind: 'CONFIRMED', participationType: 'ORGANIZER' }),
    ]));
    expect(result.attendance.state).toBe('NOT_RECORDED');
  });

  it('A20 retains a historical organizer revocation without recreating participation', async () => {
    const { id } = await published();
    // No current revocation writer. Model a legacy terminal record, not a board turnover rule.
    const reg = await f.prisma.eventRegistration.update({
      where: { eventId_accountId: { eventId: id, accountId: f.admin.account.id } },
      data: { status: 'CANCELLED', endReason: 'ORGANIZER_REVOKED', cancelledAt: new Date() },
    });
    await f.prisma.eventRegistrationHistory.create({ data: {
      registrationId: reg.id, generation: reg.generation, revision: 1, kind: 'REVOKED',
      transitionKey: buildRegistrationTransitionKey(reg.id, reg.generation, 'REVOKED'),
      snapshot: buildRegistrationHistorySnapshot(reg),
    } });
    const result = await one(f.admin.token);
    expect(result.registration.endReason).toBe('ORGANIZER_REVOKED');
    expect(result.history).toContainEqual(expect.objectContaining({
      kind: 'REVOKED', participationType: 'ORGANIZER', status: 'CANCELLED',
    }));
    expect(result.attendance.state).toBe('INELIGIBLE');
  });

  it('A21 keeps a past noncertificate event outside attendance', async () => {
    const { id } = await f.fixture();
    await f.prisma.event.update({ where: { id }, data: { issuesCertificate: false } });
    expect(await one()).toMatchObject({
      event: { issuesCertificate: false }, attendance: { state: 'NOT_APPLICABLE', markedAt: null },
      certificate: null,
    });
  });

  it('A22 automatic board participation proves a role only', async () => {
    await published();
    const result = await one(f.admin.token);
    expect(result.registration.participationType).toBe('ORGANIZER');
    expect(result.attendance).toMatchObject({ state: 'NOT_RECORDED', markedAt: null });
    privateFields(result, [f.admin.appointment.id, f.admin.student.id, f.admin.account.id]);
  });

  it('A23 a confirmed cash payment and live QR invitation never imply presence', async () => {
    const { reg, payment } = await paidRegistration();
    const invite = await f.prisma.eventInvitation.findFirstOrThrow({
      where: { registrationId: reg.id, revokedAt: null, kind: 'QR' },
    });
    const result = await one();
    expect(result).toMatchObject({
      registration: { status: 'CONFIRMED' }, attendance: { state: 'NOT_RECORDED' }, certificate: null,
    });
    for (const value of [invite.opaqueToken, invite.tokenDigest, invite.shortCode]) expect(value).toBeTruthy();
    privateFields(result, [payment.id, payment.referenceKey, invite.id, invite.opaqueToken!,
      invite.tokenDigest!, invite.shortCode!]);
  });

  it('A24 distinguishes recorded manual presence from finalization', async () => {
    const { attendee } = await present();
    const record = await f.prisma.attendance.findFirstOrThrow({ where: { registrationId: attendee.id } });
    expect((await one()).attendance).toEqual({
      state: 'PRESENT', finalized: false, generation: attendee.generation,
      eventRevision: 2, participationType: 'ATTENDEE', markedAt: record.markedAt.toISOString(),
    });
  });

  it('A25 derives absence only after eligible unmarked participation is frozen', async () => {
    const { id } = await f.fixture();
    expect((await one()).attendance.state).toBe('NOT_RECORDED');
    await f.finalize(id);
    expect((await one()).attendance).toMatchObject({ state: 'ABSENT', finalized: true, markedAt: null });
  });

  it('A26 does not transfer an old mark before or after finalization', async () => {
    const { id, attendee } = await present();
    // Defensive historical generation rollover with a genuine old mark.
    await f.prisma.eventRegistration.update({ where: { id: attendee.id }, data: { generation: 3 } });
    expect((await one()).attendance).toMatchObject({ state: 'NOT_RECORDED', generation: 3 });
    await f.finalize(id);
    expect((await one()).attendance).toMatchObject({ state: 'ABSENT', generation: 3, markedAt: null });
  });

  it('A27 preserves the frozen role, generation and earned reference after defensive rollover', async () => {
    const { attendee, cert } = await issued();
    await f.prisma.eventRegistration.update({
      where: { id: attendee.id }, data: { generation: 3, participationType: 'ORGANIZER' },
    });
    expect(await one()).toMatchObject({
      registration: { generation: 3, participationType: 'ORGANIZER' },
      attendance: { finalized: true, state: 'PRESENT', generation: 2, participationType: 'ATTENDEE' },
      certificate: { id: cert.id, generation: 2, participationType: 'ATTENDEE' },
    });
  });

  it.each(['missing', 'wrong generation', 'hidden mark', 'wrong revision'])(
    'A28 fails closed on corrupt finalized evidence: %s', async mode => {
      const { id } = await present();
      await f.finalize(id);
      const snapshot = JSON.parse(JSON.stringify((await f.read(id)).attendanceFinalizationSnapshot));
      const participant = snapshot.participants[0];
      if (mode === 'missing') participant.attendanceId = randomUUID();
      if (mode === 'wrong generation') participant.generation++;
      if (mode === 'hidden mark') Object.assign(participant, { attendanceId: null, status: 'ABSENT' });
      if (mode === 'wrong revision') participant.eventRevision++;
      await f.prisma.event.update({ where: { id }, data: { attendanceFinalizationSnapshot: snapshot } });
      const response = await f.get(path).expect(409);
      expect(response.body.code).toBe(mode === 'wrong revision'
        ? 'ATTENDANCE_SNAPSHOT_INVALID' : 'EVENT_ACTIVITY_INCONSISTENT');
      privateFields(response.body, [f.students[0], participant.registrationId]);
    },
  );

  it('A29 preserves v1 and custom v2 identities without rendering or probing availability', async () => {
    const first = await issued();
    const second = await issued();
    expect(second.cert.templateVersion).toBe(v2);
    expect(second.cert.snapshot).toMatchObject({ version: 2, certificateConfiguration: { title: secret } });
    // The current issuer creates v2 only. Reconstruct the matching legacy v1 metadata.
    const legacy = JSON.parse(JSON.stringify(first.cert.snapshot));
    delete legacy.certificateConfiguration;
    legacy.version = 1;
    legacy.templateVersion = v1;
    await f.prisma.certificate.update({
      where: { id: first.cert.id }, data: { templateVersion: v1, snapshot: legacy },
    });
    const pdf = app.get(CertificatePdfService);
    const probes = [
      jest.spyOn(pdf, 'render'), jest.spyOn(pdf, 'isDocumentAvailable'),
      jest.spyOn(pdf, 'assertDocumentAvailable'),
      jest.spyOn(app.get(CertificateChromiumRendererService), 'render'),
    ];
    const result = await list();
    expect(result.items).toHaveLength(2);
    for (const { id, cert } of [first, second]) {
      expect(result.items.find(row => row.event.id === id)?.certificate).toEqual({
        id: cert.id, certificateNumber: cert.certificateNumber, issuedAt: cert.issuedAt.toISOString(),
        generation: 2, participationType: 'ATTENDEE', eventRevision: 2,
      });
    }
    privateFields(result, [secret]);
    for (const probe of probes) expect(probe).not.toHaveBeenCalled();
  });

  it.each(['account', 'student', 'attendance', 'generation', 'role', 'revision'])(
    'A30 rejects mismatched certificate %s without exposing its snapshot', async field => {
      const { cert } = await issued();
      const snapshot = JSON.parse(JSON.stringify(cert.snapshot));
      if (field === 'account') snapshot.recipient.accountId = f.students[1];
      if (field === 'student') snapshot.recipient.studentId = f.admin.student.id;
      if (field === 'attendance') snapshot.attendance.id = randomUUID();
      if (field === 'generation') snapshot.participation.generation++;
      if (field === 'role') snapshot.participation.type = 'ORGANIZER';
      if (field === 'revision') snapshot.event.revision++;
      await f.prisma.certificate.update({ where: { id: cert.id }, data: { snapshot } });
      const response = await f.get(path).expect(409);
      expect(response.body.code).toBe('EVENT_ACTIVITY_INCONSISTENT');
      privateFields(response.body, [cert.id, secret, f.students[1]]);
    },
  );

  it('A31 retains earned organizer evidence through term end, expiry and real archival', async () => {
    const { id, add } = await f.fixture();
    const reg = await add(f.admin.account.id, 'CONFIRMED', true);
    await f.mark(id, reg.id).expect(200);
    await f.finalize(id);
    await f.issue(id).expect(200);
    const before = await one(f.admin.token);
    expect(before).toMatchObject({
      certificate: { participationType: 'ORGANIZER' }, attendance: { state: 'PRESENT', finalized: true },
    });
    // Historical clock fixtures, as in student-certificate-retrieval.integration.spec.ts.
    const yesterday = new Date(Date.now() - day);
    await f.prisma.boardAppointment.update({
      where: { id: f.admin.appointment.id },
      data: { startDate: getLocalBoardDate(new Date(Date.now() - 10 * day)), endDate: getLocalBoardDate(yesterday) },
    });
    expect(await one(f.admin.token)).toEqual(before);
    const expired = await f.prisma.membership.updateMany({
      where: { clubId: f.primary.id, studentId: f.admin.student.id }, data: { expiresAt: yesterday },
    });
    expect(expired.count).toBe(1);
    expect(await one(f.admin.token)).toEqual(before);
    await app.get(ClubsService).archive(f.primary.id);
    expect((await f.prisma.club.findUniqueOrThrow({ where: { id: f.primary.id } })).status).toBe('ARCHIVED');
    expect(await one(f.admin.token)).toEqual(before);
  });

  it('A32 recursively excludes private fields and sentinel values across the entire page', async () => {
    const { id, attendee, add } = await f.fixture();
    const other = await add(f.students[1]);
    const link = 'https://example.com/' + randomUUID();
    const eligibility = randomUUID();
    await f.prisma.event.update({ where: { id }, data: { meetingLink: link } });
    const reg = await f.prisma.eventRegistration.update({
      where: { id: attendee.id }, data: { eligibilitySnapshot: { privateMarker: eligibility } },
    });
    // Historical snapshot with deliberately recognizable private fields.
    await f.prisma.eventRegistrationHistory.create({ data: {
      registrationId: reg.id, generation: reg.generation, revision: 2, kind: 'CONFIRMED',
      snapshot: buildRegistrationHistorySnapshot(reg), actorId: f.admin.account.id, reason: secret,
      transitionKey: buildRegistrationTransitionKey(reg.id, reg.generation, 'CONFIRMED'),
    } });
    await f.edit(id, customCertificate(secret)).expect(200);
    for (const row of [attendee, other]) await f.mark(id, row.id).expect(200);
    await f.finalize(id);
    await f.issue(id).expect(200);
    const foreign = (await f.rows(id)).find(cert => cert.registrationId === other.id)!;
    const result = await list();
    expect(result.items[0].history).toHaveLength(1);
    expect(result.items[0].certificate).not.toBeNull();
    privateFields(result, [link, eligibility, secret, f.students[0], f.students[1], f.admin.account.id,
      f.admin.student.id, other.id, foreign.id, foreign.certificateNumber, foreign.attendanceId, 'Recipient 1']);
  });

  it('handles a completed zero-recipient batch with no invented reference', async () => {
    const { id } = await f.fixture();
    await f.finalize(id);
    expect((await f.issue(id).expect(200)).body.issuedCount).toBe(0);
    expect((await f.read(id)).certificatesIssuedAt).toBeInstanceOf(Date);
    expect(await one()).toMatchObject({ attendance: { state: 'ABSENT', finalized: true }, certificate: null });
  });

  it('keeps a finalized present participant distinct from an issued certificate', async () => {
    const { id } = await present();
    await f.finalize(id);
    expect(await one()).toMatchObject({ attendance: { state: 'PRESENT', finalized: true }, certificate: null });
  });

  it('uses the attendance revision rather than the original registration revision', async () => {
    const { id, attendee } = await f.fixture();
    // Backdate the registration revision only. Production records and freezes revision 2.
    await f.prisma.eventRegistration.update({ where: { id: attendee.id }, data: { registeredRevision: 1 } });
    await f.mark(id, attendee.id).expect(200);
    await f.finalize(id);
    expect(await one()).toMatchObject({
      registration: { registeredRevision: 1 }, attendance: { state: 'PRESENT', eventRevision: 2, finalized: true },
    });
  });

  it('transitions corrected manual presence from unrecorded to absent on finalization', async () => {
    const { id, attendee } = await present();
    await f.mark(id, attendee.id, false).expect(200);
    expect((await one()).attendance).toMatchObject({ state: 'NOT_RECORDED', markedAt: null });
    await f.finalize(id);
    expect((await one()).attendance).toMatchObject({ state: 'ABSENT', finalized: true, markedAt: null });
  });

  it.each(['CANCELLED', 'EXPIRED', 'PENDING_PAYMENT'] as const)(
    'never infers absence for a %s registration outside the frozen participant set', async status => {
      const { id, add } = await f.fixture();
      await add(f.students[1], status);
      await f.finalize(id);
      const result = await one(await f.createAccessToken(f.students[1], 'STUDENT'));
      expect(result.registration.status).toBe(status);
      expect(result.attendance).toMatchObject({ state: 'INELIGIBLE', finalized: true, markedAt: null });
    },
  );

  it('does not mutate registrations, attendance, certificates, payments or event markers', async () => {
    const issuedEvent = await issued();
    const paid = await paidRegistration();
    const eventIds = [issuedEvent.id, paid.id];
    const state = () => f.prisma.event.findMany({
      where: { id: { in: eventIds } }, orderBy: { id: 'asc' },
      include: { registrations: { orderBy: { id: 'asc' }, include: {
        attendanceRecords: { orderBy: { id: 'asc' } }, certificate: true,
        payments: { orderBy: { id: 'asc' } }, history: { orderBy: { id: 'asc' } },
        withdrawalRequests: { orderBy: { id: 'asc' } }, refunds: { orderBy: { id: 'asc' } },
        invitations: { orderBy: { id: 'asc' } },
      } } },
    });
    const before = await state();
    expect((await list()).items).toHaveLength(2);
    expect(await state()).toEqual(before);
  });

  it('recovers the prior applied schedule referenced by the original registration', async () => {
    const { id, reviewer } = await published();
    const previous = await applyRevision(id, reviewer);
    const old = await f.read(id);
    await registrations().register(id, f.students[0]);
    await applyRevision(id, reviewer);
    const current = await f.read(id);
    const result = await one();
    expect(result.registration.registeredRevision).toBe(previous.proposedRevision);
    expect(result.event.startsAt).toBe(current.startsAt!.toISOString());
    expect(result.event.startsAt).not.toBe(old.startsAt!.toISOString());
    expect(result.historicalEvents).toContainEqual({
      source: 'APPLIED_REVISION', revision: old.revision, title: old.title, category: old.category,
      startsAt: old.startsAt!.toISOString(), endsAt: old.endsAt!.toISOString(),
      startDate: old.startDate!.toISOString().slice(0, 10), endDate: old.endDate!.toISOString().slice(0, 10),
    });
  });

  it('preserves a proven first publication after a material reschedule', async () => {
    const { id, reviewer, event } = await published();
    await registrations().register(id, f.students[0]);
    const applied = await applyRevision(id, reviewer);
    // A reviewer vote alone is insufficient. Establish actual publication,
    // registration, complete approval round and the applied successor together.
    expect(event.publishedAt).toBeInstanceOf(Date);
    expect(applied.baseRevision).toBe(event.revision);
    const approvals = await f.prisma.eventApproval.findMany({ where: {
      eventId: id, eventRevisionId: null, revision: event.revision, round: event.approvalRound,
    } });
    expect(approvals).toHaveLength(2);
    for (const approval of approvals) expect(approval).toMatchObject({
      status: 'APPROVED', supersededAt: null,
      proposalSnapshot: { eventId: id, revision: 1, startsAt: event.startsAt!.toISOString() },
    });
    const result = await one();
    expect(result.registration.registeredRevision).toBe(1);
    expect(result.event.startsAt).not.toBe(event.startsAt!.toISOString());
    expect(result.historicalEvents).toContainEqual(expect.objectContaining({
      revision: 1, title: event.title, category: event.category,
      startsAt: event.startsAt!.toISOString(), endsAt: event.endsAt!.toISOString(),
    }));
  });

  it.each(['PENDING_APPROVAL', 'REJECTED', 'SUPERSEDED'] as const)(
    'excludes %s candidate schedules and notes', async state => {
      const { id, reviewer, event } = await published();
      await registrations().register(id, f.students[0]);
      const { draft, start } = await propose(id);
      if (state === 'REJECTED') await revisions().decideRevision(id, draft.id, reviewer, 'REJECT', secret);
      if (state === 'SUPERSEDED') await revisions().withdrawRevision(id, draft.id, f.admin.account.id);
      expect((await f.prisma.eventRevision.findUniqueOrThrow({ where: { id: draft.id } })).state).toBe(state);
      const result = await one();
      expect(result.event).toMatchObject({ revision: 1, startsAt: event.startsAt!.toISOString() });
      expect(result.historicalEvents).toEqual([]);
      privateFields(result, [draft.id, start.toISOString(), secret]);
    },
  );

  it('keeps certificate event identity separate from defensive live metadata changes', async () => {
    const { id, event } = await issued();
    await f.prisma.event.update({ where: { id }, data: { title: 'Later title', category: 'SOCIAL' } });
    const result = await one();
    expect(result.event.title).toBe('Later title');
    expect(result.historicalEvents).toContainEqual(expect.objectContaining({
      source: 'CERTIFICATE', title: event.title, category: event.category, revision: event.revision,
      startsAt: event.startsAt!.toISOString(), endsAt: event.endsAt!.toISOString(),
    }));
  });

  it('does not reconstruct missing legacy evidence from current fields', async () => {
    const { attendee } = await f.fixture();
    await f.prisma.eventRegistrationHistory.create({ data: {
      registrationId: attendee.id, generation: 1, revision: 1, kind: 'CREATED',
      transitionKey: buildRegistrationTransitionKey(attendee.id, 1, 'CREATED'), snapshot: {},
    } });
    const result = await one();
    expect(result.history).toEqual([expect.objectContaining({
      generation: 1, revision: 1, status: null, participationType: null, registeredAt: null,
      confirmedAt: null, registeredRevision: null, endReason: null,
    })]);
    expect(result.historicalEvents).toEqual([]);
  });

  it('projects multiple large frozen rosters alongside legacy dates without any peer records', async () => {
    // Historical cohort fixture. Real finalization builds all participant snapshots.
    const peers: string[] = [];
    for (let i = 0; i < 49; i++) {
      const email = randomUUID() + '@example.com';
      const peer = await f.prisma.account.create({ data: {
        role: 'STUDENT', email, passwordHash: 'qa-only', status: 'ACTIVE',
        universityStudent: { create: {
          email, universityId: 'AC' + randomUUID().slice(0, 12),
          fullName: 'Private cohort ' + i, majorId: f.admin.student.majorId,
        } },
      } });
      peers.push(peer.id);
    }
    const frozen: string[] = [], dates: string[] = [];
    for (let i = 0; i < 3; i++) {
      const { id, attendee, add } = await f.fixture();
      await f.prisma.event.update({ where: { id }, data: { capacity: 50 } });
      for (const peer of peers) await add(peer);
      await f.mark(id, attendee.id).expect(200);
      expect((await f.finalize(id)).body).toMatchObject({ totalConfirmed: 50, presentCount: 1, absentCount: 49 });
      frozen.push(id);
      const legacy = await f.fixture();
      await f.prisma.event.update({ where: { id: legacy.id }, data: {
        legacyHistorical: true, registrationOpen: false, issuesCertificate: false,
        startsAt: null, endsAt: null, startDate: new Date(Date.UTC(2025, 0, i + 1)), endDate: null,
      } });
      dates.push(legacy.id);
    }
    const result = await list();
    expect(result.pagination.total).toBe(6);
    for (const id of frozen) expect(result.items.find(row => row.event.id === id)?.attendance)
      .toMatchObject({ state: 'PRESENT', finalized: true });
    dates.forEach((id, i) => {
      expect(result.items.find(row => row.event.id === id)?.event.effectiveEndAt)
        .toBe(new Date(Date.UTC(2025, 0, i + 1, 22)).toISOString());
    });
    privateFields(result, [...peers, 'Private cohort']);
  });
});
