import type {
  StudentEventActivityItem,
} from '../api/studentEventActivity.types.ts'

import {
  activityWithdrawalKindLabel,
  activityWithdrawalStatusLabel,
  formatActivityTimestamp,
} from '../utils/studentActivityPresentation.ts'

import { Chip, Eyebrow } from './FigmaUI'

export default function StudentActivityWithdrawalHistory({
  item,
}: {
  item: StudentEventActivityItem
}) {
  const withdrawals = [...item.withdrawals].sort(
    (a, b) =>
      new Date(b.requestedAt).getTime() -
      new Date(a.requestedAt).getTime(),
  )

  if (withdrawals.length === 0) {
    return null
  }

  return (
    <section className="mt-4 min-w-0 rounded-3xl border border-ink/10 bg-paper p-4 [overflow-wrap:anywhere] sm:p-5">
      <Eyebrow>Withdrawal history</Eyebrow>

      <div className="mt-4 space-y-3">
        {withdrawals.map((withdrawal, index) => (
          <article
            key={[
              withdrawal.generation,
              withdrawal.kind,
              withdrawal.requestedAt,
              index,
            ].join(':')}
            className="rounded-2xl border border-ink/10 bg-card p-3 sm:p-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-semibold">
                {activityWithdrawalKindLabel(
                  withdrawal.kind,
                )}
              </h3>

              <Chip
                className={
                  withdrawal.status === 'COMPLETED' ||
                  withdrawal.status === 'APPROVED'
                    ? 'bg-lilac text-plum'
                    : withdrawal.status === 'REQUESTED'
                      ? 'bg-butter text-ink'
                      : 'bg-paper-2 text-ink-2'
                }
              >
                {activityWithdrawalStatusLabel(
                  withdrawal.status,
                )}
              </Chip>
            </div>

            <dl className="mt-4 grid gap-3 text-sm min-[480px]:grid-cols-2">
              <div>
                <dt className="text-xs text-ink-2">
                  Requested on
                </dt>

                <dd className="mt-1 font-medium">
                  {formatActivityTimestamp(
                    withdrawal.requestedAt,
                  )}
                </dd>
              </div>

              {withdrawal.decidedAt && (
                <div>
                  <dt className="text-xs text-ink-2">
                    Decision recorded on
                  </dt>

                  <dd className="mt-1 font-medium">
                    {formatActivityTimestamp(
                      withdrawal.decidedAt,
                    )}
                  </dd>
                </div>
              )}

              {withdrawal.completedAt && (
                <div>
                  <dt className="text-xs text-ink-2">
                    Completed on
                  </dt>

                  <dd className="mt-1 font-medium">
                    {formatActivityTimestamp(
                      withdrawal.completedAt,
                    )}
                  </dd>
                </div>
              )}
            </dl>

            <p className="mt-4 text-xs text-ink-2">
              Registration generation{' '}
              {withdrawal.generation}
            </p>
          </article>
        ))}
      </div>
    </section>
  )
}