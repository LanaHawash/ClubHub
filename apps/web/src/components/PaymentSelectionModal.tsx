import { useState } from 'react'

import {
  Banknote,
  CreditCard,
} from 'lucide-react'

import {
  Modal,
  Btn,
  Eyebrow,
} from './PaymentUI'

import type {
  MembershipFeeType,
  MembershipApplicationKind,
  PaymentMethod,
} from '../api/membership.types'

type PaymentSelectionModalProps = {
  open: boolean
  clubName: string
  feeType: MembershipFeeType
  applicationKind: MembershipApplicationKind
  amount: string
  currency: string
  submitting: boolean
  error: string | null
  onClose: () => void
  onSubmit: (method: PaymentMethod) => void
  onlineAvailable: boolean
}

function formatPrice(
  amount: string,
  currency: string,
) {
  return `${Number(amount).toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })} ${currency}`
}

export default function PaymentSelectionModal({
  open,
  clubName,
  feeType,
  applicationKind,
  amount,
  currency,
  submitting,
  error,
  onClose,
  onSubmit,
  onlineAvailable,
}: PaymentSelectionModalProps) {
  const [method, setMethod] =
    useState<PaymentMethod>('ONLINE')

  if (!open) return null

  const renewal =
    feeType === 'RENEWAL'

  const nomination =
    applicationKind === 'BOARD_ONBOARDING'

  const price =
    formatPrice(amount, currency)

  const paymentOptions = [
    [
      'ONLINE',
      CreditCard,
      'Pay online now',
      'Secure card checkout. Membership activates after payment confirmation.',
    ],

    [
      'IN_PERSON',
      Banknote,
      'Pay in person',
      nomination
        ? 'Pay at the Deanship before your nomination deadline.'
        : 'A club admin confirms your payment before the application deadline.',
    ],
  ] as const

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!submitting) {
          onClose()
        }
      }}
    >
      <Eyebrow className="text-rose opacity-100">
        {renewal ? 'Renewal' : 'Application'}
      </Eyebrow>

      <h2
        id="membership-payment-title"
        className="mt-1 font-display text-4xl leading-tight"
      >
        {clubName}
      </h2>

      <div className="mt-5 flex items-center justify-between rounded-2xl bg-paper p-4">
        <span className="text-sm text-ink-2">
          {renewal ? 'Renewal' : 'First-time'} fee
        </span>

        <span className="font-display text-3xl">
          {price}
        </span>
      </div>

      <div className="mt-4 space-y-3">
        {paymentOptions.map(
          ([key, Icon, title, description]) => (
            <button
              key={key}
              type="button"
              disabled={submitting}
              onClick={() => setMethod(key)}
              aria-pressed={method === key}
              className={`flex w-full items-center gap-4 rounded-2xl border-2 p-4 text-left transition ${
                method === key
                  ? 'border-ink bg-paper'
                  : 'border-ink/15 hover:border-ink/40'
              }`}
            >
              <span className="grid size-11 place-items-center rounded-full bg-rose-soft">
                <Icon size={20} />
              </span>

              <span>
                <span className="block font-semibold">
                  {title}
                </span>

                <span className="text-sm text-ink-2">
                  {description}
                </span>
              </span>
            </button>
          ),
        )}
      </div>

      {error && (
        <p
          role="alert"
          className="mt-4 rounded-xl bg-rose-soft p-3 text-sm text-ink"
        >
          {error}
        </p>
      )}

      {method === 'ONLINE' && !onlineAvailable && (
        <p className="mt-4 text-sm text-ink-2">
          Online checkout is not available yet.
        </p>
      )}

      <Btn
        type="button"
        size="lg"
        className="mt-6 w-full"
        disabled={
          submitting ||
          (method === 'ONLINE' && !onlineAvailable)
        }
        onClick={() => onSubmit(method)}
      >
        {submitting
          ? 'Please wait...'
          : method === 'ONLINE'
            ? `Continue to payment · ${price}`
            : 'Submit application'}
      </Btn>
    </Modal>
  )
}