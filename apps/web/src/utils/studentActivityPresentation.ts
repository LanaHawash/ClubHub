import type {
  EventRegistrationEndReason,
} from '../api/eventRegistrations.types.ts'

import type {
  EventRegistrationHistoryKind,
} from '../api/studentEventActivity.types.ts'
import type {
  EventWithdrawalKind,
  EventWithdrawalStatus,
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

const transitionLabels: Record<EventRegistrationHistoryKind, string> = {
  CREATED: 'Registration created',
  CONFIRMED: 'Registration confirmed',
  EXPIRED: 'Registration expired',
  CANCELLED: 'Registration cancelled',
  CONVERTED: 'Participation converted',
  REVOKED: 'Participation revoked',
}

export function activityEndReasonLabel(
  reason: EventRegistrationEndReason | null,
): string | null {
  return reason
    ? endReasonLabels[reason] ?? reason
    : null
}

export function activityTransitionLabel(
  kind: EventRegistrationHistoryKind,
): string {
  return transitionLabels[kind] ?? kind
}

export function formatActivityTimestamp(
  value: string,
): string {
  const date = new Date(value)

  if (!Number.isFinite(date.getTime())) {
    return 'Date unavailable'
  }

  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Hebron',
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date)
}


const withdrawalKindLabels: Record<EventWithdrawalKind, string> = {
  VOLUNTARY: 'Voluntary withdrawal',
  MATERIAL_CHANGE: 'Withdrawal following event changes',
}

const withdrawalStatusLabels: Record<EventWithdrawalStatus, string> = {
  REQUESTED: 'Awaiting decision',
  APPROVED: 'Approved',
  DECLINED: 'Declined',
  EXPIRED: 'Expired',
  COMPLETED: 'Completed',
  SUPERSEDED: 'Superseded',
}

export function activityWithdrawalKindLabel(
  kind: EventWithdrawalKind,
): string {
  return withdrawalKindLabels[kind] ?? kind
}

export function activityWithdrawalStatusLabel(
  status: EventWithdrawalStatus,
): string {
  return withdrawalStatusLabels[status] ?? status
}