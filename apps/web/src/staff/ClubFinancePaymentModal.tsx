import {
  CheckCircle2,
  Receipt,
} from 'lucide-react'

import {
  Btn,
  Eyebrow,
  Modal,
} from '../components/PaymentUI'

import type {
  ConfirmedMembershipPayment,
} from '../api/clubFinances.types'

import {
  formatFinanceAmount,
  formatFinanceDateTime,
  getConfirmationAuthority,
} from '../utils/financeFormatting'

type Props = {
  payment: ConfirmedMembershipPayment
  clubName: string
  onClose: () => void
}

export default function ClubFinancePaymentModal({
  payment,
  clubName,
  onClose,
}: Props) {
  const details = [
    {
      label: 'Student',
      value: payment.student.fullName,
    },
    {
      label: 'University ID',
      value: payment.student.universityId,
    },
    {
      label: 'University email',
      value: payment.student.email,
    },
    {
      label: 'Club',
      value: clubName,
    },
    {
      label: 'Membership fee',
      value:
        payment.feeType === 'RENEWAL'
          ? 'Renewal'
          : 'First-time',
    },
    {
      label: 'Application type',
      value:
        payment.applicationKind === 'BOARD_ONBOARDING'
          ? 'Board nomination'
          : 'Ordinary membership',
    },
    {
      label: 'Payment method',
      value:
        payment.method === 'IN_PERSON'
          ? 'Cash'
          : 'Online',
    },
    {
      label: 'Confirmed by',
      value: getConfirmationAuthority(payment),
    },
    {
      label: 'Confirmed on',
      value: formatFinanceDateTime(
        payment.confirmedAt,
      ),
    },
  ]

  return (
    <Modal
      open={true}
      onClose={onClose}
      wide
    >
      <Eyebrow className="text-rose">
        Payment details
      </Eyebrow>

      <span className="mt-5 grid size-14 place-items-center rounded-full bg-mint">
        <Receipt size={25} />
      </span>

      <h2 className="mt-4 font-display text-4xl">
        Membership payment
      </h2>

      <div className="mt-5 rounded-2xl bg-lilac/50 p-5">

        <p className="text-xs uppercase tracking-wider text-ink-2">
          Confirmed amount
        </p>

        <p className="mt-2 font-display text-5xl">
          {formatFinanceAmount(
            payment.amount,
            payment.currency,
          )}
        </p>

        <span className="mt-3 inline-flex items-center gap-2 rounded-full bg-mint px-3 py-1 text-xs font-semibold">

          <CheckCircle2 size={14} />

          Confirmed

        </span>

      </div>

      <dl className="mt-6 grid gap-5 sm:grid-cols-2">

        {details.map(detail => (
          <div key={detail.label}>

            <dt className="text-xs text-ink-2">
              {detail.label}
            </dt>

            <dd className="mt-1 break-words text-sm font-semibold">
              {detail.value}
            </dd>

          </div>
        ))}

        {payment.confirmedBy?.fullName && (
          <div>

            <dt className="text-xs text-ink-2">
              Administrator name
            </dt>

            <dd className="mt-1 text-sm font-semibold">
              {payment.confirmedBy.fullName}
            </dd>

          </div>
        )}

      </dl>

      <div className="mt-6 rounded-xl bg-paper p-4">

        <p className="text-xs uppercase tracking-wider text-ink-2">
          Payment reference
        </p>

        <p className="mt-2 break-all font-mono text-xs">
          {payment.referenceKey}
        </p>

      </div>

      {payment.confirmedBy?.role === 'DEANSHIP' &&
        payment.method === 'IN_PERSON' && (
          <p className="mt-4 rounded-xl bg-butter/40 p-3 text-xs leading-relaxed">
            This payment was confirmed by the Deanship.
            Confirmation does not establish that the
            physical cash has been transferred to the club.
          </p>
        )}

      {payment.provider === 'SIMULATED' && (
        <p className="mt-4 rounded-xl bg-butter/40 p-3 text-xs leading-relaxed">
          This transaction was processed using the
          development payment simulator.
        </p>
      )}

      <Btn
        type="button"
        className="mt-6 w-full"
        onClick={onClose}
      >
        Close
      </Btn>

    </Modal>
  )
}