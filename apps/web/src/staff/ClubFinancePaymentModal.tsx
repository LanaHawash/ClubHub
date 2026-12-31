import { PersonPhoto } from './ClubAdminUI'

import { Modal } from '../components/PaymentUI'
import { WindowBody, WindowFacts, WindowHead } from '../components/WindowParts'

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
  photoUrl?: string | null
  clubName: string
  onClose: () => void
}

export default function ClubFinancePaymentModal({
  payment,
  photoUrl,
  clubName,
  onClose,
}: Props) {
  const details: [string, string][] = [
    ['University ID', payment.student.universityId],
    ['Club', clubName],
    ['Application', payment.applicationKind === 'BOARD_ONBOARDING' ? 'Board nomination' : 'Ordinary membership'],
    ['Fee', payment.feeType === 'RENEWAL' ? 'Renewal' : 'First-time'],
    ['Paid with', payment.method === 'IN_PERSON' ? 'Cash' : 'Online'],
    ['Confirmed on', formatFinanceDateTime(payment.confirmedAt)],
    ['Confirmed by', [payment.confirmedBy?.fullName, getConfirmationAuthority(payment)].filter(Boolean).join(', ')],
    ['Email', payment.student.email],
  ]

  return (
    <Modal
      open={true}
      flush
      onClose={onClose}
      wide
    >
      <WindowHead
        band="bg-mint"
        title={formatFinanceAmount(payment.amount, payment.currency)}
        sub="Membership payment, confirmed"
      />
      <WindowBody className="pt-5">
        <div className="mb-5 flex items-center gap-4">
          <PersonPhoto
            name={payment.student.fullName}
            photoUrl={photoUrl}
            seed={payment.student.universityId}
            size={64}
          />
          <div className="min-w-0">
            <p className="break-words text-lg font-semibold">{payment.student.fullName}</p>
            <p className="text-[15px] text-ink-2">{payment.student.universityId}</p>
          </div>
        </div>

        <WindowFacts facts={details} />

        <p className="mt-5 break-all text-sm text-ink-2">Reference {payment.referenceKey}</p>

        {payment.confirmedBy?.role === 'DEANSHIP' &&
          payment.method === 'IN_PERSON' && (
            <p className="mt-4 rounded-2xl bg-butter/50 px-4 py-3 text-[15px]">
              The Deanship confirmed this cash. That does not mean it has reached the club yet.
            </p>
          )}

        {payment.provider === 'SIMULATED' && (
          <p className="mt-4 rounded-2xl bg-butter/50 px-4 py-3 text-[15px]">
            This was a test payment.
          </p>
        )}
      </WindowBody>
    </Modal>
  )
}
