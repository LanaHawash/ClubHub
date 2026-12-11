import type {
  EventPaymentHistory as PaymentHistory,
} from '../api/eventPayments.types.ts'

import {
  formatEventFee,
} from '../utils/eventPresentation'

import {
  eventPaymentStatusLabel,
  eventAttemptStatusLabel,
  eventRefundStatusLabel,
} from '../utils/eventPaymentPresentation'

type Props = {
  history: PaymentHistory
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat(
    'en-GB',
    {
      timeZone: 'Asia/Hebron',
      dateStyle: 'medium',
      timeStyle: 'short',
    },
  ).format(new Date(value))
}

export default function EventPaymentHistory({
  history,
}: Props) {
  const payments =
    [...history.payments].reverse()

  return (
    <details className="mt-5 rounded-2xl border border-ink/15 p-4">
      <summary className="cursor-pointer font-semibold">
        Payment history ({payments.length})
      </summary>

      {payments.length === 0 && (
        <p className="mt-3 text-sm text-ink-2">
          No payment attempts have been recorded.
        </p>
      )}

      <div className="mt-4 space-y-3">
        {payments.map(payment => (
          <article
            key={payment.id}
            className="rounded-xl bg-paper p-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-semibold">
                {payment.method === 'ONLINE'
                  ? 'Online payment'
                  : 'Cash payment'}
              </p>

              <p className="font-semibold">
                {formatEventFee(payment.amount)}
              </p>
            </div>

            <p className="mt-1 text-sm text-ink-2">
              {eventPaymentStatusLabel(
                payment.status,
              )}
            </p>

            <p className="mt-1 text-xs text-ink-2">
              {formatDate(payment.createdAt)}
            </p>

            {payment.generation !==
              history.generation && (
                <p className="mt-2 text-xs font-semibold text-ink-2">
                  Previous registration
                  {' · '}
                  Generation {payment.generation}
                </p>
              )}

            {payment.confirmedAt && (
              <p className="mt-1 text-xs text-ink-2">
                Confirmed:{' '}
                {formatDate(payment.confirmedAt)}
              </p>
            )}

            {payment.attempts.length > 0 && (
              <div className="mt-3 space-y-2 border-t border-ink/10 pt-3">
                <p className="text-xs font-semibold uppercase tracking-wide text-ink-2">
                  Payment attempts
                </p>

                {payment.attempts.map(attempt => (
                  <div
                    key={attempt.id}
                    className="text-sm"
                  >
                    <p>
                      {eventAttemptStatusLabel(
                        attempt.status,
                      )}
                    </p>

                    <p className="text-xs text-ink-2">
                      {formatDate(
                        attempt.initiatedAt,
                      )}
                    </p>

                    {attempt.eventInvalidationReason && (
                      <p className="mt-1 text-xs text-rose">
                        {attempt.eventInvalidationReason
                          .replaceAll('_', ' ')}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}

            {payment.refund && (
              <div className="mt-3 rounded-xl bg-butter/40 p-3">
                <p className="font-semibold">
                  {eventRefundStatusLabel(
                    payment.refund.status,
                  )}
                </p>

                <p className="mt-1 text-sm">
                  Refund amount:{' '}
                  {formatEventFee(
                    payment.refund.amount,
                  )}
                </p>

                <p className="mt-1 text-xs text-ink-2">
                  Reason:{' '}
                  {payment.refund.reason
                    .replaceAll('_', ' ')}
                </p>

                {payment.refund.completedAt && (
                  <p className="mt-1 text-xs text-ink-2">
                    Completed:{' '}
                    {formatDate(
                      payment.refund.completedAt,
                    )}
                  </p>
                )}
              </div>
            )}
          </article>
        ))}
      </div>
    </details>
  )
}