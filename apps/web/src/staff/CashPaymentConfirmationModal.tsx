import { useEffect, useState } from 'react'

import {
  Award,
  Banknote,
  ShieldCheck,
} from 'lucide-react'

import {
  Btn,
  Eyebrow,
  Modal,
} from '../components/PaymentUI'

import type {
  PendingCashPayment,
} from '../api/adminPayments.types'

type Props = {
  payment: Pick<
    PendingCashPayment,
    | 'paymentId'
    | 'student'
    | 'feeType'
    | 'amount'
    | 'currency'
    | 'paymentDeadlineAt'
  >

  clubName: string

  submitting: boolean

  error: string | null

  onClose: () => void

  onConfirm: () => void

  nomination?: {
    position: string

    proposedStartDate: string

    proposedEndDate: string
  }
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

export default function CashPaymentConfirmationModal({
  payment,

  clubName,

  submitting,

  error,

  onClose,

  onConfirm,

  nomination,
}: Props) {
  const [received, setReceived] =
    useState(false)

  const [now, setNow] =
    useState(Date.now)

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(Date.now())
    }, 1000)

    return () => window.clearInterval(timer)
  }, [])

  const expired =
    now >= new Date(payment.paymentDeadlineAt).getTime()

  const isNomination =
    Boolean(nomination)

  return (
    <Modal
      open={true}
      onClose={() => {
        if (!submitting) {
          onClose()
        }
      }}
    >
      <Eyebrow className="text-rose opacity-100">

        {isNomination
          ? 'Board nomination payment'
          : 'Membership payment'}

      </Eyebrow>

      <span className="mt-5 grid size-14 place-items-center rounded-full bg-mint">
        <Banknote size={26} />
      </span>

      <h2 className="mt-4 font-display text-4xl leading-tight">
        Confirm cash payment
      </h2>

      <p className="mt-3 text-sm leading-relaxed text-ink-2">
        Confirm this payment only after receiving
        the full amount from the student.
      </p>

      <div className="mt-6 space-y-3 rounded-2xl bg-paper p-5">

        <div>
          <p className="text-xs uppercase tracking-wider text-ink-2">
            Student
          </p>

          <p className="mt-1 font-semibold">
            {payment.student.fullName}
          </p>

          <p className="font-mono text-xs text-ink-2">
            {payment.student.universityId}
          </p>
        </div>

        <div>
          <p className="text-xs uppercase tracking-wider text-ink-2">
            Club
          </p>

          <p className="mt-1 font-semibold">
            {clubName}
          </p>
        </div>

        {nomination && (
          <div className="rounded-xl bg-lilac/50 p-4">

            <p className="flex items-center gap-2 text-sm font-semibold">
              <Award size={16} />
              Proposed board position
            </p>

            <p className="mt-2 font-display text-2xl">
              {nomination.position}
            </p>

            <p className="mt-1 text-xs text-ink-2">
              {formatDate(nomination.proposedStartDate)}
              {' — '}
              {formatDate(nomination.proposedEndDate)}
            </p>

          </div>
        )}

        <div>
          <p className="text-xs uppercase tracking-wider text-ink-2">
            Payment deadline
          </p>

          <p className="mt-1 text-sm font-semibold">
            {formatDeadline(payment.paymentDeadlineAt)}
          </p>
        </div>

        <div className="flex items-center justify-between gap-4 border-t border-ink/10 pt-4">

          <span className="text-sm text-ink-2">
            {payment.feeType === 'RENEWAL'
              ? 'Renewal fee'
              : 'First-time fee'}
          </span>

          <span className="font-display text-3xl">
            {payment.amount} {payment.currency}
          </span>

        </div>

      </div>

      <div className="mt-5 flex items-start gap-3 rounded-xl bg-mint/40 p-4 text-sm">

        <ShieldCheck
          size={20}
          className="shrink-0"
        />

        <p>

          {isNomination
            ? 'Successful confirmation completes the required membership purchase, qualifies the nomination and records the official board appointment. Administrator access is assigned separately.'
            : 'Successful confirmation activates the student’s membership and records this payment under your administrator account.'}

        </p>

      </div>

      <label className="mt-5 flex cursor-pointer items-start gap-3 rounded-2xl border border-ink/15 p-4">

        <input
          type="checkbox"
          checked={received}
          disabled={submitting || expired}
          onChange={event => {
            setReceived(event.target.checked)
          }}
          className="mt-0.5 size-5 shrink-0 accent-[#1b2a4a]"
        />

        <span className="text-sm font-semibold">
          I confirm that I have received the full
          amount of {payment.amount} {payment.currency}.
        </span>

      </label>

      {expired && (
        <p
          role="alert"
          className="mt-4 rounded-xl bg-rose-soft p-3 text-sm"
        >
          This payment deadline has passed.
          Refresh the payment queue.
        </p>
      )}

      {error && (
        <p
          role="alert"
          className="mt-4 rounded-xl bg-rose-soft p-3 text-sm"
        >
          {error}
        </p>
      )}

      <div className="mt-6 flex gap-3">

        <Btn
          type="button"
          v="ghost"
          className="flex-1"
          disabled={submitting}
          onClick={onClose}
        >
          Cancel
        </Btn>

        <Btn
          type="button"
          className="flex-1"
          disabled={
            !received ||
            submitting ||
            expired
          }
          onClick={() => {
            if (
              received &&
              !submitting &&
              !expired
            ) {
              onConfirm()
            }
          }}
        >
          {submitting
            ? 'Confirming...'
            : 'Confirm payment'}
        </Btn>

      </div>

    </Modal>
  )
}