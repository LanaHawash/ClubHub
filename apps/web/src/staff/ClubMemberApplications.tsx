import {
  useEffect,
  useRef,
  useState,
} from 'react'

import {
  Btn,
} from '../components/PaymentUI'

import {
  getPendingCashPayments,
  confirmCashPayment,
} from '../api/adminPayments'

import type {
  PendingCashPayment,
} from '../api/adminPayments.types'

import CashPaymentConfirmationModal
  from './CashPaymentConfirmationModal'

type Props = {
  accessToken: string
  clubId: string
  clubName: string
  onPaymentConfirmed: () => void
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Hebron',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date(value))
}

function formatAmount(
  amount: string,
  currency: string,
) {
  return `${Number(amount).toLocaleString('en-US', {
    maximumFractionDigits: 2,
  })} ${currency}`
}

export default function ClubMemberApplications({
  accessToken,
  clubId,
  clubName,
  onPaymentConfirmed,
}: Props) {
  const [payments, setPayments] =
    useState<PendingCashPayment[]>([])

  const [loading, setLoading] =
    useState(true)

  const [error, setError] =
    useState<string | null>(null)

  const [refreshVersion, setRefreshVersion] =
    useState(0)

  const [selectedPayment, setSelectedPayment] =
    useState<PendingCashPayment | null>(null)

  const [submitting, setSubmitting] =
    useState(false)

  const [confirmationError, setConfirmationError] =
    useState<string | null>(null)

  const [success, setSuccess] =
    useState<string | null>(null)

  const submissionRef = useRef(false)

  function refresh() {
    setRefreshVersion(
      current => current + 1,
    )
  }

  useEffect(() => {
    const controller = new AbortController()

    let requesting = false

    async function load() {
      if (
        requesting ||
        controller.signal.aborted
      ) {
        return
      }

      requesting = true

      try {
        const result =
          await getPendingCashPayments(
            accessToken,
            clubId,
            controller.signal,
          )

        if (!controller.signal.aborted) {
          setPayments(result.payments)
          setError(null)
        }
      } catch (cause) {
        if (!controller.signal.aborted) {
          setPayments([])

          setError(
            cause instanceof Error
              ? cause.message
              : 'Unable to load applications.',
          )
        }
      } finally {
        requesting = false

        if (!controller.signal.aborted) {
          setLoading(false)
        }
      }
    }

    function onFocus() {
      void load()
    }

    void load()

    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void load()
      }
    }, 15_000)

    window.addEventListener('focus', onFocus)

    return () => {
      controller.abort()

      window.clearInterval(timer)

      window.removeEventListener(
        'focus',
        onFocus,
      )
    }
  }, [
    accessToken,
    clubId,
    refreshVersion,
  ])

  function closeConfirmation() {
    if (submissionRef.current) return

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
      await confirmCashPayment(
        accessToken,
        clubId,
        selectedPayment.paymentId,
      )

      setSuccess(
        `Payment confirmed for ${selectedPayment.student.fullName}.`,
      )

      setSelectedPayment(null)

      refresh()

      onPaymentConfirmed()
    } catch (cause) {
      setConfirmationError(
        cause instanceof Error
          ? cause.message
          : 'Unable to confirm payment.',
      )

      refresh()
    } finally {
      submissionRef.current = false

      setSubmitting(false)
    }
  }

  return (
    <section className="mb-6 rounded-3xl border border-ink/10 bg-card p-5 sm:p-6">

      <div className="mb-4 flex items-center justify-between gap-3">

        <h2 className="font-display text-2xl leading-none">
          Applications
        </h2>

      </div>

      {loading && (
        <p role="status" className="text-ink-2">
          Loading applications...
        </p>
      )}

      {error && (
        <div>

          <p role="alert" className="text-sm text-rose">
            {error}
          </p>

          <Btn
            type="button"
            size="sm"
            v="ghost"
            className="mt-3"
            onClick={refresh}
          >
            Try again
          </Btn>

        </div>
      )}

      {success && !error && (
        <p
          role="status"
          className="mb-3 rounded-xl bg-mint/40 px-3 py-2 text-sm"
        >
          {success}
        </p>
      )}

      {!loading && !error && (
        payments.length === 0 ? (
          <p className="text-ink-2">
            No applications waiting.
          </p>
        ) : (
          <ul className="divide-y divide-ink/10">

            {payments.map(payment => (
              <li
                key={payment.paymentId}
                className="flex flex-wrap items-center gap-3 py-3"
              >

                <div className="min-w-0 flex-1">

                  <p className="font-semibold">
                    {payment.student.fullName}
                  </p>

                  <p className="text-sm text-ink-2">

                    {payment.feeType === 'RENEWAL'
                      ? 'Renewal'
                      : 'First-time membership'}

                    {' · pays '}

                    {formatAmount(
                      payment.amount,
                      payment.currency,
                    )}

                    {' in person by '}

                    {formatDate(
                      payment.paymentDeadlineAt,
                    )}

                  </p>

                </div>

                <Btn
                  type="button"
                  size="sm"
                  v="butter"
                  disabled={submitting}
                  onClick={() => {
                    setSuccess(null)

                    setConfirmationError(null)

                    setSelectedPayment(payment)
                  }}
                >
                  Confirm payment
                </Btn>

              </li>
            ))}

          </ul>
        )
      )}

      {selectedPayment && !error && (
        <CashPaymentConfirmationModal
          key={selectedPayment.paymentId}
          payment={selectedPayment}
          clubName={clubName}
          submitting={submitting}
          error={confirmationError}
          onClose={closeConfirmation}
          onConfirm={() => {
            void handleConfirmation()
          }}
        />
      )}

    </section>
  )
}