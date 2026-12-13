import type {
  EventNotificationTarget,
  EventNotificationTargetKind,
} from '../api/eventParticipation.types.ts'

const allowedKinds =
  new Set<EventNotificationTargetKind>([
    'event',
    'event-registration',
    'event-withdrawal',
    'event-refund',
    'event-revision',
    'event-cancellation',
  ])

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function isNotificationUuid(
  value: unknown,
): value is string {
  return (
    typeof value === 'string' &&
    uuidPattern.test(value)
  )
}

export function parseEventNotificationTarget(
  reference: unknown,
): EventNotificationTarget | null {
  if (
    typeof reference !== 'string' ||
    !reference
  ) {
    return null
  }

  const parts = reference.split(':')

  if (parts.length !== 2) {
    return null
  }

  const [rawKind, id] = parts

  const kind =
    rawKind as EventNotificationTargetKind

  if (
    !allowedKinds.has(kind) ||
    !isNotificationUuid(id)
  ) {
    return null
  }

  return {
    kind,
    id,
  }
}