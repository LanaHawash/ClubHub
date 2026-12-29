import type { PendingEventApproval, ReviewEvent } from '../api/eventApprovals.types'
import type { EventCancellationRequest } from '../api/eventCancellation.types'
import type { EventRevisionRecord, EventRevisionSnapshot, PendingEventRevisionDecision } from '../api/eventRevisions.types'
import type { EventApproval, ManagementEvent } from '../api/events.types'
import { amountText } from './clubAdminFormat'
import { EVENT_TIME_ZONE, formatEventDate, formatEventTime } from './eventDates'

type RequestBase = {
  /** Kind and server id, so a notification can point at the same request. */
  key: string
  eventId: string
  title: string
  clubName: string
  coHosts: string[]
  date: string | null
  sentAt: string | null
  /** The event as it stands now. Missing when it could not be loaded. */
  event: ManagementEvent | null
}

export type EventRequest = RequestBase & { kind: 'event'; approval: PendingEventApproval }
export type ChangeRequest = RequestBase & {
  kind: 'change'
  decision: PendingEventRevisionDecision
  revision: EventRevisionRecord | null
}
export type CancellationRequest = RequestBase & {
  kind: 'cancellation'
  request: EventCancellationRequest
  registered: number | null
}
export type StaffRequest = EventRequest | ChangeRequest | CancellationRequest
export type StaffRequestKind = StaffRequest['kind']

export const requestKinds: Record<StaffRequestKind, { label: string; plural: string; tone: string }> = {
  event: { label: 'New event', plural: 'New events', tone: 'bg-mint text-[#16342a]' },
  change: { label: 'Change', plural: 'Changes', tone: 'bg-lilac text-plum' },
  cancellation: { label: 'Cancellation', plural: 'Cancellations', tone: 'bg-rose-soft text-[#6e1630]' },
}

const TITLE = /^(?:(?:prof|dr|eng|mrs?|ms|miss)\.?\s+)+/i

/** "Dr. Salma Taha" is greeted as "Dr. Salma" and listed as "Salma Taha". */
export function staffName(name: string | undefined) {
  const full = name?.trim().replace(/\s+/g, ' ') ?? ''
  const title = full.match(TITLE)?.[0] ?? ''
  const plain = full.slice(title.length)
  const words = plain.split(' ').filter(Boolean)
  return {
    full: plain || 'Supervisor',
    greeting: words.length ? title + words[0] : 'Supervisor',
    initials: (words.length > 1 ? [words[0], words[words.length - 1]] : words)
      .map(word => Array.from(word)[0]).join('').toUpperCase() || 'S',
  }
}

const moment = new Intl.DateTimeFormat('en-GB', {
  timeZone: EVENT_TIME_ZONE,
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

export function momentText(value: string | null, missing = 'Not set') {
  if (!value) return missing
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? missing : moment.format(date).replace(' at ', ', ')
}

export function acceptedCoHosts(event: ReviewEvent) {
  return event.collaborators
    .filter(item => item.status === 'ACCEPTED' && item.acceptedRevision === event.revision)
    .map(item => item.club.name)
}

export function withCoHosts(request: Pick<RequestBase, 'clubName' | 'coHosts'>) {
  return request.coHosts.length
    ? `${request.clubName} with ${request.coHosts.join(' and ')}`
    : request.clubName
}

type Priced = Pick<EventRevisionSnapshot, 'isFree' | 'memberFee' | 'nonMemberFee' | 'eligibility'>

export function priceText(event: Priced) {
  if (event.isFree) return 'Free'
  const members = `${amountText(event.memberFee)} ILS for members`
  return event.eligibility === 'CLUB_MEMBERS'
    ? members
    : `${members}, ${amountText(event.nonMemberFee)} ILS for others`
}

type Plan = Pick<EventRevisionSnapshot,
  'startsAt' | 'endsAt' | 'deliveryMode' | 'location' | 'registrationOpen' |
  'registrationDeadlineAt' | 'capacity' | 'issuesCertificate'>

export function seatsText(plan: Pick<Plan, 'registrationOpen' | 'capacity'>) {
  return !plan.registrationOpen ? 'No registration needed' : String(plan.capacity ?? 'No limit')
}

export type PlanRow = { label: string; now: string; next: string; changed: boolean }

/** Every part of the plan, with what it is now and what the club asks for. */
export function planRows(
  event: ManagementEvent,
  snapshot: EventRevisionSnapshot,
  clubName: (id: string) => string,
): PlanRow[] {
  const row = (label: string, read: (plan: Plan) => string): PlanRow => {
    const now = read(event)
    const next = read(snapshot)
    return { label, now, next, changed: now !== next }
  }
  const names = (ids: string[]) => ids.map(clubName).sort().join(', ') || 'None'
  const partners = event.collaborators.filter(item => item.status === 'ACCEPTED').map(item => item.clubId)
  const online = event.deliveryMode === 'ONLINE' && snapshot.deliveryMode === 'ONLINE'
  const hosts = {
    label: 'Co-hosting clubs',
    now: names(partners),
    next: names(snapshot.collaboratingClubIds),
    changed: [...partners].sort().join() !== [...snapshot.collaboratingClubIds].sort().join(),
  }
  const price = priceText(snapshot)
  return [
    row('Starts', plan => momentText(plan.startsAt)),
    row('Ends', plan => momentText(plan.endsAt)),
    row(online ? 'Platform' : 'Place', plan => plan.location || 'Not set'),
    row('How it happens', plan => (plan.deliveryMode === 'ONLINE' ? 'Online' : 'In person')),
    row('Seats', seatsText),
    row('Registration closes', plan =>
      plan.registrationOpen ? momentText(plan.registrationDeadlineAt) : 'No registration'),
    row('Certificates', plan => (plan.issuesCertificate ? 'Yes' : 'No')),
    hosts,
    { label: 'Price', now: priceText(event), next: price, changed: priceText(event) !== price },
  ]
}

export function listText(words: string[]) {
  return words.length < 2
    ? words.join('')
    : `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`
}

/** The one line under a request that says what is being decided. */
export function requestLine(request: StaffRequest): string {
  if (request.kind === 'event') {
    const event = request.approval.event
    const place = event.deliveryMode === 'ONLINE'
      ? event.location ? `online on ${event.location}` : 'online'
      : event.location || 'place not set'
    return `${formatEventDate(event)}, ${formatEventTime(event)}, ${place}`
  }
  if (request.kind === 'change') {
    if (!request.event || !request.revision) return 'The club wants to change the plan'
    const changed = planRows(request.event, request.revision.snapshot, id => id)
      .filter(item => item.changed)
      .map((item, index) => (index ? item.label.toLowerCase() : item.label))
    return changed.length ? `${listText(changed)} would change` : 'The club sent the plan again'
  }
  if (request.request.kind === 'RECOMMENDATION' && request.request.status === 'DECLINED') {
    return 'Recommended, but the organizing club said no'
  }
  if (request.registered === null) return 'Cancelling was asked for'
  return request.registered === 1
    ? '1 student is registered'
    : `${request.registered} students are registered`
}

export type Answer = { id: string; text: string; tone: string }

const ANSWER_TONES = {
  yes: 'bg-mint text-[#16342a]',
  no: 'bg-rose-soft text-[#6e1630]',
  waiting: 'bg-paper-2 text-ink-2',
}

function answer(id: string, name: string, status: string): Answer {
  switch (status) {
    case 'APPROVED': return { id, text: `${name} approved`, tone: ANSWER_TONES.yes }
    case 'ACCEPTED': return { id, text: `${name} agreed`, tone: ANSWER_TONES.yes }
    case 'REJECTED': return { id, text: `${name} sent it back`, tone: ANSWER_TONES.no }
    case 'DECLINED': return { id, text: `${name} said no`, tone: ANSWER_TONES.no }
    case 'SUPERSEDED': return { id, text: `${name} is no longer asked`, tone: ANSWER_TONES.waiting }
    default: return { id, text: `${name} has not answered yet`, tone: ANSWER_TONES.waiting }
  }
}

export function reviewerName(approval: EventApproval) {
  return approval.reviewerType === 'DEANSHIP'
    ? 'Deanship'
    : approval.reviewerDisplayName || approval.supervisor?.fullName || 'Supervisor'
}

/** What each club and reviewer said about a change. */
export function changeAnswers(
  revision: EventRevisionRecord | null,
  event: ManagementEvent | null,
  clubName: (id: string) => string,
  shows: (approval: EventRevisionRecord['approvals'][number]) => boolean = () => true,
): Answer[] {
  const known = new Map(event?.currentApprovals
    .map(item => [item.supervisorId, reviewerName(item)]))
  return [
    ...(revision?.collaborators ?? [])
      .map(item => answer(item.id, clubName(item.clubId), item.status)),
    ...(revision?.approvals ?? [])
      .filter(shows)
      .map(item => answer(
        item.id,
        item.reviewerType === 'DEANSHIP'
          ? 'Deanship'
          : known.get(item.supervisorId) ?? `Supervisor of ${listText(item.coveredClubIds.map(clubName))}`,
        item.status,
      )),
  ]
}

/** Everyone except the signed-in person who has a say in this request. */
export function otherAnswers(
  request: StaffRequest,
  accountId: string,
  isDeanship: boolean,
  clubName: (id: string) => string,
): Answer[] {
  if (request.kind === 'event') {
    const { approval, event } = request
    // Never show answers that belong to an older version of the proposal.
    if (!event || event.revision !== approval.expectedRevision ||
      event.approvalRound !== approval.expectedRound) return []
    return event.currentApprovals
      .filter(item => item.id !== approval.approvalId)
      .map(item => answer(item.id, reviewerName(item), item.status))
  }
  if (request.kind === 'change') {
    return changeAnswers(request.revision, request.event, clubName, item => isDeanship
      ? item.reviewerType !== 'DEANSHIP'
      : item.reviewerType !== 'SUPERVISOR' || item.reviewerAccountId !== accountId)
  }
  return []
}

export function blockerMessage(blocker: string, item: PendingEventApproval) {
  const [code, clubId] = blocker.split(':')
  const clubName = item.event.club.id === clubId
    ? item.event.club.name
    : item.event.collaborators.find(c => c.club.id === clubId)?.club.name ?? 'One of the clubs'
  switch (code) {
    case 'REVIEWER_ASSIGNMENTS_CHANGED':
      return 'The people who approve this event changed after it was sent. The club has to send it again first.'
    case 'SUPERVISOR_REQUIRED':
      return `${clubName} needs an active supervisor first.`
    case 'CLUB_ARCHIVED':
      return `${clubName} is no longer active.`
    case 'COLLABORATION_CONSENT_INCOMPLETE':
      return 'A co-hosting club has not agreed yet.'
    case 'EVENT_START_PASSED_OR_MISSING':
      return 'The start date has passed or is missing. The club has to correct it.'
    case 'REGISTRATION_DEADLINE_PASSED_OR_MISSING':
      return 'The date registration closes has passed or is missing. The club has to correct it.'
    case 'PARTICIPATING_CLUB_NOT_FOUND':
      return 'One of the clubs is no longer available.'
    default:
      return 'The club has to complete the event details first.'
  }
}
