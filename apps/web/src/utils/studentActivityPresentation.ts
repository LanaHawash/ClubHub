import type {
  EventRegistrationEndReason,
} from '../api/eventRegistrations.types.ts'

const endReasonLabels: Record<EventRegistrationEndReason, string> = {
  PAYMENT_DEADLINE_EXPIRED: 'Payment deadline expired',
  STUDENT_CANCELLED: 'Cancelled by student',
  CAPACITY_FILLED: 'Event capacity filled',
  EVENT_CANCELLED: 'Event cancelled',
  ORGANIZER_REVOKED: 'Organizer participation revoked',
  VOLUNTARY_WITHDRAWAL: 'Voluntary withdrawal',
  MATERIAL_CHANGE_WITHDRAWAL: 'Withdrawal following event changes',
}

export function activityEndReasonLabel(
  reason: EventRegistrationEndReason | null,
): string | null {
  return reason
    ? endReasonLabels[reason] ?? reason
    : null
}
