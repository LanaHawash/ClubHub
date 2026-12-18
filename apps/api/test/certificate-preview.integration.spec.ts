import type { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { CertificateChromiumRendererService } from '../src/modules/events/certificate-chromium-renderer.service';
import { PrismaService } from '../src/shared/prisma/prisma.service';
import { assertConnectedTestDatabase } from './helpers/test-database-safety';
import { certificateActors, openCertificateApp, type Actors } from './helpers/certificate-workflow';
import { inspectChromiumPdf, breakChromiumFont } from './helpers/chromium-certificate-pdf';
import { unavailable } from './helpers/certificate-pdf';
import { customCertificate } from './helpers/custom-certificate';
import { attendee, organizer, v2 } from './helpers/certificate-rendering-samples';

jest.setTimeout(90000);

describe('Authenticated event certificate preview', () => {
  let app: INestApplication;
  let f: Actors;
  let fixture: Awaited<ReturnType<Actors['fixture']>>;
  beforeAll(async () => {
    app = await openCertificateApp();
    await assertConnectedTestDatabase(app.get(PrismaService));
  });
  beforeEach(async () => {
    f = await certificateActors(app);
    fixture = await f.fixture();
  });
  afterEach(() => { jest.restoreAllMocks(); });

  const renderer = () => app.get(CertificateChromiumRendererService);
  const design = {
    ...customCertificate('Preview workshop award'), layout: 'ribbon',
    appearance: { ...customCertificate().appearance, trimColor: '#ABCDEF' },
    showEventDate: true,
  };
  const body = { certificateConfiguration: design, participationType: 'ATTENDEE' };
  function post(input: object = body, token: string | null = f.admin.token, id = fixture.id) {
    const req = request(app.getHttpServer()).post('/events/' + id + '/certificate-configuration/preview');
    if (token !== null) req.set('Authorization', 'Bearer ' + token);
    return req.send(input);
  }

  async function state() {
    const eventId = fixture.id;
    return {
      event: await f.read(eventId),
      certificates: await f.rows(eventId),
      registrations: await f.prisma.eventRegistration.findMany({
        where: { eventId }, orderBy: { id: 'asc' },
      }),
      attendance: await f.prisma.attendance.findMany({
        where: { registration: { eventId } }, orderBy: { id: 'asc' },
      }),
    };
  }

  it.each(['ATTENDEE', 'ORGANIZER'])('renders an authoritative private %s sample without writes', async participationType => {
    const { id, event } = fixture;
    await f.joint(id);
    const before = await state();
    expect(before.event.attendanceFinalizedAt).toBeNull();
    expect(before.event.certificatesIssuedAt).toBeNull();
    expect(before.certificates).toHaveLength(0);
    const render = jest.spyOn(renderer(), 'render');
    const token = participationType === 'ATTENDEE' ? f.admin.token : f.collaborator.token;
    const response = await post({ ...body, participationType }, token)
      .expect(200)
      .expect('Content-Type', 'application/pdf')
      .expect('Content-Disposition', 'inline; filename="certificate-preview.pdf"')
      .expect('Cache-Control', 'private, no-store')
      .expect('Pragma', 'no-cache')
      .expect('X-Content-Type-Options', 'nosniff');
    expect(render).toHaveBeenCalledWith(expect.objectContaining({
      templateVersion: v2, participationType, certificateConfiguration: design,
      event: {
        title: event.title, startsAt: event.startsAt!.toISOString(),
        endsAt: event.endsAt!.toISOString(),
        startDate: event.startDate!.toISOString().slice(0, 10),
        endDate: event.endDate!.toISOString().slice(0, 10),
      },
      primaryClub: { id: f.primary.id, name: f.primary.name },
      collaboratingClubs: [{ id: f.partner.id, name: f.partner.name }],
    }));
    expect(Buffer.isBuffer(response.body)).toBe(true);
    expect(response.body.subarray(0, 5).toString()).toBe('%PDF-');
    const { text, pageCount } = await inspectChromiumPdf(response.body);
    expect(pageCount).toBe(1);
    for (const value of [
      'Sample Student', 'PREVIEW — NOT VALID', event.title, design.title,
      f.primary.name, f.partner.name, participationType === 'ATTENDEE' ? attendee : organizer,
    ]) expect(text).toContain(value);
    expect(text).not.toContain(participationType === 'ATTENDEE' ? organizer : attendee);
    expect(text).not.toContain('Recipient 0');
    expect(await state()).toStrictEqual(before);
  });

  it('rejects anonymous requests', async () => {
    await post(body, null).expect(401);
  });

  it('rejects unrelated students and administrators without accepted collaboration', async () => {
    await post(body, f.studentToken).expect(403);
    await post(body, f.collaborator.token).expect(403);
  });

  it.each(['DEANSHIP', 'SUPERVISOR', 'CLUB'] as const)('rejects %s accounts', async role => {
    const account = await f.prisma.account.create({
      data: { role, email: randomUUID() + '@example.com', status: 'ACTIVE', passwordHash: 'test-only' },
    });
    await post(body, await f.createAccessToken(account.id, role)).expect(403);
  });

  it('distinguishes malformed and unknown identifiers', async () => {
    await post(body, f.admin.token, 'invalid').expect(400);
    await post(body, f.admin.token, randomUUID()).expect(404);
  });

  it.each(['disabled', 'cancelled', 'legacy'])('rejects a %s event before rendering', async kind => {
    await f.prisma.event.update({
      where: { id: fixture.id },
      data: kind === 'disabled' ? { issuesCertificate: false }
        : kind === 'legacy' ? { legacyHistorical: true }
        : { status: 'CANCELLED', cancelledAt: new Date() },
    });
    const render = jest.spyOn(renderer(), 'render');
    const result = await post().expect(409);
    expect(result.body.code).toBe('CERTIFICATE_CONFIGURATION_NOT_APPLICABLE');
    expect(render).not.toHaveBeenCalled();
  });

  it('does not fabricate a schedule', async () => {
    await f.prisma.event.update({
      where: { id: fixture.id },
      data: { startsAt: null, endsAt: null, startDate: null, endDate: null },
    });
    const result = await post().expect(409);
    expect(result.body.code).toBe('CERTIFICATE_PREVIEW_SCHEDULE_UNAVAILABLE');
  });

  it.each([
    { certificateConfiguration: { ...design, layout: 'unknown' } },
    { certificateConfiguration: { ...design, recipientName: 'Injected' } },
    { participationType: 'SPEAKER' }, { participationType: null },
    { recipientName: 'Injected' }, { certificateNumber: 'CH-123' },
    { eventTitle: 'Injected' }, { startsAt: '2025-01-01' },
    { primaryClub: { name: 'Injected' } }, { templateVersion: v2 },
  ])('rejects invalid or client-controlled input %p', async extra => {
    const render = jest.spyOn(renderer(), 'render');
    await post({ ...body, ...extra }).expect(400);
    expect(render).not.toHaveBeenCalled();
  });

  it('allows only the normalized locked design and preserves issued snapshots', async () => {
    const { id } = fixture;
    await f.edit(id, design).expect(200);
    await f.mark(id, fixture.attendee.id).expect(200);
    await f.finalize(id);
    await f.issue(id).expect(200);
    const before = await state();
    expect(before.certificates).toHaveLength(1);
    expect(before.event.certificatesIssuedAt).not.toBeNull();
    const render = jest.spyOn(renderer(), 'render');
    const equivalent = {
      appearance: { ...design.appearance, trimColor: '#abcdef' },
      ...Object.fromEntries(Object.entries(design).filter(([key]) => key !== 'appearance').reverse()),
      title: '  ' + design.title + '  ',
    };
    const response = await post({ ...body, certificateConfiguration: equivalent }).expect(200);
    expect((await inspectChromiumPdf(response.body)).text).toContain('PREVIEW — NOT VALID');
    const changed = await post({
      ...body, certificateConfiguration: { ...design, layout: 'midnight' },
    }).expect(409);
    expect(changed.body.code).toBe('CERTIFICATE_CONFIGURATION_LOCKED');
    expect(render).toHaveBeenCalledTimes(1);
    expect(await state()).toStrictEqual(before);
  });

  it('keeps all event and recipient state intact on rendering failure', async () => {
    const before = await state();
    breakChromiumFont(renderer(), 'missing');
    const response = await post().expect(500);
    expect(response.body).toEqual(unavailable);
    expect(await state()).toStrictEqual(before);
  });
});
