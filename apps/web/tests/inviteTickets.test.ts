import test from 'node:test'
import assert from 'node:assert/strict'

import type { ParticipantInvitationSummary } from '../src/api/eventParticipation.types.ts'
import type { EventRegistration } from '../src/api/eventRegistrations.types.ts'
import type { StudentEventActivityItem } from '../src/api/studentEventActivity.types.ts'
import { buildInviteTickets } from '../src/utils/inviteTickets.ts'

const now = new Date('2026-12-20T10:00:00.000Z')
const club = { id: 'club', name: 'Chess Club' }

const invite = (id: string, startsAt: string, extra = {}) => ({
  invitationId: 'invite-' + id,
  registrationId: id,
  kind: 'QR',
  ready: true,
  event: { title: id, club, startsAt, endsAt: null, startDate: null, endDate: null, location: 'Hall' },
  ...extra,
}) as unknown as ParticipantInvitationSummary

const registration = (id: string, status: string, startsAt: string, eventStatus = 'PUBLISHED') => ({
  id,
  status,
  event: { title: id, club, startsAt, endsAt: null, deliveryMode: 'IN_PERSON', status: eventStatus },
}) as unknown as EventRegistration

const attendance = (id: string, state: string) => ({
  registration: { id }, attendance: { state },
}) as unknown as StudentEventActivityItem

test('each invite is stamped by what became of it, newest first', () => {
  const tickets = buildInviteTickets(
    [
      invite('missed', '2026-12-01T08:00:00.000Z'),
      invite('next', '2027-01-29T08:00:00.000Z'),
      invite('attended', '2026-12-10T08:00:00.000Z'),
      invite('called-off', '2026-12-24T08:00:00.000Z'),
    ],
    [
      registration('next', 'CONFIRMED', '2027-01-29T08:00:00.000Z'),
      registration('called-off', 'CONFIRMED', '2026-12-24T08:00:00.000Z', 'CANCELLED'),
      registration('lapsed', 'EXPIRED', '2026-12-26T08:00:00.000Z'),
    ],
    [attendance('attended', 'PRESENT'), attendance('missed', 'ABSENT')],
    now,
  )

  assert.deepEqual(
    tickets.map(ticket => [ticket.title, ticket.stamp]),
    [
      ['next', null],
      ['lapsed', 'EXPIRED'],
      ['called-off', 'CANCELLED'],
      ['attended', 'USED'],
      ['missed', 'OVER'],
    ],
  )
  assert.equal(tickets.find(ticket => ticket.title === 'lapsed')?.invitationId, null)
})

test('tickets use the Hebron day and time', () => {
  const [ticket] = buildInviteTickets([invite('late', '2027-01-31T22:30:00.000Z')], [], [], now)
  assert.deepEqual(ticket.date, { day: '1', month: 'Feb' })
  assert.equal(ticket.time, '00:30')
  assert.equal(ticket.month, 2027 * 12 + 1)
})
