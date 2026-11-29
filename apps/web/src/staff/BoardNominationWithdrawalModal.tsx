import { AlertTriangle } from 'lucide-react'

import {
  Btn,
  Eyebrow,
  Modal,
} from '../components/PaymentUI'

import type {
  DeanshipBoardNomination,
} from '../api/boardNominations.types'

type Props = {
  nomination: DeanshipBoardNomination
  submitting: boolean
  error: string | null
  onClose: () => void
  onConfirm: () => void
}

export default function BoardNominationWithdrawalModal({
  nomination,
  submitting,
  error,
  onClose,
  onConfirm,
}: Props) {
  const payment =
    nomination.application?.payments[0]

  const awaitingCash =
    payment?.status === 'AWAITING_CASH'

  const processing =
    nomination.status === 'PAYMENT_PROCESSING'

  return (
    <Modal
      open={true}
      onClose={() => {
        if (!submitting) {
          onClose()
        }
      }}
    >

      <span className="mb-4 grid size-12 place-items-center rounded-2xl bg-rose-soft">
        <AlertTriangle size={24} />
      </span>

      <Eyebrow>
        Board nomination
      </Eyebrow>

      <h2 className="mt-2 font-display text-3xl">
        Withdraw nomination?
      </h2>

      <p className="mt-3 text-sm text-ink-2">
        This will cancel the student's provisional
        board nomination and prevent qualification
        through this application.
      </p>

      <div className="mt-5 rounded-2xl bg-paper p-4">

        <p className="font-semibold">
          {nomination.student.fullName}
        </p>

        <p className="mt-1 text-sm text-ink-2">
          {nomination.student.universityId}
        </p>

        <p className="mt-2 text-sm">
          Position:{' '}
          <strong>
            {nomination.position}
          </strong>
        </p>

      </div>

      {awaitingCash && (
        <p className="mt-4 rounded-xl bg-butter/40 p-3 text-sm">
          This student selected in-person payment.
          Only withdraw if no cash has been received.
          If cash has already been received, resolve
          the payment before proceeding.
        </p>
      )}

      {processing && (
        <p className="mt-4 rounded-xl bg-butter/40 p-3 text-sm">
          An online payment may still be processing.
          Any subsequent successful charge must be
          handled through the existing payment
          reconciliation and refund rules.
        </p>
      )}

      <p className="mt-4 text-sm text-ink-2">
        The nomination will remain in history.
        This action cannot be undone.
      </p>

      {error && (
        <p
          role="alert"
          className="mt-4 rounded-xl bg-rose-soft p-3 text-sm"
        >
          {error}
        </p>
      )}

      <div className="mt-6 flex flex-wrap justify-end gap-3">

        <Btn
          type="button"
          v="ghost"
          disabled={submitting}
          onClick={onClose}
        >
          Keep nomination
        </Btn>

        <Btn
          type="button"
          v="rose"
          disabled={submitting}
          onClick={onConfirm}
        >
          {submitting
            ? 'Withdrawing...'
            : 'Withdraw nomination'}
        </Btn>

      </div>

    </Modal>
  )
}