import { useState } from 'react'

import {
  useEventPaymentStatus,
} from '../hooks/useEventPaymentStatus'

import {
  studentEventStatusLabel,
  studentEventStatusTone,
  eventEndReasonLabel,
  formatStudentEventDate,
} from '../utils/studentEventPresentation'

import {
  formatEventFee,
} from '../utils/eventPresentation'

import {
  Btn,
} from './PaymentUI'

import EventPaymentPanel
  from './EventPaymentPanel'

import EventWithdrawalActions
  from './EventWithdrawalActions'

type Props = {
  accessToken: string

  registrationId: string

  onChanged: () => void
  initialPaymentOpen?: boolean
}

export default function StudentEventRegistrationDetails({
  accessToken,
  registrationId,
  onChanged,
  initialPaymentOpen = false,
}: Props) {
  const paymentResource = useEventPaymentStatus(
  accessToken,
  registrationId,
)

const {
  registration,
  history,
  loading,
  error,
  refresh,
} = paymentResource

 const [paymentOpen, setPaymentOpen] =
  useState(initialPaymentOpen)

  function refreshAll() {
    refresh()

    onChanged()
  }

  if (loading) {
    return (
      <p
        role="status"
        className="p-4 text-sm text-ink-2"
      >
        Checking registration details…
      </p>
    )
  }

  if (error || !registration || !history) {
    return (
      <div className="space-y-3 p-4">

        <p
          role="alert"
          className="text-sm"
        >
          {error ??
            'Registration information is unavailable.'}
        </p>

        <Btn
          type="button"
          onClick={refreshAll}
        >
          Try again
        </Btn>

      </div>
    )
  }

  const endReason = eventEndReasonLabel(
    registration.endReason,
  )

  const hasPayments =
    history.payments.length > 0

  const showPayment =
    hasPayments ||
    registration.status === 'PENDING_PAYMENT' ||
    registration.paymentStatus === 'PAID' ||
    registration.paymentStatus === 'REFUNDED'

  return (
    <div className="space-y-4 border-t border-ink/10 pt-4">

      <span
        className={`inline-flex rounded-full px-3 py-1 text-xs font-semibold ${studentEventStatusTone(registration)}`}
      >
        {studentEventStatusLabel(registration)}
      </span>

<dl className="grid grid-cols-1 gap-3 break-words text-sm sm:grid-cols-2">
        <div>
          <dt className="text-ink-2">
            Participation
          </dt>

          <dd className="font-semibold">
            {registration.participationType ===
              'ORGANIZER'
              ? 'Organizer'
              : 'Attendee'}
          </dd>
        </div>

        <div>
          <dt className="text-ink-2">
            Registration fee
          </dt>

          <dd className="font-semibold">
            {formatEventFee(
              registration.amountDue,
            )}
          </dd>
        </div>

        <div>
          <dt className="text-ink-2">
            Registered on
          </dt>

          <dd>
            {formatStudentEventDate(
              registration.registeredAt,
            )}
          </dd>
        </div>

        <div>
          <dt className="text-ink-2">
            Registration generation
          </dt>

          <dd>
            {registration.generation}
          </dd>
        </div>

      </dl>

      {registration.participationType ===
        'ORGANIZER' && (
          <p className="rounded-xl bg-mint/40 p-3 text-sm">
            Organizer participation is free
            and does not consume an attendee seat.
          </p>
        )}

      {registration.status ===
        'PENDING_PAYMENT' && (
          <p className="rounded-xl bg-butter/40 p-3 text-sm">
            Your seat is not guaranteed
            until payment is confirmed.
          </p>
        )}

      {endReason && (
        <p className="rounded-xl bg-paper-2 p-3 text-sm">
          {endReason}
        </p>
      )}

      {registration.event.status ===
        'CANCELLED' && (
          <p className="rounded-xl bg-rose-soft p-3 text-sm">
            This event has been cancelled.
            Review any applicable refund information.
          </p>
        )}

      {showPayment && (
        <div className="space-y-3">

          <Btn
            type="button"
            aria-expanded={paymentOpen}
            onClick={() =>
              setPaymentOpen(current => !current)
            }
          >
            {paymentOpen
              ? 'Hide payment details'
              : registration.status ===
                  'PENDING_PAYMENT'
                ? 'Continue payment'
                : 'Payment and refund history'}
          </Btn>

          {paymentOpen && (
           <EventPaymentPanel
  accessToken={accessToken}
  registrationId={registration.id}
  generation={registration.generation}
  eventTitle={registration.event.title}
  clubName={registration.event.club.name}
  onRegistrationChanged={refreshAll}
  resource={paymentResource}
/>
          )}

        </div>
      )}

      <EventWithdrawalActions
        key={`${registration.id}:${registration.generation}`}
        accessToken={accessToken}
        registration={registration}
        onChanged={refreshAll}
      />

      <Btn
        type="button"
        v="ghost"
        size="sm"
        onClick={refreshAll}
      >
        Refresh details
      </Btn>

    </div>
  )
}