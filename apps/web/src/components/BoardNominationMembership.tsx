import { useEffect, useState } from 'react'

import {
  Award,
  Banknote,
  Clock3,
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
      {/* Board nomination badge */}

      <div className="mt-4 inline-flex items-center gap-2 rounded-full bg-butter px-3 py-1.5 text-xs font-semibold text-ink">
        <Award size={15} />
        Board nomination
      </div>

      <h2 className="mt-4 font-display text-4xl leading-tight">
        You've been nominated.
      </h2>

      {/* Countdown */}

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

      {/* Membership fee */}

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

      {/* Payment status */}

      {processing ? (
        <>
          <div className="mt-5 rounded-2xl bg-white/10 p-4 text-sm font-semibold">
            Online payment processing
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
            Payment deadline passed.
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
          <div className="mt-5 flex items-center gap-3 rounded-2xl bg-white/10 p-4">

            <Banknote
              size={20}
              className="shrink-0 text-butter"
            />

            <p className="font-semibold">
              Pay at the Deanship
            </p>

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
    </>
  )
}