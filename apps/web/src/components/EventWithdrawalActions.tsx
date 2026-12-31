import type {
  EventRegistration,
} from '../api/eventRegistrations.types.ts'

import {
  useEventWithdrawal,
} from '../hooks/useEventWithdrawal'

import {
  eventWithdrawalLabel,
  formatStudentEventDate,
} from '../utils/studentEventPresentation'

import {
  Btn,
} from './PaymentUI'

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
  const {
    action, selectAction, reason, setReason, busy, error, message, needsRefresh, isAttendee, submit, recheck,
  } = useEventWithdrawal(accessToken, registration, onChanged)

  const withdrawal =
    registration.withdrawalSummary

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
              onClick={() => selectAction(null)}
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