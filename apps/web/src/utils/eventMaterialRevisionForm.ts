import type {
  ManagementEvent,
  EventDeliveryMode,
} from '../api/events.types.ts'

import type {
  EventMaterialRevisionInput,
  EventRevisionRecord,
} from '../api/eventRevisions.types.ts'

export type MaterialRevisionForm = {
  baseRevision: number
  startsAt: string
  endsAt: string
  deliveryMode: EventDeliveryMode
  location: string
  registrationDeadlineAt: string
  capacity: string
  issuesCertificate: boolean
  collaboratingClubIds: string[]
}

export function toLocalInput(
  value: string | null,
): string {
  if (!value) return ''

  const date = new Date(value)

  if (Number.isNaN(date.getTime())) {
    return ''
  }

  const parts = new Intl.DateTimeFormat(
    'en-GB',
    {
      timeZone: 'Asia/Hebron',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    },
  ).formatToParts(date)

  const get = (type: string) =>
    parts.find(part => part.type === type)?.value

  return `${get('year')}-${get('month')}-${get('day')}T${get('hour')}:${get('minute')}:${get('second')}`
}

export function toEventInstant(
  value: string,
): string | null {
  if (!value) return null

  const normalized =
    value.length === 16
      ? `${value}:00`
      : value

  const approximate =
    new Date(`${normalized}Z`).getTime()

  if (!Number.isFinite(approximate)) {
    throw new Error('Invalid event date or time.')
  }

  const candidates = [-120, -180]
    .map(offset =>
      new Date(
        approximate + offset * 60000,
      ).toISOString(),
    )
    .filter(
      candidate =>
        toLocalInput(candidate) === normalized,
    )

  if (candidates.length !== 1) {
    throw new Error(
      'This Palestine local time is invalid or ambiguous because of a daylight-saving transition. Choose another time.',
    )
  }

  return candidates[0]
}

export function createMaterialRevisionForm(
  event: ManagementEvent,
  revision?: EventRevisionRecord,
): MaterialRevisionForm {
  const source = revision?.snapshot ?? event

  return {
    baseRevision:
      revision?.baseRevision ?? event.revision,

    startsAt: toLocalInput(source.startsAt),

    endsAt: toLocalInput(source.endsAt),

    deliveryMode:
      source.deliveryMode ?? 'IN_PERSON',

    location: source.location ?? '',

    registrationDeadlineAt:
      toLocalInput(source.registrationDeadlineAt),

    capacity:
      source.capacity === null
        ? ''
        : String(source.capacity),

    issuesCertificate:
      source.issuesCertificate,

    collaboratingClubIds: revision
      ? [...revision.snapshot.collaboratingClubIds]
      : event.collaborators
          .filter(
            item =>
              item.status === 'ACCEPTED' &&
              item.acceptedRevision === event.revision,
          )
          .map(item => item.clubId),
  }
}

export function toMaterialRevisionInput(
  form: MaterialRevisionForm,
  event: ManagementEvent,
): EventMaterialRevisionInput {
  if (form.baseRevision !== event.revision) {
    throw new Error(
      'The published event revision has changed.',
    )
  }

  const startsAt = toEventInstant(form.startsAt)
  const endsAt = toEventInstant(form.endsAt)

  if (
    !startsAt ||
    new Date(startsAt).getTime() <= Date.now()
  ) {
    throw new Error(
      'The proposed start must be in the future.',
    )
  }

  if (
    endsAt &&
    new Date(endsAt) <= new Date(startsAt)
  ) {
    throw new Error(
      'The proposed end must follow the start.',
    )
  }

  const location = form.location.trim()

  if (!location || location.length > 255) {
    throw new Error(
      'Enter a valid location or online platform.',
    )
  }

  if (
    form.deliveryMode === 'ONLINE' &&
    !event.registrationOpen
  ) {
    throw new Error(
      'Online events must require registration.',
    )
  }

  const deadline = event.registrationOpen
    ? toEventInstant(form.registrationDeadlineAt)
    : null

  if (
    event.registrationOpen &&
    (
      !deadline ||
      new Date(deadline) >= new Date(startsAt)
    )
  ) {
    throw new Error(
      'Registration must close before the event starts.',
    )
  }

  const capacity =
    event.registrationOpen &&
    form.capacity.trim() !== ''
      ? Number(form.capacity)
      : null

  if (
    capacity !== null &&
    (
      !Number.isInteger(capacity) ||
      capacity < 1 ||
      capacity > 2147483647
    )
  ) {
    throw new Error(
      'Capacity must be a positive whole number.',
    )
  }

  const clubIds = [
    ...new Set(form.collaboratingClubIds),
  ].sort()

  if (
    clubIds.length > 100 ||
    clubIds.includes(event.clubId)
  ) {
    throw new Error(
      'Invalid collaborating club selection.',
    )
  }

  return {
    baseRevision: form.baseRevision,
    startsAt,
    endsAt,

    deliveryMode: form.deliveryMode,
    location,

    registrationDeadlineAt: deadline,
    capacity,

    issuesCertificate:
      event.registrationOpen &&
      form.issuesCertificate,

    collaboratingClubIds: clubIds,
  }
}