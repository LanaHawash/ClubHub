import type {
  PublicEvent,
} from '../api/events.types'

import {
  eventFeeLabel,
  formatEventFee,
} from '../utils/eventPresentation'

import {
  useStudentEventQuote,
} from '../hooks/useStudentEventQuote'

type Props = {
  event: PublicEvent
  accessToken?: string | null
}

export default function EventPrice({
  event,
  accessToken = null,
}: Props) {
  const {
    quote,
    loading,
    error,
  } = useStudentEventQuote(
    accessToken,
    event.registrationOpen
      ? event.id
      : null,
  )

  let price = eventFeeLabel(event)
  let hint: string | null = null

  if (event.registrationOpen) {
    if (accessToken) {
      if (loading) {
        price = '—'
        hint = 'Checking your fee…'
      } else if (error || !quote) {
        price = '—'
        hint = 'Price unavailable'
      } else if (!quote.eligible) {
        price = '—'
        hint = 'Not eligible'
      } else if (quote.amount !== null) {
        price = formatEventFee(quote.amount)
      } else {
        price = '—'
        hint = 'Price unavailable'
      }
    } else if (
      !event.isFree &&
      event.eligibility === 'ALL_STUDENTS' &&
      Number(event.memberFee) !==
        Number(event.nonMemberFee)
    ) {
      hint = 'Member / Non-member'
    }
  }

  return (
    <div className="text-right">
      <p className="font-display text-3xl">
        {price}
      </p>

      {hint && (
        <p className="text-[11px] text-ink-2">
          {hint}
        </p>
      )}
    </div>
  )
}