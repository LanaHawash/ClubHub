import {
  useRef,
  useState,
} from 'react'

import {
  registerForEvent,
} from '../api/events'

import type {
  PublicEvent,
  StudentEventQuote,
} from '../api/events.types.ts'

import type {
  PublicEventAvailability,
  EventRegistration,
} from '../api/eventRegistrations.types.ts'

import {
  eventFeeLabel,
  formatEventFee,
} from '../utils/eventPresentation'

import {
  eventEligibilityReasonLabel,
  eventRegistrationStateLabel,
  hasActiveEventRegistration,
  ownRegistrationLabel,
} from '../utils/eventRegistrationPresentation'


import EventPaymentPanel
  from './EventPaymentPanel'

type Props = {
  event: PublicEvent

  availability: PublicEventAvailability | null

  availabilityLoading: boolean

  availabilityError: string | null

  quote: StudentEventQuote | null

  quoteLoading: boolean

  quoteError: string

  accessToken: string | null

  isSignedIn: boolean

  isPast: boolean

  onSignIn: () => void

  onRefresh: () => void
}

function formatDeadline(value: string) {
  return new Intl.DateTimeFormat(
    'en-GB',
    {
      timeZone: 'Asia/Hebron',

      dateStyle: 'medium',

      timeStyle: 'short',
    },
  ).format(new Date(value))
}

export default function EventRegistrationPanel(
  props: Props,
) {
  return (
    <EventRegistrationContent
      key={JSON.stringify([
        props.event.id,
        props.accessToken,
      ])}
      {...props}
    />
  )
}

function EventRegistrationContent({
  event,
  availability,
  availabilityLoading,
  availabilityError,
  quote,
  quoteLoading,
  quoteError,
  accessToken,
  isSignedIn,
  isPast,
  onSignIn,
  onRefresh,
}: Props) {
  const submittingRef = useRef(false)

  const [submitting, setSubmitting] =
    useState(false)

  const [submissionError, setSubmissionError] =
    useState<string | null>(null)

  const [result, setResult] =
    useState<EventRegistration | null>(null)

    const [paymentOpen, setPaymentOpen] =
  useState(false)

  const registration =
    quote?.ownRegistration ?? null

    const paymentRegistration =
  quote?.ownRegistration ??
  result

const canViewPayment =
  accessToken !== null &&
  paymentRegistration !== null &&
  (
    paymentRegistration.status ===
      'PENDING_PAYMENT' ||

    paymentRegistration.paymentStatus ===
      'PAID' ||

    paymentRegistration.paymentStatus ===
      'FAILED' ||

    paymentRegistration.paymentStatus ===
      'REFUNDED'
  )

  const registrationState =
    availability?.registrationState ??
    quote?.registrationState ??
    event.registrationState

  const activeRegistration =
    hasActiveEventRegistration(
      registration,
    )

  const canRegister =
    !isPast &&
    event.registrationOpen &&
    accessToken !== null &&
    quote?.canRegister === true &&
    quote.eligible === true &&
    registrationState === 'OPEN' &&
    availability?.registrationState === 'OPEN' &&
    !availability.frozen &&
    !quote.availability.frozen &&
    !quoteLoading &&
    !availabilityLoading &&
    !availabilityError &&
    !quoteError &&
    !activeRegistration &&
    !submitting &&
    result === null

  const reasons = Array.from(
    new Set(
      (quote?.reasons ?? [])
        .map(eventEligibilityReasonLabel)
        .filter(
          (reason): reason is string =>
            reason !== null,
        ),
    ),
  )

  const price = !accessToken
    ? eventFeeLabel(event)
    : activeRegistration && registration
      ? formatEventFee(registration.amountDue)
      : quote?.amount != null && quote.eligible
        ? formatEventFee(quote.amount)
        : '—'

  async function handleRegistration() {
    if (
      !accessToken ||
      !canRegister ||
      submittingRef.current
    ) {
      return
    }

    submittingRef.current = true

    setSubmitting(true)

    setSubmissionError(null)

    try {
      const response =
        await registerForEvent(
          accessToken,
          event.id,
        )

      setResult(response)

      onRefresh()
    } catch (cause) {
      setSubmissionError(
        cause instanceof Error
          ? cause.message
          : 'Unable to complete registration.',
      )

      /*
       * A network failure does not necessarily
       * mean the server rejected registration.
       *
       * Reconcile the actual server state before
       * allowing another submission.
       */
      onRefresh()
    } finally {
      submittingRef.current = false

      setSubmitting(false)
    }
  }

  function handleRefresh() {
    setSubmissionError(null)

    setResult(null)

    onRefresh()
  }

  return (
    <div className="mt-6 space-y-4 border-t border-ink/10 pt-6">
      {registration && (
        <div
          role="status"
          className={`rounded-2xl p-4 ${
            registration.status === 'CONFIRMED'
              ? 'bg-mint/40'
              : registration.status === 'PENDING_PAYMENT'
                ? 'bg-butter/40'
                : 'bg-paper-2'
          }`}
        >
          <p className="font-semibold">
            {ownRegistrationLabel(registration)}
          </p>

          {registration.participationType ===
            'ORGANIZER' &&
            registration.status ===
              'CONFIRMED' && (
              <p className="mt-1 text-sm text-ink-2">
                You are participating as an organizer.
                No payment is required.
              </p>
            )}

          {registration.status ===
            'CONFIRMED' &&
            registration.participationType ===
              'ATTENDEE' && (
              <p className="mt-1 text-sm text-ink-2">
                Your attendee registration is confirmed.
              </p>
            )}

          {registration.status ===
            'PENDING_PAYMENT' && (
              <>
                <p className="mt-1 text-sm text-ink-2">
                  Amount due:{' '}
                  <strong>
                    {formatEventFee(
                      registration.amountDue,
                    )}
                  </strong>
                </p>

                <p className="mt-1 text-sm text-ink-2">
                  Your attendee seat is not yet guaranteed.
                  Payment confirmation is required.
                </p>

                {registration.paymentDeadlineAt && (
                  <p className="mt-1 text-sm text-ink-2">
                    Payment deadline:{' '}
                    {formatDeadline(
                      registration.paymentDeadlineAt,
                    )}
                  </p>
                )}
              </>
            )}
        </div>
      )}

      {result && !registration && (
        <div
          role="status"
          className="rounded-2xl bg-paper-2 p-4"
        >
          <p className="font-semibold">
            {result.status === 'CONFIRMED'
              ? 'Registration confirmed'
              : result.status === 'PENDING_PAYMENT'
                ? 'Registration created — payment required'
                : 'Registration status updated'}
          </p>

          {result.status === 'PENDING_PAYMENT' && (
            <p className="mt-1 text-sm text-ink-2">
              Your registration is pending payment.
              A seat has not been guaranteed.
            </p>
          )}
        </div>
      )}

      {isPast ? (
        <p className="text-sm text-ink-2">
          Registration is closed for this event.
        </p>
      ) : !event.registrationOpen ? (
        <p className="text-sm text-ink-2">
          No registration required.
        </p>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="font-display text-3xl">
                {price}
              </p>

              <p className="mt-1 text-sm text-ink-2">
                {availabilityLoading
                  ? 'Checking availability…'
                  : availabilityError
                    ? 'Availability unavailable'
                    : eventRegistrationStateLabel(
                        registrationState,
                      )}
              </p>

              {quoteLoading && (
                <p
                  role="status"
                  className="mt-1 text-sm text-ink-2"
                >
                  Checking your eligibility…
                </p>
              )}

              {!isSignedIn && (
                <p className="mt-1 text-sm text-ink-2">
                  Sign in to check your eligibility
                  and personalized fee.
                </p>
              )}
            </div>

            {!activeRegistration &&
              !result &&
              !isSignedIn &&
              registrationState === 'OPEN' && (
                <button
                  type="button"
                  onClick={onSignIn}
                  className="rounded-full bg-ink px-6 py-3 font-semibold text-paper hover:bg-plum-2"
                >
                  Sign in to register
                </button>
              )}

            {!activeRegistration &&
              !result &&
              isSignedIn && (
                <button
                  type="button"
                  disabled={!canRegister}
                  onClick={() =>
                    void handleRegistration()
                  }
                  className="rounded-full bg-ink px-6 py-3 font-semibold text-paper hover:bg-plum-2 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {submitting
                    ? 'Registering…'
                    : !accessToken
                      ? 'Student account required'
                      : quoteLoading ||
                          availabilityLoading
                        ? 'Checking registration…'
                        : quoteError ||
                            availabilityError
                          ? 'Registration unavailable'
                          : !quote?.eligible
                            ? 'Not eligible'
                            : registrationState !== 'OPEN'
                              ? eventRegistrationStateLabel(
                                  registrationState,
                                )
                              : !quote.canRegister
                                ? 'Registration unavailable'
                                : 'Reserve my seat'}
                </button>
              )}
          </div>

          {!activeRegistration &&
            reasons.length > 0 && (
              <div className="space-y-2 rounded-xl bg-rose-soft/50 p-3">
                {reasons.map(reason => (
                  <p
                    key={reason}
                    className="text-sm text-ink-2"
                  >
                    {reason}
                  </p>
                ))}
              </div>
            )}

          {quoteError && (
            <p
              role="alert"
              className="text-sm text-rose"
            >
              Unable to verify your eligibility.
              Please refresh your registration status.
            </p>
          )}

          {availabilityError && (
            <p
              role="alert"
              className="text-sm text-rose"
            >
              Unable to verify live seat availability.
              Please try again.
            </p>
          )}

          {submissionError && (
            <div
              role="alert"
              className="rounded-xl bg-rose-soft p-3 text-sm"
            >
              {submissionError}
            </div>
          )}

          <button
            type="button"
            disabled={submitting}
            onClick={handleRefresh}
            className="rounded-full border border-ink/20 px-4 py-2 text-sm font-semibold hover:border-ink disabled:opacity-50"
          >
            Refresh registration status
          </button>
               </>
      )}

      {canViewPayment &&
        accessToken &&
        paymentRegistration && (
          <div className="space-y-4">
            <button
              type="button"
              disabled={submitting}
              aria-expanded={paymentOpen}
              onClick={() =>
                setPaymentOpen(
                  current => !current,
                )
              }
              className="w-full rounded-full bg-ink px-6 py-3 font-semibold text-paper hover:bg-plum-2 disabled:opacity-50"
            >
              {paymentOpen
                ? 'Hide payment details'
                : paymentRegistration.status ===
                    'PENDING_PAYMENT'
                  ? 'Continue payment'
                  : 'View payment history'}
            </button>

            {paymentOpen && (
              <EventPaymentPanel
                accessToken={accessToken}
                registrationId={
                  paymentRegistration.id
                }
                generation={
                  paymentRegistration.generation
                }
                eventTitle={event.title}
                clubName={event.club.name}
                onRegistrationChanged={onRefresh}
              />
            )}
          </div>
        )}
    </div>
  )
}