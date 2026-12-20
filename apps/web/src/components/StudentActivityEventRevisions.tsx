import type {
  ActivityHistoricalEventSource,
  StudentEventActivityItem,
} from '../api/studentEventActivity.types.ts'

import {
  formatActivityTimestamp,
} from '../utils/studentActivityPresentation.ts'

import {
  formatEventDate,
} from '../utils/eventDates'

import {
  eventCategoryLabel,
  eventCategoryTone,
} from '../utils/eventPresentation'

import { Chip, Eyebrow } from './FigmaUI'

const sourceLabels: Record<ActivityHistoricalEventSource, string> = {
  APPLIED_REVISION: 'Approved event revision',
  APPROVED_PUBLICATION: 'Original approved publication',
  CERTIFICATE: 'Certificate event record',
}

function formatScheduleValue(
  timestamp: string | null,
  date: string | null,
): string {
  if (timestamp) {
    return formatActivityTimestamp(timestamp)
  }

  if (date) {
    return formatEventDate({
      startsAt: null,
      startDate: date,
    })
  }

  return 'Not specified'
}

export default function StudentActivityEventRevisions({
  item,
}: {
  item: StudentEventActivityItem
}) {
  const revisions = [...item.historicalEvents].sort(
    (a, b) => b.revision - a.revision,
  )

  if (revisions.length === 0) {
    return null
  }

  return (
    <section className="mt-4 min-w-0 rounded-3xl border border-ink/10 bg-paper p-4 [overflow-wrap:anywhere] sm:p-5">
      <Eyebrow>Event revision history</Eyebrow>

      <p className="mt-2 text-sm text-ink-2">
        Approved event information preserved from your
        participation history.
      </p>

      <div className="mt-3 rounded-xl bg-paper-2 p-3 text-sm">
        <p>
          Current event revision:{' '}
          <strong>{item.event.revision}</strong>
        </p>

        {item.registration.registeredRevision !== null && (
          <p className="mt-1">
            Registered under revision:{' '}
            <strong>
              {item.registration.registeredRevision}
            </strong>
          </p>
        )}
      </div>

      <div className="mt-4 space-y-3">
        {revisions.map((revision, index) => (
          <article
            key={[
              revision.revision,
              revision.source,
              index,
            ].join(':')}
            className="rounded-2xl border border-ink/10 bg-card p-3 sm:p-4"
          >
            <div className="flex flex-wrap items-center gap-2">
              <Chip className="bg-lilac text-plum">
                Revision {revision.revision}
              </Chip>

              <Chip
                className={eventCategoryTone(
                  revision.category,
                )}
              >
                {eventCategoryLabel(
                  revision.category,
                )}
              </Chip>
            </div>

            <h3 className="mt-3 font-display text-2xl leading-tight">
              {revision.title}
            </h3>

            <p className="mt-1 text-xs text-ink-2">
              {sourceLabels[revision.source]}
            </p>

            <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
              <div className="rounded-xl bg-paper p-3">
                <dt className="text-xs text-ink-2">
                  Scheduled start
                </dt>

                <dd className="mt-1 font-medium">
                  {formatScheduleValue(
                    revision.startsAt,
                    revision.startDate,
                  )}
                </dd>
              </div>

              <div className="rounded-xl bg-paper p-3">
                <dt className="text-xs text-ink-2">
                  Scheduled end
                </dt>

                <dd className="mt-1 font-medium">
                  {formatScheduleValue(
                    revision.endsAt,
                    revision.endDate,
                  )}
                </dd>
              </div>
            </dl>

            {revision.revision < item.event.revision && (
              <p className="mt-3 text-xs text-ink-2">
                Previous event revision
              </p>
            )}

            {revision.revision === item.event.revision && (
              <p className="mt-3 text-xs text-ink-2">
                Matches current revision number
              </p>
            )}
          </article>
        ))}
      </div>
    </section>
  )
}