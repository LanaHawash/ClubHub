import {
  useEffect,
  useRef,
  useState,
} from 'react'

import {
  Banknote,
  CheckCircle2,
  Clock3,
  RefreshCw,
  Search,
} from 'lucide-react'

import { Btn } from '../components/PaymentUI'
import { inputCls } from '../utils/uiStyles'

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

  embedded?: boolean

  onPaymentConfirmed?: () => void
}

function formatDateTime(value: string) {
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

export default function ClubAdminPayments({
  accessToken,

  clubId,

  clubName,

  embedded = false,

  onPaymentConfirmed,
}: Props) {
  const [payments, setPayments] =
    useState<PendingCashPayment[]>([])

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
    useState<PendingCashPayment | null>(null)

  const [submitting, setSubmitting] =
    useState(false)

  const [confirmationError, setConfirmationError] =
    useState<string | null>(null)

  const submissionRef =
    useRef(false)

  useEffect(() => {
    const controller = new AbortController()

    async function load() {
      setLoading(true)

      setError(null)

      try {
        const data =
          await getPendingCashPayments(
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
              : 'Unable to load pending payments.',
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

  const normalizedQuery =
    query.trim().toLowerCase()

  const visiblePayments =
    payments.filter(payment => {
      const searchable = [
        payment.student.fullName,

        payment.student.universityId,

        payment.student.email,
      ].join(' ').toLowerCase()

      return searchable.includes(normalizedQuery)
    })

  const pendingAmounts =
    payments.reduce<Record<string, number>>(
      (totals, payment) => {
        const currency = payment.currency

        totals[currency] =
          (totals[currency] ?? 0) +
          Number(payment.amount)

        return totals
      },

      {},
    )

  const pendingTotal =
    Object.entries(pendingAmounts)
      .map(([currency, amount]) =>
        formatAmount(String(amount), currency),
      )
      .join(' · ') || '0 ILS'

  function refresh() {
    setRefreshVersion(current => current + 1)
  }

  function openConfirmation(
    payment: PendingCashPayment,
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

onPaymentConfirmed?.()
    } catch (cause) {
      setConfirmationError(
        cause instanceof Error
          ? cause.message
          : 'Unable to confirm the payment.',
      )

      /*
       * Retrieve the actual backend state.
       * A payment may have expired or already
       * been confirmed by another administrator.
       */
      refresh()
    } finally {
      submissionRef.current = false

      setSubmitting(false)
    }
  }

  return (
    <>
{!embedded && (
      <>
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">

        <div>

          <p className="mb-2 font-mono text-xs uppercase tracking-[0.2em] text-rose">
            Money
          </p>

          <h1 className="font-display text-5xl leading-none sm:text-6xl">
            Money
          </h1>

          <p className="mt-3 max-w-xl text-ink-2">
            Manage membership payments for {clubName}.
          </p>

        </div>

        <Btn
          type="button"

          v="ghost"

          disabled={loading || submitting}

          onClick={refresh}
        >
          <RefreshCw
            size={16}

            className={loading ? 'animate-spin' : ''}
          />

          Refresh
        </Btn>

      </div>

      <div className="grid gap-4 sm:grid-cols-2">

        <div className="rounded-3xl border border-ink/10 bg-butter/60 p-6">

          <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-ink-2">
            <Clock3 size={16} />
            Awaiting payment
          </p>

          <p className="mt-3 font-display text-5xl leading-none">
            {loading || error
              ? '—'
              : payments.length}
          </p>

          <p className="mt-2 text-sm text-ink-2">
            Pending cash payments
          </p>

        </div>

        <div className="rounded-3xl border border-ink/10 bg-mint/60 p-6">

          <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-ink-2">
            <Banknote size={16} />
            Cash outstanding
          </p>

          <p className="mt-3 font-display text-5xl leading-none">
            {loading || error
              ? '—'
              : pendingTotal}
          </p>

          <p className="mt-2 text-sm text-ink-2">
            Amount awaiting collection
          </p>

        </div>

      </div>
    </>
    )}
      {success && (
        <div
          role="status"

          className="mt-6 flex items-start gap-3 rounded-2xl bg-mint/60 p-4"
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

      <section className="mt-8 rounded-3xl border border-ink/10 bg-card">

        <div className="flex flex-wrap items-center justify-between gap-4 p-6">

          <h2 className="font-display text-3xl">
            Awaiting cash payment
          </h2>

          <div className="relative">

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

              placeholder="Search students"

              aria-label="Search pending payments"

              className={`${inputCls} pl-9`}
            />

          </div>

        </div>

        {loading && (
          <p
            role="status"

            className="p-8 text-center text-ink-2"
          >
            Loading pending payments...
          </p>
        )}

        {error && (
          <div className="p-6">

            <p
              role="alert"

              className="rounded-xl bg-rose-soft p-4 text-sm"
            >
              {error}
            </p>

            <Btn
              className="mt-4"

              onClick={refresh}
            >
              Try again
            </Btn>

          </div>
        )}

        {!loading &&
          !error &&
          visiblePayments.length === 0 && (
            <p className="border-t border-ink/10 p-8 text-center text-ink-2">

              {payments.length === 0
                ? 'No pending cash payments.'
                : 'No students match your search.'}

            </p>
          )}

        {!loading &&
          !error &&
          visiblePayments.length > 0 && (
            <div className="overflow-x-auto">

              <table className="w-full min-w-[700px] text-left text-sm">

                <thead className="border-y border-ink/10 bg-paper-2/50">

                  <tr>

                    <th className="px-5 py-3 font-semibold">
                      Student
                    </th>

                    <th className="px-5 py-3 font-semibold">
                      Membership
                    </th>

                    <th className="px-5 py-3 font-semibold">
                      Amount
                    </th>

                    <th className="px-5 py-3 font-semibold">
                      Deadline
                    </th>

                    <th className="px-5 py-3 font-semibold">
                      Status
                    </th>

                    <th className="px-5 py-3 font-semibold">
                      Action
                    </th>

                  </tr>

                </thead>

                <tbody className="divide-y divide-ink/10">

                  {visiblePayments.map(payment => (
                    <tr
                      key={payment.paymentId}

                      className="transition hover:bg-paper/50"
                    >

                      <td className="px-5 py-4">

                        <p className="font-semibold">
                          {payment.student.fullName}
                        </p>

                        <p className="mt-1 font-mono text-xs text-ink-2">
                          {payment.student.universityId}
                        </p>

                        <p className="mt-1 text-xs text-ink-2">
                          {payment.student.email}
                        </p>

                      </td>

                      <td className="px-5 py-4">
                        {payment.feeType === 'RENEWAL'
                          ? 'Renewal'
                          : 'First-time'}
                      </td>

                      <td className="whitespace-nowrap px-5 py-4 font-semibold">
                        {formatAmount(
                          payment.amount,

                          payment.currency,
                        )}
                      </td>

                      <td className="px-5 py-4 text-ink-2">
                        {formatDateTime(
                          payment.paymentDeadlineAt,
                        )}
                      </td>

                      <td className="px-5 py-4">

                        <span className="inline-flex whitespace-nowrap rounded-full bg-butter px-2.5 py-1 text-xs font-semibold">
                          Awaiting cash
                        </span>

                      </td>

                      <td className="px-5 py-4">

                        <Btn
                          type="button"

                          size="sm"

                          disabled={submitting}

                          onClick={() => {
                            openConfirmation(payment)
                          }}
                        >
                          Confirm
                        </Btn>

                      </td>

                    </tr>
                  ))}

                </tbody>

              </table>

            </div>
          )}

      </section>

      <p className="mt-5 text-xs leading-relaxed text-ink-2">
        Only ordinary membership cash payments
        for your assigned club appear here.
        Board nomination payments are handled
        by the Deanship.
      </p>

      {selectedPayment && (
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

    </>
  )
}