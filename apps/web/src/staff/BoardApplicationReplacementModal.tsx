import { useState } from 'react'

import { Modal } from '../components/PaymentUI'
import {
  WindowBody,
  WindowButton,
  WindowChoices,
  WindowError,
  WindowHead,
  WindowPoints,
  WindowTick,
} from '../components/WindowParts'

export type BoardApplicationReplacement = {
  applicationId: string

  requiresCashConfirmation: boolean

  existingApplication: {
    id: string
    status: string
    feeType: 'FIRST_TIME' | 'RENEWAL'
    amount: string
    currency: string
    paymentDeadlineAt: string
    paymentMethod: 'ONLINE' | 'IN_PERSON' | null
  }
}

type Props = {
  replacement: BoardApplicationReplacement

  studentName: string

  position: string

  submitting: boolean

  error: string

  onClose: () => void

  onConfirm: (confirmNoCashCollected: boolean) => void
}

export default function BoardApplicationReplacementModal({
  replacement,
  studentName,
  position,
  submitting,
  error,
  onClose,
  onConfirm,
}: Props) {
  const [accepted, setAccepted] =
    useState(false)

  const [noCashCollected, setNoCashCollected] =
    useState(false)

  const application =
    replacement.existingApplication

  const canConfirm =
    accepted &&
    !submitting &&
    (
      !replacement.requiresCashConfirmation ||
      noCashCollected
    )

  const paymentMethod =
    application.paymentMethod === 'IN_PERSON'
      ? 'in cash'
      : application.paymentMethod === 'ONLINE'
        ? 'online, but it failed'
        : 'no payment method chosen'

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
        kind="ask"
        character="nominee"
        title={`Nominate ${studentName} instead?`}
        sub={
          <p>
            They already applied to join and have not paid. The nomination
            as <strong>{position}</strong> takes its place.
          </p>
        }
      />

      <WindowBody>
        <WindowPoints
          points={[
            ['cash', 'They get 72 hours to pay the membership fee.'],
            ['admin', 'The role starts once they have paid.'],
          ]}
        />

        <p className="mt-4 text-[15px] text-ink-2">
          Old application: {application.feeType === 'RENEWAL' ? 'renewal' : 'first-time'},{' '}
          {application.amount} {application.currency}, {paymentMethod}, due{' '}
          {new Date(
            application.paymentDeadlineAt,
          ).toLocaleString('en-GB', {
            timeZone: 'Asia/Hebron',
            day: 'numeric',
            month: 'short',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
          })}
          . It stays in their history.
        </p>

        <WindowTick checked={accepted} disabled={submitting} onChange={setAccepted}>
          Replace their application with this nomination
        </WindowTick>

        {replacement.requiresCashConfirmation && (
          <WindowTick checked={noCashCollected} disabled={submitting} onChange={setNoCashCollected}>
            I checked that no cash was collected for it
          </WindowTick>
        )}

        {error && <WindowError>{error}</WindowError>}

        <WindowChoices>
          <WindowButton tone="ghost" disabled={submitting} onClick={onClose}>
            Go back
          </WindowButton>
          <WindowButton
            disabled={!canConfirm}
            onClick={() => {
              if (canConfirm) {
                onConfirm(noCashCollected)
              }
            }}
          >
            {submitting
              ? 'Creating...'
              : 'Nominate'}
          </WindowButton>
        </WindowChoices>
      </WindowBody>
    </Modal>
  )
}
