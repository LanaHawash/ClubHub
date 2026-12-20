import type {
  StudentEventActivityItem,
} from '../api/studentEventActivity.types.ts'

import {
  activityEndReasonLabel,
  activityTransitionLabel,
  formatActivityTimestamp,
} from '../utils/studentActivityPresentation.ts'

import { Chip, Eyebrow } from './FigmaUI'

export default function StudentActivityRegistrationHistory({
  item,
}: {
  item: StudentEventActivityItem
}) {
  const history = [...item.history].sort(
    (a, b) =>
      new Date(b.occurredAt).getTime() -
      new Date(a.occurredAt).getTime(),
  )

  return (
    <section className="mt-4 min-w-0 rounded-3xl border border-ink/10 bg-paper p-4 [overflow-wrap:anywhere] sm:p-5">
      <Eyebrow>Registration history</Eyebrow>

      {history.length === 0 ? (
        <p className="mt-3 text-sm text-ink-2">
          No registration transitions recorded.
        </p>
      ) : (
        <ol className="mt-4 space-y-4">
          {history.map((transition, index) => {
            const reason = activityEndReasonLabel(
              transition.endReason,
            )

            return (
              <li
                key={[
                  transition.generation,
                  transition.revision,
                  transition.kind,
                  transition.occurredAt,
                  index,
                ].join(':')}
                className="relative ml-1 border-l border-ink/15 pb-2 pl-4"
              >
                <span
                  aria-hidden="true"
                  className="absolute -left-[5px] top-1.5 size-2.5 rounded-full bg-rose"
                />

                <Chip className="bg-card text-ink">
                  {activityTransitionLabel(
                    transition.kind,
                  )}
                </Chip>

                <p className="mt-1 text-xs text-ink-2">
                  {formatActivityTimestamp(
                    transition.occurredAt,
                  )}
                </p>

                {transition.participationType && (
                  <p className="mt-1 text-sm text-ink-2">
                    Participation:{' '}
                    {transition.participationType === 'ORGANIZER'
                      ? 'Organizer'
                      : 'Attendee'}
                  </p>
                )}

                {reason && (
                  <p className="mt-1 text-sm text-ink-2">
                    Reason: {reason}
                  </p>
                )}

                <p className="mt-2 text-xs text-ink-2">
                  Registration generation{' '}
                   {transition.generation} · Revision {transition.revision}
                  {transition.registeredRevision != null && (
                    <> · Registered under event revision {transition.registeredRevision}</>
                  )}
                </p>
              </li>
            )
          })}
        </ol>
      )}
    </section>
  )
}