import type { EventNotification } from '../api/eventParticipation.types.ts';

import { isNotificationUuid } from './eventNotificationTarget.ts';
export type PersonalNotificationDestination =
  | { kind: 'nominations' }
  | { kind: 'payments' }
  | { kind: 'profile' }
  | { kind: 'club'; clubId: string }

export function resolvePersonalNotificationTarget(
  notification: EventNotification,
): PersonalNotificationDestination | null {
  if (notification.eventId !== null) {
    return null
  }

  if (typeof notification.targetReference !== 'string') {
    return null
  }

  const parts = notification.targetReference.split(':')

  if (parts.length !== 2) {
    return null
  }

  const [kind, id] = parts

  if (!isNotificationUuid(id)) {
    return null
  }

  switch (kind) {
    case 'board-nomination':
      return { kind: 'nominations' }

    case 'membership-application':
      return { kind: 'payments' }

    case 'board-appointment':
      return { kind: 'profile' }

    case 'club':
      return {
        kind: 'club',
        clubId: id,
      }

    default:
      return null
  }
}