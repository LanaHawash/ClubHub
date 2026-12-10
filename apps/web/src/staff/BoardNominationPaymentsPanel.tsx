import {
  useEffect,
  useRef,
  useState,
} from 'react'

import {
  Award,
  Banknote,
  CheckCircle2,
  RefreshCw,
  Search,
} from 'lucide-react'

import { Btn } from '../components/PaymentUI'
import { inputCls } from '../utils/uiStyles'

import {
  getPendingBoardCashPayments,
  confirmBoardCashPayment,
} from '../api/adminPayments'

import type {
  PendingBoardCashPayment,
} from '../api/adminPayments.types'

import CashPaymentConfirmationModal
  from './CashPaymentConfirmationModal'

type Props = {
  accessToken: string

  clubId: string

  clubName: string
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Hebron',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date(value))
}

function formatDeadline(value: string) {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Hebron',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value))
}

function formatAmount(
  amount: string,
  currency: string,
) {
  return `${Number(amount).toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })} ${currency}`
}

export default function BoardNominationPaymentsPanel({
  accessToken,

  clubId,

  clubName,
}: Props) {
  const [payments, setPayments] =
    useState<PendingBoardCashPayment[]>([])

  const [loading, setLoading] =
    useState(true)

  const [error, setError] =
    useState<string | null>(null)

  const [success, setSuccess] =
    useState<string | null>(null)

  const [query, setQuery] =
    useState('')

  const [refreshVersion, setRefreshVersion] =
    useState(0)

  const [selectedPayment, setSelectedPayment] =
    useState<PendingBoardCashPayment | null>(null)

  const [submitting, setSubmitting] =
    useState(false)

  const [confirmationError, setConfirmationError] =
    useState<string | null>(null)

  const submissionRef =
    useRef(false)

  useEffect(() => {
    const controller =
      new AbortController()

    async function load() {
      setLoading(true)
      setError(null)

      try {
        const data =
          await getPendingBoardCashPayments(
            accessToken,
            clubId,
            controller.signal,
          )

        if (!controller.signal.aborted) {
          setPayments(data.payments)
        }
      } catch (cause) {
        if (!controller.signal.aborted) {
          setPayments([])

          setError(
            cause instanceof Error
              ? cause.message
              : 'Unable to load nomination payments.',
          )
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false)
        }
      }
    }

    void load()

    return () => controller.abort()
  }, [
    accessToken,
    clubId,
    refreshVersion,
  ])

  useEffect(() => {
    function handleFocus() {
      setRefreshVersion(
        current => current + 1,
      )
    }

    window.addEventListener(
      'focus',
      handleFocus,
    )

    window.addEventListener(
      'clubhub:board-changed',
      handleFocus,
    )

    return () => {
      window.removeEventListener(
        'focus',
        handleFocus,
      )

      window.removeEventListener(
        'clubhub:board-changed',
        handleFocus,
      )
    }
  }, [])

  const normalizedQuery =
    query.trim().toLowerCase()

  const visiblePayments =
    payments.filter(payment => {
      const searchable = [
        payment.student.fullName,

        payment.student.universityId,

        payment.student.email,

        payment.position,
      ].join(' ').toLowerCase()

      return searchable.includes(
        normalizedQuery,
      )
    })

  function refresh() {
    setRefreshVersion(
      current => current + 1,
    )
  }

  function openConfirmation(
    payment: PendingBoardCashPayment,
  ) {
    setConfirmationError(null)
    setSuccess(null)
    setSelectedPayment(payment)
  }

  function closeConfirmation() {
    if (submissionRef.current) {
      return
    }

    setSelectedPayment(null)
    setConfirmationError(null)
  }

  async function handleConfirmation() {
    if (
      !selectedPayment ||
      submissionRef.current
    ) {
      return
    }

    submissionRef.current = true

    setSubmitting(true)

    setConfirmationError(null)

    try {
      await confirmBoardCashPayment(
        accessToken,

        clubId,

        selectedPayment.paymentId,
      )

      setSuccess(
        `Payment confirmed for ${selectedPayment.student.fullName}. The nomination is qualified and the board appointment has been recorded.`,
      )

      setSelectedPayment(null)

      /*
       * Refresh the board and administrator
       * assignment interfaces.
       */
      window.dispatchEvent(
        new Event('clubhub:board-changed'),
      )
    } catch (cause) {
      setConfirmationError(
        cause instanceof Error
          ? cause.message
          : 'Unable to confirm nomination payment.',
      )

      /*
       * The nomination may have expired or
       * changed while the popup was open.
       */
      refresh()
    } finally {
      submissionRef.current = false

      setSubmitting(false)
    }
  }

  return (
    <section className="rounded-3xl border border-ink/10 bg-card p-5 sm:p-6">

      <div className="flex flex-wrap items-start justify-between gap-4">

        <div>

          <h2 className="flex items-center gap-2 font-display text-3xl">

            <Banknote size={24} />

            Board nomination payments

          </h2>

          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-2">
            Confirm membership cash payments for
            provisional board nominees. These payments
            are handled by the Deanship, not club
            administrators.
          </p>

        </div>

        <Btn
          type="button"
          v="ghost"
          size="sm"
          disabled={loading || submitting}
          onClick={refresh}
        >

          <RefreshCw
            size={15}
            className={
              loading ? 'animate-spin' : ''
            }
          />

          Refresh

        </Btn>

      </div>

      <div className="mt-5 flex items-center gap-4 rounded-2xl bg-butter/40 p-4">

        <span className="grid size-12 shrink-0 place-items-center rounded-full bg-butter">
          <Award size={22} />
        </span>

        <div className="flex-1">

          <p className="text-sm font-semibold">
            Awaiting Deanship confirmation
          </p>

          <p className="mt-1 text-xs text-ink-2">
            Membership payments required for
            board qualification.
          </p>

        </div>

        <span className="font-display text-4xl">

          {loading || error
            ? '—'
            : payments.length}

        </span>

      </div>

      {success && (
        <div
          role="status"
          className="mt-5 flex items-start gap-3 rounded-xl bg-mint/50 p-4"
        >

          <CheckCircle2
            size={20}
            className="shrink-0"
          />

          <p className="text-sm font-semibold">
            {success}
          </p>

        </div>
      )}

      {payments.length > 0 && (
        <div className="relative mt-5">

          <Search
            size={16}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-2"
          />

          <input
            type="search"

            value={query}

            onChange={event => {
              setQuery(event.target.value)
            }}

            placeholder="Search nominees"

            aria-label="Search board nomination payments"

            className={`${inputCls} pl-9`}
          />

        </div>
      )}

      {loading && (
        <p
          role="status"
          className="py-6 text-center text-sm text-ink-2"
        >
          Loading nomination payments...
        </p>
      )}

      {error && (
        <div className="mt-5">

          <p
            role="alert"
            className="rounded-xl bg-rose-soft p-4 text-sm"
          >
            {error}
          </p>

          <Btn
            className="mt-3"
            size="sm"
            onClick={refresh}
          >
            Try again
          </Btn>

        </div>
      )}

      {!loading &&
        !error &&
        visiblePayments.length === 0 && (
          <p className="py-6 text-center text-sm text-ink-2">

            {payments.length === 0
              ? 'No nomination cash payments awaiting confirmation.'
              : 'No nominees match your search.'}

          </p>
        )}

      {!loading &&
        !error &&
        visiblePayments.length > 0 && (
          <div className="mt-5 divide-y divide-ink/10">

            {visiblePayments.map(payment => (
              <article
                key={payment.paymentId}
                className="flex flex-wrap items-start gap-4 py-5"
              >

                <span className="grid size-12 shrink-0 place-items-center rounded-full bg-lilac">

                  <Award size={22} />

                </span>

                <div className="min-w-0 flex-1">

                  <p className="font-semibold">
                    {payment.student.fullName}
                  </p>

                  <p className="mt-1 font-mono text-xs text-ink-2">
                    {payment.student.universityId}
                  </p>

                  <p className="mt-1 break-all text-xs text-ink-2">
                    {payment.student.email}
                  </p>

                  <p className="mt-3 font-semibold">
                    {payment.position}
                  </p>

                  <p className="mt-1 text-xs text-ink-2">
                    Proposed term:{' '}

                    {formatDate(
                      payment.proposedStartDate,
                    )}

                    {' — '}

                    {formatDate(
                      payment.proposedEndDate,
                    )}
                  </p>

                  <p className="mt-2 text-sm text-ink-2">

                    {payment.feeType === 'RENEWAL'
                      ? 'Renewal membership'
                      : 'First-time membership'}

                  </p>

                  <p className="mt-1 text-xs text-ink-2">
                    Deadline:{' '}

                    {formatDeadline(
                      payment.paymentDeadlineAt,
                    )}
                  </p>

                </div>

                <div className="flex flex-col items-end gap-3">

                  <span className="font-display text-3xl">

                    {formatAmount(
                      payment.amount,
                      payment.currency,
                    )}

                  </span>

                  <span className="rounded-full bg-butter px-3 py-1 text-xs font-semibold">
                    Awaiting cash
                  </span>

                  <Btn
                    type="button"
                    size="sm"
                    disabled={submitting}
                    onClick={() => {
                      openConfirmation(payment)
                    }}
                  >
                    Confirm payment
                  </Btn>

                </div>

              </article>
            ))}

          </div>
        )}

      <p className="mt-4 border-t border-ink/10 pt-4 text-xs leading-relaxed text-ink-2">
        Confirming a nomination payment does not
        automatically grant administrator permissions.
        Administrator assignments remain a separate
        Deanship operation.
      </p>

      {selectedPayment && (
        <CashPaymentConfirmationModal
          key={selectedPayment.paymentId}

          payment={selectedPayment}

          clubName={clubName}

          submitting={submitting}

          error={confirmationError}

          nomination={{
            position:
              selectedPayment.position,

            proposedStartDate:
              selectedPayment.proposedStartDate,

            proposedEndDate:
              selectedPayment.proposedEndDate,
          }}

          onClose={closeConfirmation}

          onConfirm={() => {
            void handleConfirmation()
          }}
        />
      )}

    </section>
  )
}