import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import { createPortal } from 'react-dom'
import AnimatedTestCard from './AnimatedTestCard'

import {
  ArrowLeft,
  CalendarDays,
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

function TestCardCheckout({
  eventTitle, clubName, startsAt, deadline, price, busy, onBack, onPay,
}: {
  eventTitle: string
  clubName: string
  startsAt: string | null
  deadline: string | null
  price: string
  busy: boolean
  onBack: () => void
  onPay: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)

  // The payment panel may itself be inside an event or calendar modal.
  useLayoutEffect(() => {
    const screen = dialog.current!
    const overflow = document.body.style.overflow
    screen.showModal()
    document.body.style.overflow = 'hidden'
    return () => {
      screen.close()
      document.body.style.overflow = overflow
    }
  }, [])

  return createPortal(
    <dialog
      ref={dialog}
      aria-label="Event test checkout"
      className="fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none overflow-y-auto overscroll-contain bg-paper text-ink backdrop:bg-ink/60"
      onKeyDown={e => {
        if (e.key === 'Escape') e.stopPropagation()
      }}
      onCancel={e => {
        e.preventDefault()
        if (!busy) onBack()
      }}
    >
      <div className="mx-auto max-w-6xl px-5 pb-16 pt-6 sm:px-8 sm:pt-10">
        <button type="button" disabled={busy} onClick={onBack}
          className="mb-6 inline-flex items-center gap-2 text-sm font-semibold text-ink-2 hover:text-ink disabled:opacity-40 sm:mb-8">
          <ArrowLeft size={16} /> Cancel and go back
        </button>
        <AnimatedTestCard
          busy={busy}
          price={price}
          onConfirm={onPay}
          heading={
            <div>
              <Eyebrow className="mb-3 text-rose opacity-100">Event checkout · Test only</Eyebrow>
              <h1 className="font-display text-5xl leading-none sm:text-6xl">Card details.</h1>
              <p className="mt-3 text-ink-2">
                Simulated payment of {price}. Use fictional test details only. Never enter real card information.
              </p>
            </div>
          }
        >
          <Eyebrow>Order summary</Eyebrow>
          <h2 className="mt-2 break-words font-display text-3xl leading-tight">{eventTitle}</h2>
          <p className="mt-1 flex items-center gap-2 text-sm text-ink-2">
            <CalendarDays size={15} className="shrink-0" />
            <span className="min-w-0 break-words">{startsAt && `${formatDeadline(startsAt)} · `}{clubName}</span>
          </p>
          <div className="mt-5 flex flex-wrap items-end justify-between gap-2 border-t border-ink/10 pt-4">
            <span className="text-sm text-ink-2">Total due today</span>
            <span className="break-words font-display text-5xl leading-none">{price}</span>
          </div>
          {deadline && <p className="mt-3 text-sm text-ink-2">Payment deadline · {formatDeadline(deadline)}</p>}
        </AnimatedTestCard>
      </div>
    </dialog>,
    document.body,
  )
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
  const preflight = useRef<AbortController | null>(null)
  const mounted = useRef(false)

  // The content is keyed by access token, registration ID and generation.
  useLayoutEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      preflight.current?.abort()
    }
  }, [])

  const lastRegistrationState =
    useRef<string | null>(null)

  const view = resolveEventPaymentView(
    registration,
    history,
  )

  const matchingGeneration =
    registration?.id === registrationId &&
    registration?.generation === generation

  const eligibleForPayment =
    matchingGeneration &&
    !loading &&
    !error &&
    registration?.canPay === true &&
    (
      view === 'SELECT_METHOD' ||
      view === 'RETRY'
    )

  const canSelectMethod = eligibleForPayment && !submitting

  useLayoutEffect(() => {
    if (!eligibleForPayment) preflight.current?.abort()
  }, [eligibleForPayment])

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
      !mounted.current ||
      !canSelectMethod ||
      submittingRef.current
    ) {
      return
    }

    submittingRef.current = true
    const controller = new AbortController()
    preflight.current = controller
    const { signal } = controller

    setSubmitting(true)

    setSubmissionError(null)

    try {
      // Revalidate the registration and payment
      // history immediately before a new payment.

      const current =
        await getOwnEventRegistration(
          accessToken,
          registrationId,
          signal,
        )

      signal.throwIfAborted()
      const currentHistory =
        await getEventPaymentHistory(
          accessToken,
          registrationId,
          signal,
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

      // Only the reads are cancellable. Never abort or replay a submitted payment.
      if (!mounted.current || signal.aborted || preflight.current !== controller) return
      preflight.current = null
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

      if (mounted.current) setOnlineCheckout(false)
    } catch (cause) {
      if (!mounted.current || signal.aborted) return
      setSubmissionError(
        cause instanceof Error
          ? cause.message
          : 'Unable to initiate payment.',
      )

      setOnlineCheckout(false)
    } finally {
      preflight.current = null
      submittingRef.current = false
      if (mounted.current) {
        setSubmitting(false)
        // A network error does not rule out an accepted payment.
        if (!resource) refresh()
        onRegistrationChanged()
      }
    }
  }

  return (
    <section
      aria-label="Event payment"
      className="@container min-w-0 rounded-3xl border border-ink/10 bg-card p-4 sm:p-6"
    >
      <Eyebrow className="text-rose opacity-100">
        Event payment
      </Eyebrow>

      {!(matchingGeneration && !loading && !error && (view === 'SELECT_METHOD' || view === 'RETRY')) && (
        <h3 className="mt-2 break-words font-display text-3xl leading-tight">{eventTitle}</h3>
      )}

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
                <div className="mt-2 grid gap-6 @[38rem]:grid-cols-[1.15fr_1fr] @[38rem]:gap-10">
                  <div className="anim-rise min-w-0">
                    <h3 className="font-display text-4xl leading-none @[32rem]:text-5xl">
                      Payment method
                    </h3>
                    {view === 'RETRY' && (
                      <p role="status" className="mt-3 rounded-xl bg-rose-soft p-3 text-sm">
                        Your previous payment was unsuccessful. You may retry while payment remains available.
                      </p>
                    )}

                    {onlineCheckout && eligibleForPayment && (
                      <TestCardCheckout
                        eventTitle={eventTitle}
                        clubName={clubName}
                        startsAt={registration.event.startsAt}
                        deadline={registration.paymentDeadlineAt}
                        price={price}
                        busy={submitting}
                        onBack={() => setOnlineCheckout(false)}
                        onPay={() => void submitPayment('ONLINE')}
                      />
                    )}
                        <div className="mt-4 grid gap-3 @[28rem]:grid-cols-2 @[38rem]:grid-cols-1">
                          {(
                            [
                              ['ONLINE', CreditCard, 'Pay online', 'Simulated test payment'],
                              [
                                'IN_PERSON',
                                Banknote,
                                'Pay in person',
                                'Seat confirmed when the organiser accepts',
                              ],
                            ] as const
                          ).map(([k, I, t, s]) => (
                            <button
                              key={k}
                              type="button"
                              disabled={!canSelectMethod}
                              onClick={() => setMethod(k)}
                              className={`rounded-2xl border-2 p-4 text-left transition ${
                                method === k ? 'border-ink bg-paper' : 'border-ink/15 hover:border-ink/40'
                              }`}
                              aria-pressed={method === k}
                            >
                              <I size={20} className="mb-2 text-rose" />
                              <p className="font-semibold">{t}</p>
                              <p className="text-xs text-ink-2">{s}</p>
                            </button>
                          ))}
                        </div>

                        <Btn
                          type="button"
                          size="lg"
                          className="mt-4 w-full"
                          disabled={!canSelectMethod}
                          onClick={() => {
                            if (method === 'ONLINE') {
                              setOnlineCheckout(true)
                            } else {
                              void submitPayment('IN_PERSON')
                            }
                          }}
                        >
                          {submitting
                            ? 'Please wait…'
                            : method === 'ONLINE'
                              ? `Continue to checkout · ${price}`
                              : `Pay ${price} in person`}
                        </Btn>
                  </div>
                  <aside className="min-w-0 self-start rounded-3xl border border-ink/10 bg-card p-6">
                    <Eyebrow>Order summary</Eyebrow>
                    <h4 className="mt-2 break-words font-display text-3xl leading-tight">{eventTitle}</h4>
                    <p className="mt-1 flex items-center gap-2 text-sm text-ink-2">
                      <CalendarDays size={15} className="shrink-0" />
                      <span className="min-w-0 break-words">
                        {registration.event.startsAt && `${formatDeadline(registration.event.startsAt)} · `}
                        {clubName}
                      </span>
                    </p>
                    <div className="mt-5 flex flex-wrap items-end justify-between gap-2 border-t border-ink/10 pt-4">
                      <span className="text-sm text-ink-2">Amount due</span>
                      <span className="min-w-0 break-words font-display text-5xl leading-none">{price}</span>
                    </div>
                  </aside>
                </div>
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
