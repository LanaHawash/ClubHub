import { useEffect, useState } from 'react'

import {
  Award,
  Banknote,
  Clock3,
  ShieldCheck,
} from 'lucide-react'

import { Btn } from './PaymentUI'

import NominationCountdown from './NominationCountdown'

import type {
  PendingBoardNomination,
  PendingMembershipApplication,
} from '../api/membership.types'

type BoardNominationMembershipProps = {
  nomination: PendingBoardNomination
  application: PendingMembershipApplication
  alreadyActiveMember: boolean
  submitting: boolean
  onPayment: () => void
  onRefresh: () => void
  onViewPaymentStatus: () => void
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

export default function BoardNominationMembership({
  nomination,
  application,
  alreadyActiveMember,
  submitting,
  onPayment,
  onRefresh,
  onViewPaymentStatus,
}: BoardNominationMembershipProps) {
  const [now, setNow] = useState(Date.now)

  useEffect(() => {
    const interval = window.setInterval(() => {
      setNow(Date.now())
    }, 1000)

    return () => window.clearInterval(interval)
  }, [])

  const expired =
    now >= new Date(nomination.deadlineAt).getTime()

  const awaitingCash =
    application.paymentStatus === 'AWAITING_CASH'

  const processing =
    application.status === 'PAYMENT_PROCESSING' ||
    application.paymentStatus === 'PROCESSING'

  const amount = Number(
    application.quotedAmount,
  ).toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })

  return (
    <>
      <div className="mt-4 inline-flex items-center gap-2 rounded-full bg-butter px-3 py-1.5 text-xs font-semibold text-ink">
        <Award size={15} />
        Board nomination
      </div>

      <h2 className="mt-4 font-display text-4xl leading-tight">
        You've been nominated.
      </h2>

      <p className="mt-3 text-sm leading-relaxed text-white/70">
        {alreadyActiveMember
          ? 'Your current membership does not cover the entire proposed board term. Complete your renewal to qualify.'
          : 'Complete your membership payment to qualify for your proposed board position.'}
      </p>

      <div className="mt-5 rounded-2xl bg-white/10 p-4">
        <p className="font-mono text-[10px] uppercase tracking-widest text-white/60">
          Proposed position
        </p>

        <p className="mt-1 font-semibold">
          {nomination.position
            .replaceAll('_', ' ')
            .toLowerCase()
            .replace(/\b\w/g, char => char.toUpperCase())}
        </p>

        <p className="mt-2 text-xs text-white/70">
          {formatDate(nomination.proposedStartDate)}
          {' — '}
          {formatDate(nomination.proposedEndDate)}
        </p>
      </div>

      <div className="mt-6">
        <NominationCountdown
          deadlineAt={nomination.deadlineAt}
        />
      </div>

      <p className="mt-3 flex items-start gap-2 text-xs text-white/60">
        <Clock3 size={14} className="shrink-0" />

        Payment deadline:{' '}
        {formatDeadline(nomination.deadlineAt)}
      </p>

      <div className="mt-6 flex items-end gap-3">
        <p className="font-display text-6xl leading-none">
          {amount}
        </p>

        <p className="pb-1 text-sm text-white/70">
          {application.currency}
        </p>
      </div>

      <p className="mt-2 text-sm text-white/70">
        {application.feeType === 'RENEWAL'
          ? 'Membership renewal fee'
          : 'First-time membership fee'}
      </p>

      <div className="mt-5 flex items-start gap-2 rounded-xl bg-mint/15 p-3 text-sm text-mint">
        <ShieldCheck
          size={18}
          className="mt-0.5 shrink-0"
        />

        <span>
          This nomination allows you to complete
          membership payment outside the ordinary
          registration window.
        </span>
      </div>

      {processing ? (
        <>
          <div className="mt-5 rounded-2xl bg-white/10 p-4 text-sm">
            Your online payment is awaiting confirmation.
          </div>

          <Btn
            v="butter"
            className="mt-4 w-full"
            onClick={onViewPaymentStatus}
          >
            View payment status
          </Btn>
        </>
      ) : expired ? (
        <>
          <p className="mt-5 rounded-xl bg-rose/15 p-3 text-sm text-rose-soft">
            The nomination payment deadline has passed.
            Contact the Deanship if you need assistance.
          </p>

          <Btn
            v="light"
            className="mt-4 w-full"
            onClick={onRefresh}
          >
            Refresh nomination status
          </Btn>
        </>
      ) : awaitingCash ? (
        <>
          <div className="mt-5 flex items-start gap-3 rounded-2xl bg-white/10 p-4">
            <Banknote
              size={20}
              className="shrink-0 text-butter"
            />

            <div>
              <p className="font-semibold">
                Pay at the Deanship
              </p>

              <p className="mt-1 text-sm text-white/70">
                Complete your payment before the deadline.
                Your nomination remains pending until
                payment is confirmed.
              </p>
            </div>
          </div>

          <Btn
            v="light"
            className="mt-4 w-full"
            onClick={onRefresh}
          >
            Refresh payment status
          </Btn>
        </>
      ) : (
        <Btn
          v="butter"
          size="lg"
          className="mt-6 w-full"
          disabled={submitting}
          onClick={onPayment}
        >
          {submitting
            ? 'Please wait...'
            : 'Complete membership payment'}
        </Btn>
      )}

      <p className="mt-4 text-center text-xs leading-relaxed text-white/50">
        Your board nomination is provisional.
        Official appointment requires successful
        membership payment and qualification.
      </p>
    </>
  )
}