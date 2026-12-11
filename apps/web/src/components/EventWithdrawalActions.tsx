import {
  useRef,
  useState,
} from 'react'

import {
  cancelEventRegistration,
  getOwnEventRegistration,
  requestEventWithdrawal,
  requestMaterialChangeWithdrawal,
} from '../api/events'

import type {
  EventRegistration,
} from '../api/eventRegistrations.types.ts'

import {
  eventWithdrawalLabel,
  formatStudentEventDate,
} from '../utils/studentEventPresentation'

import {
  Btn,
} from './PaymentUI'

type Action =
  | 'CANCEL'
  | 'VOLUNTARY'
  | 'MATERIAL_CHANGE'

type Props = {
  accessToken: string
  registration: EventRegistration
  onChanged: () => void
}

export default function EventWithdrawalActions({
  accessToken,
  registration,
  onChanged,
}: Props) {
  const [action, setAction] =
    useState<Action | null>(null)

  const [reason, setReason] =
    useState('')

  const [busy, setBusy] =
    useState(false)

  const [error, setError] =
    useState<string | null>(null)

  const [message, setMessage] =
    useState<string | null>(null)

  const [needsRefresh, setNeedsRefresh] =
    useState(false)

  const busyRef = useRef(false)

  const withdrawal =
    registration.withdrawalSummary

  const isAttendee =
    registration.participationType ===
    'ATTENDEE'

  function selectAction(value: Action) {
    if (busyRef.current) return

    setAction(value)
    setReason('')
    setError(null)
    setMessage(null)
  }

  async function submit() {
    if (
      !action ||
      busyRef.current ||
      !isAttendee ||
      needsRefresh
    ) {
      return
    }

    busyRef.current = true

    setBusy(true)
    setError(null)
    setMessage(null)

    try {
      const current =
        await getOwnEventRegistration(
          accessToken,
          registration.id,
        )

      if (
        current.id !== registration.id ||
        current.generation !==
          registration.generation ||
        current.participationType !==
          'ATTENDEE'
      ) {
        throw new Error(
          'Your registration has changed. Refresh before continuing.',
        )
      }

      if (action === 'CANCEL') {
        if (!current.canCancel) {
          throw new Error(
            'Cancellation is no longer available.',
          )
        }

        await cancelEventRegistration(
          accessToken,
          current.id,
        )

        setMessage(
          'Cancellation submitted successfully.',
        )
      }

      if (action === 'VOLUNTARY') {
        if (!current.canRequestWithdrawal) {
          throw new Error(
            'Withdrawal is no longer available.',
          )
        }

        await requestEventWithdrawal(
          accessToken,
          current.id,
          reason.trim() || undefined,
        )

        setMessage(
          'Your withdrawal request has been submitted for review.',
        )
      }

      if (action === 'MATERIAL_CHANGE') {
        if (
          !current.canRequestMaterialChangeWithdrawal
        ) {
          throw new Error(
            'Material-change withdrawal is no longer available.',
          )
        }

        await requestMaterialChangeWithdrawal(
          accessToken,
          current.id,
          reason.trim() || undefined,
        )

        setMessage(
          'Your material-change withdrawal has been submitted. Review the updated registration and refund status.',
        )
      }

      setAction(null)
      setReason('')
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'Unable to complete the request.',
      )
    } finally {
      setNeedsRefresh(true)

      onChanged()

      busyRef.current = false

      setBusy(false)
    }
  }

  async function recheck() {
    if (busyRef.current) return

    busyRef.current = true

    setBusy(true)

    try {
      const current =
        await getOwnEventRegistration(
          accessToken,
          registration.id,
        )

      if (
        current.id !== registration.id ||
        current.generation !==
          registration.generation
      ) {
        throw new Error(
          'Your registration has changed. Close and reopen its details.',
        )
      }

      setAction(null)
      setNeedsRefresh(false)
      setError(null)

      onChanged()
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'Unable to refresh registration.',
      )
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }

  return (
    <section className="mt-4 space-y-4">

      {withdrawal && (
        <div
          role="status"
          className="rounded-xl bg-butter/30 p-4"
        >
          <p className="font-semibold">
            {withdrawal.kind === 'MATERIAL_CHANGE'
              ? 'Material-change withdrawal'
              : 'Withdrawal request'}
          </p>

          <p className="mt-1 text-sm">
            {eventWithdrawalLabel(
              withdrawal.status,
            )}
          </p>

          <p className="mt-2 text-xs text-ink-2">
            Requested:{' '}
            {formatStudentEventDate(
              withdrawal.requestedAt,
            )}
          </p>

          {withdrawal.status === 'REQUESTED' && (
            <p className="mt-2 text-sm">
              Your registration remains confirmed
              while the request is being reviewed.
            </p>
          )}

          {withdrawal.status === 'APPROVED' && (
            <p className="mt-2 text-sm">
              Your paid registration remains
              confirmed until the refund is completed.
            </p>
          )}

          {withdrawal.status === 'EXPIRED' &&
            registration.status === 'CONFIRMED' && (
              <p className="mt-2 text-sm">
                Your withdrawal expired.
                Your registration remains confirmed.
              </p>
            )}

          {withdrawal.kind === 'VOLUNTARY' &&
            (
              withdrawal.status === 'REQUESTED' ||
              withdrawal.status === 'APPROVED'
            ) && (
              <p className="mt-2 text-xs">
                Recorded withdrawal deadline:{' '}
                {formatStudentEventDate(
                  withdrawal.deadlineAt,
                )}
              </p>
            )}
        </div>
      )}

      {isAttendee &&
        !action &&
        !needsRefresh && (
          <div className="flex flex-wrap gap-2">

            {registration.canCancel && (
              <Btn
                type="button"
                v="ghost"
                disabled={busy}
                onClick={() =>
                  selectAction('CANCEL')
                }
              >
                Cancel registration
              </Btn>
            )}

            {registration.canRequestWithdrawal && (
              <Btn
                type="button"
                v="ghost"
                disabled={busy}
                onClick={() =>
                  selectAction('VOLUNTARY')
                }
              >
                Request withdrawal
              </Btn>
            )}

            {registration.canRequestMaterialChangeWithdrawal && (
              <Btn
                type="button"
                v="rose"
                disabled={busy}
                onClick={() =>
                  selectAction('MATERIAL_CHANGE')
                }
              >
                Withdraw after event changes
              </Btn>
            )}

          </div>
        )}

      {action && !needsRefresh && (
        <div className="space-y-3 rounded-2xl border border-ink/15 bg-paper p-4">

          <h4 className="font-semibold">
            {action === 'CANCEL'
              ? 'Cancel your registration?'
              : action === 'VOLUNTARY'
                ? 'Request a withdrawal?'
                : 'Withdraw following event changes?'}
          </h4>

          <p className="text-sm text-ink-2">
            {action === 'CANCEL'
              ? 'Your participation will be cancelled. Any confirmed seat will be released.'
              : action === 'VOLUNTARY'
                ? 'The organizing club must review your request. Approval does not mean that your refund has been completed.'
                : 'An approved material change allows eligible attendees to withdraw without organizer approval. Paid registrations remain confirmed until repayment is completed.'}
          </p>

          {action === 'MATERIAL_CHANGE' &&
            registration.materialChangeWithdrawalDeadlineAt && (
              <p className="text-sm">
                Request before:{' '}
                {formatStudentEventDate(
                  registration.materialChangeWithdrawalDeadlineAt,
                )}
              </p>
            )}

          {action !== 'CANCEL' && (
            <label className="block text-sm">
              Optional reason

              <textarea
                value={reason}
                maxLength={1000}
                disabled={busy}
                onChange={event =>
                  setReason(event.target.value)
                }
                rows={3}
                className="mt-2 w-full rounded-xl border border-ink/20 bg-card p-3"
              />

              <span className="text-xs text-ink-2">
                {reason.length}/1000
              </span>
            </label>
          )}

          <div className="flex flex-wrap gap-2">

            <Btn
              type="button"
              v="rose"
              disabled={busy}
              onClick={() => void submit()}
            >
              {busy
                ? 'Submitting…'
                : action === 'CANCEL'
                  ? 'Confirm cancellation'
                  : 'Submit withdrawal'}
            </Btn>

            <Btn
              type="button"
              v="ghost"
              disabled={busy}
              onClick={() => setAction(null)}
            >
              Go back
            </Btn>

          </div>

        </div>
      )}

      {message && (
        <p
          role="status"
          className="rounded-xl bg-mint/40 p-3 text-sm"
        >
          {message}
        </p>
      )}

      {error && (
        <p
          role="alert"
          className="rounded-xl bg-rose-soft p-3 text-sm"
        >
          {error}
        </p>
      )}

      {needsRefresh && (
        <Btn
          type="button"
          v="ghost"
          disabled={busy}
          onClick={() => void recheck()}
        >
          Refresh registration status
        </Btn>
      )}

    </section>
  )
}