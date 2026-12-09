export function eventNotificationEventTarget(
  eventId: string,
): string {
  return `event:${eventId}`;
}

export function eventNotificationRegistrationTarget(
  registrationId: string,
): string {
  return `event-registration:${registrationId}`;
}

export function eventNotificationWithdrawalTarget(
  withdrawalId: string,
): string {
  return `event-withdrawal:${withdrawalId}`;
}

export function eventNotificationRefundTarget(
  refundId: string,
): string {
  return `event-refund:${refundId}`;
}

export function eventNotificationRevisionTarget(
  revisionId: string,
): string {
  return `event-revision:${revisionId}`;
}

export function eventNotificationCancellationTarget(
  cancellationRequestId: string,
): string {
  return `event-cancellation:${cancellationRequestId}`;
}