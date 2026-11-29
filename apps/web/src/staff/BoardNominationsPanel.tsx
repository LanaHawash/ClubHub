import {
  useRef,
  useState,
} from 'react'

import {
  ChevronDown,
  ChevronUp,
  Clock,
} from 'lucide-react'

import {
  Btn,
} from '../components/PaymentUI'

import {
  useClubBoardNominations,
} from '../hooks/useClubBoardNominations'

import type {
  DeanshipBoardNomination,
} from '../api/boardNominations.types'

import type {
  BoardNominationStatus,
} from '../api/membership.types'

import NominationCountdown
  from '../components/NominationCountdown'
import {
  withdrawBoardNomination,
} from '../api/boardNominations'

import BoardNominationWithdrawalModal
  from './BoardNominationWithdrawalModal'

type Props = {
  accessToken: string
  clubId: string
}

const statusPresentation: Record<
  BoardNominationStatus,
  {
    label: string
    color: string
  }
> = {
  PENDING_PAYMENT: {
    label: 'Pending payment',
    color: 'bg-butter text-ink',
  },

  PAYMENT_PROCESSING: {
    label: 'Payment processing',
    color: 'bg-lilac text-ink',
  },

  QUALIFIED: {
    label: 'Qualified',
    color: 'bg-mint text-[#16342a]',
  },

  EXPIRED: {
    label: 'Expired',
    color: 'bg-ink/10 text-ink-2',
  },

  WITHDRAWN: {
    label: 'Withdrawn',
    color: 'bg-rose-soft text-ink',
  },
}

function isLive(
  nomination: DeanshipBoardNomination,
) {
  return (
    nomination.status === 'PENDING_PAYMENT' ||
    nomination.status === 'PAYMENT_PROCESSING'
  )
}

function formatDate(value: string | null) {
  if (!value) return '—'

  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Hebron',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date(value))
}

function formatDateTime(value: string | null) {
  if (!value) return '—'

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
    maximumFractionDigits: 2,
  })} ${currency}`
}

function getPaymentDescription(
  nomination: DeanshipBoardNomination,
) {
  const payment =
    nomination.application?.payments[0]

  if (!payment) {
    return 'Not selected'
  }

  if (payment.status === 'CONFIRMED') {
    return payment.method === 'IN_PERSON'
      ? 'Cash · Confirmed'
      : 'Online · Confirmed'
  }

  if (payment.status === 'AWAITING_CASH') {
    return 'Cash · Awaiting Deanship confirmation'
  }

  if (payment.status === 'PROCESSING') {
    return 'Online · Processing'
  }

  if (payment.status === 'FAILED') {
    return 'Payment failed'
  }

  if (payment.status === 'EXPIRED') {
    return 'Payment expired'
  }

  if (payment.status === 'REFUND_REQUIRED') {
    return 'Refund required'
  }

  if (payment.status === 'REFUNDED') {
    return 'Refunded'
  }

  return payment.method === 'IN_PERSON'
    ? 'Cash'
    : 'Online'
}
function NominationRow({
  nomination,
  onWithdraw,
}: {
  nomination: DeanshipBoardNomination

  onWithdraw?: (
    nomination: DeanshipBoardNomination,
  ) => void
}) {
  const presentation =
    statusPresentation[nomination.status]

  const application =
    nomination.application

  const live =
    isLive(nomination)

  return (
    <article className="py-4">

      <div className="flex flex-wrap items-start justify-between gap-3">

        <div className="min-w-0">

          <p className="font-semibold">
            {nomination.student.fullName}
          </p>

          <p className="text-xs text-ink-2">
            {nomination.student.universityId}
          </p>

        </div>

        <div className="flex flex-wrap items-center gap-2">

  <span
    className={`inline-flex rounded-full px-3 py-1 text-xs font-semibold ${presentation.color}`}
  >
    {presentation.label}
  </span>

  {live && onWithdraw && (
    <button
      type="button"
      onClick={() => onWithdraw(nomination)}
      className="rounded-full border border-rose/30 px-3 py-1.5 text-xs font-semibold text-rose transition hover:bg-rose/10"
    >
      Withdraw
    </button>
  )}

</div>

      </div>

      <p className="mt-2 font-display text-xl">
        {nomination.position}
      </p>

      <p className="mt-1 text-sm text-ink-2">

        Proposed term:{' '}

        {formatDate(
          nomination.proposedStartDate,
        )}

        {' — '}

        {formatDate(
          nomination.proposedEndDate,
        )}

      </p>

      {application && (
        <div className="mt-3 grid gap-2 text-sm sm:grid-cols-2">

          <div>

            <span className="text-ink-2">
              Membership fee:{' '}
            </span>

            <span className="font-semibold">

              {formatAmount(
                application.quotedAmount,
                application.currency,
              )}

            </span>

            <span className="text-xs text-ink-2">

              {application.feeType === 'RENEWAL'
                ? ' · Renewal'
                : ' · First-time'}

            </span>

          </div>

          <div>

            <span className="text-ink-2">
              Payment:{' '}
            </span>

            <span className="font-semibold">
              {getPaymentDescription(nomination)}
            </span>

          </div>

        </div>
      )}

      {live && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-butter/30 px-3 py-2.5">

          <div>

            <p className="flex items-center gap-2 text-xs font-semibold">

              <Clock size={14} />

              Payment deadline

            </p>

            <p className="mt-1 text-xs text-ink-2">
              {formatDateTime(nomination.deadlineAt)}
            </p>

          </div>

          <NominationCountdown
            deadlineAt={nomination.deadlineAt}
          />

        </div>
      )}

      {!live && (
        <div className="mt-3 text-xs text-ink-2">

          {nomination.status === 'QUALIFIED' && (
            <p>

              Qualified on{' '}

              {formatDateTime(
                nomination.qualifiedAt,
              )}

            </p>
          )}

          {nomination.status === 'EXPIRED' && (
            <p>

              Expired on{' '}

              {formatDateTime(
                nomination.expiredAt,
              )}

            </p>
          )}

          {nomination.status === 'WITHDRAWN' && (
            <p>

              Withdrawn on{' '}

              {formatDateTime(
                nomination.withdrawnAt,
              )}

            </p>
          )}

          {nomination.reason && (
            <p className="mt-1">

              Reason:{' '}

              {nomination.reason
                .replace(/_/g, ' ')
                .toLowerCase()}

            </p>
          )}

          {nomination.boardAppointment && (
            <p className="mt-1 font-semibold">

              Official board appointment recorded.

            </p>
          )}

        </div>
      )}

    </article>
  )
}

export default function BoardNominationsPanel({
  accessToken,
  clubId,
}: Props) {
  const {
    data,
    loading,
    error,
    refresh,
  } = useClubBoardNominations(
    accessToken,
    clubId,
  )

  const [showHistory, setShowHistory] =
    useState(false)

    const [selectedNomination, setSelectedNomination] =
  useState<DeanshipBoardNomination | null>(null)

const [withdrawing, setWithdrawing] =
  useState(false)

const [withdrawalError, setWithdrawalError] =
  useState<string | null>(null)

const [success, setSuccess] =
  useState<string | null>(null)

const withdrawalRef = useRef(false)

  const nominations =
    data?.nominations ?? []

  const pending =
    nominations
      .filter(isLive)
      .sort(
        (a, b) =>
          new Date(a.deadlineAt).getTime() -
          new Date(b.deadlineAt).getTime(),
      )

  const history =
    nominations.filter(
      nomination => !isLive(nomination),
    )
async function handleWithdrawal() {
  if (
    !selectedNomination ||
    withdrawalRef.current
  ) {
    return
  }

  withdrawalRef.current = true

  setWithdrawing(true)
  setWithdrawalError(null)
  setSuccess(null)

  try {
    const result =
      await withdrawBoardNomination(
        accessToken,
        clubId,
        selectedNomination.id,
      )

    if (result.nomination.status === 'WITHDRAWN') {
      setSuccess(
        result.alreadyWithdrawn
          ? 'This nomination was already withdrawn.'
          : 'Board nomination withdrawn successfully.',
      )
    } else if (
      result.nomination.status === 'EXPIRED'
    ) {
      setSuccess(
        'The nomination has already expired.',
      )
    } else {
      setWithdrawalError(
        'The nomination status has changed. Review its current status before proceeding.',
      )

      refresh()

      return
    }

    setSelectedNomination(null)

    refresh()

    window.dispatchEvent(
      new Event('clubhub:board-changed'),
    )
  } catch (cause) {
    setWithdrawalError(
      cause instanceof Error
        ? cause.message
        : 'Unable to withdraw nomination.',
    )

    refresh()
  } finally {
    withdrawalRef.current = false

    setWithdrawing(false)
  }
}
  return (
    <section className="rounded-3xl border border-ink/10 bg-card p-5 sm:p-6">

      <div className="flex flex-wrap items-start justify-between gap-3">

        <div>

          <h2 className="font-display text-3xl">
            Board nominations
          </h2>

          <p className="mt-2 text-sm text-ink-2">
            Provisional board members awaiting
            membership qualification.
          </p>

        </div>

        {pending.length > 0 && (
          <span className="rounded-full bg-butter px-3 py-1 text-xs font-semibold">

            {pending.length} pending

          </span>
        )}

      </div>
{success && (
  <p
    role="status"
    className="mt-4 rounded-xl bg-mint/40 px-4 py-3 text-sm"
  >
    {success}
  </p>
)}
      {loading && (
        <p
          role="status"
          className="mt-5 text-sm text-ink-2"
        >
          Loading nominations...
        </p>
      )}

      {error && (
        <div className="mt-4">

          <p
            role="alert"
            className="text-sm text-rose"
          >
            {error}
          </p>

          <Btn
            type="button"
            v="ghost"
            size="sm"
            className="mt-3"
            onClick={refresh}
          >
            Try again
          </Btn>

        </div>
      )}

      {!loading && !error && (
        <>

          <div className="mt-3 divide-y divide-ink/10">

            {pending.length === 0 && (
              <p className="py-4 text-sm text-ink-2">
                No pending board nominations.
              </p>
            )}

            {pending.map(nomination => (
  <NominationRow
    key={nomination.id}
    nomination={nomination}
    onWithdraw={nomination => {
      setSuccess(null)
      setWithdrawalError(null)
      setSelectedNomination(nomination)
    }}
  />
))}

          </div>

          <div className="mt-4 border-t border-ink/10 pt-4">

            <button
              type="button"
              aria-expanded={showHistory}
              onClick={() => {
                setShowHistory(current => !current)
              }}
              className="inline-flex items-center gap-2 text-sm font-semibold underline underline-offset-4"
            >

              {showHistory
                ? 'Hide nomination history'
                : 'View nomination history'}

              {showHistory
                ? <ChevronUp size={15} />
                : <ChevronDown size={15} />}

            </button>

            {showHistory && (
              <div className="mt-4 divide-y divide-ink/10">

                {history.length === 0 && (
                  <p className="text-sm text-ink-2">
                    No nomination history yet.
                  </p>
                )}

                {history.map(nomination => (
                  <NominationRow
                    key={nomination.id}
                    nomination={nomination}
                  />
                ))}

              </div>
            )}

                    </div>

        </>
      )}

      {selectedNomination && (
        <BoardNominationWithdrawalModal
          key={selectedNomination.id}
          nomination={selectedNomination}
          submitting={withdrawing}
          error={withdrawalError}
          onClose={() => {
            if (!withdrawalRef.current) {
              setSelectedNomination(null)
              setWithdrawalError(null)
            }
          }}
          onConfirm={() => {
            void handleWithdrawal()
          }}
        />
      )}

    </section>
  )
}