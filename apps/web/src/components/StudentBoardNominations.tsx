import { useEffect, useState } from 'react'

import {
  Award,
  ArrowUpRight,
  BadgeCheck,
  Clock3,
} from 'lucide-react'

import { Btn } from './PaymentUI'

import NominationCountdown from './NominationCountdown'

import {
  useStudentBoardNominations,
} from '../hooks/useStudentBoardNominations'

import type {
  StudentBoardNomination,
  BoardNominationStatus,
} from '../api/membership.types'

type Props = {
  accessToken: string
  onClub: (clubId: string) => void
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
    label: 'Processing',
    color: 'bg-butter text-ink',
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
    color: 'bg-ink/10 text-ink-2',
  },
}

function formatPosition(position: string) {
  return position
    .replaceAll('_', ' ')
    .toLowerCase()
    .replace(/\b\w/g, char => char.toUpperCase())
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Hebron',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date(value))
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

function isPending(
  nomination: StudentBoardNomination,
) {
  return (
    nomination.status === 'PENDING_PAYMENT' ||
    nomination.status === 'PAYMENT_PROCESSING'
  )
}

function PendingNominationCard({
  nomination,
  onClub,
  onRefresh,
}: {
  nomination: StudentBoardNomination
  onClub: (clubId: string) => void
  onRefresh: () => void
}) {
  const [now, setNow] = useState(Date.now)

  useEffect(() => {
    const interval = window.setInterval(() => {
      setNow(Date.now())
    }, 1000)

    return () => window.clearInterval(interval)
  }, [])

  const presentation =
    statusPresentation[nomination.status]

  const application = nomination.application

  const awaitingCash =
    application?.payment?.status === 'AWAITING_CASH'

  const processing =
    nomination.status === 'PAYMENT_PROCESSING'

  const expired =
    now >= new Date(nomination.deadlineAt).getTime()

  const actionLabel = processing
    ? 'View payment status'
    : expired
      ? 'Refresh nomination status'
      : awaitingCash
        ? 'View payment instructions'
        : application?.payment?.status === 'FAILED'
          ? 'Retry payment'
          : 'Complete payment'

  return (
    <article className="w-full rounded-3xl bg-plum p-6 text-white shadow-lg sm:p-8">

      <div className="flex flex-wrap items-center justify-between gap-3">

        <span className="inline-flex items-center gap-2 font-mono text-xs uppercase tracking-widest text-butter">
          <Award size={16} />
          Board nomination
        </span>

        <span
          className={`rounded-full px-3 py-1 text-xs font-semibold ${presentation.color}`}
        >
          {presentation.label}
        </span>

      </div>

      <div className="mt-6 grid gap-8 lg:grid-cols-2 lg:gap-12">

        {/* Left side: nomination details */}

        <div className="min-w-0">

          <h3 className="font-display text-5xl leading-tight">
            {nomination.club.name}
          </h3>

          <p className="mt-3 text-lg font-semibold">
            {formatPosition(nomination.position)}
          </p>

          <p className="mt-2 text-sm text-white/70">
            {formatDate(nomination.proposedStartDate)}
            {' — '}
            {formatDate(nomination.proposedEndDate)}
          </p>

          <p className="mt-5 max-w-lg text-sm leading-relaxed text-white/70">
            {nomination.reason === 'INSUFFICIENT_COVERAGE'
              ? 'Additional membership coverage is required for your proposed board term.'
              : 'Complete your membership payment to qualify for your proposed board position.'}
          </p>

          {awaitingCash && (
            <div className="mt-5 rounded-2xl bg-white/10 p-4">

              <p className="font-semibold text-butter">
                Pay at the Deanship
              </p>

              <p className="mt-2 text-sm text-white/70">
                Complete your cash payment at the Deanship
                before the payment deadline.
              </p>

            </div>
          )}

          {processing && (
            <p className="mt-5 rounded-xl bg-white/10 p-4 text-sm">
              Your online payment is awaiting confirmation.
            </p>
          )}

          <p className="mt-5 text-xs leading-relaxed text-white/50">
            This nomination is provisional. Official board
            appointment requires confirmed membership payment
            and qualification.
          </p>

        </div>

        {/* Right side: countdown and payment */}

        <div className="min-w-0">

          <NominationCountdown
            deadlineAt={nomination.deadlineAt}
          />

          <p className="mt-3 flex items-start gap-2 text-xs text-white/60">
            <Clock3 size={14} className="shrink-0" />

            Deadline:{' '}
            {formatDateTime(nomination.deadlineAt)}
          </p>

          {application && (
            <div className="mt-5 flex items-center justify-between gap-3 rounded-2xl bg-white/10 p-4">

              <span className="text-sm text-white/70">
                {application.feeType === 'RENEWAL'
                  ? 'Renewal fee'
                  : 'Membership fee'}
              </span>

              <span className="font-display text-3xl">
                {formatAmount(
                  application.quotedAmount,
                  application.currency,
                )}
              </span>

            </div>
          )}

          <Btn
            type="button"
            v="butter"
            className="mt-5 w-full"
            onClick={() => {
              if (expired && !processing) {
                onRefresh()
              } else {
                onClub(nomination.club.id)
              }
            }}
          >
            {actionLabel}

            <ArrowUpRight size={16} />
          </Btn>

        </div>

      </div>

    </article>
  )
}

function HistoricalNomination({
  nomination,
  onClub,
}: {
  nomination: StudentBoardNomination
  onClub: (clubId: string) => void
}) {
  const presentation =
    statusPresentation[nomination.status]

  return (
    <li className="flex flex-wrap items-center gap-4 p-5">

      <span className="grid size-11 shrink-0 place-items-center rounded-full bg-paper-2">

        {nomination.status === 'QUALIFIED'
          ? <BadgeCheck size={20} />
          : <Award size={20} />}

      </span>

      <div className="min-w-0 flex-1">

        <p className="font-semibold">
          {nomination.club.name}
        </p>

        <p className="text-sm text-ink-2">
          {formatPosition(nomination.position)}
        </p>

        <p className="mt-1 text-xs text-ink-2">
          {formatDate(nomination.proposedStartDate)}
          {' — '}
          {formatDate(nomination.proposedEndDate)}
        </p>

        {nomination.status === 'QUALIFIED' &&
          nomination.boardAppointment && (
            <p className="mt-1 text-xs font-semibold text-ink-2">
              Board appointment recorded
            </p>
          )}

        {nomination.qualifiedAt && (
          <p className="mt-1 text-xs text-ink-2">
            Qualified on{' '}
            {formatDate(nomination.qualifiedAt)}
          </p>
        )}

        {nomination.status === 'EXPIRED' &&
          nomination.expiredAt && (
            <p className="mt-1 text-xs text-ink-2">
              Expired on{' '}
              {formatDate(nomination.expiredAt)}
            </p>
          )}

        {nomination.status === 'WITHDRAWN' &&
          nomination.withdrawnAt && (
            <p className="mt-1 text-xs text-ink-2">
              Withdrawn on{' '}
              {formatDate(nomination.withdrawnAt)}
            </p>
          )}

      </div>

      <span
        className={`rounded-full px-3 py-1 text-xs font-semibold ${presentation.color}`}
      >
        {presentation.label}
      </span>

      {nomination.club.status === 'ACTIVE' && (
        <Btn
          type="button"
          size="sm"
          v="ghost"
          onClick={() => onClub(nomination.club.id)}
        >
          View club
        </Btn>
      )}

    </li>
  )
}

export default function StudentBoardNominations({
  accessToken,
  onClub,
}: Props) {
  const {
    data,
    loading,
    error,
    refresh,
  } = useStudentBoardNominations(accessToken)

  const nominations = data?.nominations ?? []

  if (loading) return null

  if (!error && nominations.length === 0) {
    return null
  }

  const pending = nominations.filter(isPending)

  const history = nominations.filter(
    nomination => !isPending(nomination),
  )

  return (
    <section className="mt-6 mb-10">

      <h2 className="mb-5 font-display text-4xl">
        Board nominations
      </h2>

      {error && (
        <div className="mb-5 rounded-3xl border border-ink/10 bg-card p-6">

          <p role="alert" className="text-sm text-ink-2">
            {error}
          </p>

          <Btn className="mt-4" onClick={refresh}>
            Try again
          </Btn>

        </div>
      )}

      {pending.length > 0 && (
        <div className="space-y-5">

          {pending.map(nomination => (
            <PendingNominationCard
              key={nomination.id}
              nomination={nomination}
              onClub={onClub}
              onRefresh={refresh}
            />
          ))}

        </div>
      )}

      {history.length > 0 && (
        <div className={pending.length > 0 ? 'mt-8' : ''}>

          <h3 className="mb-4 font-display text-2xl">
            Nomination history
          </h3>

          <ul className="divide-y divide-ink/10 rounded-3xl border border-ink/10 bg-card">

            {history.map(nomination => (
              <HistoricalNomination
                key={nomination.id}
                nomination={nomination}
                onClub={onClub}
              />
            ))}

          </ul>

        </div>
      )}

    </section>
  )
}