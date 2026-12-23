import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { messagingSuite } from './messaging';
import { AnnouncementsService } from '../../src/modules/announcements/announcements.service';
import { AnnouncementAudienceService } from '../../src/modules/announcements/announcement-audience.service';
import { assertConnectedTestDatabase } from './test-database-safety';

export const pub = '/announcements',
  manage = pub + '/manage',
  origin = 'http://localhost:5173';
export const draft = {
  title: 'Campus notice',
  content: 'Public information',
  category: 'GENERAL' as const,
  targetAll: true,
};
export type Method = 'get' | 'post' | 'patch' | 'delete';
type Core = Awaited<ReturnType<ReturnType<typeof messagingSuite>>>;
async function prepare(f: Core) {
  const { app, db, dean, sign } = f;
  const b = await f.staff('DEANSHIP'),
    supervisor = await f.staff('SUPERVISOR');
  const clubUser = await db.account.create({
    data: {
      email: randomUUID() + '@example.test',
      passwordHash: 'fixture',
      role: 'CLUB',
    },
  });
  const faculty = await db.faculty.create({ data: { name: randomUUID() } });
  const major = await db.major.create({
    data: { facultyId: faculty.id, name: randomUUID() },
  });
  const service = app.get(AnnouncementsService),
    audience = app.get(AnnouncementAudienceService);
  const auth = (id: string, role = 'DEANSHIP') => 'Bearer ' + sign(id, role);
  const A = auth(dean.id),
    B = auth(b.id);
  const api = request(app.getHttpServer());
  function http(
    method: Method,
    path: string,
    body?: object,
    header: string | null = A,
  ) {
    const req = api[method](path).set('Origin', origin);
    if (header !== null) req.set('Authorization', header);
    if (body !== undefined) req.send(body);
    return req;
  }
  const snapshot = () =>
    db.announcement.findMany({
      orderBy: { id: 'asc' },
      include: {
        roleTargets: { orderBy: { role: 'asc' } },
        facultyTargets: { orderBy: { facultyId: 'asc' } },
        majorTargets: { orderBy: { majorId: 'asc' } },
      },
    });
  async function reject(
    method: Method,
    path: string,
    body?: object,
    status = 400,
    header: string | null = A,
  ) {
    const before = await snapshot();
    const r = await http(method, path, body, header);
    expect({ status: r.status, rows: await snapshot() }).toEqual({
      status,
      rows: before,
    });
    expect(r.text).not.toMatch(
      /PrismaClient|passwordHash|stackTrace|SELECT .* FROM|Campus notice/,
    );
  }
  const create = (data: object = {}) =>
    service.createDraft(dean.id, { ...draft, ...data });
  const publish = async (data: object = {}) =>
    service.publish(b.id, (await create(data)).id);
  return {
    ...f,
    createConversationForTest: f.create,
    serviceForMessages: f.service,
    b,
    supervisor,
    clubUser,
    faculty,
    major,
    service,
    audience,
    auth,
    A,
    B,
    http,
    snapshot,
    reject,
    create,
    publish,
  };
}
export function announcementSuite() {
  const setup = messagingSuite((app) =>
    app.enableCors({ origin, credentials: true }),
  );
  let f: Awaited<ReturnType<typeof prepare>>;
  beforeAll(async () => {
    f = await prepare(await setup());
  });
  beforeEach(async () => {
    await assertConnectedTestDatabase(f.db);
    // Remove replacement leaves first to respect the historical RESTRICT key.
    while (
      (
        await f.db.announcement.deleteMany({
          where: { nextAnnouncement: null },
        })
      ).count
    ) {}
  });
  return () => f;
}
