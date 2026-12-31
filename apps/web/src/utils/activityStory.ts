import type { StudentEventActivityItem } from '../api/studentEventActivity.types.ts'

import { EVENT_TIME_ZONE, formatEventDate, formatEventTime } from './eventDates.ts'
import { hasActivityEnded } from './studentActivityCalendar.ts'
import { activityEndReasonLabel } from './studentActivityPresentation.ts'

export type StoryIcon =
  | 'sign' | 'ticket' | 'star' | 'check' | 'award' | 'clock'
  | 'leave' | 'refused' | 'swap' | 'absent' | 'wallet'

export type StoryTone = 'sign' | 'good' | 'done' | 'gold' | 'next' | 'bad' | 'waiting'

export type StoryStep = {
  id: string
  icon: StoryIcon
  tone: StoryTone
  title: string
  at?: string | null
  note?: string | null
}

/** Where the payment stands, for an event that is still ahead. */
export type StoryPayment = 'none' | 'waiting' | 'checking' | 'failed'

export function formatStoryTime(value: string, now = new Date()): string {
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return ''
  const year = (day: Date) =>
    new Intl.DateTimeFormat('en-GB', { timeZone: EVENT_TIME_ZONE, year: 'numeric' }).format(day)
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: EVENT_TIME_ZONE,
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    ...(year(date) !== year(now) && { year: 'numeric' }),
  }).format(date)
}

const historyOrder = ['CREATED', 'CONVERTED', 'CONFIRMED', 'REVOKED', 'CANCELLED', 'EXPIRED']

function signUpSteps({ history }: StudentEventActivityItem): StoryStep[] {
  const sorted = [...history].sort((a, b) =>
    Date.parse(a.occurredAt) - Date.parse(b.occurredAt) ||
    historyOrder.indexOf(a.kind) - historyOrder.indexOf(b.kind))
  let signedUp = false

  return sorted.flatMap((entry, i): StoryStep[] => {
    const organizer = entry.participationType === 'ORGANIZER'
    const step = { id: `history-${i}`, at: entry.occurredAt }
    const reason = activityEndReasonLabel(entry.endReason)

    switch (entry.kind) {
      case 'CREATED': {
        const title = organizer
          ? 'You joined as an organizer'
          : signedUp ? 'You signed up again' : 'You signed up'
        signedUp = true
        return [{ ...step, icon: organizer ? 'star' : 'sign', tone: organizer ? 'good' : 'sign', title }]
      }
      case 'CONFIRMED':
        // Organizers have their place as soon as they join.
        return organizer && sorted.some(other => other.kind === 'CREATED' && other.generation === entry.generation)
          ? []
          : [{ ...step, icon: 'ticket', tone: 'good', title: 'Your place was confirmed' }]
      case 'CONVERTED':
        return [{
          ...step, icon: 'swap', tone: 'good',
          title: organizer ? 'You became an organizer' : 'You became an attendee',
        }]
      case 'REVOKED':
        return [{ ...step, icon: 'leave', tone: 'bad', title: 'You stopped being an organizer', note: reason }]
      case 'EXPIRED':
        return [{ ...step, icon: 'clock', tone: 'bad', title: 'Your sign-up ran out', note: reason }]
      case 'CANCELLED':
        return entry.endReason === 'STUDENT_CANCELLED' || entry.endReason === 'VOLUNTARY_WITHDRAWAL'
          ? [{ ...step, icon: 'leave', tone: 'bad', title: 'You left' }]
          : [{ ...step, icon: 'leave', tone: 'bad', title: 'Your place was cancelled', note: reason }]
    }
  })
}

function leavingSteps({ withdrawals, history }: StudentEventActivityItem): StoryStep[] {
  return withdrawals.flatMap((request, i): StoryStep[] => {
    const changed = request.kind === 'MATERIAL_CHANGE'
    const steps: StoryStep[] = [{
      id: `leave-${i}`, icon: 'leave', tone: 'waiting', at: request.requestedAt,
      title: changed ? 'You asked to leave after the plan changed' : 'You asked to leave',
      note: request.status === 'EXPIRED'
        ? 'The request ran out.'
        : request.status === 'SUPERSEDED' ? 'A newer request replaced this one.' : null,
    }]
    if (request.decidedAt && request.status === 'DECLINED') {
      steps.push({
        id: `leave-${i}-answer`, icon: 'refused', tone: 'bad', at: request.decidedAt,
        title: 'The club kept your place',
      })
    } else if (request.decidedAt && !changed && (request.status === 'APPROVED' || request.status === 'COMPLETED')) {
      steps.push({
        id: `leave-${i}-answer`, icon: 'check', tone: 'good', at: request.decidedAt,
        title: 'The club said yes',
      })
    }
    if (request.status === 'APPROVED') {
      steps.push({ id: `leave-${i}-refund`, icon: 'wallet', tone: 'next', title: 'Then your refund' })
    }
    const alreadyLeft = history.some(entry =>
      entry.kind === 'CANCELLED' && entry.generation === request.generation)
    if (request.completedAt && !alreadyLeft) {
      steps.push({
        id: `leave-${i}-done`, icon: 'leave', tone: 'bad', at: request.completedAt, title: 'You left',
      })
    }
    return steps
  })
}

function recordSteps(item: StudentEventActivityItem): StoryStep[] {
  const { event, attendance, certificate } = item
  const steps: StoryStep[] = []
  const next = (title: string, note?: string): StoryStep =>
    ({ id: 'certificate', icon: 'award', tone: 'next', title, note })

  if (attendance.state === 'PRESENT') {
    steps.push(attendance.finalized
      ? { id: 'attendance', icon: 'check', tone: 'done', title: 'You were there', at: attendance.markedAt }
      : {
        id: 'attendance', icon: 'check', tone: 'waiting', title: 'You were marked present', at: attendance.markedAt,
        note: 'The club still has to close the attendance list.',
      })
  } else if (attendance.state === 'ABSENT') {
    steps.push({
      id: 'attendance', icon: 'absent', tone: 'bad', title: 'You were marked absent', at: attendance.markedAt,
      note: event.issuesCertificate && !certificate ? 'So there is no certificate for this one.' : null,
    })
  } else if (hasActivityEnded(item)) {
    steps.push(attendance.state === 'NOT_RECORDED'
      ? { id: 'attendance', icon: 'clock', tone: 'next', title: 'Attendance is not recorded yet' }
      : {
        id: 'attendance', icon: 'star', tone: 'done', title: 'The event took place',
        at: event.effectiveEndAt ?? event.endsAt ?? event.startsAt,
        note: attendance.state === 'INELIGIBLE' && event.issuesCertificate && !certificate
          ? 'This place does not come with a certificate.' : null,
      })
  }

  if (certificate) {
    steps.push({
      id: 'certificate', icon: 'award', tone: 'gold', title: 'You earned the certificate', at: certificate.issuedAt,
    })
  } else if (event.issuesCertificate && steps.length > 0) {
    if (attendance.state === 'PRESENT' && attendance.finalized) {
      steps.push(next('Your certificate comes next', 'The club has not issued it yet.'))
    } else if (attendance.state === 'PRESENT' || attendance.state === 'NOT_RECORDED') {
      steps.push(next('Then your certificate'))
    }
  }
  return steps
}

function paymentSteps(payment: StoryPayment): StoryStep[] {
  if (payment === 'none') return []
  const wallet = { id: 'payment', icon: 'wallet' } as const
  const place = { id: 'place', icon: 'ticket', tone: 'next' } as const
  if (payment === 'failed') {
    return [
      { ...wallet, tone: 'bad', title: 'Your payment did not go through' },
      { ...place, title: 'Pay to get your place' },
    ]
  }
  return [
    { ...wallet, tone: 'waiting', title: payment === 'checking' ? 'Your payment is being confirmed' : 'Waiting for your payment' },
    { ...place, title: 'Then your place is confirmed' },
  ]
}

/** Everything that happened between the student and one event, in order. */
export function activityStory(item: StudentEventActivityItem, payment: StoryPayment = 'none'): StoryStep[] {
  const steps = [...signUpSteps(item), ...leavingSteps(item)]
  // Array.sort keeps the given order for steps that share a moment.
  const happened = steps.filter(step => step.at)
    .sort((a, b) => Date.parse(a.at!) - Date.parse(b.at!))
  const ahead = steps.filter(step => !step.at)
  return [...happened, ...ahead, ...recordSteps(item), ...paymentSteps(payment)]
}

export type ActivityChange = { label: string; before: string; after: string }

/** What the club changed after the student signed up. */
export function changesSinceSignUp({ event, registration, historicalEvents }: StudentEventActivityItem): ActivityChange[] {
  const first = historicalEvents
    .filter(version => version.revision === registration.registeredRevision && version.revision < event.revision)
    .at(0)
  if (!first) return []

  const when = (moment: string | null, day: string | null) =>
    !moment && !day ? 'Not set'
      : formatEventDate({ startsAt: moment, startDate: day }) +
        (moment ? ', ' + formatEventTime({ startsAt: moment, startDate: null }) : '')
  const starts = [when(first.startsAt, first.startDate), when(event.startsAt, event.startDate)]
  const ends = [when(first.endsAt, first.endDate), when(event.endsAt, event.endDate)]

  return [
    { label: 'Name', before: first.title, after: event.title },
    { label: 'Starts', before: starts[0], after: starts[1] },
    { label: 'Ends', before: ends[0], after: ends[1] },
  ].filter(change => change.before !== change.after)
}
