import { useEffect, useState } from 'react'

import { Modal } from '../components/PaymentUI'
import {
  WindowBody,
  WindowButton,
  WindowChoices,
  WindowError,
  WindowHead,
  WindowTick,
} from '../components/WindowParts'
import { PersonPhoto } from './ClubAdminUI'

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

  const price = `${payment.amount} ${payment.currency}`

  return (
    <Modal
      open={true}
      flush
      onClose={() => {
        if (!submitting) {
          onClose()
        }
      }}
    >
      <WindowHead
        kind="good"
        character="money"
        title={`Did you get ${price}?`}
        sub="Confirm only when the full amount is in your hand."
      />

      <WindowBody>
        <div className="mt-4 rounded-[20px] bg-paper p-4">
          <div className="flex items-center gap-3.5">
            <PersonPhoto
              name={payment.student.fullName}
              seed={payment.student.universityId}
              size={52}
            />
            <div className="min-w-0">
              <p className="break-words font-semibold">{payment.student.fullName}</p>
              <p className="text-[15px] text-ink-2">{payment.student.universityId}</p>
            </div>
          </div>
          <p className="mt-3 break-words text-[15px]">
            {payment.feeType === 'RENEWAL' ? 'Renewal fee' : 'First-time fee'}, {clubName}
            <span className="block">To pay by {formatDeadline(payment.paymentDeadlineAt)}</span>
          </p>
        </div>

        {nomination && (
          <div className="mt-3 rounded-[20px] bg-lilac/60 px-4 py-3.5">
            <p className="text-[15px]">Joining the board as</p>
            <p className="break-words font-display text-2xl leading-tight">{nomination.position}</p>
            <p className="text-[15px]">
              {formatDate(nomination.proposedStartDate)}
              {' to '}
              {formatDate(nomination.proposedEndDate)}
            </p>
          </div>
        )}

        <p className="mt-4 text-[15px]">
          {nomination
            ? 'Their membership and board role start, and the payment is saved under your name. Choosing them as a club admin is a separate step.'
            : 'Their membership starts, and the payment is saved under your name.'}
        </p>

        <WindowTick checked={received} disabled={submitting || expired} onChange={setReceived}>
          I have received the full {price}
        </WindowTick>

        {expired && (
          <WindowError>
            The time to pay has passed. Refresh the list of payments.
          </WindowError>
        )}

        {error && <WindowError>{error}</WindowError>}

        <WindowChoices>
          <WindowButton tone="ghost" disabled={submitting} onClick={onClose}>
            Not yet
          </WindowButton>
          <WindowButton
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
              : 'Yes, I have it'}
          </WindowButton>
        </WindowChoices>
      </WindowBody>
    </Modal>
  )
}
