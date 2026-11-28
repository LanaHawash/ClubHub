import { useState } from 'react'

import {
  AlertTriangle,
  ArrowRight,
} from 'lucide-react'

import {
  Btn,
  Eyebrow,
  Modal,
} from '../components/PaymentUI'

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
      ? 'In person'
      : application.paymentMethod === 'ONLINE'
        ? 'Failed online payment'
        : 'Not selected'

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
        Board nomination
      </Eyebrow>

      <span className="mt-5 grid size-14 place-items-center rounded-full bg-butter">
        <AlertTriangle size={26} />
      </span>

      <h2 className="mt-4 font-display text-4xl leading-tight">
        Replace membership application?
      </h2>

      <p className="mt-3 text-sm leading-relaxed text-ink-2">
        {studentName} already has an unpaid ordinary
        membership application for this club.
      </p>

      <div className="mt-5 space-y-3 rounded-2xl bg-paper p-5">

        <p className="font-semibold">
          Existing application
        </p>

        <dl className="space-y-3 text-sm">

          <div className="flex justify-between gap-3">
            <dt className="text-ink-2">
              Membership type
            </dt>

            <dd className="font-semibold">
              {application.feeType === 'RENEWAL'
                ? 'Renewal'
                : 'First-time'}
            </dd>
          </div>

          <div className="flex justify-between gap-3">
            <dt className="text-ink-2">
              Amount
            </dt>

            <dd className="font-semibold">
              {application.amount} {application.currency}
            </dd>
          </div>

          <div className="flex justify-between gap-3">
            <dt className="text-ink-2">
              Payment method
            </dt>

            <dd className="text-right font-semibold">
              {paymentMethod}
            </dd>
          </div>

          <div className="flex justify-between gap-3">
            <dt className="text-ink-2">
              Deadline
            </dt>

            <dd className="text-right font-semibold">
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
            </dd>
          </div>

        </dl>

      </div>

      <div className="my-4 flex justify-center text-ink-2">
        <ArrowRight size={22} className="rotate-90" />
      </div>

      <div className="rounded-2xl bg-lilac/40 p-5">

        <p className="font-semibold">
          New board nomination
        </p>

        <p className="mt-2 text-sm">
          Proposed position: {position}
        </p>

        <p className="mt-2 text-sm text-ink-2">
          The student will receive a new 72-hour
          payment deadline using the applicable
          board nomination membership fee.
        </p>

      </div>

      <p className="mt-4 text-sm leading-relaxed text-ink-2">
        The original application will be canceled
        and retained in the student's history.
        The nomination remains provisional until
        the required membership payment is confirmed.
      </p>

      <label className="mt-5 flex cursor-pointer items-start gap-3 rounded-xl border border-ink/15 p-4">

        <input
          type="checkbox"
          checked={accepted}
          disabled={submitting}
          onChange={event => {
            setAccepted(event.target.checked)
          }}
          className="mt-0.5 size-5 shrink-0 accent-[#241539]"
        />

        <span className="text-sm font-semibold">
          I authorize replacing this ordinary
          application with a board nomination.
        </span>

      </label>

      {replacement.requiresCashConfirmation && (
        <label className="mt-3 flex cursor-pointer items-start gap-3 rounded-xl bg-butter/40 p-4">

          <input
            type="checkbox"
            checked={noCashCollected}
            disabled={submitting}
            onChange={event => {
              setNoCashCollected(event.target.checked)
            }}
            className="mt-0.5 size-5 shrink-0 accent-[#241539]"
          />

          <span className="text-sm font-semibold">
            I have verified that no cash has been
            collected for the existing membership
            application.
          </span>

        </label>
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
          disabled={!canConfirm}
          onClick={() => {
            if (canConfirm) {
              onConfirm(noCashCollected)
            }
          }}
        >
          {submitting
            ? 'Creating...'
            : 'Replace & nominate'}
        </Btn>

      </div>

    </Modal>
  )
}