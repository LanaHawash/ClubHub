export const REMINDER_HOUR_MS = 60 * 60 * 1000;

export const REMINDER_DAY_MS = 24 * REMINDER_HOUR_MS;

export interface UpcomingReminderWindow {
  now: Date;
  activationWatermark: Date;
  deadline: Date;
  leadTimeMs: number;
}

export interface EffectiveReminderWindow {
  now: Date;
  activationWatermark: Date;
  effectiveAt: Date;
}

export interface ReminderOccurrence {
  sourceType: string;
  sourceId: string;
  milestone: string;
  scheduledFor: Date;
}

function assertValidDate(
  value: Date,
  name: string,
): void {
  if (!Number.isFinite(value.getTime())) {
    throw new Error(`Invalid reminder date: ${name}`);
  }
}

export function getReminderScheduledTime(
  deadline: Date,
  leadTimeMs: number,
): Date {
  assertValidDate(deadline, 'deadline');

  if (
    !Number.isSafeInteger(leadTimeMs) ||
    leadTimeMs < 0
  ) {
    throw new Error('Invalid reminder lead time.');
  }

  const scheduledFor = new Date(
    deadline.getTime() - leadTimeMs,
  );

  assertValidDate(scheduledFor, 'scheduledFor');

  return scheduledFor;
}

export function isUpcomingReminderDue(
  input: UpcomingReminderWindow,
): boolean {
  assertValidDate(input.now, 'now');

  assertValidDate(
    input.activationWatermark,
    'activationWatermark',
  );

  const scheduledFor = getReminderScheduledTime(
    input.deadline,
    input.leadTimeMs,
  );

  return (
    scheduledFor.getTime() >=
      input.activationWatermark.getTime() &&
    input.now.getTime() >= scheduledFor.getTime() &&
    input.now.getTime() < input.deadline.getTime()
  );
}

export function isEffectiveReminderDue(
  input: EffectiveReminderWindow,
): boolean {
  assertValidDate(input.now, 'now');

  assertValidDate(
    input.activationWatermark,
    'activationWatermark',
  );

  assertValidDate(
    input.effectiveAt,
    'effectiveAt',
  );

  return (
    input.effectiveAt.getTime() >=
      input.activationWatermark.getTime() &&
    input.now.getTime() >=
      input.effectiveAt.getTime()
  );
}

export function buildReminderOccurrenceId(
  input: ReminderOccurrence,
): string {
  assertValidDate(
    input.scheduledFor,
    'scheduledFor',
  );

  if (
    !input.sourceType.trim() ||
    !input.sourceId.trim() ||
    !input.milestone.trim()
  ) {
    throw new Error(
      'Reminder occurrence identity is incomplete.',
    );
  }

  return JSON.stringify([
    'reminder:v1',
    input.sourceType,
    input.sourceId,
    input.milestone,
    input.scheduledFor.toISOString(),
  ]);
}