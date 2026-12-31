import { useState } from 'react'

import {
  Banknote,
  CreditCard,
} from 'lucide-react'

import { cx } from '../utils/uiStyles'
import { Modal } from './PaymentUI'
import {
  WindowBody,
  WindowButton,
  WindowError,
  WindowFoot,
  WindowHead,
} from './WindowParts'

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
      'Pay online',
      'Your membership starts right away.',
    ],

    [
      'IN_PERSON',
      Banknote,
      'Pay in cash',
      nomination
        ? 'Pay at the Deanship before your nomination deadline.'
        : 'A club admin confirms it before your deadline.',
    ],
  ] as const

  return (
    <Modal
      open={open}
      flush
      onClose={() => {
        if (!submitting) {
          onClose()
        }
      }}
    >
      <WindowHead
        id="membership-payment-title"
        band="bg-butter"
        title={renewal ? 'Renew your membership' : 'Join the club'}
        sub={`${clubName}, ${renewal ? 'renewal' : 'first-time'} fee`}
      />

      <WindowBody className="pt-5">
        <div className="space-y-3">
          {paymentOptions.map(
            ([key, Icon, title, description]) => (
              <button
                key={key}
                type="button"
                disabled={submitting}
                onClick={() => setMethod(key)}
                aria-pressed={method === key}
                className={cx(
                  'flex w-full items-center gap-4 rounded-[20px] border-2 p-4 text-left transition focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-rose',
                  method === key
                    ? 'border-plum bg-[#e4ebf7]'
                    : 'border-ink/15 hover:border-ink/40',
                )}
              >
                <span className={cx(
                  'grid size-11 shrink-0 place-items-center rounded-full',
                  method === key ? 'bg-plum text-butter' : 'bg-paper-2',
                )}>
                  <Icon size={20} aria-hidden="true" />
                </span>

                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">
                    {title}
                  </span>

                  <span className="text-[15px] text-ink-2">
                    {description}
                  </span>
                </span>

                <span aria-hidden="true" className="grid size-5 shrink-0 place-items-center rounded-full border-2 border-ink/50">
                  {method === key && <span className="size-2.5 rounded-full bg-plum" />}
                </span>
              </button>
            ),
          )}
        </div>

        {error && <WindowError>{error}</WindowError>}

        {method === 'ONLINE' && !onlineAvailable && (
          <p className="mt-4 text-[15px] text-ink-2">
            Online checkout is not available yet.
          </p>
        )}

        <WindowFoot>
          <span className="mr-auto font-display text-[32px] leading-none max-sm:!flex-none">{price}</span>
          <WindowButton
            disabled={
              submitting ||
              (method === 'ONLINE' && !onlineAvailable)
            }
            onClick={() => onSubmit(method)}
          >
            {submitting
              ? 'Please wait...'
              : method === 'ONLINE'
                ? 'Continue to payment'
                : 'Submit application'}
          </WindowButton>
        </WindowFoot>
      </WindowBody>
    </Modal>
  )
}
