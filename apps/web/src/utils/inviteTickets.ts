import type { ParticipantInvitationSummary } from '../api/eventParticipation.types.ts'
import type { EventRegistration } from '../api/eventRegistrations.types.ts'
import type { StudentEventActivityItem } from '../api/studentEventActivity.types.ts'
import { EVENT_TIME_ZONE, formatEventTime, hasEventEnded } from './eventDates.ts'
import { getPaymentMonth } from './studentPaymentMonths.ts'

export type InviteStamp = 'USED' | 'OVER' | 'CANCELLED' | 'EXPIRED'

export type InviteTicket = {
  key: string
  invitationId: string | null
  title: string
  club: { id: string; name: string }
  kind: 'QR' | 'ONLINE'
  ready: boolean
  location: string | null
  time: string
  date: { day: string; month: string } | null
  /** The calendar month the ticket is filed under. */
  month: number | null
  startsAt: string | null
  stamp: InviteStamp | null
}

function stub(value: string | null): InviteTicket['date'] {
  if (!value || !Number.isFinite(Date.parse(value))) return null
  const part = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat('en-GB', { timeZone: EVENT_TIME_ZONE, ...options }).format(new Date(value))
  return { day: part({ day: 'numeric' }), month: part({ month: 'short' }) }
}

function timeOfDay(value: string | null) {
  if (!value || !Number.isFinite(Date.parse(value))) return ''
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: EVENT_TIME_ZONE, hour: '2-digit', minute: '2-digit',
  }).format(new Date(value))
}

/** Every invite as a ticket: the live ones, and what became of the others. Newest first. */
export function buildInviteTickets(
  invitations: ParticipantInvitationSummary[],
  registrations: EventRegistration[],
  activity: StudentEventActivityItem[],
  now = new Date(),
): InviteTicket[] {
  const attended = new Set(
    activity
      .filter(item => item.attendance.state === 'PRESENT')
      .map(item => item.registration.id),
  )
  const ended = new Map(
    registrations
      .filter(({ status, event }) =>
        status === 'CANCELLED' || status === 'EXPIRED' || event.status === 'CANCELLED')
      .map(registration => [registration.id, registration]),
  )
  const invited = new Map(invitations.map(item => [item.registrationId, item]))

  const tickets = invitations.map((item): InviteTicket => {
    const { event } = item
    const starts = event.startsAt ?? event.startDate
    const registration = ended.get(item.registrationId)
    return {
      key: item.invitationId,
      invitationId: item.invitationId,
      title: event.title,
      club: event.club,
      kind: item.kind,
      ready: item.ready,
      location: event.location,
      time: event.startsAt ? timeOfDay(event.startsAt) : formatEventTime(event),
      date: stub(starts),
      month: getPaymentMonth(starts),
      startsAt: starts,
      stamp: registration
        ? registration.status === 'EXPIRED' ? 'EXPIRED' : 'CANCELLED'
        : attended.has(item.registrationId)
          ? 'USED'
          : hasEventEnded(event, now) ? 'OVER' : null,
    }
  })

  for (const registration of ended.values()) {
    if (invited.has(registration.id)) continue
    const { event } = registration
    tickets.push({
      key: registration.id,
      invitationId: null,
      title: event.title,
      club: event.club,
      kind: event.deliveryMode === 'ONLINE' ? 'ONLINE' : 'QR',
      ready: false,
      location: null,
      time: timeOfDay(event.startsAt),
      date: stub(event.startsAt),
      month: getPaymentMonth(event.startsAt),
      startsAt: event.startsAt,
      stamp: registration.status === 'EXPIRED' ? 'EXPIRED' : 'CANCELLED',
    })
  }

  return tickets.sort((a, b) =>
    (Date.parse(b.startsAt ?? '') || Infinity) - (Date.parse(a.startsAt ?? '') || Infinity) || 0)
}
