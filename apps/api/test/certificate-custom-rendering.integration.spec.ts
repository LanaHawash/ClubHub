import type { INestApplication } from '@nestjs/common';
import { InternalServerErrorException } from '@nestjs/common';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import type { Prisma } from '../src/generated/prisma/client';
import { CertificatePdfService } from '../src/modules/events/certificate-pdf.service';
import { CertificateChromiumRendererService } from '../src/modules/events/certificate-chromium-renderer.service';
import { certificateActors, openCertificateApp, type Actors } from './helpers/certificate-workflow';
import { inspectChromiumPdf, breakChromiumFont } from './helpers/chromium-certificate-pdf';
import { inspectPdf, unavailable } from './helpers/certificate-pdf';
import { customCertificate } from './helpers/custom-certificate';
import { maximumDesign, attendee, organizer, v1, v2 } from './helpers/certificate-rendering-samples';

jest.setTimeout(90000);
describe('Issued custom documents', () => {
  let app: INestApplication;
  let f: Actors;
  beforeAll(async () => { app = await openCertificateApp(); });
  beforeEach(async () => { f = await certificateActors(app); });
  afterEach(() => { jest.restoreAllMocks(); });

  const pdf = () => app.get(CertificatePdfService);
  const chromium = () => app.get(CertificateChromiumRendererService);
  const path = (id: string) => f.detailPath(id) + '/download';
  async function bytes(id: string, token = f.studentToken): Promise<Buffer> {
    const res = await f.own(path(id), token).expect('Content-Type', 'application/pdf')
      .expect('X-Content-Type-Options', 'nosniff')
      .expect('Content-Disposition', 'attachment; filename="certificate-' + id + '.pdf"');
    expect(Buffer.isBuffer(res.body)).toBe(true);
    expect(Number(res.headers['content-length'])).toBe(res.body.length);
    return res.body;
  }
  async function ready(pair = false) {
    const event = await f.fixture();
    await f.joint(event.id);
    await f.mark(event.id, event.attendee.id).expect(200);
    if (pair) {
      const reg = await event.add(f.admin.account.id, 'CONFIRMED', true);
      await f.mark(event.id, reg.id).expect(200);
      await event.add(f.students[1]); // Absent despite confirmed registration.
    }
    await f.finalize(event.id);
    return event;
  }
  async function issued(design = customCertificate()) {
    const event = await ready();
    await f.edit(event.id, design).expect(200);
    await f.issue(event.id).expect(200);
    const rows = await f.rows(event.id);
    expect(rows).toHaveLength(1);
    return { event, cert: rows[0] };
  }

  it('prints the last acknowledged collaborator design for exactly the eligible official identities', async () => {
    const event = await ready(true);
    await f.edit(event.id, customCertificate('Earlier title')).expect(200);
    const design = customCertificate('Final workshop certificate');
    const update = await f.edit(event.id, design, f.collaborator.token).expect(200);
    expect(update.body.certificateConfiguration).toEqual(design);
    await f.issue(event.id, f.collaborator.token).expect(403);
    await f.empty(event.id);
    const issue = await f.issue(event.id).expect(200);
    expect(issue.body).toMatchObject({ issuedCount: 2, alreadyIssued: false });
    const rows = await f.rows(event.id);
    expect(rows).toHaveLength(2);
    const stored = await f.read(event.id);
    expect(stored.certificateConfiguration).toEqual(design);
    expect(stored.certificatesIssuedAt!.toISOString()).toBe(issue.body.issuedAt);
    expect(stored.certificatesIssuedByAccountId).toBe(f.admin.account.id);
    for (const token of [f.admin.token, f.collaborator.token]) {
      const blocked = await f.edit(event.id, customCertificate('Late'), token).expect(409);
      expect(blocked.body.code).toBe('CERTIFICATE_CONFIGURATION_LOCKED');
    }
    for (const cert of rows) {
      const ordinary = cert.registrationId === event.attendee.id;
      const name = ordinary ? 'Recipient 0' : f.admin.student.fullName;
      const token = ordinary ? f.studentToken : f.admin.token;
      expect(cert.templateVersion).toBe(v2);
      expect(cert.snapshot).toMatchObject({
        version: 2, templateVersion: v2, certificateConfiguration: design,
        recipient: { name, accountId: ordinary ? f.students[0] : f.admin.account.id },
        participation: { type: ordinary ? 'ATTENDEE' : 'ORGANIZER', registrationId: cert.registrationId },
        attendance: { id: cert.attendanceId },
      });
      const { text } = await inspectChromiumPdf(await bytes(cert.id, token));
      for (const value of [name, ordinary ? attendee : organizer, event.event.title, design.title,
        design.description, design.presentedToLabel, design.hostingInstitution, design.preparedBy,
        ...Object.values(design.presenter), ...Object.values(design.signOff),
        f.primary.name, f.partner.name, cert.certificateNumber]) {
        expect(text.replace(/\s/g, '')).toContain(value.replace(/\s/g, ''));
      }
      expect(text).not.toContain(ordinary ? organizer : attendee);
      expect(text).not.toContain(ordinary ? f.admin.student.fullName : 'Recipient 0');
      expect(text).not.toContain('Earlier title');
    }
    expect(await f.rows(event.id)).toEqual(rows);
  });

  it('freezes the design for an empty completed batch', async () => {
    const { id } = await f.fixture();
    await f.finalize(id);
    await f.edit(id, customCertificate()).expect(200);
    const first = await f.issue(id).expect(200);
    expect(first.body.issuedCount).toBe(0);
    expect(await f.rows(id)).toEqual([]);
    expect(await f.read(id)).toMatchObject({
      certificatesIssuedAt: new Date(first.body.issuedAt), certificatesIssuedByAccountId: f.admin.account.id,
      certificateConfiguration: customCertificate(),
    });
    await f.edit(id, customCertificate('Late')).expect(409);
    expect((await f.fetchConfig(id).expect(200)).body).toMatchObject({ locked: true, canEdit: false });
  });

  it('serializes a racing edit with the batch and both actual documents', async () => {
    const { id } = await ready(true);
    const old = customCertificate('Initial design'), next = customCertificate('New design');
    await f.edit(id, old).expect(200);
    const [edit] = await Promise.all([f.edit(id, next), f.issue(id).expect(200)]);
    expect([200, 409]).toContain(edit.status);
    if (edit.status === 409) expect(edit.body.code).toBe('CERTIFICATE_CONFIGURATION_LOCKED');
    const expected = edit.status === 200 ? next : old;
    expect((await f.read(id)).certificateConfiguration).toEqual(expected);
    const rows = await f.rows(id);
    expect(rows).toHaveLength(2);
    for (const row of rows) {
      expect(row.snapshot).toMatchObject({ certificateConfiguration: expected });
      const registration = await f.prisma.eventRegistration.findUniqueOrThrow({ where: { id: row.registrationId } });
      const token = registration.accountId === f.students[0] ? f.studentToken : f.admin.token;
      expect((await inspectChromiumPdf(await bytes(row.id, token))).text).toContain(expected.title);
    }
  });

  it('renders exclusively from the issued snapshot after defensive historical mutations', async () => {
    const { cert, event } = await issued();
    const original = await inspectChromiumPdf(await bytes(cert.id));
    expect(original.text).toContain('Recipient 0');
    expect(original.text).toContain(customCertificate().title);
    // Only defensive fixtures can replace an already locked event configuration.
    const replacement = customCertificate('Later design');
    replacement.presenter.affiliation = 'Different faculty';
    replacement.appearance.backgroundColor = '#001122';
    await f.prisma.event.update({ where: { id: event.id }, data: {
      title: 'Different event', certificateConfiguration: replacement, endsAt: new Date(),
    } });
    for (const club of [f.primary, f.partner]) {
      await f.prisma.club.update({ where: { id: club.id }, data: { name: 'Renamed ' + club.id } });
    }
    const account = await f.prisma.account.findUniqueOrThrow({ where: { id: f.students[0] } });
    await f.prisma.universityStudent.update({
      where: { id: account.universityStudentId! }, data: { fullName: 'Changed student' },
    });
    const render = jest.spyOn(pdf(), 'render');
    expect(await inspectChromiumPdf(await bytes(cert.id))).toEqual(original);
    expect(render).toHaveBeenCalledWith(expect.objectContaining({ certificateConfiguration: customCertificate() }));
    expect(await f.rows(event.id)).toEqual([cert]);
  });

  it('denies unauthenticated, staff and foreign owners before rendering', async () => {
    const { cert } = await issued();
    const spy = jest.spyOn(pdf(), 'isDocumentAvailable');
    const render = jest.spyOn(pdf(), 'render');
    await request(app.getHttpServer()).get(path(cert.id)).expect(401);
    await f.get(path(cert.id), await f.createAccessToken(f.deanId, 'DEANSHIP')).expect(403);
    for (const token of [f.admin.token, f.collaborator.token, await f.createAccessToken(f.students[1], 'STUDENT')]) {
      await f.get(path(cert.id), token).query({ accountId: f.students[0] }).expect(404);
    }
    expect(spy).not.toHaveBeenCalled();
    expect(render).not.toHaveBeenCalled();
  });

  it('rolls back an outage, retries once and keeps completed issuance idempotent offline', async () => {
    const { id } = await ready(true);
    await f.edit(id, customCertificate()).expect(200);
    const fault = breakChromiumFont(chromium(), 'missing');
    const failed = await f.issue(id);
    await f.empty(id);
    expect(failed.status).toBe(500);
    expect(failed.body).toEqual(unavailable);
    fault.mockRestore();
    const first = await f.issue(id).expect(200);
    expect(first.body).toMatchObject({ alreadyIssued: false, issuedCount: 2 });
    const rows = await f.rows(id);
    expect(rows).toHaveLength(2);
    const state = await f.read(id);
    expect(state.certificatesIssuedAt).toEqual(new Date(first.body.issuedAt));
    breakChromiumFont(chromium(), 'missing');
    expect((await f.issue(id).expect(200)).body).toEqual({ ...first.body, alreadyIssued: true });
    expect(await f.rows(id)).toEqual(rows);
    expect(await f.read(id)).toEqual(state);
  });

  it('does not commit a batch when a real recipient fails despite a successful synthetic probe', async () => {
    const { id } = await ready(true);
    await f.edit(id, customCertificate()).expect(200);
    const renderer = chromium();
    const original = renderer.render.bind(renderer);
    const fault = jest.spyOn(renderer, 'render').mockImplementation(async data => {
      if (data.recipientName === f.admin.student.fullName) throw new InternalServerErrorException(unavailable);
      return original(data);
    });
    expect(await renderer.isTemplateAvailable(v2)).toBe(true);
    const response = await f.issue(id);
    await f.empty(id);
    expect(response.status).toBe(500);
    expect(response.body).toEqual(unavailable);
    fault.mockRestore();
    await f.issue(id).expect(200);
    expect(await f.rows(id)).toHaveLength(2);
  });

  it('serves historical PDFs and checks each version only once per mixed list request', async () => {
    const { cert } = await issued();
    const a = await issued(), b = await issued();
    // Simulate an existing historical row, including its matching template metadata.
    const legacy = JSON.parse(JSON.stringify(cert.snapshot));
    delete legacy.certificateConfiguration;
    legacy.version = 1;
    legacy.templateVersion = v1;
    await f.prisma.certificate.update({ where: { id: cert.id }, data: { templateVersion: v1, snapshot: legacy } });
    const historical = inspectPdf(await bytes(cert.id)).text;
    expect(historical).toContain('Certificate of Participation');
    expect(historical).toContain('Recipient 0');
    expect(historical).not.toContain(customCertificate().title);
    const checks = jest.spyOn(pdf(), 'isDocumentAvailable');
    for (const available of [true, false]) {
      if (!available) breakChromiumFont(chromium(), 'missing');
      checks.mockClear();
      const { body } = await f.own(f.listPath);
      expect(body.items).toHaveLength(3);
      for (const current of [cert, a.cert, b.cert]) {
        expect(body.items).toContainEqual(expect.objectContaining({
          id: current.id, documentAvailable: current.id === cert.id || available,
        }));
      }
      expect(checks.mock.calls.map(([version]) => version).sort()).toEqual([v1, v2]);
    }
  });

  it('does no readiness work for an empty owner list', async () => {
    const checks = jest.spyOn(pdf(), 'isDocumentAvailable');
    expect((await f.own(f.listPath)).body.items).toEqual([]);
    expect(checks).not.toHaveBeenCalled();
  });

  it('does not leak malformed design data or reach the renderer', async () => {
    const { cert } = await issued();
    const secret = randomUUID();
    const snapshot = cert.snapshot as Prisma.InputJsonObject;
    await f.prisma.certificate.update({ where: { id: cert.id }, data: {
      snapshot: { ...snapshot, certificateConfiguration: { ...customCertificate(), recipientName: secret } },
    } });
    const spy = jest.spyOn(chromium(), 'render');
    for (const route of [f.listPath, f.detailPath(cert.id), path(cert.id)]) {
      const response = await f.get(route).expect(500);
      expect(response.body.code).toBe('CERTIFICATE_SNAPSHOT_INVALID');
      expect(response.text).not.toContain(secret);
      expect(response.text).not.toContain(cert.certificateNumber);
    }
    expect(spy).not.toHaveBeenCalled();
  });

  it('delivers a one-page maximum configuration without truncating the body or footer', async () => {
    const design = maximumDesign();
    const { cert } = await issued(design);
    const { text } = await inspectChromiumPdf(await bytes(cert.id));
    for (const item of [design.title, design.description, design.presenter.name, design.signOff.affiliation,
      design.preparedBy, design.hostingInstitution, cert.certificateNumber]) {
      expect(text.replace(/\s/g, '')).toContain(item.replace(/\s/g, ''));
    }
  });
});
