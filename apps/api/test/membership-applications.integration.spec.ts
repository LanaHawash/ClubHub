import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';

import { randomUUID } from 'node:crypto';

import { PrismaService } from '../src/shared/prisma/prisma.service';

import { ClubsService } from '../src/modules/clubs/clubs.service';

import { ClubEligibilityService } from '../src/modules/clubs/club-eligibility.service';

import { MembershipApplicationsService } from '../src/modules/membership-applications/membership-applications.service';

import { CreateClubDto } from '../src/modules/clubs/dto/create-club.dto';

import { PaymentsService } from '../src/modules/payments/payments.service';
import {
  ClubAdminAssignmentsService,
} from '../src/modules/clubs/club-admin-assignments.service';

import {
  EventOrganizerParticipationService,
} from '../src/modules/events/event-organizer-participation.service';

import {
  EventRegistrationLifecycleService,
} from '../src/modules/events/event-registration-lifecycle.service';

import {
  PaymentConfirmationService,
} from '../src/modules/payments/payment-confirmation.service';
import { jest } from '@jest/globals';
import { ConfigService } from '@nestjs/config';

import { UnauthorizedException } from '@nestjs/common';

import {
  OnlinePaymentsService,
} from '../src/modules/payments/online-payments.service';

import {
  PaymentProviderEventsService,
} from '../src/modules/payments/payment-provider-events.service';

import {
  SimulatedPaymentProvider,
} from '../src/modules/payments/providers/simulated-payment.provider';

import type {
  ProviderPaymentOutcome,
} from '../src/modules/payments/providers/payment-provider.interface';
import {
  createHmac,
} from 'node:crypto';

import {
  PaymentSimulationService,
} from '../src/modules/payments/payment-simulation.service';
import {
  MembershipLifecycleService,
} from '../src/modules/membership-applications/membership-lifecycle.service';

import {
  validateNewBoardTerm,
  resolveBoardCoveragePeriod,
  parseBoardDate,
} from '../src/shared/membership/board-term';

import {
  evaluateBoardMembershipCoverage,
} from '../src/shared/membership/board-membership-coverage';
import {
  BoardAppointmentsService,
} from '../src/modules/clubs/board-appointments.service';

import {
  getLocalBoardDate,
  addBoardCalendarDays,
} from '../src/shared/membership/board-term';
import {
  BoardPaymentsService,
} from '../src/modules/payments/board-payments.service';

import {
  BoardPaymentConfirmationService,
} from '../src/modules/payments/board-payment-confirmation.service';

import {
  BoardNominationsService,
} from '../src/modules/clubs/board-nominations.service';

import {
  reconcileApplicationById,
} from '../src/shared/membership/membership-lifecycle';
import {
  ClubMembersService,
} from '../src/modules/clubs/club-members.service';
import {
  ClubFinancesService,
} from '../src/modules/clubs/club-finances.service';
import {
  SimulatedPaymentTimeoutService,
} from '../src/modules/payments/simulated-payment-timeout.service';

import {
  finishTestDatabaseIsolation,
} from './helpers/setup-test-database-isolation';

describe('Sprint 6.C - Membership applications integration', () => {
  let prisma: PrismaService;
  let clubsService: ClubsService;
  let applicationsService: MembershipApplicationsService;
  let paymentsService: PaymentsService;
  let onlinePaymentsService: OnlinePaymentsService;

  let providerEventsService: PaymentProviderEventsService;

  let simulatedProvider: SimulatedPaymentProvider;

  const MINUTE_MS = 60 * 1000; 
  const DAY_MS = 24 * 60 * 60 * 1000;

  function uniqueSuffix(): string {
    return randomUUID().slice(0, 12);
  }

  async function createStudent() {
    const suffix = uniqueSuffix();

    const faculty = await prisma.faculty.create({
      data: {
        name: `S6 Faculty ${suffix}`,
      },
    });

    const major = await prisma.major.create({
      data: {
        name: `S6 Major ${suffix}`,
        facultyId: faculty.id,
      },
    });

    const student = await prisma.universityStudent.create({
      data: {
        universityId: `S6${suffix.replace(/-/g, '')}`,
        email: `s6-${suffix}@example.com`,
        fullName: 'Sprint 6 Test Student',
        majorId: major.id,
      },
    });

    const account = await prisma.account.create({
      data: {
        email: student.email,
        passwordHash: 'integration-test-only',
        role: 'STUDENT',
        status: 'ACTIVE',
        universityStudentId: student.id,
      },
    });

    return {
      faculty,
      major,
      student,
      account,
    };
  }

  async function createClub(
    registrationMode:
      | 'ALWAYS_OPEN'
      | 'WINDOWED' = 'ALWAYS_OPEN',
    overrides: Partial<CreateClubDto> = {},
  ) {
    const suffix = uniqueSuffix();

    const dto: CreateClubDto = {
      name: `S6 Club ${suffix}`,
      description: 'Sprint 6 integration test club',
      contactEmail: `club-${suffix}@example.com`,
      classification: 'GENERAL',
      labelIds: [],
      newLabels: [],
      boardMembers: [],
      administrators: [],

      membership: {
        firstTimeFee: '30.00',
        renewalFee: '20.00',
        currency: 'ILS',
        registrationMode,

        ...(registrationMode === 'WINDOWED'
          ? {
              opensAt: '2099-01-01T00:00:00.000Z',
              closesAt: '2099-02-01T00:00:00.000Z',
            }
          : {}),
      },

      ...overrides,
    };

    return clubsService.create(dto);
  }

  async function createActiveWindow(clubId: string) {
    const window =
      await prisma.clubRegistrationWindow.findFirstOrThrow({
        where: { clubId },
      });

    return prisma.clubRegistrationWindow.update({
      where: { id: window.id },

      data: {
        opensAt: new Date(Date.now() - 60_000),
        closesAt: new Date(
          Date.now() + 60 * 60 * 1000,
        ),
      },
    });
  }

  async function createClubAdministrator(
    clubId: string,
    position: 'PRESIDENT' | 'SECOND_ADMIN' = 'PRESIDENT',
    existingStudent?: Awaited<ReturnType<typeof createStudent>>,
  ) {
    const { account, student } = existingStudent ?? await createStudent();

    const deanship = await prisma.account.create({
      data: {
        email: `deanship-${uniqueSuffix()}@example.com`,
        passwordHash: 'integration-test-only',
        role: 'DEANSHIP',
        status: 'ACTIVE',
      },
    });

    const today = new Date();
    const startDate = new Date(today.getTime() - DAY_MS);
    const endDate = new Date(today.getTime() + 180 * DAY_MS);

    // Reuse existing paid coverage when a student has already joined.
    const membership = await prisma.membership.findFirst({
      where: {
        clubId,
        studentId: student.id,
        activatedAt: { lte: today },
        expiresAt: { gt: today },
      },
    }) ?? await prisma.membership.create({
      data: {
        clubId,
        studentId: student.id,
        activatedAt: startDate,
        expiresAt: new Date(startDate.getTime() + 365 * DAY_MS),
      },
    });

    const appointment = await prisma.boardAppointment.create({
      data: {
        clubId,
        studentId: student.id,
        position: position === 'PRESIDENT' ? 'President' : 'Vice President',
        startDate,
        endDate,
      },
    });

    const adminService = new ClubAdminAssignmentsService(prisma);
    const assignment = await adminService.assignAdmin(
      clubId,
      { boardAppointmentId: appointment.id, position },
      deanship.id,
    );

    return { account, student, appointment, assignment, deanship, membership };
  }
async function createAwaitingCashApplication(
  registrationMode:
    | 'ALWAYS_OPEN'
    | 'WINDOWED' = 'ALWAYS_OPEN',
) {
  const club = await createClub(registrationMode);

  const { account, student } = await createStudent();

  if (registrationMode === 'WINDOWED') {
    await createActiveWindow(club.id);
  }

  const { application } =
    await applicationsService.createOrdinaryApplication(
      account.id,
      club.id,
    );

  const { payment } =
    await paymentsService.selectCashPayment(
      account.id,
      application.id,
    );

  return {
    club,
    account,
    student,
    application,
    payment,
  };
}
async function createProcessingOnlinePayment(
  registrationMode:
    | 'ALWAYS_OPEN'
    | 'WINDOWED' = 'ALWAYS_OPEN',
) {
  const club = await createClub(
    registrationMode,
  );

  const { account, student } =
    await createStudent();

  if (registrationMode === 'WINDOWED') {
    await createActiveWindow(club.id);
  }

  const { application } =
    await applicationsService.createOrdinaryApplication(
      account.id,
      club.id,
    );

  const result =
    await onlinePaymentsService.initiateOnlinePayment(
      account.id,
      application.id,
    );

  return {
    club,
    account,
    student,
    application,
    payment: result.payment,
    attempt: result.attempt,
  };
}
async function createOnlineProviderEvent(
  attemptId: string,
  outcome: ProviderPaymentOutcome,
  options: {
    occurredAt?: Date;
    amount?: string;
    failureCode?: string;
  } = {},
) {
  const attempt =
    await prisma.paymentAttempt.findUniqueOrThrow({
      where: {
        id: attemptId,
      },

      include: {
        payment: true,
      },
    });

  if (!attempt.providerAttemptRef) {
    throw new Error(
      'Test attempt has no provider reference.',
    );
  }

  const clock =
    await prisma.$queryRaw<{ now: Date }[]>`
      SELECT clock_timestamp() AS now
    `;

  return simulatedProvider.createSignedEvent({
    providerAttemptRef:
      attempt.providerAttemptRef,

    outcome,

    amount:
      options.amount ??
      attempt.payment.amount.toFixed(2),

    currency:
      attempt.payment.currency,

    occurredAt:
      options.occurredAt ??
      clock[0].now,

    failureCode:
      options.failureCode,
  });
}
async function simulateOnlinePaymentDeadline(
  applicationId: string,
  attemptId: string,
  deadlineMinutesAgo: number,
) {
  const clock =
    await prisma.$queryRaw<{ now: Date }[]>`
      SELECT clock_timestamp() AS now
    `;

  const now = clock[0].now;

  const deadline = new Date(
    now.getTime() -
      deadlineMinutesAgo * MINUTE_MS,
  );

  const initiatedAt = new Date(
    deadline.getTime() -
      5 * MINUTE_MS,
  );

  const submittedAt = new Date(
    deadline.getTime() -
      14 * DAY_MS,
  );

  const graceEndsAt = new Date(
    deadline.getTime() +
      30 * MINUTE_MS,
  );

  await prisma.$transaction([
    prisma.membershipApplication.update({
      where: {
        id: applicationId,
      },

      data: {
        submittedAt,

        paymentDeadlineAt: deadline,

        originalDeadlineAt: deadline,

        processingGraceEndsAt: graceEndsAt,
      },
    }),

    prisma.paymentAttempt.update({
      where: {
        id: attemptId,
      },

      data: {
        initiatedAt,

        nominalDeadlineAt: deadline,

        processingGraceEndsAt: graceEndsAt,
      },
    }),
  ]);

  return {
    now,
    deadline,
    initiatedAt,
    graceEndsAt,
  };
}
  beforeAll(async () => {
  const url = process.env.DATABASE_URL;

  if (
    !url ||
    new URL(url).pathname.replace(/^\//, '') !==
      'clubhub_test'
  ) {
    throw new Error(
      'Safety guard: Sprint 6 integration tests require clubhub_test.',
    );
  }

  // 1. Initialize Prisma first.
  prisma = new PrismaService();

  await prisma.$connect();

  const simulationConfig = new ConfigService({
    SIMULATED_PAYMENT_WEBHOOK_SECRET:
      'integration-test-only-payment-secret-32-characters',
  });

  simulatedProvider =
    new SimulatedPaymentProvider(
      simulationConfig,
    );

  onlinePaymentsService =
    new OnlinePaymentsService(
      prisma,
      new ClubEligibilityService(prisma),
      simulatedProvider,
    );

  providerEventsService =
    new PaymentProviderEventsService(
      prisma,
      new ClubEligibilityService(prisma),
      new PaymentConfirmationService(),
      simulatedProvider,
    );
  // 2. Initialize the existing club service.
  clubsService = new ClubsService(prisma);

  // 3. Initialize the eligibility service.
  const eligibilityService =
    new ClubEligibilityService(prisma);

  // 4. Initialize membership applications.
  applicationsService =
    new MembershipApplicationsService(
      prisma,
      clubsService,
      eligibilityService,
    );

  // 5. Initialize payments only after Prisma is ready.
  paymentsService = new PaymentsService(
  prisma,
  eligibilityService,
  new ClubAdminAssignmentsService(prisma),
  new PaymentConfirmationService(),
);
});


  afterAll(async () => {
    try {
      if (prisma) {
        await prisma.$disconnect();
      }
    } finally {
      await finishTestDatabaseIsolation();
    }
  });
  describe('Sprint 7 - Student cash application cancellation', () => {

  it('allows a student to withdraw their own unpaid cash application', async () => {
    const fixture = await createAwaitingCashApplication();

    const result = await applicationsService.cancelCashApplication(
      fixture.account.id,
      fixture.application.id,
    );

    expect(result).toMatchObject({
      applicationId: fixture.application.id,
      status: 'CANCELED',
      endReason: 'WITHDRAWN',
    });

    const application =
      await prisma.membershipApplication.findUniqueOrThrow({
        where: { id: fixture.application.id },
      });

    const payment = await prisma.payment.findUniqueOrThrow({
      where: { id: fixture.payment.id },
    });

    expect(application.status).toBe('CANCELED');
    expect(application.endReason).toBe('WITHDRAWN');
    expect(application.canceledAt).not.toBeNull();
    expect(application.paidAt).toBeNull();

    expect(payment.status).toBe('EXPIRED');
    expect(payment.confirmedAt).toBeNull();

    expect(
      await prisma.membership.count({
        where: {
          studentId: fixture.student.id,
          clubId: fixture.club.id,
        },
      }),
    ).toBe(0);
  });

  it('allows reapplication after cash cancellation while registration remains open', async () => {
    const fixture = await createAwaitingCashApplication();

    await applicationsService.cancelCashApplication(
      fixture.account.id,
      fixture.application.id,
    );

    const replacement =
      await applicationsService.createOrdinaryApplication(
        fixture.account.id,
        fixture.club.id,
      );

    expect(replacement.application.id)
      .not.toBe(fixture.application.id);

    expect(replacement.application.status)
      .toBe('PENDING_PAYMENT');

    expect(replacement.application.feeType)
      .toBe('FIRST_TIME');

    const onlinePayment =
      await onlinePaymentsService.initiateOnlinePayment(
        fixture.account.id,
        replacement.application.id,
      );

    expect(onlinePayment.attempt.status)
      .toBe('PROCESSING');
  });

  it('prevents another student from canceling the application', async () => {
    const fixture = await createAwaitingCashApplication();
    const other = await createStudent();

    await expect(
      applicationsService.cancelCashApplication(
        other.account.id,
        fixture.application.id,
      ),
    ).rejects.toBeInstanceOf(NotFoundException);

    const application =
      await prisma.membershipApplication.findUniqueOrThrow({
        where: { id: fixture.application.id },
      });

    expect(application.status).toBe('PENDING_PAYMENT');
  });

  it('prevents a club administrator from canceling another student application', async () => {
    const fixture = await createAwaitingCashApplication();

    const administrator = await createClubAdministrator(
      fixture.club.id,
    );

    await expect(
      applicationsService.cancelCashApplication(
        administrator.account.id,
        fixture.application.id,
      ),
    ).rejects.toBeInstanceOf(NotFoundException);

    const payment = await prisma.payment.findUniqueOrThrow({
      where: { id: fixture.payment.id },
    });

    expect(payment.status).toBe('AWAITING_CASH');
  });

  it('prevents cancellation after cash payment has been confirmed', async () => {
    const fixture = await createAwaitingCashApplication();

    const administrator = await createClubAdministrator(
      fixture.club.id,
    );

    await paymentsService.confirmCashPayment(
      administrator.account.id,
      fixture.club.id,
      fixture.payment.id,
    );

    await expect(
      applicationsService.cancelCashApplication(
        fixture.account.id,
        fixture.application.id,
      ),
    ).rejects.toBeInstanceOf(ConflictException);

    const application =
      await prisma.membershipApplication.findUniqueOrThrow({
        where: { id: fixture.application.id },
      });

    const payment = await prisma.payment.findUniqueOrThrow({
      where: { id: fixture.payment.id },
    });

    expect(application.status).toBe('PAID');
    expect(payment.status).toBe('CONFIRMED');

    expect(
      await prisma.membership.count({
        where: {
          studentId: fixture.student.id,
          clubId: fixture.club.id,
        },
      }),
    ).toBe(1);
  });

  it('prevents cash confirmation after student withdrawal', async () => {
    const fixture = await createAwaitingCashApplication();

    const administrator = await createClubAdministrator(
      fixture.club.id,
    );

    await applicationsService.cancelCashApplication(
      fixture.account.id,
      fixture.application.id,
    );

    await expect(
      paymentsService.confirmCashPayment(
        administrator.account.id,
        fixture.club.id,
        fixture.payment.id,
      ),
    ).rejects.toBeInstanceOf(ConflictException);

    expect(
      await prisma.membership.count({
        where: {
          studentId: fixture.student.id,
          clubId: fixture.club.id,
        },
      }),
    ).toBe(0);
  });

  it('makes repeated student cancellation idempotent', async () => {
    const fixture = await createAwaitingCashApplication();

    const first =
      await applicationsService.cancelCashApplication(
        fixture.account.id,
        fixture.application.id,
      );

    const second =
      await applicationsService.cancelCashApplication(
        fixture.account.id,
        fixture.application.id,
      );

    expect(second).toEqual(first);
  });

  it('prevents cancellation of an unresolved online payment', async () => {
    const fixture = await createProcessingOnlinePayment();

    await expect(
      applicationsService.cancelCashApplication(
        fixture.account.id,
        fixture.application.id,
      ),
    ).rejects.toBeInstanceOf(ConflictException);

    const attempt =
      await prisma.paymentAttempt.findUniqueOrThrow({
        where: { id: fixture.attempt.id },
      });

    expect(attempt.status).toBe('PROCESSING');
  });

  it('prevents cancellation of a successfully paid online membership', async () => {
    const fixture = await createProcessingOnlinePayment();

    const event = await createOnlineProviderEvent(
      fixture.attempt.id,
      'SUCCEEDED',
    );

    await providerEventsService.processSignedEvent(event);

    await expect(
      applicationsService.cancelCashApplication(
        fixture.account.id,
        fixture.application.id,
      ),
    ).rejects.toBeInstanceOf(ConflictException);

    const application =
      await prisma.membershipApplication.findUniqueOrThrow({
        where: { id: fixture.application.id },
      });

    expect(application.status).toBe('PAID');

    expect(
      await prisma.membership.count({
        where: {
          studentId: fixture.student.id,
          clubId: fixture.club.id,
        },
      }),
    ).toBe(1);
  });

  it('does not permit cancellation before cash payment has been selected', async () => {
    const club = await createClub();
    const { account } = await createStudent();

    const { application } =
      await applicationsService.createOrdinaryApplication(
        account.id,
        club.id,
      );

    await expect(
      applicationsService.cancelCashApplication(
        account.id,
        application.id,
      ),
    ).rejects.toBeInstanceOf(ConflictException);

    const current =
      await prisma.membershipApplication.findUniqueOrThrow({
        where: { id: application.id },
      });

    expect(current.status).toBe('PENDING_PAYMENT');
  });

  it('preserves the original deadline for an awaiting cash application', async () => {
    const fixture = await createAwaitingCashApplication();

    const result = await applicationsService.getApplicationStatus(
      fixture.account.id,
      fixture.application.id,
    );

    expect(result.application.status).toBe('PENDING_PAYMENT');

    expect(result.payment?.status).toBe('AWAITING_CASH');

    expect(
      new Date(result.application.paymentDeadlineAt).getTime(),
    ).toBe(
      new Date(fixture.application.paymentDeadlineAt).getTime(),
    );
  });

  it('preserves automatic cash application expiration after the deadline', async () => {
    const fixture = await createAwaitingCashApplication();

    const now = Date.now();

    const deadline = new Date(now - MINUTE_MS);

    await prisma.membershipApplication.update({
      where: { id: fixture.application.id },

      data: {
        submittedAt: new Date(
          deadline.getTime() - 14 * DAY_MS,
        ),

        paymentDeadlineAt: deadline,

        originalDeadlineAt: deadline,
      },
    });

    await reconcileApplicationById(
      prisma,
      fixture.application.id,
    );

    const application =
      await prisma.membershipApplication.findUniqueOrThrow({
        where: { id: fixture.application.id },
      });

    const payment = await prisma.payment.findUniqueOrThrow({
      where: { id: fixture.payment.id },
    });

    expect(application.status).toBe('EXPIRED');
    expect(application.endReason).toBe('TIMEOUT');
    expect(payment.status).toBe('EXPIRED');
  });

  it('allows only one outcome when cancellation and cash confirmation happen concurrently', async () => {
    const fixture = await createAwaitingCashApplication();

    const administrator = await createClubAdministrator(
      fixture.club.id,
    );

    const results = await Promise.allSettled([
      applicationsService.cancelCashApplication(
        fixture.account.id,
        fixture.application.id,
      ),

      paymentsService.confirmCashPayment(
        administrator.account.id,
        fixture.club.id,
        fixture.payment.id,
      ),
    ]);

    expect(
      results.filter(result => result.status === 'fulfilled'),
    ).toHaveLength(1);

    expect(
      results.filter(result => result.status === 'rejected'),
    ).toHaveLength(1);

    const application =
      await prisma.membershipApplication.findUniqueOrThrow({
        where: { id: fixture.application.id },
      });

    const payment = await prisma.payment.findUniqueOrThrow({
      where: { id: fixture.payment.id },
    });

    const membershipCount = await prisma.membership.count({
      where: {
        studentId: fixture.student.id,
        clubId: fixture.club.id,
      },
    });

    if (application.status === 'PAID') {
      expect(payment.status).toBe('CONFIRMED');
      expect(membershipCount).toBe(1);
    } else {
      expect(application.status).toBe('CANCELED');
      expect(application.endReason).toBe('WITHDRAWN');
      expect(payment.status).toBe('EXPIRED');
      expect(membershipCount).toBe(0);
    }
  });
});
describe('Sprint 7 - Simulated online payment timeout', () => {

  function createTimeoutService() {
    return new SimulatedPaymentTimeoutService(
      prisma,

      new ConfigService({
        NODE_ENV: 'development',

        ENABLE_PAYMENT_SIMULATION: 'true',

        ENABLE_AUTOMATIC_PAYMENT_SIMULATION: 'true',
      }),

      simulatedProvider,

      providerEventsService,
    );
  }

  async function ageAttempt(
    applicationId: string,
    attemptId: string,
    ageMs: number,
  ) {
    const clock =
      await prisma.$queryRaw<{ now: Date }[]>`
        SELECT clock_timestamp() AS now
      `;

    const initiatedAt = new Date(
      clock[0].now.getTime() - ageMs,
    );

    await prisma.$transaction([
      prisma.membershipApplication.update({
        where: { id: applicationId },

        data: {
          submittedAt: initiatedAt,
        },
      }),

      prisma.paymentAttempt.update({
        where: { id: attemptId },

        data: {
          initiatedAt,
        },
      }),
    ]);
  }

  it('does not time out a newly initiated online payment', async () => {
    const fixture = await createProcessingOnlinePayment();

    const service = createTimeoutService();

    await service.reconcileTimedOutAttempts(
      fixture.application.id,
    );

    const attempt =
      await prisma.paymentAttempt.findUniqueOrThrow({
        where: { id: fixture.attempt.id },
      });

    expect(attempt.status).toBe('PROCESSING');
  });

  it('resolves a timed-out simulated payment without creating membership', async () => {
    const fixture = await createProcessingOnlinePayment();

    await ageAttempt(
      fixture.application.id,
      fixture.attempt.id,
      3 * MINUTE_MS,
    );

    const service = createTimeoutService();

    await service.reconcileTimedOutAttempts(fixture.application.id);

    const application =
      await prisma.membershipApplication.findUniqueOrThrow({
        where: { id: fixture.application.id },
      });

    const payment = await prisma.payment.findUniqueOrThrow({
      where: { id: fixture.payment.id },
    });

    const attempt =
      await prisma.paymentAttempt.findUniqueOrThrow({
        where: { id: fixture.attempt.id },
      });

    expect(application.status).toBe('PENDING_PAYMENT');
    expect(payment.status).toBe('FAILED');
    expect(attempt.status).toBe('FAILED');

    expect(attempt.failureCode)
      .toBe('SIMULATED_PAYMENT_TIMEOUT');

    expect(attempt.resolvedAt).not.toBeNull();

    expect(
      await prisma.membership.count({
        where: {
          studentId: fixture.student.id,
          clubId: fixture.club.id,
        },
      }),
    ).toBe(0);
  });

  it('preserves the application deadline after a timed-out payment attempt', async () => {
    const fixture = await createProcessingOnlinePayment();

    await ageAttempt(
      fixture.application.id,
      fixture.attempt.id,
      3 * MINUTE_MS,
    );

    const service = createTimeoutService();

    await service.reconcileTimedOutAttempts(
  fixture.application.id,
);

    const application =
      await prisma.membershipApplication.findUniqueOrThrow({
        where: { id: fixture.application.id },
      });

    expect(application.status).toBe('PENDING_PAYMENT');

    expect(application.paymentDeadlineAt.getTime())
      .toBe(
        new Date(fixture.application.paymentDeadlineAt).getTime(),
      );

    expect(application.processingGraceEndsAt).toBeNull();
  });

  it('allows a new payment attempt after definitive simulated timeout', async () => {
    const fixture = await createProcessingOnlinePayment();

    await ageAttempt(
      fixture.application.id,
      fixture.attempt.id,
      3 * MINUTE_MS,
    );

    const service = createTimeoutService();

    await service.reconcileTimedOutAttempts(fixture.application.id);

    const status = await applicationsService.getApplicationStatus(
      fixture.account.id,
      fixture.application.id,
    );

    expect(status.canRetry).toBe(true);

    const retry = await onlinePaymentsService.initiateOnlinePayment(
      fixture.account.id,
      fixture.application.id,
    );

    expect(retry.attempt.id).not.toBe(fixture.attempt.id);

    expect(retry.attempt.status).toBe('PROCESSING');
    expect(retry.existingAttempt).toBe(false);

    const event = await createOnlineProviderEvent(
      retry.attempt.id,
      'SUCCEEDED',
    );

    await providerEventsService.processSignedEvent(event);

    expect(
      await prisma.membership.count({
        where: {
          studentId: fixture.student.id,
          clubId: fixture.club.id,
        },
      }),
    ).toBe(1);
  });

  it('never invalidates an already confirmed online payment', async () => {
    const fixture = await createProcessingOnlinePayment();

    await ageAttempt(
      fixture.application.id,
      fixture.attempt.id,
      3 * MINUTE_MS,
    );

    const event = await createOnlineProviderEvent(
      fixture.attempt.id,
      'SUCCEEDED',
    );

    await providerEventsService.processSignedEvent(event);

    const service = createTimeoutService();

    await service.reconcileTimedOutAttempts(
  fixture.application.id,
);

    const attempt =
      await prisma.paymentAttempt.findUniqueOrThrow({
        where: { id: fixture.attempt.id },
      });

    const payment = await prisma.payment.findUniqueOrThrow({
      where: { id: fixture.payment.id },
    });

    expect(attempt.status).toBe('SUCCEEDED');
    expect(payment.status).toBe('CONFIRMED');

    expect(
      await prisma.membership.count({
        where: {
          studentId: fixture.student.id,
          clubId: fixture.club.id,
        },
      }),
    ).toBe(1);
  });

  it('does not affect pending in-person payments', async () => {
    const fixture = await createAwaitingCashApplication();

    const service = createTimeoutService();

    await service.reconcileTimedOutAttempts(
  fixture.application.id,
);

    const application =
      await prisma.membershipApplication.findUniqueOrThrow({
        where: { id: fixture.application.id },
      });

    const payment = await prisma.payment.findUniqueOrThrow({
      where: { id: fixture.payment.id },
    });

    expect(application.status).toBe('PENDING_PAYMENT');
    expect(payment.status).toBe('AWAITING_CASH');
  });

  it('requires reconciliation for a late success after definitive timeout', async () => {
    const fixture = await createProcessingOnlinePayment();

    await ageAttempt(
      fixture.application.id,
      fixture.attempt.id,
      3 * MINUTE_MS,
    );

    const service = createTimeoutService();

    await service.reconcileTimedOutAttempts(fixture.application.id);

    const event = await createOnlineProviderEvent(
      fixture.attempt.id,
      'SUCCEEDED',
    );

    await providerEventsService.processSignedEvent(event);

    const attempt =
      await prisma.paymentAttempt.findUniqueOrThrow({
        where: { id: fixture.attempt.id },
      });

    expect(attempt.status)
      .toBe('LATE_SUCCESS_REFUND_REQUIRED');

    expect(
      await prisma.membership.count({
        where: {
          studentId: fixture.student.id,
          clubId: fixture.club.id,
        },
      }),
    ).toBe(0);
  });
});
  describe('H.2.E - Club membership finances', () => {
  function createFinancesService() {
    return new ClubFinancesService(
      prisma,
      new ClubAdminAssignmentsService(prisma),
    );
  }

  async function getReportingYear() {
    const clock =
      await prisma.$queryRaw<
        { now: Date }[]
      >`
        SELECT clock_timestamp() AS now
      `;

    return Number(
      new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Hebron',
        year: 'numeric',
      }).format(clock[0].now),
    );
  }

  // TEST 1
  it('returns zero confirmed membership income for a club without payments', async () => {
    const club = await createClub();

    const administrator =
      await createClubAdministrator(club.id);

    const service = createFinancesService();

    const result =
      await service.getMembershipFinances(
        club.id,
        administrator.account.id,
      );

    expect(result.income.membership).toBe('0.00');

    expect(result.income.confirmedPayments).toBe(0);

    expect(result.income.cash).toBe('0.00');

    expect(result.income.online).toBe('0.00');

    expect(result.current.activeMembers).toBe(1);

    expect(result.history).toEqual([]);

    expect(result.future).toEqual({
      eventIncome: '0.00',
      expenses: '0.00',
      budgetRemaining: '0.00',
    });
  });

  // TEST 2
  it('reports pending cash separately without counting it as confirmed income', async () => {
    const fixture =
      await createAwaitingCashApplication();

    const administrator =
      await createClubAdministrator(
        fixture.club.id,
      );

    const service = createFinancesService();

    const result =
      await service.getMembershipFinances(
        fixture.club.id,
        administrator.account.id,
      );

    expect(result.income.membership).toBe('0.00');

    expect(result.income.confirmedPayments).toBe(0);

    expect(result.current.activeMembers).toBe(1);

    expect(
      result.current.pendingApplicationCount,
    ).toBe(1);

    expect(result.current.pendingCash).toEqual({
      amount: '30.00',

      count: 1,

      ordinary: {
        amount: '30.00',
        count: 1,
      },

      boardNomination: {
        amount: '0.00',
        count: 0,
      },
    });

    expect(result.history).toEqual([]);
  });

  // TEST 3
  it('counts confirmed ordinary cash payments as membership income', async () => {
    const fixture =
      await createAwaitingCashApplication();

    const administrator =
      await createClubAdministrator(
        fixture.club.id,
      );

    await paymentsService.confirmCashPayment(
      administrator.account.id,
      fixture.club.id,
      fixture.payment.id,
    );

    const service = createFinancesService();

    const result =
      await service.getMembershipFinances(
        fixture.club.id,
        administrator.account.id,
      );

    expect(result.income.membership).toBe('30.00');

    expect(result.income.confirmedPayments).toBe(1);

    expect(result.income.firstTime).toBe('30.00');

    expect(result.income.renewal).toBe('0.00');

    expect(result.income.ordinary).toBe('30.00');

    expect(result.income.boardNomination).toBe('0.00');

    expect(result.income.cash).toBe('30.00');

    expect(result.income.online).toBe('0.00');

    expect(
      result.income.cashByAuthority.clubAdministrator,
    ).toBe('30.00');

    expect(
      result.income.cashByAuthority.deanship,
    ).toBe('0.00');

    expect(result.current.activeMembers).toBe(2);

    expect(result.current.pendingCash.count).toBe(0);

    expect(result.history).toHaveLength(1);

    expect(result.history[0]).toMatchObject({
      paymentId: fixture.payment.id,

      applicationKind: 'ORDINARY',

      feeType: 'FIRST_TIME',

      amount: '30.00',

      currency: 'ILS',

      method: 'IN_PERSON',

      status: 'CONFIRMED',

      confirmedBy: {
        role: 'STUDENT',
      },
    });
  });

  // TEST 4
  it('does not double count an idempotently confirmed payment', async () => {
    const fixture =
      await createAwaitingCashApplication();

    const administrator =
      await createClubAdministrator(
        fixture.club.id,
      );

    await paymentsService.confirmCashPayment(
      administrator.account.id,
      fixture.club.id,
      fixture.payment.id,
    );

    await paymentsService.confirmCashPayment(
      administrator.account.id,
      fixture.club.id,
      fixture.payment.id,
    );

    const service = createFinancesService();

    const result =
      await service.getMembershipFinances(
        fixture.club.id,
        administrator.account.id,
      );

    expect(result.income.membership).toBe('30.00');

    expect(result.income.confirmedPayments).toBe(1);

    expect(result.history).toHaveLength(1);

    expect(result.current.activeMembers).toBe(2);
  });

  // TEST 5
  it('includes verified online payments in membership income', async () => {
    const fixture =
      await createProcessingOnlinePayment();

    const administrator =
      await createClubAdministrator(
        fixture.club.id,
      );

    const event =
      await createOnlineProviderEvent(
        fixture.attempt.id,
        'SUCCEEDED',
      );

    await providerEventsService.processSignedEvent(
      event,
    );

    const service = createFinancesService();

    const result =
      await service.getMembershipFinances(
        fixture.club.id,
        administrator.account.id,
      );

    expect(result.income.membership).toBe('30.00');

    expect(result.income.online).toBe('30.00');

    expect(result.income.cash).toBe('0.00');

    expect(result.income.confirmedPayments).toBe(1);

    expect(result.current.activeMembers).toBe(2);

    expect(result.history[0]).toMatchObject({
      paymentId: fixture.payment.id,

      method: 'ONLINE',

      provider: 'SIMULATED',

      amount: '30.00',

      status: 'CONFIRMED',
    });
  });

  // TEST 6
  it('excludes processing online payments from confirmed income', async () => {
    const fixture =
      await createProcessingOnlinePayment();

    const administrator =
      await createClubAdministrator(
        fixture.club.id,
      );

    const service = createFinancesService();

    const result =
      await service.getMembershipFinances(
        fixture.club.id,
        administrator.account.id,
      );

    expect(result.income.membership).toBe('0.00');

    expect(result.income.confirmedPayments).toBe(0);

    expect(
      result.current.pendingApplicationCount,
    ).toBe(1);

    expect(result.current.pendingCash.count).toBe(0);

    expect(result.current.activeMembers).toBe(1);

    expect(result.history).toEqual([]);
  });

  // TEST 7
  it('excludes definitively failed online payments from confirmed income', async () => {
    const fixture =
      await createProcessingOnlinePayment();

    const administrator =
      await createClubAdministrator(
        fixture.club.id,
      );

    const event =
      await createOnlineProviderEvent(
        fixture.attempt.id,
        'FAILED',
      );

    await providerEventsService.processSignedEvent(
      event,
    );

    const service = createFinancesService();

    const result =
      await service.getMembershipFinances(
        fixture.club.id,
        administrator.account.id,
      );

    expect(result.income.membership).toBe('0.00');

    expect(result.income.confirmedPayments).toBe(0);

    expect(result.current.activeMembers).toBe(1);

    expect(result.history).toEqual([]);
  });

  // TEST 8
  it('filters income by reporting year without changing current membership counts', async () => {
    const fixture =
      await createAwaitingCashApplication();

    const administrator =
      await createClubAdministrator(
        fixture.club.id,
      );

    await paymentsService.confirmCashPayment(
      administrator.account.id,
      fixture.club.id,
      fixture.payment.id,
    );

    const service = createFinancesService();

    const year = await getReportingYear();

    const current =
      await service.getMembershipFinances(
        fixture.club.id,
        administrator.account.id,
        year,
      );

    const previous =
      await service.getMembershipFinances(
        fixture.club.id,
        administrator.account.id,
        year - 1,
      );

    expect(current.income.membership).toBe('30.00');

    expect(previous.income.membership).toBe('0.00');

    expect(previous.income.confirmedPayments).toBe(0);

    expect(previous.history).toEqual([]);

    expect(current.current.activeMembers).toBe(2);

    expect(previous.current.activeMembers).toBe(2);

    expect(previous.reportingPeriod.year).toBe(
      year - 1,
    );
  });

  // TEST 9
  it('does not remove current pending cash when viewing a previous financial year', async () => {
    const fixture =
      await createAwaitingCashApplication();

    const administrator =
      await createClubAdministrator(
        fixture.club.id,
      );

    const service = createFinancesService();

    const year = await getReportingYear();

    const result =
      await service.getMembershipFinances(
        fixture.club.id,
        administrator.account.id,
        year - 1,
      );

    expect(result.income.membership).toBe('0.00');

    expect(
      result.current.pendingCash.amount,
    ).toBe('30.00');

    expect(
      result.current.pendingCash.count,
    ).toBe(1);
  });

  // TEST 10
  it('excludes another club’s confirmed payments', async () => {
    const first =
      await createAwaitingCashApplication();

    const second =
      await createAwaitingCashApplication();

    const firstAdmin =
      await createClubAdministrator(
        first.club.id,
      );

    const secondAdmin =
      await createClubAdministrator(
        second.club.id,
      );

    await paymentsService.confirmCashPayment(
      firstAdmin.account.id,
      first.club.id,
      first.payment.id,
    );

    await paymentsService.confirmCashPayment(
      secondAdmin.account.id,
      second.club.id,
      second.payment.id,
    );

    const service = createFinancesService();

    const result =
      await service.getMembershipFinances(
        first.club.id,
        firstAdmin.account.id,
      );

    expect(result.income.membership).toBe('30.00');

    expect(result.income.confirmedPayments).toBe(1);

    expect(result.history).toHaveLength(1);

    expect(result.history[0].paymentId).toBe(
      first.payment.id,
    );

    expect(
      result.history.map(item => item.paymentId),
    ).not.toContain(second.payment.id);
  });

  // TEST 11
  it('rejects ordinary students from accessing club finances', async () => {
    const club = await createClub();

    const { account } =
      await createStudent();

    const service = createFinancesService();

    await expect(
      service.getMembershipFinances(
        club.id,
        account.id,
      ),
    ).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  // TEST 12
  it('rejects administrators accessing another club’s finances', async () => {
    const club = await createClub();

    const otherClub = await createClub();

    const administrator =
      await createClubAdministrator(club.id);

    const service = createFinancesService();

    await expect(
      service.getMembershipFinances(
        otherClub.id,
        administrator.account.id,
      ),
    ).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  // TEST 13
  it('rejects administrators with revoked assignments', async () => {
    const club = await createClub();

    const administrator =
      await createClubAdministrator(club.id);

    const adminService =
      new ClubAdminAssignmentsService(prisma);

    await adminService.revokeAdmin(
      club.id,
      administrator.assignment.id,
      administrator.deanship.id,
    );

    const service = createFinancesService();

    await expect(
      service.getMembershipFinances(
        club.id,
        administrator.account.id,
      ),
    ).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  // TEST 14
  it('rejects disabled administrator accounts from financial reporting', async () => {
    const club = await createClub();

    const administrator =
      await createClubAdministrator(club.id);

    await prisma.account.update({
      where: {
        id: administrator.account.id,
      },

      data: {
        status: 'DISABLED',
      },
    });

    const service = createFinancesService();

    await expect(
      service.getMembershipFinances(
        club.id,
        administrator.account.id,
      ),
    ).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  // TEST 15
  it('rejects invalid or future reporting years', async () => {
    const club = await createClub();

    const administrator =
      await createClubAdministrator(club.id);

    const service = createFinancesService();

    const year = await getReportingYear();

    for (const invalidYear of [
      1999,
      year + 1,
      2025.5,
    ]) {
      await expect(
        service.getMembershipFinances(
          club.id,
          administrator.account.id,
          invalidYear,
        ),
      ).rejects.toMatchObject({
        status: 400,
      });
    }
  });
});
describe('H.2.D - Club member directory', () => {
  function createMembersService() {
    return new ClubMembersService(
      prisma,
      new ClubAdminAssignmentsService(prisma),
    );
  }

  async function createMembershipPeriod(
    clubId: string,
    studentId: string,
    startOffsetDays: number,
    endOffsetDays: number,
  ) {
    const now = Date.now();

    return prisma.membership.create({
      data: {
        clubId,
        studentId,

        activatedAt: new Date(
          now + startOffsetDays * DAY_MS,
        ),

        expiresAt: new Date(
          now + endOffsetDays * DAY_MS,
        ),
      },
    });
  }

  // TEST 1
it('returns the administrator when the club has no other members', async () => {
  const club = await createClub();

  const administrator =
    await createClubAdministrator(club.id);

  const service = createMembersService();

  const result = await service.getClubMembers(
    club.id,
    administrator.account.id,
  );

  expect(result.clubId).toBe(club.id);

  expect(result.members).toHaveLength(1);

  expect(result.members[0]).toMatchObject({
    studentId: administrator.student.id,
    status: 'ACTIVE',
  });

  expect(result.stats).toEqual({
    totalMembers: 1,
    activeMembers: 1,
    upcomingMembers: 0,
    expiredMembers: 0,
  });
});

  // TEST 2
  it('returns active members with their academic and membership information', async () => {
    const club = await createClub();

    const administrator =
      await createClubAdministrator(club.id);

    const { student, major, faculty } =
      await createStudent();

    const membership =
      await createMembershipPeriod(
        club.id,
        student.id,
        -30,
        335,
      );

    const service = createMembersService();

    const result = await service.getClubMembers(
      club.id,
      administrator.account.id,
    );

expect(result.stats).toEqual({
  totalMembers: 2,
  activeMembers: 2,
  upcomingMembers: 0,
  expiredMembers: 0,
});
const member = result.members.find(
  item => item.studentId === student.id,
);

expect(member).toBeDefined();
    expect(member!).toMatchObject({
      studentId: student.id,

      universityId: student.universityId,

      fullName: student.fullName,

      email: student.email,

      status: 'ACTIVE',

      major: {
        id: major.id,
        name: major.name,

        faculty: {
          id: faculty.id,
          name: faculty.name,
        },
      },

      membership: {
        id: membership.id,

        membershipNumber:
          membership.membershipNumber,

        status: 'ACTIVE',
      },
    });

    expect(
      member!.membershipHistory,
    ).toHaveLength(1);
  });

  // TEST 3
  it('does not count unpaid applicants as members', async () => {
    const club = await createClub();

    const administrator =
      await createClubAdministrator(club.id);

    const { account } = await createStudent();

    await applicationsService.createOrdinaryApplication(
      account.id,
      club.id,
    );

    const service = createMembersService();

    const result = await service.getClubMembers(
      club.id,
      administrator.account.id,
    );

expect(result.stats.totalMembers).toBe(1);

expect(result.stats.activeMembers).toBe(1);

expect(result.members).toHaveLength(1);

expect(result.members[0].studentId).toBe(
  administrator.student.id,
);
  });

  // TEST 4
  it('counts a student with multiple membership periods only once', async () => {
    const club = await createClub();

    const administrator =
      await createClubAdministrator(club.id);

    const { student } = await createStudent();

    const expired =
      await createMembershipPeriod(
        club.id,
        student.id,
        -730,
        -365,
      );

    const active =
      await createMembershipPeriod(
        club.id,
        student.id,
        -30,
        335,
      );

    const upcoming =
      await createMembershipPeriod(
        club.id,
        student.id,
        336,
        701,
      );

    const service = createMembersService();

    const result = await service.getClubMembers(
      club.id,
      administrator.account.id,
    );

expect(result.stats).toEqual({
  totalMembers: 2,
  activeMembers: 2,
  upcomingMembers: 0,
  expiredMembers: 0,
});

expect(result.members).toHaveLength(2);

const member = result.members.find(
  item => item.studentId === student.id,
)!;

expect(member).toBeDefined();

    expect(member.status).toBe('ACTIVE');

    expect(member.membership.id).toBe(active.id);

    expect(member.firstMembershipAt).toEqual(
      expired.activatedAt,
    );

    expect(member.membershipHistory).toHaveLength(3);

    expect(
      member.membershipHistory.map(
        item => item.id,
      ),
    ).toEqual(
      expect.arrayContaining([
        expired.id,
        active.id,
        upcoming.id,
      ]),
    );
  });

  // TEST 5
  it('distinguishes active, upcoming and expired members', async () => {
    const club = await createClub();

    const administrator =
      await createClubAdministrator(club.id);

    const active = await createStudent();

    const upcoming = await createStudent();

    const expired = await createStudent();

    await createMembershipPeriod(
      club.id,
      active.student.id,
      -30,
      335,
    );

    await createMembershipPeriod(
      club.id,
      upcoming.student.id,
      10,
      375,
    );

    await createMembershipPeriod(
      club.id,
      expired.student.id,
      -400,
      -35,
    );

    const service = createMembersService();

    const result = await service.getClubMembers(
      club.id,
      administrator.account.id,
    );

  expect(result.stats).toEqual({
  totalMembers: 4,
  activeMembers: 2,
  upcomingMembers: 1,
  expiredMembers: 1,
});

    expect(result.members).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          studentId: active.student.id,
          status: 'ACTIVE',
        }),

        expect.objectContaining({
          studentId: upcoming.student.id,
          status: 'UPCOMING',
        }),

        expect.objectContaining({
          studentId: expired.student.id,
          status: 'EXPIRED',
        }),
      ]),
    );
  });

  // TEST 6
  it('selects the nearest upcoming membership when no active period exists', async () => {
    const club = await createClub();

    const administrator =
      await createClubAdministrator(club.id);

    const { student } = await createStudent();

    await createMembershipPeriod(
      club.id,
      student.id,
      -400,
      -35,
    );

    const nearest =
      await createMembershipPeriod(
        club.id,
        student.id,
        10,
        375,
      );

    await createMembershipPeriod(
      club.id,
      student.id,
      376,
      741,
    );

    const service = createMembersService();

    const result = await service.getClubMembers(
      club.id,
      administrator.account.id,
    );

const member = result.members.find(
  item => item.studentId === student.id,
);

expect(member).toBeDefined();

expect(member!.status).toBe('UPCOMING');

expect(member!.membership.id).toBe(nearest.id);

expect(result.stats.upcomingMembers).toBe(1);

expect(result.stats.activeMembers).toBe(1);
  });

  // TEST 7
  it('does not expose membership records belonging to another club', async () => {
    const club = await createClub();

    const otherClub = await createClub();

    const administrator =
      await createClubAdministrator(club.id);

    const { student } = await createStudent();

    const ownMembership =
      await createMembershipPeriod(
        club.id,
        student.id,
        -30,
        335,
      );

    const otherMembership =
      await createMembershipPeriod(
        otherClub.id,
        student.id,
        -30,
        335,
      );

    const otherStudent = await createStudent();

    await createMembershipPeriod(
      otherClub.id,
      otherStudent.student.id,
      -30,
      335,
    );

    const service = createMembersService();

    const result = await service.getClubMembers(
      club.id,
      administrator.account.id,
    );

expect(result.members).toHaveLength(2);

expect(
  result.members.map(member => member.studentId),
).toEqual(
  expect.arrayContaining([
    administrator.student.id,
    student.id,
  ]),
);

expect(
  result.members.map(member => member.studentId),
).not.toContain(otherStudent.student.id);

const member = result.members.find(
  item => item.studentId === student.id,
)!;

expect(member).toBeDefined();

expect(member.membershipHistory).toHaveLength(1);

expect(member.membershipHistory[0].id).toBe(
  ownMembership.id,
);

expect(
  member.membershipHistory.map(
    membership => membership.id,
  ),
).not.toContain(otherMembership.id);
  });

  // TEST 8
  it('rejects ordinary students even if they are active club members', async () => {
    const club = await createClub();

    const { student, account } =
      await createStudent();

    await createMembershipPeriod(
      club.id,
      student.id,
      -30,
      335,
    );

    const service = createMembersService();

    await expect(
      service.getClubMembers(
        club.id,
        account.id,
      ),
    ).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  // TEST 9
  it('rejects administrators attempting to access another club directory', async () => {
    const club = await createClub();

    const otherClub = await createClub();

    const administrator =
      await createClubAdministrator(club.id);

    const service = createMembersService();

    await expect(
      service.getClubMembers(
        otherClub.id,
        administrator.account.id,
      ),
    ).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  // TEST 10
  it('rejects administrators whose assignment has been revoked', async () => {
    const club = await createClub();

    const administrator =
      await createClubAdministrator(club.id);

    const adminService =
      new ClubAdminAssignmentsService(prisma);

    await adminService.revokeAdmin(
      club.id,
      administrator.assignment.id,
      administrator.deanship.id,
    );

    const service = createMembersService();

    await expect(
      service.getClubMembers(
        club.id,
        administrator.account.id,
      ),
    ).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  // TEST 11
  it('rejects disabled administrators', async () => {
    const club = await createClub();

    const administrator =
      await createClubAdministrator(club.id);

    await prisma.account.update({
      where: {
        id: administrator.account.id,
      },

      data: {
        status: 'DISABLED',
      },
    });

    const service = createMembersService();

    await expect(
      service.getClubMembers(
        club.id,
        administrator.account.id,
      ),
    ).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  // TEST 12
  it('rejects administrators of archived clubs', async () => {
    const club = await createClub();

    const administrator =
      await createClubAdministrator(club.id);

    await prisma.club.update({
      where: {
        id: club.id,
      },

      data: {
        status: 'ARCHIVED',
      },
    });

    const service = createMembersService();

    await expect(
      service.getClubMembers(
        club.id,
        administrator.account.id,
      ),
    ).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });
});
  // TEST 1
  it('creates a first-time ordinary application with the correct fee', async () => {
    const club = await createClub();

    const { account, student } =
      await createStudent();

    const result =
      await applicationsService.createOrdinaryApplication(
        account.id,
        club.id,
      );

    expect(result.application.clubId).toBe(club.id);

    expect(result.application.studentId).toBe(
      student.id,
    );

    expect(result.application.kind).toBe('ORDINARY');

    expect(result.application.status).toBe(
      'PENDING_PAYMENT',
    );

    expect(result.application.feeType).toBe(
      'FIRST_TIME',
    );

    expect(result.application.quotedAmount).toBe(
      '30.00',
    );

    expect(result.application.currency).toBe('ILS');

    expect(
      result.application.feeVersionId,
    ).toBeTruthy();
  });

  // TEST 2
  it('sets an always-open deadline exactly 14 days after submission', async () => {
    const club = await createClub();

    const { account } = await createStudent();

    const { application } =
      await applicationsService.createOrdinaryApplication(
        account.id,
        club.id,
      );

    expect(
      application.paymentDeadlineAt.getTime() -
        application.submittedAt.getTime(),
    ).toBe(14 * DAY_MS);

    expect(application.originalDeadlineAt).toEqual(
      application.paymentDeadlineAt,
    );

    expect(
      application.registrationModeAtSubmission,
    ).toBe('ALWAYS_OPEN');

    expect(
      application.registrationWindowId,
    ).toBeNull();
  });

  // TEST 3
  it('rejects a second live application for the same student and club', async () => {
    const club = await createClub();

    const { account, student } =
      await createStudent();

    await applicationsService.createOrdinaryApplication(
      account.id,
      club.id,
    );

    await expect(
      applicationsService.createOrdinaryApplication(
        account.id,
        club.id,
      ),
    ).rejects.toBeInstanceOf(ConflictException);

    const count =
      await prisma.membershipApplication.count({
        where: {
          clubId: club.id,
          studentId: student.id,
        },
      });

    expect(count).toBe(1);
  });

  // TEST 4
  it('allows exactly one of two concurrent application requests', async () => {
    const club = await createClub();

    const { account, student } =
      await createStudent();

    const results = await Promise.allSettled([
      applicationsService.createOrdinaryApplication(
        account.id,
        club.id,
      ),

      applicationsService.createOrdinaryApplication(
        account.id,
        club.id,
      ),
    ]);

    const successful = results.filter(
      (result) => result.status === 'fulfilled',
    );

    const rejected = results.filter(
      (result) => result.status === 'rejected',
    );

    expect(successful).toHaveLength(1);

    expect(rejected).toHaveLength(1);

    const count =
      await prisma.membershipApplication.count({
        where: {
          clubId: club.id,
          studentId: student.id,
          status: {
            in: [
              'PENDING_PAYMENT',
              'PAYMENT_PROCESSING',
            ],
          },
        },
      });

    expect(count).toBe(1);
  });

  // TEST 5
  it('uses renewal pricing when a previous membership has expired', async () => {
    const club = await createClub();

    const { account, student } =
      await createStudent();

    await prisma.membership.create({
      data: {
        clubId: club.id,
        studentId: student.id,

        activatedAt: new Date(
          '2024-01-01T00:00:00.000Z',
        ),

        expiresAt: new Date(
          '2025-01-01T00:00:00.000Z',
        ),
      },
    });

    const { application } =
      await applicationsService.createOrdinaryApplication(
        account.id,
        club.id,
      );

    expect(application.feeType).toBe('RENEWAL');

    expect(application.quotedAmount).toBe('20.00');
  });

  // TEST 6
  it('rejects applications from existing active members', async () => {
    const club = await createClub();

    const { account, student } =
      await createStudent();

    await prisma.membership.create({
      data: {
        clubId: club.id,
        studentId: student.id,

        activatedAt: new Date(
          Date.now() - DAY_MS,
        ),

        expiresAt: new Date(
          Date.now() + 364 * DAY_MS,
        ),
      },
    });

    await expect(
      applicationsService.createOrdinaryApplication(
        account.id,
        club.id,
      ),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  // TEST 7
  it('rejects applications to archived clubs', async () => {
    const club = await createClub();

    const { account } = await createStudent();

    await clubsService.archive(club.id);

    await expect(
      applicationsService.createOrdinaryApplication(
        account.id,
        club.id,
      ),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  // TEST 8
  it('rejects applications before a scheduled window opens', async () => {
    const club = await createClub('WINDOWED');

    const { account } = await createStudent();

    await expect(
      applicationsService.createOrdinaryApplication(
        account.id,
        club.id,
      ),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  // TEST 9
  it('uses the locked fee version and closing deadline of an active registration window', async () => {
    const club = await createClub('WINDOWED');

    const { account } = await createStudent();

    const window = await createActiveWindow(
      club.id,
    );

    const { application } =
      await applicationsService.createOrdinaryApplication(
        account.id,
        club.id,
      );

    const storedWindow =
      await prisma.clubRegistrationWindow.findUniqueOrThrow({
        where: { id: window.id },
      });

    expect(
      application.registrationModeAtSubmission,
    ).toBe('WINDOWED');

    expect(
      application.registrationWindowId,
    ).toBe(window.id);

    expect(
      application.paymentDeadlineAt,
    ).toEqual(window.closesAt);

    expect(application.feeVersionId).toBe(
      storedWindow.effectiveFeeVersionId,
    );

    expect(application.quotedAmount).toBe('30.00');
  });

  // TEST 10
  it('preserves the application quote when a later fee version exists', async () => {
    const club = await createClub();

    const { account } = await createStudent();

    const { application } =
      await applicationsService.createOrdinaryApplication(
        account.id,
        club.id,
      );

    await prisma.clubMembershipFeeVersion.create({
      data: {
        clubId: club.id,
        firstTimeFee: '55.00',
        renewalFee: '45.00',
        currency: 'ILS',

        effectiveAt: new Date(
          application.submittedAt.getTime() +
            60_000,
        ),
      },
    });

    const stored =
      await prisma.membershipApplication.findUniqueOrThrow({
        where: { id: application.id },
      });

    expect(stored.quotedAmount.toFixed(2)).toBe(
      '30.00',
    );

    expect(stored.feeVersionId).toBe(
      application.feeVersionId,
    );
  });

  // TEST 11
  it('rejects a student outside the allowed faculty', async () => {
    const { account } = await createStudent();

    const otherFaculty = await prisma.faculty.create({
      data: {
        name: `Restricted Faculty ${uniqueSuffix()}`,
      },
    });

    const club = await createClub('ALWAYS_OPEN', {
      classification: 'FACULTY_BASED',
      facultyId: otherFaculty.id,
    });

    await expect(
      applicationsService.createOrdinaryApplication(
        account.id,
        club.id,
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  // TEST 12
  it('does not create a membership or payment upon application submission', async () => {
    const club = await createClub();

    const { account, student } =
      await createStudent();

    const { application } =
      await applicationsService.createOrdinaryApplication(
        account.id,
        club.id,
      );

    const memberships =
      await prisma.membership.count({
        where: {
          clubId: club.id,
          studentId: student.id,
        },
      });

    const payments = await prisma.payment.count({
      where: {
        membershipApplicationId: application.id,
      },
    });

    expect(memberships).toBe(0);

    expect(payments).toBe(0);

    expect(application.status).toBe(
      'PENDING_PAYMENT',
    );
  });

  // TEST 13
  it('rejects an account without a valid active student identity', async () => {
    const club = await createClub();

    const { account } = await createStudent();

    await prisma.account.update({
      where: { id: account.id },

      data: {
        status: 'ACTIVE',
        universityStudentId: null,
      },
    });

    await expect(
      applicationsService.createOrdinaryApplication(
        account.id,
        club.id,
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
  it('offers APPLY before the student submits an application', async () => {
  const club = await createClub();

  const { account } = await createStudent();

  const quote =
    await clubsService.getMembershipQuoteForAccount(
      account.id,
      club.id,
      true,
    );

  expect(quote.action).toBe('APPLY');

  expect(quote.canApply).toBe(true);

  expect(quote.hasPendingApplication).toBe(false);

  expect(quote.pendingApplication).toBeNull();
});

it('changes the student action to CONTINUE_PAYMENT after submission', async () => {
  const club = await createClub();

  const { account } = await createStudent();

  const { application } =
    await applicationsService.createOrdinaryApplication(
      account.id,
      club.id,
    );

  const quote =
    await clubsService.getMembershipQuoteForAccount(
      account.id,
      club.id,
      true,
    );

  expect(quote.action).toBe('CONTINUE_PAYMENT');

  expect(quote.canApply).toBe(false);

  expect(quote.hasPendingApplication).toBe(true);

  expect(quote.pendingApplication?.id).toBe(
    application.id,
  );

  expect(
    quote.pendingApplication?.quotedAmount,
  ).toBe('30.00');
});

it('does not expose another student pending application', async () => {
  const club = await createClub();

  const first = await createStudent();

  const second = await createStudent();

  await applicationsService.createOrdinaryApplication(
    first.account.id,
    club.id,
  );

  const quote =
    await clubsService.getMembershipQuoteForAccount(
      second.account.id,
      club.id,
      true,
    );

  expect(quote.action).toBe('APPLY');

  expect(quote.hasPendingApplication).toBe(false);

  expect(quote.pendingApplication).toBeNull();
});

it('shows membership details for an active member', async () => {
  const club = await createClub();

  const { student, account } =
    await createStudent();

  const membership = await prisma.membership.create({
    data: {
      clubId: club.id,
      studentId: student.id,

      activatedAt: new Date(
        Date.now() - DAY_MS,
      ),

      expiresAt: new Date(
        Date.now() + 364 * DAY_MS,
      ),
    },
  });

  const quote =
    await clubsService.getMembershipQuoteForAccount(
      account.id,
      club.id,
      true,
    );

  expect(quote.action).toBe('ACTIVE_MEMBER');

  expect(quote.canApply).toBe(false);

  expect(quote.alreadyActiveMember).toBe(true);

  expect(quote.activeMembership?.id).toBe(
    membership.id,
  );

  expect(
    quote.activeMembership?.membershipNumber,
  ).toMatch(/^CH-\d{4}-\d{6,}$/);
});
describe('Sprint 6.D - Cash payment selection', () => {
  it('creates an awaiting-cash payment using the frozen application quote', async () => {
    const club = await createClub();

    const { account, student } =
      await createStudent();

    const { application } =
      await applicationsService.createOrdinaryApplication(
        account.id,
        club.id,
      );

    const result =
      await paymentsService.selectCashPayment(
        account.id,
        application.id,
      );

    expect(result.payment.method).toBe(
      'IN_PERSON',
    );

    expect(result.payment.provider).toBe(
      'MANUAL',
    );

    expect(result.payment.status).toBe(
      'AWAITING_CASH',
    );

    expect(result.payment.amount).toBe(
      '30.00',
    );

    expect(result.payment.currency).toBe(
      'ILS',
    );

    expect(
      result.payment.membershipApplicationId,
    ).toBe(application.id);

    expect(result.payment.confirmedAt).toBeNull();

    expect(
      result.payment.confirmedByAccountId,
    ).toBeNull();

    const memberships =
      await prisma.membership.count({
        where: {
          clubId: club.id,
          studentId: student.id,
        },
      });

    expect(memberships).toBe(0);
  });

  it('returns the existing cash payment when selection is repeated', async () => {
    const club = await createClub();

    const { account } = await createStudent();

    const { application } =
      await applicationsService.createOrdinaryApplication(
        account.id,
        club.id,
      );

    const first =
      await paymentsService.selectCashPayment(
        account.id,
        application.id,
      );

    const second =
      await paymentsService.selectCashPayment(
        account.id,
        application.id,
      );

    expect(first.payment.id).toBe(
      second.payment.id,
    );

    const count =
      await prisma.payment.count({
        where: {
          membershipApplicationId:
            application.id,
        },
      });

    expect(count).toBe(1);
  });

  it('prevents duplicate cash payments during concurrent selection', async () => {
    const club = await createClub();

    const { account } = await createStudent();

    const { application } =
      await applicationsService.createOrdinaryApplication(
        account.id,
        club.id,
      );

    const [first, second] =
      await Promise.all([
        paymentsService.selectCashPayment(
          account.id,
          application.id,
        ),

        paymentsService.selectCashPayment(
          account.id,
          application.id,
        ),
      ]);

    expect(first.payment.id).toBe(
      second.payment.id,
    );

    const count =
      await prisma.payment.count({
        where: {
          membershipApplicationId:
            application.id,
        },
      });

    expect(count).toBe(1);
  });

  it('prevents another student from selecting payment for the application', async () => {
    const club = await createClub();

    const first = await createStudent();

    const second = await createStudent();

    const { application } =
      await applicationsService.createOrdinaryApplication(
        first.account.id,
        club.id,
      );

    await expect(
      paymentsService.selectCashPayment(
        second.account.id,
        application.id,
      ),
    ).rejects.toMatchObject({
      status: 404,
    });
  });

  it('rejects cash selection after the payment deadline', async () => {
    const club = await createClub();

    const { account } = await createStudent();

    const { application } =
      await applicationsService.createOrdinaryApplication(
        account.id,
        club.id,
      );

    await prisma.membershipApplication.update({
      where: {
        id: application.id,
      },

      data: {
        submittedAt: new Date(
          Date.now() - 15 * DAY_MS,
        ),

        paymentDeadlineAt: new Date(
          Date.now() - DAY_MS,
        ),

        originalDeadlineAt: new Date(
          Date.now() - DAY_MS,
        ),
      },
    });

    await expect(
      paymentsService.selectCashPayment(
        account.id,
        application.id,
      ),
    ).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  it('rejects cash payment selection after the club is archived', async () => {
    const club = await createClub();

    const { account } = await createStudent();

    const { application } =
      await applicationsService.createOrdinaryApplication(
        account.id,
        club.id,
      );

    await clubsService.archive(club.id);

    await expect(
      paymentsService.selectCashPayment(
        account.id,
        application.id,
      ),
    ).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('changes the student membership action to AWAITING_CASH', async () => {
    const club = await createClub();

    const { account } = await createStudent();

    const { application } =
      await applicationsService.createOrdinaryApplication(
        account.id,
        club.id,
      );

    const { payment } =
      await paymentsService.selectCashPayment(
        account.id,
        application.id,
      );

    const quote =
      await clubsService.getMembershipQuoteForAccount(
        account.id,
        club.id,
        true,
      );

    expect(quote.action).toBe(
      'AWAITING_CASH',
    );

    expect(quote.canApply).toBe(false);

    expect(
      quote.pendingApplication?.paymentId,
    ).toBe(payment.id);

    expect(
      quote.pendingApplication?.paymentMethod,
    ).toBe('IN_PERSON');

    expect(
      quote.pendingApplication?.paymentStatus,
    ).toBe('AWAITING_CASH');
  });
});
describe('Sprint 6.D - Cash payment confirmation', () => {
  // TEST 1
  it('atomically confirms cash payment and activates membership', async () => {
    const {
      club,
      student,
      application,
      payment,
    } = await createAwaitingCashApplication();

    const administrator =
      await createClubAdministrator(club.id);

    const result =
      await paymentsService.confirmCashPayment(
        administrator.account.id,
        club.id,
        payment.id,
      );

    expect(result.payment.status).toBe('CONFIRMED');

    expect(result.application.status).toBe('PAID');

    expect(result.alreadyConfirmed).toBe(false);

    expect(result.payment.confirmedByAccountId).toBe(
      administrator.account.id,
    );

    expect(result.payment.confirmedAt).not.toBeNull();

    expect(result.membership.clubId).toBe(club.id);

    expect(result.membership.studentId).toBe(
      student.id,
    );

    expect(result.membership.sourceApplicationId).toBe(
      application.id,
    );

    expect(result.membership.sourcePaymentId).toBe(
      payment.id,
    );

    expect(result.membership.membershipNumber).toMatch(
      /^CH-\d{4}-\d{6,}$/,
    );

    expect(result.membership.activatedAt).toEqual(
      result.payment.confirmedAt,
    );

    expect(result.membership.confirmedPaymentAt).toEqual(
      result.payment.confirmedAt,
    );

    expect(result.application.paidAt).toEqual(
      result.payment.confirmedAt,
    );

    const storedApplication =
      await prisma.membershipApplication.findUniqueOrThrow({
        where: { id: application.id },
      });

    const storedPayment =
      await prisma.payment.findUniqueOrThrow({
        where: { id: payment.id },
      });

    expect(storedApplication.status).toBe('PAID');

    expect(storedPayment.status).toBe('CONFIRMED');

    const memberships = await prisma.membership.count({
      where: {
        sourceApplicationId: application.id,
      },
    });

    expect(memberships).toBe(1);
  });

  // TEST 2
  it('activates membership for exactly one calendar year', async () => {
    const { club, payment } =
      await createAwaitingCashApplication();

    const administrator =
      await createClubAdministrator(club.id);

    const { membership } =
      await paymentsService.confirmCashPayment(
        administrator.account.id,
        club.id,
        payment.id,
      );

    const expectedExpiration = new Date(
      membership.activatedAt.getTime(),
    );

    const originalMonth =
      expectedExpiration.getUTCMonth();

    expectedExpiration.setUTCFullYear(
      expectedExpiration.getUTCFullYear() + 1,
    );

    if (
      expectedExpiration.getUTCMonth() !== originalMonth
    ) {
      expectedExpiration.setUTCDate(0);
    }

    expect(membership.expiresAt).toEqual(
      expectedExpiration,
    );
  });

  // TEST 3
  it('makes repeated cash confirmation idempotent', async () => {
    const { club, payment, application } =
      await createAwaitingCashApplication();

    const administrator =
      await createClubAdministrator(club.id);

    const first =
      await paymentsService.confirmCashPayment(
        administrator.account.id,
        club.id,
        payment.id,
      );

    const second =
      await paymentsService.confirmCashPayment(
        administrator.account.id,
        club.id,
        payment.id,
      );

    expect(first.alreadyConfirmed).toBe(false);

    expect(second.alreadyConfirmed).toBe(true);

    expect(second.membership.id).toBe(
      first.membership.id,
    );

    expect(second.membership.membershipNumber).toBe(
      first.membership.membershipNumber,
    );

    expect(second.membership.activatedAt).toEqual(
      first.membership.activatedAt,
    );

    expect(second.payment.confirmedAt).toEqual(
      first.payment.confirmedAt,
    );

    const count = await prisma.membership.count({
      where: {
        sourceApplicationId: application.id,
      },
    });

    expect(count).toBe(1);
  });

  // TEST 4
  it('preserves the first confirming administrator', async () => {
    const { club, payment } =
      await createAwaitingCashApplication();

    const president =
      await createClubAdministrator(
        club.id,
        'PRESIDENT',
      );

    const secondAdmin =
      await createClubAdministrator(
        club.id,
        'SECOND_ADMIN',
      );

    const first =
      await paymentsService.confirmCashPayment(
        president.account.id,
        club.id,
        payment.id,
      );

    const second =
      await paymentsService.confirmCashPayment(
        secondAdmin.account.id,
        club.id,
        payment.id,
      );

    expect(second.alreadyConfirmed).toBe(true);

    expect(second.payment.confirmedByAccountId).toBe(
      president.account.id,
    );

    expect(second.payment.confirmedAt).toEqual(
      first.payment.confirmedAt,
    );
  });

  // TEST 5
  it('prevents duplicate activation during concurrent administrator confirmations', async () => {
    const { club, payment, application } =
      await createAwaitingCashApplication();

    const president =
      await createClubAdministrator(
        club.id,
        'PRESIDENT',
      );

    const secondAdmin =
      await createClubAdministrator(
        club.id,
        'SECOND_ADMIN',
      );

    const results = await Promise.all([
      paymentsService.confirmCashPayment(
        president.account.id,
        club.id,
        payment.id,
      ),

      paymentsService.confirmCashPayment(
        secondAdmin.account.id,
        club.id,
        payment.id,
      ),
    ]);

    expect(results[0].membership.id).toBe(
      results[1].membership.id,
    );

    expect(
      results.filter(
        (result) => !result.alreadyConfirmed,
      ),
    ).toHaveLength(1);

    expect(
      results.filter(
        (result) => result.alreadyConfirmed,
      ),
    ).toHaveLength(1);

    expect(
      results[0].payment.confirmedByAccountId,
    ).toBe(
      results[1].payment.confirmedByAccountId,
    );

    const storedMemberships =
      await prisma.membership.count({
        where: {
          sourceApplicationId: application.id,
        },
      });

    expect(storedMemberships).toBe(1);
  });

  // TEST 6
  it('prevents an ordinary student from confirming their own payment', async () => {
    const { club, payment, account } =
      await createAwaitingCashApplication();

    await expect(
      paymentsService.confirmCashPayment(
        account.id,
        club.id,
        payment.id,
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);

    const storedPayment =
      await prisma.payment.findUniqueOrThrow({
        where: { id: payment.id },
      });

    expect(storedPayment.status).toBe(
      'AWAITING_CASH',
    );
  });

  // TEST 7
  it('rejects cash confirmation by an administrator of another club', async () => {
    const { club, payment } =
      await createAwaitingCashApplication();

    const otherClub = await createClub();

    const otherAdministrator =
      await createClubAdministrator(otherClub.id);

    await expect(
      paymentsService.confirmCashPayment(
        otherAdministrator.account.id,
        club.id,
        payment.id,
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  // TEST 8
  it('prevents an administrator from confirming another club payment through their own club endpoint', async () => {
    const { payment } =
      await createAwaitingCashApplication();

    const otherClub = await createClub();

    const administrator =
      await createClubAdministrator(otherClub.id);

    await expect(
      paymentsService.confirmCashPayment(
        administrator.account.id,
        otherClub.id,
        payment.id,
      ),
    ).rejects.toMatchObject({
      status: 404,
    });
  });

  // TEST 9
  it('rejects ordinary cash confirmation by Deanship', async () => {
    const { club, payment } =
      await createAwaitingCashApplication();

    const administrator =
      await createClubAdministrator(club.id);

    await expect(
      paymentsService.confirmCashPayment(
        administrator.deanship.id,
        club.id,
        payment.id,
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  // TEST 10
  it('rejects confirmation by a revoked administrator', async () => {
    const { club, payment } =
      await createAwaitingCashApplication();

    const administrator =
      await createClubAdministrator(club.id);

    const adminService =
      new ClubAdminAssignmentsService(prisma);

    await adminService.revokeAdmin(
      club.id,
      administrator.assignment.id,
      administrator.deanship.id,
    );

    await expect(
      paymentsService.confirmCashPayment(
        administrator.account.id,
        club.id,
        payment.id,
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  // TEST 11
  it('rejects confirmation after the administrator board term has ended', async () => {
    const { club, payment } =
      await createAwaitingCashApplication();

    const administrator =
      await createClubAdministrator(club.id);

    await prisma.boardAppointment.update({
      where: {
        id: administrator.appointment.id,
      },

      data: {
        endedAt: new Date(),
      },
    });

    await expect(
      paymentsService.confirmCashPayment(
        administrator.account.id,
        club.id,
        payment.id,
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  // TEST 12
  it('rejects cash confirmation after the application deadline without grace', async () => {
    const { club, payment, application } =
      await createAwaitingCashApplication();

    const administrator =
      await createClubAdministrator(club.id);

    const now = Date.now();

    const deadline = new Date(
      now - 60_000,
    );

    await prisma.membershipApplication.update({
      where: {
        id: application.id,
      },

      data: {
        submittedAt: new Date(
          deadline.getTime() - 14 * DAY_MS,
        ),

        paymentDeadlineAt: deadline,

        originalDeadlineAt: deadline,
      },
    });

    await expect(
      paymentsService.confirmCashPayment(
        administrator.account.id,
        club.id,
        payment.id,
      ),
    ).rejects.toMatchObject({
      status: 409,

      response: {
        code: 'APPLICATION_DEADLINE_PASSED',
      },
    });

    const membershipCount =
      await prisma.membership.count({
        where: {
          sourceApplicationId: application.id,
        },
      });

    expect(membershipCount).toBe(0);
  });

  // TEST 13
  it('rejects cash confirmation for an archived club', async () => {
    const { club, payment } =
      await createAwaitingCashApplication();

    const administrator =
      await createClubAdministrator(club.id);

    await clubsService.archive(club.id);

    await expect(
      paymentsService.confirmCashPayment(
        administrator.account.id,
        club.id,
        payment.id,
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  // TEST 14
  it('rejects confirmation when the payment amount does not match the frozen quote', async () => {
    const { club, payment, application } =
      await createAwaitingCashApplication();

    const administrator =
      await createClubAdministrator(club.id);

    await prisma.payment.update({
      where: {
        id: payment.id,
      },

      data: {
        amount: '1.00',
      },
    });

    await expect(
      paymentsService.confirmCashPayment(
        administrator.account.id,
        club.id,
        payment.id,
      ),
    ).rejects.toMatchObject({
      status: 409,

      response: {
        code: 'PAYMENT_AMOUNT_MISMATCH',
      },
    });

    const storedApplication =
      await prisma.membershipApplication.findUniqueOrThrow({
        where: { id: application.id },
      });

    expect(storedApplication.status).toBe(
      'PENDING_PAYMENT',
    );

    const storedPayment =
      await prisma.payment.findUniqueOrThrow({
        where: { id: payment.id },
      });

    expect(storedPayment.status).toBe(
      'AWAITING_CASH',
    );
  });

  // TEST 15
  it('rolls back payment and application updates if final membership creation fails', async () => {
    const { club, payment, application } =
      await createAwaitingCashApplication();

    const administrator =
      await createClubAdministrator(club.id);

    const confirmationService =
      new PaymentConfirmationService();

    const failingPaymentsService =
      new PaymentsService(
        prisma,
        new ClubEligibilityService(prisma),
        new ClubAdminAssignmentsService(prisma),
        confirmationService,
      );

    const original =
      confirmationService.confirmOrdinaryPayment.bind(
        confirmationService,
      );

    const spy = jest
      .spyOn(
        confirmationService,
        'confirmOrdinaryPayment',
      )
      .mockImplementationOnce(async (tx, input) => {
        const createSpy = jest
          .spyOn(tx.membership, 'create')
          .mockRejectedValueOnce(
            new Error(
              'Simulated membership creation failure',
            ),
          );

        try {
          return await original(tx, input);
        } finally {
          createSpy.mockRestore();
        }
      });

    try {
      await expect(
        failingPaymentsService.confirmCashPayment(
          administrator.account.id,
          club.id,
          payment.id,
        ),
      ).rejects.toThrow(
        'Simulated membership creation failure',
      );
    } finally {
      spy.mockRestore();
    }

    const storedPayment =
      await prisma.payment.findUniqueOrThrow({
        where: { id: payment.id },
      });

    const storedApplication =
      await prisma.membershipApplication.findUniqueOrThrow({
        where: { id: application.id },
      });

    const membershipCount =
      await prisma.membership.count({
        where: {
          sourceApplicationId: application.id,
        },
      });

    expect(storedPayment.status).toBe(
      'AWAITING_CASH',
    );

    expect(storedPayment.confirmedAt).toBeNull();

    expect(
      storedPayment.confirmedByAccountId,
    ).toBeNull();

    expect(storedApplication.status).toBe(
      'PENDING_PAYMENT',
    );

    expect(storedApplication.paidAt).toBeNull();

    expect(membershipCount).toBe(0);
  });

  // TEST 16
  it('changes the student action from AWAITING_CASH to ACTIVE_MEMBER', async () => {
    const {
      club,
      account,
      payment,
    } = await createAwaitingCashApplication();

    const administrator =
      await createClubAdministrator(club.id);

    const before =
      await clubsService.getMembershipQuoteForAccount(
        account.id,
        club.id,
        true,
      );

    expect(before.action).toBe('AWAITING_CASH');

    const confirmed =
      await paymentsService.confirmCashPayment(
        administrator.account.id,
        club.id,
        payment.id,
      );

    const after =
      await clubsService.getMembershipQuoteForAccount(
        account.id,
        club.id,
        true,
      );

    expect(after.action).toBe('ACTIVE_MEMBER');

    expect(after.canApply).toBe(false);

    expect(after.hasPendingApplication).toBe(false);

    expect(after.pendingApplication).toBeNull();

    expect(after.alreadyActiveMember).toBe(true);

    expect(after.activeMembership?.id).toBe(
      confirmed.membership.id,
    );

    expect(
      after.activeMembership?.membershipNumber,
    ).toBe(
      confirmed.membership.membershipNumber,
    );
  });

  // TEST 17
  it('lists pending cash payments for the authorized club only', async () => {
    const first =
      await createAwaitingCashApplication();

    const second =
      await createAwaitingCashApplication();

    const administrator =
      await createClubAdministrator(first.club.id);

    const result =
      await paymentsService.getPendingCashPayments(
        administrator.account.id,
        first.club.id,
      );

    expect(result.total).toBe(1);

    expect(result.payments[0].paymentId).toBe(
      first.payment.id,
    );

    expect(result.payments[0].amount).toBe(
      '30.00',
    );

    expect(
      result.payments.some(
        (item) =>
          item.paymentId === second.payment.id,
      ),
    ).toBe(false);
  });

  // TEST 18
  it('removes confirmed payments from the pending cash payment list', async () => {
    const { club, payment } =
      await createAwaitingCashApplication();

    const administrator =
      await createClubAdministrator(club.id);

    const before =
      await paymentsService.getPendingCashPayments(
        administrator.account.id,
        club.id,
      );

    expect(before.total).toBe(1);

    await paymentsService.confirmCashPayment(
      administrator.account.id,
      club.id,
      payment.id,
    );

    const after =
      await paymentsService.getPendingCashPayments(
        administrator.account.id,
        club.id,
      );

    expect(after.total).toBe(0);

    expect(after.payments).toEqual([]);
  });

  // TEST 19
  it('rejects access to the pending cash list by an ordinary student', async () => {
    const { club, account } =
      await createAwaitingCashApplication();

    await expect(
      paymentsService.getPendingCashPayments(
        account.id,
        club.id,
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  // TEST 20
  it('generates different membership numbers for different memberships', async () => {
    const first =
      await createAwaitingCashApplication();

    const second =
      await createAwaitingCashApplication();

    const firstAdmin =
      await createClubAdministrator(first.club.id);

    const secondAdmin =
      await createClubAdministrator(second.club.id);

    const [firstResult, secondResult] =
      await Promise.all([
        paymentsService.confirmCashPayment(
          firstAdmin.account.id,
          first.club.id,
          first.payment.id,
        ),

        paymentsService.confirmCashPayment(
          secondAdmin.account.id,
          second.club.id,
          second.payment.id,
        ),
      ]);

    expect(
      firstResult.membership.membershipNumber,
    ).not.toBe(
      secondResult.membership.membershipNumber,
    );
  });
});
describe('Sprint 6.E - Online payments', () => {

  // TEST 1
  it('initiates online payment using the frozen application quote', async () => {
    const {
      application,
      payment,
      attempt,
    } = await createProcessingOnlinePayment();

    expect(payment.method).toBe('ONLINE');

    expect(payment.provider).toBe('SIMULATED');

    expect(payment.status).toBe('PROCESSING');

    expect(payment.amount).toBe('30.00');

    expect(payment.currency).toBe('ILS');

    expect(attempt.status).toBe('PROCESSING');

    const storedApplication =
      await prisma.membershipApplication.findUniqueOrThrow({
        where: { id: application.id },
      });

    expect(storedApplication.status).toBe(
      'PAYMENT_PROCESSING',
    );

    expect(
      storedApplication.processingGraceEndsAt,
    ).not.toBeNull();

    const memberships =
      await prisma.membership.count({
        where: {
          sourceApplicationId: application.id,
        },
      });

    expect(memberships).toBe(0);
  });

  // TEST 2
  it('returns the existing attempt when online initiation is repeated', async () => {
    const {
      account,
      application,
      payment,
      attempt,
    } = await createProcessingOnlinePayment();

    const repeated =
      await onlinePaymentsService.initiateOnlinePayment(
        account.id,
        application.id,
      );

    expect(repeated.existingAttempt).toBe(true);

    expect(repeated.payment.id).toBe(
      payment.id,
    );

    expect(repeated.attempt.id).toBe(
      attempt.id,
    );

    expect(
      await prisma.paymentAttempt.count({
        where: {
          paymentId: payment.id,
        },
      }),
    ).toBe(1);
  });

  // TEST 3
  it('prevents duplicate attempts during concurrent online initiation', async () => {
    const club = await createClub();

    const { account } = await createStudent();

    const { application } =
      await applicationsService.createOrdinaryApplication(
        account.id,
        club.id,
      );

    const results = await Promise.all([
      onlinePaymentsService.initiateOnlinePayment(
        account.id,
        application.id,
      ),

      onlinePaymentsService.initiateOnlinePayment(
        account.id,
        application.id,
      ),
    ]);

    expect(results[0].payment.id).toBe(
      results[1].payment.id,
    );

    expect(results[0].attempt.id).toBe(
      results[1].attempt.id,
    );

    expect(
      results.filter(
        result => !result.existingAttempt,
      ),
    ).toHaveLength(1);

    expect(
      await prisma.paymentAttempt.count({
        where: {
          paymentId: results[0].payment.id,
        },
      }),
    ).toBe(1);
  });

  // TEST 4
  it('prevents another student from initiating online payment', async () => {
    const { application } =
      await createProcessingOnlinePayment();

    const anotherStudent =
      await createStudent();

    await expect(
      onlinePaymentsService.initiateOnlinePayment(
        anotherStudent.account.id,
        application.id,
      ),
    ).rejects.toMatchObject({
      status: 404,
    });
  });

  // TEST 5
  it('rejects online initiation while cash payment is awaiting confirmation', async () => {
    const {
      account,
      application,
    } = await createAwaitingCashApplication();

    await expect(
      onlinePaymentsService.initiateOnlinePayment(
        account.id,
        application.id,
      ),
    ).rejects.toMatchObject({
      status: 409,

      response: {
        code: 'PAYMENT_METHOD_ALREADY_SELECTED',
      },
    });
  });

  // TEST 6
  it('activates membership after a verified successful online payment', async () => {
    const {
      club,
      student,
      payment,
      application,
      attempt,
    } = await createProcessingOnlinePayment();

    const event =
      await createOnlineProviderEvent(
        attempt.id,
        'SUCCEEDED',
      );

    await providerEventsService.processSignedEvent(
      event,
    );

    const storedPayment =
      await prisma.payment.findUniqueOrThrow({
        where: { id: payment.id },
      });

    const storedApplication =
      await prisma.membershipApplication.findUniqueOrThrow({
        where: { id: application.id },
      });

    const storedAttempt =
      await prisma.paymentAttempt.findUniqueOrThrow({
        where: { id: attempt.id },
      });

    const membership =
      await prisma.membership.findUniqueOrThrow({
        where: {
          sourceApplicationId: application.id,
        },
      });

    expect(storedPayment.status).toBe(
      'CONFIRMED',
    );

    expect(storedApplication.status).toBe(
      'PAID',
    );

    expect(storedAttempt.status).toBe(
      'SUCCEEDED',
    );

    expect(membership.clubId).toBe(
      club.id,
    );

    expect(membership.studentId).toBe(
      student.id,
    );

    expect(membership.sourcePaymentId).toBe(
      payment.id,
    );

    expect(membership.membershipNumber).toMatch(
      /^CH-\d{4}-\d{6,}$/,
    );
  });

  // TEST 7
  it('records the verified provider timestamp as payment confirmation time', async () => {
    const {
      application,
      attempt,
      payment,
    } = await createProcessingOnlinePayment();

    const event =
      await createOnlineProviderEvent(
        attempt.id,
        'SUCCEEDED',
      );

    const verified =
      simulatedProvider.verifyEvent(event);

    await providerEventsService.processSignedEvent(
      event,
    );

    const storedPayment =
      await prisma.payment.findUniqueOrThrow({
        where: { id: payment.id },
      });

    const membership =
      await prisma.membership.findUniqueOrThrow({
        where: {
          sourceApplicationId: application.id,
        },
      });

    expect(storedPayment.confirmedAt).toEqual(
      verified.occurredAt,
    );

    expect(membership.activatedAt).toEqual(
      verified.occurredAt,
    );

    expect(membership.confirmedPaymentAt).toEqual(
      verified.occurredAt,
    );
  });

  // TEST 8
  it('does not record a human administrator as the online payment confirmer', async () => {
    const {
      payment,
      attempt,
    } = await createProcessingOnlinePayment();

    const event =
      await createOnlineProviderEvent(
        attempt.id,
        'SUCCEEDED',
      );

    await providerEventsService.processSignedEvent(
      event,
    );

    const stored =
      await prisma.payment.findUniqueOrThrow({
        where: { id: payment.id },
      });

    expect(stored.status).toBe('CONFIRMED');

    expect(stored.confirmedByAccountId).toBeNull();
  });

  // TEST 9
  it('rejects callbacks with invalid provider signatures', async () => {
    const {
      attempt,
      application,
    } = await createProcessingOnlinePayment();

    const event =
      await createOnlineProviderEvent(
        attempt.id,
        'SUCCEEDED',
      );

    await expect(
      providerEventsService.processSignedEvent({
        ...event,

        signature: '0'.repeat(64),
      }),
    ).rejects.toBeInstanceOf(
      UnauthorizedException,
    );

    expect(
      await prisma.membership.count({
        where: {
          sourceApplicationId: application.id,
        },
      }),
    ).toBe(0);

    expect(
      await prisma.paymentProviderEvent.count({
        where: {
          paymentAttemptId: attempt.id,
        },
      }),
    ).toBe(0);
  });

  // TEST 10
  it('rejects a correctly signed event containing an incorrect payment amount', async () => {
    const {
      attempt,
      application,
    } = await createProcessingOnlinePayment();

    const event =
      await createOnlineProviderEvent(
        attempt.id,
        'SUCCEEDED',
        {
          amount: '1.00',
        },
      );

    await expect(
      providerEventsService.processSignedEvent(
        event,
      ),
    ).rejects.toMatchObject({
      status: 409,

      response: {
        code: 'PAYMENT_AMOUNT_MISMATCH',
      },
    });

    expect(
      await prisma.membership.count({
        where: {
          sourceApplicationId: application.id,
        },
      }),
    ).toBe(0);
  });

  // TEST 11
  it('deduplicates repeated delivery of the same provider event', async () => {
    const {
      attempt,
      application,
    } = await createProcessingOnlinePayment();

    const event =
      await createOnlineProviderEvent(
        attempt.id,
        'SUCCEEDED',
      );

    const first =
      await providerEventsService.processSignedEvent(
        event,
      );

    const second =
      await providerEventsService.processSignedEvent(
        event,
      );

    expect(first.duplicate).toBe(false);

    expect(second.duplicate).toBe(true);

    expect(
      await prisma.paymentProviderEvent.count({
        where: {
          paymentAttemptId: attempt.id,
        },
      }),
    ).toBe(1);

    expect(
      await prisma.membership.count({
        where: {
          sourceApplicationId: application.id,
        },
      }),
    ).toBe(1);
  });

  // TEST 12
  it('handles concurrent delivery of the same successful callback', async () => {
    const {
      attempt,
      application,
    } = await createProcessingOnlinePayment();

    const event =
      await createOnlineProviderEvent(
        attempt.id,
        'SUCCEEDED',
      );

    const results = await Promise.all([
      providerEventsService.processSignedEvent(
        event,
      ),

      providerEventsService.processSignedEvent(
        event,
      ),
    ]);

    expect(
      results.filter(
        result => result.duplicate,
      ),
    ).toHaveLength(1);

    expect(
      await prisma.paymentProviderEvent.count({
        where: {
          paymentAttemptId: attempt.id,
        },
      }),
    ).toBe(1);

    expect(
      await prisma.membership.count({
        where: {
          sourceApplicationId: application.id,
        },
      }),
    ).toBe(1);
  });

  // TEST 13
  it('returns the original application to pending payment after definitive failure', async () => {
    const {
      application,
      payment,
      attempt,
    } = await createProcessingOnlinePayment();

    const event =
      await createOnlineProviderEvent(
        attempt.id,
        'FAILED',
        {
          failureCode: 'SIMULATED_DECLINE',
        },
      );

    await providerEventsService.processSignedEvent(
      event,
    );

    const storedApplication =
      await prisma.membershipApplication.findUniqueOrThrow({
        where: { id: application.id },
      });

    const storedPayment =
      await prisma.payment.findUniqueOrThrow({
        where: { id: payment.id },
      });

    const storedAttempt =
      await prisma.paymentAttempt.findUniqueOrThrow({
        where: { id: attempt.id },
      });

    expect(storedApplication.status).toBe(
      'PENDING_PAYMENT',
    );

    expect(storedPayment.status).toBe(
      'FAILED',
    );

    expect(storedAttempt.status).toBe(
      'FAILED',
    );

    expect(storedAttempt.failureCode).toBe(
      'SIMULATED_DECLINE',
    );

    expect(
      storedApplication.processingGraceEndsAt,
    ).toBeNull();

    expect(
      await prisma.membership.count({
        where: {
          sourceApplicationId: application.id,
        },
      }),
    ).toBe(0);
  });

  // TEST 14
  it('creates a new attempt while retaining the original application and payment after failure', async () => {
    const {
      account,
      application,
      payment,
      attempt,
    } = await createProcessingOnlinePayment();

    const failedEvent =
      await createOnlineProviderEvent(
        attempt.id,
        'FAILED',
      );

    await providerEventsService.processSignedEvent(
      failedEvent,
    );

    const retry =
      await onlinePaymentsService.initiateOnlinePayment(
        account.id,
        application.id,
      );

    expect(retry.payment.id).toBe(
      payment.id,
    );

    expect(retry.attempt.id).not.toBe(
      attempt.id,
    );

    expect(retry.payment.amount).toBe(
      '30.00',
    );

    expect(retry.applicationStatus).toBe(
      'PAYMENT_PROCESSING',
    );

    const attempts =
      await prisma.paymentAttempt.findMany({
        where: {
          paymentId: payment.id,
        },
      });

    expect(attempts).toHaveLength(2);

    expect(
      attempts.some(
        item => item.status === 'FAILED',
      ),
    ).toBe(true);

    expect(
      attempts.some(
        item => item.status === 'PROCESSING',
      ),
    ).toBe(true);
  });

  // TEST 15
  it('activates membership after a successful retry', async () => {
    const {
      account,
      application,
      payment,
      attempt,
    } = await createProcessingOnlinePayment();

    await providerEventsService.processSignedEvent(
      await createOnlineProviderEvent(
        attempt.id,
        'FAILED',
      ),
    );

    const retry =
      await onlinePaymentsService.initiateOnlinePayment(
        account.id,
        application.id,
      );

    await providerEventsService.processSignedEvent(
      await createOnlineProviderEvent(
        retry.attempt.id,
        'SUCCEEDED',
      ),
    );

    const membership =
      await prisma.membership.findUniqueOrThrow({
        where: {
          sourceApplicationId: application.id,
        },
      });

    expect(membership.sourcePaymentId).toBe(
      payment.id,
    );

    expect(
      await prisma.membership.count({
        where: {
          sourceApplicationId: application.id,
        },
      }),
    ).toBe(1);
  });

  // TEST 16
  it('keeps an unknown provider outcome unresolved and prevents new attempts', async () => {
    const {
      account,
      application,
      payment,
      attempt,
    } = await createProcessingOnlinePayment();

    await providerEventsService.processSignedEvent(
      await createOnlineProviderEvent(
        attempt.id,
        'UNKNOWN',
      ),
    );

    const repeated =
      await onlinePaymentsService.initiateOnlinePayment(
        account.id,
        application.id,
      );

    expect(repeated.existingAttempt).toBe(true);

    expect(repeated.attempt.id).toBe(
      attempt.id,
    );

    expect(repeated.attempt.status).toBe(
      'UNKNOWN',
    );

    expect(
      await prisma.paymentAttempt.count({
        where: {
          paymentId: payment.id,
        },
      }),
    ).toBe(1);

    await expect(
      paymentsService.selectCashPayment(
        account.id,
        application.id,
      ),
    ).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  // TEST 17
  it('allows an unknown attempt to resolve successfully through a verified event', async () => {
    const {
      attempt,
      application,
    } = await createProcessingOnlinePayment();

    await providerEventsService.processSignedEvent(
      await createOnlineProviderEvent(
        attempt.id,
        'UNKNOWN',
      ),
    );

    await providerEventsService.processSignedEvent(
      await createOnlineProviderEvent(
        attempt.id,
        'SUCCEEDED',
      ),
    );

    const storedAttempt =
      await prisma.paymentAttempt.findUniqueOrThrow({
        where: { id: attempt.id },
      });

    expect(storedAttempt.status).toBe(
      'SUCCEEDED',
    );

    expect(
      await prisma.membership.count({
        where: {
          sourceApplicationId: application.id,
        },
      }),
    ).toBe(1);
  });

  // TEST 18
  it('sets the online processing grace cutoff exactly 30 minutes after the nominal deadline', async () => {
    const {
      application,
      attempt,
    } = await createProcessingOnlinePayment();

    expect(
      attempt.processingGraceEndsAt.getTime() -
      attempt.nominalDeadlineAt.getTime(),
    ).toBe(30 * MINUTE_MS);

    expect(
      attempt.nominalDeadlineAt,
    ).toEqual(
      application.paymentDeadlineAt,
    );
  });

  // TEST 19
  it('accepts a verified online success occurring within the grace period', async () => {
    const {
      application,
      attempt,
      payment,
    } = await createProcessingOnlinePayment();

    const timing =
      await simulateOnlinePaymentDeadline(
        application.id,
        attempt.id,
        10,
      );

    const event =
      await createOnlineProviderEvent(
        attempt.id,
        'SUCCEEDED',
        {
          occurredAt: timing.now,
        },
      );

    await providerEventsService.processSignedEvent(
      event,
    );

    const storedPayment =
      await prisma.payment.findUniqueOrThrow({
        where: { id: payment.id },
      });

    expect(storedPayment.status).toBe(
      'CONFIRMED',
    );

    expect(
      await prisma.membership.count({
        where: {
          sourceApplicationId: application.id,
        },
      }),
    ).toBe(1);
  });

  // TEST 20
  it('accepts an in-time provider success delivered after the grace cutoff while the attempt remains unresolved', async () => {
    const {
      application,
      attempt,
      payment,
    } = await createProcessingOnlinePayment();

    const timing =
      await simulateOnlinePaymentDeadline(
        application.id,
        attempt.id,
        40,
      );

    const occurredAt = new Date(
      timing.graceEndsAt.getTime() -
        MINUTE_MS,
    );

    await providerEventsService.processSignedEvent(
      await createOnlineProviderEvent(
        attempt.id,
        'SUCCEEDED',
        {
          occurredAt,
        },
      ),
    );

    const storedPayment =
      await prisma.payment.findUniqueOrThrow({
        where: { id: payment.id },
      });

    expect(storedPayment.status).toBe(
      'CONFIRMED',
    );

    expect(storedPayment.confirmedAt).toEqual(
      occurredAt,
    );
  });

  // TEST 21
  it('marks a success occurring after the grace cutoff as refund required', async () => {
    const {
      application,
      attempt,
      payment,
    } = await createProcessingOnlinePayment();

    const timing =
      await simulateOnlinePaymentDeadline(
        application.id,
        attempt.id,
        40,
      );

    await providerEventsService.processSignedEvent(
      await createOnlineProviderEvent(
        attempt.id,
        'SUCCEEDED',
        {
          occurredAt: timing.now,
        },
      ),
    );

    const storedPayment =
      await prisma.payment.findUniqueOrThrow({
        where: { id: payment.id },
      });

    const storedAttempt =
      await prisma.paymentAttempt.findUniqueOrThrow({
        where: { id: attempt.id },
      });

    expect(storedPayment.status).toBe(
      'REFUND_REQUIRED',
    );

    expect(storedAttempt.status).toBe(
      'LATE_SUCCESS_REFUND_REQUIRED',
    );

    expect(
      await prisma.membership.count({
        where: {
          sourceApplicationId: application.id,
        },
      }),
    ).toBe(0);

    const ledgerEvent =
      await prisma.paymentProviderEvent.findFirstOrThrow({
        where: {
          paymentAttemptId: attempt.id,
        },
      });

    expect(ledgerEvent.status).toBe(
      'RECONCILIATION_REQUIRED',
    );
  });

  // TEST 22
  it('rejects membership activation when success occurs exactly at the exclusive grace cutoff', async () => {
    const {
      application,
      attempt,
      payment,
    } = await createProcessingOnlinePayment();

    const timing =
      await simulateOnlinePaymentDeadline(
        application.id,
        attempt.id,
        40,
      );

    await providerEventsService.processSignedEvent(
      await createOnlineProviderEvent(
        attempt.id,
        'SUCCEEDED',
        {
          occurredAt:
            timing.graceEndsAt,
        },
      ),
    );

    const storedPayment =
      await prisma.payment.findUniqueOrThrow({
        where: { id: payment.id },
      });

    expect(storedPayment.status).toBe(
      'REFUND_REQUIRED',
    );

    expect(
      await prisma.membership.count({
        where: {
          sourceApplicationId: application.id,
        },
      }),
    ).toBe(0);
  });

  // TEST 23
  it('prevents retry after a definitive failure received after the application deadline', async () => {
    const {
      account,
      application,
      attempt,
    } = await createProcessingOnlinePayment();

    await simulateOnlinePaymentDeadline(
      application.id,
      attempt.id,
      10,
    );

    await providerEventsService.processSignedEvent(
      await createOnlineProviderEvent(
        attempt.id,
        'FAILED',
      ),
    );

    const storedApplication =
      await prisma.membershipApplication.findUniqueOrThrow({
        where: { id: application.id },
      });

    expect(storedApplication.status).toBe(
      'EXPIRED',
    );

    await expect(
      onlinePaymentsService.initiateOnlinePayment(
        account.id,
        application.id,
      ),
    ).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  // TEST 24
  it('changes the student membership action from PAYMENT_PROCESSING to ACTIVE_MEMBER', async () => {
    const {
      club,
      account,
      attempt,
    } = await createProcessingOnlinePayment();

    const before =
      await clubsService.getMembershipQuoteForAccount(
        account.id,
        club.id,
        true,
      );

    expect(before.action).toBe(
      'PAYMENT_PROCESSING',
    );

    expect(before.canApply).toBe(false);

    await providerEventsService.processSignedEvent(
      await createOnlineProviderEvent(
        attempt.id,
        'SUCCEEDED',
      ),
    );

    const after =
      await clubsService.getMembershipQuoteForAccount(
        account.id,
        club.id,
        true,
      );

    expect(after.action).toBe(
      'ACTIVE_MEMBER',
    );

    expect(after.hasPendingApplication).toBe(
      false,
    );

    expect(after.activeMembership).not.toBeNull();
  });

  // TEST 25
  it('requires refund reconciliation when an online payment succeeds after the club is archived', async () => {
    const {
      club,
      application,
      attempt,
      payment,
    } = await createProcessingOnlinePayment();

    await clubsService.archive(club.id);

    await providerEventsService.processSignedEvent(
      await createOnlineProviderEvent(
        attempt.id,
        'SUCCEEDED',
      ),
    );

    const storedPayment =
      await prisma.payment.findUniqueOrThrow({
        where: { id: payment.id },
      });

    expect(storedPayment.status).toBe(
      'REFUND_REQUIRED',
    );

    expect(
      await prisma.membership.count({
        where: {
          sourceApplicationId: application.id,
        },
      }),
    ).toBe(0);
  });
});
describe('Sprint 6.E - Payment hardening', () => {
  // TEST 1
  it('prevents an authorized administrator from confirming their own cash payment', async () => {
    const club = await createClub();

    // Simulate a stale pending payment that predates active membership.
    const candidate = await createStudent();
    const { application } = await applicationsService.createOrdinaryApplication(
      candidate.account.id,
      club.id,
    );
    const { payment } = await paymentsService.selectCashPayment(
      candidate.account.id,
      application.id,
    );
    const administrator = await createClubAdministrator(
      club.id,
      'PRESIDENT',
      candidate,
    );

    await expect(
      paymentsService.confirmCashPayment(
        administrator.account.id,
        club.id,
        payment.id,
      ),
    ).rejects.toMatchObject({
      status: 403,

      response: {
        code: 'SELF_CONFIRMATION_FORBIDDEN',
      },
    });

    const storedPayment =
      await prisma.payment.findUniqueOrThrow({
        where: {
          id: payment.id,
        },
      });

    expect(storedPayment.status).toBe(
      'AWAITING_CASH',
    );

    expect(
      await prisma.membership.count({
        where: {
          sourceApplicationId:
            application.id,
        },
      }),
    ).toBe(0);
  });

  // TEST 2
  it('allows another administrator to repeat confirmation of a payment made before the member became an administrator', async () => {
    const club = await createClub();
    const candidate = await createStudent();
    const secondAdmin = await createClubAdministrator(club.id, 'SECOND_ADMIN');

    const { application } = await applicationsService.createOrdinaryApplication(
      candidate.account.id,
      club.id,
    );
    const { payment } = await paymentsService.selectCashPayment(
      candidate.account.id,
      application.id,
    );
    const first = await paymentsService.confirmCashPayment(
      secondAdmin.account.id,
      club.id,
      payment.id,
    );
    const president = await createClubAdministrator(club.id, 'PRESIDENT', candidate);

    const result = await paymentsService.confirmCashPayment(
      secondAdmin.account.id,
      club.id,
      payment.id,
    );

    expect(result.alreadyConfirmed).toBe(true);
    expect(result.payment.status).toBe('CONFIRMED');
    expect(result.payment.confirmedByAccountId).toBe(secondAdmin.account.id);
    expect(result.membership.studentId).toBe(president.student.id);
    expect(result.membership.id).toBe(first.membership.id);

    await expect(
      applicationsService.createOrdinaryApplication(president.account.id, club.id),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  // TEST 3
  it('does not reverse a confirmed membership after a later failure event', async () => {
    const {
      payment,
      application,
      attempt,
    } = await createProcessingOnlinePayment();

    await providerEventsService.processSignedEvent(
      await createOnlineProviderEvent(
        attempt.id,
        'SUCCEEDED',
      ),
    );

    await providerEventsService.processSignedEvent(
      await createOnlineProviderEvent(
        attempt.id,
        'FAILED',
      ),
    );

    const storedPayment =
      await prisma.payment.findUniqueOrThrow({
        where: {
          id: payment.id,
        },
      });

    const storedAttempt =
      await prisma.paymentAttempt.findUniqueOrThrow({
        where: {
          id: attempt.id,
        },
      });

    expect(storedPayment.status).toBe(
      'CONFIRMED',
    );

    expect(storedAttempt.status).toBe(
      'SUCCEEDED',
    );

    expect(
      await prisma.membership.count({
        where: {
          sourceApplicationId:
            application.id,
        },
      }),
    ).toBe(1);
  });

  // TEST 4
  it('isolates a late success from an older failed attempt', async () => {
    const {
      account,
      application,
      attempt,
      payment,
    } = await createProcessingOnlinePayment();

    await providerEventsService.processSignedEvent(
      await createOnlineProviderEvent(
        attempt.id,
        'FAILED',
      ),
    );

    const retry =
      await onlinePaymentsService.initiateOnlinePayment(
        account.id,
        application.id,
      );

    await providerEventsService.processSignedEvent(
      await createOnlineProviderEvent(
        attempt.id,
        'SUCCEEDED',
      ),
    );

    const oldAttempt =
      await prisma.paymentAttempt.findUniqueOrThrow({
        where: {
          id: attempt.id,
        },
      });

    const newAttempt =
      await prisma.paymentAttempt.findUniqueOrThrow({
        where: {
          id: retry.attempt.id,
        },
      });

    const storedPayment =
      await prisma.payment.findUniqueOrThrow({
        where: {
          id: payment.id,
        },
      });

    expect(oldAttempt.status).toBe(
      'LATE_SUCCESS_REFUND_REQUIRED',
    );

    expect(newAttempt.status).toBe(
      'PROCESSING',
    );

    expect(storedPayment.status).toBe(
      'PROCESSING',
    );

    await providerEventsService.processSignedEvent(
      await createOnlineProviderEvent(
        retry.attempt.id,
        'SUCCEEDED',
      ),
    );

    expect(
      await prisma.membership.count({
        where: {
          sourceApplicationId:
            application.id,
        },
      }),
    ).toBe(1);
  });

  // TEST 5
  it('rejects the same provider event ID with a different signed payload', async () => {
    const first =
      await createProcessingOnlinePayment();

    const second =
      await createProcessingOnlinePayment();

    const firstEvent =
      await createOnlineProviderEvent(
        first.attempt.id,
        'SUCCEEDED',
      );

    const secondEvent =
      await createOnlineProviderEvent(
        second.attempt.id,
        'SUCCEEDED',
      );

    const firstPayload =
      JSON.parse(firstEvent.payload);

    const secondPayload =
      JSON.parse(secondEvent.payload);

    secondPayload.providerEventId =
      firstPayload.providerEventId;

    const modifiedPayload =
      JSON.stringify(secondPayload);

    const signature = createHmac(
      'sha256',
      'integration-test-only-payment-secret-32-characters',
    )
      .update(modifiedPayload, 'utf8')
      .digest('hex');

    await providerEventsService.processSignedEvent(
      firstEvent,
    );

    await expect(
      providerEventsService.processSignedEvent({
        payload: modifiedPayload,
        signature,
      }),
    ).rejects.toBeInstanceOf(
      ConflictException,
    );

    expect(
      await prisma.membership.count({
        where: {
          sourceApplicationId:
            second.application.id,
        },
      }),
    ).toBe(0);
  });

  // TEST 6
  it('serializes conflicting concurrent provider event identities across clubs', async () => {
    const first =
      await createProcessingOnlinePayment();

    const second =
      await createProcessingOnlinePayment();

    const firstEvent =
      await createOnlineProviderEvent(
        first.attempt.id,
        'SUCCEEDED',
      );

    const secondEvent =
      await createOnlineProviderEvent(
        second.attempt.id,
        'SUCCEEDED',
      );

    const firstPayload =
      JSON.parse(firstEvent.payload);

    const secondPayload =
      JSON.parse(secondEvent.payload);

    secondPayload.providerEventId =
      firstPayload.providerEventId;

    const modifiedPayload =
      JSON.stringify(secondPayload);

    const signature = createHmac(
      'sha256',
      'integration-test-only-payment-secret-32-characters',
    )
      .update(modifiedPayload, 'utf8')
      .digest('hex');

    const results = await Promise.allSettled([
      providerEventsService.processSignedEvent(
        firstEvent,
      ),

      providerEventsService.processSignedEvent({
        payload: modifiedPayload,
        signature,
      }),
    ]);

    const successful = results.filter(
      result => result.status === 'fulfilled',
    );

    const rejected = results.filter(
      result => result.status === 'rejected',
    );

    expect(successful).toHaveLength(1);

    expect(rejected).toHaveLength(1);

    if (rejected[0].status === 'rejected') {
      expect(rejected[0].reason).toBeInstanceOf(
        ConflictException,
      );
    }

    expect(
      await prisma.paymentProviderEvent.count({
        where: {
          provider: 'SIMULATED',

          providerEventId:
            firstPayload.providerEventId,
        },
      }),
    ).toBe(1);

    expect(
      await prisma.membership.count({
        where: {
          sourceApplicationId: {
            in: [
              first.application.id,
              second.application.id,
            ],
          },
        },
      }),
    ).toBe(1);
  });

  // TEST 7
  it('requires refund reconciliation after an early-closure grace cutoff', async () => {
  const club = await createClub('WINDOWED');

  const { account } = await createStudent();

  const scheduledWindow =
    await prisma.clubRegistrationWindow.findFirstOrThrow({
      where: {
        clubId: club.id,
      },
    });

  const clock =
    await prisma.$queryRaw<{ now: Date }[]>`
      SELECT clock_timestamp() AS now
    `;

  const now = clock[0].now;

  /*
   * Configure the historical opening time while
   * the registration window is still scheduled.
   *
   * Do not modify opensAt after it becomes active.
   */
  const window =
    await prisma.clubRegistrationWindow.update({
      where: {
        id: scheduledWindow.id,
      },

      data: {
        opensAt: new Date(
          now.getTime() - 120 * MINUTE_MS,
        ),

        closesAt: new Date(
          now.getTime() + 60 * MINUTE_MS,
        ),
      },
    });

  const { application } =
    await applicationsService.createOrdinaryApplication(
      account.id,
      club.id,
    );

  const { payment, attempt } =
    await onlinePaymentsService.initiateOnlinePayment(
      account.id,
      application.id,
    );

  /*
   * Simulate a payment initiated before
   * an early registration closure.
   */
  const historicalSubmission = new Date(
    now.getTime() - 60 * MINUTE_MS,
  );

  const historicalInitiation = new Date(
    now.getTime() - 45 * MINUTE_MS,
  );

  const earlyClosedAt = new Date(
    now.getTime() - 35 * MINUTE_MS,
  );

  const earlyGraceCutoff = new Date(
    earlyClosedAt.getTime() + 30 * MINUTE_MS,
  );

  await prisma.$transaction([
    prisma.membershipApplication.update({
      where: {
        id: application.id,
      },

      data: {
        submittedAt: historicalSubmission,
      },
    }),

    prisma.paymentAttempt.update({
      where: {
        id: attempt.id,
      },

      data: {
        initiatedAt: historicalInitiation,
      },
    }),

    prisma.clubRegistrationWindow.update({
      where: {
        id: window.id,
      },

      data: {
        closedAt: earlyClosedAt,
      },
    }),
  ]);

  const event =
    await createOnlineProviderEvent(
      attempt.id,
      'SUCCEEDED',
      {
        occurredAt: now,
      },
    );

  /*
   * Prove the success is before the original grace
   * cutoff but after the shortened early-closure cutoff.
   */
  expect(now.getTime()).toBeLessThan(
    attempt.processingGraceEndsAt.getTime(),
  );

  expect(now.getTime()).toBeGreaterThanOrEqual(
    earlyGraceCutoff.getTime(),
  );

  await providerEventsService.processSignedEvent(
    event,
  );

  const storedPayment =
    await prisma.payment.findUniqueOrThrow({
      where: {
        id: payment.id,
      },
    });

  const storedAttempt =
    await prisma.paymentAttempt.findUniqueOrThrow({
      where: {
        id: attempt.id,
      },
    });

  const ledgerEvent =
    await prisma.paymentProviderEvent.findFirstOrThrow({
      where: {
        paymentAttemptId: attempt.id,
      },
    });

  expect(storedPayment.status).toBe(
    'REFUND_REQUIRED',
  );

  expect(storedAttempt.status).toBe(
    'LATE_SUCCESS_REFUND_REQUIRED',
  );

  expect(ledgerEvent.status).toBe(
    'RECONCILIATION_REQUIRED',
  );

  expect(
    await prisma.membership.count({
      where: {
        sourceApplicationId: application.id,
      },
    }),
  ).toBe(0);
});

  // TEST 8
  it('allows Deanship to simulate a verified payment in a test environment', async () => {
    const {
      club,
      attempt,
      application,
    } = await createProcessingOnlinePayment();

    const administrator =
      await createClubAdministrator(club.id);

    const simulationService =
      new PaymentSimulationService(
        prisma,

        new ConfigService({
          NODE_ENV: 'test',

          ENABLE_PAYMENT_SIMULATION: 'true',
        }),

        simulatedProvider,
        providerEventsService,
      );

    await simulationService.simulateOutcome(
      administrator.deanship.id,
      attempt.id,
      'SUCCEEDED',
    );

    expect(
      await prisma.membership.count({
        where: {
          sourceApplicationId:
            application.id,
        },
      }),
    ).toBe(1);
  });

  // TEST 9
  it('prevents students from generating simulated payment success', async () => {
    const {
      account,
      attempt,
      application,
    } = await createProcessingOnlinePayment();

    const simulationService =
      new PaymentSimulationService(
        prisma,

        new ConfigService({
          NODE_ENV: 'test',

          ENABLE_PAYMENT_SIMULATION: 'true',
        }),

        simulatedProvider,
        providerEventsService,
      );

    await expect(
      simulationService.simulateOutcome(
        account.id,
        attempt.id,
        'SUCCEEDED',
      ),
    ).rejects.toBeInstanceOf(
      ForbiddenException,
    );

    expect(
      await prisma.membership.count({
        where: {
          sourceApplicationId:
            application.id,
        },
      }),
    ).toBe(0);
  });

  // TEST 10
  it('disables payment simulation in production even when enabled explicitly', async () => {
    const {
      club,
      attempt,
      application,
    } = await createProcessingOnlinePayment();

    const administrator =
      await createClubAdministrator(club.id);

    const simulationService =
      new PaymentSimulationService(
        prisma,

        new ConfigService({
          NODE_ENV: 'production',

          ENABLE_PAYMENT_SIMULATION: 'true',
        }),

        simulatedProvider,
        providerEventsService,
      );

    await expect(
      simulationService.simulateOutcome(
        administrator.deanship.id,
        attempt.id,
        'SUCCEEDED',
      ),
    ).rejects.toMatchObject({
      status: 404,
    });

    expect(
      await prisma.membership.count({
        where: {
          sourceApplicationId:
            application.id,
        },
      }),
    ).toBe(0);
  });
});
describe('Sprint 6.F - Application lifecycle reconciliation', () => {
  async function makeApplicationOverdue(
    applicationId: string,
  ) {
    const deadline = new Date(
      Date.now() - MINUTE_MS,
    );

    return prisma.membershipApplication.update({
      where: {
        id: applicationId,
      },

      data: {
        submittedAt: new Date(
          deadline.getTime() - 14 * DAY_MS,
        ),

        paymentDeadlineAt: deadline,

        originalDeadlineAt: deadline,
      },
    });
  }

  // TEST 1
  it('preserves an application before its payment deadline', async () => {
    const club = await createClub();

    const { account } = await createStudent();

    const { application } =
      await applicationsService.createOrdinaryApplication(
        account.id,
        club.id,
      );

    const lifecycleService =
      new MembershipLifecycleService(prisma);

    const result =
      await lifecycleService.reconcileApplication(
        application.id,
      );

    expect(result?.changed).toBe(false);

    expect(result?.status).toBe(
      'PENDING_PAYMENT',
    );
  });

  // TEST 2
  it('expires an unpaid ordinary application after its deadline', async () => {
    const club = await createClub();

    const { account } = await createStudent();

    const { application } =
      await applicationsService.createOrdinaryApplication(
        account.id,
        club.id,
      );

    await makeApplicationOverdue(
      application.id,
    );

    const lifecycleService =
      new MembershipLifecycleService(prisma);

    const result =
      await lifecycleService.reconcileApplication(
        application.id,
      );

    expect(result?.changed).toBe(true);

    expect(result?.status).toBe('EXPIRED');

    expect(result?.endReason).toBe('TIMEOUT');

    const stored =
      await prisma.membershipApplication.findUniqueOrThrow({
        where: {
          id: application.id,
        },
      });

    expect(stored.status).toBe('EXPIRED');
  });

  // TEST 3
  it('expires the associated awaiting-cash payment', async () => {
    const { application, payment } =
      await createAwaitingCashApplication();

    await makeApplicationOverdue(
      application.id,
    );

    const lifecycleService =
      new MembershipLifecycleService(prisma);

    await lifecycleService.reconcileApplication(
      application.id,
    );

    const stored =
      await prisma.payment.findUniqueOrThrow({
        where: {
          id: payment.id,
        },
      });

    expect(stored.status).toBe('EXPIRED');

    expect(stored.confirmedAt).toBeNull();
  });

  // TEST 4
  it('allows a new first-time application after an unpaid application expires', async () => {
    const club = await createClub();

    const { account, student } =
      await createStudent();

    const first =
      await applicationsService.createOrdinaryApplication(
        account.id,
        club.id,
      );

    await makeApplicationOverdue(
      first.application.id,
    );

    const second =
      await applicationsService.createOrdinaryApplication(
        account.id,
        club.id,
      );

    expect(second.application.id).not.toBe(
      first.application.id,
    );

    expect(second.application.feeType).toBe(
      'FIRST_TIME',
    );

    const applications =
      await prisma.membershipApplication.findMany({
        where: {
          clubId: club.id,

          studentId: student.id,
        },
      });

    expect(applications).toHaveLength(2);

    expect(
      applications.find(
        item => item.id === first.application.id,
      )?.status,
    ).toBe('EXPIRED');

    expect(
      applications.find(
        item => item.id === second.application.id,
      )?.status,
    ).toBe('PENDING_PAYMENT');
  });

  // TEST 5
  it('preserves an online processing application within its permitted grace period', async () => {
    const { application, attempt, payment } =
      await createProcessingOnlinePayment();

    await simulateOnlinePaymentDeadline(
      application.id,
      attempt.id,
      10,
    );

    const lifecycleService =
      new MembershipLifecycleService(prisma);

    const result =
      await lifecycleService.reconcileApplication(
        application.id,
      );

    expect(result?.changed).toBe(false);

    expect(result?.status).toBe(
      'PAYMENT_PROCESSING',
    );

    const storedPayment =
      await prisma.payment.findUniqueOrThrow({
        where: {
          id: payment.id,
        },
      });

    expect(storedPayment.status).toBe(
      'PROCESSING',
    );
  });

  // TEST 6
  it('expires an unresolved online application after the processing grace cutoff', async () => {
    const { application, attempt, payment } =
      await createProcessingOnlinePayment();

    await simulateOnlinePaymentDeadline(
      application.id,
      attempt.id,
      40,
    );

    const lifecycleService =
      new MembershipLifecycleService(prisma);

    const result =
      await lifecycleService.reconcileApplication(
        application.id,
      );

    expect(result?.status).toBe('EXPIRED');

    const storedPayment =
      await prisma.payment.findUniqueOrThrow({
        where: {
          id: payment.id,
        },
      });

    const storedAttempt =
      await prisma.paymentAttempt.findUniqueOrThrow({
        where: {
          id: attempt.id,
        },
      });

    expect(storedPayment.status).toBe(
      'EXPIRED',
    );

    expect(storedAttempt.status).toBe(
      'EXPIRED',
    );

    expect(
      await prisma.membership.count({
        where: {
          sourceApplicationId: application.id,
        },
      }),
    ).toBe(0);
  });

  // TEST 7
  it('makes repeated expiration reconciliation idempotent', async () => {
    const { application } =
      await createAwaitingCashApplication();

    await makeApplicationOverdue(
      application.id,
    );

    const lifecycleService =
      new MembershipLifecycleService(prisma);

    const first =
      await lifecycleService.reconcileApplication(
        application.id,
      );

    const second =
      await lifecycleService.reconcileApplication(
        application.id,
      );

    expect(first?.changed).toBe(true);

    expect(second?.changed).toBe(false);

    expect(second?.status).toBe('EXPIRED');
  });

  // TEST 8
 it('atomically cancels an unpaid application when the club is archived', async () => {
  const {
    club,
    application,
    payment,
  } = await createAwaitingCashApplication();

  await clubsService.archive(club.id);

  /*
   * No manual reconciliation should be required.
   */
  const storedApplication =
    await prisma.membershipApplication.findUniqueOrThrow({
      where: {
        id: application.id,
      },
    });

  const storedPayment =
    await prisma.payment.findUniqueOrThrow({
      where: {
        id: payment.id,
      },
    });

  expect(storedApplication.status).toBe(
    'CANCELED',
  );

  expect(storedApplication.endReason).toBe(
    'CLUB_ARCHIVED',
  );

  expect(storedApplication.canceledAt).not.toBeNull();

  expect(storedPayment.status).toBe(
    'EXPIRED',
  );
});

  // TEST 9
  it('does not restore a canceled application when the club is reactivated', async () => {
    const { club, application } =
      await createAwaitingCashApplication();

    const lifecycleService =
      new MembershipLifecycleService(prisma);

    await clubsService.archive(club.id);

   

    await clubsService.activate(club.id);

    const result =
      await lifecycleService.reconcileApplication(
        application.id,
      );

    expect(result?.changed).toBe(false);

    expect(result?.status).toBe('CANCELED');
  });

  // TEST 10
  it('never expires an already paid membership application', async () => {
    const { club, application, payment } =
      await createAwaitingCashApplication();

    const administrator =
      await createClubAdministrator(club.id);

    await paymentsService.confirmCashPayment(
      administrator.account.id,
      club.id,
      payment.id,
    );

    await clubsService.archive(club.id);

    const lifecycleService =
      new MembershipLifecycleService(prisma);

    const result =
      await lifecycleService.reconcileApplication(
        application.id,
      );

    expect(result?.changed).toBe(false);

    expect(result?.status).toBe('PAID');

    expect(
      await prisma.membership.count({
        where: {
          sourceApplicationId: application.id,
        },
      }),
    ).toBe(1);
  });
});
describe('Sprint 6.F - Administrative lifecycle integration', () => {
  // TEST 1
  it('extends the deadline of an unpaid application without changing its fee snapshot', async () => {
    const {
      club,
      application,
      payment,
    } = await createAwaitingCashApplication(
      'WINDOWED',
    );

    const newDeadline = new Date(
      application.paymentDeadlineAt.getTime() +
        DAY_MS,
    );

    await clubsService.extendRegistrationWindow(
      club.id,
      application.registrationWindowId!,
      newDeadline.toISOString(),
    );

    const stored =
      await prisma.membershipApplication.findUniqueOrThrow({
        where: {
          id: application.id,
        },
      });

    expect(stored.paymentDeadlineAt).toEqual(
      newDeadline,
    );

    expect(stored.originalDeadlineAt).toEqual(
      application.originalDeadlineAt,
    );

    expect(stored.feeVersionId).toBe(
      application.feeVersionId,
    );

    expect(stored.quotedAmount.toFixed(2)).toBe(
      '30.00',
    );

    expect(stored.status).toBe(
      'PENDING_PAYMENT',
    );

    const storedPayment =
      await prisma.payment.findUniqueOrThrow({
        where: {
          id: payment.id,
        },
      });

    expect(storedPayment.status).toBe(
      'AWAITING_CASH',
    );

    expect(storedPayment.amount.toFixed(2)).toBe(
      '30.00',
    );
  });

  // TEST 2
  it('extends a processing online attempt and its grace cutoff', async () => {
    const {
      club,
      application,
      attempt,
    } = await createProcessingOnlinePayment(
      'WINDOWED',
    );

    const newDeadline = new Date(
      application.paymentDeadlineAt.getTime() +
        DAY_MS,
    );

    await clubsService.extendRegistrationWindow(
      club.id,
      application.registrationWindowId!,
      newDeadline.toISOString(),
    );

    const expectedGrace = new Date(
      newDeadline.getTime() +
        30 * MINUTE_MS,
    );

    const storedApplication =
      await prisma.membershipApplication.findUniqueOrThrow({
        where: {
          id: application.id,
        },
      });

    const storedAttempt =
      await prisma.paymentAttempt.findUniqueOrThrow({
        where: {
          id: attempt.id,
        },
      });

    expect(
      storedApplication.paymentDeadlineAt,
    ).toEqual(newDeadline);

    expect(
      storedApplication.processingGraceEndsAt,
    ).toEqual(expectedGrace);

    expect(
      storedAttempt.nominalDeadlineAt,
    ).toEqual(newDeadline);

    expect(
      storedAttempt.processingGraceEndsAt,
    ).toEqual(expectedGrace);

    expect(storedAttempt.status).toBe(
      'PROCESSING',
    );
  });

  // TEST 3
  it('does not restore an expired application when a registration window is extended', async () => {
    const {
      club,
      application,
    } = await createAwaitingCashApplication(
      'WINDOWED',
    );

    await prisma.membershipApplication.update({
      where: {
        id: application.id,
      },

      data: {
        status: 'EXPIRED',
        endReason: 'TIMEOUT',
      },
    });

    await prisma.payment.updateMany({
      where: {
        membershipApplicationId:
          application.id,
      },

      data: {
        status: 'EXPIRED',
      },
    });

    const newDeadline = new Date(
      application.paymentDeadlineAt.getTime() +
        DAY_MS,
    );

    await clubsService.extendRegistrationWindow(
      club.id,
      application.registrationWindowId!,
      newDeadline.toISOString(),
    );

    const stored =
      await prisma.membershipApplication.findUniqueOrThrow({
        where: {
          id: application.id,
        },
      });

    expect(stored.status).toBe('EXPIRED');

    expect(stored.paymentDeadlineAt).toEqual(
      application.paymentDeadlineAt,
    );
  });

  // TEST 4
  it('immediately expires awaiting-cash applications when registration closes early', async () => {
    const {
      club,
      application,
      payment,
    } = await createAwaitingCashApplication(
      'WINDOWED',
    );

    await clubsService.closeRegistrationWindow(
      club.id,
      application.registrationWindowId!,
    );

    const storedApplication =
      await prisma.membershipApplication.findUniqueOrThrow({
        where: {
          id: application.id,
        },
      });

    const storedPayment =
      await prisma.payment.findUniqueOrThrow({
        where: {
          id: payment.id,
        },
      });

    expect(storedApplication.status).toBe(
      'EXPIRED',
    );

    expect(storedApplication.endReason).toBe(
      'EARLY_WINDOW_CLOSE',
    );

    expect(storedPayment.status).toBe(
      'EXPIRED',
    );
  });

  // TEST 5
  it('preserves a qualifying online attempt with shortened grace after early closure', async () => {
    const {
      club,
      application,
      attempt,
    } = await createProcessingOnlinePayment(
      'WINDOWED',
    );

    /*
     * Ensure initiation is strictly earlier than
     * the closure timestamp, even on fast databases.
     */
    await prisma.paymentAttempt.update({
      where: {
        id: attempt.id,
      },

      data: {
        initiatedAt: new Date(
          attempt.initiatedAt.getTime() - 1,
        ),
      },
    });

    const closedWindow =
      await clubsService.closeRegistrationWindow(
        club.id,
        application.registrationWindowId!,
      );

    const stored =
      await prisma.membershipApplication.findUniqueOrThrow({
        where: {
          id: application.id,
        },
      });

    const expectedGrace = new Date(
      Math.min(
        closedWindow.closedAt!.getTime() +
          30 * MINUTE_MS,

        attempt.processingGraceEndsAt.getTime(),
      ),
    );

    expect(stored.status).toBe(
      'PAYMENT_PROCESSING',
    );

    expect(stored.processingGraceEndsAt).toEqual(
      expectedGrace,
    );
  });

  // TEST 6
  it('accepts verified online success during shortened early-closure grace', async () => {
    const {
      club,
      application,
      attempt,
      payment,
    } = await createProcessingOnlinePayment(
      'WINDOWED',
    );

    await prisma.paymentAttempt.update({
      where: {
        id: attempt.id,
      },

      data: {
        initiatedAt: new Date(
          attempt.initiatedAt.getTime() - 1,
        ),
      },
    });

    await clubsService.closeRegistrationWindow(
      club.id,
      application.registrationWindowId!,
    );

    await providerEventsService.processSignedEvent(
      await createOnlineProviderEvent(
        attempt.id,
        'SUCCEEDED',
      ),
    );

    const storedPayment =
      await prisma.payment.findUniqueOrThrow({
        where: {
          id: payment.id,
        },
      });

    expect(storedPayment.status).toBe(
      'CONFIRMED',
    );

    expect(
      await prisma.membership.count({
        where: {
          sourceApplicationId:
            application.id,
        },
      }),
    ).toBe(1);
  });

  // TEST 7
  it('cancels pending applications when registration mode changes', async () => {
    const {
      club,
      application,
      payment,
    } = await createAwaitingCashApplication();

    const settings =
      await prisma.clubMembershipSettings.findUniqueOrThrow({
        where: {
          clubId: club.id,
        },
      });

    await clubsService.updateMembershipMode(
      club.id,
      {
        registrationMode: 'WINDOWED',

        configVersion:
          settings.configVersion,
      },
    );

    const stored =
      await prisma.membershipApplication.findUniqueOrThrow({
        where: {
          id: application.id,
        },
      });

    const storedPayment =
      await prisma.payment.findUniqueOrThrow({
        where: {
          id: payment.id,
        },
      });

    expect(stored.status).toBe('CANCELED');

    expect(stored.endReason).toBe(
      'POLICY_SWITCH',
    );

    expect(storedPayment.status).toBe(
      'EXPIRED',
    );
  });

  // TEST 8
  it('does not cancel applications when saving an unchanged registration mode', async () => {
    const {
      club,
      application,
    } = await createAwaitingCashApplication();

    const settings =
      await prisma.clubMembershipSettings.findUniqueOrThrow({
        where: {
          clubId: club.id,
        },
      });

    await clubsService.updateMembershipMode(
      club.id,
      {
        registrationMode: 'ALWAYS_OPEN',

        configVersion:
          settings.configVersion,
      },
    );

    const stored =
      await prisma.membershipApplication.findUniqueOrThrow({
        where: {
          id: application.id,
        },
      });

    expect(stored.status).toBe(
      'PENDING_PAYMENT',
    );
  });

  // TEST 9
  it('does not restore applications when switching back to the original registration mode', async () => {
    const {
      club,
      application,
    } = await createAwaitingCashApplication();

    const settings =
      await prisma.clubMembershipSettings.findUniqueOrThrow({
        where: {
          clubId: club.id,
        },
      });

    await clubsService.updateMembershipMode(
      club.id,
      {
        registrationMode: 'WINDOWED',

        configVersion:
          settings.configVersion,
      },
    );

    const updatedSettings =
      await prisma.clubMembershipSettings.findUniqueOrThrow({
        where: {
          clubId: club.id,
        },
      });

    await clubsService.updateMembershipMode(
      club.id,
      {
        registrationMode: 'ALWAYS_OPEN',

        configVersion:
          updatedSettings.configVersion,
      },
    );

    const stored =
      await prisma.membershipApplication.findUniqueOrThrow({
        where: {
          id: application.id,
        },
      });

    expect(stored.status).toBe('CANCELED');

    expect(stored.endReason).toBe(
      'POLICY_SWITCH',
    );
  });

  // TEST 10
  it('does not activate membership from an online callback after archive and reactivation', async () => {
    const {
      club,
      application,
      attempt,
      payment,
    } = await createProcessingOnlinePayment();

    await clubsService.archive(club.id);

    await clubsService.activate(club.id);

    await providerEventsService.processSignedEvent(
      await createOnlineProviderEvent(
        attempt.id,
        'SUCCEEDED',
      ),
    );

    const storedApplication =
      await prisma.membershipApplication.findUniqueOrThrow({
        where: {
          id: application.id,
        },
      });

    const storedPayment =
      await prisma.payment.findUniqueOrThrow({
        where: {
          id: payment.id,
        },
      });

    expect(storedApplication.status).toBe(
      'CANCELED',
    );

    expect(storedApplication.endReason).toBe(
      'CLUB_ARCHIVED',
    );

    expect(storedPayment.status).toBe(
      'REFUND_REQUIRED',
    );

    expect(
      await prisma.membership.count({
        where: {
          sourceApplicationId:
            application.id,
        },
      }),
    ).toBe(0);
  });
});
describe('Sprint 6.F - Automatic reconciliation and delayed callbacks', () => {
  function createLifecycleService() {
    return new MembershipLifecycleService(
      prisma,

      new ConfigService({
        ENABLE_MEMBERSHIP_RECONCILIATION: 'false',
      }),
    );
  }

  async function expirePendingApplication(
    applicationId: string,
  ) {
    const deadline = new Date(
      Date.now() - MINUTE_MS,
    );

    await prisma.membershipApplication.update({
      where: {
        id: applicationId,
      },

      data: {
        submittedAt: new Date(
          deadline.getTime() - 14 * DAY_MS,
        ),

        originalDeadlineAt: deadline,

        paymentDeadlineAt: deadline,
      },
    });
  }

  // TEST 1
  it('reconciles an overdue application before returning the student action', async () => {
    const {
      club,
      account,
      application,
      payment,
    } = await createAwaitingCashApplication();

    await expirePendingApplication(
      application.id,
    );

    const quote =
      await clubsService.getMembershipQuoteForAccount(
        account.id,
        club.id,
        true,
      );

    expect(quote.action).toBe('APPLY');

    expect(quote.canApply).toBe(true);

    expect(quote.hasPendingApplication).toBe(false);

    const storedApplication =
      await prisma.membershipApplication.findUniqueOrThrow({
        where: {
          id: application.id,
        },
      });

    const storedPayment =
      await prisma.payment.findUniqueOrThrow({
        where: {
          id: payment.id,
        },
      });

    expect(storedApplication.status).toBe(
      'EXPIRED',
    );

    expect(storedPayment.status).toBe(
      'EXPIRED',
    );
  });

  // TEST 2
  it('reconciles expired cash payments before returning the administrator list', async () => {
    const {
      club,
      application,
      payment,
    } = await createAwaitingCashApplication();

    const administrator =
      await createClubAdministrator(club.id);

    await expirePendingApplication(
      application.id,
    );

    const result =
      await paymentsService.getPendingCashPayments(
        administrator.account.id,
        club.id,
      );

    expect(result.total).toBe(0);

    const storedPayment =
      await prisma.payment.findUniqueOrThrow({
        where: {
          id: payment.id,
        },
      });

    expect(storedPayment.status).toBe(
      'EXPIRED',
    );
  });

  // TEST 3
  it('reconciles overdue applications through the bounded batch processor', async () => {
    const { application } =
      await createAwaitingCashApplication();

    /*
     * Give this fixture an old deadline so it
     * appears near the beginning of the batch.
     */
    const deadline = new Date(
      '2000-01-15T00:00:00.000Z',
    );

    await prisma.membershipApplication.update({
      where: {
        id: application.id,
      },

      data: {
        submittedAt: new Date(
          '2000-01-01T00:00:00.000Z',
        ),

        originalDeadlineAt: deadline,

        paymentDeadlineAt: deadline,
      },
    });

    const lifecycleService =
      createLifecycleService();

    const result =
      await lifecycleService.reconcileDueApplications(
        100,
      );

    expect(result.changed).toBeGreaterThanOrEqual(1);

    const stored =
      await prisma.membershipApplication.findUniqueOrThrow({
        where: {
          id: application.id,
        },
      });

    expect(stored.status).toBe('EXPIRED');
  });

  // TEST 4
  it('does not expire a valid application during scheduled reconciliation', async () => {
    const { application } =
      await createAwaitingCashApplication();

    const lifecycleService =
      createLifecycleService();

    await lifecycleService.reconcileDueApplications(
      100,
    );

    const stored =
      await prisma.membershipApplication.findUniqueOrThrow({
        where: {
          id: application.id,
        },
      });

    expect(stored.status).toBe(
      'PENDING_PAYMENT',
    );
  });

  // TEST 5
  it('accepts a verified in-time success after the scheduler has expired the application', async () => {
    const {
      application,
      attempt,
      payment,
    } = await createProcessingOnlinePayment();

    const timing =
      await simulateOnlinePaymentDeadline(
        application.id,
        attempt.id,
        40,
      );

    const lifecycleService =
      createLifecycleService();

    await lifecycleService.reconcileApplication(
      application.id,
    );

    const before =
      await prisma.membershipApplication.findUniqueOrThrow({
        where: {
          id: application.id,
        },
      });

    expect(before.status).toBe('EXPIRED');

    const occurredAt = new Date(
      timing.graceEndsAt.getTime() -
        MINUTE_MS,
    );

    const event =
      await createOnlineProviderEvent(
        attempt.id,
        'SUCCEEDED',

        {
          occurredAt,
        },
      );

    await providerEventsService.processSignedEvent(
      event,
    );

    const storedPayment =
      await prisma.payment.findUniqueOrThrow({
        where: {
          id: payment.id,
        },
      });

    const storedApplication =
      await prisma.membershipApplication.findUniqueOrThrow({
        where: {
          id: application.id,
        },
      });

    expect(storedPayment.status).toBe(
      'CONFIRMED',
    );

    expect(storedApplication.status).toBe(
      'PAID',
    );

    expect(
      storedApplication.endReason,
    ).toBeNull();

    const membership =
      await prisma.membership.findUniqueOrThrow({
        where: {
          sourceApplicationId:
            application.id,
        },
      });

    expect(membership.activatedAt).toEqual(
      occurredAt,
    );
  });

  // TEST 6
  it('requires refund reconciliation for a genuinely late success after persisted expiration', async () => {
    const {
      application,
      attempt,
      payment,
    } = await createProcessingOnlinePayment();

    const timing =
      await simulateOnlinePaymentDeadline(
        application.id,
        attempt.id,
        40,
      );

    const lifecycleService =
      createLifecycleService();

    await lifecycleService.reconcileApplication(
      application.id,
    );

    await providerEventsService.processSignedEvent(
      await createOnlineProviderEvent(
        attempt.id,
        'SUCCEEDED',

        {
          occurredAt: timing.now,
        },
      ),
    );

    const storedPayment =
      await prisma.payment.findUniqueOrThrow({
        where: {
          id: payment.id,
        },
      });

    expect(storedPayment.status).toBe(
      'REFUND_REQUIRED',
    );

    expect(
      await prisma.membership.count({
        where: {
          sourceApplicationId:
            application.id,
        },
      }),
    ).toBe(0);
  });

  // TEST 7
  it('does not activate an expired application when a replacement application exists', async () => {
    const {
      club,
      account,
      application,
      attempt,
      payment,
    } = await createProcessingOnlinePayment();

    const timing =
      await simulateOnlinePaymentDeadline(
        application.id,
        attempt.id,
        40,
      );

    const lifecycleService =
      createLifecycleService();

    await lifecycleService.reconcileApplication(
      application.id,
    );

    const replacement =
      await applicationsService.createOrdinaryApplication(
        account.id,
        club.id,
      );

    await providerEventsService.processSignedEvent(
      await createOnlineProviderEvent(
        attempt.id,
        'SUCCEEDED',

        {
          occurredAt: new Date(
            timing.graceEndsAt.getTime() -
              MINUTE_MS,
          ),
        },
      ),
    );

    const oldPayment =
      await prisma.payment.findUniqueOrThrow({
        where: {
          id: payment.id,
        },
      });

    const replacementApplication =
      await prisma.membershipApplication.findUniqueOrThrow({
        where: {
          id: replacement.application.id,
        },
      });

    expect(oldPayment.status).toBe(
      'REFUND_REQUIRED',
    );

    expect(replacementApplication.status).toBe(
      'PENDING_PAYMENT',
    );

    expect(
      await prisma.membership.count({
        where: {
          sourceApplicationId:
            application.id,
        },
      }),
    ).toBe(0);
  });

  // TEST 8
  it('prevents delayed confirmation after expiration followed by archive and reactivation', async () => {
    const {
      club,
      application,
      attempt,
      payment,
    } = await createProcessingOnlinePayment();

    const timing =
      await simulateOnlinePaymentDeadline(
        application.id,
        attempt.id,
        40,
      );

    const lifecycleService =
      createLifecycleService();

    await lifecycleService.reconcileApplication(
      application.id,
    );

    await clubsService.archive(club.id);

    await clubsService.activate(club.id);

    await providerEventsService.processSignedEvent(
      await createOnlineProviderEvent(
        attempt.id,
        'SUCCEEDED',

        {
          occurredAt: new Date(
            timing.graceEndsAt.getTime() -
              MINUTE_MS,
          ),
        },
      ),
    );

    const storedPayment =
      await prisma.payment.findUniqueOrThrow({
        where: {
          id: payment.id,
        },
      });

    expect(storedPayment.status).toBe(
      'REFUND_REQUIRED',
    );

    expect(
      await prisma.membership.count({
        where: {
          sourceApplicationId:
            application.id,
        },
      }),
    ).toBe(0);
  });

  // TEST 9
  it('serializes concurrent reconciliation of the same expired application', async () => {
    const { application } =
      await createAwaitingCashApplication();

    await expirePendingApplication(
      application.id,
    );

    const lifecycleService =
      createLifecycleService();

    const results = await Promise.all([
      lifecycleService.reconcileApplication(
        application.id,
      ),

      lifecycleService.reconcileApplication(
        application.id,
      ),
    ]);

    expect(
      results.filter(
        result => result?.changed,
      ),
    ).toHaveLength(1);

    const stored =
      await prisma.membershipApplication.findUniqueOrThrow({
        where: {
          id: application.id,
        },
      });

    expect(stored.status).toBe('EXPIRED');
  });

  // TEST 10
  it('offers renewal pricing after a confirmed membership has expired', async () => {
    const club = await createClub();

    const { student, account } =
      await createStudent();

    await prisma.membership.create({
      data: {
        clubId: club.id,

        studentId: student.id,

        activatedAt: new Date(
          '2023-01-01T00:00:00.000Z',
        ),

        expiresAt: new Date(
          '2024-01-01T00:00:00.000Z',
        ),
      },
    });

    const quote =
      await clubsService.getMembershipQuoteForAccount(
        account.id,
        club.id,
        true,
      );

    expect(quote.action).toBe('RENEW');

    expect(quote.canApply).toBe(true);

    expect(quote.amount).toBe('20.00');

    expect(quote.feeType).toBe('RENEWAL');

    expect(quote.alreadyActiveMember).toBe(false);
  });
});
describe('Sprint 6.G - Board membership coverage', () => {
  const referenceNow = new Date(
    '2026-11-27T10:00:00.000Z',
  );

  const requiredPeriod = {
    startAt: new Date(
      '2026-12-01T00:00:00.000Z',
    ),

    endAt: new Date(
      '2027-06-01T00:00:00.000Z',
    ),
  };

  async function evaluateCoverage(
    clubId: string,
    studentId: string,
  ) {
    return prisma.$transaction(
      async tx =>
        evaluateBoardMembershipCoverage(
          tx,

          clubId,

          studentId,

          requiredPeriod,
        ),
    );
  }

  // TEST 1
  it('requires nomination when the candidate has no membership', async () => {
    const club = await createClub();

    const { student } =
      await createStudent();

    const result =
      await evaluateCoverage(
        club.id,
        student.id,
      );

    expect(result.decision).toBe(
      'NOMINATION_REQUIRED',
    );

    expect(result.reason).toBe(
      'NO_MEMBERSHIP',
    );

    expect(result.fullyCovered).toBe(false);

    expect(
      result.hasMembershipHistory,
    ).toBe(false);
  });

  // TEST 2
  it('permits direct appointment when the entire term is covered', async () => {
    const club = await createClub();

    const { student } =
      await createStudent();

    await prisma.membership.create({
      data: {
        clubId: club.id,

        studentId: student.id,

        activatedAt: new Date(
          '2026-10-01T00:00:00.000Z',
        ),

        expiresAt: new Date(
          '2027-10-01T00:00:00.000Z',
        ),
      },
    });

    const result =
      await evaluateCoverage(
        club.id,
        student.id,
      );

    expect(result.decision).toBe(
      'DIRECT_APPOINTMENT',
    );

    expect(result.fullyCovered).toBe(true);

    expect(result.reason).toBeNull();

    expect(result.missingIntervals).toEqual([]);
  });

  // TEST 3
  it('requires nomination when membership expires during the board term', async () => {
    const club = await createClub();

    const { student } =
      await createStudent();

    const expiresAt = new Date(
      '2027-02-01T00:00:00.000Z',
    );

    await prisma.membership.create({
      data: {
        clubId: club.id,

        studentId: student.id,

        activatedAt: new Date(
          '2026-02-01T00:00:00.000Z',
        ),

        expiresAt,
      },
    });

    const result =
      await evaluateCoverage(
        club.id,
        student.id,
      );

    expect(result.decision).toBe(
      'NOMINATION_REQUIRED',
    );

    expect(result.reason).toBe(
      'INSUFFICIENT_COVERAGE',
    );

    expect(result.missingIntervals).toEqual([
      {
        startAt: expiresAt,

        endAt: requiredPeriod.endAt,
      },
    ]);
  });

  // TEST 4
  it('recognizes expired membership history without treating it as coverage', async () => {
    const club = await createClub();

    const { student } =
      await createStudent();

    await prisma.membership.create({
      data: {
        clubId: club.id,

        studentId: student.id,

        activatedAt: new Date(
          '2025-01-01T00:00:00.000Z',
        ),

        expiresAt: new Date(
          '2026-01-01T00:00:00.000Z',
        ),
      },
    });

    const result =
      await evaluateCoverage(
        club.id,
        student.id,
      );

    expect(result.fullyCovered).toBe(false);

    expect(
      result.hasMembershipHistory,
    ).toBe(true);

    expect(result.reason).toBe(
      'NO_MEMBERSHIP',
    );
  });

  // TEST 5
  it('accepts continuous adjacent membership intervals', async () => {
    const club = await createClub();

    const { student } =
      await createStudent();

    const boundary = new Date(
      '2027-02-01T00:00:00.000Z',
    );

    await prisma.membership.createMany({
      data: [
        {
          clubId: club.id,

          studentId: student.id,

          activatedAt: new Date(
            '2026-02-01T00:00:00.000Z',
          ),

          expiresAt: boundary,
        },

        {
          clubId: club.id,

          studentId: student.id,

          activatedAt: boundary,

          expiresAt: new Date(
            '2028-02-01T00:00:00.000Z',
          ),
        },
      ],
    });

    const result =
      await evaluateCoverage(
        club.id,
        student.id,
      );

    expect(result.fullyCovered).toBe(true);

    expect(result.membershipIds).toHaveLength(2);

    expect(result.decision).toBe(
      'DIRECT_APPOINTMENT',
    );
  });

  // TEST 6
  it('detects gaps between membership intervals', async () => {
    const club = await createClub();

    const { student } =
      await createStudent();

    const gapStart = new Date(
      '2027-02-01T00:00:00.000Z',
    );

    const gapEnd = new Date(
      '2027-02-02T00:00:00.000Z',
    );

    await prisma.membership.createMany({
      data: [
        {
          clubId: club.id,

          studentId: student.id,

          activatedAt: new Date(
            '2026-02-01T00:00:00.000Z',
          ),

          expiresAt: gapStart,
        },

        {
          clubId: club.id,

          studentId: student.id,

          activatedAt: gapEnd,

          expiresAt: new Date(
            '2028-02-02T00:00:00.000Z',
          ),
        },
      ],
    });

    const result =
      await evaluateCoverage(
        club.id,
        student.id,
      );

    expect(result.fullyCovered).toBe(false);

    expect(result.missingIntervals).toEqual([
      {
        startAt: gapStart,

        endAt: gapEnd,
      },
    ]);
  });

  // TEST 7
  it('does not use membership belonging to another club', async () => {
    const club = await createClub();

    const otherClub =
      await createClub();

    const { student } =
      await createStudent();

    await prisma.membership.create({
      data: {
        clubId: otherClub.id,

        studentId: student.id,

        activatedAt: new Date(
          '2026-10-01T00:00:00.000Z',
        ),

        expiresAt: new Date(
          '2027-10-01T00:00:00.000Z',
        ),
      },
    });

    const result =
      await evaluateCoverage(
        club.id,
        student.id,
      );

    expect(result.fullyCovered).toBe(false);

    expect(
      result.hasMembershipHistory,
    ).toBe(false);
  });

  // TEST 8
  it('does not treat an awaiting-cash application as paid coverage', async () => {
    const {
      club,
      student,
    } = await createAwaitingCashApplication();

    const result =
      await evaluateCoverage(
        club.id,
        student.id,
      );

    expect(result.fullyCovered).toBe(false);

    expect(result.reason).toBe(
      'NO_MEMBERSHIP',
    );
  });

  // TEST 9
  it('uses the exact current instant for appointments starting today', async () => {
    const term =
      validateNewBoardTerm(
        '2026-11-27',

        '2026-11-28',

        referenceNow,
      );

    const period =
      await prisma.$transaction(
        async tx =>
          resolveBoardCoveragePeriod(
            tx,
            term,
            referenceNow,
          ),
      );

    expect(period.startAt).toEqual(
      referenceNow,
    );

    expect(period.endAt).toEqual(
      new Date(
        '2026-11-28T22:00:00.000Z',
      ),
    );
  });

  // TEST 10
  it('converts future board dates to Palestine local midnight boundaries', async () => {
    const term =
      validateNewBoardTerm(
        '2026-12-01',

        '2026-12-02',

        referenceNow,
      );

    const period =
      await prisma.$transaction(
        async tx =>
          resolveBoardCoveragePeriod(
            tx,
            term,
            referenceNow,
          ),
      );

    expect(term.startDate).toEqual(
      parseBoardDate('2026-12-01'),
    );

    expect(period.startAt).toEqual(
      new Date(
        '2026-11-30T22:00:00.000Z',
      ),
    );

    expect(period.endAt).toEqual(
      new Date(
        '2026-12-02T22:00:00.000Z',
      ),
    );
  });
});
describe('Sprint 6.G - Direct appointments and provisional nominations', () => {
  async function createBoardFixture(
    registrationMode:
      | 'ALWAYS_OPEN'
      | 'WINDOWED' = 'ALWAYS_OPEN',
  ) {
    const club =
      await createClub(
        registrationMode,
      );

    const { student, account } =
      await createStudent();

    const deanship =
      await prisma.account.create({
        data: {
          email:
            `board-deanship-${uniqueSuffix()}@example.com`,

          passwordHash:
            'integration-test-only',

          role:
            'DEANSHIP',

          status:
            'ACTIVE',
        },
      });

    const boardService =
    new BoardAppointmentsService(
  prisma,

  new ClubEligibilityService(prisma),

  new EventOrganizerParticipationService(
    new EventRegistrationLifecycleService(),
  ),
);

    const today =
      getLocalBoardDate(
        new Date(),
      );

    const dto = {
      studentId:
        student.id,

      position:
        'President',

      startDate:
        today.toISOString().slice(0, 10),

      endDate:
        addBoardCalendarDays(
          today,
          90,
        ).toISOString().slice(0, 10),
    };

    return {
      club,
      student,
      account,
      deanship,
      boardService,
      dto,
    };
  }
describe('Sprint 7 - Cross-club board restrictions', () => {

  async function createCoveredMembership(
    clubId: string,
    studentId: string,
  ) {
    return prisma.membership.create({
      data: {
        clubId,
        studentId,

        activatedAt: new Date(
          Date.now() - DAY_MS,
        ),

        expiresAt: new Date(
          Date.now() + 300 * DAY_MS,
        ),
      },
    });
  }

  it('prevents a board member from receiving an overlapping appointment in another club', async () => {
    const fixture = await createBoardFixture();

    const secondClub = await createClub();

    await createCoveredMembership(
      fixture.club.id,
      fixture.student.id,
    );

    await createCoveredMembership(
      secondClub.id,
      fixture.student.id,
    );

    const first =
      await fixture.boardService.create(
        fixture.club.id,
        fixture.dto,
        fixture.deanship.id,
      );

    expect(first.outcome).toBe('DIRECT_APPOINTMENT');

    await expect(
      fixture.boardService.create(
        secondClub.id,
        {
          ...fixture.dto,
          position: 'Vice President',
        },
        fixture.deanship.id,
      ),
    ).rejects.toMatchObject({
      status: 409,

      response: {
        code: 'BOARD_APPOINTMENT_OVERLAP',
      },
    });

    expect(
      await prisma.boardAppointment.count({
        where: {
          studentId: fixture.student.id,
        },
      }),
    ).toBe(1);
  });

  it('prevents nominating an existing board member for another club during an overlapping term', async () => {
    const fixture = await createBoardFixture();

    const secondClub = await createClub();

    await createCoveredMembership(
      fixture.club.id,
      fixture.student.id,
    );

    await fixture.boardService.create(
      fixture.club.id,
      fixture.dto,
      fixture.deanship.id,
    );

    await expect(
      fixture.boardService.create(
        secondClub.id,
        fixture.dto,
        fixture.deanship.id,
      ),
    ).rejects.toMatchObject({
      status: 409,

      response: {
        code: 'BOARD_APPOINTMENT_OVERLAP',
      },
    });

    expect(
      await prisma.boardNomination.count({
        where: {
          clubId: secondClub.id,
          studentId: fixture.student.id,
        },
      }),
    ).toBe(0);
  });

  it('prevents overlapping pending nominations across different clubs', async () => {
    const fixture = await createBoardFixture();

    const secondClub = await createClub();

    const first =
      await fixture.boardService.create(
        fixture.club.id,
        fixture.dto,
        fixture.deanship.id,
      );

    expect(first.outcome).toBe('NOMINATION_CREATED');

    await expect(
      fixture.boardService.create(
        secondClub.id,
        fixture.dto,
        fixture.deanship.id,
      ),
    ).rejects.toMatchObject({
      status: 409,

      response: {
        code: 'BOARD_NOMINATION_OVERLAP',
      },
    });

    expect(
      await prisma.boardNomination.count({
        where: {
          studentId: fixture.student.id,
        },
      }),
    ).toBe(1);
  });

  it('prevents a direct appointment while an overlapping nomination exists in another club', async () => {
    const fixture = await createBoardFixture();

    const secondClub = await createClub();

    await fixture.boardService.create(
      fixture.club.id,
      fixture.dto,
      fixture.deanship.id,
    );

    await createCoveredMembership(
      secondClub.id,
      fixture.student.id,
    );

    await expect(
      fixture.boardService.create(
        secondClub.id,
        fixture.dto,
        fixture.deanship.id,
      ),
    ).rejects.toMatchObject({
      status: 409,

      response: {
        code: 'BOARD_NOMINATION_OVERLAP',
      },
    });

    expect(
      await prisma.boardAppointment.count({
        where: {
          studentId: fixture.student.id,
        },
      }),
    ).toBe(0);
  });

  it('serializes simultaneous nominations for the same student across different clubs', async () => {
    const fixture = await createBoardFixture();

    const secondClub = await createClub();

    const results = await Promise.allSettled([
      fixture.boardService.create(
        fixture.club.id,
        fixture.dto,
        fixture.deanship.id,
      ),

      fixture.boardService.create(
        secondClub.id,
        fixture.dto,
        fixture.deanship.id,
      ),
    ]);

    expect(
      results.filter(
        result => result.status === 'fulfilled',
      ),
    ).toHaveLength(1);

    expect(
      results.filter(
        result => result.status === 'rejected',
      ),
    ).toHaveLength(1);

    const rejected = results.find(
      result => result.status === 'rejected',
    );

    expect(rejected).toMatchObject({
      status: 'rejected',

      reason: {
        status: 409,

        response: {
          code: 'BOARD_NOMINATION_OVERLAP',
        },
      },
    });

    expect(
      await prisma.boardNomination.count({
        where: {
          studentId: fixture.student.id,
        },
      }),
    ).toBe(1);
  });

 it('allows board appointments in different clubs when their terms do not overlap', async () => {
  const fixture = await createBoardFixture();

  const secondClub = await createClub();

  await createCoveredMembership(
    fixture.club.id,
    fixture.student.id,
  );

  await createCoveredMembership(
    secondClub.id,
    fixture.student.id,
  );

  const today = getLocalBoardDate(new Date());

  // First appointment: today through day 7.
  const first =
    await fixture.boardService.create(
      fixture.club.id,

      {
        ...fixture.dto,

        endDate: addBoardCalendarDays(
          today,
          7,
        ).toISOString().slice(0, 10),
      },

      fixture.deanship.id,
    );

  expect(first.outcome).toBe('DIRECT_APPOINTMENT');

  // Second appointment: day 8 through day 90.
  // No overlap and within the 14-day start restriction.
  const second =
    await fixture.boardService.create(
      secondClub.id,

      {
        ...fixture.dto,

        startDate: addBoardCalendarDays(
          today,
          8,
        ).toISOString().slice(0, 10),

        endDate: addBoardCalendarDays(
          today,
          90,
        ).toISOString().slice(0, 10),
      },

      fixture.deanship.id,
    );

  expect(second.outcome).toBe('DIRECT_APPOINTMENT');

  expect(
    await prisma.boardAppointment.count({
      where: {
        studentId: fixture.student.id,
      },
    }),
  ).toBe(2);
});

  it('allows a board member to purchase ordinary membership in another club', async () => {
    const fixture = await createBoardFixture();

    const secondClub = await createClub();

    await createCoveredMembership(
      fixture.club.id,
      fixture.student.id,
    );

    await fixture.boardService.create(
      fixture.club.id,
      fixture.dto,
      fixture.deanship.id,
    );

    const { application } =
      await applicationsService.createOrdinaryApplication(
        fixture.account.id,
        secondClub.id,
      );

    expect(application.kind).toBe('ORDINARY');

    const online =
      await onlinePaymentsService.initiateOnlinePayment(
        fixture.account.id,
        application.id,
      );

    const event = await createOnlineProviderEvent(
      online.attempt.id,
      'SUCCEEDED',
    );

    await providerEventsService.processSignedEvent(event);

    expect(
      await prisma.membership.count({
        where: {
          studentId: fixture.student.id,

          activatedAt: {
            lte: new Date(),
          },

          expiresAt: {
            gt: new Date(),
          },
        },
      }),
    ).toBe(2);

    expect(
      await prisma.boardAppointment.count({
        where: {
          studentId: fixture.student.id,
        },
      }),
    ).toBe(1);
  });

  it('rejects conflicting initial board nominations during club creation and rolls back the club', async () => {
    const fixture = await createBoardFixture();

    await createCoveredMembership(
      fixture.club.id,
      fixture.student.id,
    );

    await fixture.boardService.create(
      fixture.club.id,
      fixture.dto,
      fixture.deanship.id,
    );

    const name =
      `Conflicting board club ${uniqueSuffix()}`;

    await expect(
      clubsService.create(
        {
          name,

          description:
            'Cross-club board conflict integration test',

          classification: 'GENERAL',

          contactEmail:
            `conflict-${uniqueSuffix()}@example.com`,

          boardMembers: [
            fixture.dto,
          ],

          administrators: [],

          membership: {
            registrationMode: 'ALWAYS_OPEN',
            firstTimeFee: '30.00',
            renewalFee: '20.00',
            currency: 'ILS',
          },
        },

        fixture.deanship.id,
      ),
    ).rejects.toMatchObject({
      status: 409,

      response: {
        code: 'BOARD_APPOINTMENT_OVERLAP',
      },
    });

    expect(
      await prisma.club.count({
        where: { name },
      }),
    ).toBe(0);

    expect(
      await prisma.boardAppointment.count({
        where: {
          studentId: fixture.student.id,
        },
      }),
    ).toBe(1);

    expect(
      await prisma.boardNomination.count({
        where: {
          studentId: fixture.student.id,
        },
      }),
    ).toBe(0);
  });

  it('does not allow students to cancel board nomination cash applications', async () => {
    const fixture = await createBoardFixture();

    const result =
      await fixture.boardService.create(
        fixture.club.id,
        fixture.dto,
        fixture.deanship.id,
      );

    if (result.outcome !== 'NOMINATION_CREATED') {
      throw new Error('Expected a board nomination.');
    }

    const cash =
      await paymentsService.selectCashPayment(
        fixture.account.id,
        result.application.id,
      );

    await expect(
      applicationsService.cancelCashApplication(
        fixture.account.id,
        result.application.id,
      ),
    ).rejects.toBeInstanceOf(ConflictException);

    const application =
      await prisma.membershipApplication.findUniqueOrThrow({
        where: {
          id: result.application.id,
        },
      });

    const nomination =
      await prisma.boardNomination.findUniqueOrThrow({
        where: {
          id: result.nomination.id,
        },
      });

    const payment =
      await prisma.payment.findUniqueOrThrow({
        where: {
          id: cash.payment.id,
        },
      });

    expect(application.status).toBe('PENDING_PAYMENT');
    expect(nomination.status).toBe('PENDING_PAYMENT');
    expect(payment.status).toBe('AWAITING_CASH');
  });
});
  // TEST 1
  it('creates a direct appointment when membership covers the entire board term', async () => {
    const fixture =
      await createBoardFixture();

    await prisma.membership.create({
      data: {
        clubId:
          fixture.club.id,

        studentId:
          fixture.student.id,

        activatedAt:
          new Date(
            Date.now() - DAY_MS,
          ),

        expiresAt:
          new Date(
            Date.now() + 300 * DAY_MS,
          ),
      },
    });

    const result =
      await fixture.boardService.create(
        fixture.club.id,
        fixture.dto,
        fixture.deanship.id,
      );

    expect(result.outcome).toBe(
      'DIRECT_APPOINTMENT',
    );

    expect(result.appointment).not.toBeNull();

    expect(result.nomination).toBeNull();

    expect(result.application).toBeNull();

    expect(
      await prisma.boardAppointment.count({
        where: {
          clubId:
            fixture.club.id,

          studentId:
            fixture.student.id,
        },
      }),
    ).toBe(1);

    expect(
      await prisma.boardNomination.count({
        where: {
          clubId:
            fixture.club.id,
        },
      }),
    ).toBe(0);
  });

  // TEST 2
  it('creates a provisional nomination for a candidate without membership', async () => {
    const fixture =
      await createBoardFixture();

    const result =
      await fixture.boardService.create(
        fixture.club.id,
        fixture.dto,
        fixture.deanship.id,
      );

    expect(result.outcome).toBe(
      'NOMINATION_CREATED',
    );

    expect(result.appointment).toBeNull();

    expect(result.nomination?.status).toBe(
      'PENDING_PAYMENT',
    );

    expect(result.nomination?.reason).toBe(
      'NO_MEMBERSHIP',
    );

    expect(result.application?.kind).toBe(
      'BOARD_ONBOARDING',
    );

    expect(result.application?.feeType).toBe(
      'FIRST_TIME',
    );

    expect(result.application?.quotedAmount).toBe(
      '30.00',
    );

    expect(
      result.application?.boardNominationId,
    ).toBe(
      result.nomination?.id,
    );
  });

  // TEST 3
  it('sets a nomination payment deadline exactly 72 hours after nomination', async () => {
    const fixture =
      await createBoardFixture();

    const result =
      await fixture.boardService.create(
        fixture.club.id,
        fixture.dto,
        fixture.deanship.id,
      );

    const nomination =
      result.nomination!;

    const application =
      result.application!;

    expect(
      nomination.deadlineAt.getTime() -
      nomination.nominatedAt.getTime(),
    ).toBe(
      72 * 60 * MINUTE_MS,
    );

    expect(
      application.paymentDeadlineAt,
    ).toEqual(
      nomination.deadlineAt,
    );

    expect(
      application.originalDeadlineAt,
    ).toEqual(
      nomination.deadlineAt,
    );
  });

  // TEST 4
  it('does not create membership or official leadership for an unpaid nominee', async () => {
    const fixture =
      await createBoardFixture();

    await fixture.boardService.create(
      fixture.club.id,
      fixture.dto,
      fixture.deanship.id,
    );

    expect(
      await prisma.membership.count({
        where: {
          clubId:
            fixture.club.id,

          studentId:
            fixture.student.id,
        },
      }),
    ).toBe(0);

    expect(
      await prisma.boardAppointment.count({
        where: {
          clubId:
            fixture.club.id,

          studentId:
            fixture.student.id,
        },
      }),
    ).toBe(0);

    expect(
      await prisma.clubAdminAssignment.count({
        where: {
          clubId:
            fixture.club.id,

          accountId:
            fixture.account.id,
        },
      }),
    ).toBe(0);

    const leadership =
      await fixture.boardService.current(
        fixture.club.id,
      );

    expect(leadership).toEqual([]);
  });

  // TEST 5
  it('permits board nomination while ordinary registration is closed', async () => {
    const fixture =
      await createBoardFixture(
        'WINDOWED',
      );

    const result =
      await fixture.boardService.create(
        fixture.club.id,
        fixture.dto,
        fixture.deanship.id,
      );

    expect(result.outcome).toBe(
      'NOMINATION_CREATED',
    );

    expect(
      result.application?.registrationWindowId,
    ).toBeNull();

    expect(
      result.application?.quotedAmount,
    ).toBe('30.00');

    const fee =
      await prisma.clubMembershipFeeVersion.findUniqueOrThrow({
        where: {
          id:
            result.application!.feeVersionId,
        },
      });

    expect(fee.purpose).toBe(
      'BOARD_ONBOARDING',
    );
  });

  // TEST 6
  it('uses renewal pricing for a candidate with expired membership history', async () => {
    const fixture =
      await createBoardFixture();

    await prisma.membership.create({
      data: {
        clubId:
          fixture.club.id,

        studentId:
          fixture.student.id,

        activatedAt:
          new Date(
            Date.now() - 400 * DAY_MS,
          ),

        expiresAt:
          new Date(
            Date.now() - 35 * DAY_MS,
          ),
      },
    });

    const result =
      await fixture.boardService.create(
        fixture.club.id,
        fixture.dto,
        fixture.deanship.id,
      );

    expect(result.outcome).toBe(
      'NOMINATION_CREATED',
    );

    expect(result.application?.feeType).toBe(
      'RENEWAL',
    );

    expect(result.application?.quotedAmount).toBe(
      '20.00',
    );

    expect(
      result.outcome === 'NOMINATION_CREATED' &&
      result.membershipPlan.activationMode,
    ).toBe('IMMEDIATE');
  });

  // TEST 7
  it('plans prepaid renewal when existing membership expires during the board term', async () => {
    const fixture =
      await createBoardFixture();

    const expiry =
      new Date(
        Date.now() + 30 * DAY_MS,
      );

    await prisma.membership.create({
      data: {
        clubId:
          fixture.club.id,

        studentId:
          fixture.student.id,

        activatedAt:
          new Date(
            Date.now() - 335 * DAY_MS,
          ),

        expiresAt:
          expiry,
      },
    });

    const result =
      await fixture.boardService.create(
        fixture.club.id,
        fixture.dto,
        fixture.deanship.id,
      );

    expect(result.outcome).toBe(
      'NOMINATION_CREATED',
    );

    if (result.outcome !== 'NOMINATION_CREATED') {
      throw new Error(
        'Expected nomination outcome.',
      );
    }

    expect(result.nomination.reason).toBe(
      'INSUFFICIENT_COVERAGE',
    );

    expect(
      result.membershipPlan.activationMode,
    ).toBe('PREPAID_RENEWAL');

    expect(
      result.membershipPlan.projectedActivatedAt,
    ).toEqual(expiry);

    expect(
      result.application.feeType,
    ).toBe('RENEWAL');
  });

  // TEST 8
  it('rejects appointment creation by an ordinary student', async () => {
    const fixture =
      await createBoardFixture();

    await expect(
      fixture.boardService.create(
        fixture.club.id,
        fixture.dto,
        fixture.account.id,
      ),
    ).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  // TEST 9
  it('prevents duplicate provisional nominations', async () => {
    const fixture =
      await createBoardFixture();

    await fixture.boardService.create(
      fixture.club.id,
      fixture.dto,
      fixture.deanship.id,
    );

    await expect(
      fixture.boardService.create(
        fixture.club.id,
        fixture.dto,
        fixture.deanship.id,
      ),
    ).rejects.toBeInstanceOf(
      ConflictException,
    );

    expect(
      await prisma.boardNomination.count({
        where: {
          clubId:
            fixture.club.id,

          studentId:
            fixture.student.id,
        },
      }),
    ).toBe(1);
  });

  // TEST 10
  it('does not create a competing nomination when the candidate already has an ordinary application', async () => {
    const fixture =
      await createBoardFixture();

    await applicationsService.createOrdinaryApplication(
      fixture.account.id,
      fixture.club.id,
    );

    await expect(
      fixture.boardService.create(
        fixture.club.id,
        fixture.dto,
        fixture.deanship.id,
      ),
    ).rejects.toMatchObject({
      status: 409,

      response: {
        code:
          'BOARD_APPLICATION_REPLACEMENT_REQUIRED',
      },
    });

    expect(
      await prisma.boardNomination.count({
        where: {
          clubId:
            fixture.club.id,
        },
      }),
    ).toBe(0);
  });
it('replaces an authorized unpaid ordinary application with a board nomination', async () => {
  const fixture = await createBoardFixture();

  const { application } =
    await applicationsService.createOrdinaryApplication(
      fixture.account.id,
      fixture.club.id,
    );

  const result =
    await fixture.boardService.create(
      fixture.club.id,
      {
        ...fixture.dto,

        replaceApplicationId: application.id,
      },
      fixture.deanship.id,
    );

  expect(result.outcome).toBe(
    'NOMINATION_CREATED',
  );

  if (result.outcome !== 'NOMINATION_CREATED') {
    throw new Error('Expected nomination creation.');
  }

  const original =
    await prisma.membershipApplication.findUniqueOrThrow({
      where: {
        id: application.id,
      },
    });

  expect(original.status).toBe('CANCELED');

  expect(original.endReason).toBe(
    'SUPERSEDED_BY_BOARD_NOMINATION',
  );

  expect(original.canceledAt).not.toBeNull();

  expect(result.application.id).not.toBe(
    application.id,
  );

  expect(result.application.kind).toBe(
    'BOARD_ONBOARDING',
  );

  expect(result.application.status).toBe(
    'PENDING_PAYMENT',
  );

  expect(result.application.boardNominationId).toBe(
    result.nomination.id,
  );

  expect(
    result.nomination.deadlineAt.getTime() -
      result.nomination.nominatedAt.getTime(),
  ).toBe(72 * 60 * 60 * 1000);

  expect(
    await prisma.membershipApplication.count({
      where: {
        clubId: fixture.club.id,
        studentId: fixture.student.id,

        status: {
          in: [
            'PENDING_PAYMENT',
            'PAYMENT_PROCESSING',
          ],
        },
      },
    }),
  ).toBe(1);
});
it('requires confirmation that no cash was collected before replacing an ordinary cash application', async () => {
  const fixture = await createBoardFixture();

  const { application } =
    await applicationsService.createOrdinaryApplication(
      fixture.account.id,
      fixture.club.id,
    );

  const { payment } =
    await paymentsService.selectCashPayment(
      fixture.account.id,
      application.id,
    );

  await expect(
    fixture.boardService.create(
      fixture.club.id,
      {
        ...fixture.dto,

        replaceApplicationId: application.id,
      },
      fixture.deanship.id,
    ),
  ).rejects.toMatchObject({
    status: 409,

    response: {
      code:
        'BOARD_APPLICATION_CASH_CONFIRMATION_REQUIRED',
    },
  });

  const original =
    await prisma.membershipApplication.findUniqueOrThrow({
      where: {
        id: application.id,
      },
    });

  const originalPayment =
    await prisma.payment.findUniqueOrThrow({
      where: {
        id: payment.id,
      },
    });

  expect(original.status).toBe(
    'PENDING_PAYMENT',
  );

  expect(originalPayment.status).toBe(
    'AWAITING_CASH',
  );

  expect(
    await prisma.boardNomination.count({
      where: {
        clubId: fixture.club.id,
      },
    }),
  ).toBe(0);
});
it('safely replaces an ordinary cash application after explicit confirmation', async () => {
  const fixture = await createBoardFixture();

  const { application } =
    await applicationsService.createOrdinaryApplication(
      fixture.account.id,
      fixture.club.id,
    );

  const { payment } =
    await paymentsService.selectCashPayment(
      fixture.account.id,
      application.id,
    );

  const result =
    await fixture.boardService.create(
      fixture.club.id,
      {
        ...fixture.dto,

        replaceApplicationId: application.id,

        confirmNoCashCollected: true,
      },
      fixture.deanship.id,
    );

  expect(result.outcome).toBe(
    'NOMINATION_CREATED',
  );

  if (result.outcome !== 'NOMINATION_CREATED') {
    throw new Error('Expected nomination creation.');
  }

  const original =
    await prisma.membershipApplication.findUniqueOrThrow({
      where: {
        id: application.id,
      },
    });

  const originalPayment =
    await prisma.payment.findUniqueOrThrow({
      where: {
        id: payment.id,
      },
    });

  expect(original.status).toBe('CANCELED');

  expect(original.endReason).toBe(
    'SUPERSEDED_BY_BOARD_NOMINATION',
  );

  expect(originalPayment.status).toBe(
    'EXPIRED',
  );

  expect(result.application.kind).toBe(
    'BOARD_ONBOARDING',
  );

  expect(result.nomination.status).toBe(
    'PENDING_PAYMENT',
  );

  expect(result.appointment).toBeNull();

  expect(
    await prisma.membership.count({
      where: {
        clubId: fixture.club.id,
        studentId: fixture.student.id,
      },
    }),
  ).toBe(0);

  expect(
    await prisma.membershipApplication.count({
      where: {
        clubId: fixture.club.id,
        studentId: fixture.student.id,

        status: {
          in: [
            'PENDING_PAYMENT',
            'PAYMENT_PROCESSING',
          ],
        },
      },
    }),
  ).toBe(1);
});
it('does not replace an application when the authorized application ID is incorrect', async () => {
  const fixture = await createBoardFixture();

  const { application } =
    await applicationsService.createOrdinaryApplication(
      fixture.account.id,
      fixture.club.id,
    );

  await expect(
    fixture.boardService.create(
      fixture.club.id,
      {
        ...fixture.dto,

        replaceApplicationId: randomUUID(),

        confirmNoCashCollected: true,
      },
      fixture.deanship.id,
    ),
  ).rejects.toMatchObject({
    status: 409,

    response: {
      code:
        'BOARD_APPLICATION_REPLACEMENT_REQUIRED',

      applicationId: application.id,
    },
  });

  const original =
    await prisma.membershipApplication.findUniqueOrThrow({
      where: {
        id: application.id,
      },
    });

  expect(original.status).toBe(
    'PENDING_PAYMENT',
  );

  expect(
    await prisma.boardNomination.count({
      where: {
        clubId: fixture.club.id,
      },
    }),
  ).toBe(0);
});
it('blocks board nomination replacement while an online payment is processing', async () => {
  const fixture = await createBoardFixture();

  const { application } =
    await applicationsService.createOrdinaryApplication(
      fixture.account.id,
      fixture.club.id,
    );

  await prisma.membershipApplication.update({
    where: {
      id: application.id,
    },

    data: {
      status: 'PAYMENT_PROCESSING',

      processingGraceEndsAt:
        new Date(Date.now() + 30 * MINUTE_MS),
    },
  });

  /*
   * Restore the normal pending application state
   * before initiating payment through the actual service.
   */
  await prisma.membershipApplication.update({
    where: {
      id: application.id,
    },

    data: {
      status: 'PENDING_PAYMENT',

      processingGraceEndsAt: null,
    },
  });

  await onlinePaymentsService.initiateOnlinePayment(
    fixture.account.id,
    application.id,
  );

  await expect(
    fixture.boardService.create(
      fixture.club.id,
      {
        ...fixture.dto,

        replaceApplicationId: application.id,

        confirmNoCashCollected: true,
      },
      fixture.deanship.id,
    ),
  ).rejects.toMatchObject({
    status: 409,

    response: {
      code:
        'BOARD_APPLICATION_PAYMENT_UNRESOLVED',
    },
  });

  const original =
    await prisma.membershipApplication.findUniqueOrThrow({
      where: {
        id: application.id,
      },
    });

  expect(original.status).toBe(
    'PAYMENT_PROCESSING',
  );

  expect(
    await prisma.boardNomination.count({
      where: {
        clubId: fixture.club.id,
      },
    }),
  ).toBe(0);
});
it('rejects replacement authorization when the selected application is no longer live', async () => {
  const fixture = await createBoardFixture();

  await expect(
    fixture.boardService.create(
      fixture.club.id,
      {
        ...fixture.dto,

        replaceApplicationId: randomUUID(),

        confirmNoCashCollected: true,
      },
      fixture.deanship.id,
    ),
  ).rejects.toMatchObject({
    status: 409,

    response: {
      code:
        'BOARD_APPLICATION_REPLACEMENT_CONFLICT',
    },
  });

  expect(
    await prisma.boardNomination.count({
      where: {
        clubId: fixture.club.id,
      },
    }),
  ).toBe(0);

  expect(
    await prisma.membershipApplication.count({
      where: {
        clubId: fixture.club.id,
        studentId: fixture.student.id,
      },
    }),
  ).toBe(0);
});
  // TEST 11
  it('prevents nomination fee snapshots from affecting ordinary membership prices', async () => {
  const fixture =
    await createBoardFixture();

  const nomination =
    await fixture.boardService.create(
      fixture.club.id,
      fixture.dto,
      fixture.deanship.id,
    );

  /*
   * Create a separate exceptional fee version
   * instead of modifying an immutable version.
   */
  const exceptionalVersion =
    await prisma.clubMembershipFeeVersion.create({
      data: {
        clubId: fixture.club.id,

        purpose: 'BOARD_ONBOARDING',

        firstTimeFee: '99.00',

        renewalFee: '89.00',

        currency: 'ILS',

        effectiveAt: new Date(),

        createdById: fixture.deanship.id,
      },
    });

  /*
   * Verify ordinary registration availability
   * ignores exceptional membership fees.
   */
  const availability =
    await clubsService.getMembershipAvailability(
      fixture.club.id,
    );

  expect(
    availability.effectiveFees?.firstTimeFee,
  ).toBe('30.00');

  expect(
    availability.effectiveFees?.renewalFee,
  ).toBe('20.00');

  expect(
    availability.effectiveFees?.feeVersionId,
  ).not.toBe(exceptionalVersion.id);

  const anotherStudent =
    await createStudent();

  /*
   * Verify the student-facing membership quote.
   */
  const quote =
    await clubsService.getMembershipQuoteForAccount(
      anotherStudent.account.id,
      fixture.club.id,
      true,
    );

  expect(quote.amount).toBe('30.00');

  /*
   * Verify actual application creation uses
   * the ordinary fee version.
   */
  const ordinary =
    await applicationsService.createOrdinaryApplication(
      anotherStudent.account.id,
      fixture.club.id,
    );

  expect(
    ordinary.application.quotedAmount,
  ).toBe('30.00');

  expect(
    ordinary.application.feeVersionId,
  ).not.toBe(
    nomination.application!.feeVersionId,
  );

  expect(
    ordinary.application.feeVersionId,
  ).not.toBe(exceptionalVersion.id);

  const selectedVersion =
    await prisma.clubMembershipFeeVersion.findUniqueOrThrow({
      where: {
        id: ordinary.application.feeVersionId,
      },
    });

  expect(selectedVersion.purpose).toBe(
    'STANDARD',
  );

  /*
   * Deanship's ordinary fee history must also
   * exclude exceptional versions.
   */
  const clubDetails =
    await clubsService.findOneForDeanship(
      fixture.club.id,
    );

  expect(
    clubDetails.membershipFeeVersions.every(
      version => version.purpose === 'STANDARD',
    ),
  ).toBe(true);
});

  // TEST 12
  it('serializes simultaneous nomination requests for the same candidate', async () => {
    const fixture =
      await createBoardFixture();

    const results =
      await Promise.allSettled([
        fixture.boardService.create(
          fixture.club.id,
          fixture.dto,
          fixture.deanship.id,
        ),

        fixture.boardService.create(
          fixture.club.id,
          fixture.dto,
          fixture.deanship.id,
        ),
      ]);

    expect(
      results.filter(
        result =>
          result.status === 'fulfilled',
      ),
    ).toHaveLength(1);

    expect(
      results.filter(
        result =>
          result.status === 'rejected',
      ),
    ).toHaveLength(1);

    expect(
      await prisma.boardNomination.count({
        where: {
          clubId:
            fixture.club.id,
        },
      }),
    ).toBe(1);
  });

  async function createUpcomingOrganizerTestEvent(
  clubId: string,
) {
  const startsAt =
    new Date(Date.now() + 10 * DAY_MS);

  const endsAt =
    new Date(startsAt.getTime() + 2 * 60 * 60 * 1000);

  const registrationDeadlineAt =
    new Date(startsAt.getTime() - DAY_MS);

  return prisma.event.create({
    data: {
      clubId,

      title: 'Sprint 9 nomination organizer test',

      description:
  'Integration test for paid board qualification.',

      category: 'WORKSHOP',

      status: 'PUBLISHED',

      legacyHistorical: false,

      deliveryMode: 'IN_PERSON',

      startDate: new Date(
        startsAt.toISOString().slice(0, 10),
      ),

      endDate: new Date(
        endsAt.toISOString().slice(0, 10),
      ),

      startsAt,

      endsAt,

      registrationOpen: true,

      registrationDeadlineAt,

      capacity: 1,

      isFree: false,

      memberFee: '10.00',

      nonMemberFee: '20.00',

      currency: 'ILS',

      revision: 1,

      publishedAt: new Date(),
    },
  });
}

async function assertPaidNomineeOrganizer(
  eventId: string,

  accountId: string,
) {
  const registration =
    await prisma.eventRegistration.findUniqueOrThrow({
      where: {
        eventId_accountId: {
          eventId,

          accountId,
        },
      },
    });

  expect(registration).toMatchObject({
    participationType: 'ORGANIZER',

    status: 'CONFIRMED',

    paymentStatus: 'NOT_REQUIRED',

    quotedTier: 'ORGANIZER',

    generation: 1,
  });

  expect(
    registration.amountDue.toFixed(2),
  ).toBe('0.00');

  expect(
    await prisma.payment.count({
      where: {
        eventRegistrationId: registration.id,
      },
    }),
  ).toBe(0);

  expect(
    await prisma.eventRegistrationHistory.count({
      where: {
        registrationId: registration.id,
      },
    }),
  ).toBe(2);

  return registration;
}
  
describe('Nomination cash payments', () => {
  function createBoardPaymentsService() {
    return new BoardPaymentsService(
      prisma,

      new ClubEligibilityService(prisma),

      new BoardPaymentConfirmationService(),
    );
  }

  async function createAwaitingNominationCashPayment(
    registrationMode:
      | 'ALWAYS_OPEN'
      | 'WINDOWED' = 'ALWAYS_OPEN',
  ) {
    const fixture =
      await createBoardFixture(
        registrationMode,
      );

    const result =
      await fixture.boardService.create(
        fixture.club.id,
        fixture.dto,
        fixture.deanship.id,
      );

    if (result.outcome !== 'NOMINATION_CREATED') {
      throw new Error(
        'Expected a provisional nomination.',
      );
    }

    const cash =
      await paymentsService.selectCashPayment(
        fixture.account.id,
        result.application.id,
      );

    return {
      ...fixture,

      nomination: result.nomination,

      application: result.application,

      payment: cash.payment,

      boardPaymentsService:
        createBoardPaymentsService(),
    };
  }
it('reports pending board nomination cash separately from ordinary cash', async () => {
  const fixture =
    await createAwaitingNominationCashPayment();

  const administrator =
    await createClubAdministrator(
      fixture.club.id,
      'SECOND_ADMIN',
    );

  const service =
    new ClubFinancesService(
      prisma,
      new ClubAdminAssignmentsService(prisma),
    );

  const result =
    await service.getMembershipFinances(
      fixture.club.id,
      administrator.account.id,
    );

  expect(result.income.membership).toBe('0.00');

  expect(result.current.pendingCash).toEqual({
    amount: '30.00',

    count: 1,

    ordinary: {
      amount: '0.00',
      count: 0,
    },

    boardNomination: {
      amount: '30.00',
      count: 1,
    },
  });

  expect(result.history).toEqual([]);
});
it('attributes Deanship-confirmed nomination payments to the correct club income', async () => {
  const fixture =
    await createAwaitingNominationCashPayment();

  await fixture.boardPaymentsService.confirmCashPayment(
    fixture.deanship.id,
    fixture.club.id,
    fixture.payment.id,
  );

  const administrator =
    await createClubAdministrator(
      fixture.club.id,
      'SECOND_ADMIN',
    );

  const service =
    new ClubFinancesService(
      prisma,
      new ClubAdminAssignmentsService(prisma),
    );

  const result =
    await service.getMembershipFinances(
      fixture.club.id,
      administrator.account.id,
    );

  expect(result.income.membership).toBe('30.00');

  expect(result.income.confirmedPayments).toBe(1);

  expect(result.income.boardNomination).toBe('30.00');

  expect(result.income.ordinary).toBe('0.00');

  expect(result.income.cash).toBe('30.00');

  expect(
    result.income.cashByAuthority.deanship,
  ).toBe('30.00');

  expect(
    result.income.cashByAuthority.clubAdministrator,
  ).toBe('0.00');

  expect(result.current.activeMembers).toBe(2);

  expect(result.current.pendingCash.count).toBe(0);

  expect(result.history).toHaveLength(1);

  expect(result.history[0]).toMatchObject({
    paymentId: fixture.payment.id,

    applicationKind: 'BOARD_ONBOARDING',

    amount: '30.00',

    method: 'IN_PERSON',

    status: 'CONFIRMED',

    confirmedBy: {
      role: 'DEANSHIP',
    },
  });
});
  // TEST 1
  it('allows a nominated student to select cash payment', async () => {
    const fixture =
      await createAwaitingNominationCashPayment();

    expect(fixture.payment.method).toBe(
      'IN_PERSON',
    );

    expect(fixture.payment.provider).toBe(
      'MANUAL',
    );

    expect(fixture.payment.status).toBe(
      'AWAITING_CASH',
    );

    expect(fixture.payment.amount).toBe(
      '30.00',
    );

    expect(
      fixture.payment.membershipApplicationId,
    ).toBe(fixture.application.id);

    expect(
      await prisma.membership.count({
        where: {
          sourceApplicationId:
            fixture.application.id,
        },
      }),
    ).toBe(0);
  });

  // TEST 2
  it('allows nomination cash selection while ordinary registration is closed', async () => {
    const fixture =
      await createAwaitingNominationCashPayment(
        'WINDOWED',
      );

    expect(fixture.payment.status).toBe(
      'AWAITING_CASH',
    );

    expect(
      fixture.application.registrationWindowId,
    ).toBeNull();
  });

  // TEST 3
  it('returns the same payment when nomination cash selection is repeated', async () => {
    const fixture =
      await createAwaitingNominationCashPayment();

    const repeated =
      await paymentsService.selectCashPayment(
        fixture.account.id,
        fixture.application.id,
      );

    expect(repeated.payment.id).toBe(
      fixture.payment.id,
    );

    expect(
      await prisma.payment.count({
        where: {
          membershipApplicationId:
            fixture.application.id,
        },
      }),
    ).toBe(1);
  });

  // TEST 4
  it('prevents another student from selecting cash for a nominee', async () => {
    const fixture =
      await createAwaitingNominationCashPayment();

    const otherStudent =
      await createStudent();

    await expect(
      paymentsService.selectCashPayment(
        otherStudent.account.id,
        fixture.application.id,
      ),
    ).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  // TEST 5
  it('atomically confirms nomination cash payment and qualifies the nominee', async () => {
    const fixture =
      await createAwaitingNominationCashPayment();

    const result =
      await fixture.boardPaymentsService.confirmCashPayment(
        fixture.deanship.id,
        fixture.club.id,
        fixture.payment.id,
      );

    expect(result.payment.status).toBe(
      'CONFIRMED',
    );

    expect(result.application.status).toBe(
      'PAID',
    );

    expect(result.nomination.status).toBe(
      'QUALIFIED',
    );

    expect(
      result.nomination.boardAppointmentId,
    ).toBe(result.appointment.id);

    expect(result.membership.studentId).toBe(
      fixture.student.id,
    );

    expect(
      result.membership.sourceApplicationId,
    ).toBe(fixture.application.id);

    expect(
      result.membership.sourcePaymentId,
    ).toBe(fixture.payment.id);

    expect(
      result.payment.confirmedByAccountId,
    ).toBe(fixture.deanship.id);

    expect(
      result.nomination.qualifiedAt,
    ).toEqual(result.payment.confirmedAt);

    expect(
      result.membership.activatedAt,
    ).toEqual(result.payment.confirmedAt);

    expect(
      result.membership.membershipNumber,
    ).toMatch(/^CH-\d{4}-\d+$/);
  });


  it('automatically creates organizer participation after successful nomination cash qualification', async () => {
  const fixture =
    await createAwaitingNominationCashPayment();

  const event =
    await createUpcomingOrganizerTestEvent(
      fixture.club.id,
    );

  const registrationWhere = {
    eventId_accountId: {
      eventId: event.id,

      accountId: fixture.account.id,
    },
  };

  expect(
    await prisma.eventRegistration.findUnique({
      where: registrationWhere,
    }),
  ).toBeNull();

  const first =
    await fixture.boardPaymentsService.confirmCashPayment(
      fixture.deanship.id,

      fixture.club.id,

      fixture.payment.id,
    );

  expect(first.payment.status).toBe('CONFIRMED');

  expect(first.nomination.status).toBe('QUALIFIED');

  const registration =
    await assertPaidNomineeOrganizer(
      event.id,

      fixture.account.id,
    );

  const repeated =
    await fixture.boardPaymentsService.confirmCashPayment(
      fixture.deanship.id,

      fixture.club.id,

      fixture.payment.id,
    );

  expect(repeated.alreadyConfirmed).toBe(true);

  expect(repeated.membership.id)
    .toBe(first.membership.id);

  expect(repeated.appointment.id)
    .toBe(first.appointment.id);

  const preserved =
    await assertPaidNomineeOrganizer(
      event.id,

      fixture.account.id,
    );

  expect(preserved).toEqual(registration);
});

  // TEST 6
  it('qualifies a paid nominee even when ordinary registration is closed', async () => {
    const fixture =
      await createAwaitingNominationCashPayment(
        'WINDOWED',
      );

    const result =
      await fixture.boardPaymentsService.confirmCashPayment(
        fixture.deanship.id,
        fixture.club.id,
        fixture.payment.id,
      );

    expect(result.nomination.status).toBe(
      'QUALIFIED',
    );

    expect(result.payment.status).toBe(
      'CONFIRMED',
    );

    const availability =
      await clubsService.getMembershipAvailability(
        fixture.club.id,
      );

    expect(
      availability.registrationAvailable,
    ).toBe(false);
  });

  // TEST 7
  it('makes nomination cash confirmation idempotent', async () => {
    const fixture =
      await createAwaitingNominationCashPayment();

    const first =
      await fixture.boardPaymentsService.confirmCashPayment(
        fixture.deanship.id,
        fixture.club.id,
        fixture.payment.id,
      );

    const second =
      await fixture.boardPaymentsService.confirmCashPayment(
        fixture.deanship.id,
        fixture.club.id,
        fixture.payment.id,
      );

    expect(first.alreadyConfirmed).toBe(false);

    expect(second.alreadyConfirmed).toBe(true);

    expect(second.membership.id).toBe(
      first.membership.id,
    );

    expect(second.appointment.id).toBe(
      first.appointment.id,
    );

    expect(second.nomination.qualifiedAt).toEqual(
      first.nomination.qualifiedAt,
    );
  });

  // TEST 8
  it('preserves the original Deanship confirmer', async () => {
    const fixture =
      await createAwaitingNominationCashPayment();

    const anotherDeanship =
      await prisma.account.create({
        data: {
          email:
            `second-nomination-deanship-${uniqueSuffix()}@example.com`,

          passwordHash:
            'integration-test-only',

          role: 'DEANSHIP',

          status: 'ACTIVE',
        },
      });

    await fixture.boardPaymentsService.confirmCashPayment(
      fixture.deanship.id,
      fixture.club.id,
      fixture.payment.id,
    );

    const repeated =
      await fixture.boardPaymentsService.confirmCashPayment(
        anotherDeanship.id,
        fixture.club.id,
        fixture.payment.id,
      );

    expect(
      repeated.payment.confirmedByAccountId,
    ).toBe(fixture.deanship.id);
  });

  // TEST 9
  it('prevents simultaneous confirmations from creating duplicate memberships or board appointments', async () => {
    const fixture =
      await createAwaitingNominationCashPayment();

    const results = await Promise.all([
      fixture.boardPaymentsService.confirmCashPayment(
        fixture.deanship.id,
        fixture.club.id,
        fixture.payment.id,
      ),

      fixture.boardPaymentsService.confirmCashPayment(
        fixture.deanship.id,
        fixture.club.id,
        fixture.payment.id,
      ),
    ]);

    expect(results[0].membership.id).toBe(
      results[1].membership.id,
    );

    expect(results[0].appointment.id).toBe(
      results[1].appointment.id,
    );

    expect(
      results.filter(
        result => !result.alreadyConfirmed,
      ),
    ).toHaveLength(1);

    expect(
      await prisma.membership.count({
        where: {
          sourceApplicationId:
            fixture.application.id,
        },
      }),
    ).toBe(1);

    expect(
      await prisma.boardAppointment.count({
        where: {
          clubId: fixture.club.id,

          studentId: fixture.student.id,
        },
      }),
    ).toBe(1);
  });

  // TEST 10
  it('prevents an ordinary student from confirming a nomination cash payment', async () => {
    const fixture =
      await createAwaitingNominationCashPayment();

    await expect(
      fixture.boardPaymentsService.confirmCashPayment(
        fixture.account.id,
        fixture.club.id,
        fixture.payment.id,
      ),
    ).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  // TEST 11
  it('prevents a club administrator from confirming nomination payments', async () => {
    const fixture =
      await createAwaitingNominationCashPayment();

    const administrator =
      await createClubAdministrator(
        fixture.club.id,
      'SECOND_ADMIN',
      );

    await expect(
      fixture.boardPaymentsService.confirmCashPayment(
        administrator.account.id,
        fixture.club.id,
        fixture.payment.id,
      ),
    ).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  // TEST 12
  it('rejects nomination payments through the ordinary club administrator endpoint logic', async () => {
    const fixture =
      await createAwaitingNominationCashPayment();

    const administrator =
      await createClubAdministrator(
        fixture.club.id,
      'SECOND_ADMIN',
      );

    await expect(
      paymentsService.confirmCashPayment(
        administrator.account.id,
        fixture.club.id,
        fixture.payment.id,
      ),
    ).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  // TEST 13
  it('rejects ordinary membership payments through the Deanship nomination payment service', async () => {
    const ordinary =
      await createAwaitingCashApplication();

    const fixture =
      await createBoardFixture();

    await expect(
      createBoardPaymentsService().confirmCashPayment(
        fixture.deanship.id,
        ordinary.club.id,
        ordinary.payment.id,
      ),
    ).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  // TEST 14
  it('rejects nomination cash confirmation after the nomination deadline', async () => {
    const fixture =
      await createAwaitingNominationCashPayment();

    const deadline = new Date(
      Date.now() - MINUTE_MS,
    );

    const nominatedAt = new Date(
      deadline.getTime() -
        72 * 60 * MINUTE_MS,
    );

    await prisma.$transaction([
      prisma.boardNomination.update({
        where: {
          id: fixture.nomination.id,
        },

        data: {
          nominatedAt,

          deadlineAt: deadline,
        },
      }),

      prisma.membershipApplication.update({
        where: {
          id: fixture.application.id,
        },

        data: {
          submittedAt: nominatedAt,

          paymentDeadlineAt: deadline,

          originalDeadlineAt: deadline,
        },
      }),
    ]);

    await expect(
      fixture.boardPaymentsService.confirmCashPayment(
        fixture.deanship.id,
        fixture.club.id,
        fixture.payment.id,
      ),
    ).rejects.toBeInstanceOf(
      ConflictException,
    );

    expect(
      await prisma.membership.count({
        where: {
          sourceApplicationId:
            fixture.application.id,
        },
      }),
    ).toBe(0);
  });

  // TEST 15
  it('rejects cash confirmation for an archived club', async () => {
    const fixture =
      await createAwaitingNominationCashPayment();

    await clubsService.archive(
      fixture.club.id,
    );

    await expect(
      fixture.boardPaymentsService.confirmCashPayment(
        fixture.deanship.id,
        fixture.club.id,
        fixture.payment.id,
      ),
    ).rejects.toBeInstanceOf(
      ConflictException,
    );

    expect(
      await prisma.membership.count({
        where: {
          sourceApplicationId:
            fixture.application.id,
        },
      }),
    ).toBe(0);
  });

  // TEST 16
  it('rejects nomination confirmation when the payment amount differs from the frozen quote', async () => {
    const fixture =
      await createAwaitingNominationCashPayment();

    await prisma.payment.update({
      where: {
        id: fixture.payment.id,
      },

      data: {
        amount: '99.00',
      },
    });

    await expect(
      fixture.boardPaymentsService.confirmCashPayment(
        fixture.deanship.id,
        fixture.club.id,
        fixture.payment.id,
      ),
    ).rejects.toMatchObject({
      status: 409,

      response: {
        code: 'PAYMENT_AMOUNT_MISMATCH',
      },
    });

    expect(
      await prisma.membership.count({
        where: {
          sourceApplicationId:
            fixture.application.id,
        },
      }),
    ).toBe(0);
  });

  // TEST 17
  it('creates prepaid renewal beginning at the existing membership expiration', async () => {
    const fixture =
      await createBoardFixture();

    const existingExpiry =
      new Date(
        Date.now() + 30 * DAY_MS,
      );

    const previousMembership =
      await prisma.membership.create({
        data: {
          clubId: fixture.club.id,

          studentId: fixture.student.id,

          activatedAt: new Date(
            Date.now() - 335 * DAY_MS,
          ),

          expiresAt: existingExpiry,
        },
      });

    const nomination =
      await fixture.boardService.create(
        fixture.club.id,
        fixture.dto,
        fixture.deanship.id,
      );

    if (nomination.outcome !== 'NOMINATION_CREATED') {
      throw new Error(
        'Expected a prepaid renewal nomination.',
      );
    }

    const cash =
      await paymentsService.selectCashPayment(
        fixture.account.id,
        nomination.application.id,
      );

    expect(cash.payment.amount).toBe(
      '20.00',
    );

    const result =
      await createBoardPaymentsService().confirmCashPayment(
        fixture.deanship.id,
        fixture.club.id,
        cash.payment.id,
      );

    expect(result.membership.activatedAt).toEqual(
      existingExpiry,
    );

    expect(result.membership.id).not.toBe(
      previousMembership.id,
    );

    expect(
      result.membership.confirmedPaymentAt!.getTime(),
    ).toBeLessThan(
      result.membership.activatedAt.getTime(),
    );

    expect(result.nomination.status).toBe(
      'QUALIFIED',
    );

    const unchangedPreviousMembership =
      await prisma.membership.findUniqueOrThrow({
        where: {
          id: previousMembership.id,
        },
      });

    expect(
      unchangedPreviousMembership.expiresAt,
    ).toEqual(existingExpiry);
  });

  // TEST 18
  it('does not automatically assign administrator privileges after qualification', async () => {
    const fixture =
      await createAwaitingNominationCashPayment();

    await fixture.boardPaymentsService.confirmCashPayment(
      fixture.deanship.id,
      fixture.club.id,
      fixture.payment.id,
    );

    expect(
      await prisma.clubAdminAssignment.count({
        where: {
          clubId: fixture.club.id,

          accountId: fixture.account.id,
        },
      }),
    ).toBe(0);
  });

  // TEST 19
  it('lists only pending nomination cash payments for the requested club', async () => {
    const fixture =
      await createAwaitingNominationCashPayment();

    const otherFixture =
      await createAwaitingNominationCashPayment();

    const result =
      await fixture.boardPaymentsService.getPendingCashPayments(
        fixture.deanship.id,
        fixture.club.id,
      );

    expect(result.total).toBe(1);

    expect(result.payments[0].paymentId).toBe(
      fixture.payment.id,
    );

    expect(result.payments[0].paymentId).not.toBe(
      otherFixture.payment.id,
    );

    expect(result.payments[0].nominationId).toBe(
      fixture.nomination.id,
    );
  });

  // TEST 20
  it('removes qualified nomination payments from the pending Deanship cash list', async () => {
    const fixture =
      await createAwaitingNominationCashPayment();

    await fixture.boardPaymentsService.confirmCashPayment(
      fixture.deanship.id,
      fixture.club.id,
      fixture.payment.id,
    );

    const result =
      await fixture.boardPaymentsService.getPendingCashPayments(
        fixture.deanship.id,
        fixture.club.id,
      );

    expect(result.total).toBe(0);

    expect(result.payments).toEqual([]);
  });
});


describe('Nomination online payments', () => {
  async function createOnlineNomination(
    mode:
      | 'ALWAYS_OPEN'
      | 'WINDOWED' = 'ALWAYS_OPEN',
  ) {
    const fixture =
      await createBoardFixture(mode);

    const result =
      await fixture.boardService.create(
        fixture.club.id,

        fixture.dto,

        fixture.deanship.id,
      );

    if (
      result.outcome !== 'NOMINATION_CREATED'
    ) {
      throw new Error(
        'Expected a provisional nomination.',
      );
    }

    return {
      ...fixture,

      nomination:
        result.nomination,

      application:
        result.application,
    };
  }

  async function createProcessingNomination(
    mode:
      | 'ALWAYS_OPEN'
      | 'WINDOWED' = 'ALWAYS_OPEN',
  ) {
    const fixture =
      await createOnlineNomination(mode);

    const online =
      await onlinePaymentsService.initiateOnlinePayment(
        fixture.account.id,

        fixture.application.id,
      );

    return {
      ...fixture,

      payment: online.payment,

      attempt: online.attempt,
    };
  }

  // TEST 1
  it('allows a nominee to initiate an online payment', async () => {
    const fixture =
      await createProcessingNomination();

    expect(fixture.payment.method).toBe(
      'ONLINE',
    );

    expect(fixture.payment.status).toBe(
      'PROCESSING',
    );

    expect(fixture.payment.amount).toBe(
      '30.00',
    );

    const nomination =
      await prisma.boardNomination.findUniqueOrThrow({
        where: {
          id: fixture.nomination.id,
        },
      });

    expect(nomination.status).toBe(
      'PAYMENT_PROCESSING',
    );

    expect(
      await prisma.membership.count({
        where: {
          sourceApplicationId:
            fixture.application.id,
        },
      }),
    ).toBe(0);
  });

  // TEST 2
  it('allows online nomination payment when ordinary registration is closed', async () => {
    const fixture =
      await createProcessingNomination(
        'WINDOWED',
      );

    expect(fixture.payment.status).toBe(
      'PROCESSING',
    );

    expect(
      fixture.application.registrationWindowId,
    ).toBeNull();
  });

  // TEST 3
  it('does not create duplicate nomination payment attempts', async () => {
    const fixture =
      await createProcessingNomination();

    const repeated =
      await onlinePaymentsService.initiateOnlinePayment(
        fixture.account.id,

        fixture.application.id,
      );

    expect(repeated.existingAttempt).toBe(true);

    expect(repeated.attempt.id).toBe(
      fixture.attempt.id,
    );
  });

  // TEST 4
  it('does not add ordinary registration grace to nomination payments', async () => {
    const fixture =
      await createProcessingNomination();

    expect(
      fixture.attempt.nominalDeadlineAt,
    ).toEqual(
      fixture.nomination.deadlineAt,
    );

    expect(
      fixture.attempt.processingGraceEndsAt,
    ).toEqual(
      fixture.nomination.deadlineAt,
    );
  });

  // TEST 5
  it('qualifies a nominee after verified online payment success', async () => {
    const fixture =
      await createProcessingNomination();

    const event =
      await createOnlineProviderEvent(
        fixture.attempt.id,

        'SUCCEEDED',
      );

    await providerEventsService.processSignedEvent(
      event,
    );

    const nomination =
      await prisma.boardNomination.findUniqueOrThrow({
        where: {
          id: fixture.nomination.id,
        },
      });

    const payment =
      await prisma.payment.findUniqueOrThrow({
        where: {
          id: fixture.payment.id,
        },
      });

    const application =
      await prisma.membershipApplication.findUniqueOrThrow({
        where: {
          id: fixture.application.id,
        },
      });

    const membership =
      await prisma.membership.findUniqueOrThrow({
        where: {
          sourceApplicationId:
            fixture.application.id,
        },
      });

    expect(payment.status).toBe(
      'CONFIRMED',
    );

    expect(
      payment.confirmedByAccountId,
    ).toBeNull();

    expect(application.status).toBe(
      'PAID',
    );

    expect(nomination.status).toBe(
      'QUALIFIED',
    );

    expect(
      nomination.boardAppointmentId,
    ).not.toBeNull();

    expect(membership.sourcePaymentId).toBe(
      fixture.payment.id,
    );

    expect(
      membership.membershipNumber,
    ).toMatch(/^CH-\d{4}-\d+$/);
  });

  it('automatically creates organizer participation after successful online nomination qualification', async () => {
  const fixture =
    await createProcessingNomination();

  const event =
    await createUpcomingOrganizerTestEvent(
      fixture.club.id,
    );

  expect(
    await prisma.eventRegistration.findUnique({
      where: {
        eventId_accountId: {
          eventId: event.id,

          accountId: fixture.account.id,
        },
      },
    }),
  ).toBeNull();

  const providerEvent =
    await createOnlineProviderEvent(
      fixture.attempt.id,

      'SUCCEEDED',
    );

  await providerEventsService.processSignedEvent(
    providerEvent,
  );

  const registration =
    await assertPaidNomineeOrganizer(
      event.id,

      fixture.account.id,
    );

  const repeated =
    await providerEventsService.processSignedEvent(
      providerEvent,
    );

  expect(repeated.duplicate).toBe(true);

  const preserved =
    await assertPaidNomineeOrganizer(
      event.id,

      fixture.account.id,
    );

  expect(preserved).toEqual(registration);

  expect(
    await prisma.membership.count({
      where: {
        sourceApplicationId:
          fixture.application.id,
      },
    }),
  ).toBe(1);

  expect(
    await prisma.boardAppointment.count({
      where: {
        clubId: fixture.club.id,

        studentId: fixture.student.id,
      },
    }),
  ).toBe(1);
});


it('does not create organizer participation after a failed online nomination payment', async () => {
  const fixture =
    await createProcessingNomination();

  const event =
    await createUpcomingOrganizerTestEvent(
      fixture.club.id,
    );

  await providerEventsService.processSignedEvent(
    await createOnlineProviderEvent(
      fixture.attempt.id,

      'FAILED',
    ),
  );

  expect(
    await prisma.eventRegistration.findUnique({
      where: {
        eventId_accountId: {
          eventId: event.id,

          accountId: fixture.account.id,
        },
      },
    }),
  ).toBeNull();

  expect(
    await prisma.boardAppointment.count({
      where: {
        clubId: fixture.club.id,

        studentId: fixture.student.id,
      },
    }),
  ).toBe(0);

  expect(
    await prisma.membership.count({
      where: {
        sourceApplicationId:
          fixture.application.id,
      },
    }),
  ).toBe(0);
});

  // TEST 6
  it('qualifies an online nominee while ordinary registration remains closed', async () => {
    const fixture =
      await createProcessingNomination(
        'WINDOWED',
      );

    await providerEventsService.processSignedEvent(
      await createOnlineProviderEvent(
        fixture.attempt.id,

        'SUCCEEDED',
      ),
    );

    const nomination =
      await prisma.boardNomination.findUniqueOrThrow({
        where: {
          id: fixture.nomination.id,
        },
      });

    expect(nomination.status).toBe(
      'QUALIFIED',
    );

    const availability =
      await clubsService.getMembershipAvailability(
        fixture.club.id,
      );

    expect(
      availability.registrationAvailable,
    ).toBe(false);
  });

  // TEST 7
  it('makes duplicate successful nomination callbacks idempotent', async () => {
    const fixture =
      await createProcessingNomination();

    const event =
      await createOnlineProviderEvent(
        fixture.attempt.id,

        'SUCCEEDED',
      );

    await providerEventsService.processSignedEvent(
      event,
    );

    const repeated =
      await providerEventsService.processSignedEvent(
        event,
      );

    expect(repeated.duplicate).toBe(true);

    expect(
      await prisma.membership.count({
        where: {
          sourceApplicationId:
            fixture.application.id,
        },
      }),
    ).toBe(1);

    expect(
      await prisma.boardAppointment.count({
        where: {
          clubId: fixture.club.id,

          studentId: fixture.student.id,
        },
      }),
    ).toBe(1);
  });

  // TEST 8
  it('returns a nomination to pending payment after a definitive online failure', async () => {
    const fixture =
      await createProcessingNomination();

    await providerEventsService.processSignedEvent(
      await createOnlineProviderEvent(
        fixture.attempt.id,

        'FAILED',
      ),
    );

    const nomination =
      await prisma.boardNomination.findUniqueOrThrow({
        where: {
          id: fixture.nomination.id,
        },
      });

    const application =
      await prisma.membershipApplication.findUniqueOrThrow({
        where: {
          id: fixture.application.id,
        },
      });

    expect(nomination.status).toBe(
      'PENDING_PAYMENT',
    );

    expect(application.status).toBe(
      'PENDING_PAYMENT',
    );
  });

  // TEST 9
  it('allows retry of a definitively failed nomination online payment', async () => {
    const fixture =
      await createProcessingNomination();

    await providerEventsService.processSignedEvent(
      await createOnlineProviderEvent(
        fixture.attempt.id,

        'FAILED',
      ),
    );

    const retry =
      await onlinePaymentsService.initiateOnlinePayment(
        fixture.account.id,

        fixture.application.id,
      );

    expect(retry.payment.id).toBe(
      fixture.payment.id,
    );

    expect(retry.attempt.id).not.toBe(
      fixture.attempt.id,
    );

    expect(retry.payment.amount).toBe(
      '30.00',
    );

    await providerEventsService.processSignedEvent(
      await createOnlineProviderEvent(
        retry.attempt.id,

        'SUCCEEDED',
      ),
    );

    const nomination =
      await prisma.boardNomination.findUniqueOrThrow({
        where: {
          id: fixture.nomination.id,
        },
      });

    expect(nomination.status).toBe(
      'QUALIFIED',
    );
  });

  // TEST 10
  it('blocks another payment attempt while nomination payment outcome is unknown', async () => {
    const fixture =
      await createProcessingNomination();

    await providerEventsService.processSignedEvent(
      await createOnlineProviderEvent(
        fixture.attempt.id,

        'UNKNOWN',
      ),
    );

    const repeated =
      await onlinePaymentsService.initiateOnlinePayment(
        fixture.account.id,

        fixture.application.id,
      );

    expect(repeated.attempt.id).toBe(
      fixture.attempt.id,
    );

    expect(repeated.attempt.status).toBe(
      'UNKNOWN',
    );

    await expect(
      paymentsService.selectCashPayment(
        fixture.account.id,

        fixture.application.id,
      ),
    ).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  // TEST 11
  it('does not permit online initiation after nomination cash payment is selected', async () => {
    const fixture =
      await createOnlineNomination();

    await paymentsService.selectCashPayment(
      fixture.account.id,

      fixture.application.id,
    );

    await expect(
      onlinePaymentsService.initiateOnlinePayment(
        fixture.account.id,

        fixture.application.id,
      ),
    ).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  // TEST 12
  it('supports prepaid membership renewal through online nomination payment', async () => {
    const fixture =
      await createBoardFixture();

    const previousExpiry =
      new Date(
        Date.now() + 30 * DAY_MS,
      );

    await prisma.membership.create({
      data: {
        clubId: fixture.club.id,

        studentId: fixture.student.id,

        activatedAt: new Date(
          Date.now() - 335 * DAY_MS,
        ),

        expiresAt: previousExpiry,
      },
    });

    const nomination =
      await fixture.boardService.create(
        fixture.club.id,

        fixture.dto,

        fixture.deanship.id,
      );

    if (
      nomination.outcome !== 'NOMINATION_CREATED'
    ) {
      throw new Error(
        'Expected prepaid renewal nomination.',
      );
    }

    const online =
      await onlinePaymentsService.initiateOnlinePayment(
        fixture.account.id,

        nomination.application.id,
      );

    expect(online.payment.amount).toBe(
      '20.00',
    );

    await providerEventsService.processSignedEvent(
      await createOnlineProviderEvent(
        online.attempt.id,

        'SUCCEEDED',
      ),
    );

    const renewed =
      await prisma.membership.findUniqueOrThrow({
        where: {
          sourceApplicationId:
            nomination.application.id,
        },
      });

    expect(renewed.activatedAt).toEqual(
      previousExpiry,
    );

    expect(
      renewed.confirmedPaymentAt!.getTime(),
    ).toBeLessThan(
      renewed.activatedAt.getTime(),
    );
  });

  // TEST 13
  it('requires refund reconciliation when a nomination payment succeeds for an archived club', async () => {
    const fixture =
      await createProcessingNomination();

    await clubsService.archive(
      fixture.club.id,
    );

    await providerEventsService.processSignedEvent(
      await createOnlineProviderEvent(
        fixture.attempt.id,

        'SUCCEEDED',
      ),
    );

    const payment =
      await prisma.payment.findUniqueOrThrow({
        where: {
          id: fixture.payment.id,
        },
      });

    expect(payment.status).toBe(
      'REFUND_REQUIRED',
    );

    expect(
      await prisma.membership.count({
        where: {
          sourceApplicationId:
            fixture.application.id,
        },
      }),
    ).toBe(0);
  });

  // TEST 14
  it('does not automatically assign administrator permissions after online qualification', async () => {
    const fixture =
      await createProcessingNomination();

    await providerEventsService.processSignedEvent(
      await createOnlineProviderEvent(
        fixture.attempt.id,

        'SUCCEEDED',
      ),
    );

    expect(
      await prisma.clubAdminAssignment.count({
        where: {
          clubId: fixture.club.id,

          accountId: fixture.account.id,
        },
      }),
    ).toBe(0);
  });
async function moveNominationDeadlineToPast(
  nominationId: string,
  applicationId: string,
  attemptId: string,
) {
  const clock =
    await prisma.$queryRaw<{ now: Date }[]>`
      SELECT clock_timestamp() AS now
    `;

  const now = clock[0].now;

  const deadline = new Date(
    now.getTime() - 5 * MINUTE_MS,
  );

  const nominatedAt = new Date(
    deadline.getTime() -
      72 * 60 * MINUTE_MS,
  );

  const initiatedAt = new Date(
    deadline.getTime() - 10 * MINUTE_MS,
  );

  await prisma.$transaction([
    prisma.boardNomination.update({
      where: {
        id: nominationId,
      },

      data: {
        nominatedAt,

        deadlineAt: deadline,
      },
    }),

    prisma.membershipApplication.update({
      where: {
        id: applicationId,
      },

      data: {
        submittedAt: nominatedAt,

        originalDeadlineAt: deadline,

        paymentDeadlineAt: deadline,

        processingGraceEndsAt: deadline,
      },
    }),

    prisma.paymentAttempt.update({
      where: {
        id: attemptId,
      },

      data: {
        initiatedAt,

        nominalDeadlineAt: deadline,

        processingGraceEndsAt: deadline,
      },
    }),
  ]);

  return {
    now,

    deadline,
  };
}

// TEST 15
it('requires refund reconciliation for success after the 72-hour nomination cutoff', async () => {
  const fixture =
    await createProcessingNomination();

  const timing =
    await moveNominationDeadlineToPast(
      fixture.nomination.id,

      fixture.application.id,

      fixture.attempt.id,
    );

  await providerEventsService.processSignedEvent(
    await createOnlineProviderEvent(
      fixture.attempt.id,

      'SUCCEEDED',

      {
        occurredAt: timing.now,
      },
    ),
  );

  const payment =
    await prisma.payment.findUniqueOrThrow({
      where: {
        id: fixture.payment.id,
      },
    });

  const nomination =
    await prisma.boardNomination.findUniqueOrThrow({
      where: {
        id: fixture.nomination.id,
      },
    });

  expect(payment.status).toBe(
    'REFUND_REQUIRED',
  );

  expect(nomination.status).toBe(
    'EXPIRED',
  );

  expect(
    nomination.boardAppointmentId,
  ).toBeNull();

  expect(
    await prisma.membership.count({
      where: {
        sourceApplicationId:
          fixture.application.id,
      },
    }),
  ).toBe(0);
});

// TEST 16
it('does not permit another nomination payment attempt following failure after the deadline', async () => {
  const fixture =
    await createProcessingNomination();

  await moveNominationDeadlineToPast(
    fixture.nomination.id,

    fixture.application.id,

    fixture.attempt.id,
  );

  await providerEventsService.processSignedEvent(
    await createOnlineProviderEvent(
      fixture.attempt.id,

      'FAILED',
    ),
  );

  const nomination =
    await prisma.boardNomination.findUniqueOrThrow({
      where: {
        id: fixture.nomination.id,
      },
    });

  const application =
    await prisma.membershipApplication.findUniqueOrThrow({
      where: {
        id: fixture.application.id,
      },
    });

  expect(nomination.status).toBe(
    'EXPIRED',
  );

  expect(application.status).toBe(
    'EXPIRED',
  );

  await expect(
    onlinePaymentsService.initiateOnlinePayment(
      fixture.account.id,

      fixture.application.id,
    ),
  ).rejects.toBeInstanceOf(
    ConflictException,
  );
});
});

describe('Nomination lifecycle management', () => {
  const lifecycleService = () =>
    new MembershipLifecycleService(prisma);

  const nominationsService = () =>
    new BoardNominationsService(prisma);

  async function createLifecycleNomination(
    mode:
      | 'ALWAYS_OPEN'
      | 'WINDOWED' = 'ALWAYS_OPEN',
  ) {
    const fixture =
      await createBoardFixture(mode);

    const result =
      await fixture.boardService.create(
        fixture.club.id,

        fixture.dto,

        fixture.deanship.id,
      );

    if (
      result.outcome !== 'NOMINATION_CREATED'
    ) {
      throw new Error(
        'Expected a provisional nomination.',
      );
    }

    return {
      ...fixture,

      nomination: result.nomination,

      application: result.application,
    };
  }

  async function expireDeadline(
    nominationId: string,
    applicationId: string,
    attemptId?: string,
  ) {
    const clock =
      await prisma.$queryRaw<{ now: Date }[]>`
        SELECT clock_timestamp() AS now
      `;

    const now = clock[0].now;

    const deadline =
      new Date(
        now.getTime() - MINUTE_MS,
      );

    const nominatedAt =
      new Date(
        deadline.getTime() -
          72 * 60 * MINUTE_MS,
      );

    await prisma.$transaction(async tx => {
      await tx.boardNomination.update({
        where: {
          id: nominationId,
        },

        data: {
          nominatedAt,

          deadlineAt: deadline,
        },
      });

      await tx.membershipApplication.update({
        where: {
          id: applicationId,
        },

        data: {
          submittedAt: nominatedAt,

          originalDeadlineAt: deadline,

          paymentDeadlineAt: deadline,

          processingGraceEndsAt:
            attemptId
              ? deadline
              : null,
        },
      });

      if (attemptId) {
        await tx.paymentAttempt.update({
          where: {
            id: attemptId,
          },

          data: {
            initiatedAt:
              new Date(
                deadline.getTime() -
                  5 * MINUTE_MS,
              ),

            nominalDeadlineAt: deadline,

            processingGraceEndsAt: deadline,
          },
        });
      }
    });

    return {
      now,

      deadline,
    };
  }

  // TEST 1
  it('expires an unpaid nomination after its payment deadline', async () => {
    const fixture =
      await createLifecycleNomination();

    await expireDeadline(
      fixture.nomination.id,
      fixture.application.id,
    );

    await reconcileApplicationById(
      prisma,

      fixture.application.id,
    );

    const nomination =
      await prisma.boardNomination.findUniqueOrThrow({
        where: {
          id: fixture.nomination.id,
        },
      });

    const application =
      await prisma.membershipApplication.findUniqueOrThrow({
        where: {
          id: fixture.application.id,
        },
      });

    expect(nomination.status).toBe(
      'EXPIRED',
    );

    expect(nomination.expiredAt).not.toBeNull();

    expect(application.status).toBe(
      'EXPIRED',
    );

    expect(application.endReason).toBe(
      'NOMINATION_TIMEOUT',
    );
  });

  // TEST 2
  it('expires awaiting cash when the nomination deadline passes', async () => {
    const fixture =
      await createLifecycleNomination();

    const cash =
      await paymentsService.selectCashPayment(
        fixture.account.id,

        fixture.application.id,
      );

    await expireDeadline(
      fixture.nomination.id,
      fixture.application.id,
    );

    await reconcileApplicationById(
      prisma,

      fixture.application.id,
    );

    const payment =
      await prisma.payment.findUniqueOrThrow({
        where: {
          id: cash.payment.id,
        },
      });

    expect(payment.status).toBe(
      'EXPIRED',
    );
  });

  // TEST 3
  it('expires unresolved online nomination payment attempts', async () => {
    const fixture =
      await createLifecycleNomination();

    const online =
      await onlinePaymentsService.initiateOnlinePayment(
        fixture.account.id,

        fixture.application.id,
      );

    await expireDeadline(
      fixture.nomination.id,

      fixture.application.id,

      online.attempt.id,
    );

    await reconcileApplicationById(
      prisma,

      fixture.application.id,
    );

    const attempt =
      await prisma.paymentAttempt.findUniqueOrThrow({
        where: {
          id: online.attempt.id,
        },
      });

    const payment =
      await prisma.payment.findUniqueOrThrow({
        where: {
          id: online.payment.id,
        },
      });

    expect(attempt.status).toBe(
      'EXPIRED',
    );

    expect(payment.status).toBe(
      'EXPIRED',
    );

    expect(attempt.resolvedAt).not.toBeNull();
  });

  // TEST 4
  it('includes overdue nominations in the existing automatic reconciliation batch', async () => {
    const fixture =
      await createLifecycleNomination();

    await expireDeadline(
      fixture.nomination.id,

      fixture.application.id,
    );

    await lifecycleService().reconcileDueApplications(
      500,
    );

    const nomination =
      await prisma.boardNomination.findUniqueOrThrow({
        where: {
          id: fixture.nomination.id,
        },
      });

    expect(nomination.status).toBe(
      'EXPIRED',
    );
  });

  // TEST 5
  it('does not expire a nomination before its deadline', async () => {
    const fixture =
      await createLifecycleNomination();

    const result =
      await reconcileApplicationById(
        prisma,

        fixture.application.id,
      );

    expect(result?.changed).toBe(false);

    expect(result?.status).toBe(
      'PENDING_PAYMENT',
    );
  });

  // TEST 6
  it('allows Deanship to withdraw an unpaid nomination', async () => {
    const fixture =
      await createLifecycleNomination();

    const result =
      await nominationsService().withdraw(
        fixture.deanship.id,

        fixture.club.id,

        fixture.nomination.id,
      );

    expect(result.nomination.status).toBe(
      'WITHDRAWN',
    );

    expect(
      result.nomination.withdrawnAt,
    ).not.toBeNull();

    const application =
      await prisma.membershipApplication.findUniqueOrThrow({
        where: {
          id: fixture.application.id,
        },
      });

    expect(application.status).toBe(
      'CANCELED',
    );

    expect(application.endReason).toBe(
      'WITHDRAWN',
    );
  });

  // TEST 7
  it('makes nomination withdrawal idempotent', async () => {
    const fixture =
      await createLifecycleNomination();

    const first =
      await nominationsService().withdraw(
        fixture.deanship.id,

        fixture.club.id,

        fixture.nomination.id,
      );

    const repeated =
      await nominationsService().withdraw(
        fixture.deanship.id,

        fixture.club.id,

        fixture.nomination.id,
      );

    expect(first.alreadyWithdrawn).toBe(false);

    expect(repeated.alreadyWithdrawn).toBe(true);

    expect(
      repeated.nomination.withdrawnAt,
    ).toEqual(
      first.nomination.withdrawnAt,
    );
  });

  // TEST 8
  it('prevents a student from withdrawing a nomination', async () => {
    const fixture =
      await createLifecycleNomination();

    await expect(
      nominationsService().withdraw(
        fixture.account.id,

        fixture.club.id,

        fixture.nomination.id,
      ),
    ).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  // TEST 9
  it('does not allow a qualified nomination to be withdrawn', async () => {
    const fixture =
      await createLifecycleNomination();

    const online =
      await onlinePaymentsService.initiateOnlinePayment(
        fixture.account.id,

        fixture.application.id,
      );

    await providerEventsService.processSignedEvent(
      await createOnlineProviderEvent(
        online.attempt.id,

        'SUCCEEDED',
      ),
    );

    await expect(
      nominationsService().withdraw(
        fixture.deanship.id,

        fixture.club.id,

        fixture.nomination.id,
      ),
    ).rejects.toMatchObject({
      status: 409,

      response: {
        code:
          'NOMINATION_ALREADY_QUALIFIED',
      },
    });

    expect(
      await prisma.membership.count({
        where: {
          sourceApplicationId:
            fixture.application.id,
        },
      }),
    ).toBe(1);
  });

  // TEST 10
  it('expires cash payment when Deanship withdraws the nomination', async () => {
    const fixture =
      await createLifecycleNomination();

    const cash =
      await paymentsService.selectCashPayment(
        fixture.account.id,

        fixture.application.id,
      );

    await nominationsService().withdraw(
      fixture.deanship.id,

      fixture.club.id,

      fixture.nomination.id,
    );

    const payment =
      await prisma.payment.findUniqueOrThrow({
        where: {
          id: cash.payment.id,
        },
      });

    expect(payment.status).toBe(
      'EXPIRED',
    );
  });

  // TEST 11
  it('permanently invalidates unpaid nominations when a club is archived', async () => {
    const fixture =
      await createLifecycleNomination();

    await clubsService.archive(
      fixture.club.id,
    );

    const nomination =
      await prisma.boardNomination.findUniqueOrThrow({
        where: {
          id: fixture.nomination.id,
        },
      });

    const application =
      await prisma.membershipApplication.findUniqueOrThrow({
        where: {
          id: fixture.application.id,
        },
      });

    expect(nomination.status).toBe(
      'WITHDRAWN',
    );

    expect(application.status).toBe(
      'CANCELED',
    );

    expect(application.endReason).toBe(
      'CLUB_ARCHIVED',
    );
  });

  // TEST 12
  it('does not restore nominations when an archived club is reactivated', async () => {
    const fixture =
      await createLifecycleNomination();

    await clubsService.archive(
      fixture.club.id,
    );

    await clubsService.activate(
      fixture.club.id,
    );

    await expect(
      paymentsService.selectCashPayment(
        fixture.account.id,

        fixture.application.id,
      ),
    ).rejects.toBeInstanceOf(
      ConflictException,
    );

    const nomination =
      await prisma.boardNomination.findUniqueOrThrow({
        where: {
          id: fixture.nomination.id,
        },
      });

    expect(nomination.status).toBe(
      'WITHDRAWN',
    );
  });

  // TEST 13
  it('records refund reconciliation for online success after nomination withdrawal', async () => {
    const fixture =
      await createLifecycleNomination();

    const online =
      await onlinePaymentsService.initiateOnlinePayment(
        fixture.account.id,

        fixture.application.id,
      );

    await nominationsService().withdraw(
      fixture.deanship.id,

      fixture.club.id,

      fixture.nomination.id,
    );

    await providerEventsService.processSignedEvent(
      await createOnlineProviderEvent(
        online.attempt.id,

        'SUCCEEDED',
      ),
    );

    const payment =
      await prisma.payment.findUniqueOrThrow({
        where: {
          id: online.payment.id,
        },
      });

    const nomination =
      await prisma.boardNomination.findUniqueOrThrow({
        where: {
          id: fixture.nomination.id,
        },
      });

    expect(payment.status).toBe(
      'REFUND_REQUIRED',
    );

    expect(nomination.status).toBe(
      'WITHDRAWN',
    );

    expect(
      await prisma.membership.count({
        where: {
          sourceApplicationId:
            fixture.application.id,
        },
      }),
    ).toBe(0);
  });

  // TEST 14
  it('allows a replacement nomination after the original nomination expires', async () => {
    const fixture =
      await createLifecycleNomination();

    await expireDeadline(
      fixture.nomination.id,

      fixture.application.id,
    );

    /*
     * Do not manually reconcile here.
     * Board creation must release stale reservations.
     */
    const replacement =
      await fixture.boardService.create(
        fixture.club.id,

        fixture.dto,

        fixture.deanship.id,
      );

    expect(replacement.outcome).toBe(
      'NOMINATION_CREATED',
    );

    expect(replacement.nomination?.id).not.toBe(
      fixture.nomination.id,
    );

    const original =
      await prisma.boardNomination.findUniqueOrThrow({
        where: {
          id: fixture.nomination.id,
        },
      });

    expect(original.status).toBe(
      'EXPIRED',
    );
  });

  // TEST 15
  it('allows a replacement nomination after withdrawal', async () => {
    const fixture =
      await createLifecycleNomination();

    await nominationsService().withdraw(
      fixture.deanship.id,

      fixture.club.id,

      fixture.nomination.id,
    );

    const replacement =
      await fixture.boardService.create(
        fixture.club.id,

        fixture.dto,

        fixture.deanship.id,
      );

    expect(replacement.outcome).toBe(
      'NOMINATION_CREATED',
    );

    expect(replacement.nomination?.id).not.toBe(
      fixture.nomination.id,
    );
  });

  // TEST 16
  it('returns only the authenticated student nominations', async () => {
    const fixture =
      await createLifecycleNomination();

    const other =
      await createLifecycleNomination();

    const result =
      await nominationsService().findMyNominations(
        fixture.account.id,
      );

    expect(result.total).toBe(1);

    expect(result.nominations[0].id).toBe(
      fixture.nomination.id,
    );

    expect(result.nominations[0].id).not.toBe(
      other.nomination.id,
    );

    expect(
      result.nominations[0].application?.quotedAmount,
    ).toBe('30.00');
  });

  // TEST 17
  it('reconciles expired nominations before returning student nomination data', async () => {
    const fixture =
      await createLifecycleNomination();

    await expireDeadline(
      fixture.nomination.id,

      fixture.application.id,
    );

    const result =
      await nominationsService().findMyNominations(
        fixture.account.id,
      );

    expect(result.nominations[0].status).toBe(
      'EXPIRED',
    );

    expect(
      result.nominations[0].application?.status,
    ).toBe('EXPIRED');
  });

  // TEST 18
  it('returns nomination history to Deanship', async () => {
    const fixture =
      await createLifecycleNomination();

    await nominationsService().withdraw(
      fixture.deanship.id,

      fixture.club.id,

      fixture.nomination.id,
    );

    await fixture.boardService.create(
      fixture.club.id,

      fixture.dto,

      fixture.deanship.id,
    );

    const result =
      await nominationsService().findAllForClub(
        fixture.deanship.id,

        fixture.club.id,
      );

    expect(result.total).toBe(2);

    expect(
      result.nominations.map(
        nomination => nomination.status,
      ),
    ).toEqual(
      expect.arrayContaining([
        'WITHDRAWN',
        'PENDING_PAYMENT',
      ]),
    );
  });

  // TEST 19
  it('prevents ordinary students from accessing Deanship nomination management', async () => {
    const fixture =
      await createLifecycleNomination();

    await expect(
      nominationsService().findAllForClub(
        fixture.account.id,

        fixture.club.id,
      ),
    ).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  // TEST 20
  it('exposes a pending board nomination independently of an active membership', async () => {
    const fixture =
      await createBoardFixture();

    await prisma.membership.create({
      data: {
        clubId: fixture.club.id,

        studentId: fixture.student.id,

        activatedAt:
          new Date(
            Date.now() -
              335 * DAY_MS,
          ),

        expiresAt:
          new Date(
            Date.now() +
              30 * DAY_MS,
          ),
      },
    });

    const result =
      await fixture.boardService.create(
        fixture.club.id,

        fixture.dto,

        fixture.deanship.id,
      );

    expect(result.outcome).toBe(
      'NOMINATION_CREATED',
    );

    const quote =
      await clubsService.getMembershipQuoteForAccount(
        fixture.account.id,

        fixture.club.id,

        true,
      );

    expect(quote.action).toBe(
      'ACTIVE_MEMBER',
    );

    expect(
      quote.hasPendingBoardNomination,
    ).toBe(true);

    expect(
      quote.pendingBoardNomination?.id,
    ).toBe(
      result.nomination?.id,
    );
  });

// TEST 21
it('preserves a board nomination when ordinary registration mode changes', async () => {
  const fixture =
    await createLifecycleNomination(
      'ALWAYS_OPEN',
    );

  const settings =
    await prisma.clubMembershipSettings.findUniqueOrThrow({
      where: {
        clubId: fixture.club.id,
      },
    });

  await clubsService.updateMembershipMode(
    fixture.club.id,

    {
      registrationMode: 'WINDOWED',

      configVersion:
        settings.configVersion,
    },
  );

  const nomination =
    await prisma.boardNomination.findUniqueOrThrow({
      where: {
        id: fixture.nomination.id,
      },
    });

  const application =
    await prisma.membershipApplication.findUniqueOrThrow({
      where: {
        id: fixture.application.id,
      },
    });

  expect(nomination.status).toBe(
    'PENDING_PAYMENT',
  );

  expect(application.status).toBe(
    'PENDING_PAYMENT',
  );

  const cash =
    await paymentsService.selectCashPayment(
      fixture.account.id,

      fixture.application.id,
    );

  expect(cash.payment.status).toBe(
    'AWAITING_CASH',
  );
});

// TEST 22
it('does not modify a qualified nomination during lifecycle reconciliation', async () => {
  const fixture =
    await createLifecycleNomination();

  const online =
    await onlinePaymentsService.initiateOnlinePayment(
      fixture.account.id,

      fixture.application.id,
    );

  await providerEventsService.processSignedEvent(
    await createOnlineProviderEvent(
      online.attempt.id,

      'SUCCEEDED',
    ),
  );

  const result =
    await reconcileApplicationById(
      prisma,

      fixture.application.id,
    );

  expect(result?.changed).toBe(false);

  expect(result?.status).toBe('PAID');

  const nomination =
    await prisma.boardNomination.findUniqueOrThrow({
      where: {
        id: fixture.nomination.id,
      },
    });

  expect(nomination.status).toBe(
    'QUALIFIED',
  );

  expect(
    nomination.boardAppointmentId,
  ).not.toBeNull();
});

}); // Nomination lifecycle management


describe('Final board backend hardening', () => {
  async function createCoveredAppointment(
    coverageDays = 180,
  ) {
    const fixture =
      await createBoardFixture();

    await prisma.membership.create({
      data: {
        clubId:
          fixture.club.id,

        studentId:
          fixture.student.id,

        activatedAt:
          new Date(
            Date.now() - DAY_MS,
          ),

        expiresAt:
          new Date(
            Date.now() +
              coverageDays * DAY_MS,
          ),
      },
    });

    const result =
      await fixture.boardService.create(
        fixture.club.id,

        fixture.dto,

        fixture.deanship.id,
      );

    if (
      result.outcome !==
      'DIRECT_APPOINTMENT'
    ) {
      throw new Error(
        'Expected direct board appointment.',
      );
    }

    return {
      ...fixture,

      appointment:
        result.appointment,
    };
  }

  // TEST 1
  it('creates provisional nominations instead of official appointments during club creation', async () => {
    const { student } =
      await createStudent();

    const deanship =
      await prisma.account.create({
        data: {
          email:
            `initial-board-${uniqueSuffix()}@example.com`,

          passwordHash:
            'integration-test-only',

          role: 'DEANSHIP',

          status: 'ACTIVE',
        },
      });

    const today =
      getLocalBoardDate(
        new Date(),
      );

    const club =
      await clubsService.create(
        {
          name:
            `Initial nomination club ${uniqueSuffix()}`,

          description:
            'Initial nomination integration test',

          classification:
            'GENERAL',

          contactEmail:
            `initial-${uniqueSuffix()}@example.com`,

          boardMembers: [
            {
              studentId:
                student.id,

              position:
                'President',

              startDate:
                today.toISOString().slice(0, 10),

              endDate:
                addBoardCalendarDays(
                  today,

                  90,
                ).toISOString().slice(0, 10),
            },
          ],

          administrators: [],

          membership: {
            registrationMode:
              'ALWAYS_OPEN',

            firstTimeFee:
              '30.00',

            renewalFee:
              '20.00',

            currency:
              'ILS',
          },
        },

        deanship.id,
      );

    const nominations =
      await prisma.boardNomination.findMany({
        where: {
          clubId: club.id,
        },

        include: {
          application: true,
        },
      });

    expect(nominations).toHaveLength(1);

    expect(nominations[0].status).toBe(
      'PENDING_PAYMENT',
    );

    expect(
      nominations[0].application?.kind,
    ).toBe(
      'BOARD_ONBOARDING',
    );

    expect(
      await prisma.boardAppointment.count({
        where: {
          clubId: club.id,
        },
      }),
    ).toBe(0);

    expect(
      await prisma.clubAdminAssignment.count({
        where: {
          clubId: club.id,
        },
      }),
    ).toBe(0);
  });

  // TEST 2
  it('rejects administrator assignment during initial club creation', async () => {
    const fixture =
      await createBoardFixture();

    const name =
      `Premature admin club ${uniqueSuffix()}`;

    await expect(
      clubsService.create(
        {
          name,

          description:
            'Premature administrator test',

          classification:
            'GENERAL',

          contactEmail:
            `premature-${uniqueSuffix()}@example.com`,

          boardMembers: [
            fixture.dto,
          ],

          administrators: [
            {
              boardIndex: 0,

              position:
                'PRESIDENT',
            },
          ],

          membership: {
            registrationMode:
              'ALWAYS_OPEN',

            firstTimeFee:
              '30.00',

            renewalFee:
              '20.00',

            currency:
              'ILS',
          },
        },

        fixture.deanship.id,
      ),
    ).rejects.toMatchObject({
      status: 409,

      response: {
        code:
          'INITIAL_ADMIN_ASSIGNMENT_NOT_ALLOWED',
      },
    });

    expect(
      await prisma.club.count({
        where: {
          name,
        },
      }),
    ).toBe(0);
  });

  // TEST 3
  it('rejects extension beyond paid membership coverage', async () => {
    const fixture =
      await createCoveredAppointment(
        120,
      );

    const extendedEndDate =
      addBoardCalendarDays(
        getLocalBoardDate(
          new Date(),
        ),

        240,
      ).toISOString().slice(0, 10);

    await expect(
      fixture.boardService.update(
        fixture.appointment.id,

        {
          endDate:
            extendedEndDate,
        },
      ),
    ).rejects.toMatchObject({
      status: 409,

      response: {
        code:
          'BOARD_MEMBERSHIP_COVERAGE_REQUIRED',
      },
    });

    const stored =
      await prisma.boardAppointment.findUniqueOrThrow({
        where: {
          id:
            fixture.appointment.id,
        },
      });

    expect(stored.endDate).toEqual(
      fixture.appointment.endDate,
    );
  });

  // TEST 4
  it('allows extension within existing paid membership coverage', async () => {
    const fixture =
      await createCoveredAppointment(
        300,
      );

    const newEndDate =
      addBoardCalendarDays(
        getLocalBoardDate(
          new Date(),
        ),

        180,
      );

    const updated =
      await fixture.boardService.update(
        fixture.appointment.id,

        {
          endDate:
            newEndDate.toISOString().slice(0, 10),
        },
      );

    expect(updated.endDate).toEqual(
      newEndDate,
    );
  });

  // TEST 5
  it('allows shortening an existing covered board appointment', async () => {
    const fixture =
      await createCoveredAppointment();

    const newEndDate =
      addBoardCalendarDays(
        getLocalBoardDate(
          new Date(),
        ),

        30,
      );

    const updated =
      await fixture.boardService.update(
        fixture.appointment.id,

        {
          endDate:
            newEndDate.toISOString().slice(0, 10),
        },
      );

    expect(updated.endDate).toEqual(
      newEndDate,
    );
  });

  // TEST 6
  it('prevents changing the historical start date of a current appointment', async () => {
    const fixture =
      await createCoveredAppointment();

    await expect(
      fixture.boardService.update(
        fixture.appointment.id,

        {
          startDate:
            addBoardCalendarDays(
              getLocalBoardDate(
                new Date(),
              ),

              2,
            ).toISOString().slice(0, 10),
        },
      ),
    ).rejects.toMatchObject({
      status: 409,

      response: {
        code:
          'BOARD_START_ALREADY_EFFECTIVE',
      },
    });
  });

  // TEST 7
  it('preserves existing legacy indefinite appointments during position-only editing', async () => {
    const fixture =
      await createBoardFixture();

    const appointment =
      await prisma.boardAppointment.create({
        data: {
          clubId:
            fixture.club.id,

          studentId:
            fixture.student.id,

          position:
            'Member',

          startDate:
            addBoardCalendarDays(
              getLocalBoardDate(
                new Date(),
              ),

              -100,
            ),

          endDate: null,
        },
      });

    const updated =
      await fixture.boardService.update(
        appointment.id,

        {
          position:
            'Secretary',
        },
      );

    expect(updated.position).toBe(
      'Secretary',
    );

    expect(updated.endDate).toBeNull();
  });

  // TEST 8
  it('prevents an unpaid nominee from receiving administrator access', async () => {
    const fixture =
      await createBoardFixture();

    const result =
      await fixture.boardService.create(
        fixture.club.id,

        fixture.dto,

        fixture.deanship.id,
      );

    expect(result.outcome).toBe(
      'NOMINATION_CREATED',
    );

    const adminService =
      new ClubAdminAssignmentsService(
        prisma,
      );

    await expect(
      adminService.assignAdmin(
        fixture.club.id,

        {
          boardAppointmentId:
            result.nomination!.id,

          position:
            'PRESIDENT',
        },

        fixture.deanship.id,
      ),
    ).rejects.toMatchObject({
      status: 400,
    });

    expect(
      await prisma.clubAdminAssignment.count({
        where: {
          clubId:
            fixture.club.id,
        },
      }),
    ).toBe(0);
  });

  // TEST 9
  it('preserves paid membership when the official board appointment ends', async () => {
    const fixture =
      await createCoveredAppointment();

    const before =
      await prisma.membership.findFirstOrThrow({
        where: {
          clubId:
            fixture.club.id,

          studentId:
            fixture.student.id,
        },
      });

    await fixture.boardService.end(
      fixture.appointment.id,

      fixture.dto.startDate,

      fixture.deanship.id,
    );

    const after =
      await prisma.membership.findUniqueOrThrow({
        where: {
          id: before.id,
        },
      });

    expect(after.expiresAt).toEqual(
      before.expiresAt,
    );

    expect(after.activatedAt).toEqual(
      before.activatedAt,
    );
  });

  // TEST 10
  it('prevents duplicate termination during simultaneous board ending requests', async () => {
    const fixture =
      await createCoveredAppointment();

    const results =
      await Promise.allSettled([
        fixture.boardService.end(
          fixture.appointment.id,

          fixture.dto.startDate,

          fixture.deanship.id,
        ),

        fixture.boardService.end(
          fixture.appointment.id,

          fixture.dto.startDate,

          fixture.deanship.id,
        ),
      ]);

    expect(
      results.filter(
        result =>
          result.status === 'fulfilled',
      ),
    ).toHaveLength(1);

    expect(
      results.filter(
        result =>
          result.status === 'rejected',
      ),
    ).toHaveLength(1);
  });
});
}); // Direct appointments and provisional nominations

}); // Sprint 6.C - Membership applications integration