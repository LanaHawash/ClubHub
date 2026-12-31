import { Modal } from '../components/PaymentUI'
import {
  WindowBody,
  WindowButton,
  WindowChoices,
  WindowError,
  WindowHead,
  WindowPoints,
  type WindowPoint,
} from '../components/WindowParts'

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
      flush
      onClose={() => {
        if (!submitting) {
          onClose()
        }
      }}
    >
      <WindowHead
        kind="care"
        character="nominee"
        title="Withdraw this nomination?"
        sub={
          <p>
            <strong><bdi>{nomination.student.fullName}</bdi></strong> ({nomination.student.universityId}){' '}
            will not become {nomination.position}.
          </p>
        }
      />

      <WindowBody>
        <WindowPoints
          points={[
            ...(awaitingCash
              ? [['cash', 'Only withdraw if no cash was received. If it was, sort out the payment first.'] as WindowPoint]
              : []),
            ...(processing
              ? [['cash', 'Their online payment may still go through. If it does, it needs a refund.'] as WindowPoint]
              : []),
            ['lock', 'This cannot be undone. The nomination stays in the history.'],
          ]}
        />

        {error && <WindowError>{error}</WindowError>}

        <WindowChoices>
          <WindowButton tone="ghost" disabled={submitting} onClick={onClose}>
            Keep nomination
          </WindowButton>
          <WindowButton tone="rose" disabled={submitting} onClick={onConfirm}>
            {submitting
              ? 'Withdrawing...'
              : 'Withdraw'}
          </WindowButton>
        </WindowChoices>
      </WindowBody>
    </Modal>
  )
}
