import { isEffectiveReminderDue, isUpcomingReminderDue, getReminderScheduledTime, REMINDER_DAY_MS } from './reminder-timing';

export function resolveBoardTermReminders(input: {
  now: Date;
  activationWatermark: Date;
  startAt: Date;
  endAt: Date | null;
  endedAt: Date | null;
}): Array<{ milestone: 'STARTED' | 'ENDING_7_DAYS' | 'ENDED'; scheduledFor: Date }> {
  const { now, activationWatermark, startAt, endAt, endedAt } = input;
  const effectiveEnd = endedAt && (!endAt || endedAt < endAt) ? endedAt : endAt;
  if (effectiveEnd && now >= effectiveEnd) {
    return isEffectiveReminderDue({ now, activationWatermark, effectiveAt: effectiveEnd })
      ? [{ milestone: 'ENDED', scheduledFor: effectiveEnd }] : [];
  }
  if (now < startAt || endedAt) return [];
  const reminders: ReturnType<typeof resolveBoardTermReminders> = [];
  if (isEffectiveReminderDue({ now, activationWatermark, effectiveAt: startAt })) {
    reminders.push({ milestone: 'STARTED', scheduledFor: startAt });
  }
  if (endAt && isUpcomingReminderDue({ now, activationWatermark, deadline: endAt, leadTimeMs: 7 * REMINDER_DAY_MS })) {
    reminders.push({ milestone: 'ENDING_7_DAYS', scheduledFor: getReminderScheduledTime(endAt, 7 * REMINDER_DAY_MS) });
  }
  return reminders;
}
