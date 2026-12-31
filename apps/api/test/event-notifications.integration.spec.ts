import { randomUUID } from 'node:crypto';
import type { Prisma } from '../src/generated/prisma/client';
import { EventNotificationsService } from '../src/modules/events/event-notifications.service';
import { notifyPendingCapacityReached } from '../src/shared/events/event-capacity-notifications';
import { persistEventNotifications } from '../src/shared/events/event-notification-persistence';
import { notifyEventTransition } from '../src/shared/events/event-transition-notifications';
import { PrismaService } from '../src/shared/prisma/prisma.service';
import { notifyPendingCapacityReached as referenceCapacity } from './helpers/notification-reference-capacity';
import { notifyEventTransition as referenceTransition } from './helpers/notification-reference-transition';
import {
  createClub,
  createStudents,
  eventData,
  notificationTime,
  transition,
} from './helpers/notification-fixtures';
import { trackTestDatabaseResource } from './helpers/test-database-resource';
import { assertConnectedTestDatabase } from './helpers/test-database-safety';
import { buildEventNotificationDedupKey } from '../src/shared/events/event-notification-persistence';
import {
  ClubAdminAssignmentsService,
} from '../src/modules/clubs/club-admin-assignments.service';
describe('optimized event notifications in PostgreSQL', () => {
  let prisma: PrismaService;
  let eventId: string;
  let eventClubId: string;
  let collaboratingClubId: string;
  let additionalClubId: string;
  let eligible: { id: string; accountId: string }[];
  let accountIds: string[];
  let deanship: string;
  let supervisor: string;
  let disabledDeanship: string;

  beforeAll(async () => {
    prisma = trackTestDatabaseResource(new PrismaService(), (client) =>
      client.$disconnect(),
    );
    await assertConnectedTestDatabase(prisma);
    await prisma.$transaction(async (tx) => {
      const { accounts, faculty } = await createStudents(tx, 13);
      accountIds = accounts.map((account) => account.id);
      const special = (
        email: string,
        role: 'DEANSHIP' | 'SUPERVISOR' | 'STUDENT',
        status: 'ACTIVE' | 'DISABLED' = 'ACTIVE',
      ) =>
        tx.account.create({
          data: {
            email: `${email}@example.com`,
            role,
            status,
            passwordHash: 'test-only',
          },
        });
      deanship = (await special('notification-deanship', 'DEANSHIP')).id;
      disabledDeanship = (
        await special('notification-disabled-deanship', 'DEANSHIP', 'DISABLED')
      ).id;
      supervisor = (await special('notification-supervisor', 'SUPERVISOR')).id;
      const missingStudent = (
        await special('notification-missing-student', 'STUDENT')
      ).id;
      const profile = await tx.supervisorProfile.create({
        data: {
          accountId: supervisor,
          facultyId: faculty.id,
          fullName: 'Fixture supervisor',
        },
      });
      eventClubId = (await createClub(tx, 'notification-primary')).id;
      collaboratingClubId = (await createClub(tx, 'notification-collaborator'))
        .id;
      additionalClubId = (await createClub(tx, 'notification-additional')).id;
      await tx.club.update({
        where: { id: collaboratingClubId },
        data: { supervisorId: profile.id },
      });
      eventId = (
        await tx.event.create({ data: eventData(eventClubId, 'Capacity') })
      ).id;
      const unrelated = await tx.event.create({
        data: eventData(eventClubId, 'Unrelated'),
      });
      await tx.eventClub.create({
        data: {
          eventId,
          clubId: collaboratingClubId,
          status: 'ACCEPTED',
          acceptedRevision: 1,
          invitedByAccountId: deanship,
        },
      });
      const register = (
        accountId: string,
        overrides: Partial<Prisma.EventRegistrationUncheckedCreateInput> = {},
      ) =>
        tx.eventRegistration.create({
          data: {
            eventId,
            accountId,
            status: 'PENDING_PAYMENT',
            paymentStatus: 'PENDING',
            amountDue: '15.00',
            paymentDeadlineAt: new Date('2026-12-30T12:00:00Z'),
            ...overrides,
          },
        });
      eligible = [await register(accountIds[0]), await register(accountIds[1])];
      await register(accountIds[2], {
        status: 'CONFIRMED',
        paymentStatus: 'PAID',
      });
      await register(accountIds[3], { status: 'CANCELLED' });
      await register(accountIds[4], { status: 'EXPIRED' });
      await register(accountIds[5], {
        participationType: 'ORGANIZER',
        amountDue: '0',
      });
      await register(accountIds[6]);
      await tx.account.update({
        where: { id: accountIds[6] },
        data: { status: 'DISABLED' },
      });
      await register(missingStudent);
      await register(accountIds[7], { eventId: unrelated.id });
      await tx.payment.create({
        data: {
          eventRegistrationId: eligible[0].id,
          eventRegistrationGeneration: 1,
          amount: '15.00',
          method: 'IN_PERSON',
          provider: 'MANUAL',
          status: 'AWAITING_CASH',
        },
      });
      for (const [index, clubId, type] of [
        [8, eventClubId, 'active'],
        [9, collaboratingClubId, 'active'],
        [10, additionalClubId, 'active'],
        [11, eventClubId, 'expired'],
        [12, eventClubId, 'revoked'],
      ] as const) {
        const account = accounts[index];
        const appointment = await tx.boardAppointment.create({
          data: {
            clubId,
            studentId: account.universityStudentId,
            position: 'President',
            startDate: new Date('2026-01-01Z'),
            endDate: new Date(
              type === 'expired' ? '2026-12-01Z' : '2027-01-01Z',
            ),
          },
        });
        await tx.membership.create({
          data: {
            clubId,
            studentId: account.universityStudentId,
            activatedAt: new Date('2026-01-01Z'),
            expiresAt: new Date('2027-01-01Z'),
          },
        });
        await tx.clubAdminAssignment.create({
          data: {
            clubId,
            accountId: account.id,
            boardAppointmentId: appointment.id,
            position: index === 11 ? 'SECOND_ADMIN' : 'PRESIDENT',
            assignedById: deanship,
            ...(type === 'revoked'
              ? { revokedAt: notificationTime, revokedById: deanship }
              : {}),
          },
        });
      }
    });
  });

  it('matches checkpoint capacity recipients and content, preserves business rows, and deduplicates per transition', async () => {
    await prisma.$transaction(async (tx) => {
      const registrations = () =>
        tx.eventRegistration.findMany({
          where: { eventId },
          orderBy: { id: 'asc' },
          include: { payments: true },
        });
      const notices = () =>
        tx.eventNotification.findMany({
          where: { eventId, kind: transition.kind },
          orderBy: { recipientAccountId: 'asc' },
        });
      const oldRows = await registrations();
      await referenceCapacity(tx, eventId, 'compare', notificationTime);
      const before = await notices();
      await tx.eventNotification.deleteMany({
        where: { id: { in: before.map((row) => row.id) } },
      });
      await notifyPendingCapacityReached(
        tx,
        eventId,
        'compare',
        notificationTime,
      );
      const after = await notices();
      expect(after.map(({ id: _id, ...row }) => row)).toEqual(
  before.map(({ id: _id, ...row }) => ({
    ...row,
    context: 'PERSONAL',
    contextClubId: null,
    dedupKey: buildEventNotificationDedupKey({
      recipientAccountId: row.recipientAccountId,
      eventId,
      kind: transition.kind,
transitionId: 'capacity:compare',
      context: 'PERSONAL',
      contextClubId: null,
    }),
  })),
);
      expect(
        after.map((row) => [row.recipientAccountId, row.targetReference]),
      ).toEqual(
        [...eligible]
          .sort((a, b) => a.accountId.localeCompare(b.accountId))
          .map((row) => [row.accountId, `event-registration:${row.id}`]),
      );
      await notifyPendingCapacityReached(tx, eventId, 'compare', new Date());
      expect(await notices()).toEqual(after);
      await notifyPendingCapacityReached(
        tx,
        eventId,
        'reopened-and-refilled',
        notificationTime,
      );
      expect(await notices()).toHaveLength(4);
      expect(await registrations()).toEqual(oldRows);
      await tx.eventNotification.deleteMany({
        where: { eventId, kind: transition.kind },
      });
    });
  });

  it('rolls back capacity notices with a failing business transaction', async () => {
    const event = await prisma.event.findUniqueOrThrow({
      where: { id: eventId },
    });
    await expect(
      prisma.$transaction(async (tx) => {
        await tx.event.update({
          where: { id: eventId },
          data: { title: 'rolled back' },
        });
        await notifyPendingCapacityReached(
          tx,
          eventId,
          'rolled-back',
          notificationTime,
        );
        expect(await tx.eventNotification.count({ where: { eventId } })).toBe(
          2,
        );
        throw new Error('fixture rollback');
      }),
    ).rejects.toThrow('fixture rollback');
    expect(await prisma.eventNotification.count({ where: { eventId } })).toBe(
      0,
    );
    expect(
      await prisma.event.findUniqueOrThrow({ where: { id: eventId } }),
    ).toEqual(event);
  });

  it('excludes an account disabled after lookup and before persistence in both implementations', async () => {
    const accountId = eligible[0].accountId;
    const run = (notify: typeof notifyPendingCapacityReached, name: string) =>
      prisma.$transaction(
        async (tx) => {
          const wrapped = {
            eventRegistration: {
              findMany: async (args: Prisma.EventRegistrationFindManyArgs) => {
                const rows = await tx.eventRegistration.findMany(args);
                await prisma.account.update({
                  where: { id: accountId },
                  data: { status: 'DISABLED' },
                });
                return rows;
              },
              findUniqueOrThrow: tx.eventRegistration.findUniqueOrThrow.bind(
                tx.eventRegistration,
              ),
            },
            account: tx.account,
            eventNotification: tx.eventNotification,
            $executeRaw: tx.$executeRaw.bind(tx),
          } as unknown as Prisma.TransactionClient;
          await notify(wrapped, eventId, name, notificationTime);
          const rows = await tx.eventNotification.findMany({
            where: { eventId },
          });
          await tx.eventNotification.deleteMany({ where: { eventId } });
          return rows.map((row) => row.recipientAccountId).sort();
        },
        { isolationLevel: 'ReadCommitted' },
      );

    try {
      expect(await run(referenceCapacity, 'checkpoint-race')).toEqual([
        eligible[1].accountId,
      ]);
      await prisma.account.update({
        where: { id: accountId },
        data: { status: 'ACTIVE' },
      });
      expect(await run(notifyPendingCapacityReached, 'optimized-race')).toEqual(
        [eligible[1].accountId],
      );
    } finally {
      await prisma.account.update({
        where: { id: accountId },
        data: { status: 'ACTIVE' },
      });
    }
  });

  it('resolves primary, participating, and additional admins and deduplicates all requested groups', async () => {
    await prisma.$transaction(async (tx) => {
      const notices = () =>
        tx.eventNotification.findMany({
          where: { eventId },
          orderBy: { recipientAccountId: 'asc' },
        });
      const inputs = [
        { flags: { includePrimaryAdmins: true }, expected: [accountIds[8]] },
        {
          flags: { includeParticipatingAdmins: true },
          expected: [accountIds[8], accountIds[9]],
        },
        {
          flags: { additionalClubAdminIds: [additionalClubId] },
          expected: [accountIds[10]],
        },
        {
          flags: {
            includePrimaryAdmins: true,
            includeParticipatingAdmins: true,
            includeParticipatingSupervisors: true,
            includeConfirmedParticipants: true,
            includeDeanship: true,
            accountIds: [
              deanship,
              disabledDeanship,
              accountIds[2],
              accountIds[8],
            ],
            additionalClubAdminIds: [
              eventClubId,
              collaboratingClubId,
              additionalClubId,
              additionalClubId,
            ],
          },
          expected: [
            accountIds[2],
            accountIds[8],
            accountIds[9],
            accountIds[10],
            supervisor,
            deanship,
          ],
        },
      ];
     for (const { flags, expected } of inputs) {
  const input = { ...transition, eventId, ...flags };

  await referenceTransition(tx, input);
  const before = await notices();

  await tx.eventNotification.deleteMany({
    where: { eventId },
  });

  await notifyEventTransition(tx, input);
  const after = await notices();

  // Preserve the original recipient coverage.
  expect(
    [...new Set(after.map((row) => row.recipientAccountId))].sort(),
  ).toEqual([...expected].sort());

  const expectedContexts: Array<{
    recipientAccountId: string;
    context: 'PERSONAL' | 'CLUB_ADMIN' | 'STAFF';
    contextClubId: string | null;
  }> = [];

  if (flags.includePrimaryAdmins || flags.includeParticipatingAdmins) {
    expectedContexts.push({
      recipientAccountId: accountIds[8],
      context: 'CLUB_ADMIN',
      contextClubId: eventClubId,
    });
  }

  if (flags.includeParticipatingAdmins) {
    expectedContexts.push({
      recipientAccountId: accountIds[9],
      context: 'CLUB_ADMIN',
      contextClubId: collaboratingClubId,
    });
  }

  if (flags.additionalClubAdminIds?.includes(additionalClubId)) {
    expectedContexts.push({
      recipientAccountId: accountIds[10],
      context: 'CLUB_ADMIN',
      contextClubId: additionalClubId,
    });
  }

  if (flags.includeConfirmedParticipants) {
    expectedContexts.push(
      {
        recipientAccountId: accountIds[2],
        context: 'PERSONAL',
        contextClubId: null,
      },
      {
        recipientAccountId: accountIds[8],
        context: 'PERSONAL',
        contextClubId: null,
      },
    );
  }

  if (flags.includeParticipatingSupervisors) {
    expectedContexts.push({
      recipientAccountId: supervisor,
      context: 'STAFF',
      contextClubId: null,
    });
  }

  if (flags.includeDeanship) {
    expectedContexts.push({
      recipientAccountId: deanship,
      context: 'STAFF',
      contextClubId: null,
    });
  }

  expect(after).toHaveLength(expectedContexts.length);

  for (const expectedContext of expectedContexts) {
    const reference = before.find(
      (row) =>
        row.recipientAccountId ===
        expectedContext.recipientAccountId,
    );

    expect(reference).toBeDefined();

    const { id: _id, ...referenceContent } = reference!;

    expect(after).toContainEqual(
      expect.objectContaining({
        ...referenceContent,
        ...expectedContext,
        dedupKey: buildEventNotificationDedupKey({
          ...expectedContext,
          eventId,
          kind: input.kind,
          transitionId: input.transitionId,
        }),
      }),
    );
  }

  // Replaying the same transition must not create duplicates.
  await notifyEventTransition(tx, input);

  expect(await notices()).toHaveLength(after.length);

  expect(
    (await notices()).map((row) => row.id).sort(),
  ).toEqual(after.map((row) => row.id).sort());

  await tx.eventNotification.deleteMany({
    where: { eventId },
  });
}
    });
  });

  it('preserves durable rows on retry and enforces ownership, filters, counts, and pagination', async () => {
    const [owner, other] = accountIds;
    const service = new EventNotificationsService(
  prisma,
  new ClubAdminAssignmentsService(prisma),
)
   const input = {
  ...transition,
  context: 'PERSONAL' as const,
  eventId,
  targetReference: `event:${eventId}`,
};
    await persistEventNotifications(prisma, {
      ...input,
      recipientAccountIds: [],
    });
    expect(await prisma.eventNotification.count({ where: { eventId } })).toBe(
      0,
    );
    await persistEventNotifications(prisma, {
      ...input,
      recipientAccountIds: [owner],
    });
    const first = await prisma.eventNotification.findFirstOrThrow({
      where: { eventId, recipientAccountId: owner },
    });
    await persistEventNotifications(prisma, {
      ...input,
      transitionId: randomUUID(),
      recipientAccountIds: [owner, other, other],
    });
    await persistEventNotifications(prisma, {
      ...input,
      transitionId: randomUUID(),
      recipientAccountIds: [owner],
      occurredAt: new Date(notificationTime.getTime() + 1000),
    });
    const all = await service.listOwnNotifications(owner, { state: 'ALL' });
    const otherInbox = await service.listOwnNotifications(other, {
      state: 'ALL',
    });
    expect(all).toMatchObject({
      total: 3,
      unreadCount: 3,
      page: 1,
      limit: 20,
      state: 'ALL',
    });
    expect(otherInbox.total).toBe(1);
    expect(all.items.map((row) => row.id)).not.toContain(
      otherInbox.items[0].id,
    );
    expect(all.items[0].createdAt.getTime()).toBe(
      notificationTime.getTime() + 1000,
    );
    expect(all.items.slice(1).map((row) => row.id)).toEqual(
      all.items
        .slice(1)
        .map((row) => row.id)
        .sort(),
    );
    expect(
      (await service.listOwnNotifications(owner, { page: 2, limit: 1 })).items,
    ).toEqual([all.items[1]]);
    // Mark the single-recipient transition and retry it through the shared bulk path.
    await expect(
      service.markOwnNotificationRead(first.id, other),
    ).rejects.toThrow('Notification not found');
    const read = await service.markOwnNotificationRead(first.id, owner);
    expect(read).toMatchObject({
      isRead: true,
      alreadyRead: false,
      readAt: expect.any(Date),
    });
    await persistEventNotifications(prisma, {
      ...input,
      title: 'replacement',
      body: 'replacement',
      occurredAt: new Date(),
      recipientAccountIds: [owner, other, owner],
    });
    expect(
      await prisma.eventNotification.findUniqueOrThrow({
        where: { id: first.id },
      }),
    ).toEqual({ ...first, readAt: read.readAt });
    expect(await service.markOwnNotificationRead(first.id, owner)).toEqual({
      ...read,
      alreadyRead: true,
    });
    const readInbox = await service.listOwnNotifications(owner, {
      state: 'READ',
    });
    expect(readInbox).toMatchObject({
      total: 1,
      unreadCount: 2,
      items: [{ id: first.id, isRead: true }],
    });
    const unread = await service.listOwnNotifications(owner, {
      state: 'UNREAD',
    });
    expect(unread).toMatchObject({ total: 2, unreadCount: 2 });
    expect(unread.items.map((row) => row.id)).toEqual(
      all.items.filter((row) => row.id !== first.id).map((row) => row.id),
    );
    expect(Object.keys(unread.items[0]).sort()).toEqual([
      'body',
      'createdAt',
      'eventId',
      'id',
      'isRead',
      'kind',
      'readAt',
      'targetReference',
      'title',
    ]);
  });
});
