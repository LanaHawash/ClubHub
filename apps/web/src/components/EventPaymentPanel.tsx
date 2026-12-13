import {
  useEffect,
  useRef,
  useState,
} from 'react'

import {
  Banknote,
  CreditCard,
  Check,
  LoaderCircle,
} from 'lucide-react'

import {
  Btn,
  Eyebrow,
} from './PaymentUI'

import EventPaymentHistory
  from './EventPaymentHistory'

import {
  selectEventCashPayment,
  initiateEventOnlinePayment,
  getOwnEventRegistration,
  getEventPaymentHistory,
} from '../api/events'

import {
  useEventPaymentStatus,
} from '../hooks/useEventPaymentStatus'

import {
  formatEventFee,
} from '../utils/eventPresentation'

import {
  resolveEventPaymentView,
} from '../utils/eventPaymentPresentation'

import type {
  PaymentMethod,
} from '../api/eventPayments.types.ts'

type PaymentStatusResource =
  ReturnType<typeof useEventPaymentStatus>

type Props = {
  accessToken: string

  registrationId: string

  generation: number

  eventTitle: string

  clubName: string

  onRegistrationChanged: () => void
  resource?: PaymentStatusResource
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

export default function EventPaymentPanel(
  props: Props,
) {
  return (
    <EventPaymentContent
      key={JSON.stringify([
        props.accessToken,
        props.registrationId,
        props.generation,
      ])}
      {...props}
    />
  )
}

function EventPaymentContent({
  accessToken,
  registrationId,
  generation,
  eventTitle,
  clubName,
  onRegistrationChanged,
  resource,
}: Props) {
  const ownResource = useEventPaymentStatus(
    accessToken,
    registrationId,
    !resource,
  )

  const {
    registration,
    history,
    loading,
    error,
    refresh,
  } = resource ?? ownResource

  const [method, setMethod] =
    useState<PaymentMethod>('ONLINE')

  const [submitting, setSubmitting] =
    useState(false)

  const [submissionError, setSubmissionError] =
    useState<string | null>(null)

  const [onlineCheckout, setOnlineCheckout] =
    useState(false)

  const submittingRef = useRef(false)

  const lastRegistrationState =
    useRef<string | null>(null)

  const view = resolveEventPaymentView(
    registration,
    history,
  )

  const matchingGeneration =
    registration?.generation === generation

  const canSelectMethod =
    matchingGeneration &&
    !loading &&
    !error &&
    !submitting &&
    registration?.canPay === true &&
    (
      view === 'SELECT_METHOD' ||
      view === 'RETRY'
    )

  const price = registration
    ? formatEventFee(
        registration.amountDue,
      )
    : '—'

  useEffect(() => {
    if (!registration) return

    const state = JSON.stringify([
      registration.id,
      registration.generation,
      registration.status,
      registration.paymentStatus,
    ])

    if (
      lastRegistrationState.current !== null &&
      lastRegistrationState.current !== state
    ) {
      onRegistrationChanged()
    }

    lastRegistrationState.current = state
  }, [
    registration,
    onRegistrationChanged,
  ])

  async function submitPayment(
    selectedMethod: PaymentMethod,
  ) {
    if (
      !canSelectMethod ||
      submittingRef.current
    ) {
      return
    }

    submittingRef.current = true

    setSubmitting(true)

    setSubmissionError(null)

    try {
      // Revalidate the registration and payment
      // history immediately before a new payment.

      const current =
        await getOwnEventRegistration(
          accessToken,
          registrationId,
        )

      const currentHistory =
        await getEventPaymentHistory(
          accessToken,
          registrationId,
        )

      const currentView =
        resolveEventPaymentView(
          current,
          currentHistory,
        )

      if (
        current.id !== registrationId ||
        current.generation !== generation ||
        !current.canPay ||
        (
          currentView !== 'SELECT_METHOD' &&
          currentView !== 'RETRY'
        )
      ) {
        throw new Error(
          'Your registration or payment status has changed. Review the updated information before continuing.',
        )
      }

      if (selectedMethod === 'IN_PERSON') {
        await selectEventCashPayment(
          accessToken,
          registrationId,
        )
      } else {
        await initiateEventOnlinePayment(
          accessToken,
          registrationId,
        )
      }

      setOnlineCheckout(false)
    } catch (cause) {
      setSubmissionError(
        cause instanceof Error
          ? cause.message
          : 'Unable to initiate payment.',
      )

      setOnlineCheckout(false)
    } finally {
      // Never assume that a network failure means
      // the backend did not create the payment.

     if (!resource) {
  refresh()
}

onRegistrationChanged()

submittingRef.current = false

      setSubmitting(false)
    }
  }

  return (
    <section
      aria-label="Event payment"
      className="rounded-2xl border border-ink/15 bg-card p-4 sm:p-6"
    >
      <Eyebrow className="text-rose opacity-100">
        Event payment
      </Eyebrow>

      <h3 className="mt-2 font-display text-3xl">
        {eventTitle}
      </h3>

      {loading && (
        <p
          role="status"
          className="mt-4 flex items-center gap-2 text-sm text-ink-2"
        >
          <LoaderCircle
            size={18}
            className="animate-spin"
          />

          Checking payment status…
        </p>
      )}

      {error && (
        <div
          role="alert"
          className="mt-4 rounded-xl bg-rose-soft p-4"
        >
          <p className="font-semibold">
            Unable to verify payment
          </p>

          <p className="mt-2 text-sm">
            {error}
          </p>

          <p className="mt-2 text-sm">
            This does not mean that your
            payment failed. Check its status
            before attempting another payment.
          </p>
        </div>
      )}

      {!loading && !error && registration && (
        <>
          {!matchingGeneration ? (
            <p
              role="status"
              className="mt-4 rounded-xl bg-butter/40 p-4 text-sm"
            >
              Your registration has changed.
              Refresh the event before continuing.
            </p>
          ) : (
            <>
              {view === 'CONFIRMED' && (
                <div
                  role="status"
                  className="mt-4 rounded-2xl bg-mint/40 p-5"
                >
                  <Check size={30} />

                  <h4 className="mt-2 font-display text-3xl">
                    You're in.
                  </h4>

                  <p className="mt-2 text-sm">
                    Payment confirmed.
                    Your attendee registration
                    is confirmed.
                  </p>

                  <p className="mt-2 font-semibold">
                    {price} paid
                  </p>
                </div>
              )}

              {view === 'NO_PAYMENT_REQUIRED' && (
                <div
                  role="status"
                  className="mt-4 rounded-xl bg-mint/40 p-4"
                >
                  Your participation is confirmed.
                  No payment is required.
                </div>
              )}

              {view === 'AWAITING_CASH' && (
                <div
                  role="status"
                  className="mt-4 rounded-xl bg-butter/40 p-4"
                >
                  <p className="font-semibold">
                    Cash payment selected
                  </p>

                  <p className="mt-2 text-sm">
                    Amount due: {price}.
                  </p>

                  {registration.canPay ? (
                    <p className="mt-2 text-sm">
                      Contact {clubName} to
                      arrange your cash payment.
                      Confirm availability with
                      the administrator before
                      handing over money.
                    </p>
                  ) : (
                    <p className="mt-2 text-sm font-semibold">
                      Payment is currently unavailable.
                      Do not hand over cash.
                    </p>
                  )}

                  <p className="mt-2 text-sm">
                    Selecting cash payment does
                    not reserve an attendee seat.
                    Your participation is confirmed
                    only after successful payment
                    confirmation.
                  </p>
                </div>
              )}

              {view === 'PROCESSING' && (
                <div
                  role="status"
                  className="mt-4 rounded-xl bg-butter/40 p-4"
                >
                  <LoaderCircle
                    size={26}
                    className="animate-spin"
                  />

                  <p className="mt-2 font-semibold">
                    Payment awaiting confirmation
                  </p>

                  <p className="mt-2 text-sm">
                    Your payment is being processed
                    or reconciled. Do not submit
                    another payment while this
                    attempt remains unresolved.
                  </p>

                  <p className="mt-2 text-sm">
                    Your attendee seat is not
                    guaranteed until confirmation.
                  </p>
                </div>
              )}

              {view === 'REFUND_REQUIRED' && (
                <div
                  role="status"
                  className="mt-4 rounded-xl bg-butter/40 p-4"
                >
                  <p className="font-semibold">
                    Refund requires attention
                  </p>

                  <p className="mt-2 text-sm">
                    An existing payment requires
                    a refund. Review your payment
                    history for the amount and
                    current status.
                  </p>

                  <p className="mt-2 text-sm">
                    Do not initiate another payment
                    until the outstanding refund
                    has been resolved.
                  </p>
                </div>
              )}

              {view === 'REFUNDED' && (
                <p
                  role="status"
                  className="mt-4 rounded-xl bg-paper p-4 text-sm"
                >
                  Your payment has been refunded.
                </p>
              )}

              {view === 'EXPIRED' && (
                <p
                  role="status"
                  className="mt-4 rounded-xl bg-paper p-4 text-sm"
                >
                  Your registration has expired.
                  Payment is no longer available
                  for this registration.
                </p>
              )}

              {view === 'CANCELLED' && (
                <div
                  role="status"
                  className="mt-4 rounded-xl bg-paper p-4"
                >
                  <p className="font-semibold">
                    Registration cancelled
                  </p>

                  <p className="mt-2 text-sm">
                    {registration.endReason ===
                      'CAPACITY_FILLED'
                      ? 'No attendee seats remain.'
                      : 'This registration is no longer active.'}
                  </p>
                </div>
              )}

              {(view === 'BLOCKED' ||
                view === 'UNAVAILABLE') && (
                <p
                  role="status"
                  className="mt-4 rounded-xl bg-paper p-4 text-sm"
                >
                  Payment is currently unavailable.
                  Review your registration and
                  payment status before continuing.
                </p>
              )}

              {(view === 'SELECT_METHOD' ||
                view === 'RETRY') && (
                <>
                  <div className="mt-4 flex items-center justify-between rounded-xl bg-paper p-4">
                    <span className="text-sm text-ink-2">
                      Amount due
                    </span>

                    <span className="font-display text-3xl">
                      {price}
                    </span>
                  </div>

                  {view === 'RETRY' && (
                    <p
                      role="status"
                      className="mt-3 rounded-xl bg-rose-soft p-3 text-sm"
                    >
                      Your previous payment was
                      unsuccessful. You may retry
                      while payment remains available.
                    </p>
                  )}

                  {!onlineCheckout ? (
                    <>
                      <div className="mt-4 space-y-3">
                        <button
                          type="button"
                          disabled={submitting}
                          aria-pressed={
                            method === 'ONLINE'
                          }
                          onClick={() =>
                            setMethod('ONLINE')
                          }
                          className={`flex w-full items-center gap-3 rounded-xl border-2 p-4 text-left ${
                            method === 'ONLINE'
                              ? 'border-ink bg-paper'
                              : 'border-ink/15'
                          }`}
                        >
                          <CreditCard size={23} />

                          <span>
                            <span className="block font-semibold">
                              Pay online
                            </span>

                            <span className="text-sm text-ink-2">
                              Simulated test payment
                            </span>
                          </span>
                        </button>

                        <button
                          type="button"
                          disabled={submitting}
                          aria-pressed={
                            method === 'IN_PERSON'
                          }
                          onClick={() =>
                            setMethod('IN_PERSON')
                          }
                          className={`flex w-full items-center gap-3 rounded-xl border-2 p-4 text-left ${
                            method === 'IN_PERSON'
                              ? 'border-ink bg-paper'
                              : 'border-ink/15'
                          }`}
                        >
                          <Banknote size={23} />

                          <span>
                            <span className="block font-semibold">
                              Pay in person
                            </span>

                            <span className="text-sm text-ink-2">
                              Confirmation by the
                              organizing club
                            </span>
                          </span>
                        </button>
                      </div>

                      <Btn
                        type="button"
                        className="mt-4 w-full"
                        disabled={!canSelectMethod}
                        onClick={() => {
                          if (method === 'ONLINE') {
                            setOnlineCheckout(true)
                          } else {
                            void submitPayment(
                              'IN_PERSON',
                            )
                          }
                        }}
                      >
                        {submitting
                          ? 'Please wait…'
                          : method === 'ONLINE'
                            ? 'Continue to test checkout'
                            : 'Select cash payment'}
                      </Btn>
                    </>
                  ) : (
                    <div className="mt-4 space-y-4">
                      <div className="rounded-2xl bg-plum p-5 text-white">
                        <p className="text-xs uppercase tracking-widest text-white/70">
                          Demo card
                        </p>

                        <p className="mt-6 font-mono text-xl">
                          4242 •••• •••• 4242
                        </p>

                        <p className="mt-4 text-sm">
                          ClubHub test payment
                        </p>
                      </div>

                      <p className="rounded-xl bg-butter/40 p-3 text-sm">
                        This is a simulated payment.
                        No real card details are
                        required and no real money
                        will be transferred.
                      </p>

                      <Btn
                        type="button"
                        className="w-full"
                        disabled={!canSelectMethod}
                        onClick={() =>
                          void submitPayment('ONLINE')
                        }
                      >
                        {submitting
                          ? 'Submitting payment…'
                          : `Simulate payment · ${price}`}
                      </Btn>

                      <Btn
                        type="button"
                        v="ghost"
                        className="w-full"
                        disabled={submitting}
                        onClick={() =>
                          setOnlineCheckout(false)
                        }
                      >
                        Back to payment methods
                      </Btn>
                    </div>
                  )}
                </>
              )}

              {registration.status ===
                'PENDING_PAYMENT' &&
                registration.paymentDeadlineAt && (
                  <p className="mt-4 text-sm text-ink-2">
                    Payment deadline:{' '}
                    <strong>
                      {formatDeadline(
                        registration.paymentDeadlineAt,
                      )}
                    </strong>
                  </p>
                )}
            </>
          )}
        </>
      )}

      {submissionError && (
        <p
          role="alert"
          className="mt-4 rounded-xl bg-rose-soft p-3 text-sm"
        >
          {submissionError}
        </p>
      )}

      <Btn
        type="button"
        v="ghost"
        size="sm"
        className="mt-4"
        disabled={submitting}
        onClick={() => {
          setSubmissionError(null)
          refresh()
        }}
      >
        Refresh payment status
      </Btn>

      {history && !error && (
        <EventPaymentHistory
          history={history}
        />
      )}
    </section>
  )
}