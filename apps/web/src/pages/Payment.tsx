import { useRef, useState } from 'react'
import { ArrowLeft, BadgeCheck } from 'lucide-react'
import { Eyebrow } from '../components/PaymentUI'
import AnimatedTestCard from '../components/AnimatedTestCard'

import {
  initiateOnlinePayment,
} from '../api/membership'

import type {
  MembershipCheckout,
  OnlinePaymentResponse,
} from '../api/membership.types'

type PaymentProps = {
  checkout: MembershipCheckout

  accessToken: string

  onBack: () => void

  onProcessing: (
    result: OnlinePaymentResponse,
  ) => void
}

export default function Payment({
  checkout,

  accessToken,

  onBack,

  onProcessing,
}: PaymentProps) {
  const [busy, setBusy] =
    useState(false)

  const [requestError, setRequestError] =
    useState<string | null>(null)

  const submittingRef =
    useRef(false)

  const price =
    `${Number(checkout.amount).toLocaleString('en-US', {
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    })} ${checkout.currency}`

  const title =
    checkout.clubName

  async function submit() {
    if (submittingRef.current) {
      return
    }

    submittingRef.current = true

    setBusy(true)

    setRequestError(null)

    try {
      /*
       * The simulated provider does not accept
       * real card credentials.
       *
       * Only the application ID is submitted.
       * The backend determines the amount.
       */
      const result =
        await initiateOnlinePayment(
          accessToken,

          checkout.applicationId,
        )

      onProcessing(result)
    } catch (error) {
      setRequestError(
        error instanceof Error
          ? error.message
          : 'Unable to initiate payment.',
      )
    } finally {
      submittingRef.current = false

      setBusy(false)
    }
  }

  return (
    <div className="mx-auto max-w-6xl px-5 pb-24 pt-10 sm:px-8">

      <button
        type="button"
        disabled={busy}
        onClick={onBack}
        className="mb-8 inline-flex items-center gap-2 text-sm font-semibold text-ink-2 hover:text-ink"
      >
        <ArrowLeft size={16} />
        Cancel and go back
      </button>

      <AnimatedTestCard
        key={checkout.applicationId}
        price={price}
        busy={busy}
        error={requestError}
        onDemoFill={() => setRequestError(null)}
        onConfirm={submit}
        heading={
          <div>
            <Eyebrow className="mb-3 text-rose opacity-100">Secure checkout · Test only</Eyebrow>
            <h1 className="font-display text-5xl leading-none sm:text-6xl">Card details.</h1>
            <p className="mt-3 text-ink-2">
              Simulated payment of {price}. Use fictional test details only. Never enter real card information.
            </p>
          </div>
        }
      >
        <Eyebrow>
          Order summary
        </Eyebrow>

        <h2 className="mt-2 font-display text-3xl leading-tight">
          {title}
        </h2>

        <p className="mt-1 flex items-center gap-2 text-sm text-ink-2">

          <BadgeCheck size={15} />

          {checkout.feeType === 'RENEWAL'
            ? 'Renewal'
            : 'First-time'}

          {' '}membership · valid for one year

        </p>

        <div className="mt-5 flex items-end justify-between border-t border-ink/10 pt-4">

          <span className="text-sm text-ink-2">
            Total due today
          </span>

          <span className="font-display text-5xl leading-none">
            {price}
          </span>

        </div>
      </AnimatedTestCard>
    </div>
  )
}
