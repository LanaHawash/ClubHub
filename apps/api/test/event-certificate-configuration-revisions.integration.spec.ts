import type { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { getLocalBoardDate } from '../src/shared/membership/board-term';
import { isDeepStrictEqual } from 'node:util';
import request from 'supertest';
import { EventManagementService } from '../src/modules/events/event-management.service';
import { EventApprovalService } from '../src/modules/events/event-approval.service';
import { EventRevisionsService } from '../src/modules/events/event-revisions.service';
import { EventRegistrationsService } from '../src/modules/events/event-registrations.service';
import { EventPaymentsService } from '../src/modules/payments/event-payments.service';
import { createDefaultCertificateConfiguration as defaults } from '../src/shared/events/event-certificate-configuration';
import { customCertificate } from './helpers/custom-certificate';
import { openCertificateApp, certificateActors, type Actors } from './helpers/certificate-workflow';

jest.setTimeout(60000);
describe('Certificate configuration during event revisions', () => {
  let app: INestApplication;
  let f: Actors;
  let reviewer: string;
  let revisions: EventRevisionsService;
  beforeAll(async () => {
    app = await openCertificateApp();
    revisions = app.get(EventRevisionsService);
  });

  beforeEach(async () => {
    f = await certificateActors(app);
    // Same supervisor covers both clubs. The approval workflow groups that reviewer.
    const faculty = await f.prisma.faculty.create({ data: { name: 'Reviewer ' + randomUUID() } });
    const account = await f.prisma.account.create({ data: {
      role: 'SUPERVISOR', status: 'ACTIVE', passwordHash: 'test-only',
      email: randomUUID() + '@example.com',
    } });
    reviewer = account.id;
    const profile = await f.prisma.supervisorProfile.create({ data: {
      fullName: 'Configuration reviewer', accountId: reviewer, facultyId: faculty.id,
    } });
    await f.prisma.club.updateMany({
      where: { id: { in: [f.primary.id, f.partner.id] } }, data: { supervisorId: profile.id },
    });
  });

  async function publish(enabled = true) {
    const response = await f.create({
      ...f.content(), issuesCertificate: enabled,
      ...(enabled ? { certificateConfiguration: customCertificate() } : {}),
    }).expect(201);
    const id: string = response.body.id;
    await app.get(EventManagementService).submitEvent(id, f.admin.account.id, 1);
    const decisions = app.get(EventApprovalService);
    for (const actor of [reviewer, f.deanId]) {
      await decisions.decide(id, actor, { expectedRevision: 1, expectedRound: 1 }, 'APPROVED');
    }
    expect((await f.read(id)).status).toBe('PUBLISHED');
    return id;
  }

  async function propose(id: string, enabled: boolean, clubs: string[] = []) {
    const e = await f.read(id);
    return revisions.createDraft(id, f.admin.account.id, {
      baseRevision: e.revision, startsAt: e.startsAt!.toISOString(),
      endsAt: e.endsAt?.toISOString() ?? null,
      registrationDeadlineAt: e.registrationDeadlineAt?.toISOString() ?? null,
      deliveryMode: e.deliveryMode!, location: e.deliveryMode === 'ONLINE' ? 'Online workshop' : 'Room ' + e.revision,
      capacity: (e.capacity ?? 50) + 1, issuesCertificate: enabled, collaboratingClubIds: clubs,
    });
  }

  const candidate = (id: string) => f.prisma.eventRevision.findUniqueOrThrow({ where: { id } });
  const submit = (id: string, revision: string) =>
    revisions.submitRevision(id, revision, f.admin.account.id);
  const approve = (id: string, revision: string, actor: string) =>
    revisions.decideRevision(id, revision, actor, 'APPROVE');

  async function apply(id: string, revision: string) {
    expect((await candidate(revision)).state).toBe('PENDING_APPROVAL');
    await approve(id, revision, reviewer);
    await approve(id, revision, f.deanId);
    const applied = await candidate(revision);
    expect(applied.state).toBe('APPLIED');
    expect((await f.read(id)).revision).toBe(applied.proposedRevision);
  }

  async function protectedState(id: string) {
    const { updatedAt, certificateConfiguration, ...event } = await f.read(id);
    void updatedAt;
    void certificateConfiguration;
    const where = { eventId: id };
    const orderBy = { id: 'asc' as const };
    return {
      event,
      approvals: await f.prisma.eventApproval.findMany({ where, orderBy }),
      revisions: await f.prisma.eventRevision.findMany({ where, orderBy }),
      clubs: await f.prisma.eventClub.findMany({ where, orderBy }),
      registrations: await f.prisma.eventRegistration.findMany({
        where, orderBy, include: {
          payments: { orderBy }, invitations: { orderBy }, attendanceRecords: { orderBy },
        },
      }),
    };
  }

  it('keeps the latest independently edited design through an ordinary save', async () => {
    const dto = f.content();
    const { body } = await f.create({ ...dto, certificateConfiguration: customCertificate() }).expect(201);
    const design = customCertificate('Independent design');
    await f.edit(body.id, design).expect(200);
    await request(app.getHttpServer()).put('/events/' + body.id)
      .set('Authorization', 'Bearer ' + f.admin.token)
      .send({ ...dto, expectedRevision: 1, description: 'New public text' }).expect(200);
    expect(await f.read(body.id)).toMatchObject({
      revision: 2, description: 'New public text', certificateConfiguration: design,
    });
  });

  it('keeps the live configuration through submission, partial approval and application', async () => {
    const id = await publish();
    const draft = await propose(id, true);
    expect((await f.read(id)).certificateConfiguration).toEqual(customCertificate());
    await submit(id, draft.id);
    expect((await candidate(draft.id)).state).toBe('PENDING_APPROVAL');
    expect((await f.read(id)).certificateConfiguration).toEqual(customCertificate());
    await approve(id, draft.id, reviewer);
    const before = await protectedState(id);
    const latest = customCertificate('Edited during review');
    await f.edit(id, latest).expect(200);
    expect(await protectedState(id)).toEqual(before);
    await approve(id, draft.id, f.deanId);
    expect((await candidate(draft.id)).state).toBe('APPLIED');
    expect(await f.read(id)).toMatchObject({
      revision: draft.proposedRevision, issuesCertificate: true, certificateConfiguration: latest,
    });
  });

  it('initializes defaults only on approval when enabling a noncertificate event', async () => {
    const id = await publish(false);
    const draft = await propose(id, true);
    await submit(id, draft.id);
    expect(await f.read(id)).toMatchObject({ issuesCertificate: false, certificateConfiguration: null });
    await f.edit(id, customCertificate()).expect(409);
    await apply(id, draft.id);
    expect(await f.read(id)).toMatchObject({ issuesCertificate: true, certificateConfiguration: defaults() });
  });

  it('clears the design only on approved disable and never resurrects it on re-enable', async () => {
    const id = await publish();
    const disable = await propose(id, false);
    await submit(id, disable.id);
    expect((await f.read(id)).certificateConfiguration).toEqual(customCertificate());
    await apply(id, disable.id);
    expect(await f.read(id)).toMatchObject({ issuesCertificate: false, certificateConfiguration: null });
    await f.fetchConfig(id).expect(409);
    const enable = await propose(id, true);
    await submit(id, enable.id);
    await apply(id, enable.id);
    expect((await f.read(id)).certificateConfiguration).toEqual(defaults());
  });

  it.each(['reject', 'withdraw'])('does not apply pending disable on %s', async action => {
    const id = await publish();
    const draft = await propose(id, false);
    await submit(id, draft.id);
    const design = customCertificate('Still active');
    await f.edit(id, design).expect(200);
    if (action === 'reject') {
      await revisions.decideRevision(id, draft.id, reviewer, 'REJECT', 'Keep the original venue');
    } else {
      await revisions.withdrawRevision(id, draft.id, f.admin.account.id);
    }
    expect((await candidate(draft.id)).state).toBe(action === 'reject' ? 'REJECTED' : 'SUPERSEDED');
    expect(await f.read(id)).toMatchObject({
      revision: 1, issuesCertificate: true, certificateConfiguration: design,
    });
  });

  it('uses approved collaboration membership until each replacement is applied', async () => {
    const id = await publish();
    const join = await propose(id, true, [f.partner.id]);
    await submit(id, join.id);
    const partnerEdit = () => f.edit(id, customCertificate('Partner design'), f.collaborator.token);
    await partnerEdit().expect(403);
    await revisions.decideCollaboration(id, join.id, f.partner.id, f.collaborator.account.id, 'ACCEPT');
    await partnerEdit().expect(403);
    await apply(id, join.id);
    await partnerEdit().expect(200);
    const remove = await propose(id, true);
    await submit(id, remove.id);
    await f.edit(id, customCertificate('Last approved edit'), f.collaborator.token).expect(200);
    await apply(id, remove.id);
    await partnerEdit().expect(403);
    expect((await f.read(id)).certificateConfiguration).toEqual(customCertificate('Last approved edit'));
  });

  it('does not start approval or alter a real paid registration and its live QR invitation', async () => {
    const id = await publish();
    const reg = await app.get(EventRegistrationsService).register(id, f.students[0]);
    const payments = app.get(EventPaymentsService);
    const selected = await payments.selectCashPayment(f.students[0], reg.id);
    await payments.confirmCashPayment(f.admin.account.id, id, selected.payment.id);
    const state = await protectedState(id);
    const row = state.registrations.find(r => r.id === reg.id)!;
    expect(row.status).toBe('CONFIRMED');
    expect(row.payments.some(p => p.status === 'CONFIRMED')).toBe(true);
    expect(row.invitations.some(i => i.kind === 'QR' && !i.revokedAt)).toBe(true);
    await f.edit(id, customCertificate('Design change only')).expect(200);
    expect(isDeepStrictEqual(await protectedState(id), state)).toBe(true);
  });

  it('preserves frozen attendance and approval identity across a design-only edit', async () => {
    const e = await f.fixture();
    await f.mark(e.id, e.attendee.id).expect(200);
    await f.finalize(e.id);
    const state = await protectedState(e.id);
    expect(state.event.attendanceFinalizedAt).toBeInstanceOf(Date);
    expect(state.registrations[0].attendanceRecords).toHaveLength(1);
    await f.edit(e.id, customCertificate()).expect(200);
    expect(await protectedState(e.id)).toEqual(state);
  });

  it('refuses a material proposal against a concluded issued event and preserves snapshots', async () => {
    const e = await f.fixture();
    await f.mark(e.id, e.attendee.id).expect(200);
    await f.finalize(e.id);
    await f.edit(e.id, customCertificate()).expect(200);
    await f.issue(e.id).expect(200);
    const records = await f.rows(e.id);
    expect(records).toHaveLength(1);
    await expect(propose(e.id, true)).rejects.toMatchObject({ response: { code: 'EVENT_REVISION_NOT_ALLOWED' } });
    await f.edit(e.id, defaults()).expect(409);
    expect(await f.rows(e.id)).toEqual(records);
    expect((await f.read(e.id)).certificateConfiguration).toEqual(customCertificate());
  });

  it.each([true, false])('guards a defensive future issued event when candidate enabled=%s', async enabled => {
    const { id, attendee } = await f.fixture();
    await f.mark(id, attendee.id).expect(200);
    await f.finalize(id);
    await f.edit(id, customCertificate()).expect(200);
    await f.issue(id).expect(200);
    const issued = await f.read(id);
    const records = await f.rows(id);
    expect(records).toHaveLength(1);
    expect(issued.certificatesIssuedAt).not.toBeNull();
    // Defensive only. Real issuance requires a concluded event. Shift the live
    // schedule to reach promotion without manufacturing certificates or approvals.
    const future = f.content();
    const startsAt = new Date(future.startsAt), endsAt = new Date(future.endsAt);
    await f.prisma.event.update({ where: { id }, data: {
      startsAt, endsAt, startDate: getLocalBoardDate(startsAt), endDate: getLocalBoardDate(endsAt),
      registrationDeadlineAt: new Date(future.registrationDeadlineAt),
    } });
    const draft = await propose(id, enabled);
    await submit(id, draft.id);
    await approve(id, draft.id, reviewer);
    await f.edit(id, defaults()).expect(409);
    if (enabled) {
      await approve(id, draft.id, f.deanId);
      expect((await candidate(draft.id)).state).toBe('APPLIED');
    } else {
      await expect(approve(id, draft.id, f.deanId)).rejects.toMatchObject({
        response: { code: 'CERTIFICATE_CONFIGURATION_LOCKED' },
      });
      expect((await candidate(draft.id)).state).toBe('PENDING_APPROVAL');
    }
    expect(await f.read(id)).toMatchObject({
      issuesCertificate: true, certificateConfiguration: customCertificate(),
      certificatesIssuedAt: issued.certificatesIssuedAt, certificatesIssuedByAccountId: f.admin.account.id,
    });
    expect(await f.rows(id)).toEqual(records);
  });
});
