import type {
  PublicEvent,
} from '../api/events.types'

import type {
  EventFeedData,
  EventType,
} from '../components/EventFeed'

import {
  eventCategoryLabel,
  organiserNames,
} from './eventPresentation'

export function toFeedEvent(
  event: PublicEvent,
): EventFeedData {
  return {
    publicEvent: event,

    id: event.id,
    title: event.title,

    type: eventCategoryLabel(
      event.category,
    ) as EventType,

    date:
      event.startDate?.slice(0, 10) ?? '',

    endDate:
      event.endDate?.slice(0, 10) ?? null,

    startTime: event.startTime,

    clubId: event.club.id,

    registrationOpen:
      event.registrationOpen,

    registrationDeadline:
      event.registrationDeadline,

    eligibility: event.eligibility,

    capacity: event.capacity,

    seatsLeft: event.remainingSeats,

    isFree: event.isFree,

    memberFee: event.memberFee,

    nonMemberFee: event.nonMemberFee,

    currency: event.currency,

    imageUrl: event.imageUrl,

    location:
      event.deliveryMode === 'ONLINE'
        ? `Online${event.location ? ` · ${event.location}` : ''}`
        : event.location ?? '',

    organizerName: organiserNames(event),

    description: event.description,

    sourceUrl: event.sourceUrl,
  }
}