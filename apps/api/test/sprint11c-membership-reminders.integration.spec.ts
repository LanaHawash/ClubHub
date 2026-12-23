import { randomUUID } from 'node:crypto';

import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { jest } from '@jest/globals';

import { AppModule } from '../src/app.module';

import { PrismaService } from '../src/shared/prisma/prisma.service';

import { ClubsService } from '../src/modules/clubs/clubs.service';

import { ClubEligibilityService } from '../src/modules/clubs/club-eligibility.service';

import { MembershipReminderProducer } from '../src/shared/notifications/membership-reminder.producer';

import { assertConnectedTestDatabase } from './helpers/test-database-safety';

import {
  closeTestDatabaseResource,
  trackTestDatabaseResource,
} from './helpers/test-database-resource';

import {
  MembershipApplicationsService,
} from '../src/modules/membership-applications/membership-applications.service';

import {
  OnlinePaymentsService,
} from '../src/modules/payments/online-payments.service';

import {
  PaymentReminderProducer,
} from '../src/shared/notifications/payment-reminder.producer';

jest.setTimeout(60000);

const minute = 60_000;
const hour = 60 * minute;
const day = 24 * hour;

let app: INestApplication;
let db: PrismaService;
let clubs: ClubsService;
let applications: MembershipApplicationsService;
let producer: MembershipReminderProducer;

const offset = (
  ms: number,
  base = new Date(),
) => new Date(base.getTime() + ms);

beforeAll(async () => {
  const module = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();

  app = trackTestDatabaseResource(
    module.createNestApplication(),
    (instance) => instance.close(),
  );

  db = app.get(PrismaService);

  await assertConnectedTestDatabase(db);

  await app.init();

  clubs = app.get(ClubsService);
  applications = app.get(
  MembershipApplicationsService,
);

  producer = new MembershipReminderProducer(
    app.get(ClubEligibilityService),
  );
});

afterEach(() => {
  jest.restoreAllMocks();
});

afterAll(async () => {
  if (app) {
    await closeTestDatabaseResource(app);
  }
});

async function student() {
  const key = randomUUID();

  const faculty = await db.faculty.create({
    data: {
      name: key,
    },
  });

  const major = await db.major.create({
    data: {
      name: key,
      facultyId: faculty.id,
    },
  });

  const person = await db.universityStudent.create({
    data: {
      universityId: key
        .replaceAll('-', '')
        .slice(0, 20),

      email: `${key}@example.com`,

      fullName: 'Reminder Student',

      majorId: major.id,
    },
  });

  const account = await db.account.create({
    data: {
      email: person.email,

      role: 'STUDENT',

      passwordHash: 'fixture-only',

      universityStudentId: person.id,

      status: 'ACTIVE',
    },
  });

  return {
    accountId: account.id,
    studentId: person.id,
  };
}

async function club(windowed = false) {
  const key = randomUUID();

  const { id } = await clubs.create({
    name: `Reminder Club ${key}`,

    description: 'Membership reminder test club',

    contactEmail: `${key}@example.com`,

    classification: 'GENERAL',

    labelIds: [],
    newLabels: [],
    boardMembers: [],
    administrators: [],

    membership: {
      firstTimeFee: '30.00',

      renewalFee: '20.00',

      currency: 'ILS',

      registrationMode: windowed
        ? 'WINDOWED'
        : 'ALWAYS_OPEN',

      ...(windowed
        ? {
            opensAt: '2099-01-01T00:00:00.000Z',

            closesAt: '2099-02-01T00:00:00.000Z',
          }
        : {}),
    },
  });

  return id;
}

async function period(
  clubId: string,
  studentId: string,
  startOffset: number,
  endOffset: number,
) {
  const now = new Date();

  return db.membership.create({
    data: {
      clubId,
      studentId,

      activatedAt: offset(startOffset, now),

      expiresAt: offset(endOffset, now),
    },
  });
}

async function runReminders(
  activationWatermark = offset(-30 * day),
) {
  const [clock] = await db.$queryRaw<
    Array<{ now: Date }>
  >`
    SELECT clock_timestamp() AS "now"
  `;

  await producer.processBatches(db, {
    now: clock.now,
    activationWatermark,
  });
}

async function notices(accountId: string) {
  return db.eventNotification.findMany({
    where: {
      recipientAccountId: accountId,

      category: 'MEMBERSHIP',
    },

    orderBy: {
      createdAt: 'asc',
    },
  });
}

async function fixture(
  expiresIn: number,
  windowed = false,
) {
  const owner = await student();

  const clubId = await club(windowed);

  const membership = await period(
    clubId,
    owner.studentId,
    -300 * day,
    expiresIn,
  );

  return {
    ...owner,
    clubId,
    membership,
  };
}

describe('Membership expiry reminders', () => {
  it('delivers the seven-day reminder', async () => {
    const f = await fixture(6 * day);

    await runReminders();

    expect(await notices(f.accountId)).toEqual([
      expect.objectContaining({
        kind: 'MEMBERSHIP_EXPIRING_7_DAYS',

        recipientAccountId: f.accountId,

        targetReference:
          `membership:${f.membership.id}`,

        category: 'MEMBERSHIP',

        deletedAt: null,
      }),
    ]);
  });

  it('delivers only the 24-hour reminder inside the final day', async () => {
    const f = await fixture(12 * hour);

    await runReminders();

    const rows = await notices(f.accountId);

    expect(rows.map((row) => row.kind)).toEqual([
      'MEMBERSHIP_EXPIRING_24_HOURS',
    ]);
  });

  it('does not remind more than seven days before expiry', async () => {
    const f = await fixture(8 * day);

    await runReminders();

    expect(await notices(f.accountId)).toEqual([]);
  });

  it('delivers effective expiry when registration is closed', async () => {
    const f = await fixture(-hour, true);

    await runReminders();

    expect(await notices(f.accountId)).toEqual([
      expect.objectContaining({
        kind: 'MEMBERSHIP_EXPIRED',

        title: 'Membership expired',
      }),
    ]);
  });

  it('combines expiry and renewal when registration was already open', async () => {
    const f = await fixture(-hour);

    await db.clubMembershipSettings.update({
      where: {
        clubId: f.clubId,
      },

      data: {
        registrationModeEffectiveAt:
          offset(-2 * day),
      },
    });

    await runReminders();

    expect(await notices(f.accountId)).toEqual([
      expect.objectContaining({
        kind: 'MEMBERSHIP_EXPIRED',

        title:
          'Membership expired — renewal available',
      }),
    ]);
  });

  it('suppresses expiry when continuous renewal coverage exists', async () => {
    const f = await fixture(6 * day);

    await db.membership.create({
      data: {
        clubId: f.clubId,

        studentId: f.studentId,

        activatedAt:
          f.membership.expiresAt,

        expiresAt: offset(
          365 * day,
          f.membership.expiresAt,
        ),
      },
    });

    await runReminders();

    expect(await notices(f.accountId)).toEqual([]);
  });

  it('suppresses historical expiry after successful renewal', async () => {
    const f = await fixture(-2 * day);

    await period(
      f.clubId,
      f.studentId,
      -day,
      364 * day,
    );

    await runReminders();

    expect(await notices(f.accountId)).toEqual([]);
  });

  it('does not notify a disabled student account', async () => {
    const f = await fixture(6 * day);

    await db.account.update({
      where: {
        id: f.accountId,
      },

      data: {
        status: 'DISABLED',
      },
    });

    await runReminders();

    expect(await notices(f.accountId)).toEqual([]);
  });
});

describe('Membership reminder activation and deduplication', () => {
  it('does not deliver historical expiry before activation', async () => {
    const f = await fixture(-40 * day, true);

    await runReminders(
      offset(-30 * day),
    );

    expect(await notices(f.accountId)).toEqual([]);
  });

  it('does not backfill a seven-day reminder before activation', async () => {
    const f = await fixture(5 * day);

    await runReminders(
      offset(-hour),
    );

    expect(await notices(f.accountId)).toEqual([]);
  });

  it('does not duplicate reminders on repeated execution', async () => {
    const f = await fixture(6 * day);

    await runReminders();
    await runReminders();
    await runReminders();

    expect(await notices(f.accountId)).toHaveLength(1);
  });

  it('does not recreate a deleted reminder', async () => {
    const f = await fixture(6 * day);

    await runReminders();

    const rows = await notices(f.accountId);

    expect(rows).toHaveLength(1);

    await db.eventNotification.update({
      where: {
        id: rows[0].id,
      },

      data: {
        deletedAt: new Date(),
      },
    });

    await runReminders();

    const after = await notices(f.accountId);

    expect(after).toHaveLength(1);

    expect(after[0].id).toBe(rows[0].id);

    expect(after[0].deletedAt).not.toBeNull();
  });

  it('preserves deduplication across producer recreation', async () => {
    const f = await fixture(6 * day);

    await runReminders();

    const restartedProducer =
      new MembershipReminderProducer(
        app.get(ClubEligibilityService),
      );

    await restartedProducer.processBatches(db, {
      now: new Date(),

      activationWatermark:
        offset(-30 * day),
    });

    expect(await notices(f.accountId)).toHaveLength(1);
  });

  it('deduplicates concurrent reminder executions', async () => {
    const f = await fixture(6 * day);

    await Promise.all([
      runReminders(),
      runReminders(),
    ]);

    expect(await notices(f.accountId)).toHaveLength(1);
  });
});

describe('Always-open registration reminders', () => {
  it('notifies an eligible former member when registration opens', async () => {
    const f = await fixture(-40 * day);

    await db.clubMembershipSettings.update({
      where: {
        clubId: f.clubId,
      },

      data: {
        registrationModeEffectiveAt:
          offset(-hour),
      },
    });

    await runReminders();

    expect(await notices(f.accountId)).toEqual([
      expect.objectContaining({
        kind: 'MEMBERSHIP_RENEWAL_AVAILABLE',
      }),
    ]);
  });

  it('separates expiry from a later registration opening', async () => {
    const f = await fixture(-2 * day);

    await db.clubMembershipSettings.update({
      where: {
        clubId: f.clubId,
      },

      data: {
        registrationModeEffectiveAt:
          offset(-hour),
      },
    });

    await runReminders();

    const rows = await notices(f.accountId);

    expect(
      rows.map((row) => row.kind).sort(),
    ).toEqual([
      'MEMBERSHIP_EXPIRED',
      'MEMBERSHIP_RENEWAL_AVAILABLE',
    ]);

    expect(
      rows.find(
        (row) =>
          row.kind === 'MEMBERSHIP_EXPIRED',
      )?.title,
    ).toBe('Membership expired');
  });

  it('does not send renewal opening to an active member', async () => {
    const f = await fixture(100 * day);

    await runReminders();

    expect(await notices(f.accountId)).toEqual([]);
  });

  it('suppresses always-open transitions before activation', async () => {
    const f = await fixture(-100 * day);

    await db.clubMembershipSettings.update({
      where: {
        clubId: f.clubId,
      },

      data: {
        registrationModeEffectiveAt:
          offset(-40 * day),
      },
    });

    await runReminders();

    expect(await notices(f.accountId)).toEqual([]);
  });

  it('never sends a closing reminder for always-open registration', async () => {
    const f = await fixture(-40 * day);

    await runReminders();

    const rows = await notices(f.accountId);

    expect(
      rows.some(
        (row) =>
          row.kind ===
          'MEMBERSHIP_RENEWAL_CLOSING',
      ),
    ).toBe(false);
  });
});

async function openRegistrationWindow(
  clubId: string,
  openingOffset = -2 * day,
  closingOffset = 12 * hour,
) {
  const window =
    await db.clubRegistrationWindow.findFirstOrThrow({
      where: {
        clubId,
      },
    });

  const now = new Date();

  await db.clubRegistrationWindow.update({
    where: {
      id: window.id,
    },

    data: {
      opensAt: offset(openingOffset, now),

      closesAt: offset(closingOffset, now),
    },
  });

  await clubs.getMembershipAvailability(clubId);

  return db.clubRegistrationWindow.findUniqueOrThrow({
    where: {
      id: window.id,
    },
  });
}

describe('Windowed registration reminders', () => {
  it('notifies former members when registration opens', async () => {
    const f = await fixture(-40 * day, true);

    await openRegistrationWindow(
      f.clubId,
      -2 * day,
      5 * day,
    );

    await runReminders();

    expect(await notices(f.accountId)).toEqual([
      expect.objectContaining({
        kind: 'MEMBERSHIP_RENEWAL_AVAILABLE',
      }),
    ]);
  });

  it('delivers a closing reminder within the final 24 hours', async () => {
    const f = await fixture(-40 * day, true);

    await openRegistrationWindow(
      f.clubId,
      -2 * day,
      12 * hour,
    );

    await runReminders();

    const rows = await notices(f.accountId);

    expect(
      rows.map((row) => row.kind).sort(),
    ).toEqual([
      'MEMBERSHIP_RENEWAL_AVAILABLE',
      'MEMBERSHIP_RENEWAL_CLOSING',
    ]);
  });

  it('does not deliver a closing reminder too early', async () => {
    const f = await fixture(-40 * day, true);

    await openRegistrationWindow(
      f.clubId,
      -2 * day,
      3 * day,
    );

    await runReminders();

    const rows = await notices(f.accountId);

    expect(
      rows.some(
        (row) =>
          row.kind ===
          'MEMBERSHIP_RENEWAL_CLOSING',
      ),
    ).toBe(false);
  });

  it('combines expiry with an existing open registration window', async () => {
    const f = await fixture(-hour, true);

    await openRegistrationWindow(
      f.clubId,
      -2 * day,
      5 * day,
    );

    await runReminders();

    expect(await notices(f.accountId)).toEqual([
      expect.objectContaining({
        kind: 'MEMBERSHIP_EXPIRED',

        title:
          'Membership expired — renewal available',
      }),
    ]);
  });

  it('separates expiry from a later window opening', async () => {
    const f = await fixture(-5 * day, true);

    await openRegistrationWindow(
      f.clubId,
      -day,
      5 * day,
    );

    await runReminders();

    const rows = await notices(f.accountId);

    expect(
      rows.map((row) => row.kind).sort(),
    ).toEqual([
      'MEMBERSHIP_EXPIRED',
      'MEMBERSHIP_RENEWAL_AVAILABLE',
    ]);

    expect(
      rows.find(
        (row) =>
          row.kind === 'MEMBERSHIP_EXPIRED',
      )?.title,
    ).toBe('Membership expired');
  });

  it('does not send reminders after early registration closure', async () => {
    const f = await fixture(-40 * day, true);

    const window =
      await openRegistrationWindow(f.clubId);

    await clubs.closeRegistrationWindow(
      f.clubId,
      window.id,
    );

    await runReminders();

    expect(await notices(f.accountId)).toEqual([]);
  });

  it('does not send obsolete closing reminders after extension', async () => {
    const f = await fixture(-40 * day, true);

    const window =
      await openRegistrationWindow(f.clubId);

    await clubs.extendRegistrationWindow(
      f.clubId,
      window.id,
      offset(5 * day).toISOString(),
    );

    await runReminders();

    const rows = await notices(f.accountId);

    expect(
      rows.map((row) => row.kind),
    ).toEqual([
      'MEMBERSHIP_RENEWAL_AVAILABLE',
    ]);
  });

  it('does not duplicate window opening or closing reminders', async () => {
    const f = await fixture(-40 * day, true);

    await openRegistrationWindow(f.clubId);

    await runReminders();
    await runReminders();

    const rows = await notices(f.accountId);

    expect(rows).toHaveLength(2);

    expect(
      new Set(
        rows.map((row) => row.dedupKey),
      ).size,
    ).toBe(2);
  });
});

describe('Membership renewal reminder eligibility', () => {
  it('suppresses renewal reminders for a pending application', async () => {
    const f = await fixture(-40 * day);

    await applications.createOrdinaryApplication(
      f.accountId,
      f.clubId,
    );

    await runReminders();

    const rows = await notices(f.accountId);

    expect(
      rows.map((row) => row.kind),
    ).toEqual([
      'MEMBERSHIP_APPLICATION_SUBMITTED',
    ]);
  });

  it('reconciles a stale application before evaluating renewal eligibility', async () => {
    const f = await fixture(-40 * day);

    const { application } =
      await applications.createOrdinaryApplication(
        f.accountId,
        f.clubId,
      );

    const deadline = offset(-hour);

    await db.membershipApplication.update({
      where: {
        id: application.id,
      },

      data: {
        submittedAt: offset(
          -14 * day,
          deadline,
        ),

        originalDeadlineAt: deadline,

        paymentDeadlineAt: deadline,
      },
    });

    await runReminders();

    const current =
      await db.membershipApplication.findUniqueOrThrow({
        where: {
          id: application.id,
        },
      });

    expect(current.status).toBe('EXPIRED');

    const rows = await notices(f.accountId);

    expect(
      rows.map((row) => row.kind).sort(),
    ).toEqual([
      'MEMBERSHIP_APPLICATION_EXPIRED',
      'MEMBERSHIP_APPLICATION_SUBMITTED',
      'MEMBERSHIP_RENEWAL_AVAILABLE',
    ]);
  });

  it('suppresses renewal reminders for future confirmed membership', async () => {
    const f = await fixture(-40 * day);

    await period(
      f.clubId,
      f.studentId,
      5 * day,
      370 * day,
    );

    await runReminders();

    expect(await notices(f.accountId)).toEqual([]);
  });

  it('does not invite former members to renew an archived club', async () => {
    const f = await fixture(-40 * day);

    await clubs.archive(f.clubId);

    await runReminders();

    expect(await notices(f.accountId)).toEqual([]);
  });

  it('suppresses renewal invitations for disabled accounts', async () => {
    const f = await fixture(-40 * day);

    await db.account.update({
      where: {
        id: f.accountId,
      },

      data: {
        status: 'DISABLED',
      },
    });

    await runReminders();

    expect(await notices(f.accountId)).toEqual([]);
  });
});

describe('Persisted registration-mode transitions', () => {
  it('updates the effective timestamp when the mode changes', async () => {
    const clubId = await club();

    const original =
      await db.clubMembershipSettings.update({
        where: {
          clubId,
        },

        data: {
          registrationModeEffectiveAt:
            offset(-10 * day),
        },
      });

    await clubs.updateMembershipMode(
      clubId,
      {
        registrationMode: 'WINDOWED',

        configVersion:
          original.configVersion,
      },
    );

    const updated =
      await db.clubMembershipSettings.findUniqueOrThrow({
        where: {
          clubId,
        },
      });

    expect(updated.registrationMode).toBe(
      'WINDOWED',
    );

    expect(
      updated.registrationModeEffectiveAt.getTime(),
    ).toBeGreaterThan(
      original.registrationModeEffectiveAt.getTime(),
    );
  });

  it('preserves the effective timestamp when saving the same mode', async () => {
    const clubId = await club();

    const original =
      await db.clubMembershipSettings.findUniqueOrThrow({
        where: {
          clubId,
        },
      });

    await clubs.updateMembershipMode(
      clubId,
      {
        registrationMode: 'ALWAYS_OPEN',

        configVersion:
          original.configVersion,
      },
    );

    const updated =
      await db.clubMembershipSettings.findUniqueOrThrow({
        where: {
          clubId,
        },
      });

    expect(
      updated.registrationModeEffectiveAt,
    ).toEqual(
      original.registrationModeEffectiveAt,
    );

    expect(updated.configVersion).toBe(
      original.configVersion,
    );
  });

  it('delivers renewal availability after an actual switch to always-open', async () => {
    const f = await fixture(-40 * day, true);

    const settings =
      await db.clubMembershipSettings.findUniqueOrThrow({
        where: {
          clubId: f.clubId,
        },
      });

    await clubs.updateMembershipMode(
      f.clubId,
      {
        registrationMode: 'ALWAYS_OPEN',

        configVersion:
          settings.configVersion,
      },
    );

    await runReminders();

    expect(await notices(f.accountId)).toEqual([
      expect.objectContaining({
        kind: 'MEMBERSHIP_RENEWAL_AVAILABLE',
      }),
    ]);
  });
});
describe('Membership reminder batch processing', () => {
  it('processes candidates across multiple pages', async () => {
    const owners = [
      await fixture(6 * day),
      await fixture(6 * day),
      await fixture(6 * day),
      await fixture(6 * day),
      await fixture(6 * day),
    ];

    const paginatedProducer =
      new MembershipReminderProducer(
        app.get(ClubEligibilityService),
      );

    // Force small pages to exercise pagination
    // without creating hundreds of database fixtures.
    Object.defineProperty(
      paginatedProducer,
      'batchSize',
      {
        value: 2,
      },
    );

    await paginatedProducer.processBatches(db, {
      now: new Date(),

      activationWatermark:
        offset(-30 * day),
    });

    for (const owner of owners) {
      expect(
        await notices(owner.accountId),
      ).toEqual([
        expect.objectContaining({
          kind: 'MEMBERSHIP_EXPIRING_7_DAYS',

          targetReference:
            `membership:${owner.membership.id}`,
        }),
      ]);
    }
  });

  it('isolates a failed candidate and recovers on the next execution', async () => {
    const failed = await fixture(-40 * day);

    const healthy = await fixture(-40 * day);

    const eligibility =
      app.get(ClubEligibilityService);

    const originalEvaluate =
      eligibility.evaluateForAccount.bind(
        eligibility,
      );

    const spy = jest
      .spyOn(
        eligibility,
        'evaluateForAccount',
      )
      .mockImplementation(
        async (...args) => {
          if (
            args[0] === failed.accountId
          ) {
            throw new Error(
              'Intentional reminder candidate failure',
            );
          }

          return originalEvaluate(...args);
        },
      );

    await expect(
      runReminders(),
    ).rejects.toThrow(
      /membership reminder candidates failed/i,
    );

    expect(
      await notices(failed.accountId),
    ).toEqual([]);

    expect(
      await notices(healthy.accountId),
    ).toEqual([
      expect.objectContaining({
        kind: 'MEMBERSHIP_RENEWAL_AVAILABLE',
      }),
    ]);

    spy.mockRestore();

    await runReminders();

    expect(
      await notices(failed.accountId),
    ).toEqual([
      expect.objectContaining({
        kind: 'MEMBERSHIP_RENEWAL_AVAILABLE',
      }),
    ]);

    expect(
      await notices(healthy.accountId),
    ).toHaveLength(1);
  });

  it('processes multiple historical memberships without duplicating renewal availability', async () => {
    const f = await fixture(-40 * day);

    await period(
      f.clubId,
      f.studentId,
      -700 * day,
      -400 * day,
    );

    await period(
      f.clubId,
      f.studentId,
      -1100 * day,
      -800 * day,
    );

    await runReminders();
    await runReminders();

    expect(
      await notices(f.accountId),
    ).toEqual([
      expect.objectContaining({
        kind: 'MEMBERSHIP_RENEWAL_AVAILABLE',

        targetReference:
          `membership:${f.membership.id}`,
      }),
    ]);
  });
});
describe('Membership reminder boundary regression', () => {
  it('combines expiry and renewal when registration opens exactly at expiry', async () => {
    const f = await fixture(-hour);

    await db.clubMembershipSettings.update({
      where: {
        clubId: f.clubId,
      },

      data: {
        registrationModeEffectiveAt:
          f.membership.expiresAt,
      },
    });

    await runReminders();

    expect(
      await notices(f.accountId),
    ).toEqual([
      expect.objectContaining({
        kind: 'MEMBERSHIP_EXPIRED',

        title:
          'Membership expired — renewal available',
      }),
    ]);
  });

  it('does not combine expiry with renewal when registration opens one millisecond later', async () => {
    const f = await fixture(-hour);

    await db.clubMembershipSettings.update({
      where: {
        clubId: f.clubId,
      },

      data: {
        registrationModeEffectiveAt:
          offset(
            1,
            f.membership.expiresAt,
          ),
      },
    });

    await runReminders();

    const rows =
      await notices(f.accountId);

    expect(
      rows.map((row) => row.kind).sort(),
    ).toEqual([
      'MEMBERSHIP_EXPIRED',
      'MEMBERSHIP_RENEWAL_AVAILABLE',
    ]);

    expect(
      rows.find(
        (row) =>
          row.kind ===
          'MEMBERSHIP_EXPIRED',
      )?.title,
    ).toBe('Membership expired');
  });

it('suppresses a closing reminder when the window is no longer open', async () => {
  const f = await fixture(
    -40 * day,
    true,
  );

  const window =
    await db.clubRegistrationWindow.findFirstOrThrow({
      where: {
        clubId: f.clubId,
      },
    });

  const now = new Date();

  // Establish an already elapsed registration
  // window before activating its fee snapshot.
  await db.clubRegistrationWindow.update({
    where: {
      id: window.id,
    },

    data: {
      opensAt: offset(-3 * day, now),

      closesAt: offset(-hour, now),
    },
  });

  const availability =
    await clubs.getMembershipAvailability(
      f.clubId,
    );

  expect(
    availability.registrationAvailable,
  ).toBe(false);

  await runReminders();

  expect(
    await notices(f.accountId),
  ).toEqual([]);
});

  it('does not duplicate opening reminders after a closing deadline extension', async () => {
    const f = await fixture(
      -40 * day,
      true,
    );

    const window =
      await openRegistrationWindow(
        f.clubId,
        -2 * day,
        12 * hour,
      );

    await runReminders();

    const before =
      await notices(f.accountId);

    expect(before).toHaveLength(2);

    await clubs.extendRegistrationWindow(
      f.clubId,
      window.id,
      offset(5 * day).toISOString(),
    );

    await runReminders();

    const after =
      await notices(f.accountId);

    expect(after).toHaveLength(2);

    expect(
      after.filter(
        (row) =>
          row.kind ===
          'MEMBERSHIP_RENEWAL_AVAILABLE',
      ),
    ).toHaveLength(1);

    expect(
      after.map((row) => row.id).sort(),
    ).toEqual(
      before.map((row) => row.id).sort(),
    );
  });
});

describe('Final membership reminder eligibility checks', () => {
  it('suppresses renewal reminders while online payment is processing', async () => {
    const f = await fixture(-40 * day);

    const { application } =
      await applications.createOrdinaryApplication(
        f.accountId,
        f.clubId,
      );

    await app
      .get(OnlinePaymentsService)
      .initiateOnlinePayment(
        f.accountId,
        application.id,
      );

    const current =
      await db.membershipApplication.findUniqueOrThrow({
        where: {
          id: application.id,
        },
      });

    expect(current.status).toBe(
      'PAYMENT_PROCESSING',
    );

    await runReminders();

    const rows = await notices(f.accountId);

    expect(
      rows.some(
        (row) =>
          row.kind === 'MEMBERSHIP_RENEWAL_AVAILABLE' ||
          row.kind === 'MEMBERSHIP_RENEWAL_CLOSING',
      ),
    ).toBe(false);

    const after =
      await db.membershipApplication.findUniqueOrThrow({
        where: {
          id: application.id,
        },
      });

    expect(after.status).toBe(
      'PAYMENT_PROCESSING',
    );
  });

  it('suppresses both opening and closing reminders for a pending renewal', async () => {
    const f = await fixture(-40 * day, true);

    await openRegistrationWindow(f.clubId);

    await applications.createOrdinaryApplication(
      f.accountId,
      f.clubId,
    );

    await runReminders();

    expect(
      (await notices(f.accountId))
        .map((row) => row.kind),
    ).toEqual([
      'MEMBERSHIP_APPLICATION_SUBMITTED',
    ]);
  });

  it('preserves membership expiry reminders for archived clubs', async () => {
    const f = await fixture(6 * day);

    await clubs.archive(f.clubId);

    await runReminders();

    const rows = await notices(f.accountId);

    expect(
      rows.map((row) => row.kind).sort(),
    ).toEqual([
      'MEMBERSHIP_CLUB_ARCHIVED',
      'MEMBERSHIP_EXPIRING_7_DAYS',
    ]);
  });

  it('does not advertise renewal when an archived membership expires', async () => {
    const f = await fixture(-hour);

    await clubs.archive(f.clubId);

    await runReminders();

    expect(
      await notices(f.accountId),
    ).toEqual([
      expect.objectContaining({
        kind: 'MEMBERSHIP_EXPIRED',

        title: 'Membership expired',
      }),
    ]);
  });

  it('does not advertise renewal to an academically ineligible former member', async () => {
    const f = await fixture(-40 * day);

    const otherFaculty = await db.faculty.create({
      data: {
        name: randomUUID(),
      },
    });

    await db.club.update({
      where: {
        id: f.clubId,
      },

      data: {
        classification: 'FACULTY_BASED',
        facultyId: otherFaculty.id,
      },
    });

    const eligibility =
      await app
        .get(ClubEligibilityService)
        .evaluateForAccount(
          f.accountId,
          f.clubId,
        );

    expect(eligibility.eligible).toBe(false);

    await runReminders();

    expect(
      await notices(f.accountId),
    ).toEqual([]);
  });
});


async function runPaymentReminders(
  activationWatermark = offset(-30 * day),
): Promise<void> {
  const paymentProducer =
    new PaymentReminderProducer();

  const [clock] =
    await db.$queryRaw<
      Array<{ now: Date }>
    >`
      SELECT clock_timestamp() AS "now"
    `;

  await paymentProducer.processBatches(
    db,
    {
      now: clock.now,

      activationWatermark,
    },
  );
}

async function paymentReminderFixture(
  deadlineOffset = 12 * hour,
  windowLength = 3 * day,
) {
  const owner = await student();

  const clubId = await club();

  const { application } =
    await applications.createOrdinaryApplication(
      owner.accountId,
      clubId,
    );

  const deadline =
    offset(deadlineOffset);

  await db.membershipApplication.update({
    where: {
      id: application.id,
    },

    data: {
      submittedAt:
        offset(
          -windowLength,
          deadline,
        ),

      originalDeadlineAt:
        deadline,

      paymentDeadlineAt:
        deadline,
    },
  });

  return {
    ...owner,
    clubId,
    applicationId: application.id,
  };
}

async function membershipPaymentNotices(
  accountId: string,
) {
  return db.eventNotification.findMany({
    where: {
      recipientAccountId: accountId,

      kind: 'MEMBERSHIP_PAYMENT_DUE_24_HOURS',
    },
  });
}

describe('Automatic membership payment reminders', () => {
  it('delivers a reminder within the final 24 hours', async () => {
    const f =
      await paymentReminderFixture();

    await runPaymentReminders();

    expect(
      await membershipPaymentNotices(
        f.accountId,
      ),
    ).toEqual([
      expect.objectContaining({
        kind:
          'MEMBERSHIP_PAYMENT_DUE_24_HOURS',

        targetReference:
          `membership-application:${f.applicationId}`,
      }),
    ]);
  });

  it('does not remind more than 24 hours before the deadline', async () => {
    const f =
      await paymentReminderFixture(
        2 * day,
      );

    await runPaymentReminders();

    expect(
      await membershipPaymentNotices(
        f.accountId,
      ),
    ).toEqual([]);
  });

  it('suppresses a short payment window', async () => {
    const f =
      await paymentReminderFixture(
        6 * hour,
        12 * hour,
      );

    await runPaymentReminders();

    expect(
      await membershipPaymentNotices(
        f.accountId,
      ),
    ).toEqual([]);
  });

  it('suppresses an exactly 24-hour payment window', async () => {
    const f =
      await paymentReminderFixture(
        12 * hour,
        day,
      );

    await runPaymentReminders();

    expect(
      await membershipPaymentNotices(
        f.accountId,
      ),
    ).toEqual([]);
  });

  it('does not send reminders after payment expiration', async () => {
    const f =
      await paymentReminderFixture(
        -hour,
      );

    await runPaymentReminders();

    expect(
      await membershipPaymentNotices(
        f.accountId,
      ),
    ).toEqual([]);
  });

  it('suppresses a disabled student account', async () => {
    const f =
      await paymentReminderFixture();

    await db.account.update({
      where: {
        id: f.accountId,
      },

      data: {
        status: 'DISABLED',
      },
    });

    await runPaymentReminders();

    expect(
      await membershipPaymentNotices(
        f.accountId,
      ),
    ).toEqual([]);
  });

  it('suppresses a cancelled application', async () => {
    const f =
      await paymentReminderFixture();

    await clubs.archive(f.clubId);

    await runPaymentReminders();

    expect(
      await membershipPaymentNotices(
        f.accountId,
      ),
    ).toEqual([]);
  });

  it('suppresses an application with processing online payment', async () => {
    const f =
      await paymentReminderFixture();

    await app
      .get(OnlinePaymentsService)
      .initiateOnlinePayment(
        f.accountId,
        f.applicationId,
      );

    await runPaymentReminders();

    expect(
      await membershipPaymentNotices(
        f.accountId,
      ),
    ).toEqual([]);
  });

  it('does not backfill reminders scheduled before activation', async () => {
    const f =
      await paymentReminderFixture();

    await runPaymentReminders(
      offset(-hour),
    );

    expect(
      await membershipPaymentNotices(
        f.accountId,
      ),
    ).toEqual([]);
  });

  it('deduplicates repeated reminder executions', async () => {
    const f =
      await paymentReminderFixture();

    await runPaymentReminders();

    await runPaymentReminders();

    expect(
      await membershipPaymentNotices(
        f.accountId,
      ),
    ).toHaveLength(1);
  });

  it('deduplicates concurrent reminder executions', async () => {
    const f =
      await paymentReminderFixture();

    await Promise.all([
      runPaymentReminders(),
      runPaymentReminders(),
    ]);

    expect(
      await membershipPaymentNotices(
        f.accountId,
      ),
    ).toHaveLength(1);
  });

  it('does not change the application status when delivering a reminder', async () => {
    const f =
      await paymentReminderFixture();

    await runPaymentReminders();

    const current =
      await db.membershipApplication.findUniqueOrThrow({
        where: {
          id: f.applicationId,
        },
      });

    expect(current.status).toBe(
      'PENDING_PAYMENT',
    );

    expect(current.paidAt).toBeNull();

    expect(
      await membershipPaymentNotices(
        f.accountId,
      ),
    ).toHaveLength(1);
  });
});