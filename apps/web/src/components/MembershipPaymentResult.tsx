import {
  Check,
  LoaderCircle,
} from 'lucide-react'

import {
  Btn,
  Eyebrow,
} from './PaymentUI'

import {
  useMembershipPaymentStatus,
} from '../hooks/useMembershipPaymentStatus'

import type {
  MembershipCheckout,
} from '../api/membership.types'

type MembershipPaymentResultProps = {
  checkout: MembershipCheckout

  accessToken: string

  onBack: () => void

  onDashboard: () => void

  onRetry: () => void
}

export default function MembershipPaymentResult({
  checkout,

  accessToken,

  onBack,

  onDashboard,

  onRetry,
}: MembershipPaymentResultProps) {
  const {
    status,

    error,

    refresh,
  } = useMembershipPaymentStatus(
    accessToken,

    checkout.applicationId,
  )

  const application =
    status?.application

  const payment =
    status?.payment

  /*
   * Successful online payment requires both
   * a paid application and a confirmed payment.
   */
  const confirmed =
    application?.status === 'PAID' &&
    payment?.status === 'CONFIRMED' &&
    Boolean(status?.membership) &&
    (
      application.kind !== 'BOARD_ONBOARDING' ||
      (
        status?.nomination?.status === 'QUALIFIED' &&
        Boolean(status.nomination.boardAppointmentId)
      )
    )

  const price =
    `${Number(
      payment?.amount ??
      checkout.amount,
    ).toLocaleString('en-US', {
      minimumFractionDigits: 0,

      maximumFractionDigits: 2,
    })} ${
      payment?.currency ??
      checkout.currency
    }`

  /*
   * Original Figma payment success screen.
   */
  if (confirmed && status) {
    return (
      <div className="mx-auto max-w-lg px-6 py-24 text-center">

        <div className="anim-pop mx-auto grid size-24 place-items-center rounded-full bg-mint">
          <Check
            size={44}
            strokeWidth={3}
          />
        </div>

        <Eyebrow className="mt-8 text-rose opacity-100">
          Payment received
        </Eyebrow>

        <h1 className="mt-2 font-display text-6xl leading-none">
          You're in.
        </h1>

        <p className="mt-4 text-ink-2">
          {price} paid for{' '}

          <strong className="text-ink">
            {status.club.name}
          </strong>.
        </p>

        <div className="mt-8 flex flex-wrap justify-center gap-3">

          <Btn onClick={onBack}>
            Back to the club
          </Btn>

          <Btn
            v="ghost"
            onClick={onDashboard}
          >
            Go to dashboard
          </Btn>

        </div>

      </div>
    )
  }

  /*
   * A status request failed.
   * This does not mean the payment failed.
   */
  if (error) {
    return (
      <div className="mx-auto max-w-lg px-6 py-24 text-center">

        <Eyebrow className="text-rose opacity-100">
          Payment status
        </Eyebrow>

        <h1 className="mt-2 font-display text-5xl leading-none">
          Unable to check payment.
        </h1>

        <p
          role="alert"
          className="mt-4 text-ink-2"
        >
          {error}
        </p>

        <div className="mt-8 flex flex-wrap justify-center gap-3">

          <Btn onClick={refresh}>
            Refresh payment status
          </Btn>

          <Btn
            v="ghost"
            onClick={onBack}
          >
            Back to the club
          </Btn>

        </div>

      </div>
    )
  }

  /*
   * A definitive failure may be retried.
   * The backend determines whether retry is allowed.
   */
  if (status?.canRetry) {
    return (
      <div className="mx-auto max-w-lg px-6 py-24 text-center">

        <Eyebrow className="text-rose opacity-100">
          Payment unsuccessful
        </Eyebrow>

        <h1 className="mt-2 font-display text-6xl leading-none">
          Try again.
        </h1>

        <p className="mt-4 text-ink-2">
          Your payment was unsuccessful.
          Your membership application is still valid.
        </p>

        <div className="mt-8 flex flex-wrap justify-center gap-3">

          <Btn onClick={onRetry}>
            Retry payment
          </Btn>

          <Btn
            v="ghost"
            onClick={onBack}
          >
            Back to the club
          </Btn>

        </div>

      </div>
    )
  }

  if (
    application?.status === 'EXPIRED' ||
    application?.status === 'CANCELED'
  ) {
    const expired =
      application.status === 'EXPIRED'

    const refundRequired =
      payment?.status === 'REFUND_REQUIRED'

    return (
      <div className="mx-auto max-w-lg px-6 py-24 text-center">

        <Eyebrow className="text-rose opacity-100">
          {expired
            ? 'Application expired'
            : 'Application canceled'}
        </Eyebrow>

        <h1 className="mt-2 font-display text-5xl leading-none">
          Payment unavailable.
        </h1>

        <p className="mt-4 text-ink-2">
          {refundRequired
            ? 'Your payment requires reconciliation. Please contact the Deanship.'
            : 'This membership application is no longer valid.'}
        </p>

        <Btn
          className="mt-8"
          onClick={onBack}
        >
          Back to the club
        </Btn>

      </div>
    )
  }

  /*
   * An application without a live online payment
   * must not appear to be processing indefinitely.
   */
  if (application?.status === 'PENDING_PAYMENT') {
    return (
      <div className="mx-auto max-w-lg px-6 py-24 text-center">

        <Eyebrow className="text-rose opacity-100">
          Payment status
        </Eyebrow>

        <h1 className="mt-2 font-display text-5xl leading-none">
          Application pending.
        </h1>

        <p className="mt-4 text-ink-2">
          Return to the club to continue your application.
        </p>

        <Btn
          className="mt-8"
          onClick={onBack}
        >
          Back to the club
        </Btn>

      </div>
    )
  }

  /*
   * Payment initiation is not payment confirmation.
   */
  return (
    <div className="mx-auto max-w-lg px-6 py-24 text-center">

      <div className="mx-auto grid size-24 place-items-center rounded-full bg-butter">

        <LoaderCircle
          size={40}
          className="animate-spin"
        />

      </div>

      <Eyebrow className="mt-8 text-rose opacity-100">
        Payment processing
      </Eyebrow>

      <h1 className="mt-2 font-display text-5xl leading-none">
        Confirming your payment.
      </h1>

      <p
        role="status"
        className="mt-4 text-ink-2"
      >
        Your payment is awaiting confirmation.
        This page will update automatically.
      </p>

      <div className="mt-8 flex flex-wrap justify-center gap-3">

        <Btn
          v="ghost"
          onClick={refresh}
        >
          Refresh payment status
        </Btn>

        <Btn onClick={onBack}>
          Back to the club
        </Btn>

      </div>

    </div>
  )
}