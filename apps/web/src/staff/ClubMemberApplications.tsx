import {
  useEffect,
  useRef,
  useState,
} from 'react'

import type { ClubMember } from '../api/clubMembers.types'
import { amountText, formatAdminDate } from '../utils/clubAdminFormat'
import { PersonPhoto, Pill, SoftBlock, SoftRow } from './ClubAdminUI'

import {
  getPendingCashPayments,
  confirmCashPayment,
} from '../api/adminPayments'

import type {
  PendingCashPayment,
} from '../api/adminPayments.types'

import CashPaymentConfirmationModal
  from './CashPaymentConfirmationModal'

type Props = {
  accessToken: string
  clubId: string
  clubName: string

  /** Used to show photos of students who were members before. */
  members: ClubMember[]
  onPaymentConfirmed: () => void
}



export default function ClubMemberApplications({
  accessToken,
  clubId,
  clubName,
  members,
  onPaymentConfirmed,
}: Props) {
  const [payments, setPayments] =
    useState<PendingCashPayment[]>([])

  const [loading, setLoading] =
    useState(true)

  const [error, setError] =
    useState<string | null>(null)

  const [refreshVersion, setRefreshVersion] =
    useState(0)

  const [selectedPayment, setSelectedPayment] =
    useState<PendingCashPayment | null>(null)

  const [submitting, setSubmitting] =
    useState(false)

  const [confirmationError, setConfirmationError] =
    useState<string | null>(null)

  const [success, setSuccess] =
    useState<string | null>(null)

  const submissionRef = useRef(false)

  function refresh() {
    setRefreshVersion(
      current => current + 1,
    )
  }

  useEffect(() => {
    const controller = new AbortController()

    let requesting = false

    async function load() {
      if (
        requesting ||
        controller.signal.aborted
      ) {
        return
      }

      requesting = true

      try {
        const result =
          await getPendingCashPayments(
            accessToken,
            clubId,
            controller.signal,
          )

        if (!controller.signal.aborted) {
          setPayments(result.payments)
          setError(null)
        }
      } catch (cause) {
        if (!controller.signal.aborted) {
          setPayments([])

          setError(
            cause instanceof Error
              ? cause.message
              : 'Unable to load applications.',
          )
        }
      } finally {
        requesting = false

        if (!controller.signal.aborted) {
          setLoading(false)
        }
      }
    }

    function onFocus() {
      void load()
    }

    void load()

    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void load()
      }
    }, 15_000)

    window.addEventListener('focus', onFocus)

    return () => {
      controller.abort()

      window.clearInterval(timer)

      window.removeEventListener(
        'focus',
        onFocus,
      )
    }
  }, [
    accessToken,
    clubId,
    refreshVersion,
  ])

  function closeConfirmation() {
    if (submissionRef.current) return

    setSelectedPayment(null)

    setConfirmationError(null)
  }

  async function handleConfirmation() {
    if (
      !selectedPayment ||
      submissionRef.current
    ) {
      return
    }

    submissionRef.current = true

    setSubmitting(true)

    setConfirmationError(null)

    try {
      await confirmCashPayment(
        accessToken,
        clubId,
        selectedPayment.paymentId,
      )

      setSuccess(
        `Payment confirmed for ${selectedPayment.student.fullName}.`,
      )

      setSelectedPayment(null)

      refresh()

      onPaymentConfirmed()
    } catch (cause) {
      setConfirmationError(
        cause instanceof Error
          ? cause.message
          : 'Unable to confirm payment.',
      )

      refresh()
    } finally {
      submissionRef.current = false

      setSubmitting(false)
    }
  }

  const photos = new Map(
    members.map(member => [member.universityId, member.profilePhotoUrl]),
  )

  return (
    <>
      {loading && (
        <p role="status" className="mt-6 text-ink-2">Loading membership fees…</p>
      )}
      {error && (
        <div className="mt-6 rounded-[26px] border border-rose/30 bg-card p-6">
          <p role="alert" className="text-[#6e1630]">{error}</p>
          <Pill tone="ghost" className="mt-3" onClick={refresh}>Try again</Pill>
        </div>
      )}
      {success && !error && (
        <p role="status" className="mt-6 rounded-[22px] bg-mint px-6 py-4 font-semibold text-[#16342a]">
          {success}
        </p>
      )}
      {!loading && !error && payments.length === 0 && !success && (
        <p className="mt-6 rounded-[22px] bg-mint px-6 py-4 font-semibold text-[#16342a]">
          No membership fees are waiting to be collected.
        </p>
      )}
      {!loading && !error && payments.length > 0 && (
        <SoftBlock
          className="mt-6"
          title="Membership fees to collect"
          count={payments.length}
          rows={payments.length}
          intro="Membership starts once you confirm the cash."
        >
          {payments.map(payment => {
            const { fullName, universityId } = payment.student
            return (
              <SoftRow key={payment.paymentId}>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                  <div className="flex min-w-0 flex-[1_1_240px] items-center gap-3">
                    <PersonPhoto name={fullName} photoUrl={photos.get(universityId)} seed={universityId} size={48} />
                    <div className="min-w-0">
                      <p className="break-words text-lg font-bold leading-snug text-rose">{fullName}</p>
                      <p className="text-sm">
                        {payment.feeType === 'RENEWAL' ? 'Renewal' : 'First time'},{' '}
                        {amountText(payment.amount)} ILS, pay by {formatAdminDate(payment.paymentDeadlineAt)}
                      </p>
                    </div>
                  </div>
                  <Pill
                    disabled={submitting}
                    aria-label={`Cash received from ${fullName}`}
                    onClick={() => {
                      setSuccess(null)
                      setConfirmationError(null)
                      setSelectedPayment(payment)
                    }}
                  >
                    Cash received
                  </Pill>
                </div>
              </SoftRow>
            )
          })}
        </SoftBlock>
      )}

      {selectedPayment && !error && (
        <CashPaymentConfirmationModal
          key={selectedPayment.paymentId}
          payment={selectedPayment}
          clubName={clubName}
          submitting={submitting}
          error={confirmationError}
          onClose={closeConfirmation}
          onConfirm={() => {
            void handleConfirmation()
          }}
        />
      )}
    </>
  )
}
