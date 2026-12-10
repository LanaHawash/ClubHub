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

export function parseEventNotificationTarget(
  reference: string | null,
): EventNotificationTarget | null {
  if (!reference) {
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
    !uuidPattern.test(id)
  ) {
    return null
  }

  return {
    kind,
    id,
  }
}