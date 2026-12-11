import type {
  PublicEvent,
} from '../api/events.types.ts'

export const EVENT_CATEGORIES = [
  'COMPETITION',
  'PERFORMANCE',
  'TALK',
  'WORKSHOP',
  'SOCIAL',
  'SEMINAR',
  'CAMPAIGN',
  'CONFERENCE',
  'VOLUNTEERING',
  'OTHER',
] as const

export const EVENT_CATEGORY_LABELS: Record<
  string,
  string
> = {
  COMPETITION: 'Competition',
  PERFORMANCE: 'Performance',
  TALK: 'Talk',
  WORKSHOP: 'Workshop',
  SOCIAL: 'Social',
  SEMINAR: 'Seminar',
  CAMPAIGN: 'Campaign',
  CONFERENCE: 'Conference',
  VOLUNTEERING: 'Volunteering',
  OTHER: 'Other',
}

export const EVENT_CATEGORY_TONES: Record<
  string,
  string
> = {
  WORKSHOP: 'bg-mint text-[#16342a]',
  COMPETITION: 'bg-butter text-ink',
  TALK: 'bg-lilac text-plum',
  SOCIAL: 'bg-rose-soft text-[#6e1630]',
  PERFORMANCE: 'bg-ink text-paper',

  SEMINAR: 'bg-lilac text-plum',
  CAMPAIGN: 'bg-rose-soft text-[#6e1630]',
  CONFERENCE: 'bg-butter text-ink',
  VOLUNTEERING: 'bg-mint text-[#16342a]',
  OTHER: 'bg-paper-2 text-ink',
}

export function eventCategoryLabel(
  category: string,
): string {
  return (
    EVENT_CATEGORY_LABELS[
      category.toUpperCase()
    ] ?? 'Other'
  )
}

export function eventCategoryTone(
  category: string,
): string {
  return (
    EVENT_CATEGORY_TONES[
      category.toUpperCase()
    ] ?? EVENT_CATEGORY_TONES.OTHER
  )
}

export function eventOrganizers(
  event: PublicEvent,
) {
  return Array.from(
    new Map(
      [
        event.club,
        ...event.collaborators,
      ].map(club => [
        club.id,
        club,
      ]),
    ).values(),
  )
}

export function organiserNames(
  event: PublicEvent,
): string {
  return eventOrganizers(event)
    .map(club => club.name)
    .join(' × ')
}

export function formatEventFee(
  amount: string,
): string {
  const value = Number(amount)

  if (
    !Number.isFinite(value) ||
    value < 0
  ) {
    return '—'
  }

  if (value === 0) {
    return 'Free'
  }

  return `₪${value.toLocaleString('en-GB', {
    maximumFractionDigits: 2,
  })}`
}

export function eventFeeLabel(
  event: PublicEvent,
): string {
  if (
    !event.registrationOpen ||
    event.isFree
  ) {
    return 'Free'
  }

  const member =
    formatEventFee(event.memberFee)

  const nonMember =
    formatEventFee(event.nonMemberFee)

  if (
    event.eligibility === 'CLUB_MEMBERS'
  ) {
    return member
  }

  if (
    Number(event.memberFee) ===
    Number(event.nonMemberFee)
  ) {
    return member
  }

  return `${member} / ${nonMember}`
}

export function eventCapacityLabel(
  event: Pick<
    PublicEvent,
    | 'registrationOpen'
    | 'registrationState'
    | 'capacity'
    | 'remainingSeats'
    | 'frozen'
  >,
): string {
  if (
    !event.registrationOpen ||
    event.registrationState === 'NOT_REQUIRED'
  ) {
    return 'No registration required'
  }

  switch (event.registrationState) {
    case 'CLOSED':
      return 'Registration closed'

    case 'UNAVAILABLE':
      return 'Registration unavailable'

    case 'FROZEN':
      return 'Registration temporarily paused'

    case 'FULL':
      return 'Fully booked'
  }

  if (event.frozen) {
    return 'Registration temporarily paused'
  }

  if (event.capacity === null) {
    return 'Unlimited seats'
  }

  if (event.remainingSeats === null) {
    return 'Seat availability unavailable'
  }

  if (event.remainingSeats <= 0) {
    return 'Fully booked'
  }

  return `${event.remainingSeats} of ${event.capacity} seats left`
}

export function eventEligibilityLabel(
  event: PublicEvent,
): string {
  const academics = [
    ...event.eligibleFaculties.map(
      faculty => faculty.name,
    ),

    ...event.eligibleMajors.map(
      major => major.name,
    ),
  ]

  const membersOnly =
    event.eligibility === 'CLUB_MEMBERS'

  if (membersOnly && academics.length) {
    return (
      'Participating club members · ' +
      academics.join(' or ')
    )
  }

  if (membersOnly) {
    return 'Participating club members only'
  }

  if (academics.length) {
    return academics.join(' or ')
  }

  return 'All students'
}