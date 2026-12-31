import type {
  MembershipApplication,
  Membership,
  Prisma,
} from '../../generated/prisma/client';

import {
  persistNotification,
} from './notification-persistence';

import {
  persistIndividualNotifications,
} from './notification-persistence';

import {
  buildReminderOccurrenceId,
  getReminderScheduledTime,
  REMINDER_DAY_MS,
} from './reminder-timing';

/**
 * Resolve the student account and club name from
 * authoritative membership records.
 *
 * Notifications are delivered only to active
 * student accounts.
 */
async function resolveMembershipNotificationContext(
  tx: Prisma.TransactionClient,
  studentId: string,
  clubId: string,
) {
  const account = await tx.account.findFirst({
    where: {
      universityStudentId: studentId,
      role: 'STUDENT',
      status: 'ACTIVE',
    },

    select: {
      id: true,
    },
  });

  if (!account) {
    return null;
  }

  const club = await tx.club.findUniqueOrThrow({
    where: {
      id: clubId,
    },

    select: {
      name: true,
    },
  });

  return {
    recipientAccountId: account.id,
    clubName: club.name,
  };
}

/**
 * M01 — Ordinary membership application submitted.
 *
 * The application exists, but membership has not
 * yet been activated.
 */
export async function notifyMembershipApplicationSubmitted(
  tx: Prisma.TransactionClient,
  application: MembershipApplication,
): Promise<void> {
  if (
    application.kind !== 'ORDINARY' ||
    application.status !== 'PENDING_PAYMENT'
  ) {
    return;
  }

  const context =
    await resolveMembershipNotificationContext(
      tx,
      application.studentId,
      application.clubId,
    );

  if (!context) {
    return;
  }

  const isRenewal =
    application.feeType === 'RENEWAL';

  await persistNotification(tx, {
    context: 'PERSONAL',
    recipientAccountId:
      context.recipientAccountId,

    category: 'MEMBERSHIP',

    kind: 'MEMBERSHIP_APPLICATION_SUBMITTED',

    transitionId: application.id,

    title: isRenewal
      ? 'Membership renewal application submitted'
      : 'Membership application submitted',

    body: isRenewal
      ? `Your renewal application for ${context.clubName} has been submitted. Complete your payment before the applicable deadline.`
      : `Your membership application for ${context.clubName} has been submitted. Complete your payment before the applicable deadline.`,

    targetReference:
      `membership-application:${application.id}`,

    occurredAt: application.submittedAt,
  });
}

/**
 * M03 / M04 + P01 — Successful ordinary membership
 * payment and resulting membership activation.
 *
 * Payment confirmation and membership activation
 * intentionally produce one combined notification.
 */
export async function notifyPaidMembershipActivated(
  tx: Prisma.TransactionClient,
  application: MembershipApplication,
  membership: Membership,
): Promise<void> {
  if (
    application.kind !== 'ORDINARY' ||
    application.status !== 'PAID' ||
    membership.sourceApplicationId !== application.id ||
    membership.sourcePaymentId === null ||
    membership.studentId !== application.studentId ||
    membership.clubId !== application.clubId ||
    membership.confirmedPaymentAt === null
  ) {
    return;
  }

  const context =
    await resolveMembershipNotificationContext(
      tx,
      application.studentId,
      application.clubId,
    );

  if (!context) {
    return;
  }

  const isRenewal =
    application.feeType === 'RENEWAL';
  await persistNotification(tx, {
    context: 'PERSONAL',
    recipientAccountId:
      context.recipientAccountId,

    category: 'MEMBERSHIP',

    kind: isRenewal
      ? 'MEMBERSHIP_RENEWED'
      : 'MEMBERSHIP_ACTIVATED',

    transitionId: membership.id,

    title: isRenewal
      ? 'Membership renewed'
      : 'Membership activated',

    body: isRenewal
      ? `Your payment has been confirmed and your membership in ${context.clubName} has been successfully renewed.`
      : `Your payment has been confirmed and your membership in ${context.clubName} is now active.`,

    targetReference:
      `membership:${membership.id}`,

    occurredAt: membership.confirmedPaymentAt,
  });
}

/**
 * M11 / M12 / M13 + P06 / P07.
 *
 * Notify only after an authoritative application
 * expiration or cancellation has occurred.
 */
export async function notifyMembershipApplicationEnded(
  tx: Prisma.TransactionClient,
  application: MembershipApplication,
  status: 'EXPIRED' | 'CANCELED',
  reason: MembershipApplication['endReason'],
  occurredAt: Date,
): Promise<void> {
  if (application.kind !== 'ORDINARY') {
    return;
  }

  const context =
    await resolveMembershipNotificationContext(
      tx,
      application.studentId,
      application.clubId,
    );

  if (!context) {
    return;
  }

  const expired = status === 'EXPIRED';

  let title = expired
    ? 'Membership application expired'
    : 'Membership application cancelled';

  let body = expired
    ? `Your membership application for ${context.clubName} has expired.`
    : `Your membership application for ${context.clubName} has been cancelled.`;

  switch (reason) {
    case 'WINDOW_CLOSED':
      title = 'Membership registration closed';
      body += ' The registration window has closed.';
      break;

    case 'EARLY_WINDOW_CLOSE':
      title = 'Membership registration closed early';
      body += ' The registration window was closed early.';
      break;

    case 'CLUB_ARCHIVED':
      body += ' The club has been archived.';
      break;

    case 'POLICY_SWITCH':
      body += ' The club registration policy has changed.';
      break;

    case 'WITHDRAWN':
      body += ' Your withdrawal has been processed.';
      break;

    case 'TIMEOUT':
      body += ' The applicable payment period has ended.';
      break;
      case 'PAYMENT_FAILED':
  body +=
    ' The payment could not be used to activate your membership.';
  break;
    }

  if (application.status === 'PAYMENT_PROCESSING') {
    body +=
      'The application is no longer payable. An initiated online payment may still have an unresolved financial outcome. Check your payment history for updates.';
  }

  await persistNotification(tx, {
    context: 'PERSONAL',
    recipientAccountId:
      context.recipientAccountId,

    category: 'MEMBERSHIP',

    kind: expired
      ? 'MEMBERSHIP_APPLICATION_EXPIRED'
      : 'MEMBERSHIP_APPLICATION_CANCELED',

    transitionId: application.id,

    title,
    body,

    targetReference:
      `membership-application:${application.id}`,

    occurredAt,
  });
}

/**
 * M14 / P12 — An authoritative application
 * payment deadline or processing cutoff changed.
 */
export async function notifyMembershipDeadlineChanged(
  tx: Prisma.TransactionClient,
  application: MembershipApplication,
  previousDeadline: Date,
  newDeadline: Date,
  occurredAt: Date,
  deadlineType: 'PAYMENT' | 'PROCESSING_GRACE' = 'PAYMENT',
): Promise<void> {
  if (
    application.kind !== 'ORDINARY' ||
    (
      application.status !== 'PENDING_PAYMENT' &&
      application.status !== 'PAYMENT_PROCESSING'
    ) ||
    previousDeadline.getTime() === newDeadline.getTime()
  ) {
    return;
  }

  const context =
    await resolveMembershipNotificationContext(
      tx,
      application.studentId,
      application.clubId,
    );

  if (!context) {
    return;
  }

  const extended =
    newDeadline.getTime() > previousDeadline.getTime();

  const deadlineLabel =
    deadlineType === 'PAYMENT'
      ? 'payment deadline'
      : 'payment processing period';
  await persistNotification(tx, {
    context: 'PERSONAL',
    recipientAccountId:
      context.recipientAccountId,

    category: 'MEMBERSHIP',

    kind: 'MEMBERSHIP_DEADLINE_CHANGED',

    transitionId: [
      application.id,
      deadlineType,
      previousDeadline.toISOString(),
      newDeadline.toISOString(),
      occurredAt.toISOString(),
    ].join(':'),

    title: extended
      ? 'Membership payment period extended'
      : 'Membership payment period shortened',

    body:
      `The ${deadlineLabel} for your membership application in ${context.clubName} has changed. Check your application for the updated deadline.`,

    targetReference:
      `membership-application:${application.id}`,

    occurredAt,
  });
}

/**
 * M15 — Club archived while students have
 * current membership coverage.
 *
 * Archiving does not itself terminate the
 * recorded membership interval.
 */
export async function notifyMembersOfClubArchive(
  tx: Prisma.TransactionClient,
  clubId: string,
  occurredAt: Date,
): Promise<void> {
  const club = await tx.club.findUniqueOrThrow({
    where: {
      id: clubId,
    },

    select: {
      name: true,
      status: true,
    },
  });

  if (club.status !== 'ARCHIVED') {
    return;
  }

  const memberships = await tx.membership.findMany({
    where: {
      clubId,

      activatedAt: {
        lte: occurredAt,
      },

      expiresAt: {
        gt: occurredAt,
      },
    },

    select: {
      id: true,
      studentId: true,
    },
  });

  if (memberships.length === 0) {
    return;
  }

  const accounts = await tx.account.findMany({
    where: {
      role: 'STUDENT',

      status: 'ACTIVE',

      universityStudentId: {
        in: memberships.map(
          membership => membership.studentId,
        ),
      },
    },

    select: {
      id: true,
      universityStudentId: true,
    },
  });

  const membershipByStudent = new Map(
    memberships.map(membership => [
      membership.studentId,
      membership,
    ]),
  );

  const notifications = accounts.flatMap(account => {
    if (!account.universityStudentId) {
      return [];
    }

    const membership = membershipByStudent.get(
      account.universityStudentId,
    );

    if (!membership) {
      return [];
    }

    return [{
  context: 'PERSONAL' as const,
  recipientAccountId: account.id,

      category: 'MEMBERSHIP' as const,

      kind: 'MEMBERSHIP_CLUB_ARCHIVED',

      transitionId: [
        clubId,
        occurredAt.toISOString(),
      ].join(':'),

      title: 'Your club has been archived',

      body:
        `${club.name} has been archived. Membership registration is unavailable. You can review your existing membership record in your membership history.`,

      targetReference:
        `membership:${membership.id}`,

      occurredAt,
    }];
  });

  await persistIndividualNotifications(
    tx,
    notifications,
  );
}

export type MembershipExpiryReminderMilestone =
  | 'SEVEN_DAYS'
  | 'TWENTY_FOUR_HOURS'
  | 'EXPIRED';

/**
 * Persists an eligible membership expiry reminder.
 *
 * The caller must revalidate membership coverage,
 * renewal status and timing under membership locks
 * before invoking this function.
 */
export async function notifyMembershipExpiryReminder(
  tx: Prisma.TransactionClient,
  membership: Membership,
  milestone: MembershipExpiryReminderMilestone,
  occurredAt: Date,
  renewalAvailable = false,
): Promise<void> {
  const context =
    await resolveMembershipNotificationContext(
      tx,
      membership.studentId,
      membership.clubId,
    );

  if (!context) {
    return;
  }

  const leadTimeMs =
    milestone === 'SEVEN_DAYS'
      ? 7 * REMINDER_DAY_MS
      : milestone === 'TWENTY_FOUR_HOURS'
        ? REMINDER_DAY_MS
        : 0;

  const scheduledFor = getReminderScheduledTime(
    membership.expiresAt,
    leadTimeMs,
  );

  const transitionId = buildReminderOccurrenceId({
    sourceType: 'MEMBERSHIP',
    sourceId: membership.id,
    milestone,
    scheduledFor,
  });

  let kind: string;
  let title: string;
  let body: string;

  switch (milestone) {
    case 'SEVEN_DAYS':
      kind = 'MEMBERSHIP_EXPIRING_7_DAYS';

      title = 'Membership expiring soon';

      body =
        `Your membership in ${context.clubName} ` +
        'is approaching its expiry date. ' +
        'Check your membership details for more information.';

      break;

    case 'TWENTY_FOUR_HOURS':
      kind = 'MEMBERSHIP_EXPIRING_24_HOURS';

      title = 'Membership expiry approaching';

      body =
        `Your membership in ${context.clubName} ` +
        'is due to expire within 24 hours.';

      break;

    case 'EXPIRED':
      kind = 'MEMBERSHIP_EXPIRED';

      if (renewalAvailable) {
        title =
          'Membership expired — renewal available';

        body =
          `Your membership in ${context.clubName} ` +
          'has expired. Registration is currently open, ' +
          'and you can renew through the club page.';
      } else {
        title = 'Membership expired';

        body =
          `Your membership in ${context.clubName} ` +
          'has expired. You can review your membership ' +
          'record in your membership history.';
      }

      break;
  }

  await persistNotification(tx, {
    context: 'PERSONAL',
    recipientAccountId: context.recipientAccountId,
    category: 'MEMBERSHIP',
    kind,
    transitionId,
    title,
    body,
    targetReference: `membership:${membership.id}`,
    occurredAt,
  });
}

/**
 * Notifies an eligible former member that membership
 * registration has become available.
 *
 * The caller must verify current registration availability,
 * academic eligibility, membership coverage and pending
 * applications under the appropriate membership locks.
 */
export async function notifyMembershipRenewalAvailable(
  tx: Prisma.TransactionClient,
  membership: Membership,
  opening: {
    sourceId: string;
    effectiveAt: Date;
  },
  occurredAt: Date,
): Promise<void> {
  const context =
    await resolveMembershipNotificationContext(
      tx,
      membership.studentId,
      membership.clubId,
    );

  if (!context) {
    return;
  }

  const transitionId = buildReminderOccurrenceId({
    sourceType: 'MEMBERSHIP_REGISTRATION',
    sourceId: opening.sourceId,
    milestone: 'RENEWAL_AVAILABLE',
    scheduledFor: opening.effectiveAt,
  });
  await persistNotification(tx, {
    context: 'PERSONAL',
    recipientAccountId:
      context.recipientAccountId,

    category: 'MEMBERSHIP',

    kind: 'MEMBERSHIP_RENEWAL_AVAILABLE',

    transitionId,

    title: 'Membership renewal available',

    body:
      `Membership registration for ${context.clubName} is now open. You can renew your membership through the club page.`,

    targetReference:
      `membership:${membership.id}`,

    occurredAt,
  });
}

export async function notifyMembershipRenewalClosing(
  tx: Prisma.TransactionClient,
  membership: Membership,
  window: {
    id: string;
    closesAt: Date;
  },
  occurredAt: Date,
): Promise<void> {
  const context =
    await resolveMembershipNotificationContext(
      tx,
      membership.studentId,
      membership.clubId,
    );

  if (!context) {
    return;
  }

  const scheduledFor = getReminderScheduledTime(
    window.closesAt,
    REMINDER_DAY_MS,
  );

  const transitionId = buildReminderOccurrenceId({
    sourceType: 'MEMBERSHIP_REGISTRATION',
    sourceId: window.id,
    milestone: 'RENEWAL_CLOSING',
    scheduledFor,
  });
  await persistNotification(tx, {
    context: 'PERSONAL',
    recipientAccountId: context.recipientAccountId,

    category: 'MEMBERSHIP',

    kind: 'MEMBERSHIP_RENEWAL_CLOSING',

    transitionId,

    title: 'Membership renewal closing soon',

    body:
      `Membership registration for ${context.clubName} ` +
      'is scheduled to close within 24 hours. ' +
      'You can renew your membership through the club page.',

    targetReference: `membership:${membership.id}`,

    occurredAt,
  });
}